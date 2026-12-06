// VOIDWARDEN — The Ninth Cartography.
// A space exploration game about routes: fuel, gravity, drift and the
// discipline of writing down what you found. Five sectors, ninety-four sites,
// five Star Keys, one gate that only opens for a finished chart.

import { clamp, dist, angleTo, turnToward, fmt, romanNumeral } from './rng.js';
import { WORLD, SITE_KINDS, DISCOVERY_LINES, EVENT_DECK, UPGRADES, ACE_ROSTER } from './catalog.js';
import { generateWorld, nearestSite } from './world.js';
import { drawScene, drawChart, makeCamera } from './render.js';
import {
  logEntry, toast, renderHud, renderLog, setPrompt,
  showOverlay, hideOverlays, renderStation, renderEvent, renderChartLegend,
} from './hud.js';
import { SoundBoard } from './audio.js';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const chartCanvas = document.getElementById('chart-canvas');
const chartCtx = chartCanvas.getContext('2d');
const params = new URLSearchParams(location.search);
const sound = new SoundBoard();

const game = {
  world: generateWorld(Number(params.get('seed')) || 20261204),
  sectorIndex: 0,
  mode: 'start',
  paused: false,
  time: 0,
  sol: 1,
  solTimer: 0,
  ship: { x: 620, y: WORLD.height - 620, vx: 26, vy: -14, angle: -0.7, thrust: 0, hurtTimer: 0 },
  camera: { x: 0, y: 0 },
  keys: 0,
  credits: 240,
  fuel: 100, maxFuel: 100,
  hull: 100, maxHull: 100,
  supplies: 60,
  ore: 0, data: 0, cargoCap: 40,
  upgrades: { engine: 0, scanner: 0, tanks: 0, plating: 0, cargo: 0, laser: 0, aegis: 0, tractor: 0 },
  shieldTimer: 0, squallToastAt: -99,
  selectedId: null,
  waypoint: null,
  autopilot: false,
  drones: [],
  bolts: [],
  particles: [],
  floaters: [],
  scanPulse: null,
  scanCooldown: 0,
  cannonCooldown: 0,
  log: [],
  dockedAt: null,
  eventSite: null,
  stats: { surveyed: 0, mined: 0, salvaged: 0, dronesDown: 0, scans: 0, distance: 0 },
};
window.voidwarden = game;

const sector = () => game.world.sectors[game.sectorIndex];
const scannerRange = () => 640 + game.upgrades.scanner * 140;
const thrustPower = () => 300 * (1 + game.upgrades.engine * 0.18);
const topSpeed = () => 355 * (1 + game.upgrades.engine * 0.14);

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(640, Math.round(rect.width));
  canvas.height = Math.max(420, Math.round(rect.height));
}
window.addEventListener('resize', resizeCanvas);

function burst(x, y, color, count = 18, speed = 130) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const velocity = (0.3 + Math.random() * 0.7) * speed;
    game.particles.push({
      x, y, vx: Math.cos(angle) * velocity, vy: Math.sin(angle) * velocity,
      r: 1.6 + Math.random() * 2.8, color, life: 0.9, maxLife: 0.9,
    });
  }
}

function floater(x, y, text, color = '#ffd97a') {
  game.floaters.push({ x, y, text, color, life: 1.7 });
}

function gainCargo(kind, amount, site) {
  const room = Math.max(0, game.cargoCap - game.ore - game.data);
  const taken = Math.min(room, amount);
  if (kind === 'ore') game.ore += taken; else game.data += taken;
  if (taken > 0 && site) floater(site.x, site.y - site.radius - 26, `+${taken} ${kind}`, kind === 'ore' ? '#ffb37d' : '#7dffd4');
  if (taken < amount) toast('Cargo hold full', 'Sell ore and data at a station to make room.');
  return taken;
}

function damageHull(amount, reason) {
  if (game.mode !== 'play') return;
  game.hull = Math.max(0, game.hull - amount);
  game.ship.hurtTimer = 0.8;
  sound.hurt();
  burst(game.ship.x, game.ship.y, '#ff7d9c', 16, 160);
  if (game.hull <= 0) endExpedition(false, reason);
}

function spawnDrones() {
  const definition = sector();
  game.drones = [];
  const anchors = definition.sites.filter((site) => ['relic', 'asteroid', 'derelict'].includes(site.kind));
  const roster = ACE_ROSTER[game.sectorIndex] || [];
  for (let i = 0; i < definition.droneCount; i++) {
    const anchor = anchors[i % anchors.length];
    const hp = 4 + game.sectorIndex + i;
    game.drones.push({
      x: anchor.x + 210 + i * 70, y: anchor.y - 150 + i * 80,
      vx: 0, vy: 0, angle: 0, hp, hpMax: hp, seed: i * 1.37,
      name: roster[i] || 'ROGUE ACE',
      bounty: 60 + game.sectorIndex * 45 + i * 35,
      fireTimer: 1 + i * 0.4, anchorId: anchor.id,
    });
  }
}

function enterSector(index, announce = true) {
  game.sectorIndex = index;
  const home = sector().home;
  game.ship.x = home.x + 230;
  game.ship.y = home.y - 190;
  game.ship.vx = 30;
  game.ship.vy = -18;
  game.selectedId = null;
  game.waypoint = null;
  game.autopilot = false;
  game.bolts = [];
  spawnDrones();
  game.camera = makeCamera(canvas, game.ship);
  if (announce) {
    toast(`Sector ${romanNumeral(index + 1)} — ${sector().name}`, sector().note);
    logEntry(game, `Entered ${sector().name}`, sector().note, 'good');
    sound.gate();
  }
}

function discover(site, quiet = false) {
  if (site.discovered) return false;
  site.discovered = true;
  burst(site.x, site.y, SITE_KINDS[site.kind].color, 14, 100);
  if (!quiet) {
    logEntry(game, site.name, `${SITE_KINDS[site.kind].label.toLowerCase()} charted`, 'good');
    floater(site.x, site.y - site.radius - 30, '✦ CHARTED', '#7dffd4');
  }
  return true;
}

function scan() {
  if (game.mode !== 'play' || game.scanCooldown > 0) return;
  if (game.fuel < 1.2) { toast('Not enough fuel to scan', 'Dock at a station or drift home.'); sound.denied(); return; }
  game.fuel -= 1.2;
  game.scanCooldown = 2.4;
  game.stats.scans++;
  game.scanPulse = { x: game.ship.x, y: game.ship.y, r: 12, max: scannerRange(), found: 0 };
  sound.scan();
}

function selectSite(site) {
  game.selectedId = site ? site.id : null;
  game.waypoint = null;
  if (site && !site.discovered && dist(game.ship.x, game.ship.y, site.x, site.y) < scannerRange()) {
    discover(site);
    sound.discover();
  }
}

function nearestInteractable() {
  const rangeFor = (site) => site.kind === 'station' ? WORLD.dockRange
    : site.kind === 'planet' || site.kind === 'moon' ? site.radius + 105
    : WORLD.interactRange;
  const selected = sector().sites.find((site) => site.id === game.selectedId);
  if (selected && dist(game.ship.x, game.ship.y, selected.x, selected.y) <= rangeFor(selected)) {
    return selected;
  }
  const { site, distance } = nearestSite(game.world, game.sectorIndex, game.ship.x, game.ship.y);
  if (!site) return null;
  return distance <= rangeFor(site) ? site : null;
}

function openEvent(site) {
  const event = EVENT_DECK[Math.floor(Math.random() * EVENT_DECK.length)];
  game.eventSite = site;
  game.mode = 'event';
  renderEvent(event, (choice) => resolveEvent(choice, site));
  showOverlay('overlay-event');
}

