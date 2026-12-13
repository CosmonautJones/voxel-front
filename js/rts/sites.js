// ───────────────────────── sites: buildings a squad can hold, read from the blocks once the map is built
// Each building records its footprint as it is built. scanSites() then finds, from the voxels, its ground-floor
// cells, its doorways (marked on the nav grid's door[] so only squads sent in path through them) and its window
// slots: a place by a ground-floor window or doorway for one man to fire out of, with the direction he faces.
import { H, VS, AIR, GLASS, LOOSE } from '../constants.js';
import { W, idx } from '../world.js';
import { walk, hgt, door, doorOpen, navAround, nav } from './nav.js';
import { NC } from './config.js';
import { keepOut, clearKeep } from './terrain.js';

export const sites = [];
const boxes = [];   // [vx0, vz0, vx1, vz1, kind] in voxels, upper bounds exclusive

export function addSite(vx0, vz0, vx1, vz1, kind = 'house') { boxes.push([vx0, vz0, vx1, vz1, kind]); keepOut(vx0 * VS, vz0 * VS, vx1 * VS, vz1 * VS); }   // and shells never dig under it
export function clearSites() { boxes.length = 0; sites.length = 0; door.fill(0); doorOpen.fill(0); clearKeep(); }

const C = 5;   // voxels to a nav cell
const open = (x, y, z) => { const m = W.mat[idx(x, y, z)]; return m === AIR || m === GLASS; };

export function scanSites() {
  sites.length = 0; door.fill(0); doorOpen.fill(0);
  for (const box of boxes) sites.push(scanBox(box));
}
// a building finished during the battle (a base's): registered on its own, so the sites already held keep their
// holders and slots. Returns its index
export function addSiteNow(vx0, vz0, vx1, vz1, kind) {
  const box = [vx0, vz0, vx1, vz1, kind]; boxes.push(box); keepOut(vx0 * VS, vz0 * VS, vx1 * VS, vz1 * VS);
  sites.push(scanBox(box)); return sites.length - 1;
}
function scanBox([vx0, vz0, vx1, vz1, kind]) {
  const s = { x0: vx0 * VS, z0: vz0 * VS, x1: vx1 * VS, z1: vz1 * VS, kind, cells: [], doors: [], slots: [], holder: [null, null], n0: 0 };
  // ground-floor cells: walkable cells whose centre lies between the walls
  const inside = new Set();
  for (let cz = Math.floor(vz0 / C); cz * C < vz1; cz++) for (let cx = Math.floor(vx0 / C); cx * C < vx1; cx++) {
    const mx = cx * C + 2.5, mz = cz * C + 2.5;
    if (mx <= vx0 + 1 || mx >= vx1 - 1 || mz <= vz0 + 1 || mz >= vz1 - 1 || cx >= NC || cz >= NC) continue;
    const k = cz * NC + cx; if (walk[k] && hgt[k] < .6) { s.cells.push(k); inside.add(k); }
  }
  // the four walls: [outward x, outward z, wall line, is the line along x]
  const walls = [[0, -1, vz0, true], [0, 1, vz1 - 1, true], [-1, 0, vx0, false], [1, 0, vx1 - 1, false]];
  // doorways: a run of at least 4 wall columns open from 1 to 9 voxels up
  for (const [, , w, alongX] of walls) {
    const a0 = (alongX ? vx0 : vz0) + 1, a1 = (alongX ? vx1 : vz1) - 1;
    let run = 0;
    for (let a = a0; a <= a1; a++) {
      let ok = a < a1;
      for (let y = 1; ok && y <= 9; y++) ok = W.mat[alongX ? idx(a, y, w) : idx(w, y, a)] === AIR;
      if (ok) { run++; continue; }
      if (run >= 4) for (let m = a - run; m < a; m++) {   // every cell the opening touches
        const k = alongX ? Math.floor(w / C) * NC + Math.floor(m / C) : Math.floor(m / C) * NC + Math.floor(w / C);
        if (!s.doors.includes(k)) s.doors.push(k);
        if (!door[k]) { door[k] = 1; doorOpen[k] = walk[k]; walk[k] = 0; }
      }
      run = 0;
    }
  }
  s.n0 = s.cells.filter(k => !door[k]).length;   // standing room: the doorways are not
  // window slots: an edge cell with at least two wall columns open 6 to 9 voxels up in front of it
  for (const k of s.cells) {
    if (door[k]) continue;   // not in a doorway: he would block the way in, standing in the open
    const cx = k % NC, cz = (k / NC) | 0; let best = null;
    for (const [dx, dz, w, alongX] of walls) {
      if (inside.has((cz + dz) * NC + cx + dx)) continue;   // only the cells along the walls
      const mid = (alongX ? cz : cx) * C + 2.5; if (Math.abs(mid - (w + .5)) > 8) continue;
      let n = 0, sum = 0;
      for (let a = (alongX ? cx : cz) * C, e = a + C; a < e; a++) {
        if (a <= (alongX ? vx0 : vz0) || a >= (alongX ? vx1 : vz1) - 1) continue;
        let ok = true; for (let y = 6; ok && y <= 9; y++) ok = alongX ? open(a, y, w) : open(w, y, a);
        if (ok) { n++; sum += a + .5; }
      }
      if (n < 2 || best && best.n >= n) continue;
      const lat = sum / n * VS, face = (dx + dz < 0 ? w + 1 : w) * VS, dep = face - (dx + dz) * .45;   // half a metre in from the inner face
      const cl = (v, c) => Math.min(c + .9, Math.max(c + .1, v));   // he stands in the slot's own cell
      best = { n, k, x: cl(alongX ? lat : dep, cx), z: cl(alongX ? dep : lat, cz), dx, dz, by: null };
    }
    if (best) { delete best.n; s.slots.push(best); }
  }
  // Large masonry buildings have a real second slab. Keep separate reservations for each floor.
  s.upstairs = [];
  s.upperHolder = [null, null];
  if (['office','block','tower'].includes(kind) && s.doors.length) {
    for (const q of s.slots) {
      const x = Math.floor(q.x / VS), z = Math.floor(q.z / VS);
      const wx = q.dx < 0 ? vx0 : q.dx > 0 ? vx1 - 1 : x;
      const wz = q.dz < 0 ? vz0 : q.dz > 0 ? vz1 - 1 : z;
      if (!W.mat[idx(x, H, z)] || !W.mat[idx(x, 2 * H, z)]) continue;
      if ([1,4,8].some(h => !open(x,H+h,z)) || [6,7,8,9].some(h => !open(wx,H+h,wz))) continue;
      s.upstairs.push({ ...q, y: (H + 1) * VS, slab: idx(x,H,z) });
    }
  }
  return s;
}

