// ───────────────────────── a side's base: the buildings it starts with and puts up, written into the voxel world
// like the map's own buildings (so shells open them and the solver brings them down) and registered as sites (so
// infantry can hold them)
import { CONC, BRICK, STEEL, AIR } from '../constants.js';
import { W, idx } from '../world.js';
import { B, put } from '../buildings.js';
import { ZONES, ZZ, TEAMS } from './config.js';
import { addSite } from './sites.js';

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
  for (const cz of [30, 66, 40, 56, 22, 74, 48, 14, 82]) for (const dx of [0, -4, 4, -6, 6]) {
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
  B.paint = rgb(TEAMS[team].ring);
  for (let y = 27; y < 33; y++) for (let x = 4; x < 12; x++) put(x, y, 3, STEEL);
  addSite(x0, z0, x0 + n, z0 + n, 'hq');
  return [x0, z0, x0 + n, z0 + n];
}
