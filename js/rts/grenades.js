// ───────────────────────── frag grenades: lobbed, bouncing off what they hit, through window openings, bursting on the fuse
// A grenade is a little iron block in flight under gravity. Each step it is traced through the voxels (glass doesn't
// stop it: an open or broken window lets it in); off a wall or roof it bounces, keeping a third of its speed across
// the face; on the ground it rolls to a stop. Men who see it land near them run (units.js through onNade.land), and
// on its fuse it goes off through units.js's blast with WPN.frag.
import * as THREE from 'three';
import { VS, GLASS } from '../constants.js';
import { scene } from '../render.js';
import { W, idx, raycast, solidW } from '../world.js';
import { tone } from '../audio.js';
import { WPN } from './config.js';
import { groundAt } from './nav.js';

export const FUSE = 3.2, G = 9.81;
export const nades = [];
export const stats = { thrown: 0, bursts: [], last: null };   // bursts: [x, y, z, team]; last: [from x, z, at x, z] of the latest throw; for the tests
// set by units.js: blast(x, y, z, w, team, src) and land(nade), told once when a grenade first comes to the ground
export const onNade = { blast: null, land: null };

const MAX = 32;
const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(.13, .17, .13), new THREE.MeshStandardMaterial({ color: 0x3d4a2a, roughness: .7, metalness: .3 }), MAX);
mesh.count = 0; mesh.castShadow = true; mesh.frustumCulled = false; scene.add(mesh);
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1);

// u throws at (tx, ty, tz) if he can: a lob (an arc that comes down on it), or for a window a flatter throw straight in.
// He picks the first of three arcs that nothing (a tree, an eave, the top of a wall) is in the way of: false if none is.
// A man behind a wall can't be dropped on from the front: the lob then goes a metre and a half or two and a half past him
export function lob(u, tx, ty, tz, flat = false) {
  const ox = u.x, oy = u.y + 1.7, oz = u.z, d0 = Math.hypot(tx - ox, tz - oz), ux = (tx - ox) / d0, uz = (tz - oz) / d0;
  const c = (v, a, b) => Math.min(b, Math.max(a, v));
  let T = 0, d = d0;
  for (const past of flat ? [0] : [0, 1.5, 2.5]) {
    d = d0 + past; const b = flat ? c(d / 17, .5, 1) : c(.45 + d / 18, .7, 1.6), px = tx + ux * past, pz = tz + uz * past;
    if (flat) T = [b, c(b * .8, .45, 1), c(b * 1.2, .5, 1.2)].find(T => [0, .25, -.25].every(o => clearT(ox, oy, oz, px - uz * o, ty, pz + ux * o, [T])));   // with room either side
    else T = clearT(ox, oy, oz, px, ty, pz, [b, c(b + .4, .7, 2), c(b - .25, .6, 1.6), c(d / 17, .5, 1), c(d / 21, .45, .9)]);   // the last two low hard throws, under branches
    if (T) { tx = px; tz = pz; break; }
  }
  if (!T) return false;
  const err = d * (flat ? .02 : .045), ex = tx + gauss() * err, ez = tz + gauss() * err;   // good to a metre or so at 20 m; a window throw is aimed
  const vx = (ex - ox) / T, vz = (ez - oz) / T, vy = (ty - oy + .5 * G * T * T) / T;
  nades.push({ x: ox, y: oy, z: oz, vx, vy, vz, fuse: FUSE, team: u.team, src: u, landed: false, rx: 0, rz: 0, spin: 6 + Math.random() * 8 });
  stats.thrown++; stats.last = [ox, oz, tx, tz].map(v => +v.toFixed(1)).concat(u.team, u.grp);
  tone('triangle', 900, 1400, .06, .03, { x: ox, y: oy, z: oz }, .04);   // the lever flying off
  return true;
}
// where to throw in at the window of slot q (a man's place at it, its outward direction dx, dz): a metre and a half
// inside, level with the middle of the opening, which is found in the wall in front of him (a slot can be off to one
// side of its window)
const open = (x, y, z) => { const m = W.mat[idx(Math.floor(x / VS), Math.floor(y / VS), Math.floor(z / VS))]; return !m || m === GLASS; };
export function windowAim(q) {
  const gy = groundAt(q.x, q.z), px = q.dz, pz = -q.dx;   // along the wall
  let s = .1; while (s < 1.4 && open(q.x + q.dx * s, gy + .4, q.z + q.dz * s)) s += .1;   // out to the wall, below the sill
  const wx = q.x + q.dx * (s + .05), wz = q.z + q.dz * (s + .05), y = gy + 1.5;   // (in the wall: it may be one block thick)
  let lo = 0, hi = 0;
  if (!open(wx, y, wz)) return null;
  while (lo > -2 && open(wx + px * (lo - .1), y, wz + pz * (lo - .1))) lo -= .1;
  while (hi < 2 && open(wx + px * (hi + .1), y, wz + pz * (hi + .1))) hi += .1;
  const m = (lo + hi) / 2, cx = wx + px * m, cz = wz + pz * m;
  let b = y, t = y; while (b > gy && open(cx, b - .1, cz)) b -= .1; while (t < gy + 3 && open(cx, t + .1, cz)) t += .1;
  return { x: cx - q.dx * 1.5, y: (b + t) / 2 - .2, z: cz - q.dz * 1.5 };
}
// the first flight time in Ts whose arc from o to t meets nothing on the way but within a metre of t, or 0
export function clearT(ox, oy, oz, tx, ty, tz, Ts) {
  for (const T of Ts) {
    const vx = (tx - ox) / T, vz = (tz - oz) / T, vy = (ty - oy + .5 * G * T * T) / T;
    let px = ox, py = oy, pz = oz, ok = true;
    for (let t = .05; ok; t += .05) {
      const s = Math.min(t, T), x = ox + vx * s, y = oy + vy * s - .5 * G * s * s, z = oz + vz * s, L = Math.hypot(x - px, y - py, z - pz);
      const h = L > 1e-6 ? raycast(px, py, pz, (x - px) / L, (y - py) / L, (z - pz) / L, L, 60, GLASS) : -1;
      if (h >= 0) { ok = Math.hypot(px + (x - px) * h / L - tx, py + (y - py) * h / L - ty, pz + (z - pz) * h / L - tz) < 1; break; }
      px = x; py = y; pz = z; if (s >= T) break;
    }
    if (ok) return T;
  }
  return 0;
}
// a live grenade at rest (tests; a dropped one)
export function drop(x, y, z, team, fuse = FUSE, src = null) { nades.push({ x, y, z, vx: 0, vy: 0, vz: 0, fuse, team, src, landed: false, rx: 0, rz: 0, spin: 0 }); }
export function burstAt(x, y, z, team, src) { stats.bursts.push([x, y, z, team]); if (onNade.blast) onNade.blast(x, y, z, WPN.frag, team, src); }
export function clearNades() { nades.length = 0; mesh.count = 0; }

