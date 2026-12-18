// ───────────────────────── Voxel Front: Tactics. The board: the map painted on the table and built from voxels.
// A square is 6 m, 30 voxels. A building stands in the north of its square with a yard to the south, where the unit
// holding it stands in plain view. What the rules call a town coming down is done here, with the engine.
import { VS, H, CONC, BRICK, WOOD, STEEL, RUB, GLASS, HP0, BRICKS, hash3 } from '../constants.js';
import { later } from '../state.js';
import { W, idx, addVox, delVox, damageSphere } from '../world.js';
import { B, shell } from '../buildings.js';
import { burst, puff, emit, fires } from '../fx.js';
import { sample, boom } from '../audio.js';
import { MAP_M, GRID } from '../rts/config.js';
import { paint, tree, scorch, clearScorch } from '../rts/map.js';
import { clearTerrain, keepOut, clearKeep } from '../rts/terrain.js';
import { navAround } from '../rts/nav.js';
import { shake } from '../rts/camera.js';
import { N, TILE_M, isBuilding } from './data.js';

const TV = GRID / N;                 // voxels a square
const YARD = 1.5;                    // a unit on a building square stands this far south of the middle (m)
// a building's footprint inside its square, in voxels from the square's north-west corner
const FOOT = { town: [3, 2, 24, 14], factory: [2, 2, 26, 14], hq: [5, 1, 20, 15] };
const I = (x, y) => y * N + x;
const rnd = (a, b, c) => hash3(a * 7 + 3, b * 13 + 5, c);

export const centre = (x, y) => [(x + .5) * TILE_M, (y + .5) * TILE_M];
export function standOn(kind, x, y) { const [cx, cz] = centre(x, y); return isBuilding(kind) ? [cx, cz + YARD] : [cx, cz]; }   // kind: what the square is ('town', 'plain', ...)
export const stand = (state, x, y) => standOn(state.tiles[I(x, y)].t, x, y);
export function squareAt(wx, wz) {
  const x = Math.floor(wx / TILE_M), y = Math.floor(wz / TILE_M);
  return x >= 0 && y >= 0 && x < N && y < N ? [x, y] : null;
}
// where a building's flag flies: over the middle of its roof (m), or null for a square with no building
export function flagAt(t, x, y) {
  const f = FOOT[t]; if (!f) return null;
  const top = (t === 'hq' ? 2 * H + 4 : t === 'factory' ? H + 4 : H + 8) * VS;
  return [(x * TV + f[0] + f[2] / 2) * VS, top, (y * TV + f[1] + f[3] / 2) * VS];
}
// the point on a building's wall that faces (fx, fz), a little above the ground: where a shell from there lands
export function faceToward(kind, x, y, fx, fz) {
  const f = FOOT[kind] || [6, 6, 18, 18];   // rubble: the middle of the heap
  const x0 = (x * TV + f[0]) * VS, z0 = (y * TV + f[1]) * VS, x1 = x0 + f[2] * VS, z1 = z0 + f[3] * VS;
  return [Math.min(x1, Math.max(x0, fx)), 1.4, Math.min(z1, Math.max(z0, fz))];
}
export function blocksIn(x, y) {
  let n = 0; const NXZ = W.NXZ, NX = W.NX, mat = W.mat;
  for (let z = y * TV; z < (y + 1) * TV; z++) for (let vx = x * TV; vx < (x + 1) * TV; vx++) { const c = z * NX + vx; for (let h = 0; h < W.yUse; h++) if (mat[h * NXZ + c]) n++; }
  return n;
}