function resolveEvent(choice, site) {
  hideOverlays();
  game.mode = 'play';
  const richness = site ? site.richness : 10;
  switch (choice.effect) {
    case 'echo':
      gainCargo('data', richness + 8, site);
      damageHull(7, 'The echoed coordinates led through a debris shear.');
      logEntry(game, 'Followed the echo', `+${richness + 8} data, hull scarred`, 'good');
      break;
    case 'log':
      gainCargo('data', 5, site);
      game.fuel = Math.max(0, game.fuel - 3);
      logEntry(game, 'Logged the anomaly', '+5 data');
      break;
    case 'clocks':
      game.credits += 130 + richness * 6;
      floater(site.x, site.y - 60, `+${130 + richness * 6} credits`);
      sound.coin();
      logEntry(game, 'Brass clocks salvaged', 'The minute they keep is not ours', 'good');
      break;
    case 'manifest':
      gainCargo('data', richness, site);
      logEntry(game, 'Manifest recovered', `+${richness} data`);
      break;
    case 'arrow': {
      const richest = sector().sites.filter((s) => !s.discovered).sort((a, b) => b.richness - a.richness)[0];
      if (richest) { discover(richest); selectSite(richest); toast('The arrow points true', richest.name); }
      gainCargo('data', 4, site);
      break;
    }
    case 'harvest':
      gainCargo('ore', 9, site);
      game.credits += 55;
      sound.coin();
      logEntry(game, 'Beacons harvested', '+9 ore, +55 credits');
      break;
    case 'trade':
      game.supplies = Math.max(4, game.supplies - 14);
      gainCargo('ore', 8, site);
      gainCargo('data', 6, site);
      logEntry(game, 'Traded with ourselves', 'The other Lantern kept the cat', 'good');
      break;
    case 'wave':
      game.supplies = Math.max(4, game.supplies - 6);
      game.hull = Math.min(game.maxHull, game.hull + 6);
      logEntry(game, 'Waved at ourselves', 'Crew morale unreasonably high', 'good');
      break;
    case 'charts': {
      let found = 0;
      for (const candidate of sector().sites) if (discover(candidate, true)) found++;
      logEntry(game, 'The cartographer\'s charts', `${found} sites charted at once`, 'good');
      toast('Every signal named', `${sector().name} is fully charted.`);
      sound.discover();
      break;
    }
    case 'instruments':
      game.credits += 95;
      game.supplies = Math.max(4, game.supplies - 5);
      sound.coin();
      logEntry(game, 'Brass instruments taken', '+95 credits');
      break;
    default:
      break;
  }
  if (site) { site.surveyed = true; site.depleted = true; }
  renderHud(game);
}

function surveyPlanet(site) {
  if (site.surveyed) {
    toast(`${site.name} is already charted`, 'Its measure is in the log.');
    return;
  }
  site.surveyed = true;
  game.stats.surveyed++;
  const dataGain = site.richness + (site.kind === 'planet' ? 5 : 2);
  gainCargo('data', dataGain, site);
  if (site.kind === 'planet' && Math.random() < 0.55) {
    game.supplies = Math.min(100, game.supplies + 9);
    floater(site.x, site.y - site.radius - 52, '+9 supplies', '#a8e6ff');
  }
  burst(site.x, site.y, '#7dffd4', 26, 150);
  sound.discover();
  const line = DISCOVERY_LINES[Math.floor(Math.random() * DISCOVERY_LINES.length)];
  logEntry(game, `${site.name} surveyed`, `${site.trait}. +${dataGain} data`, 'good');
  toast(`✦ ${site.name} charted`, line);
  if (Math.random() < 0.2) setTimeout(() => { if (game.mode === 'play') openEvent(site); }, 650);
}

function mineAsteroid(site) {
  if (site.depleted) { toast('The field is picked clean', 'Bright rocks elsewhere, Warden.'); return; }
  site.minesLeft = (site.minesLeft ?? 2) - 1;
  const yieldOre = Math.round((7 + site.richness) * (1 + game.upgrades.laser * 0.6 + game.upgrades.tractor * 0.15));
  gainCargo('ore', yieldOre, site);
  game.stats.mined++;
  burst(site.x, site.y, '#ffb37d', 22, 170);
  sound.mine();
  logEntry(game, `${site.name} mined`, `+${yieldOre} ore${site.minesLeft <= 0 ? ' · field depleted' : ''}`, 'good');
  if (site.minesLeft <= 0) { site.depleted = true; site.surveyed = true; }
  if (site.danger >= 3 && Math.random() < 0.4) damageHull(5, 'A bright rock objected to being harvested.');
}

function salvageDerelict(site) {
  if (site.depleted) { toast('Nothing left but echoes', site.name); return; }
  site.depleted = true;
  site.surveyed = true;
  game.stats.salvaged++;
  const credits = 60 + site.richness * 7;
  game.credits += credits;
  gainCargo('data', Math.ceil(site.richness / 2), site);
  floater(site.x, site.y - 56, `+${credits} credits`);
  burst(site.x, site.y, '#ffc95e', 24, 150);
  sound.coin();
  logEntry(game, `${site.name} salvaged`, `+${credits} credits from a quiet hold`, 'good');
  if (Math.random() < 0.45) setTimeout(() => { if (game.mode === 'play') openEvent(site); }, 650);
}

function recoverRelic(site) {
  if (game.keys > game.sectorIndex) {
    toast('The relic is quiet now', 'Its Star Key already rides with you.');
    return;
  }
  site.surveyed = true;
  game.keys++;
  burst(site.x, site.y, '#ffe97d', 60, 240);
  floater(site.x, site.y - 80, '◆ STAR KEY RECOVERED', '#ffe97d');
  sound.key();
  logEntry(game, `Star Key ${game.keys} of 5 recovered`, site.name, 'good');
  toast(`◆ Star Key ${game.keys} of 5`, game.sectorIndex < 4
    ? 'The warp gate will answer now. Chart more, or burn onward.'
    : 'All five keys sing together. Enter the Ninth Gate.');
  // Guardians wake for every key after the first sector.
  if (game.sectorIndex > 0) {
    for (let i = 0; i < 2; i++) {
      const hp = 4 + game.sectorIndex + i;
      game.drones.push({
        x: site.x + (i ? 280 : -280), y: site.y + (i ? -180 : 180),
        vx: 0, vy: 0, angle: 0, hp, hpMax: hp, seed: i * 2.1, fireTimer: 1.4,
        name: (ACE_ROSTER[game.sectorIndex] || [])[i] || 'RELIC GUARDIAN',
        bounty: 90 + game.sectorIndex * 50 + i * 40,
      });
    }
  }
}

function transitGate(site) {
  if (site.kind === 'ninth') {
    if (game.keys >= 5) endExpedition(true);
    else {
      toast('The Ninth Gate is listening', `It wants five Star Keys. You carry ${game.keys}.`);
      sound.denied();
      logEntry(game, 'The Ninth Gate refused', `${game.keys}/5 keys presented`, 'bad');
    }
    return;
  }
  if (game.keys <= game.sectorIndex) {
    toast('The gate stays dark', `Recover this sector's Star Key first (${game.keys}/${game.sectorIndex + 1}).`);
    sound.denied();
    return;
  }
  enterSector(game.sectorIndex + 1);
}

function dockAt(station) {
  game.dockedAt = station;
  game.mode = 'station';
  game.ship.vx *= 0.2;
  game.ship.vy *= 0.2;
  sound.dock();
  logEntry(game, `Docked at ${station.name}`, 'Trade, refit, depart');
  refreshStation();
  showOverlay('overlay-station');
}

