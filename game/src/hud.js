// HUD: the ship's ledger, orders, plotted course and discovery log.
// Everything the screenshots must prove — resources, progress, findings —
// is written here in plain figures, updated every frame it changes.

import { clamp, fmt, romanNumeral } from './rng.js';
import { SITE_KINDS, UPGRADES } from './catalog.js';
import { chartedFraction, totalCharted } from './world.js';

const $ = (id) => document.getElementById(id);

export function logEntry(game, title, detail, tone = '') {
  game.log.unshift({ sol: game.sol, title, detail, tone });
  game.log = game.log.slice(0, 9);
  renderLog(game);
}

export function renderLog(game) {
  $('discovery-log').innerHTML = game.log.map((entry) => `
    <li class="${entry.tone}"><span class="when">SOL ${entry.sol}</span> <b>${entry.title}</b>${entry.detail ? ` — ${entry.detail}` : ''}</li>
  `).join('');
}

export function toast(title, detail = '') {
  const box = $('toast');
  box.innerHTML = `${title}${detail ? `<small>${detail}</small>` : ''}`;
  box.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { box.hidden = true; }, 3400);
}

export function objectivesFor(game) {
  const sector = game.world.sectors[game.sectorIndex];
  const known = sector.sites.filter((site) => site.discovered).length;
  const surveyed = sector.sites.filter((site) => site.surveyed).length;
  const relic = sector.sites.find((site) => site.kind === 'relic');
  const list = [
    { text: `Scan and chart <b>${sector.name}</b> (${known}/${sector.sites.length} signals)`, done: known >= sector.sites.length - 2 },
    { text: `Survey <b>3 sites</b> this sector (${Math.min(3, surveyed)}/3)`, done: surveyed >= 3 },
    { text: `Recover the <b>Star Key</b> from ${relic ? relic.name : 'the relic'}`, done: game.keys > game.sectorIndex },
  ];
  if (game.sectorIndex < 4) {
    list.push({ text: `Transit the <b>warp gate</b> to ${game.world.sectors[game.sectorIndex + 1].name}`, done: false });
  } else {
    list.push({ text: `Enter <b>the Ninth Gate</b> with all five Star Keys (${game.keys}/5)`, done: false });
  }
  return list;
}

function setMeter(barId, valueId, value, max) {
  const bar = $(barId);
  const fraction = clamp(value / max, 0, 1);
  bar.style.width = `${fraction * 100}%`;
  bar.classList.toggle('low', fraction < 0.28);
  $(valueId).textContent = fmt(value);
}

export function renderHud(game) {
  const totals = totalCharted(game.world);
  $('stat-sol').textContent = game.sol;
  $('stat-credits').textContent = fmt(game.credits);
  $('stat-keys').textContent = '◆'.repeat(game.keys) + '◇'.repeat(5 - game.keys);
  $('stat-charted').textContent = `${Math.round(totals.fraction * 100)}%`;
  $('sector-kicker').textContent = `SECTOR ${romanNumeral(game.sectorIndex + 1)} OF V`;
  $('sector-name').textContent = game.world.sectors[game.sectorIndex].name;
  $('sector-note').textContent = game.world.sectors[game.sectorIndex].note;

  setMeter('bar-fuel', 'val-fuel', game.fuel, game.maxFuel);
  setMeter('bar-hull', 'val-hull', game.hull, game.maxHull);
  setMeter('bar-supplies', 'val-supplies', game.supplies, 100);
  $('val-ore').textContent = fmt(game.ore);
  $('val-data').textContent = fmt(game.data);
  $('val-cargo').textContent = `${fmt(game.ore + game.data)}/${game.cargoCap}`;
  const speed = Math.hypot(game.ship.vx, game.ship.vy);
  $('val-speed').textContent = fmt(speed / 6);
  $('ship-state').textContent = game.autopilot ? 'AUTOPILOT'
    : game.ship.thrust > 0.05 ? 'BURNING' : speed > 24 ? 'DRIFTING' : 'HOLDING';
  $('coords').textContent = `x ${fmt(game.ship.x / 10)} · y ${fmt(game.ship.y / 10)} · ${game.world.sectors[game.sectorIndex].name}`;
  $('btn-autopilot').classList.toggle('armed', game.autopilot);

  $('objective-list').innerHTML = objectivesFor(game)
    .map((objective) => `<li class="${objective.done ? 'done' : ''}">${objective.text}</li>`)
    .join('');

  $('sector-ledger').innerHTML = game.world.sectors.map((sector, index) => {
    const fraction = chartedFraction(game.world, index);
    const key = game.keys > index ? '◆' : '◇';
    const here = index === game.sectorIndex ? ' here' : '';
    return `<div class="ledger-chip${here}" title="${sector.name}"><span class="key">${key}</span><strong>${romanNumeral(index + 1)}</strong><span class="pct">${Math.round(fraction * 100)}%</span></div>`;
  }).join('');

  renderTarget(game);
}

