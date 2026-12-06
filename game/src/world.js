// World generation: five sectors, ninety sites, one honest map.
// Positions are seeded and spaced so every route is a real decision:
// rich sites sit far from stations, relics hide behind hazards.

import { makeRng, clamp, dist, hashUnit } from './rng.js';
import {
  WORLD, SECTORS, PLANET_NAMES, MOON_NAMES, STATION_NAMES, DERELICT_NAMES,
  ANOMALY_NAMES, ASTEROID_NAMES, RELIC_NAMES, PLANET_TRAITS, SQUALL_NAMES, COMET_NAMES,
} from './catalog.js';

const PLANET_PALETTES = [
  ['#7de8ff', '#1e7fa8', '#0b3a5e'], ['#ffd97a', '#d98a3e', '#7a3a14'],
  ['#9dffb0', '#2e9e6e', '#0e4a34'], ['#ffb3d9', '#c45e9e', '#5e1e4a'],
  ['#c8b8ff', '#6e5ec8', '#2a1e63'], ['#ffe9c8', '#c8a86e', '#6e4a24'],
  ['#8ff2e0', '#1e8a8a', '#0b3a4a'], ['#ffb37d', '#c85e2e', '#5e2410'],
];

function spacedPoint(rng, placed, minGap, margin = 190) {
  let best = null;
  let bestScore = -1;
  for (let attempt = 0; attempt < 60; attempt++) {
    const x = rng.range(margin, WORLD.width - margin);
    const y = rng.range(margin, WORLD.height - margin);
    let nearest = Infinity;
    for (const other of placed) nearest = Math.min(nearest, dist(x, y, other.x, other.y));
    if (nearest > bestScore) { bestScore = nearest; best = { x, y }; }
    if (nearest >= minGap) break;
  }
  return best;
}

function makeSite(rng, sectorIndex, kind, name, point, extra = {}) {
  const richness = SECTORS[sectorIndex].richness;
  return {
    id: `${sectorIndex}-${kind}-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`,
    sector: sectorIndex,
    kind,
    name,
    x: point.x,
    y: point.y,
    radius: extra.radius ?? 34,
    palette: PLANET_PALETTES[Math.floor(hashUnit(name) * PLANET_PALETTES.length)],
    trait: rng.pick(PLANET_TRAITS),
    ringed: rng.chance(0.34),
    discovered: false,
    surveyed: false,
    depleted: false,
    richness: Math.round(rng.range(6, 16) * richness),
    danger: clamp(SECTORS[sectorIndex].hazard + rng.int(-1, 1), 0, 5),
    seed: hashUnit(name + sectorIndex),
    ...extra,
  };
}

