// ───────────────────────── the squad brain: what a squad knows of the enemy, and the numbers its choices rest on
// Contacts: every enemy any of the squad's men has seen in the last 8 s, where he was last seen. Hit chances come from
// the weapons' own spread (units.js fires with the same numbers), so "in range" means a range a man can hit at.
import { TYPES } from './config.js';

export const MEM = 8;              // seconds a squad remembers an enemy it has lost sight of
export const BODY_W = .54, BODY_H = 1.68;
// a weapon's spread (radians either side) at d m: rifles and engineers' carbines, rocket tubes, sniper rifles
export function spread(type, d) { return type === 'sniper' ? .004 + d * .00005 : type === 'rocket' ? .02 : .028 + d * .0006; }
// the chance one round at d m hits a standing man, a share `shield` of him behind cover (rounds land uniformly over
// ±a·d across and ±0.6·a·d up and down)
export function pHit(type, d, shield = 0) {
  const a = spread(type, Math.max(1, d)) * Math.max(1, d);
  return Math.min(1, BODY_W / (2 * a)) * Math.min(1, BODY_H * (1 - shield) / (1.2 * a));
}
// the furthest a man can hit at 0.3 a round, within his weapon's reach
const effC = new Map();
export function effRange(type) {
  if (effC.has(type)) return effC.get(type);
  const R = TYPES[type].range; let d = R; while (d > 4 && pHit(type, d) < .3) d -= .5;
  effC.set(type, d); return d;
}
// where a squad stops to fight from: 0.85 of that
export const holdRange = type => +(effRange(type) * .85).toFixed(2);

// grp -> { contacts: Map(enemy -> { x, z, t }), lineT: seconds since any man had a line on an enemy, n: men alive }
export const squads = new Map();
let clock = 0;
export function clearTactics() { squads.clear(); clock = 0; }
// where a man walks beside his leader on the march: two files, two metres either side of the leader's line
export const fileLat = u => !u.fi ? 0 : (u.fi % 2 ? -2 : 2);
export const squadOf = g => squads.get(g) || null;

export function stepTactics(dt, units) {
  clock += dt;
  for (const s of squads.values()) { s.n = 0; s.line = false; s.cx = s.cz = 0; s.on = new Map(); }
  for (const u of units) {
    if (!u.alive || u.kind !== 'inf') continue;
    let s = squads.get(u.grp); if (!s) squads.set(u.grp, s = { contacts: new Map(), lineT: 99, n: 0, line: false, cx: 0, cz: 0, on: new Map() });
    u.fi = s.n; s.n++; s.cx += u.x; s.cz += u.z;   // his place in the order of march
    if (u.tgt) s.on.set(u.tgt, (s.on.get(u.tgt) || 0) + 1);   // how many of them are on each mark
    if (u.tgt && u.tgt.alive && u.los && u.tgt.team !== u.team) s.line = true;
    if (u.supFrom && u.supT < .1) s.fired = { x: u.supFrom.x, z: u.supFrom.z, t: clock };   // fired on from there
  }
  for (const [g, s] of squads) {
    if (!s.n) { squads.delete(g); continue; }
    s.lineT = s.line ? 0 : s.lineT + dt; s.cx /= s.n; s.cz /= s.n;
    for (const [e, c] of s.contacts) if (!e.alive || clock - c.t > MEM) s.contacts.delete(e);
  }
}
// a man has just checked his line to e and has it: his squad knows where e is (only then: between looks, a man who
// has moved out of sight is where he was last seen)
export function sawEnemy(u, e) {
  let s = squads.get(u.grp); if (!s) squads.set(u.grp, s = { contacts: new Map(), lineT: 99, n: 0, line: false, cx: u.x, cz: u.z, on: new Map() });
  s.contacts.set(e, { x: e.x, z: e.z, t: clock });
}
// the squad's nearest fresh contact to (x, z) (seen within `age` s): { x, z, t, e, d } or null
export function nearestContact(g, x, z, age = MEM) {
  const s = squads.get(g); if (!s) return null; let best = null, bd = 1e9;
  for (const [e, c] of s.contacts) { if (clock - c.t > age) continue; const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = { ...c, e, d }; } }
  return best;
}
export const tacticsClock = () => clock;