function refreshStation() {
  renderStation(game, game.dockedAt, { service: stationService, upgrade: buyUpgrade });
  renderHud(game);
}

function stationService(id) {
  if (id === 'refuel') {
    const cost = Math.ceil((game.maxFuel - game.fuel) * 0.55);
    if (game.credits < cost) { toast('Not enough credits', `Refuel costs ${cost}.`); sound.denied(); return; }
    game.credits -= cost;
    game.fuel = game.maxFuel;
    logEntry(game, 'Tanks full', `-${cost} credits`);
  } else if (id === 'repair') {
    const cost = Math.ceil((game.maxHull - game.hull) * 0.8);
    if (game.credits < cost) { toast('Not enough credits', `Repair costs ${cost}.`); sound.denied(); return; }
    game.credits -= cost;
    game.hull = game.maxHull;
    logEntry(game, 'Hull made whole', `-${cost} credits`);
  } else if (id === 'supplies') {
    if (game.credits < 45) { toast('Not enough credits', 'Supplies cost 45.'); sound.denied(); return; }
    game.credits -= 45;
    game.supplies = Math.min(100, game.supplies + 40);
    logEntry(game, 'Supplies restocked', 'The cat approves of the manifest');
  } else if (id === 'sell-ore') {
    const value = game.ore * 9;
    game.credits += value;
    game.ore = 0;
    sound.coin();
    logEntry(game, 'Ore sold', `+${value} credits`, 'good');
  } else if (id === 'sell-data') {
    const value = game.data * 13;
    game.credits += value;
    game.data = 0;
    sound.coin();
    logEntry(game, 'Survey data sold', `+${value} credits — the chart grows`, 'good');
  }
  refreshStation();
}

function buyUpgrade(id) {
  const upgrade = UPGRADES.find((candidate) => candidate.id === id);
  const rank = game.upgrades[id] || 0;
  if (rank >= 4) return;
  const price = Math.round(upgrade.base * Math.pow(1.65, rank));
  if (game.credits < price) { sound.denied(); return; }
  game.credits -= price;
  game.upgrades[id] = rank + 1;
  if (id === 'tanks') { game.maxFuel += 35; game.fuel += 35; }
  if (id === 'plating') { game.maxHull += 30; game.hull += 30; }
  if (id === 'cargo') game.cargoCap += 25;
  sound.coin();
  logEntry(game, `${upgrade.name} rank ${rank + 1}`, upgrade.blurb, 'good');
  toast(`${upgrade.icon} ${upgrade.name} fitted`, upgrade.blurb);
  refreshStation();
}

function interact() {
  if (game.mode !== 'play') return;
  const site = nearestInteractable();
  if (!site) {
    toast('Nothing in reach', 'Slow down near a site, then press E.');
    return;
  }
  discover(site);
  selectSite(site);
  game.autopilot = false;
  if (site.kind === 'planet' || site.kind === 'moon') surveyPlanet(site);
  else if (site.kind === 'asteroid') mineAsteroid(site);
  else if (site.kind === 'derelict') salvageDerelict(site);
  else if (site.kind === 'anomaly') {
    if (site.depleted) toast('The anomaly is quiet', 'Whatever listened has finished.');
    else openEvent(site);
  } else if (site.kind === 'relic') recoverRelic(site);
  else if (site.kind === 'station') dockAt(site);
  else if (site.kind === 'gate' || site.kind === 'ninth') transitGate(site);
  renderHud(game);
}

function fireCannon() {
  if (game.mode !== 'play' || game.cannonCooldown > 0) return;
  game.cannonCooldown = 0.27;
  const speed = 760;
  game.bolts.push({
    x: game.ship.x + Math.cos(game.ship.angle) * 34,
    y: game.ship.y + Math.sin(game.ship.angle) * 34,
    vx: Math.cos(game.ship.angle) * speed + game.ship.vx * 0.4,
    vy: Math.sin(game.ship.angle) * speed + game.ship.vy * 0.4,
    friendly: true, life: 1.1,
  });
  sound.shot();
}

function endExpedition(won, reason = '') {
  game.mode = 'end';
  game.autopilot = false;
  sound.setEngine(0);
  if (won) sound.gate(); else sound.hurt();
  document.getElementById('end-kicker').textContent = won ? 'EXPEDITION COMPLETE' : 'EXPEDITION LOST';
  document.getElementById('end-title').textContent = won ? 'THE NINTH GATE OPENS' : 'THE CHART ENDS HERE';
  document.getElementById('end-copy').textContent = won
    ? 'Five keys turn as one. Beyond the Gate, the dark is not empty — it is unwritten, and the Quiet Lantern is the first pen it has ever seen. The Ninth Cartography begins with your name in the margin.'
    : `${reason} The log survives, as logs do. Somewhere a station keeper reads it and plots a kinder route.`;
  const charted = game.world.sectors.reduce(
    (sum, s) => sum + s.sites.filter((site) => site.discovered).length, 0);
  document.getElementById('end-stats').innerHTML = `
    <div><strong>${game.keys}/5</strong><span>Star Keys</span></div>
    <div><strong>${charted}</strong><span>sites charted</span></div>
    <div><strong>${game.sol}</strong><span>sols flown</span></div>
    <div><strong>${fmt(game.credits)}</strong><span>credits held</span></div>`;
  showOverlay('overlay-end');
  logEntry(game, won ? 'The Ninth Gate opened' : 'Expedition lost', won ? 'The chart is finished; the dark is not' : reason, won ? 'good' : 'bad');
}

function rescueTow() {
  const station = sector().sites.find((site) => site.kind === 'station');
  const cost = Math.min(game.credits, 120);
  game.credits -= cost;
  if (cost < 120) game.hull = Math.max(12, game.hull - 14);
  game.ship.x = station.x + 210;
  game.ship.y = station.y - 150;
  game.ship.vx = 0;
  game.ship.vy = 0;
  game.fuel = Math.max(game.fuel, 34);
  game.autopilot = false;
  logEntry(game, 'Rescue tow', `-${cost} credits · tanks at 34`, 'bad');
  toast('A tug finds you in the dark', `Tow paid: ${cost} credits. Fuel 34. Chart kinder routes.`);
  sound.dock();
}

// ---------- input ----------
const keysDown = new Set();
let mouse = { x: 0, y: 0, inside: false };

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  keysDown.add(key);
  if (game.mode === 'start' && (key === 'enter' || key === ' ')) launch();
  else if (key === 'q') scan();
  else if (key === 'e') interact();
  else if (key === 'f' || key === ' ') fireCannon();
  else if (key === 'g') toggleAutopilot();
  else if (key === 'm') toggleChart();
  else if (key === 'p' || key === 'escape') togglePause();
});
window.addEventListener('keyup', (event) => keysDown.delete(event.key.toLowerCase()));

canvas.addEventListener('mousemove', (event) => {
  const rect = canvas.getBoundingClientRect();
  mouse = {
    x: (event.clientX - rect.left) * (canvas.width / rect.width),
    y: (event.clientY - rect.top) * (canvas.height / rect.height),
    inside: true,
  };
});
canvas.addEventListener('click', (event) => {
  if (game.mode !== 'play') return;
  const rect = canvas.getBoundingClientRect();
  const worldX = (event.clientX - rect.left) * (canvas.width / rect.width) + game.camera.x;
  const worldY = (event.clientY - rect.top) * (canvas.height / rect.height) + game.camera.y;
  const { site, distance } = nearestSite(game.world, game.sectorIndex, worldX, worldY);
  if (site && distance < 110) {
    selectSite(site);
    sound.discover();
    toast(`${SITE_KINDS[site.kind].glyph} ${site.discovered ? site.name : 'Unknown contact'}`,
      'Press G for autopilot, E when close and slow.');
  } else {
    game.waypoint = { x: worldX, y: worldY };
    game.selectedId = null;
    toast('Waypoint plotted', 'Press G and the Lantern will fly it.');
  }
  renderHud(game);
});
canvas.addEventListener('dblclick', () => toggleAutopilot(true));

