// ───────────────────────── skirmish: each side's supply, its HQ and (later) its points and buildings
import { sites, siteAt, siteAlive } from './sites.js';
import { VS } from '../constants.js';
import { canWalk } from './nav.js';

export const START = 600, HQ_INCOME = 4, POINT_INCOME = 3, POINT_R = 6, TAKE = 10;
// supply and earned: per side; hq: each side's HQ site index; hqBox: its box in voxels (to find it again after a rescan)
export const SK = { supply: [0, 0], earned: [0, 0], built: [0, 0], hq: [-1, -1], hqBox: [null, null], checkT: 0, points: [], mult: [1, 1] };   // mult: each side's income × (difficulty)
// a point: { x, z, holder (-1 none, 0, 1: whose it is, and earns), prog (0..1, how far side has it), side (-1, 0, 1) }

// the HQ sites, found again after the sites are scanned
export function findHQs() {
  for (let t = 0; t < 2; t++) { const b = SK.hqBox[t]; SK.hq[t] = b ? siteAt((b[0] + b[2]) / 2 * VS, (b[1] + b[3]) / 2 * VS) : -1; }
}
export function startSkirmish() { SK.supply = [START, START]; SK.earned = [0, 0]; SK.built = [0, 0]; SK.checkT = 0; resetPoints(); }

export const hqAlive = t => SK.hq[t] >= 0 && !sites[SK.hq[t]].dead && siteAlive(SK.hq[t]);
export const income = t => ((hqAlive(t) ? HQ_INCOME : 0) + POINT_INCOME * SK.points.reduce((n, p) => n + (p.holder === t ? 1 : 0), 0)) * SK.mult[t];

// five supply points: one in front of each zone, three down the middle; each on the open cell nearest its mark that
// is outside every building, with open ground round it
const MARKS = [[31, 48], [65, 48], [48, 18], [48, 48], [48, 78]];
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

// the winner once a side has lost its HQ (-1: both at once), else null; checked twice a second. A side with its HQ
// standing still has a building, and can buy more men, so it is not out while the HQ stands
export function skirmishWinner(dt) {
  if ((SK.checkT -= dt) > 0) return null; SK.checkT = .5;
  const lost = [0, 1].map(t => !hqAlive(t));
  return lost[0] && lost[1] ? -1 : lost[0] ? 1 : lost[1] ? 0 : null;
}
