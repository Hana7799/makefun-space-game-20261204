// The expedition catalogue: sectors, site kinds, names, upgrades, events.
// Everything the fiction needs lives here so world generation stays honest.

export const WORLD = {
  width: 3400,
  height: 2400,
  interactRange: 150,
  dockRange: 170,
};

export const SECTORS = [
  {
    name: 'The Lantern Shallows',
    note: 'Warm currents · gentle gravity · first survey',
    nebula: ['#0d3a5c', '#0a5a63', '#123f2e'],
    starTint: '#ffe9b8',
    hazard: 0,
    droneCount: 0,
    richness: 1,
  },
  {
    name: 'Vesper Reach',
    note: 'Violet dusk lanes · richer ore · first rogues',
    nebula: ['#2a1a5e', '#4a1e63', '#123a5e'],
    starTint: '#e6d4ff',
    hazard: 1,
    droneCount: 2,
    richness: 1.25,
  },
  {
    name: 'The Ember Shoals',
    note: 'Hot dust, bright rocks · gravity bites here',
    nebula: ['#5e2410', '#6e3410', '#3a1430'],
    starTint: '#ffd9a8',
    hazard: 2,
    droneCount: 3,
    richness: 1.5,
  },
  {
    name: 'Choir of Ice',
    note: 'Frozen harmonics · thin supplies, deep data',
    nebula: ['#0d3a52', '#14506e', '#1a2a63'],
    starTint: '#c8f2ff',
    hazard: 3,
    droneCount: 4,
    richness: 1.8,
  },
  {
    name: 'The Ninth Approach',
    note: 'The charts end here · the Gate is listening',
    nebula: ['#1a0d3a', '#3a1452', '#0d2a4a'],
    starTint: '#ffe9b8',
    hazard: 4,
    droneCount: 5,
    richness: 2.2,
  },
];

export const SITE_KINDS = {
  planet: { label: 'PLANET', glyph: '●', color: '#5ec8ff', verb: 'Survey' },
  moon: { label: 'MOON', glyph: '◐', color: '#c8d8e8', verb: 'Survey' },
  station: { label: 'STATION', glyph: '✚', color: '#43e8c8', verb: 'Dock' },
  derelict: { label: 'DERELICT', glyph: '⚓', color: '#ffc95e', verb: 'Salvage' },
  anomaly: { label: 'ANOMALY', glyph: '◎', color: '#ff7d9c', verb: 'Investigate' },
  asteroid: { label: 'ASTEROID FIELD', glyph: '◆', color: '#ffb37d', verb: 'Mine' },
  relic: { label: 'RELIC', glyph: '♛', color: '#ffe97d', verb: 'Recover' },
  gate: { label: 'WARP GATE', glyph: '✦', color: '#b48cff', verb: 'Transit' },
  ninth: { label: 'THE NINTH GATE', glyph: '✺', color: '#ffffff', verb: 'Enter' },
};

export const PLANET_NAMES = [
  'Aurelune', 'Brinefall', 'Cindervale', 'Duskharbor', 'Emberlyn', 'Frostmere',
  'Glimmerdeep', 'Hallowmere', 'Iverness', 'Juniper Vale', 'Kestrel Prime',
  'Lumenreach', 'Mirelight', 'Nacre', 'Ondine', 'Pale Threnody', 'Quillrest',
  'Rookhaven', 'Sablemere', 'Tideglass', 'Umbraline', 'Vesperine', 'Willowshade',
  'Xanthe', 'Yarrow Deep', 'Zephyria', 'Aldermere', 'Beryl', 'Copperfield',
  'Dunmore', 'Evershade', 'Fenwick', 'Garnet Hollow', 'Heliotrope', 'Inkwell',
];
export const MOON_NAMES = [
  'Little Lantern', 'Pale Sister', 'Moth', 'Cinder Pup', 'Glass Eel', 'Tallow',
  'Widow\'s Pearl', 'Button', 'Slow Comet', 'Paper Moon', 'Ashling', 'Fennel',
  'Low Bell', 'Marrow', 'Tinsel', 'Undertow', 'Velvet', 'Wick',
];
export const STATION_NAMES = [
  'Lantern Dock', 'Vesper Exchange', 'Ember Anchorage', 'Choir Station',
  'Last Ledger', 'Pilgrim\'s Rest', 'The Brass Teapot', 'Ninth Tollhouse',
];
export const DERELICT_NAMES = [
  'ISV Paper Saint', 'HS Moth-Eaten', 'The Gilded Eel', 'ISV Second Breakfast',
  'HS Cartographer\'s Regret', 'The Velvet Abacus', 'ISV Low Chorus',
  'HS Brass Widow', 'The Patient Comet', 'ISV Ninth Bell',
];
export const ANOMALY_NAMES = [
  'The Listening Dark', 'A Choir of Static', 'The Folded Hour', 'Mirror Shoal',
  'The Patient Eye', 'Graveyard of Echoes', 'The Hollow Star', 'Slow Lightning',
];
export const ASTEROID_NAMES = [
  'Bright Shallows', 'The Gilded Rubble', 'Copper Teeth', 'The Slow Harvest',
  'Widow\'s Jewelry', 'Ember Gravel', 'The Tolling Rocks', 'Glass Orchard',
];
export const RELIC_NAMES = [
  'Relic of the First Lantern', 'Relic of the Vesper Bell', 'Relic of the Ember Crown',
  'Relic of the Ice Choir', 'Relic of the Ninth Cartographer',
];