function gauss() { return (Math.random() + Math.random() + Math.random() - 1.5) * 1.15; }
// the face of the block a step from a to b went into: the axis on which the cell changed, pointing back out
function faceNormal(ax, ay, az, bx, by, bz, n) {
  const ca = [Math.floor(ax / VS), Math.floor(ay / VS), Math.floor(az / VS)], cb = [Math.floor(bx / VS), Math.floor(by / VS), Math.floor(bz / VS)];
  n[0] = n[1] = n[2] = 0;
  const d = [bx - ax, by - ay, bz - az];
  for (let k = 0; k < 3; k++) if (ca[k] !== cb[k]) { n[k] = -Math.sign(d[k]); return n; }
  let k = 0; for (let j = 1; j < 3; j++) if (Math.abs(d[j]) > Math.abs(d[k])) k = j; n[k] = -Math.sign(d[k]) || 1; return n;
}
const N3 = [0, 0, 0];
function bounce(g, n, keep) {
  const vn = g.vx * n[0] + g.vy * n[1] + g.vz * n[2]; if (vn >= 0) return;
  g.vx -= 1.35 * vn * n[0]; g.vy -= 1.35 * vn * n[1]; g.vz -= 1.35 * vn * n[2];   // a dull bounce: a third back off the face
  g.vx *= keep; g.vz *= keep; if (!n[1]) g.vy *= keep;
  if (Math.abs(vn) > 2) tone('square', 300 + Math.random() * 200, 200, .04, .02, { x: g.x, y: g.y, z: g.z }, .05);   // a clink
}

export function stepNades(dt) {
  for (let i = nades.length - 1; i >= 0; i--) {
    const g = nades[i];
    g.fuse -= dt;
    if (g.fuse <= 0) { nades.splice(i, 1); burstAt(g.x, g.y + .1, g.z, g.team, g.src); continue; }
    const sp = Math.hypot(g.vx, g.vy, g.vz);
    if (sp > .05 || g.y > groundAt(g.x, g.z) + .1) {
      g.vy -= G * dt;
      const x1 = g.x + g.vx * dt, y1 = g.y + g.vy * dt, z1 = g.z + g.vz * dt, L = Math.hypot(x1 - g.x, y1 - g.y, z1 - g.z) || 1e-6;
      const t = raycast(g.x, g.y, g.z, (x1 - g.x) / L, (y1 - g.y) / L, (z1 - g.z) / L, L, 60, GLASS);
      if (t >= 0) {   // into a block: back to just short of it, and off its face
        const f = Math.max(0, t - .02) / L, hx = g.x + (x1 - g.x) * f, hy = g.y + (y1 - g.y) * f, hz = g.z + (z1 - g.z) * f;
        faceNormal(hx, hy, hz, g.x + (x1 - g.x) * (t + .03) / L, g.y + (y1 - g.y) * (t + .03) / L, g.z + (z1 - g.z) * (t + .03) / L, N3);
        g.x = hx; g.y = hy; g.z = hz; bounce(g, N3, .55);
        if (N3[1] > 0 && Math.abs(g.vy) < 1) { g.vy = 0; g.vx *= .8; g.vz *= .8; land(g); }   // settled on a floor or a roof
      } else { g.x = x1; g.y = y1; g.z = z1; }
      const gy = groundAt(g.x, g.z) + .08;
      if (g.y < gy) {   // the ground: bounce low, then roll
        g.y = gy; if (g.vy < 0) { N3[0] = N3[2] = 0; N3[1] = 1; bounce(g, N3, .6); }
        if (Math.abs(g.vy) < 1.2) g.vy = 0;
        land(g);
      }
      if (g.landed && g.vy === 0) { const k = Math.max(0, 1 - 4 * dt); g.vx *= k; g.vz *= k; if (Math.hypot(g.vx, g.vz) < .05) g.vx = g.vz = 0; }
      if (solidW(g.x, g.y, g.z)) g.y += VS;   // never left inside a block
      g.rx += g.spin * dt; g.rz += g.spin * .6 * dt; if (g.landed) g.spin *= Math.max(0, 1 - 3 * dt);
    }
  }
  let n = 0;
  for (const g of nades) { if (n >= MAX) break; Q.setFromEuler(E.set(g.rx, 0, g.rz)); mesh.setMatrixAt(n++, M.compose(P.set(g.x, g.y, g.z), Q, S)); }
  mesh.count = n; mesh.instanceMatrix.needsUpdate = true;
}
function land(g) { if (g.landed) return; g.landed = true; if (onNade.land) onNade.land(g); }
