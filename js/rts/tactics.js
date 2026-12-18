// ───────────────────────── the squad brain: what a squad knows of the enemy, and the numbers its choices rest on
// Contacts: every enemy any of the squad's men has seen in the last 8 s, where he was last seen. Hit chances come from
// the weapons' own spread (units.js fires with the same numbers), so "in range" means a range a man can hit at.
import { TYPES } from './config.js';
import { canWalk, cellOf } from './nav.js';
import { coverAt } from './cover.js';
import { sites, siteAt } from './sites.js';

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
const fresh = u => ({ contacts: new Map(), lineT: 99, n: 0, line: false, cx: 0, cz: 0, on: new Map(), men: [], pinnedN: 0, dT: 0, act: null, goal: null, half: 0,
  team: u.team, hold: holdRange(u.type), nades: u.type === 'rifle' ? 3 : u.type === 'engineer' ? 2 : 0, nadeT: -99, last: null });
let clock = 0;
export function clearTactics() { squads.clear(); clock = 0; }
// where a man walks beside his leader on the march: two files, two metres either side of the leader's line
export const fileLat = u => !u.fi ? 0 : (u.fi % 2 ? -2 : 2);
export const squadOf = g => squads.get(g) || null;

export function stepTactics(dt, units) {
  clock += dt;
  for (const s of squads.values()) { s.n = 0; s.line = false; s.cx = s.cz = 0; s.on.clear(); s.men.length = 0; s.pinnedN = 0; }
  for (const u of units) {
    if (!u.alive || u.kind !== 'inf') continue;
    let s = squads.get(u.grp); if (!s) squads.set(u.grp, s = fresh(u));
    if (!s.men) { s.men = []; s.pinnedN = 0; } s.men.push(u); if (u.pinned) s.pinnedN++;
    if (u.tgt?.alive && u.los && (u.tgt.x-u.x)**2 + (u.tgt.z-u.z)**2 <= u.T.range**2) s.reached = clock;
    u.fi = s.n; s.n++; s.cx += u.x; s.cz += u.z;   // his place in the order of march
    if (u.tgt) s.on.set(u.tgt, (s.on.get(u.tgt) || 0) + 1);   // how many of them are on each mark
    if (u.tgt && u.tgt.alive && u.los && u.tgt.team !== u.team) s.line = true;
    if (u.supFrom && u.supT < .1) s.fired = { x: u.supFrom.x, z: u.supFrom.z, t: clock };   // fired on from there
  }
  for (const [g, s] of squads) {
    if (!s.n) { squads.delete(g); continue; }
    s.lineT = s.line ? 0 : s.lineT + dt; s.cx /= s.n; s.cz /= s.n;
    for (const [e, c] of s.contacts) if (!e.alive || clock - c.t > MEM) s.contacts.delete(e);
    if ((s.dT -= dt) <= 0) { s.dT = 1; decide(s, units); }
  }
}
// a man has just checked his line to e and has it: his squad knows where e is (only then: between looks, a man who
// has moved out of sight is where he was last seen)
export function sawEnemy(u, e) {
  let s = squads.get(u.grp); if (!s) { squads.set(u.grp, s = fresh(u)); s.cx = u.x; s.cz = u.z; }
  s.contacts.set(e, { x: e.x, z: e.z, t: clock }); s.last = { x: e.x, z: e.z, t: clock, e };
}
// the squad's nearest fresh contact to (x, z) (seen within `age` s): { x, z, t, e, d } or null
export function nearestContact(g, x, z, age = MEM) {
  const s = squads.get(g); if (!s) return null; let best = null, bd = 1e9;
  for (const [e, c] of s.contacts) { if (clock - c.t > age) continue; const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = { ...c, e, d }; } }
  return best;
}
export const tacticsClock = () => clock;

// ───────────────────────── fire and movement: what a squad in contact does next, judged about once a second
// hold     a line on them, or nothing better to do: each man fights from where he is (or the cover near him)
// bound    no line for 5 s on an enemy seen in the last 12, or still out of reach: half the squad moves to a point that
//          sees where he was while the other half watches; when the movers are there (or 8 s on) the halves change
//          over. Never all on the move at once.
// press    half as many again as the enemy it knows of (and three men or more): a bound, but in to 10 m, to finish it
// fallBack outgunned 1:3 or worse and half its men pinned, and not half of them in cover: back 8-17 m, into the best
//          cover there (a point kept to the end)
// stay     outgunned so (within the last 30 s) and not falling back: each man stays where he is, or goes on to his
//          cover; none walks in
// Each man goes to his own point, the squad's point plus his place in a line across the way to the enemy, 2.5 m apart.
let sight = () => true, paths = () => null, toss = null;
// switches for tests that check something else: nades false, and no squad throws
export const tacticsOpts = { nades: true };
// toss(u, x, z, e): u throws a grenade at e, last seen at (x, z), if he has a clear throw: true if he threw (units.js)
export function setToss(fn) { toss = fn; }
export function setSight(fn) { sight = fn; }
// paths(x, z): walking distances from (x, z) to every cell (routes.js fieldTo), or null when none can be had this frame
export function setPaths(fn) { paths = fn; }
const BOUND_MEM = 30;