export function renderTarget(game) {
  const sector = game.world.sectors[game.sectorIndex];
  const site = sector.sites.find((candidate) => candidate.id === game.selectedId);
  const body = $('target-body');
  if (!site) {
    body.textContent = 'No course plotted. Scan with Q, then click a signal.';
    return;
  }
  const kind = SITE_KINDS[site.kind];
  const distance = Math.round(Math.hypot(site.x - game.ship.x, site.y - game.ship.y) / 10);
  if (!site.discovered) {
    body.innerHTML = `
      <div class="t-kind">UNRESOLVED SIGNAL</div>
      <div class="t-name">Unknown contact</div>
      <div class="t-meta">${distance} km · scan closer to resolve it. Fuel to reach ≈ ${Math.max(2, Math.round(distance / 14))}.</div>`;
    return;
  }
  const state = site.depleted ? 'Depleted — nothing left to take.'
    : site.surveyed ? 'Charted. The log holds its measure.'
    : site.kind === 'planet' || site.kind === 'moon' ? `Unsurveyed — ${site.trait}.`
    : site.kind === 'station' ? 'Trade, refuel, repair and refit here.'
    : site.kind === 'relic' ? 'A Star Key sleeps here. Drones may object.'
    : site.kind === 'gate' ? 'Transit onward once this sector\'s key is yours.'
    : site.kind === 'ninth' ? 'Five keys turn this lock. Nothing else does.'
    : `Richness ${site.richness} · danger ${'▲'.repeat(site.danger) || '—'}`;
  body.innerHTML = `
    <div class="t-kind">${kind.glyph} ${kind.label}</div>
    <div class="t-name">${site.name}</div>
    <div class="t-meta">${distance} km · ${state}</div>`;
}

export function setPrompt(html) {
  $('prompt-text').innerHTML = html;
}

export function showOverlay(id) {
  for (const overlay of document.querySelectorAll('.overlay')) overlay.hidden = overlay.id !== id;
}
export function hideOverlays() {
  for (const overlay of document.querySelectorAll('.overlay')) overlay.hidden = true;
}

export function renderStation(game, station, actions) {
  $('station-name').textContent = station.name;
  $('station-wallet').textContent =
    `${fmt(game.credits)} credits · fuel ${fmt(game.fuel)}/${game.maxFuel} · hull ${fmt(game.hull)}/${game.maxHull} · ore ${fmt(game.ore)}×9=${fmt(game.ore * 9)} cr · data ${fmt(game.data)}×13=${fmt(game.data * 13)} cr · sell-all = ${fmt(game.ore * 9 + game.data * 13)} cr`;
  const services = [
    { id: 'refuel', name: '⛽ Refuel to full', hint: `${Math.max(0, Math.ceil((game.maxFuel - game.fuel) * 0.55))} credits`, disabled: game.fuel >= game.maxFuel - 1 },
    { id: 'repair', name: '⛨ Repair hull', hint: `${Math.max(0, Math.ceil((game.maxHull - game.hull) * 0.8))} credits`, disabled: game.hull >= game.maxHull - 1 },
    { id: 'supplies', name: '▣ Restock supplies +40', hint: '45 credits', disabled: game.supplies >= 99 },
    { id: 'sell-ore', name: `◆ Sell ore (${fmt(game.ore)})`, hint: `${fmt(game.ore)} × 9 cr = ${fmt(game.ore * 9)} credits`, disabled: game.ore <= 0 },
    { id: 'sell-data', name: `✦ Sell survey data (${fmt(game.data)})`, hint: `${fmt(game.data)} × 13 cr = ${fmt(game.data * 13)} credits`, disabled: game.data <= 0 },
  ];
  $('station-services').innerHTML = services.map((service) => `
    <button class="shop-row" data-service="${service.id}" ${service.disabled ? 'disabled' : ''}>
      <span class="grow">${service.name}<small>${service.hint}</small></span>
    </button>`).join('');
  $('station-upgrades').innerHTML = UPGRADES.map((upgrade) => {
    const rank = game.upgrades[upgrade.id] || 0;
    const price = Math.round(upgrade.base * Math.pow(1.65, rank));
    const maxed = rank >= 4;
    return `
    <button class="shop-row" data-upgrade="${upgrade.id}" ${maxed || game.credits < price ? 'disabled' : ''}>
      <span class="grow">${upgrade.icon} ${upgrade.name} <span class="pips">${'●'.repeat(rank)}${'○'.repeat(4 - rank)}</span>
      <small>${upgrade.blurb}</small></span>
      <span class="price">${maxed ? 'MAX' : `${price} cr`}</span>
    </button>`;
  }).join('');
  for (const button of document.querySelectorAll('[data-service]')) {
    button.onclick = () => actions.service(button.dataset.service);
  }
  for (const button of document.querySelectorAll('[data-upgrade]')) {
    button.onclick = () => actions.upgrade(button.dataset.upgrade);
  }
}

export function renderEvent(event, onChoice) {
  $('event-kicker').textContent = event.kicker;
  $('event-title').textContent = event.title;
  $('event-copy').textContent = event.copy;
  $('event-choices').innerHTML = event.choices.map((choice, index) => `
    <button data-choice="${index}">${choice.label}<small>${choice.hint}</small></button>`).join('');
  for (const button of document.querySelectorAll('[data-choice]')) {
    button.onclick = () => onChoice(event.choices[Number(button.dataset.choice)]);
  }
}

export function renderChartLegend(game) {
  const sector = game.world.sectors[game.sectorIndex];
  $('chart-sector-label').textContent = `SECTOR ${romanNumeral(game.sectorIndex + 1)} OF V`;
  $('chart-title').textContent = sector.name;
  $('chart-legend').innerHTML = Object.values(SITE_KINDS)
    .map((kind) => `<span><b style="color:${kind.color}">${kind.glyph}</b> ${kind.label.toLowerCase()}</span>`)
    .join('');
}
