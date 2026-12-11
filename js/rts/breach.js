// ───────────────────────── breaches: engineers plant a charge on a building's wall and blow a new doorway through it
// A breach is planned in setup on an engineer squad (placement p.breach = { si, x, z, nx, nz, i }: the mark on the
// wall's outer face, its outward normal, and the index of the route point 1.2 m out from it). In the battle it runs
// go → plant (4 s, a man kneels at the wall, a light blinks) → back (the squad walks 6 m back along its route)
// → fuse (3 s) → blown: the wall is cut, and the hole becomes a door of the building (sites.addDoor). It is called
// off ('off') when every engineer dies before the fuse is lit, or when the wall is already open or the building lost
// as the plant would start. A lit fuse burns down even if the squad dies.
import * as THREE from 'three';
import { VS } from '../constants.js';
import { W, idx, damageSphere } from '../world.js';
import { scene } from '../render.js';
import { WPN, NC, MAP_M } from './config.js';
import { sites, siteAlive, addDoor } from './sites.js';
import { canWalk, groundAt } from './nav.js';
import { blast } from './units.js';
import { tone } from '../audio.js';

export const breaches = [];   // every breach of the battle, by its plan
const EDGE = 1.2;             // a mark keeps this far from a wall's corners

// the wall of a building nearest (x, z): within 1.2 m of its face, or anywhere inside its box. The mark is the point
// projected onto the wall's outer face, kept off the corners; null with no wall near or no room outside it
export function wallAt(x, z) {
  let best = null, bd = 1e9;
  sites.forEach((s, si) => {
    if (s.dead) return;
    const inside = x >= s.x0 && x < s.x1 && z >= s.z0 && z < s.z1;
    for (const [nx, nz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const face = nx < 0 ? s.x0 : nx > 0 ? s.x1 : nz < 0 ? s.z0 : s.z1, lo = nx ? s.z0 : s.x0, hi = nx ? s.z1 : s.x1, along = nx ? z : x;
      const d = Math.abs((nx ? x : z) - face), off = along < lo ? lo - along : along > hi ? along - hi : 0;
      if (!inside && (d > EDGE || off > EDGE)) continue;
      const c = d + off * 2 - (inside ? 100 : 0); if (c >= bd) continue;   // the building the point is in, first
      const m = mark(s, si, nx, nz, along); if (m) { bd = c; best = m; }
    }
  });
  return best;
}
// the wall of building si whose outward normal points most toward (fx, fz), the mark at that point's projection;
// noDoor: skip walls with a doorway in them (the next best instead)
export function wallFacing(si, fx, fz, noDoor) {
  const s = sites[si]; if (!s) return null;
  const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
  const walls = [[-1, 0], [1, 0], [0, -1], [0, 1]].filter(([nx, nz]) => !noDoor || !doorOn(s, nx, nz)).sort((a, b) => (b[0] * (fx - cx) + b[1] * (fz - cz)) - (a[0] * (fx - cx) + a[1] * (fz - cz)));
  for (const [nx, nz] of walls) { const m = mark(s, si, nx, nz, nx ? fz : fx); if (m) return m; }
  return null;
}
// the mark on wall (nx, nz) of site s nearest the point `along` it: on the outer face, off the corners; null when a man
// could not stand 1.2 m out from it (the board's edge)
function mark(s, si, nx, nz, along) {
  const face = nx < 0 ? s.x0 : nx > 0 ? s.x1 : nz < 0 ? s.z0 : s.z1, lo = nx ? s.z0 : s.x0, hi = nx ? s.z1 : s.x1;
  const m = hi - lo > EDGE * 2 ? Math.min(hi - EDGE, Math.max(lo + EDGE, along)) : (lo + hi) / 2;
  const x = nx ? face : m, z = nx ? m : face, ox = x + nx * 1.2, oz = z + nz * 1.2;
  return ox < 1 || oz < 1 || ox > MAP_M - 1 || oz > MAP_M - 1 ? null : { si, x, z, nx, nz };
}
export function doorOn(s, nx, nz) {
  const line = Math.floor((nx < 0 ? s.x0 : nx > 0 ? s.x1 - VS : nz < 0 ? s.z0 : s.z1 - VS) + 1e-6);
  return s.doors.some(k => (nx ? k % NC : k / NC | 0) === line);
}

// how much of the 2 m × 1.8 m patch of wall at the mark (0.2 to 2 m up) is already open
export function openShare(b) {
  const vx = b.nx ? Math.floor((b.nx < 0 ? b.x + .1 : b.x - .1) / VS) : 0, vz = b.nz ? Math.floor((b.nz < 0 ? b.z + .1 : b.z - .1) / VS) : 0;
  const y0 = Math.max(0, Math.round(groundAt(b.x + b.nx * .6, b.z + b.nz * .6) / VS));
  let n = 0, e = 0;
  for (let a = -4; a <= 5; a++) for (let y = 1; y < 10; y++) {
    const x = b.nx ? vx : Math.floor(b.x / VS) + a, z = b.nz ? vz : Math.floor(b.z / VS) + a; n++;
    if (y0 + y >= W.yUse || !W.mat[idx(x, y0 + y, z)]) e++;
  }
  return e / n;
}

// a side's breach of building si that its assault squad should wait for: one blown, else one under way
export function breachOf(team, si) {
  let live = null;
  for (const b of breaches) if (b.team === team && b.si === si) { if (b.state === 'blown') return b; if (b.state !== 'off') live ||= b; }
  return live;
}
export function clearBreaches() { for (const b of breaches) lamp(b, false); breaches.length = 0; }

// a blinking light on the charge while it is set
const lampGeo = new THREE.BoxGeometry(.14, .1, .14), lampMat = new THREE.MeshBasicMaterial({ color: 0xff3020, toneMapped: false });
function lamp(b, on) {
  if (on && !b.lamp) { b.lamp = new THREE.Mesh(lampGeo, lampMat); b.lamp.position.set(b.x + b.nx * .1, groundAt(b.x + b.nx * .6, b.z + b.nz * .6) + .7, b.z + b.nz * .1); scene.add(b.lamp); }
  if (!on && b.lamp) { scene.remove(b.lamp); b.lamp = null; }
}

const near = (u, x, z) => Math.hypot(u.x - x, u.z - z);
// 6 m back from the breach point along the route the squad came by (its start last), on ground a man can stand on
function backPoint(plan, b) {
  const line = [plan.pts[b.i], ...plan.pts.slice(0, b.i).reverse(), plan.home];
  let left = 6, x = line[0][0], z = line[0][1];
  for (let k = 1; k < line.length && left > 0; k++) {
    const [ax, az] = line[k - 1], [bx, bz] = line[k], L = Math.hypot(bx - ax, bz - az); if (L < .01) continue;
    const f = Math.min(1, left / L); x = ax + (bx - ax) * f; z = az + (bz - az) * f; left -= L * f;
  }
  if (left > 0) { x += b.nx * left; z += b.nz * left; }   // the route is short: straight out from the wall for the rest
  for (let r = 0; r <= 3; r += .5) for (let a = 0; a < 6.28; a += r ? .7 / r : 7) { const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (canWalk(px, pz)) return [px, pz]; }
  return [x, z];
}

// a breach plan's part of stepPlans. Returns true while the breach drives the squad (mode 'breach': planting and
// pulling back), when the usual rules of the march are set aside
export function stepBreach(plan, dt, units) {
  const b = plan.breach; if (!b || b.state === 'off' || b.state === 'blown') return false;
  const men = units.filter(u => u.grp === plan.grp && u.alive), L = plan.leader;
  if (b.state === 'go') {
    if (plan.i !== b.i || plan.mode === 'fight' || !L) return false;
    const p = plan.pts[b.i], d = near(L, p[0], p[1]);
    if (d >= 1.5 && !(plan.stuck >= 4 && d < 4)) return false;
    if (!siteAlive(b.si) || sites[b.si].dead || openShare(b) >= .6) { b.state = 'off'; return false; }   // nothing left to breach
    b.state = 'plant'; b.t = 0; b.tried = 0; plan.mode = 'breach'; lamp(b, true);
  }
  const sx = b.x + b.nx * .45, sz = b.z + b.nz * .45;   // where the man kneels to set it
  if (b.state === 'plant') {
    if (!b.planter || !b.planter.alive) { b.planter = men.reduce((a, u) => !a || near(u, sx, sz) < near(a, sx, sz) ? u : a, null); }
    const P = b.planter; b.tried += dt;
    if (P && (near(P, sx, sz) < .6 || b.tried > 10)) { P.planting = true; b.t += dt; }
    if (b.t >= 4) {
      if (P) P.planting = false;
      b.state = 'back'; b.t = 0; b.planter = null; b.back = backPoint(plan, b);
      tone('square', 1800, 60, .06, .02, { x: b.x, y: 1, z: b.z }, .02);
    }
  } else if (b.state === 'back') {
    b.t += dt;
    if (b.t >= 6 || men.every(u => near(u, b.x, b.z) >= 4)) { b.state = 'fuse'; b.t = 0; }
  }
  return true;
}
// the parts that run without a squad: fuses burning down, lamps blinking, and calling off breaches whose engineers are
// all dead. Called once a step, before the plans
let blink = 0;
export function stepBreaches(dt, units) {
  blink += dt;
  for (const b of breaches) {
    if (b.state === 'go' || b.state === 'plant' || b.state === 'back') {
      if (!units.some(u => u.grp === b.grp && u.alive)) { b.state = 'off'; lamp(b, false); if (b.planter) b.planter.planting = false; continue; }
    }
    if (b.lamp) b.lamp.visible = ((blink * (b.state === 'fuse' ? 6 : 2)) | 0) % 2 === 0;
    if (b.state === 'fuse' && (b.t += dt) >= 3) blowCharge(b);
  }
}

// the charge goes off: the wall is cut across a 2 m × 2.2 m patch through its thickness, one blast at its face for
// the flash, the noise and whoever stands too close, and the hole becomes a door of the building
export function blowCharge(b) {
  lamp(b, false); b.state = 'blown';
  const lx = -b.nz, lz = b.nx, g = groundAt(b.x + b.nx * .6, b.z + b.nz * .6);
  for (const a of [-.7, 0, .7]) for (const h of [.5, 1.25, 1.95]) for (const dpt of [.05, .3])
    damageSphere(b.x + lx * a - b.nx * dpt, g + h, b.z + lz * a - b.nz * dpt, .85, 420, -b.nx * 4, 1, -b.nz * 4, 1, true);
  blast(b.x + b.nx * .3, g + 1, b.z + b.nz * .3, WPN.charge, b.team, null);
  addDoor(b.si, b.x, b.z, b.nx, b.nz);
}
