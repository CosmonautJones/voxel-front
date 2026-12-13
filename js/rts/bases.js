// ───────────────────────── a side's base: the buildings it starts with and puts up, written into the voxel world
// like the map's own buildings (so shells open them and the solver brings them down) and registered as sites (so
// infantry can hold them)
import { CONC, BRICK, STEEL, AIR, VS } from '../constants.js';
import { W, idx } from '../world.js';
import { S } from '../state.js';
import { B, put } from '../buildings.js';
import { ZONES, ZZ, TEAMS, MAP_M, NC } from './config.js';
import { sites, addSite, addSiteNow, siteAlive, retireDoors } from './sites.js';
import { canWalk, hgt, cellOf, navAround } from './nav.js';
import { roadLines } from './map.js';
import { SK } from './skirmish.js';
import { TYPES } from './config.js';
import { units } from './units.js';

const HQ = 30;   // the command post: 6 m square (in voxels)
const SAND = [.70, .62, .46];
const rgb = h => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];

// the voxel box [x0, z0, x1, z1] (with a 2 m margin) holds nothing from the ground up
export function clearBox(x0, z0, x1, z1, top = 32) {
  for (let z = Math.max(0, z0 - 10); z < Math.min(W.NZ, z1 + 10); z++) for (let x = Math.max(0, x0 - 10); x < Math.min(W.NX, x1 + 10); x++)
    for (let y = 0; y < top; y++) if (W.mat[idx(x, y, z)]) return false;
  return true;
}

// where a side's HQ goes: near the middle of its zone, the first clear spot (in voxels, its corner)
export function hqSpot(team) {
  const [a, b] = ZONES[team], cx = (a + b) / 2;
  for (const cz of (MAP_M > 160 ? [98,126,84,140,56,168] : [30, 66, 40, 56, 22, 74, 48, 14, 82])) for (const dx of [0, -4, 4, -6, 6]) {
    const x0 = Math.round((cx + dx - 3) / .2), z0 = Math.round((cz - 3) / .2);
    if ((cx + dx - 3) < a + 1 || (cx + dx + 3) > b - 1 || cz - 3 < ZZ[0] + 1 || cz + 3 > ZZ[1] - 1) continue;
    if (clearBox(x0, z0, x0 + HQ, z0 + HQ)) return [x0, z0];
  }
  return null;
}

// the command post: a floor, sandbag walls two blocks thick with firing slits, a door toward the enemy, a flat roof
// with a parapet, and a flag on a pole in the side's colour. Returns its site box in voxels.
export function buildHQ(team, x0, z0) {
  B.PX = x0; B.PZ = z0; const n = HQ, out = team ? 'w' : 'e', mid = n / 2;
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) put(x, 0, z, CONC);
  B.brick = SAND;
  const edge = (x, z) => x < 2 || z < 2 || x >= n - 2 || z >= n - 2;
  for (let y = 1; y <= 12; y++) for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    if (!edge(x, z)) continue;
    const u = x < 2 || x >= n - 2 ? z : x, side = x < 2 ? 'w' : x >= n - 2 ? 'e' : z < 2 ? 's' : 'n';
    const door = side === out && u >= mid - 3 && u < mid + 3 && y <= 10;
    const slit = y >= 6 && y <= 9 && u > 3 && u < n - 4 && (u % 8 >= 2 && u % 8 <= 5);
    put(x, y, z, door || slit ? AIR : BRICK);
  }
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { put(x, 13, z, CONC, .8); if (edge(x, z) && (x < 1 || z < 1 || x >= n - 1 || z >= n - 1)) put(x, 14, z, BRICK); }
  B.paint = [.35, .35, .36]; for (let y = 14; y < 34; y++) put(3, y, 3, STEEL);
  // The solver weighs the banner like its poles. Support both ends on the big boards.
  if (MAP_M > 160) for (let y=14;y<34;y++) put(12,y,3,STEEL);
  B.paint = rgb(TEAMS[team].ring);
  for (let y = 27; y < 33; y++) for (let x = 4; x < 12; x++) put(x, y, 3, STEEL);
  addSite(x0, z0, x0 + n, z0 + n, 'hq');
  return [x0, z0, x0 + n, z0 + n];
}

