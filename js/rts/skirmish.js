// ───────────────────────── skirmish: each side's supply, its HQ and (later) its points and buildings
import { sites, siteAt, siteAlive } from './sites.js';
import { VS } from '../constants.js';
import { canWalk } from './nav.js';
import { MAP_M, TYPES } from './config.js';

export const START = 600, HQ_INCOME = 4, POINT_INCOME = 3, POINT_R = 6, TAKE = 10, HOLD_HQ = 20, BROKE = 30;
// supply and earned: per side; hq: each side's HQ site index; hqBox: its box in voxels (to find it again after a rescan)
export const SK = { supply: [0, 0], earned: [0, 0], built: [0, 0], hq: [-1, -1], hqBox: [null, null], points: [], mult: [1, 1], cap: [0, 0], broke: [0, 0] };   // mult: each side's income × (difficulty); cap: seconds side t's HQ has been held against it; broke: seconds side t has had no units and no money for a squad
// a point: { x, z, holder (-1 none, 0, 1: whose it is, and earns), prog (0..1, how far side has it), side (-1, 0, 1) }

// the HQ sites, found again after the sites are scanned
export function findHQs() {
  for (let t = 0; t < 2; t++) { const b = SK.hqBox[t]; SK.hq[t] = b ? siteAt((b[0] + b[2]) / 2 * VS, (b[1] + b[3]) / 2 * VS) : -1; }
}
export function startSkirmish() { SK.supply = [START, START]; SK.earned = [0, 0]; SK.built = [0, 0]; SK.cap = [0, 0]; SK.broke = [0, 0]; resetPoints(); }

export const hqAlive = t => SK.hq[t] >= 0 && !sites[SK.hq[t]].dead && siteAlive(SK.hq[t]);
export const income = t => ((hqAlive(t) ? HQ_INCOME : 0) + POINT_INCOME * SK.points.reduce((n, p) => n + (p.holder === t ? 1 : 0), 0)) * SK.mult[t];

// five supply points: one in front of each zone, three down the middle; each on the open cell nearest its mark that
// is outside every building, with open ground round it
const MARKS = MAP_M > 160 ? [[62,112],[162,112],[112,40],[112,112],[112,184]] : MAP_M > 96 ? [[48,80], [112,80], [80,29], [80,80], [80,131]] : [[31, 48], [65, 48], [48, 18], [48, 48], [48, 78]];
export function placePoints() {
  SK.points = [];
  for (const [mx, mz] of MARKS) {
    let best = null, bd = 1e9;
    for (let z = Math.floor(mz - 9); z <= mz + 9; z++) for (let x = Math.floor(mx - 9); x <= mx + 9; x++) {
      const cx = x + .5, cz = z + .5, d = Math.hypot(cx - mx, cz - mz);
      if (d >= bd || !canWalk(cx, cz) || siteAt(cx, cz) >= 0) continue;
      let room = true; for (let a = 0; room && a < 8; a++) room = canWalk(cx + Math.cos(a * .785) * 1.5, cz + Math.sin(a * .785) * 1.5);   // a little open ground round the pole
      if (room) { bd = d; best = [cx, cz]; }
    }
    if (best) SK.points.push({ x: best[0], z: best[1], holder: -1, prog: 0, side: -1 });
  }
}
export function resetPoints() { for (const p of SK.points) { p.holder = -1; p.prog = 0; p.side = -1; } }

// infantry within 6 m of a pole take it: alone there, a side runs the other's hold down to nothing, then builds its
// own, 10 s for one man and up to twice as fast for more. Both sides there: nothing moves. It is presence, not sight
const near = [0, 0];
export function stepPoints(dt, units) {
  for (const p of SK.points) {
    near[0] = near[1] = 0;
    for (const u of units) if (u.alive && u.kind === 'inf' && Math.abs(u.x - p.x) < POINT_R && Math.abs(u.z - p.z) < POINT_R && Math.hypot(u.x - p.x, u.z - p.z) < POINT_R) near[u.team]++;
    if (!near[0] === !near[1]) continue;   // nobody, or both
    const t = near[0] ? 0 : 1, rate = Math.min(2, 1 + (near[t] - 1) * .25) / TAKE * dt;
    if (p.side === t || p.side < 0) { p.side = t; p.prog = Math.min(1, p.prog + rate); if (p.prog > 1 - 1e-6) { p.prog = 1; p.holder = t; } }
    else { p.prog -= rate; if (p.prog < 1e-6) { p.prog = 0; p.side = -1; p.holder = -1; } }
  }
}

export function stepSkirmish(dt, units) {
  stepPoints(dt, units);
  for (let t = 0; t < 2; t++) { const v = income(t) * dt; SK.supply[t] += v; SK.earned[t] += v; }
}

// the winner once a side is out (-1: both at once), else null; checked every simulation step. A side is out when its HQ is
// brought down; when the enemy's infantry have stood within 6 m of it for 20 s with none of its own within 12 m (one
// of its men coming back starts the count again); or when it has had no units left and too little supply to buy the
// cheapest squad for 30 s
const CHEAPEST = Math.min(...Object.values(TYPES).map(T => T.cost));
const boxD = (s, x, z) => Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1));   // 0 inside it
export function skirmishWinner(dt, units = [], buildings = []) {
  const lost = [0, 1].map(t => {
    if (!hqAlive(t)) return true;
    const s = sites[SK.hq[t]]; let them = 0, us = 0, any = false;
    for (const u of units) {
      if (!u.alive) continue; if (u.team === t) any = true;
      if (u.kind !== 'inf') continue; const d = boxD(s, u.x, u.z);
      if (u.team === t ? d < 12 : d < 6) u.team === t ? us++ : them++;
    }
    SK.cap[t] = them && !us ? SK.cap[t] + dt : 0;
    SK.broke[t] = !any && SK.supply[t] < CHEAPEST && !buildings.some(b => !b.dead && b.team === t && b.q.length) ? SK.broke[t] + dt : 0;
    return SK.cap[t] >= HOLD_HQ - 1e-8 || SK.broke[t] >= BROKE - 1e-8;
  });
  return lost[0] && lost[1] ? -1 : lost[0] ? 1 : lost[1] ? 0 : null;
}