// ───────────────────────── paint
function grass(g, k) {
  g.fillStyle = '#6f8f45'; g.fillRect(0, 0, 2048, 2048);
  for (let i = 0; i < 9000; i++) {   // flecks, so the green is never flat
    const v = hash3(i, 5, 3), w = hash3(i, 5, 5);
    g.fillStyle = `rgba(${80 + v * 60 | 0},${110 + w * 50 | 0},${45 + v * 25 | 0},.3)`;
    g.fillRect(hash3(i, 1, 5) * 2048, hash3(i, 2, 5) * 2048, 3, 3 + w * 5);
  }
  for (let i = 0; i < 220; i++) {
    const x = hash3(i, 3, 1) * MAP_M, z = hash3(i, 4, 1) * MAP_M, r = 2 + hash3(i, 5, 1) * 6, d = hash3(i, 6, 1) > .5;
    const gr = g.createRadialGradient(x * k, z * k, 0, x * k, z * k, r * k); gr.addColorStop(0, d ? 'rgba(60,85,35,.2)' : 'rgba(170,180,90,.15)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect((x - r) * k, (z - r) * k, 2 * r * k, 2 * r * k);
  }
}
// a band from the middle of a square toward each neighbour for which `joins` is true (and off the board's edge)
function band(g, k, state, x, y, w, style, joins, dash) {
  const [cx, cz] = centre(x, y);
  g.strokeStyle = style; g.lineWidth = w * k; g.lineCap = 'round'; g.setLineDash(dash || []);
  let any = false;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx, ny = y + dy, off = nx < 0 || ny < 0 || nx >= N || ny >= N;
    if (off ? !joins(null) : !joins(state.tiles[I(nx, ny)].t)) continue;
    any = true; g.beginPath(); g.moveTo(cx * k, cz * k); g.lineTo((cx + dx * TILE_M / 2) * k, (cz + dy * TILE_M / 2) * k); g.stroke();
  }
  if (!any) { g.beginPath(); g.moveTo(cx * k, cz * k); g.lineTo(cx * k + .01, cz * k); g.stroke(); }
  g.setLineDash([]);
}
function cobbles(g, k, x0, z0, x1, z1) {
  g.fillStyle = '#a49a88'; g.fillRect(x0 * k, z0 * k, (x1 - x0) * k, (z1 - z0) * k);
  for (let z = z0; z < z1 - .2; z += .45) for (let x = x0 + ((z * 2.2 | 0) & 1) * .22; x < x1 - .3; x += .45) {
    const v = 140 + hash3(x * 9 | 0, z * 9 | 0, 2) * 50 | 0; g.fillStyle = `rgb(${v},${v - 8},${v - 20})`; g.fillRect(x * k + 1, z * k + 1, .4 * k - 2, .4 * k - 2);
  }
}
function paintBoard(state) {
  const g = paint.g, k = paint.k; g.setTransform(1, 0, 0, 1, 0, 0); g.setLineDash([]);
  grass(g, k);
  const each = f => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) f(x, y, state.tiles[I(x, y)].t, x * TILE_M, y * TILE_M); };
  const wet = t => t === 'river' || t === 'bridge' || t === null, way = t => t === 'road' || t === 'bridge' || isBuilding(t) || t === 'rubble';
  each((x, y, t, wx, wz) => {   // undergrowth and yards first, so water and roads lie over their edges
    if (t === 'woods') { g.fillStyle = 'rgba(52,78,36,.55)'; g.beginPath(); g.roundRect((wx + .3) * k, (wz + .3) * k, 5.4 * k, 5.4 * k, 1.2 * k); g.fill(); }
    if (isBuilding(t)) cobbles(g, k, wx + .35, wz + .35, wx + 5.65, wz + 5.65);
    if (t === 'rubble') { g.fillStyle = 'rgba(92,82,70,.8)'; g.beginPath(); g.roundRect((wx + .35) * k, (wz + .35) * k, 5.3 * k, 5.3 * k, .8 * k); g.fill(); }
  });
  each((x, y, t) => { if (t === 'river' || t === 'bridge') band(g, k, state, x, y, 5.2, '#8a8f6a', wet); });      // the banks
  each((x, y, t) => { if (t === 'river' || t === 'bridge') band(g, k, state, x, y, 4.4, '#3f7fa6', wet); });
  each((x, y, t) => { if (t === 'river' || t === 'bridge') band(g, k, state, x, y, 2.6, 'rgba(110,175,205,.55)', wet); });
  for (let y = 1; y < N; y++) for (let x = 1; x < N; x++) {   // where four wet squares meet, the bands leave a dry island: flood it
    if (![[x - 1, y - 1], [x, y - 1], [x - 1, y], [x, y]].every(([a, b]) => state.tiles[I(a, b)].t === 'river')) continue;
    for (const [r, c] of [[2.3, '#3f7fa6'], [1.5, 'rgba(110,175,205,.55)']]) { g.fillStyle = c; g.beginPath(); g.arc(x * TILE_M * k, y * TILE_M * k, r * k, 0, 7); g.fill(); }
  }
  each((x, y, t, wx, wz) => {   // ripples
    if (t !== 'river') return;
    for (let i = 0; i < 7; i++) { g.fillStyle = 'rgba(225,240,245,.35)'; g.fillRect((wx + 1.2 + rnd(x, y, i) * 3.4) * k, (wz + .6 + rnd(y, x, i) * 4.8) * k, (.5 + rnd(x, i, y) * .6) * k, .08 * k); }
  });
  each((x, y, t) => { if (t === 'road') band(g, k, state, x, y, 3.5, '#8d8a80', way); });
  each((x, y, t) => { if (t === 'road') band(g, k, state, x, y, 2.9, '#4a4b4c', way); });
  each((x, y, t) => { if (t === 'road') band(g, k, state, x, y, .14, 'rgba(235,225,190,.75)', q => q === 'road' || q === 'bridge', [1.1 * k, 1.3 * k]); });
  each((x, y, t, wx, wz) => {   // a bridge: planks from bank to bank, lying along the road
    if (t !== 'bridge') return;
    const ew = [x - 1, x + 1].some(nx => nx >= 0 && nx < N && way(state.tiles[I(nx, y)].t));
    g.save(); g.translate((wx + 3) * k, (wz + 3) * k); if (!ew) g.rotate(Math.PI / 2);
    g.fillStyle = '#6d5136'; g.fillRect(-3 * k, -1.8 * k, 6 * k, 3.6 * k);
    for (let i = 0; i < 15; i++) { g.fillStyle = i & 1 ? '#8a6a48' : '#7c5d3e'; g.fillRect((-3 + i * .4 + .03) * k, -1.7 * k, .34 * k, 3.4 * k); }
    g.restore();
  });
  // the grid, faint: this is a board game
  g.strokeStyle = 'rgba(20,30,15,.2)'; g.lineWidth = Math.max(1.5, .07 * k);
  for (let i = 0; i <= N; i++) { g.beginPath(); g.moveTo(i * TILE_M * k, 0); g.lineTo(i * TILE_M * k, MAP_M * k); g.moveTo(0, i * TILE_M * k); g.lineTo(MAP_M * k, i * TILE_M * k); g.stroke(); }
  paint.tex.needsUpdate = true;
}