function choose(s, d) {
  const mePinned = s.pinnedN / s.n;
  const covered = s.men.filter(u => u.inCover).length / s.n;
  if (s.strength * 3 <= s.foes.length) s.outT = clock;   // three to one against, friends beside him counted: remembered as long as a contact is
  const outgunned = clock - (s.outT ?? -1e9) < BOUND_MEM;
  if (outgunned && mePinned >= .5 && covered < .5) return 'fallBack';   // a pinned man in cover stays down: out of it he is cut down
  if (outgunned) return 'stay';   // and three to one against, no squad goes forward: each man stays where he is
  if (mePinned >= .5) return 'hold';
  if (s.foes.length && s.n >= 3 && s.strength >= 1.5 * s.foes.length) return 'press';   // half as strong again: close in by halves and finish it
  if (s.lineT >= 5 || d > s.hold + 6 || (s.line && clock - (s.reached ?? -10) > 1.5 && d > s.hold)) return 'bound';   // lost them, or still out of reach: forward by halves
  return 'hold';
}
// the squad's point: on rings round the contact c, from the side the squad is on; a bound's must see c
function pointFor(s, act, c) {
  const d = Math.hypot(s.cx - c.x, s.cz - c.z) || 1, b0 = Math.atan2(s.cx - c.x, s.cz - c.z), back = act === 'fallBack';
  const near = act === 'press' ? 10 : s.hold, rs = back ? [d + 8, d + 11, d + 14, d + 17] : [Math.max(near, d - 8), near];
  const as = back ? [0, .25, -.25, .5, -.5, .8, -.8] : [0, .45, -.45, .9, -.9, 1.3, -1.3];
  let m = null; for (const u of s.men) if (canWalk(u.x, u.z) && (!m || Math.hypot(u.x - s.cx, u.z - s.cz) < Math.hypot(m.x - s.cx, m.z - s.cz))) m = u;   // the walks are judged from the man nearest the middle
  const F = m && paths(m.x, m.z);
  if (!F) {
    // The shared path budget may be exhausted when many squads notice each other
    // together. Stagger retries so the same squads don't lose every decision tick.
    if (m) s.dT = .10 + (m.grp % 5) * .03;
    return s.goal;
  }
  let best = null, bs = -1e9;
  for (const r of rs) for (const a of as) {
    const x = c.x + Math.sin(b0 + a) * r, z = c.z + Math.cos(b0 + a) * r;
    if (!canWalk(x, z) || !(F[cellOf(x, z)] < 1e8)) continue;   // a point they can walk to
    const k = coverAt(x, z, c.x, c.z);
    if (!back && !sight(x, z, c.x, c.z)) continue;
    const sc = back ? k.shield * 6 - Math.abs(a) * 2 : -F[cellOf(x, z)] * .15 + k.shield * 2;
    if (sc > bs) { bs = sc; best = { x, z }; }
  }
  if (!best && !back) {   // nothing sees him from here: get 8 m nearer where he was
    const x = s.cx + (c.x - s.cx) / d * 8, z = s.cz + (c.z - s.cz) / d * 8;
    if (canWalk(x, z) && F[cellOf(x, z)] < 1e8) best = { x, z };
  }
  return best;
}
function decide(s, units) {
  s.foes = [];   // the enemy he knows of: every man within 8 m of a contact (one seen, the rest of his squad with him)
  for (const e of units) if (e.alive && e.team !== s.team && e.kind === 'inf') for (const [, c] of s.contacts) if (clock - c.t <= MEM && Math.hypot(e.x - c.x, e.z - c.z) < 8) { s.foes.push(e); break; }
  let near = 0; for (const e of units) if (e.alive && e.team === s.team && e.kind === 'inf' && (e.x - s.cx) ** 2 + (e.z - s.cz) ** 2 < 225) near++;
  s.strength = Math.max(s.n, near);   // his squad and every friend within 15 m of its middle: in a big battle no squad fights alone
  tryToss(s, units);
  // A short search around a corner can take longer than contact memory.
  // A defeated last rival no longer holds the squad at an obsolete goal.
  const L = s.last;
  if (!L || !s.contacts.size && (!L.e.alive || clock - L.t > (s.retreated ? BOUND_MEM : 12))) {
    s.act = s.goal = s.last = null;
    s.outT = undefined;
    s.retreated = false;
    return;
  }
  const c = nearestContactS(s, s.cx, s.cz, MEM) || L, d = Math.hypot(c.x - s.cx, c.z - s.cz);
  let act = choose(s, d);
  if (s.act === 'fallBack' && s.goal && clock - s.goalT < 12) act = 'fallBack';   // a fall back once begun is seen through
  if (act === 'fallBack') s.retreated = true;
  const still = act === 'hold' || act === 'stay';
  if (act !== s.act) { s.act = act; s.goal = still ? null : pointFor(s, act, c); s.goalT = clock; s.half = 0; s.c = { x: c.x, z: c.z }; return; }
  if (still) return;
  // Rotate earlier if everyone is still out of range.
  const byHalves = act === 'bound' || act === 'press';
  const there = s.goal && s.men.every(u => (byHalves && u.fi % 2 !== s.half) || Math.hypot(u.gx - u.x, u.gz - u.z) < 1.5);
  if (byHalves && (there || clock - s.goalT > (s.line && clock - (s.reached ?? -10) > 1.5 ? 3 : 8))) { s.half ^= 1; s.goal = pointFor(s, act, c); s.goalT = clock; s.c = { x: c.x, z: c.z }; }
  else if (!s.goal || act !== 'fallBack' && Math.hypot(c.x - s.c.x, c.z - s.c.z) > 4) { s.goal = pointFor(s, act, c);   // a fall back keeps its point
    s.c = { x: c.x, z: c.z }; }
}
// Tanks qualify even in the open. All targets share the squad inventory, cooldown and friendly check.
function tryToss(s, units) {
  if (!s.nades || !toss || !tacticsOpts.nades || clock - s.nadeT < 6) return;
  for (const [e, c] of s.contacts) {
    if (clock - c.t > 2 || !e.alive) continue;
    const by = s.men.filter(u => { const d = Math.hypot(u.x - c.x, u.z - c.z); return !u.pinned && !u.goal && d >= 8 && d <= 22; })
      .sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z));
    if (!by.length) continue;
    if (e.kind !== 'tank' && !e.slot) {
      const st = sites[siteAt(c.x, c.z)];
      if ((!st || st.dead) && coverAt(c.x, c.z, by[0].x, by[0].z).shield < .5) continue;
    }
    if (units.some(f => f.alive && f.team === s.team && Math.hypot(f.x - c.x, f.z - c.z) < 8)) continue;   // (it may land 2.5 m past him)
    for (const u of by) if (toss(u, c.x, c.z, e)) { s.nades--; s.nadeT = clock; return; }   // the nearest man with a clear throw
  }
}
function nearestContactS(s, x, z, age) { let best = null, bd = 1e9; for (const [e, c] of s.contacts) { if (clock - c.t > age) continue; const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = c; } } return best; }
// where u is to go for his squad's act, or null (he fights from where he is). Sets u.gx, u.gz.
export function manGoal(u) {
  const s = squads.get(u.grp); if (!s || !s.act || s.act === 'hold' || s.act === 'stay' || !s.goal || u.gOff > clock) return null;
  if ((s.act === 'bound' || s.act === 'press') && u.fi % 2 !== s.half) return null;
  const c = s.c, dx = c.x - s.goal.x, dz = c.z - s.goal.z, l = Math.hypot(dx, dz) || 1, px = -dz / l, pz = dx / l;
  const k = (u.fi - (s.n - 1) / 2) * 2.5;
  let x = s.goal.x + px * k, z = s.goal.z + pz * k;
  if (!canWalk(x, z)) { x = s.goal.x + px * k * .5; z = s.goal.z + pz * k * .5; if (!canWalk(x, z)) { x = s.goal.x; z = s.goal.z; } }
  u.gx = x; u.gz = z; return { x, z, sx: s.goal.x, sz: s.goal.z };
}
export const actOf = g => squads.get(g)?.act || null;
// a man on his way who has not got on for 2.5 s gives his point up for 6 s and fights from where he is
export function goStuck(u, dt) {
  const v = u.gpx == null ? 9 : Math.hypot(u.x - u.gpx, u.z - u.gpz) / Math.max(dt, 1e-3); u.gpx = u.x; u.gpz = u.z;
  u.gSt = v < .4 ? (u.gSt || 0) + dt : 0; if (u.gSt > 2.5) { u.gOff = clock + 6; u.gSt = 0; u.gpx = null; }
}
