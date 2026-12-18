// ───────────────────────── Voxel Front: Tactics. The numbers: squares, units, the damage table and the map.
// Plain data: nothing here, in rules.js or in ai.js touches three.js or the page, so all three run under Node.

export const N = 16;          // squares a side
export const TILE_M = 6;      // metres a square: 16 of them cross the 96 m table

// cost: what it takes to enter, on foot, on tracks, on wheels (null: nobody can)
export const TERRAIN = {
  road:    { name: 'Road',         cover: 0, cost: { foot: 1, tracks: 1, wheels: 1 } },
  bridge:  { name: 'Bridge',       cover: 0, cost: { foot: 1, tracks: 1, wheels: 1 } },
  plain:   { name: 'Grass',        cover: 1, cost: { foot: 1, tracks: 1, wheels: 2 } },
  woods:   { name: 'Woods',        cover: 2, cost: { foot: 1, tracks: 2, wheels: 3 } },
  town:    { name: 'Town',         cover: 3, cost: { foot: 1, tracks: 1, wheels: 1 } },
  factory: { name: 'Factory',      cover: 3, cost: { foot: 1, tracks: 1, wheels: 1 } },
  hq:      { name: 'Headquarters', cover: 4, cost: { foot: 1, tracks: 1, wheels: 1 } },
  rubble:  { name: 'Rubble',       cover: 1, cost: { foot: 1, tracks: 2, wheels: 3 } },
  river:   { name: 'River',        cover: 0, cost: null },
};
export const isBuilding = t => t === 'town' || t === 'factory' || t === 'hq';

export const UNITS = {
  rifle:  { name: 'Riflemen',    short: 'Rifles',   cost: 1000, move: 3, on: 'foot',   range: [1, 1], captures: true,  indirect: false, blurb: 'Cheap and quick. Take buildings.' },
  rocket: { name: 'Rocket team', short: 'Rockets',  cost: 3000, move: 2, on: 'foot',   range: [1, 1], captures: true,  indirect: false, blurb: 'Take buildings. The answer to tanks.' },
  sniper: { name: 'Sniper team', short: 'Snipers',  cost: 2500, move: 2, on: 'foot',   range: [2, 2], captures: false, indirect: false, blurb: 'Fire from two squares off. No use on tanks.' },
  tank:   { name: 'Tank',        short: 'Tank',     cost: 7000, move: 5, on: 'tracks', range: [1, 1], captures: false, indirect: false, blurb: 'Fast and hard to hurt. Knocks towns down.' },
  arty:   { name: 'Howitzer',    short: 'Howitzer', cost: 6000, move: 3, on: 'wheels', range: [2, 3], captures: false, indirect: true,  blurb: 'Fires two or three squares, or moves. Never fires back.' },
};
export const ORDER = ['rifle', 'rocket', 'sniper', 'tank', 'arty'];

// BASE[attacker][defender]: strength taken, out of 100, at full strength against no cover. 0: cannot fire on it.
export const BASE = {
  rifle:  { rifle: 55, rocket: 45, sniper: 60, tank: 5,  arty: 15 },
  rocket: { rifle: 65, rocket: 55, sniper: 70, tank: 55, arty: 70 },
  sniper: { rifle: 70, rocket: 65, sniper: 55, tank: 0,  arty: 20 },
  tank:   { rifle: 75, rocket: 70, sniper: 75, tank: 55, arty: 70 },
  arty:   { rifle: 85, rocket: 80, sniper: 85, tank: 60, arty: 70 },
};
export const SHELL = { tank: 1, rocket: 1, arty: 2 };   // structure an attack takes off a town

export const INCOME = 1000;       // a building a turn
export const CAPTURE = 20;        // capture points on a building
export const STRUCTURE = 3;       // what a town stands
export const REPAIR = 20;         // strength back at the start of a turn on a building of one's own
export const COLLAPSE_DMG = 20;   // what a falling town does to whoever is in it

// Map letters: . grass, = road, # bridge, w woods, ~ river, t town, f factory, h headquarters.
// Only the north half is written out: the south half is the same turned half round, so neither side has better ground.
const half = rows => rows.concat(rows.map(r => [...r].reverse().join('')).reverse());
const turn = ([x, y, ...rest]) => [N - 1 - x, N - 1 - y, ...rest];
export const MAPS = [{
  name: 'Twin Bridges',
  rows: half([
    '..w..t.~..w.....',
    '.w.....~.t..f=h.',
    '....ww.~...w.=..',
    '.t=====#======t.',
    '..=.w..~.w...=..',
    '..=t...~..t..=w.',
    '.w=....~w....=..',
    '..=.t..~~..w.=t.',
  ]),
  // [x, y, side]: red holds the north-east corner, blue the south-west
  owners: [[14, 1, 1], [12, 1, 1], [14, 3, 1], [9, 1, 1]].flatMap(o => [o, [...turn(o).slice(0, 2), 0]]),
  // [x, y, side, type]
  units: [[13, 2, 1, 'rifle'], [14, 2, 1, 'rifle']].flatMap(u => [u, [...turn(u).slice(0, 2), 0, 'rifle']]),
}];
export const LETTER = { '.': 'plain', '=': 'road', '#': 'bridge', w: 'woods', '~': 'river', t: 'town', f: 'factory', h: 'hq' };