export function generateWorld(seed = 20261204) {
  const rng = makeRng(seed);
  const planetNames = rng.shuffle(PLANET_NAMES);
  const moonNames = rng.shuffle(MOON_NAMES);
  const derelictNames = rng.shuffle(DERELICT_NAMES);
  const anomalyNames = rng.shuffle(ANOMALY_NAMES);
  const asteroidNames = rng.shuffle(ASTEROID_NAMES);
  let planetAt = 0, moonAt = 0, derelictAt = 0, anomalyAt = 0, asteroidAt = 0;

  const sectors = SECTORS.map((definition, sectorIndex) => {
    const placed = [];
    const sites = [];
    const add = (kind, name, extra, minGap = 330) => {
      const point = spacedPoint(rng, placed, minGap);
      placed.push(point);
      const site = makeSite(rng, sectorIndex, kind, name, point, extra);
      sites.push(site);
      return site;
    };

    // Entry point: a friendly station near the south-west, always charted.
    const home = { x: 420 + sectorIndex * 60, y: WORLD.height - 420 };
    placed.push(home);
    const station = makeSite(rng, sectorIndex, 'station', STATION_NAMES[sectorIndex], home, { radius: 40 });
    station.discovered = true;
    sites.push(station);

    for (let i = 0; i < 5; i++) {
      add('planet', planetNames[planetAt++ % planetNames.length], { radius: rng.range(58, 94) });
    }
    for (let i = 0; i < 3; i++) {
      add('moon', moonNames[moonAt++ % moonNames.length], { radius: rng.range(30, 46) }, 280);
    }
    for (let i = 0; i < 3; i++) {
      add('asteroid', asteroidNames[asteroidAt++ % asteroidNames.length], { radius: 62 }, 300);
    }
    for (let i = 0; i < 2; i++) {
      add('derelict', derelictNames[derelictAt++ % derelictNames.length], { radius: 38 }, 300);
    }
    for (let i = 0; i < 2; i++) {
      add('anomaly', anomalyNames[anomalyAt++ % anomalyNames.length], { radius: 54 }, 340);
    }
    if (sectorIndex > 0) {
      add('station', STATION_NAMES[5 + ((sectorIndex - 1) % 3)], { radius: 40 }, 520);
    }

    // The relic: far corner, the sector's Star Key.
    const relicPoint = { x: WORLD.width - rng.range(320, 560), y: rng.range(300, 560) };
    placed.push(relicPoint);
    sites.push(makeSite(rng, sectorIndex, 'relic', RELIC_NAMES[sectorIndex], relicPoint, { radius: 50 }));

    // Warp gate onward (or the Ninth Gate itself in the last sector).
    if (sectorIndex < SECTORS.length - 1) {
      const gatePoint = { x: WORLD.width - 300, y: WORLD.height - 340 };
      sites.push(makeSite(rng, sectorIndex, 'gate', `Gate to ${SECTORS[sectorIndex + 1].name}`, gatePoint, { radius: 60 }));
    } else {
      const ninthPoint = { x: WORLD.width - 380, y: 420 };
      sites.push(makeSite(rng, sectorIndex, 'ninth', 'The Ninth Gate', ninthPoint, { radius: 98 }));
    }

    // Ambient dressing: nebula blobs, dust lanes, background stars.
    const nebulae = Array.from({ length: 18 }, () => ({
      x: rng.range(0, WORLD.width), y: rng.range(0, WORLD.height),
      r: rng.range(320, 780), tone: rng.int(0, 2), alpha: rng.range(0.22, 0.42),
    }));
    const stars = Array.from({ length: 950 }, () => ({
      x: rng.range(0, WORLD.width), y: rng.range(0, WORLD.height),
      r: rng.range(0.7, 3.1), tw: rng.range(0, Math.PI * 2),
    }));
    const rocks = Array.from({ length: 230 }, () => ({
      x: rng.range(0, WORLD.width), y: rng.range(0, WORLD.height),
      r: rng.range(2, 9), spin: rng.range(0, Math.PI * 2),
    }));

    // Two ion squalls per sector: ride one for free drift, no fuel burned.
    const squalls = [0, 1].map((i) => ({
      name: SQUALL_NAMES[sectorIndex * 2 + i],
      x: rng.range(500, WORLD.width - 500), y: rng.range(420, WORLD.height - 420),
      r: rng.range(300, 430), angle: rng.range(0, Math.PI * 2), seed: rng.range(0, 9),
    }));
    // One named comet train crosses each sector; intercept it for ice.
    const comet = {
      name: COMET_NAMES[sectorIndex],
      x: rng.range(0, WORLD.width), y: rng.range(300, WORLD.height - 300),
      vx: rng.range(55, 95) * (rng.chance(0.5) ? 1 : -1), vy: rng.range(-26, 26),
      harvestedAt: -999,
    };
    return { ...definition, index: sectorIndex, sites, nebulae, stars, rocks, squalls, comet, home };
  });

  return { seed, sectors };
}

export function sectorSites(world, sectorIndex) {
  return world.sectors[sectorIndex].sites;
}

export function chartedFraction(world, sectorIndex) {
  const sites = sectorSites(world, sectorIndex);
  const known = sites.filter((site) => site.discovered).length;
  return known / sites.length;
}

export function totalCharted(world) {
  let known = 0;
  let total = 0;
  for (const sector of world.sectors) {
    total += sector.sites.length;
    known += sector.sites.filter((site) => site.discovered).length;
  }
  return { known, total, fraction: known / total };
}

export function nearestSite(world, sectorIndex, x, y, filter = () => true) {
  let best = null;
  let bestDistance = Infinity;
  for (const site of sectorSites(world, sectorIndex)) {
    if (!filter(site)) continue;
    const d = dist(x, y, site.x, site.y);
    if (d < bestDistance) { bestDistance = d; best = site; }
  }
  return { site: best, distance: bestDistance };
}