// ───────────────────────── buildings engineers put up in a skirmish
// KINDS: what each costs (supply), how long it takes to build (seconds of an engineer working within 4 m), its size in
// metres (w along x, d along z) and the units it unlocks
export const KINDS = {
  hq: { name: 'HQ', cost: 0, time: 0, w: 6, d: 6, makes: ['rifle', 'engineer'] },
  barracks: { name: 'Barracks', cost: 500, time: 25, w: 8, d: 6, makes: ['rocket', 'sniper'] },
  motor: { name: 'Motor pool', cost: 800, time: 35, w: 10, d: 8, makes: ['tank'] },
  pit: { name: 'Gun pit', cost: 350, time: 20, w: 4, d: 4, makes: ['arty'] },
};
export const BUILDS = ['barracks', 'motor', 'pit'];
// b = { kind, team, x0, z0, x1, z1 (metres), vx0, vz0 (voxels), vox: [[i, x, y, z, m, brick, paint, t]] sorted by y,
// n: how many are placed, top: the layer reached, done: 0..1, site: its site index once done (-1 before), dead, grp }
export const buildings = [];
export function resetBuildings() { buildings.length = 0; }
export function registerHQ(team, box, site) {
  if (!box) return;
  const [vx0, vz0, vx1, vz1] = box;
  buildings.push({ kind: 'hq', team, x0: vx0 * VS, z0: vz0 * VS, x1: vx1 * VS, z1: vz1 * VS, vx0, vz0, vox: [], n: 0, top: 0, done: 1, site, dead: false, grp: -1, chk: 0, q: [], qt: 0, rally: null, made: null });
}

const OLIVE = [.40, .43, .30], TAN = [.66, .58, .44], GREY = [.36, .37, .37];
// a model as a list of voxels, relative to its corner, in the order they are put up: floor first, then layer by layer
function model(kind, team) {
  const K = KINDS[kind], nx = Math.round(K.w / VS), nz = Math.round(K.d / VS), out = [], v = [];
  const ring = rgb(TEAMS[team].ring), front = team ? 'w' : 'e';   // the door faces the enemy
  const P = (x, y, z, m, brick = TAN, paint = GREY, t = 1) => v.push([x, y, z, m, brick, paint, t]);
  const side = (x, z) => x < 2 ? 'w' : x >= nx - 2 ? 'e' : z < 2 ? 's' : 'n';
  const along = (x, z) => x < 2 || x >= nx - 2 ? z : x;
  if (kind === 'pit') {   // a ring of sandbags, open to the rear, around a concrete bed
    const mid = nz / 2;
    for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
      const r = Math.max(Math.abs(x - nx / 2 + .5), Math.abs(z - nz / 2 + .5)), edge = r >= nx / 2 - 3;
      if (!edge) { P(x, 0, z, CONC, TAN, GREY, .85); continue; }
      const gap = (team ? x >= nx - 3 : x < 3) && Math.abs(z - mid + .5) < 3;   // the way in, at the rear
      for (let y = 0; y <= (gap ? 0 : r >= nx / 2 - 1 ? 4 : 5); y++) P(x, y, z, BRICK, SAND);
    }
  } else {
    const H = kind === 'motor' ? 15 : 12, mid = nz / 2, dw = kind === 'motor' ? 10 : 3;   // the motor pool has a wide door
    for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) P(x, 0, z, CONC);
    const wall = kind === 'motor' ? OLIVE : TAN;
    for (let y = 1; y <= H; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
      if (!(x < 2 || z < 2 || x >= nx - 2 || z >= nz - 2)) continue;
      const s = side(x, z), u = along(x, z), n = s === 'w' || s === 'e' ? nz : nx;
      if (s === front && Math.abs(u - mid + .5) < dw && y <= H - 2) continue;   // the door
      if (y >= 6 && y <= 9 && u > 3 && u < n - 4 && u % 8 >= 2 && u % 8 <= 5 && !(s === front && Math.abs(u - mid + .5) < dw + 2)) continue;   // windows
      if (y >= H - 1) P(x, y, z, STEEL, wall, ring);   // a band in the side's colour under the roof
      else P(x, y, z, BRICK, wall);
    }
    // the roof: a slab, then a low pitched steel roof with its ridge along x
    for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) P(x, H + 1, z, CONC, TAN, GREY, .8);
    for (let j = 0; 1 + 2 * j < nz - 2 - 2 * j; j++) for (let z = 1 + 2 * j; z <= nz - 2 - 2 * j; z++) for (let x = 0; x < nx; x++) P(x, H + 2 + j, z, STEEL, wall, OLIVE);   // stepped, each course on the one below
  }
  v.sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0] - b[0]);
  return v;
}