// ───────────────────────── voxels
function pv(x, y, z, m, r, g, b, hp, vary = .12) {
  if (x < 1 || z < 1 || x >= GRID - 1 || z >= GRID - 1) return;
  const i = idx(x, y, z); if (W.mat[i]) delVox(i);
  const v = 1 - vary / 2 + vary * hash3(x, y, z); addVox(i, m, hp ?? HP0[m], r * v, g * v, b * v);
}
function hipRoof(ox, oz, bx, bz, y0, r, g, b) {   // rings stepping in, each resting on the one below
  for (let k = 0; 2 * k < Math.min(bx, bz); k++) for (let z = oz + k; z < oz + bz - k; z++) for (let x = ox + k; x < ox + bx - k; x++)
    if (x <= ox + k + 1 || z <= oz + k + 1 || x >= ox + bx - k - 2 || z >= oz + bz - k - 2) pv(x, y0 + k, z, BRICK, r, g, b, undefined, .14);
}
function doorSouth(ox, oz, bx, bz, u0) {   // the engine's shell puts its door in the north wall; the yard is to the south
  for (let y = 1; y <= 11; y++) for (let u = u0; u < u0 + 5; u++) { const i = idx(ox + u, y, oz + bz - 1); if (W.mat[i]) delVox(i); }
}
const ROOFS = [[.42, .2, .16], [.3, .3, .33], [.47, .28, .17], [.24, .3, .27]];
function town(x, y) {
  const [fx, fz, bx, bz] = FOOT.town, ox = x * TV + fx, oz = y * TV + fz, k = (rnd(x, y, 1) * 6) | 0;
  B.brick = BRICKS[k]; shell(ox, oz, bx, bz, 1, 11, 4, 0); doorSouth(ox, oz, bx, bz, 15);
  const c = ROOFS[(rnd(x, y, 2) * ROOFS.length) | 0]; hipRoof(ox - 1, oz - 1, bx + 2, bz + 2, H + 1, c[0], c[1], c[2]);
  for (let h = H + 1; h < H + 9; h++) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) pv(ox + 4 + a, h, oz + 5 + b, BRICK, .35, .2, .17);   // a chimney
}
function factory(x, y) {
  const [fx, fz, bx, bz] = FOOT.factory, ox = x * TV + fx, oz = y * TV + fz;
  B.brick = [.36, .37, .4]; shell(ox, oz, bx, bz, 1, 11, 4, 3); doorSouth(ox, oz, bx, bz, 4); doorSouth(ox, oz, bx, bz, 15);
  for (let k = 0; k < 3; k++) for (let z = 2; z < bz - 2; z++) for (let s = 0; s < 6; s++) {   // a saw-tooth roof light
    const xx = ox + 3 + k * 8 + s; if (s < 5) pv(xx, H + 1 + (s >> 1), oz + z, s < 4 ? STEEL : GLASS, .45, .47, .5, s < 4 ? 30 : 4);
  }
  for (let h = H + 1; h < H + 20; h++) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (a !== 1 || b !== 1 || h < H + 3) pv(ox + bx - 5 + a, h, oz + 3 + b, BRICK, .4, .2, .16);   // the stack
}
function hq(x, y) {
  const [fx, fz, bx, bz] = FOOT.hq, ox = x * TV + fx, oz = y * TV + fz;
  B.brick = BRICKS[3]; shell(ox, oz, bx, bz, 2, 9, 3, 3); doorSouth(ox, oz, bx, bz, 8);
  for (let h = 2 * H + 1; h < 2 * H + 4; h++) for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) pv(ox + 7 + a, h, oz + 4 + b, CONC, .5, .5, .5);   // the flag's plinth
}
function rubbleHeap(x, y) {   // what a fallen town is on a board rebuilt from a saved game: stubs of wall and a heap
  const ox = x * TV + 3, oz = y * TV + 2;
  for (let z = 0; z < 20; z++) for (let vx = 0; vx < 24; vx++) {
    const d = Math.hypot((vx - 12) / 12, (z - 9) / 10), h = Math.round((1 - d) * 4 * (.4 + 1.1 * rnd(ox + vx, oz + z, 4)));
    for (let k = 0; k < h; k++) { const v = .34 + .2 * rnd(vx, k, z); pv(ox + vx, k, oz + z, RUB, v * 1.05, v * .97, v * .9); }
  }
  for (const [a, b, n] of [[0, 0, 9], [23, 0, 6], [0, 13, 5], [14, 0, 4]]) for (let h = 0; h < n; h++) for (let s = 0; s < 3; s++) pv(ox + a + (b ? 0 : s * (a ? -1 : 1)), h, oz + b + (b ? -s : 0), BRICK, .5, .28, .22);
}
function woods(x, y) {
  const ox = x * TV, oz = y * TV, s = x * 31 + y * 17;
  tree(ox + 6, oz + 5, 17 + (rnd(x, y, 5) * 5 | 0), 5, s); tree(ox + 22, oz + 6, 15 + (rnd(x, y, 6) * 6 | 0), 4.6, s + 1);
  tree(ox + 4, oz + 23, 11, 3.4, s + 2); tree(ox + 24, oz + 22, 12, 3.6, s + 3);   // the nearer pair low, so the squad among them shows
}
function bridge(state, x, y) {
  const ew = [x - 1, x + 1].some(nx => nx >= 0 && nx < N && state.tiles[I(nx, y)].t === 'road');
  for (const side of [5, 24]) for (let s = 0; s < TV; s++) {
    const post = s % 6 === 2, a = x * TV + (ew ? s : side), b = y * TV + (ew ? side : s);
    for (let h = 0; h < (post ? 6 : 4); h++) if (post || h >= 2) pv(a, h, b, WOOD, .42, .3, .2, 40, .2);
  }
}