function toggleAutopilot(forceOn = false) {
  if (game.mode !== 'play') return;
  if (!game.selectedId && !game.waypoint) {
    toast('Plot a course first', 'Click a site or a point in the dark.');
    return;
  }
  game.autopilot = forceOn ? true : !game.autopilot;
  toast(game.autopilot ? '➤ Autopilot engaged' : 'Autopilot off', game.autopilot ? 'Manual thrust overrides at any time.' : 'The helm is yours.');
}

function toggleChart() {
  if (game.mode === 'chart') {
    game.mode = 'play';
    hideOverlays();
  } else if (game.mode === 'play') {
    game.mode = 'chart';
    renderChartLegend(game);
    drawChart(chartCtx, game);
    showOverlay('overlay-chart');
  }
}

function togglePause() {
  if (game.mode !== 'play' && !game.paused) return;
  game.paused = !game.paused;
  toast(game.paused ? 'Ⅱ Paused' : '▶ Underway', game.paused ? 'The dark waits politely.' : '');
  sound.setEngine(0);
}

function launch() {
  if (game.mode !== 'start') return;
  game.mode = 'play';
  hideOverlays();
  sound.ensure();
  sound.discover();
  toast('✦ The survey begins', 'Scan with Q. The Lantern Shallows are kind — mostly.');
  logEntry(game, 'Expedition launched', 'Five sectors, five keys, one gate', 'good');
}

document.getElementById('btn-launch').onclick = launch;
document.getElementById('btn-restart').onclick = () => location.reload();
document.getElementById('btn-chart').onclick = toggleChart;
document.getElementById('btn-close-chart').onclick = toggleChart;
document.getElementById('btn-help').onclick = () => {
  if (game.mode === 'play' || game.mode === 'start') showOverlay('overlay-help');
};
document.getElementById('btn-close-help').onclick = () => {
  if (game.mode === 'start') showOverlay('overlay-start'); else hideOverlays();
};
document.getElementById('btn-sound').onclick = (event) => {
  const on = sound.toggle();
  event.currentTarget.textContent = on ? '♪ Sound' : '♪ Muted';
};
document.getElementById('btn-pause').onclick = togglePause;
document.getElementById('btn-scan').onclick = scan;
document.getElementById('btn-autopilot').onclick = () => toggleAutopilot();
document.getElementById('btn-interact').onclick = interact;
document.getElementById('btn-undock').onclick = () => {
  game.mode = 'play';
  game.dockedAt = null;
  hideOverlays();
  toast('Undocked', 'Fair winds, Warden. Mind the fuel gauge.');
  logEntry(game, 'Undocked', 'Back into the charted dark');
};

// ---------- simulation ----------
function thrustInput() {
  let x = 0, y = 0;
  if (keysDown.has('w') || keysDown.has('arrowup')) y -= 1;
  if (keysDown.has('s') || keysDown.has('arrowdown')) y += 1;
  if (keysDown.has('a') || keysDown.has('arrowleft')) x -= 1;
  if (keysDown.has('d') || keysDown.has('arrowright')) x += 1;
  const length = Math.hypot(x, y);
  return length ? { x: x / length, y: y / length } : { x: 0, y: 0 };
}

function autopilotThrust(dt) {
  const target = game.selectedId
    ? sector().sites.find((site) => site.id === game.selectedId)
    : game.waypoint;
  if (!target) { game.autopilot = false; return { x: 0, y: 0, level: 0 }; }
  const dx = target.x - game.ship.x;
  const dy = target.y - game.ship.y;
  const distance = Math.hypot(dx, dy);
  const stopRange = target.radius ? target.radius + 76 : 46;
  if (distance < stopRange && Math.hypot(game.ship.vx, game.ship.vy) < 58) {
    game.autopilot = false;
    toast('Course complete', target.name ? `${target.name} in reach — press E.` : 'Waypoint reached.');
    sound.discover();
    return { x: 0, y: 0, level: 0 };
  }
  const desiredSpeed = clamp((distance - stopRange) * 0.55, 42, topSpeed() * 0.92);
  const desiredVx = (dx / distance) * desiredSpeed;
  const desiredVy = (dy / distance) * desiredSpeed;
  let ax = (desiredVx - game.ship.vx) * 1.15;
  let ay = (desiredVy - game.ship.vy) * 1.15;
  const magnitude = Math.hypot(ax, ay);
  const cap = thrustPower();
  if (magnitude > cap) { ax = (ax / magnitude) * cap; ay = (ay / magnitude) * cap; }
  return { x: ax / cap, y: ay / cap, level: clamp(magnitude / cap, 0, 1), ax, ay };
}