export const PLANET_TRAITS = [
  'teal seas under copper clouds', 'a ring of slow silver rain',
  'forests that glow at dusk', 'salt flats singing in the wind',
  'one continent, shaped like a key', 'storms that keep perfect time',
  'glass deserts and warm rain', 'a moon-shadow that never moves',
  'rivers running uphill to a bright pole', 'orchards of black crystal',
  'a sky the colour of old brass', 'tides that answer the ship\'s lights',
];

export const DISCOVERY_LINES = [
  'Survey drones return with a coastline no chart has named.',
  'The spectrograph paints a rich, patient world.',
  'Old beacon code repeats beneath the weather.',
  'Something down there is keeping the lights on.',
  'The magnetosphere hums in a major key.',
  'A garden of signal towers, all facing the Gate.',
  'The crew names a mountain after the ship\'s cat.',
  'Gravity here feels like a held breath.',
];

export const UPGRADES = [
  { id: 'engine', name: 'Ion Sails', icon: '➤', blurb: '+18% thrust and top speed per rank', base: 90 },
  { id: 'scanner', name: 'Deep Scanner', icon: '◎', blurb: '+130 scan range per rank', base: 80 },
  { id: 'tanks', name: 'Long Tanks', icon: '⛽', blurb: '+35 max fuel per rank', base: 85 },
  { id: 'plating', name: 'Warden Plating', icon: '⛨', blurb: '+30 max hull per rank', base: 95 },
  { id: 'cargo', name: 'Wide Hold', icon: '▣', blurb: '+25 cargo space per rank', base: 70 },
  { id: 'laser', name: 'Harvest Laser', icon: '✦', blurb: '+60% mining yield, stronger cannon', base: 100 },
];

export const EVENT_DECK = [
  {
    kicker: 'ANOMALY',
    title: 'The Listening Dark',
    copy: 'Your scan pulse comes back a half-second late, carrying a second voice underneath it — your own, reading coordinates you have not plotted yet.',
    choices: [
      { label: 'Follow the echoed coordinates', hint: 'Risk hull for rich data', effect: 'echo' },
      { label: 'Log it and burn away', hint: 'Safe data, small fuel cost', effect: 'log' },
    ],
  },
  {
    kicker: 'DERELICT',
    title: 'A hold full of brass clocks',
    copy: 'Every clock aboard stopped at the same minute. The cargo manifest is written in a hand very like your own, dated next sol.',
    choices: [
      { label: 'Take the clocks', hint: 'Valuable salvage, something shifts in the dark', effect: 'clocks' },
      { label: 'Take only the manifest', hint: 'Data, no risk', effect: 'manifest' },
    ],
  },
  {
    kicker: 'SIGNAL',
    title: 'A garden of beacons',
    copy: 'Hundreds of tiny beacons bloom as you approach, arranging themselves into an arrow pointing deeper into the sector.',
    choices: [
      { label: 'Trust the arrow', hint: 'Reveal the sector\'s richest site', effect: 'arrow' },
      { label: 'Harvest the beacons', hint: 'Ore and credits, the arrow fades', effect: 'harvest' },
    ],
  },
  {
    kicker: 'ANOMALY',
    title: 'The Folded Hour',
    copy: 'For one folded hour, the ship exists twice. The other Quiet Lantern waves from a parallel lane, its hold visibly fuller than yours.',
    choices: [
      { label: 'Trade with yourself', hint: 'Swap supplies for ore and data', effect: 'trade' },
      { label: 'Wave back and drift on', hint: 'Morale up, supplies stretched', effect: 'wave' },
    ],
  },
  {
    kicker: 'DERELICT',
    title: 'The cartographer\'s cabin',
    copy: 'Charts cover every wall, each one ending at the same unfinished gate. The final page is blank except for your ship\'s name.',
    choices: [
      { label: 'Study the charts', hint: 'Reveal every site in this sector', effect: 'charts' },
      { label: 'Take the brass instruments', hint: 'Credits, and a strange chill', effect: 'instruments' },
    ],
  },
];