// Paint the table and build the map on it. The caller has emptied the grid. Squares the game already holds as
// rubble (a saved game) are built as rubble.
export function buildBoard(state) {
  clearScorch(); clearTerrain(); clearKeep();
  paintBoard(state);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = state.tiles[I(x, y)].t;
    if (t === 'town') town(x, y); else if (t === 'factory') factory(x, y); else if (t === 'hq') hq(x, y);
    else if (t === 'rubble') rubbleHeap(x, y); else if (t === 'woods') woods(x, y); else if (t === 'bridge') bridge(state, x, y);
    if (isBuilding(t) || t === 'rubble') keepOut(x * TILE_M + .4, y * TILE_M + .2, x * TILE_M + 5.6, y * TILE_M + 3.4);   // no shell digs under a building
  }
}

// ───────────────────────── what shells do to it
// A hit on a building's wall at world point (px, py, pz). power 0..1: 0 chips it (a reinforced building, or small arms),
// 1 knocks a hole a town can stand a couple of.
export function chip(px, py, pz, power) {
  const broken = damageSphere(px, py, pz, .7 + 1.0 * power, 40 + 170 * power, 0, 0, 0, 1, true);
  navAround(px, pz, 3);
  return broken;
}
// The rules have said the town on this square falls: take its feet away and let the engine drop the rest, then clear
// anything left standing. The square reads as rubble afterwards whatever the solver made of it.
export function bringDown(x, y) {
  const [fx, fz, bx, bz] = FOOT.town, x0 = (x * TV + fx) * VS, z0 = (y * TV + fz) * VS, w = bx * VS, d = bz * VS;
  const blast = (px, py, pz, r, pw, big) => {
    damageSphere(px, py, pz, r, pw, 0, 0, 0, 1.4, true);
    burst(px, py + .3, pz, big ? 1.8 : 1.1); puff(px, py + .4, pz, big ? 14 : 7, r * 1.1, 3 + r);
    for (let k = 0; k < 10; k++) { const a = Math.random() * 6.28, v = 2 + Math.random() * 5; emit(px, py + .2, pz, Math.cos(a) * v, 4 + Math.random() * 6, Math.sin(a) * v, .36, .3, .24, .1 + Math.random() * .12, false); }
  };
  for (let i = 0; i < 4; i++) later(i * .12, () => blast(x0 + w * (.14 + .24 * i), .8, z0 + d * (i & 1 ? .3 : .7), 1.9, 420, true));
  later(.9, () => { for (let i = 0; i < 3; i++) blast(x0 + w * (.2 + .3 * i), 1.6, z0 + d * .5, 2.1, 380, false); });
  // Whatever is still up, or has come down in one piece: walls that kept their footing, a roof that landed whole.
  // Three passes, because pieces are still landing after the first; each clears from knee height up and leaves the
  // heap on the ground alone.
  for (const at of [1.9, 3, 4.2]) later(at, () => {
    for (let i = 0; i < 4; i++) damageSphere(x0 + w * (.12 + .25 * i), 2.5, z0 + d * .5, 2.2, 500, 0, 0, 0, 1, true);
    navAround(x0 + w / 2, z0 + d / 2, 6);
  });
  later(.05, () => { if (!sample('collapse', .9, { x: x0 + w / 2, y: 2, z: z0 + d / 2 }, .012)) boom(.8, 700, 1.8, { x: x0 + w / 2, y: 2, z: z0 + d / 2 }, .012); });
  fires.push([x0 + w / 2, .4, z0 + d / 2, 9, 1.2]);
  scorch(x0 + w / 2, z0 + d / 2 + 1, 4.5); shake(.7);
  const g = paint.g, k = paint.k; g.fillStyle = 'rgba(92,82,70,.6)'; g.beginPath(); g.roundRect((x * TILE_M + .35) * k, (y * TILE_M + .35) * k, 5.3 * k, 5.3 * k, .8 * k); g.fill(); paint.tex.needsUpdate = true;
}
