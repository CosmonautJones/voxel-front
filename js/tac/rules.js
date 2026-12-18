// ───────────────────────── Voxel Front: Tactics. The rules: a game is plain data, and every change to it goes
// through apply(), which checks the action, changes the state and returns what happened as a list of events for the
// board to play. Nothing here is random: the preview of an attack is exactly what the attack does.
import { N, TERRAIN, isBuilding, UNITS, BASE, SHELL, INCOME, CAPTURE, STRUCTURE, REPAIR, COLLAPSE_DMG, MAPS, LETTER } from './data.js';

const I = (x, y) => y * N + x;
const inside = (x, y) => x >= 0 && y >= 0 && x < N && y < N;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export const shown = hp => Math.ceil(hp / 10);   // strength as the player reads it: 1 to 10
export const tileAt = (s, x, y) => inside(x, y) ? s.tiles[I(x, y)] : null;
export const unitAt = (s, x, y) => s.units.find(u => u.x === x && u.y === y) || null;
export const unitById = (s, id) => s.units.find(u => u.id === id) || null;
const holdings = (s, team) => s.tiles.reduce((n, q) => n + (q.owner === team && isBuilding(q.t) ? 1 : 0), 0);

export function newGame(map = 0) {
  const M = MAPS[map];
  const s = { v: 1, map, day: 1, turn: 0, funds: [0, 0], tiles: [], units: [], nextId: 1, built: [], winner: null };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) s.tiles.push({ t: LETTER[M.rows[y][x]], owner: -1, cap: CAPTURE, st: STRUCTURE });
  for (const [x, y, team] of M.owners) s.tiles[I(x, y)].owner = team;
  for (const [x, y, team, type] of [...M.units].sort((a, b) => a[2] - b[2])) s.units.push({ id: s.nextId++, type, team, x, y, hp: 100, done: false });
  s.funds[0] = INCOME * holdings(s, 0);
  return s;
}

// ───────────────────────── moving
// Every square the unit can get to this turn: index → { cost, from, stop }. It may pass its own side's units but not
// stop on them (stop: false), and never enters an enemy's square. Its own square is there at cost 0.
export function reach(s, unit) {
  const U = UNITS[unit.type], out = new Map([[I(unit.x, unit.y), { cost: 0, from: -1, stop: true }]]), open = [I(unit.x, unit.y)];
  while (open.length) {
    let b = 0; for (let k = 1; k < open.length; k++) if (out.get(open[k]).cost < out.get(open[b]).cost) b = k;
    const at = open.splice(b, 1)[0], c0 = out.get(at).cost, x0 = at % N, y0 = (at / N) | 0;
    for (const [dx, dy] of DIRS) {
      const x = x0 + dx, y = y0 + dy; if (!inside(x, y)) continue;
      const step = TERRAIN[s.tiles[I(x, y)].t].cost?.[U.on]; if (step == null) continue;
      const c = c0 + step; if (c > U.move) continue;
      const o = unitAt(s, x, y); if (o && o.team !== unit.team) continue;
      const k = I(x, y), was = out.get(k); if (was && was.cost <= c) continue;
      out.set(k, { cost: c, from: at, stop: !o });
      if (!was) open.push(k);
    }
  }
  return out;
}
export function pathTo(reached, index) {
  const p = []; for (let k = index; k >= 0; k = reached.get(k).from) p.unshift([k % N, (k / N) | 0]);
  return p;
}

// ───────────────────────── fighting
// What the unit could fire on if it stood at (x, y): enemy units it can hurt, and towns with nobody in them that are
// not its own side's (id: null), for the weapons that bring towns down. A howitzer fires only from where it started.
export function targets(s, unit, x, y) {
  const U = UNITS[unit.type], out = [];
  if (U.indirect && (x !== unit.x || y !== unit.y)) return out;
  const [r0, r1] = U.range;
  for (let ty = y - r1; ty <= y + r1; ty++) for (let tx = x - r1; tx <= x + r1; tx++) {
    const d = Math.abs(tx - x) + Math.abs(ty - y); if (d < r0 || d > r1 || !inside(tx, ty)) continue;
    const q = s.tiles[I(tx, ty)]; let o = unitAt(s, tx, ty);
    if (o === unit && (x !== unit.x || y !== unit.y)) o = null;   // the square it would have just left is empty
    if (o && o !== unit) { if (o.team !== unit.team && BASE[unit.type][o.type] > 0) out.push({ x: tx, y: ty, id: o.id }); }
    else if (!o && q.t === 'town' && q.owner !== unit.team && SHELL[unit.type]) out.push({ x: tx, y: ty, id: null });
  }
  return out;
}