export const supports = q => q.slab == null || !!W.mat[q.slab];
export const capacity = s => s.dead ? 0 : s.upstairs.filter(supports).length >= 6 ? 2 : 1;
export function releaseFloor(s, team, grp) {
  if (!s) return;
  for (const holders of [s.holder,s.upperHolder]) if (holders[team] === grp) holders[team] = null;
}

export function siteAt(x, z) { return sites.findIndex(s => x >= s.x0 && x < s.x1 && z >= s.z0 && z < s.z1); }
// a building can be stood in while at least 40 % of its ground floor is walkable and still has a roof or floor over it
const ceiling = v => v && v !== GLASS && !LOOSE[v] ? 1 : 0;
const roofed = k => {
  const x = (k % NC) * C + 2, z = ((k / NC) | 0) * C + 2, f = Math.round(hgt[k] / VS), e = Math.min(W.yUse, f + 40);
  // A real ceiling spans the cell. A dangling strip, pane or pile of rubble
  // directly above its centre cannot keep a ruin available for occupation.
  const mat = W.mat, dz = W.NX * 2;
  for (let y = f + 9; y < e; y++) {
    const v = idx(x,y,z);
    if (!ceiling(mat[v])) continue;
    const across = ceiling(mat[v-2]) + ceiling(mat[v+2]);
    const along = ceiling(mat[v-dz]) + ceiling(mat[v+dz]);
    if (across + along >= 3) return true;
  }
  return false;
};
export function siteLeft(i) {   // the share of its ground floor that can still be stood in under cover
  const s = sites[i]; if (!s || !s.n0) return 0;
  let n = 0; for (const k of s.cells) if (!door[k] && walk[k] && roofed(k)) n++;
  return n / s.n0;
}
export const siteAlive = i => siteLeft(i) >= .4;
// a lost building's doorways become plain ground, read like any other cell, so men can walk out of (and through) the ruin
export function retireDoors(i) {
  const s = sites[i]; if (!s || s.dead) return; s.dead = true;
  for (const k of s.doors) { door[k] = 0; doorOpen[k] = 0; navAround(k % NC + .5, (k / NC | 0) + .5, .4); }
}
// the free slot that faces (fx, fz) best (the nearest of those that face it equally); with no point, the nearest
export function claimSlot(i, u, fx, fz, upper = false) {
  const s = sites[i]; if (!s) return null; let best = null, bd = 1e9;
  for (const q of upper ? s.upstairs : s.slots) {
    if (!supports(q)) continue;
    if (q.by !== null && q.by !== u.id) continue;
    const d = Math.hypot(q.x - u.x, q.z - u.z);
    let c = d; if (fx !== undefined) { const ex = fx - q.x, ez = fz - q.z, l = Math.hypot(ex, ez) || 1; c = -(q.dx * ex + q.dz * ez) / l * 100 + d * .2; }
    if (c < bd) { bd = c; best = q; }
  }
  if (best) { freeSlots(i, u); best.by = u.id; }
  return best;
}
export function freeSlots(i, u) { const s = sites[i]; if (s) for (const q of [...s.slots, ...s.upstairs]) if (q.by === u.id) q.by = null; }

// a doorway blown through the wall of site i at (x, z), outward (nx, nz): every nav cell of the wall line within a
// metre of the mark becomes one of its doors, as scanSites marks them; free window slots there go, and the cells are
// re-read so the hole is walked by squads sent in and by no one else
export function addDoor(i, x, z, nx, nz) {
  const s = sites[i]; if (!s || s.dead) return;
  const alongX = nz !== 0, w = nx < 0 ? s.x0 : nx > 0 ? s.x1 - VS : nz < 0 ? s.z0 : s.z1 - VS, line = Math.floor(w + 1e-6), m = alongX ? x : z;
  const add = [];
  for (let a = Math.floor(m - 1); a <= Math.floor(m + 1); a++) {
    const k = alongX ? line * NC + a : a * NC + line;
    if (a < 0 || a >= NC || s.doors.includes(k)) continue;
    s.doors.push(k); door[k] = 1; add.push(k);
  }
  if (!add.length) return;
  s.slots = s.slots.filter(q => q.by !== null || !add.includes(q.k));
  s.n0 = s.cells.filter(k => !door[k]).length; delete s.reserve;
  navAround(alongX ? m : line + .5, alongX ? line + .5 : m, 1.6); nav.ver++;
}