const segDist = (px, pz, [ax, az], [bx, bz]) => {
  const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1, k = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L));
  return Math.hypot(px - ax - dx * k, pz - az - dz * k);
};
function onRoad(x0, z0, x1, z1) {
  for (let z = z0; z <= z1 + 1e-6; z += .5) for (let x = x0; x <= x1 + 1e-6; x += .5)
    for (const r of roadLines) for (let i = 1; i < r.pts.length; i++) if (segDist(x, z, r.pts[i - 1], r.pts[i]) < r.w / 2 + .3) return true;
  return false;
}
const rectOf = (kind, x, z) => { const K = KINDS[kind], vx0 = Math.round((x - K.w / 2) / VS), vz0 = Math.round((z - K.d / 2) / VS); return [vx0, vz0, vx0 + Math.round(K.w / VS), vz0 + Math.round(K.d / VS)]; };
// whether a side can put up a building of this kind centred on (x, z): true, or the reason it can't ('supply', 'zone',
// 'road', 'building' (too close to another, 2 m), 'blocked' (something in the way, or uneven ground))
export function canBuild(team, kind, x, z) {
  const K = KINDS[kind]; if (!K || kind === 'hq') return 'kind';
  if (SK.supply[team] < K.cost) return 'supply';
  const [vx0, vz0, vx1, vz1] = rectOf(kind, x, z), x0 = vx0 * VS, z0 = vz0 * VS, x1 = vx1 * VS, z1 = vz1 * VS, [a, b] = ZONES[team];
  if (x0 < 1 || z0 < 1 || x1 > MAP_M - 1 || z1 > MAP_M - 1) return 'zone';
  const inZone = x0 >= a && x1 <= b && z0 >= ZZ[0] && z1 <= ZZ[1];
  if (!inZone && !SK.points.some(p => p.holder === team && Math.hypot(p.x - x, p.z - z) <= 10)) return 'zone';
  if (onRoad(x0, z0, x1, z1)) return 'road';
  if (buildings.some(o => !o.dead && x0 < o.x1 + 2 && x1 > o.x0 - 2 && z0 < o.z1 + 2 && z1 > o.z0 - 2)) return 'building';
  if (sites.some(s => !s.dead && x0 < s.x1 + 2 && x1 > s.x0 - 2 && z0 < s.z1 + 2 && z1 > s.z0 - 2)) return 'building';
  let lo = 1e9, hi = -1e9;   // open, and level enough to build on
  for (let cz = Math.floor(z0); cz < z1; cz++) for (let cx = Math.floor(x0); cx < x1; cx++) {
    if (!canWalk(cx + .5, cz + .5)) return 'blocked';
    const h = hgt[cellOf(cx + .5, cz + .5)]; lo = Math.min(lo, h); hi = Math.max(hi, h);
  }
  if (hi - lo > .4) return 'blocked';
  if (!clearBox(vx0, vz0, vx1, vz1, 40)) return 'blocked';
  return true;
}
// a building begun: paid for now; it goes up as engineers work at it (stepBuildings)
export function startBuilding(team, kind, x, z, grp = -1) {
  if (canBuild(team, kind, x, z) !== true) return null;
  const K = KINDS[kind], [vx0, vz0, vx1, vz1] = rectOf(kind, x, z);
  SK.supply[team] -= K.cost;
  const vox = model(kind, team).map(([x, y, z, ...r]) => [idx(vx0 + x, y, vz0 + z), x, y, z, ...r]);
  const b = { kind, team, x0: vx0 * VS, z0: vz0 * VS, x1: vx1 * VS, z1: vz1 * VS, vx0, vz0, vox, n: 0, top: 0, done: 0, site: -1, dead: false, grp, chk: 0, navT: 0, work: 0, q: [], qt: 0, rally: null, made: null };
  buildings.push(b); return b;
}
// a building a mission starts with: put up whole at once, centred on (x, z), wherever the mission says (no supply, no
// zone); a gun pit, empty (the mission sets its howitzer in it)
export function prebuild(kind, team, x, z) {
  const K = KINDS[kind], [vx0, vz0, vx1, vz1] = rectOf(kind, x, z);
  const vox = model(kind, team).map(([x, y, z, ...r]) => [idx(vx0 + x, y, vz0 + z), x, y, z, ...r]);
  B.PX = vx0; B.PZ = vz0; for (const [, x, y, z, m, brick, paint, t] of vox) { B.brick = brick; B.paint = paint; put(x, y, z, m, t); }
  const b = { kind, team, x0: vx0 * VS, z0: vz0 * VS, x1: vx1 * VS, z1: vz1 * VS, vx0, vz0, vox, n: vox.length, top: vox.at(-1)[2], done: 1, site: -1, dead: false, grp: -1, chk: 0, navT: 0, work: 0, q: [], qt: 0, rally: null, made: null };
  if (kind !== 'pit') b.site = addSiteNow(vx0, vz0, vx1, vz1, kind);
  navAround((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, Math.max(b.x1 - b.x0, b.z1 - b.z0) / 2 + 1.5); S.structDirty = true;
  buildings.push(b); return b;
}
// called off before it is finished: the unbuilt share of its cost comes back (what is up stays up)
export function cancelBuilding(b) {
  if (b.done >= 1 || b.dead) return 0;
  const back = Math.round(KINDS[b.kind].cost * (1 - b.done)); SK.supply[b.team] += back;
  b.dead = true; buildings.splice(buildings.indexOf(b), 1); return back;
}
// the units a side can buy: from its HQ (while it stands) and its finished buildings
export function unlocked(team) {
  const out = new Set();
  for (const b of buildings) if (b.team === team && !b.dead && b.done >= 1) for (const t of KINDS[b.kind].makes) out.add(t);
  return [...out];
}
const working = (b, units) => units.some(u => u.alive && u.team === b.team && u.type === 'engineer'
  && Math.max(b.x0 - u.x, u.x - b.x1, 0) ** 2 + Math.max(b.z0 - u.z, u.z - b.z1, 0) ** 2 <= 16);
const share = b => { let k = 0; for (let j = 0; j < b.n; j++) if (W.mat[b.vox[j][0]] === b.vox[j][4]) k++; return b.n ? k / b.n : 1; };
export function stepBuildings(dt, units) {
  for (let i = buildings.length - 1; i >= 0; i--) {
    const b = buildings[i];
    if ((b.chk -= dt) <= 0) {   // lost: a finished building whose site can no longer be held (a pit: half its bags gone); a rising one shot to bits
      b.chk = .5;
      const gone = b.done >= 1 ? (b.site >= 0 ? sites[b.site].dead || !siteAlive(b.site) : share(b) < .5) : b.n > 200 && share(b) < .45;
      if (gone) { b.dead = true; while (b.q.length) unqueue(b); if (b.site >= 0) retireDoors(b.site); buildings.splice(i, 1); continue; }   // what it had queued is paid back
    }
    if (b.done >= 1 || !working(b, units)) continue;
    const K = KINDS[b.kind]; b.work += dt; b.done = Math.min(1, b.done + dt / K.time);
    const to = b.done >= 1 ? b.vox.length : Math.floor(b.done * b.vox.length);
    if (to > b.n) {
      B.PX = b.vx0; B.PZ = b.vz0;
      for (; b.n < to; b.n++) { const [, x, y, z, m, brick, paint, t] = b.vox[b.n]; B.brick = brick; B.paint = paint; put(x, y, z, m, t); b.top = y; }
      S.structDirty = true;
      if ((b.navT -= dt) <= 0 || b.done >= 1) { b.navT = .5; navAround((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, Math.max(b.x1 - b.x0, b.z1 - b.z0) / 2 + 1.5); }
    }
    if (b.done >= 1 && b.kind !== 'pit') b.site = addSiteNow(b.vx0, b.vz0, b.vx0 + Math.round(K.w / VS), b.vz0 + Math.round(K.d / VS), b.kind);
  }
}

// ───────────────────────── production: units bought from a building, paid for when queued, out of its door in turn
export const BUILD_T = { rifle: 12, engineer: 14, rocket: 15, sniper: 18, tank: 28, arty: 24 };   // seconds each
export const QMAX = 5;
const aliveGrp = g => g != null && units.some(u => u.grp === g && u.alive);
// 'ok', 'locked' (it doesn't make that, or isn't finished), 'full' (five queued; a gun pit: one howitzer at a time) or 'poor'
// what each side may buy (null: all its buildings make); the campaign's unlocks limit blue's
export const allow = [null, null];
export const makesOf = b => KINDS[b.kind].makes.filter(t => !allow[b.team] || allow[b.team].includes(t));
export function queue(b, type) {
  if (!b || b.dead || b.done < 1 || !makesOf(b).includes(type)) return 'locked';
  if (b.q.length >= QMAX || b.kind === 'pit' && (b.q.length || aliveGrp(b.made))) return 'full';
  const c = TYPES[type].cost; if (SK.supply[b.team] < c) return 'poor';
  SK.supply[b.team] -= c; b.q.push(type); return 'ok';
}
// the last one queued taken off, its cost paid back: its type, or null
export function unqueue(b) {
  if (!b || !b.q.length) return null;
  const t = b.q.pop(); SK.supply[b.team] += TYPES[t].cost; if (!b.q.length) b.qt = 0; return t;
}
// spawn(b, type) puts the squad out of the door and returns its group, or -1 when there is no room there yet (it waits)
export function stepProduction(dt, spawn) {
  for (const b of buildings) if (!b.dead && b.done >= 1 && b.q.length) {
    const T = BUILD_T[b.q[0]]; b.qt = Math.min(T, b.qt + dt);
    if (b.qt >= T) { const g = spawn(b, b.q[0]); if (g >= 0) { b.q.shift(); b.qt = 0; b.made = g; } }
  }
}
// where new units come out: [x, z, outward x, outward z], just outside the door (a gun pit's: its open rear)
export function doorSpot(b) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, s = b.site >= 0 && sites[b.site];
  let x = cx, z = cz;
  if (s && s.doors.length) { x = 0; z = 0; for (const k of s.doors) { x += k % NC + .5; z += ((k / NC) | 0) + .5; } x /= s.doors.length; z /= s.doors.length; }
  else x = b.team ? b.x1 : b.x0;   // a pit opens to the rear
  const e = [[x - b.x0, -1, 0], [b.x1 - x, 1, 0], [z - b.z0, 0, -1], [b.z1 - z, 0, 1]].sort((p, q) => p[0] - q[0])[0];
  const nx = e[1], nz = e[2];
  return [nx ? (nx < 0 ? b.x0 : b.x1) + nx * 2 : x, nz ? (nz < 0 ? b.z0 : b.z1) + nz * 2 : z, nx, nz];
}
// the building at (x, z) (metres), or null
export const buildingAt = (x, z) => buildings.find(b => !b.dead && x >= b.x0 - .3 && x <= b.x1 + .3 && z >= b.z0 - .3 && z <= b.z1 + .3) || null;