// whole numbers throughout, so a half always rounds the same way
const hit = (a, d, aHp, dHp, cover) => Math.round(BASE[a][d] * shown(aHp) * (100 - cover * shown(dHp)) / 1000);

// What firing from (x, y) on (tx, ty) will do: dmg (strength taken), left (the defender's afterwards, after any
// collapse), back (taken in return), mine (the attacker's afterwards), shell and st (structure taken and left),
// collapse (the town falls), extra (what the fall costs whoever is in it).
export function preview(s, unit, x, y, tx, ty) {
  const q = s.tiles[I(tx, ty)], there = unitAt(s, tx, ty), d = there === unit ? null : there, out = { dmg: 0, left: 0, back: 0, mine: unit.hp, shell: 0, st: q.st, collapse: false, extra: 0 };
  if (d) { out.dmg = Math.min(d.hp, hit(unit.type, d.type, unit.hp, d.hp, TERRAIN[q.t].cover)); out.left = d.hp - out.dmg; }
  if (q.t === 'town' && SHELL[unit.type]) { out.shell = Math.min(q.st, SHELL[unit.type]); out.st = q.st - out.shell; out.collapse = out.st === 0; }
  if (out.collapse && out.left > 0) { out.extra = Math.min(out.left, COLLAPSE_DMG); out.left -= out.extra; }
  if (d && out.left > 0 && !UNITS[d.type].indirect && BASE[d.type][unit.type] > 0) {
    const dist = Math.abs(tx - x) + Math.abs(ty - y), [r0, r1] = UNITS[d.type].range;
    if (dist >= r0 && dist <= r1) { out.back = Math.min(unit.hp, hit(d.type, unit.type, out.left, unit.hp, TERRAIN[s.tiles[I(x, y)].t].cover)); out.mine = unit.hp - out.back; }
  }
  return out;
}

export function canCapture(s, unit, x, y) {
  const q = tileAt(s, x, y);
  return !!q && UNITS[unit.type].captures && isBuilding(q.t) && q.owner !== unit.team;
}
export function canBuild(s, x, y, type) {
  const q = tileAt(s, x, y);
  return !!q && s.winner == null && q.t === 'factory' && q.owner === s.turn && !!UNITS[type] && !unitAt(s, x, y) && !s.built.includes(I(x, y)) && s.funds[s.turn] >= UNITS[type].cost;
}

// ───────────────────────── a turn
function remove(s, u, ev) {
  s.units.splice(s.units.indexOf(u), 1);
  const q = s.tiles[I(u.x, u.y)]; if (isBuilding(q.t)) q.cap = CAPTURE;   // whoever was taking it is gone
  ev.push({ e: 'die', id: u.id, x: u.x, y: u.y, type: u.type, team: u.team });
  if (s.winner == null && !s.units.some(o => o.team === u.team)) { s.winner = 1 - u.team; ev.push({ e: 'win', team: s.winner, why: 'rout' }); }
}