function updateShip(dt) {
  const ship = game.ship;
  const manual = thrustInput();
  const boosting = keysDown.has('shift');
  let accelX = 0, accelY = 0, level = 0;
  if ((manual.x || manual.y) && game.fuel > 0) {
    game.autopilot = false;
    const power = thrustPower() * (boosting ? 1.85 : 1);
    accelX = manual.x * power;
    accelY = manual.y * power;
    level = boosting ? 1 : 0.62;
    game.fuel = Math.max(0, game.fuel - dt * (boosting ? 4.6 : 1.7));
    ship.angle = turnToward(ship.angle, Math.atan2(manual.y, manual.x), dt * 7);
  } else if (game.autopilot && game.fuel > 0) {
    const auto = autopilotThrust(dt);
    accelX = auto.ax || 0;
    accelY = auto.ay || 0;
    level = auto.level;
    if (level > 0.04) {
      game.fuel = Math.max(0, game.fuel - dt * 1.5 * level);
      ship.angle = turnToward(ship.angle, Math.atan2(accelY, accelX), dt * 5);
    }
  } else if (mouse.inside && Math.hypot(ship.vx, ship.vy) > 30) {
    ship.angle = turnToward(ship.angle, Math.atan2(ship.vy, ship.vx), dt * 3.2);
  }
  ship.thrust = level;
  sound.setEngine(game.mode === 'play' && !game.paused ? level : 0);

  // Gravity: planets bend a course for free, if you let them.
  for (const site of sector().sites) {
    if (site.kind !== 'planet' && site.kind !== 'moon') continue;
    const dx = site.x - ship.x;
    const dy = site.y - ship.y;
    const distance = Math.hypot(dx, dy);
    const reach = site.radius * 3.1;
    if (distance < reach && distance > site.radius + 16) {
      const pull = (site.radius * 26000) / (distance * distance);
      accelX += (dx / distance) * pull;
      accelY += (dy / distance) * pull;
    }
    if (distance < site.radius + 15) {
      const nx = (ship.x - site.x) / Math.max(1, distance);
      const ny = (ship.y - site.y) / Math.max(1, distance);
      ship.x = site.x + nx * (site.radius + 16);
      ship.y = site.y + ny * (site.radius + 16);
      const impact = -(ship.vx * nx + ship.vy * ny);
      ship.vx += nx * impact * 1.55;
      ship.vy += ny * impact * 1.55;
      if (impact > 105) {
        damageHull(Math.round((impact - 80) / 7), `The Lantern kissed ${site.name} too hard.`);
        toast('Hard contact!', 'Brake before the surface, Warden.');
      }
    }
  }

  // Ion squalls: ride the current for free drift, no fuel burned.
  for (const squall of sector().squalls || []) {
    const dx = (ship.x - squall.x) / squall.r;
    const dy = (ship.y - squall.y) / (squall.r * 0.52);
    if (dx * dx + dy * dy < 1) {
      accelX += Math.cos(squall.angle) * 235;
      accelY += Math.sin(squall.angle) * 235;
      if (game.time - game.squallToastAt > 14) {
        game.squallToastAt = game.time;
        toast(`≋ Riding ${squall.name}`, 'Ion squall current — free drift, no fuel burned.');
        floater(ship.x, ship.y - 66, '≋ SQUALL CURRENT · FREE DRIFT', '#a8ffe9');
      }
      if (Math.random() < 0.5) {
        game.particles.push({
          x: ship.x + (Math.random() - 0.5) * 90, y: ship.y + (Math.random() - 0.5) * 60,
          vx: Math.cos(squall.angle) * 260, vy: Math.sin(squall.angle) * 260,
          r: 2 + Math.random() * 2.4, color: '#a8ffe9', life: 0.55, maxLife: 0.55,
        });
      }
    }
  }
  game.shieldTimer = Math.max(0, game.shieldTimer - dt);
  ship.shieldReady = game.upgrades.aegis > 0 && game.shieldTimer <= 0;

  ship.vx += accelX * dt;
  ship.vy += accelY * dt;
  const damping = Math.exp(-0.1 * dt);
  ship.vx *= damping;
  ship.vy *= damping;
  const speed = Math.hypot(ship.vx, ship.vy);
  const cap = topSpeed() * (boosting ? 1.45 : 1);
  if (speed > cap) {
    ship.vx = (ship.vx / speed) * cap;
    ship.vy = (ship.vy / speed) * cap;
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  game.stats.distance += speed * dt;
  ship.x = clamp(ship.x, 76, WORLD.width - 76);
  ship.y = clamp(ship.y, 76, WORLD.height - 76);
  ship.hurtTimer = Math.max(0, ship.hurtTimer - dt);

  if (game.fuel <= 0 && speed < 34 && game.mode === 'play') {
    const station = sector().sites.find((site) => site.kind === 'station');
    if (dist(ship.x, ship.y, station.x, station.y) > 320) rescueTow();
  }
}

function updateComet(dt) {
  const comet = sector().comet;
  if (!comet) return;
  comet.x += comet.vx * dt;
  comet.y += comet.vy * dt;
  if (comet.x < -160) comet.x = WORLD.width + 160;
  if (comet.x > WORLD.width + 160) comet.x = -160;
  if (comet.y < 140 || comet.y > WORLD.height - 140) comet.vy *= -1;
  comet.y = clamp(comet.y, 140, WORLD.height - 140);
  if (Math.random() < 0.8) {
    game.particles.push({
      x: comet.x + (Math.random() - 0.5) * 26, y: comet.y + (Math.random() - 0.5) * 26,
      vx: -comet.vx * 0.7, vy: -comet.vy * 0.7,
      r: 1.8 + Math.random() * 2.6, color: '#c8f2ff', life: 0.8, maxLife: 0.8,
    });
  }
  // Intercept: fly through the head to harvest comet ice.
  if (dist(comet.x, comet.y, game.ship.x, game.ship.y) < 92 && game.time - comet.harvestedAt > 45) {
    comet.harvestedAt = game.time;
    game.supplies = Math.min(100, game.supplies + 18);
    gainCargo('data', 6, null);
    burst(comet.x, comet.y, '#c8f2ff', 44, 220);
    floater(game.ship.x, game.ship.y - 70, `☄ ${comet.name} ice · +18 supplies · +6 data`, '#c8f2ff');
    logEntry(game, `${comet.name} intercepted`, '+18 supplies, +6 data from comet ice', 'good');
    sound.discover();
  }
}

function updateDrones(dt) {
  for (const drone of game.drones) {
    const distance = dist(drone.x, drone.y, game.ship.x, game.ship.y);
    const anchor = sector().sites.find((site) => site.id === drone.anchorId);
    const tx = distance < 680 ? game.ship.x : (anchor ? anchor.x + 210 : drone.x);
    const ty = distance < 680 ? game.ship.y : (anchor ? anchor.y - 150 : drone.y);
    const desired = distance < 210 ? -1 : 1;
    const angle = angleTo(drone.x, drone.y, tx, ty);
    drone.angle = turnToward(drone.angle, angle, dt * 2.6);
    const speed = distance < 680 ? 205 : 70;
    drone.vx += Math.cos(angle) * speed * desired * dt * 1.4;
    drone.vy += Math.sin(angle) * speed * desired * dt * 1.4;
    drone.vx *= Math.exp(-1.1 * dt);
    drone.vy *= Math.exp(-1.1 * dt);
    drone.x += drone.vx * dt;
    drone.y += drone.vy * dt;
    drone.fireTimer -= dt;
    if (distance < 460 && drone.fireTimer <= 0 && game.mode === 'play') {
      drone.fireTimer = 1.7;
      const lead = 0.35;
      const aim = angleTo(drone.x, drone.y, game.ship.x + game.ship.vx * lead, game.ship.y + game.ship.vy * lead);
      game.bolts.push({
        x: drone.x, y: drone.y,
        vx: Math.cos(aim) * 520, vy: Math.sin(aim) * 520,
        friendly: false, life: 1.4,
      });
    }
  }
}

function updateBolts(dt) {
  const survivors = [];
  for (const bolt of game.bolts) {
    bolt.x += bolt.vx * dt;
    bolt.y += bolt.vy * dt;
    bolt.life -= dt;
    let consumed = bolt.life <= 0;
    if (!consumed && bolt.friendly) {
      for (const drone of game.drones) {
        if (dist(bolt.x, bolt.y, drone.x, drone.y) < 44) {
          consumed = true;
          drone.hp -= 1 + game.upgrades.laser * 0.5;
          burst(drone.x, drone.y, '#ff7d9c', 12, 150);
          if (drone.hp <= 0) {
            drone.dead = true;
            game.stats.dronesDown++;
            const paid = Math.round((drone.bounty || 35) * (1 + game.upgrades.tractor * 0.3));
            game.credits += paid;
            floater(drone.x, drone.y - 44, `☠ ${drone.name || 'ACE'} DOWN · +${paid} cr BOUNTY`);
            burst(drone.x, drone.y, '#ffc95e', 52, 260);
            burst(drone.x, drone.y, '#ff7d9c', 36, 200);
            logEntry(game, `${drone.name || 'Rogue ace'} down`, `+${paid} credits bounty claimed`, 'good');
            sound.coin();
          }
          break;
        }
      }
    }
    if (!consumed && !bolt.friendly && dist(bolt.x, bolt.y, game.ship.x, game.ship.y) < 34) {
      consumed = true;
      if (game.upgrades.aegis > 0 && game.shieldTimer <= 0) {
        game.shieldTimer = Math.max(2.2, 7 - game.upgrades.aegis * 1.2);
        burst(game.ship.x, game.ship.y, '#7dffd4', 26, 190);
        floater(game.ship.x, game.ship.y - 62, '⬡ AEGIS BLOCKED THE BOLT', '#7dffd4');
        sound.discover();
      } else {
        damageHull(6 + game.sectorIndex, 'Rogue fire found the Lantern\'s heart.');
      }
    }
    if (!consumed) survivors.push(bolt);
  }
  game.bolts = survivors;
  game.drones = game.drones.filter((drone) => !drone.dead);
}

function updateScan(dt) {
  game.scanCooldown = Math.max(0, game.scanCooldown - dt);
  game.cannonCooldown = Math.max(0, game.cannonCooldown - dt);
  if (!game.scanPulse) return;
  const pulse = game.scanPulse;
  pulse.r += dt * 620;
  for (const site of sector().sites) {
    const distance = dist(pulse.x, pulse.y, site.x, site.y);
    if (distance <= pulse.r && distance <= pulse.max && discover(site)) {
      pulse.found++;
      sound.discover();
    }
  }
  if (pulse.r >= pulse.max) {
    toast(pulse.found ? `◎ Scan complete — ${pulse.found} new signal${pulse.found > 1 ? 's' : ''}` : '◎ Scan complete',
      pulse.found ? 'Click a signal to plot a course.' : 'Nothing new in range. Burn deeper.');
    game.scanPulse = null;
  }
}

function updatePrompt() {
  if (game.mode !== 'play') return;
  const site = nearestInteractable();
  if (site && site.discovered) {
    const verb = SITE_KINDS[site.kind].verb;
    setPrompt(`<kbd>E</kbd> ${verb} <strong>${site.name}</strong> · <kbd>Q</kbd> scan · <kbd>G</kbd> autopilot · <kbd>M</kbd> chart`);
  } else if (site) {
    setPrompt(`Unresolved signal in reach — <kbd>E</kbd> to investigate · <kbd>Q</kbd> scan`);
  } else if (game.fuel < 18) {
    setPrompt(`⚠ Fuel low — dock at a station to refuel · <kbd>M</kbd> chart shows the way`);
  } else {
    setPrompt(`<kbd>W A S D</kbd> thrust · <kbd>Q</kbd> scan · click a site to plot · <kbd>G</kbd> autopilot · <kbd>E</kbd> interact`);
  }
}

function update(dt) {
  game.time += dt;
  if (game.mode === 'play' && !game.paused) {
    updateShip(dt);
    updateComet(dt);
    updateDrones(dt);
    updateBolts(dt);
    updateScan(dt);
    game.solTimer += dt;
    game.supplies = Math.max(0, game.supplies - dt * 0.075);
    if (game.solTimer >= 75) {
      game.solTimer = 0;
      game.sol++;
      game.supplies = Math.max(0, game.supplies - 4);
      logEntry(game, `Sol ${game.sol} begins`, game.supplies < 18 ? 'Supplies run thin' : 'The crew keeps the log');
      if (game.supplies <= 0) damageHull(4, 'Empty stores starved the expedition.');
    }
    updatePrompt();
  }
  for (const particle of game.particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vx *= Math.exp(-1.6 * dt);
    particle.vy *= Math.exp(-1.6 * dt);
    particle.life -= dt;
  }
  game.particles = game.particles.filter((particle) => particle.life > 0);
  for (const floaterItem of game.floaters) {
    floaterItem.y -= dt * 34;
    floaterItem.life -= dt;
  }
  game.floaters = game.floaters.filter((floaterItem) => floaterItem.life > 0);

  // Camera eases after the ship, leaning into its drift.
  const target = makeCamera(canvas, {
    x: game.ship.x + game.ship.vx * 0.55,
    y: game.ship.y + game.ship.vy * 0.55,
  });
  game.camera.x += (target.x - game.camera.x) * Math.min(1, dt * 3.4);
  game.camera.y += (target.y - game.camera.y) * Math.min(1, dt * 3.4);
  renderHud(game);
}

let lastFrame = performance.now();
function frame(now) {
  const dt = clamp((now - lastFrame) / 1000, 0, 0.033);
  lastFrame = now;
  update(dt);
  drawScene(ctx, game, game.time);
  requestAnimationFrame(frame);
}

// ---------- screenshot staging (?shot=combat|gate|station|chart|cover|survey) ----------
// Real renders of the real game, posed at its best moments — the same
// courtesy every maker extends a cover shot. Action frames first: a named
// threat, its distance, its counter, all legible in one glance.
function completeSectorsBefore(index) {
  for (let i = 0; i < index; i++) {
    for (const site of game.world.sectors[i].sites) { site.discovered = true; site.surveyed = true; }
  }
}

function stageShot(name) {
  game.mode = 'play';
  hideOverlays();
  if (name === 'combat') {
    // Choir of Ice: guardians object to the relic run. Ship mid-burn,
    // bolts both ways, every drone named and ranged on screen.
    enterSector(3, false);
    completeSectorsBefore(3);
    game.keys = 3;
    const sites = sector().sites;
    sites.forEach((site, index) => {
      if (index % 5 !== 4) site.discovered = true;
      if (index % 3 === 0) site.surveyed = true;
    });
    const planet = sites.filter((site) => site.kind === 'planet')
      .sort((a, b) => b.radius - a.radius)[0];
    planet.discovered = true;
    planet.surveyed = true;
    planet.ringed = true;
    planet.radius = 108;
    planet.x = 1780; planet.y = 1020;
    const moon = sites.find((site) => site.kind === 'moon');
    moon.discovered = true; moon.surveyed = true;
    moon.x = planet.x - 610; moon.y = planet.y + 210; moon.radius = 42;
    const rocks = sites.find((site) => site.kind === 'asteroid');
    rocks.discovered = true;
    rocks.x = planet.x + 160; rocks.y = planet.y + 340;
    const derelict = sites.find((site) => site.kind === 'derelict');
    derelict.discovered = true;
    derelict.x = planet.x - 500; derelict.y = planet.y + 380;
    const relic = sites.find((site) => site.kind === 'relic');
    relic.discovered = true;
    // Pose the lane: unstaged sites wait far south, out of the action frame.
    sites.filter((site) => ![planet, moon, rocks, derelict, relic].includes(site))
      .forEach((site, i) => { site.x = 350 + i * 230; site.y = 2220; });
    game.ship.x = planet.x - 250;
    game.ship.y = planet.y + 165;
    game.ship.vx = 150;
    game.ship.vy = -105;
    game.ship.angle = Math.atan2(-105, 150);
    game.ship.thrust = 0.95;
    game.ship.hurtTimer = 1.4;
    game.autopilot = true;
    game.selectedId = relic.id;
    game.fuel = 57; game.maxFuel = 170;
    game.hull = 71; game.maxHull = 130;
    game.supplies = 44; game.ore = 16; game.data = 28;
    game.credits = 842; game.sol = 14; game.cargoCap = 65;
    game.upgrades = { engine: 2, scanner: 2, tanks: 2, plating: 1, cargo: 1, laser: 2, aegis: 2, tractor: 1 };
    const sx = game.ship.x, sy = game.ship.y;
    const aimAt = (x, y) => Math.atan2(sy - y, sx - x);
    game.drones = [
      { x: sx + 355, y: sy - 35, vx: -60, vy: 45, angle: aimAt(sx + 355, sy - 35), hp: 5, hpMax: 9, seed: 0.4, fireTimer: 0.9, name: 'ISOLDE “Ice Choir”', bounty: 275 },
      { x: sx + 110, y: sy + 220, vx: -45, vy: -30, angle: aimAt(sx + 110, sy + 220), hp: 7, hpMax: 8, seed: 1.7, fireTimer: 1.3, name: 'FENN “Glass Fang”', bounty: 240 },
      { x: sx - 265, y: sy - 145, vx: 55, vy: 40, angle: aimAt(sx - 265, sy - 145), hp: 6, hpMax: 7, seed: 3.1, fireTimer: 1.1, name: 'ORLA “Slow Lightning”', bounty: 205 },
    ];
    // Squall river + comet train share the frame: every system legible.
    sector().squalls[0].x = sx - 30; sector().squalls[0].y = sy + 150;
    sector().squalls[0].angle = -0.5; sector().squalls[0].r = 380;
    sector().squalls[1].x = sx - 700; sector().squalls[1].y = sy - 500;
    sector().comet.x = sx - 335; sector().comet.y = sy - 212;
    sector().comet.vx = 85; sector().comet.vy = 16; sector().comet.harvestedAt = 1e9;
    const bolt = (x, y, tx, ty, friendly, speed) => {
      const a = Math.atan2(ty - y, tx - x);
      return { x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, friendly, life: 1.1 };
    };
    game.bolts = [
      bolt(sx + 80, sy - 14, sx + 355, sy - 35, true, 760),
      bolt(sx + 175, sy - 22, sx + 355, sy - 35, true, 760),
      bolt(sx + 272, sy - 30, sx + 355, sy - 35, true, 760),
      bolt(sx + 300, sy - 28, sx, sy, false, 520),
      bolt(sx + 88, sy + 168, sx, sy, false, 520),
      bolt(sx - 228, sy - 142, sx, sy, false, 520),
    ];
    burst(sx + 355, sy - 35, '#ff7d9c', 44, 230);
    burst(sx, sy, '#ff7d9c', 18, 170);
    burst(rocks.x, rocks.y, '#ffb37d', 16, 140);
    game.floaters.push(
      { x: sx - 60, y: sy + 92, text: '☠ TAM “Widow-Maker” DOWN · +170 cr BOUNTY', color: '#ffd97a', life: 1.7 },
      { x: moon.x, y: moon.y - moon.radius - 30, text: '✦ CHARTED', color: '#7dffd4', life: 1.7 },
    );
    game.scanPulse = { x: sx, y: sy, r: 130, max: 920, found: 2 };
    game.log = [
      { sol: 14, title: 'TAM “Widow-Maker” down', detail: '+170 credits bounty claimed', tone: 'good' },
      { sol: 14, title: 'Comet Isolde intercepted', detail: '+18 supplies, +6 data from comet ice', tone: 'good' },
      { sol: 14, title: 'Entered Choir of Ice', detail: 'Frozen harmonics · thin supplies, deep data', tone: 'good' },
      { sol: 13, title: 'Star Key 3 of 5 recovered', detail: 'Relic of the Ember Crown', tone: 'good' },
      { sol: 12, title: 'The Listening Dark', detail: 'Followed the echo, hull scarred', tone: '' },
      { sol: 11, title: 'Survey data sold', detail: '+364 credits — the chart grows', tone: 'good' },
    ];
    toast('⚠ ISOLDE “Ice Choir” · bounty 275 cr', 'Ace guardians of the relic — F fires the pulse cannon. Aegis shield ready.');
  } else if (name === 'gate') {
    // The Ninth Approach: five keys aboard, the Gate listening, its
    // guardians named and ranged around the portal.
    enterSector(4, false);
    completeSectorsBefore(4);
    game.keys = 5;
    const sites = sector().sites;
    sites.forEach((site, index) => {
      site.discovered = true;
      if (index % 4 !== 3) site.surveyed = true;
    });
    const ninth = sites.find((site) => site.kind === 'ninth');
    ninth.x = 2150; ninth.y = 980;
    const relic = sites.find((site) => site.kind === 'relic');
    relic.surveyed = true;
    relic.x = ninth.x - 430;
    relic.y = ninth.y - 60;
    const planet = sites.filter((site) => site.kind === 'planet')
      .sort((a, b) => b.radius - a.radius)[0];
    planet.ringed = true;
    planet.radius = 96;
    planet.x = ninth.x - 640;
    planet.y = ninth.y + 360;
    const anomaly = sites.find((site) => site.kind === 'anomaly');
    sites.filter((site) => ![ninth, relic, planet, anomaly].includes(site))
      .forEach((site, i) => { site.x = 350 + i * 215; site.y = 2220; });
    anomaly.x = ninth.x + 40;
    anomaly.y = ninth.y + 390;
    game.ship.x = ninth.x - 310;
    game.ship.y = ninth.y + 175;
    ninth.radius = 122;
    game.ship.vx = 42;
    game.ship.vy = -27;
    game.ship.angle = Math.atan2(-88, 135);
    game.ship.thrust = 0.9;
    game.autopilot = true;
    game.selectedId = ninth.id;
    game.fuel = 66; game.maxFuel = 205;
    game.hull = 104; game.maxHull = 160;
    game.supplies = 58; game.ore = 9; game.data = 34;
    game.credits = 1475; game.sol = 19; game.cargoCap = 90;
    game.upgrades = { engine: 3, scanner: 3, tanks: 3, plating: 2, cargo: 2, laser: 2, aegis: 3, tractor: 2 };
    const sx = game.ship.x, sy = game.ship.y;
    const aimAt = (x, y) => Math.atan2(sy - y, sx - x);
    game.drones = [
      { x: sx - 280, y: sy - 135, vx: -35, vy: 40, angle: aimAt(sx - 280, sy - 135), hp: 6, hpMax: 10, seed: 0.9, fireTimer: 1.2, name: 'CASSIAN “Gatekeeper”', bounty: 320 },
      { x: sx + 415, y: sy + 30, vx: -50, vy: 25, angle: aimAt(sx + 415, sy + 30), hp: 8, hpMax: 11, seed: 2.2, fireTimer: 1.5, name: 'THE NINTH WARDEN', bounty: 500 },
      { x: sx - 350, y: sy + 55, vx: 60, vy: 35, angle: aimAt(sx - 350, sy + 55), hp: 7, hpMax: 9, seed: 5.1, fireTimer: 1.4, name: 'ESME “Star-Key Hunter”', bounty: 285 },
    ];
    sector().squalls[0].x = sx - 10; sector().squalls[0].y = sy + 165;
    sector().squalls[0].angle = -0.35; sector().squalls[0].r = 360;
    sector().comet.x = sx - 335; sector().comet.y = sy - 215;
    sector().comet.vx = 85; sector().comet.vy = 14; sector().comet.harvestedAt = 1e9;
    const bolt = (x, y, tx, ty, friendly, speed) => {
      const a = Math.atan2(ty - y, tx - x);
      return { x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, friendly, life: 1.1 };
    };
    game.bolts = [
      bolt(sx + 150, sy - 30, ninth.x + 250, ninth.y + 120, true, 760),
      bolt(sx + 260, sy - 52, ninth.x + 250, ninth.y + 120, true, 760),
      bolt(ninth.x - 472, ninth.y - 140, sx, sy, false, 520),
      bolt(sx - 215, sy - 48, sx, sy, false, 520),
    ];
    burst(ninth.x, ninth.y, '#ffe97d', 42, 230);
    burst(relic.x, relic.y, '#ffe97d', 30, 190);
    burst(sx + 415, sy + 30, '#ff7d9c', 36, 210);
    game.floaters.push(
      { x: sx - 10, y: sy + 115, text: '◆ 5/5 STAR KEYS · GATE OPENING', color: '#ffe97d', life: 1.7 },
      { x: sx + 10, y: sy - 78, text: '⬡ AEGIS BLOCKED THE BOLT', color: '#7dffd4', life: 1.7 },
    );
    game.log = [
      { sol: 19, title: 'Star Key 5 of 5 recovered', detail: 'Relic of the Ninth Cartographer', tone: 'good' },
      { sol: 18, title: 'Entered The Ninth Approach', detail: 'The charts end here · the Gate is listening', tone: 'good' },
      { sol: 18, title: 'NOCT “Folded Hour” down', detail: '+355 credits bounty claimed', tone: 'good' },
      { sol: 17, title: 'Deep Scanner rank 3', detail: '+130 scan range per rank', tone: 'good' },
    ];
    toast('◆ Star Key 5 of 5 — THE NINTH WARDEN objects', 'Bounty 500 cr. All five keys sing. Enter the Gate.');
  } else if (name === 'cover') {
    const sites = sector().sites;
    for (const site of sites) site.discovered = true;
    const planet = sites.find((site) => site.kind === 'planet' && site.ringed)
      || sites.find((site) => site.kind === 'planet');
    planet.surveyed = true;
    sites.filter((site) => site.kind === 'moon').forEach((site) => { site.surveyed = true; });
    // Pose the cover like a busy lane: a moon and bright rocks share the frame.
    const coverMoon = sites.find((site) => site.kind === 'moon');
    coverMoon.x = planet.x - 470;
    coverMoon.y = planet.y - 255;
    const coverRocks = sites.find((site) => site.kind === 'asteroid');
    coverRocks.x = planet.x + 185;
    coverRocks.y = planet.y - 290;
    const coverDerelict = sites.find((site) => site.kind === 'derelict');
    coverDerelict.x = planet.x - 475;
    coverDerelict.y = planet.y + 150;
    game.ship.x = planet.x - 300;
    game.ship.y = planet.y + 185;
    game.ship.vx = 120;
    game.ship.vy = -64;
    game.ship.angle = -0.49;
    game.ship.thrust = 0.8;
    game.selectedId = planet.id;
    game.fuel = 78; game.hull = 92; game.supplies = 54;
    game.ore = 14; game.data = 19; game.credits = 386; game.sol = 3;
    game.scanPulse = { x: game.ship.x, y: game.ship.y, r: 170, max: 980, found: 3 };
    game.log = [
      { sol: 3, title: `${planet.name} surveyed`, detail: `${planet.trait}. +17 data`, tone: 'good' },
      { sol: 3, title: 'Bright Shallows mined', detail: '+16 ore', tone: 'good' },
      { sol: 2, title: 'ISV Paper Saint salvaged', detail: '+118 credits from a quiet hold', tone: 'good' },
      { sol: 2, title: 'Lantern Dock', detail: 'Tanks full, crew fed, cat unbothered', tone: '' },
      { sol: 1, title: 'Expedition launched', detail: 'Five sectors, five keys, one gate', tone: 'good' },
    ];
  } else if (name === 'survey') {
    enterSector(1, false);
    game.drones = [];
    game.keys = 1;
    for (const s of game.world.sectors[0].sites) { s.discovered = true; s.surveyed = true; }
    const sites = sector().sites;
    sites.forEach((site, index) => { if (index % 2 === 0) site.discovered = true; });
    const planet = sites.find((site) => site.kind === 'planet');
    planet.discovered = true;
    planet.surveyed = true;
    game.ship.x = planet.x - planet.radius - 120;
    game.ship.y = planet.y + 70;
    game.ship.angle = 0.35;
    game.ship.thrust = 0.45;
    game.selectedId = planet.id;
    game.fuel = 64; game.hull = 84; game.supplies = 47;
    game.ore = 11; game.data = 26; game.credits = 512; game.sol = 6;
    game.upgrades.scanner = 1;
    burst(planet.x, planet.y, '#7dffd4', 30, 160);
    game.floaters.push({ x: planet.x, y: planet.y - planet.radius - 34, text: `+${planet.richness + 5} data`, color: '#7dffd4', life: 1.7 });
    game.log = [
      { sol: 6, title: `${planet.name} surveyed`, detail: `${planet.trait}. +${planet.richness + 5} data`, tone: 'good' },
      { sol: 5, title: 'Star Key 1 of 5 recovered', detail: 'Relic of the First Lantern', tone: 'good' },
      { sol: 5, title: 'Entered Vesper Reach', detail: 'Violet dusk lanes · richer ore', tone: 'good' },
      { sol: 4, title: 'The Listening Dark', detail: 'Followed the echo, hull scarred', tone: '' },
    ];
    toast(`✦ ${planet.name} charted`, DISCOVERY_LINES[0]);
  } else if (name === 'station') {
    enterSector(2, false);
    game.drones = [];
    completeSectorsBefore(2);
    game.keys = 2;
    const station = sector().sites.find((site) => site.kind === 'station');
    sector().sites.forEach((site, index) => {
      if (index % 5 !== 4) site.discovered = true;
      if (index % 2 === 0) site.surveyed = true;
    });
    game.ship.x = station.x + 190;
    game.ship.y = station.y - 120;
    game.ship.angle = 2.4;
    game.selectedId = station.id;
    game.fuel = 52; game.maxFuel = 170;
    game.hull = 88; game.maxHull = 130;
    game.supplies = 41;
    game.ore = 24; game.data = 31; game.credits = 1180; game.sol = 12;
    game.upgrades = { engine: 2, scanner: 2, tanks: 2, plating: 1, cargo: 2, laser: 1, aegis: 1, tractor: 2 };
    game.cargoCap = 90;
    game.log = [
      { sol: 12, title: 'Survey data sold', detail: '+403 credits — the chart grows', tone: 'good' },
      { sol: 11, title: 'Star Key 2 of 5 recovered', detail: 'Relic of the Vesper Bell', tone: 'good' },
      { sol: 11, title: 'KADE “Ember Jackal” down', detail: '+195 credits bounty claimed', tone: 'good' },
      { sol: 10, title: 'Entered The Ember Shoals', detail: 'Hot dust, bright rocks', tone: 'good' },
    ];
    dockAt(station);
  } else if (name === 'chart') {
    enterSector(3, false);
    game.drones = [];
    completeSectorsBefore(3);
    game.keys = 3;
    sector().sites.forEach((site, index) => {
      site.discovered = true;
      if (index % 2 === 0) site.surveyed = true;
    });
    game.ship.x = WORLD.width / 2 - 240;
    game.ship.y = WORLD.height / 2 + 160;
    game.ship.angle = -0.6;
    game.fuel = 121; game.maxFuel = 170;
    game.hull = 112; game.maxHull = 130;
    game.supplies = 63;
    game.ore = 12; game.data = 27; game.credits = 1020; game.sol = 15;
    game.cargoCap = 65;
    game.upgrades = { engine: 2, scanner: 2, tanks: 2, plating: 1, cargo: 1, laser: 2, aegis: 2, tractor: 1 };
    game.log = [
      { sol: 15, title: 'Entered Choir of Ice', detail: 'Frozen harmonics · thin supplies, deep data', tone: 'good' },
      { sol: 14, title: 'Star Key 3 of 5 recovered', detail: 'Relic of the Ember Crown', tone: 'good' },
      { sol: 13, title: 'Deep Scanner rank 2', detail: '+130 scan range per rank', tone: 'good' },
      { sol: 12, title: 'Survey data sold', detail: '+403 credits — the chart grows', tone: 'good' },
    ];
    game.mode = 'chart';
    renderChartLegend(game);
    drawChart(chartCtx, game);
    showOverlay('overlay-chart');
  }
  if (name === 'combat' || name === 'gate' || name === 'cover' || name === 'survey') {
    game.paused = true;
    game.ship.shieldReady = game.upgrades.aegis > 0;
    setPrompt('<kbd>F</kbd> pulse cannon · <kbd>Q</kbd> scan · <kbd>G</kbd> autopilot · <kbd>E</kbd> interact · <kbd>M</kbd> chart');
  }
  game.camera = makeCamera(canvas, game.ship);
  renderLog(game);
  renderHud(game);
}

// ---------- boot ----------
resizeCanvas();
enterSector(0, false);
game.log = [
  { sol: 1, title: 'The chart ends at a gate', detail: 'Five keys, five sectors', tone: '' },
  { sol: 1, title: 'Lantern Dock astern', detail: 'Tanks full, crew fed', tone: '' },
];
renderLog(game);
renderHud(game);
const shot = params.get('shot');
if (shot) stageShot(shot);
requestAnimationFrame(frame);