// Carry out an action for the side whose turn it is. Returns the events; throws, changing nothing, if it is not allowed.
//   { a: 'move', id, x, y, then: 'wait' | 'fire' | 'capture', tx, ty }   (x, y may be where it already stands)
//   { a: 'build', x, y, type }
//   { a: 'end' }
export function apply(s, act) {
  if (s.winner != null) throw new Error('the game is over');
  const ev = [];
  if (act.a === 'end') {
    s.turn = 1 - s.turn; if (s.turn === 0) s.day++;
    s.built = []; for (const u of s.units) u.done = false;
    const income = INCOME * holdings(s, s.turn), repaired = [];
    s.funds[s.turn] += income;
    for (const u of s.units) {
      const q = s.tiles[I(u.x, u.y)];
      if (u.team === s.turn && isBuilding(q.t) && q.owner === u.team && u.hp < 100) { u.hp = Math.min(100, u.hp + REPAIR); repaired.push({ id: u.id, hp: u.hp }); }
    }
    ev.push({ e: 'turn', team: s.turn, day: s.day, income, repaired });
    return ev;
  }
  if (act.a === 'build') {
    if (!canBuild(s, act.x, act.y, act.type)) throw new Error('cannot build that there');
    s.funds[s.turn] -= UNITS[act.type].cost; s.built.push(I(act.x, act.y));
    const u = { id: s.nextId++, type: act.type, team: s.turn, x: act.x, y: act.y, hp: 100, done: true };
    s.units.push(u); ev.push({ e: 'build', id: u.id });
    return ev;
  }
  if (act.a !== 'move') throw new Error('unknown action');

  const u = unitById(s, act.id);
  if (!u) throw new Error('no such unit');
  if (u.team !== s.turn) throw new Error("not that side's turn");
  if (u.done) throw new Error('that unit has already acted');
  const r = reach(s, u), to = inside(act.x, act.y) ? r.get(I(act.x, act.y)) : null;
  if (!to || !to.stop) throw new Error('cannot move there');
  let tgt = null;
  if (act.then === 'fire') { tgt = targets(s, u, act.x, act.y).find(t => t.x === act.tx && t.y === act.ty); if (!tgt) throw new Error('cannot fire on that'); }
  else if (act.then === 'capture') { if (!canCapture(s, u, act.x, act.y)) throw new Error('nothing to capture there'); }
  else if (act.then !== 'wait') throw new Error('unknown action');

  // everything is checked: from here on the state changes
  if (act.x !== u.x || act.y !== u.y) {
    const from = s.tiles[I(u.x, u.y)]; if (isBuilding(from.t)) from.cap = CAPTURE;   // walking off gives up the capture
    ev.push({ e: 'move', id: u.id, path: pathTo(r, I(act.x, act.y)) });
    u.x = act.x; u.y = act.y;
  }
  u.done = true;

  if (act.then === 'capture') {
    const q = s.tiles[I(u.x, u.y)]; q.cap -= shown(u.hp);
    if (q.cap <= 0) {
      q.owner = u.team; q.cap = CAPTURE;
      ev.push({ e: 'capture', id: u.id, x: u.x, y: u.y, cap: 0, owner: u.team });
      if (q.t === 'hq') { s.winner = u.team; ev.push({ e: 'win', team: u.team, why: 'hq' }); }
    } else ev.push({ e: 'capture', id: u.id, x: u.x, y: u.y, cap: q.cap, owner: q.owner });
  }

  if (act.then === 'fire') {
    const { tx, ty } = act, p = preview(s, u, u.x, u.y, tx, ty), q = s.tiles[I(tx, ty)], d = unitAt(s, tx, ty);
    if (d) d.hp -= p.dmg;
    ev.push({ e: 'fire', id: u.id, x: u.x, y: u.y, tx, ty, target: d ? d.id : null, dmg: p.dmg, left: d ? d.hp : 0, back: false });
    if (p.shell) { q.st = p.st; ev.push({ e: 'shell', x: tx, y: ty, st: q.st }); }
    if (p.collapse) {
      q.t = 'rubble'; q.owner = -1; q.cap = CAPTURE;
      if (d) d.hp -= p.extra;
      ev.push({ e: 'collapse', x: tx, y: ty, target: d ? d.id : null, extra: p.extra, left: d ? d.hp : 0 });
    }
    if (d && d.hp <= 0) remove(s, d, ev);
    else if (d && p.back > 0) {
      u.hp -= p.back;
      ev.push({ e: 'fire', id: d.id, x: tx, y: ty, tx: u.x, ty: u.y, target: u.id, dmg: p.back, left: u.hp, back: true });
      if (u.hp <= 0) remove(s, u, ev);
    }
  }
  return ev;
}

// ───────────────────────── keeping a game
export const save = s => JSON.stringify(s);
export function load(text) {
  let s; try { s = JSON.parse(text); } catch { return null; }
  const int = Number.isInteger, side = t => t === 0 || t === 1;
  if (!s || typeof s !== 'object' || s.v !== 1 || !MAPS[s.map] || !int(s.day) || s.day < 1 || !side(s.turn)) return null;
  if (!Array.isArray(s.funds) || s.funds.length !== 2 || !s.funds.every(f => int(f) && f >= 0)) return null;
  if (!Array.isArray(s.tiles) || s.tiles.length !== N * N) return null;
  for (const q of s.tiles) {
    if (!q || !TERRAIN[q.t] || !(q.owner === -1 || side(q.owner)) || !int(q.cap) || q.cap < 1 || q.cap > CAPTURE) return null;
    if (!int(q.st) || q.st < 0 || q.st > STRUCTURE || (q.t === 'town' && q.st < 1)) return null;
  }
  if (!Array.isArray(s.units)) return null;
  const ids = new Set(), squares = new Set();
  for (const u of s.units) {
    if (!u || !UNITS[u.type] || !int(u.id) || u.id < 1 || !side(u.team) || !int(u.x) || !int(u.y) || !inside(u.x, u.y) || !int(u.hp) || u.hp < 1 || u.hp > 100 || typeof u.done !== 'boolean') return null;
    if (ids.has(u.id) || squares.has(I(u.x, u.y)) || !TERRAIN[s.tiles[I(u.x, u.y)].t].cost) return null;   // one unit a square, none in the river
    ids.add(u.id); squares.add(I(u.x, u.y));
  }
  if (!int(s.nextId) || s.units.some(u => u.id >= s.nextId)) return null;
  if (!Array.isArray(s.built) || !s.built.every(k => int(k) && k >= 0 && k < N * N)) return null;
  if (!(s.winner === null || side(s.winner))) return null;
  return s;
}
