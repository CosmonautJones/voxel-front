// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ the board: painted ground, three battlefields built from voxels, and scenery beyond the edge
import { buildCitadel, buildSunspire, setFortress } from './fortress.js';
import * as THREE from 'three';
import { VS, H, CONC, BRICK, WOOD, GLASS, STEEL, HP0, BRICKS, CARS, hash3 } from '../constants.js';
import { scene, roads, R } from '../render.js';
import { W, idx, addVox, delVox } from '../world.js';
import { B, house as house0, tower as tower0, block as block0, office as office0, car } from '../buildings.js';
import { VOXM } from '../fx.js';
import { GRID, MAP_M, ZONES, ZZ } from './config.js';
import { treeGeo } from './models.js';
import { addSite, clearSites } from './sites.js';
import { terrainMesh, clearTerrain, setHills } from './terrain.js';

// every building a squad could hold is recorded as a site with its footprint (voxels)
const house = (ox, oz) => { house0(ox, oz); addSite(ox, oz, ox + 32, oz + 32, 'house'); };
const office = (ox, oz) => { office0(ox, oz); addSite(ox, oz, ox + 62, oz + 47, 'office'); };
const tower = (ox, oz, bx, bz, f) => { tower0(ox, oz, bx, bz, f); addSite(ox, oz, ox + bx, oz + bz, 'tower'); };
const block = (ox, oz, bx, bz, f) => { block0(ox, oz, bx, bz, f); addSite(ox, oz, ox + bx, oz + bz, 'block'); };

const SRGB = THREE.SRGBColorSpace, cc = new THREE.Color();

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ ground
let ground = null;
scene.traverse(o => { if (o.isMesh && o.geometry && o.geometry.parameters && o.geometry.parameters.width === 4000) ground = o; });

function grassTile(sz, seed) {
  const c = document.createElement('canvas'); c.width = c.height = sz; const g = c.getContext('2d');
  g.fillStyle = '#6f8f45'; g.fillRect(0, 0, sz, sz);
  for (let i = 0; i < sz * sz / 7; i++) {
    const v = hash3(i, seed, 3), w = hash3(i, seed, 5);
    g.fillStyle = `rgba(${80 + v * 60 | 0},${110 + w * 50 | 0},${45 + v * 25 | 0},.35)`;
    g.fillRect(hash3(i, 1, seed) * sz, hash3(i, 2, seed) * sz, 2, 2 + w * 3);
  }
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${hash3(i, 7, seed) > .5 ? '240,230,170' : '230,190,210'},.55)`; g.fillRect(hash3(i, 8, seed) * sz, hash3(i, 9, seed) * sz, 1.5, 1.5); }   // a few flowers
  return c;
}
const outerTex = (() => { const t = new THREE.CanvasTexture(grassTile(256, 11)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1000, 1000); t.colorSpace = SRGB; t.anisotropy = 8; return t; })();

export const roadLines = [];   // the roads drawn on the board: [{ pts: [[x, z]] (metres), w }]
export const paint = { c: null, g: null, tex: null, k: 0, dirty: false, t: 0 };
{
  const c = document.createElement('canvas'); c.width = c.height = 2048; paint.c = c; paint.g = c.getContext('2d'); paint.k = 2048 / MAP_M;
  const t = new THREE.CanvasTexture(c); t.colorSpace = SRGB; t.anisotropy = 8; paint.tex = t;
}

export function groundSetup() {
  // the painted board lies a hair above the endless grass: push the grass down and the board forward in depth, or they
  // fight over the same pixels at the distances a table-top camera works from
  if (ground) { ground.material.map = outerTex; ground.material.color.setRGB(.93, .96, .9); ground.material.needsUpdate = true; ground.position.y -= .06; }
  if (ground) {   // with a hole where the board is, so the grass never covers a crater dug into the board
    const s = new THREE.Shape([[-2000, -2000], [2000, -2000], [2000, 2000], [-2000, 2000]].map(p => new THREE.Vector2(...p)));
    s.holes.push(new THREE.Path([[0, 0], [0, -MAP_M], [MAP_M, -MAP_M], [MAP_M, 0]].map(p => new THREE.Vector2(...p))));   // local y is world -z
    const g = new THREE.ShapeGeometry(s), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + 2000) / 4000, (p.getY(i) + 2000) / 4000);
    ground.geometry.dispose(); ground.geometry = g;
  }
  R.skyMesh.visible = false;
  Object.assign(roads.material, { map: paint.tex, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }); roads.material.needsUpdate = true;
  roads.scale.set(MAP_M / roads.geometry.parameters.width, MAP_M / roads.geometry.parameters.height, 1);
  roads.position.set(MAP_M / 2, .012, MAP_M / 2); roads.visible = false;
  scene.add(terrainMesh(roads.material));   // the board itself, which shells dig into
}

// painters, in metres
const P = {
  base() {
    const g = paint.g, k = paint.k, pat = g.createPattern(grassTile(256, 11), 'repeat');
    g.save(); g.setTransform(k * 4 / 256, 0, 0, k * 4 / 256, 0, 0); g.fillStyle = pat; g.fillRect(0, 0, 2048 * 256 / (k * 4), 2048 * 256 / (k * 4)); g.restore();
    for (let i = 0; i < 260; i++) {   // soft blotches so the green is never flat
      const x = hash3(i, 3, 1) * MAP_M, z = hash3(i, 4, 1) * MAP_M, r = 2 + hash3(i, 5, 1) * 7, d = hash3(i, 6, 1) > .5;
      const gr = g.createRadialGradient(x * k, z * k, 0, x * k, z * k, r * k); gr.addColorStop(0, d ? 'rgba(60,85,35,.22)' : 'rgba(170,180,90,.16)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect((x - r) * k, (z - r) * k, 2 * r * k, 2 * r * k);
    }
  },
  field(x0, z0, x1, z1, kind, along) {   // crops in rows: 0 wheat, 1 green, 2 ploughed
    const g = paint.g, k = paint.k, base = ['#c9b15a', '#7f9b3e', '#7a5a3a'][kind], row = ['rgba(120,95,40,.35)', 'rgba(60,85,30,.4)', 'rgba(60,40,25,.45)'][kind];
    g.fillStyle = base; g.fillRect(x0 * k, z0 * k, (x1 - x0) * k, (z1 - z0) * k);
    g.fillStyle = row;
    if (along) for (let z = z0 + .4; z < z1; z += .9) g.fillRect(x0 * k, z * k, (x1 - x0) * k, .32 * k);
    else for (let x = x0 + .4; x < x1; x += .9) g.fillRect(x * k, z0 * k, .32 * k, (z1 - z0) * k);
    // Sunlit stubble and broken earth baked into the board once at map load.
    g.save(); g.beginPath(); g.rect(x0*k, z0*k, (x1-x0)*k, (z1-z0)*k); g.clip();
    for (let x = x0; x < x1; x += .33) for (let z = z0; z < z1; z += .33) {
      const a = x * 10 | 0, b = z * 10 | 0, v = hash3(a, b, kind);
      const patch = hash3(a >> 4, b >> 4, kind);
      g.fillStyle = v + .35 * patch > .72 ? 'rgba(255,235,156,.19)' : 'rgba(44,37,15,.15)';
      const l = .18 + .56 * hash3(b, a, 17);
      g.fillRect((x + .22 * v)*k, (z + .16 * patch)*k, (along ? l : .14)*k, (along ? .14 : l)*k);
    }
    g.restore();
    g.strokeStyle = 'rgba(70,60,30,.35)'; g.lineWidth = .3 * k; g.strokeRect(x0 * k, z0 * k, (x1 - x0) * k, (z1 - z0) * k);
  },
  road(pts, w, paved) {
    roadLines.push({ pts, w });   // kept, so bases stay off the roads
    const g = paint.g, k = paint.k; g.lineCap = g.lineJoin = 'round';
    const line = (lw, s) => { g.strokeStyle = s; g.lineWidth = lw * k; g.beginPath(); pts.forEach(([x, z], i) => i ? g.lineTo(x * k, z * k) : g.moveTo(x * k, z * k)); g.stroke(); };
    if (paved) { line(w + .8, '#8d8a80'); line(w, '#4a4b4c'); g.setLineDash([1.6 * k, 1.8 * k]); line(.18, 'rgba(235,225,190,.8)'); g.setLineDash([]); }
    else { line(w + 1.2, 'rgba(150,125,80,.5)'); line(w, '#a88d5f'); line(w * .25, 'rgba(120,95,60,.45)'); }
  },
  plaza(x0, z0, x1, z1) {
    const g = paint.g, k = paint.k; g.fillStyle = '#a49a88'; g.fillRect(x0 * k, z0 * k, (x1 - x0) * k, (z1 - z0) * k);
    for (let z = z0; z < z1; z += .45) for (let x = x0 + ((z * 2.2 | 0) & 1) * .22; x < x1; x += .45) {
      const v = 140 + hash3(x * 9 | 0, z * 9 | 0, 2) * 50 | 0; g.fillStyle = `rgb(${v},${v - 8},${v - 20})`; g.fillRect(x * k + 1, z * k + 1, .4 * k - 2, .4 * k - 2);
    }
  },
};

// blasts leave their mark on the ground: soft dark decals, the oldest replaced first
const SCN = 400, scDec = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  for (let i = 0; i < 3; i++) { const ox = 64 + (i - 1) * 9, gr = g.createRadialGradient(ox, 64 + (i & 1) * 6, 0, ox, 64, 58 - i * 8); gr.addColorStop(0, 'rgba(20,16,12,.55)'); gr.addColorStop(.6, 'rgba(35,28,20,.3)'); gr.addColorStop(1, 'rgba(40,32,22,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = SRGB;
  const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), SCN);
  m.count = 0; m.renderOrder = 1; m.frustumCulled = false; scene.add(m); return { m, n: 0 };
})();
const sc4 = new THREE.Matrix4(), scQ = new THREE.Quaternion(), scY = new THREE.Vector3(0, 1, 0), scS = new THREE.Vector3(), scP = new THREE.Vector3();
export function scorch(x, z, r) {
  const i = scDec.n++ % SCN; scQ.setFromAxisAngle(scY, Math.random() * 6.28);
  scDec.m.setMatrixAt(i, sc4.compose(scP.set(x, .02 + (i % 7) * .002, z), scQ, scS.set(r, 1, r)));
  scDec.m.count = Math.min(SCN, scDec.n); scDec.m.instanceMatrix.needsUpdate = true;
}
// and the fallen leave theirs: blocky splats of blood, drawn pixel by pixel so they match the blocks
const BLN = 500, blDec = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 24; const g = c.getContext('2d');
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
    const d = Math.hypot(x - 11.5, y - 11.5) / 11.5, n = hash3(x, y, 5), m = hash3(x >> 2, y >> 2, 9);
    if (d + (n - .5) * .35 + (m - .5) * .5 > .78) continue;
    const v = .75 + n * .3; g.fillStyle = `rgba(${105 * v | 0},${10 * v | 0},${9 * v | 0},${d < .5 ? .9 : .75})`; g.fillRect(x, y, 1, 1);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = SRGB; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), BLN);
  m.count = 0; m.renderOrder = 1; m.frustumCulled = false; scene.add(m); return { m, n: 0 };
})();
export function blood(x, y, z, r) {
  const i = blDec.n++ % BLN; scQ.setFromAxisAngle(scY, (Math.random() * 4 | 0) * Math.PI / 2);
  blDec.m.setMatrixAt(i, sc4.compose(scP.set(x, y + .03 + (i % 5) * .002, z), scQ, scS.set(r, 1, r)));
  blDec.m.count = Math.min(BLN, blDec.n); blDec.m.instanceMatrix.needsUpdate = true;
}
export function clearScorch() { scDec.n = 0; scDec.m.count = 0; blDec.n = 0; blDec.m.count = 0; }

// the deployment zones, washed in each side's colour while the armies are set out
export const zoneMeshes = ZONES.map(([a, b], t) => {
  const c = document.createElement('canvas'); c.width = 128; c.height = 512; const g = c.getContext('2d'), col = t ? '255,110,80' : '90,150,255';
  g.fillStyle = `rgba(${col},.1)`; g.fillRect(0, 0, 128, 512); g.strokeStyle = `rgba(${col},.85)`; g.lineWidth = 3; g.setLineDash([10, 8]); g.strokeRect(2, 2, 124, 508);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = SRGB;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(b - a, ZZ[1] - ZZ[0]).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  m.position.set((a + b) / 2, .03, (ZZ[0] + ZZ[1]) / 2); m.renderOrder = 1; scene.add(m); return m;
});

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ voxels with colours of our own
function pv(x, y, z, m, hex, hp, vary = .12) {
  x = Math.round(x); y = Math.round(y); z = Math.round(z);   // a fractional cell would write a phantom block the grid does not know about
  if (x < 1 || z < 1 || x >= GRID - 1 || z >= GRID - 1) return;
  const i = idx(x, y, z); if (W.mat[i]) delVox(i);
  cc.setHex(hex); const v = 1 - vary / 2 + vary * hash3(x, y, z); addVox(i, m, hp ?? HP0[m], cc.r * v, cc.g * v, cc.b * v);
}
// sideways support costs the solver 3 per wood voxel, so foliage keeps within 7 steps of the 2Ã—2 trunk or it falls off
const reach = (dx, dz) => (dx < 0 ? -dx : dx > 1 ? dx - 1 : 0) + (dz < 0 ? -dz : dz > 1 ? dz - 1 : 0);
const LEAF = [0x5b8a3c, 0x4c7a35, 0x3d6a2e, 0x6c9a45];
export function tree(x, z, h, r, seed) {   // trunk and a lumpy crown; nothing reaches further than the trunk can hold
  for (let y = 0; y <= h + 2; y++) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) pv(x + a, y, z + b, WOOD, 0x6a4b30, 40, .2);
  const blobs = [[0, 0, 0, r]]; for (let k = 0; k < 3; k++) blobs.push([(hash3(seed, k, 1) - .5) * r * 1.1, (hash3(seed, k, 2) - .3) * r * .8, (hash3(seed, k, 3) - .5) * r * 1.1, r * (.6 + .3 * hash3(seed, k, 4))]);
  const leaf = LEAF[(hash3(seed, 9, 9) * 4) | 0];
  for (let dy = -Math.ceil(r) - 2; dy <= Math.ceil(r) + 3; dy++) for (let dz = -6; dz <= 7; dz++) for (let dx = -6; dx <= 7; dx++) {
    let inside = false; for (const [bx, by, bz, br] of blobs) { const ex = dx - .5 - bx, ey = dy - by, ez = dz - .5 - bz; if (ex * ex + ey * ey * 1.3 + ez * ez < br * br) { inside = true; break; } }
    if (!inside || reach(dx, dz) > 7 || hash3(x + dx, h + dy, z + dz) < .12) continue;
    const y = h + dy; if (y < 3) continue;
    const i = idx(x + dx, y, z + dz); if (W.mat[i]) continue;
    pv(x + dx, y, z + dz, WOOD, leaf, 7, .25);
  }
}
function fir(x, z, h, seed) {
  for (let y = 0; y <= h + 3; y++) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) pv(x + a, y, z + b, WOOD, 0x5a3f2a, 40, .2);
  for (let y = 5; y <= h + 3; y++) {
    const r = Math.max(1, (h + 4 - y) * .32 * (1 + .25 * ((y & 3) === 0)));
    for (let dz = -6; dz <= 7; dz++) for (let dx = -6; dx <= 7; dx++) {
      const ex = dx - .5, ez = dz - .5; if (ex * ex + ez * ez > r * r || reach(dx, dz) > 7 || W.mat[idx(x + dx, y, z + dz)]) continue;
      pv(x + dx, y, z + dz, WOOD, 0x2f5a33, 7, .25);
    }
  }
}
function hedge(x0, z0, x1, z1, gaps) {   // a hedgerow 1.2 m high, two voxels thick, with gaps to walk through
  const n = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)); claim(Math.min(x0, x1) - 1, Math.min(z0, z1) - 1, Math.max(x0, x1) + 3, Math.max(z0, z1) + 3);
  for (let s = 0; s <= n; s++) {
    if (gaps.some(([a, b]) => s >= a && s <= b)) continue;
    const x = Math.round(x0 + (x1 - x0) * s / n), z = Math.round(z0 + (z1 - z0) * s / n), hh = 5 + (hash3(x, 1, z) * 3 | 0);
    for (let y = 0; y < hh; y++) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) if (!W.mat[idx(x + a, y, z + b)]) pv(x + a, y, z + b, WOOD, LEAF[(hash3(x, y, z) * 3) | 0], 9, .3);
  }
}
function wall(x0, z0, x1, z1, hgt, hex, m = BRICK) {   // garden walls and field walls
  const n = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)); claim(Math.min(x0, x1) - 1, Math.min(z0, z1) - 1, Math.max(x0, x1) + 3, Math.max(z0, z1) + 3);
  for (let s = 0; s <= n; s++) { const x = Math.round(x0 + (x1 - x0) * s / n), z = Math.round(z0 + (z1 - z0) * s / n); for (let y = 0; y < hgt; y++) for (let a = 0; a < 2; a++) pv(x + (x0 === x1 ? a : 0), y, z + (z0 === z1 ? a : 0), m, y === hgt - 1 ? 0x9b9285 : hex, undefined, .18); }
}
function roofPyr(ox, oz, bx, bz, y0, hex) {
  for (let k = 0; 2 * k < Math.min(bx, bz); k++) for (let z = oz + k; z < oz + bz - k; z++) for (let x = ox + k; x < ox + bx - k; x++)
    if (x <= ox + k + 1 || z <= oz + k + 1 || x >= ox + bx - k - 2 || z >= oz + bz - k - 2) pv(x, y0 + k, z, BRICK, hex, undefined, .14);
}
function statue(x, z) {
  claim(x - 5, z - 5, x + 5, z + 5);
  for (let y = 0; y < 6; y++) for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) if (y < 2 || (Math.abs(a) < 3 && Math.abs(b) < 3)) pv(x + a, y, z + b, CONC, 0xb7b0a2);
  for (let y = 6; y < 22; y++) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) pv(x + a, y, z + b, STEEL, 0x4f7a6a, 60);
  for (let a = -3; a <= 3; a++) for (let y = 16; y < 18; y++) pv(x + a, y, z, STEEL, 0x4f7a6a, 60);
}
function barn(ox, oz, bx, bz, hgt) {   // timber barn with a red pitched roof
  for (let y = 0; y < hgt; y++) for (let z = 0; z < bz; z++) for (let x = 0; x < bx; x++) {
    const edge = x === 0 || z === 0 || x === bx - 1 || z === bz - 1; if (!edge) continue;
    const door = z === 0 && x > bx / 2 - 6 && x < bx / 2 + 6 && y < hgt - 3;
    const win = (x === 0 || x === bx - 1) && z >= 3 && z <= bz - 4 && (z - 3) % 7 < 3 && y >= 6 && y <= 9;   // a row of small windows along the eaves walls
    if (!door && !win) pv(ox + x, y, oz + z, WOOD, (x + z) % 9 < 1 ? 0x5e3a26 : 0x8a3b2c, 30, .18);
  }
  for (let k = 0; 2 * k <= bx; k++) for (let z = -1; z <= bz; z++) { for (const d of [-1, 0]) { pv(ox + k + d, hgt + k, oz + z, WOOD, 0x4a4440, 30); pv(ox + bx - 1 - k - d, hgt + k, oz + z, WOOD, 0x4a4440, 30); } }
  for (let k = 0; 2 * k < bx; k++) for (let x = k; x < bx - k; x++) { pv(ox + x, hgt + k, oz, WOOD, 0x8a3b2c, 30); pv(ox + x, hgt + k, oz + bz - 1, WOOD, 0x8a3b2c, 30); }
  // cross walls from the floor to the ridge carry the roof: sideways along the ridge it only holds 7 voxels from a gable
  const n = Math.ceil((bz - 1) / 10);
  for (let i = 1; i < n; i++) {
    const z = oz + Math.round(i * (bz - 1) / n);
    for (let x = 1; x < bx - 1; x++) for (let y = 0; y < hgt; y++) if (!(x > 2 && x < 10 && y < hgt - 4)) pv(ox + x, y, z, WOOD, 0x6e4a32, 30, .18);
    for (let k = 0; 2 * k < bx; k++) for (let x = k; x < bx - k; x++) pv(ox + x, hgt + k, z, WOOD, 0x6e4a32, 30, .18);
  }
  addSite(ox, oz, ox + bx, oz + bz, 'barn');
}
function hay(x, z) { claim(x - 1, z - 1, x + 7, z + 6); for (let y = 0; y < 5; y++) for (let a = 0; a < 6; a++) for (let b = 0; b < 5; b++) pv(x + a, y, z + b, WOOD, 0xd8b85e, 6, .2); }

// footprints already used, so scattered things do not land on buildings or roads (voxel coordinates)
let used = [];
const free = (x0, z0, x1, z1) => !used.some(([a, b, c, d]) => x0 < c && x1 > a && z0 < d && z1 > b);
const claim = (x0, z0, x1, z1) => used.push([x0, z0, x1, z1]);
function scatterTrees(n, x0, x1, z0, z1, seed, firs = .3) {
  for (let i = 0, k = 0; i < n && k < n * 20; k++) {
    const x = x0 + (hash3(k, seed, 1) * (x1 - x0)) | 0, z = z0 + (hash3(k, seed, 2) * (z1 - z0)) | 0;
    if (!free(x - 8, z - 8, x + 9, z + 9)) continue;
    claim(x - 6, z - 6, x + 7, z + 7); i++;
    if (hash3(k, seed, 3) < firs) fir(x, z, 22 + (hash3(k, seed, 4) * 14 | 0), k); else tree(x, z, 16 + (hash3(k, seed, 4) * 12 | 0), 5 + hash3(k, seed, 5) * 1.5, k + seed * 31);
  }
}
const H2 = (ox, oz, bi) => { B.brick = BRICKS[bi % BRICKS.length]; house(ox, oz); claim(ox - 2, oz - 2, ox + 34, oz + 34); };
function claimRoad(pts, w) {   // metres in, voxels claimed along the line
  for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i], n = Math.ceil(Math.hypot(bx - ax, bz - az));
    for (let s = 0; s <= n; s++) { const x = (ax + (bx - ax) * s / n) * 5, z = (az + (bz - az) * s / n) * 5; claim(x - w * 3, z - w * 3, x + w * 3, z + w * 3); } }
}
const zonesClear = () => { claim(0, 0, ZONES[0][1] * 5 + 2, GRID); claim(ZONES[1][0] * 5 - 2, 0, GRID, GRID); };

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ the battlefields. Coordinates are voxels (5 to the metre) unless they say otherwise.
const FROAD = [[[0, 32], [30, 33], [48, 46], [66, 40], [96, 38]], [[44, 0], [47, 30], [48, 46], [52, 96]]];
// Large boards have a dedicated map set. All artwork uses the same destructible
// blocks and terrain paint as the original boards, including the beached boats.
let ocean;
function shore() {
  if (!ocean) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#1d697c'; ctx.fillRect(0,0,512,512);
    for (let i = 0; i < 2000; i++) {
      ctx.fillStyle = i % 3 ? '#164c622e' : '#89d4d342';
      ctx.fillRect(512 * hash3(i, 1, 2), 512 * hash3(i, 3, 4), 1.6, 3 + 9 * hash3(i, 5, 6));
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = SRGB; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(16, 32);
    ocean = new THREE.Mesh(new THREE.PlaneGeometry(400, 800).rotateX(-Math.PI/2), new THREE.MeshStandardMaterial({ map, roughness: .65 }));
    ocean.position.set(-200, 0, 80); ocean.receiveShadow = true; scene.add(ocean);
  }
  ocean.visible = true;
  const { g, k } = paint;
  g.save(); g.scale(k, k);
  for (let j = 0; j < 800; j++) {
    const z = j / 5, edge = 6 + Math.sin(z * .17) + .5 * Math.sin(z * .55);
    const dune = 48 + 3 * Math.sin(z * .23) + 2 * hash3(j, 0, 3);
    const grad = g.createLinearGradient(0, 0, dune, 0);
    for (const [x, color] of [[0,'#1d697c'],[edge-1,'#63b5b0'],[edge,'#f0f5d9'],[edge+.6,'#b6a680'],[edge+4,'#e4ce9a'],[34,'#d9ba83'],[dune-3,'#b7aa67'],[dune,'#809148']]) grad.addColorStop(x/dune, color);
    g.fillStyle = grad; g.fillRect(0, z, dune, .29);
    for (let a = 0; a < 22; a++) {
      const x = hash3(j, a, 20) * dune;
      g.fillStyle = x < edge ? '#e4ffff88' : a % 2 ? '#79593333' : '#fff4be66';
      g.fillRect(x, z, .1 + hash3(j, a, 7) * .55, .15);
    }
  }
  g.restore();
}
// Four headlands, separated by the three roads up from the sand.
// Keep the roads, the deployment strip and the village foundations level.
function ease(t) { return t <= 0 ? 0 : t >= 1 ? 1 : t*t*(3-2*t); }
// Road-cut courtyards keep the traversable floor and voxel grid coincident.
const courts = [33,87,113];
function bluffHeight(x, z) {
  if (x<=37 || x>=64) return 0;
  const cut = Math.abs((z+20)%40-20);
  if (cut <= 3) return 0;
  const bend = 1.4*Math.sin(z*.32) + .75*Math.sin(z*.71) + .45*Math.cos(z*1.4);
  const front = Math.max(37,39 + bend + 1.7*Math.cos(z*.1));
  const crown = 46 + .8*bend + 1.5*Math.sin(z*.18);
  const height = 8.65 + 1.55*Math.sin(z*.087) + .85*Math.cos(z*.31) + .26*Math.sin(z*.72+x*.81);
  const inland = 56 + 2*Math.cos(z*.26) + .5*bend;
  const end = 63 + Math.sin(z*.47);
  const shoulder = 8 + 3*Math.sin(z*.07 + x*.32);
  let nearCourt = Infinity;
  for (const c of courts) nearCourt = Math.min(nearCourt, Math.abs(z-c));
  const bank = ease((nearCourt-4.7)/5);
  return height * bank * ease((x-front)/(crown-front)) * ease((end-x)/(end-inland)) * ease((cut-3)/shoulder);
}
function bluffPaint() {
  const {g,k}=paint;
  g.save(); g.scale(k,k);
  for (let j=0; j<800; j++) for (let i=185; i<320; i++) {
    const x=i/5,z=j/5,h=bluffHeight(x,z);
    if (h < .02) continue;
    const slope=Math.hypot(bluffHeight(x+.5,z)-bluffHeight(x-.5,z),bluffHeight(x,z+.5)-bluffHeight(x,z-.5));
    // Windblown grass along the ridge, chalk strata on the steep faces.
    const grain=hash3(i,j,11), seam=h*.28+z*.04+.15*Math.sin(.7*z)+grain*.32;
    const rock=slope+.4*grain > (x < 48 ? .84 : 1.68);
    g.fillStyle=rock ? ['#a08b78','#b5a58c','#cbbc9e','#b09977'][Math.floor(seam*4)%4]
      : grain>.83 ? '#9ba35c' : h>6 ? (Math.cos(x*2+z)*Math.sin(z*1.3)+grain > 1.1 ? '#4c712e' : '#739144') : '#84924d';
    g.fillRect(x,z,.25,.25);
  }
  g.restore();
}
function landingCraft(z) {
  for (let x = 2; x <= 35; x++) for (let a = -7; a <= 7; a++) {
    const rim = Math.abs(a) === 7 || x === 2;
    const h = rim ? (x<10 ? 9 : x<29 ? 7 : 4) : x<9 ? 5 : 1;
    for (let y = 0; y < h; y++) {
      const paint = rim ? y===h-1 ? 0xb7b9a7 : x%6===2 ? 0x313d41 : 0x46565a
        : x<9 ? 0x495a60 : x>=29 ? (x+a+21)%5<2 ? 0x77613d : 0xd0a35a : x%4===0 ? 0x535f60 : 0x80877c;
      pv(x, y, z+a, STEEL, paint);
    }
  }
}

// Each bunker is a real site with a walkable interior. The roof pad ends at
// exactly 3.2 m. All trim belongs to the same grid as the shell, so the trim
// falls away with the masonry when a section breaks loose.
function bunker(cz, number) {
  const ox=235, oz=cz*5-20;
  addSite(ox,oz,ox+40,oz+40,'bunker');
  for (let x=0;x<40;x++) for (let z=0;z<40;z++) {
    const west=x<2, east=x>=38, flank=z<2 || z>=38;
    if (!(west || east || flank)) continue;
    for (let y=0;y<13;y++) {
      if (east && z>=15 && z<25 && y<11) continue;
      if (y>=5 && y<=9 &&
          ((west && z>=5 && z<35 && z%10!==0) || (flank && x>=13 && x<27))) continue;
      const color = y===0 || y>=10 ? 0x4f5452 : y===4 ? 0x78776a :
        (x+z)%11===0 ? 0x68695c : y%4===0 ? 0x868478 : 0x989684;
      pv(ox+x,y,oz+z,CONC,color,undefined,.24);
    }
  }
  for (let x=-2;x<42;x++) for (let z=-2;z<42;z++) {
    const edge = Math.min(x,z,39-x,39-z);
    if (edge<0 && (x<0 || x>=40) && (z<0 || z>=40)) continue;
    const ring = Math.hypot(x-19.5,z-19.5);
    const moss = hash3((x+2)>>2,(z+2)>>2,number);
    const roof = ring<9 ? 0x434b45 : ring<10 ? 0xb1ab83 :
      moss<.23 ? 0x636839 : moss<.48 ? 0x727349 : 0x858371;
    for(let y=13;y<=15;y++) {
      if (y===15 && edge===-2) continue;
      pv(ox+x,y,oz+z,CONC,y===13 ? 0x545950 : y===14 ? 0xbab5a4 : roof);
    }
  }
  // Numbered roof stencils, raised capstones and vent slats.
  const stencil = ['010110010010111','111001111100111','111001111001111'][number-1];
  for(let i=0;i<15;i++) if(stencil[i]==='1')
    for(let a=0;a<2;a++) for(let b=0;b<2;b++)
      pv(ox+5+(i%3)*2+a,15,oz+6+Math.floor(i/3)*2+b,CONC,0xffefc0);
  for(const z of [2,37]) for(let x=2;x<38;x++) {
    const cap = x%6===0 ? 0x71684d : 0xb2a67e;
    for(let a=-1;a<=1;a++) pv(ox+x,16,oz+z+a,CONC,cap);
  }
  for(const edge of [0,39]) for(let a=0;a<3;a++) for(let y=1;y<13;y++) {
    const band=y>9 || y<3 ? 0x52574e : 0x777363;
    pv(ox+2+a,y,oz+edge,CONC,band);
    pv(ox+34+a,y,oz+edge,CONC,band);
  }
  for(let x=31;x<=35;x++) for(let z=14;z<=25;z++)
    pv(ox+x,16,oz+z,STEEL,z%2 ? 0x343d38 : 0x838878);
}

// Broken courses rather than long continuous barriers leave gaps between
// each patch of cover. Alternate seams and weather the top row.
function bags(x,z,length,across=false) {
  for(let i=0;i<length;i++) for(let y=0;y<5;y++) {
    if(y===4 && (i<2 || i>length-3)) continue;
    const block=Math.floor((i+2*(y%2))/5);
    const seam=(i+2*(y%2))%5===0;
    const color=seam ? 0x807358 : hash3(block,y,z)>.4 ? 0xb9a478 : 0xcdba88;
    for(let d=0;d<3;d++) {
      pv(x+(across?i:d),y,z+(across?d:i),BRICK,color,32,.16);
    }
  }
}
function strand() {
  for(let z=70;z<780;z+=60) landingCraft(z);
  for(const [a,c] of courts.entries()) {
    bunker(c,a+1);
    bags(209,c*5-8,16);
    bags(213,c*5+(a===1 ? 11 : -14),14,true);
  }
  for(const [x,z,len] of [[131,57,19],[133,123,23],[128,212,17],[133,313,24],[128,366,14],
      [131,484,22],[128,551,18],[132,644,17],[131,718,27]]) bags(x,z,len);
  for(const z of [58,155,250,330,456,550,657,740]) {
    wall(182,z,182,z+28,5,0x988976,CONC);
    wall(182,z,173,z,5,0x988976,CONC);
  }
}
function coastPaths() {
  const {g,k}=paint;
  // Worn access ramps crest the headlands. These marks live in the terrain
  // texture, so the paths follow every slope and crater.
  for(const [i,z] of [20,60,100,140].entries()) {
    const dir=i%2 ? -1 : 1;
    const path=[[30,z-3*dir],[35,z],[40,z+3*dir],[44,z+3*dir],[48,z],[53,z-2*dir],[58,z+dir],[62,z+dir],[68,z+6*dir]];
    g.save();g.scale(k,k);g.lineJoin=g.lineCap='round';
    g.beginPath();path.forEach(([x,q],j)=>j ? g.lineTo(x,q) : g.moveTo(x,q));
    for(const [color,w] of [['#79583373',2.6],['#e1bf87bc',2.15],['#bc915f8c',.8]]) {
      g.strokeStyle=color;g.lineWidth=w;g.stroke();
    }
    g.restore();
  }
  for (const c of courts) {
    const road=c===87?80:c+7;
    P.plaza(46,c-4.5,56,c+4.5);
    P.road([[53,road],[58,road],[58,c],[55,c]],1.9,false);
    P.road([[35,road],[41,road],[45,c],[47,c]],1.6,false);
    // Wheel tracks from the roads curl up to the numbered loading aprons.
    g.save(); g.scale(k,k); g.lineWidth=.18; g.setLineDash([.14,.09]);
    for (const a of [-.6,.6]) {
      g.beginPath(); g.moveTo(55,road+a);
      g.bezierCurveTo(61+a,road+a,59+a,c+a,55,c+a);
      g.strokeStyle='#62553572'; g.stroke();
    }
    g.restore();
  }
}
function inland(coast) {
  used = []; zonesClear();
  if (coast) {
    claim(185,0,320,800); // leave the ridge free of ground-level props
    strand();
  }
  for (const z of [40,80,120]) {
    claimRoad([[0,z],[160,z]], 4);
    for (const x of coast ? [325,465] : [245,465]) {
      H2(x,z*5-51,(x+z)%6); H2(x+44,z*5+16,(x+z+1)%6);
    }
  }
  claimRoad([[80,0],[80,160]], 5);
  for (const z of [105,305,505,705]) {
    if (!coast) barn(273,z-16,44,32,10);
    barn(520,z-16,44,32,10);
  }
  for (const x of coast ? [580] : [205,580]) {
    for (let z = 20; z < 780; z += 200) hedge(x,z,x,z+150,[[48,82],[115,135]]);
  }
  if (!coast) {
    // Market squares on the inland route break up the long farm roads.
    for (const z of [129,529]) {
      B.brick = BRICKS[3]; block(337,z,36,30,3); claim(334,z-3,376,z+33);
      H2(425,z,2); H2(350,z+108,0);
    }
    scatterTrees(45,310,380,285,500,84,.7);
  }
  scatterTrees(70,coast ? 293 : 190,625,14,785,38,.45);
}
function bigBoard(coast) {
  return {
    name: coast ? 'Beachhead' : 'Heartland',
    blurb: coast ? 'Follow the sand trails over the chalk bluffs or take the bunker roads to the village.' : 'Open country, farmsteads and three villages along the highway.',
    paint() {
      P.base();
      for (let z = 0; z < 160; z += 40) {
        if (!coast) P.field(6,z+4,39,z+36,(z/40)%3,true);
        P.field(119,z+4,154,z+36,(z/40+1)%3,false);
        P.field(61,z+13,76,z+27,(z/40+2)%3,false);
        P.field(84,z+13,99,z+27,(z/40)%3,true);
      }
      if (!coast) for (const z of [26,106]) P.plaza(65,z,94,z+30);
      P.road([[80,0],[80,160]],5,true);
      if (coast) { shore(); bluffPaint(); coastPaths(); }
      for (const z of [40,80,120]) P.road([[coast ? 35 : 0,z],[160,z]],4,z===80);
    },
    build() { setHills([],coast ? bluffHeight : null); inland(coast); },
  };
}
// The two Grand boards share staging areas and open encounter lanes. Place
// each neighbourhood by hand so streets have recognisable silhouettes.
// Lots are [west, north, style] in metres. Unmarked lots are cottages.
function grandBoard(valley) {
  const lots = valley ? [
    [80,8,'barn'], [94,16], [119,13], [136,24,'barn'], [128,36],
    [78,38], [91,42,'block'], [99,25],
    [78,68,'barn'], [96,74], [121,63,'tower'], [133,68], [139,80,'barn'],
    [78,96], [91,98,'tower'], [126,96,'block'], [136,99],
    [78,127,'barn'], [89,140], [95,152], [125,122], [136,138,'block'], [119,149],
    [80,174], [92,189,'barn'], [101,204], [135,184], [127,199,'barn'],
  ] : [
    // Northern station quarter, depot yard and terraced houses
    [78,7,'block'], [90,8,'block'], [101,13,'tower'], [79,26], [91,27,'tower'],
    [119,7], [134,9,'barn'], [124,23], [136,26],
    [80,48], [91,46,'tower'], [101,53], [78,61,'block'], [90,62],
    [118,48,'block'], [138,47], [121,61], [133,61,'block'],
    // Market and civic quarter
    [78,83,'tower'], [90,86], [101,83,'tower'], [81,98], [92,97,'block'],
    [120,86,'block'], [131,85,'block'], [140,97,'tower'], [126,98],
    [78,121,'block'], [92,123], [80,134,'tower'], [101,131],
    [122,121], [136,120,'tower'], [119,134], [130,135], [140,134],
    // Southern workshops and farm edge
    [80,155,'barn'], [94,156,'barn'], [79,169], [97,169],
    [119,157,'tower'], [134,155,'block'], [122,169,'block'], [136,168],
    [78,193,'tower'], [91,192], [100,204], [82,207],
    [124,192,'barn'], [138,198], [119,207], [133,211,'block'],
  ];
  const hills = valley ? [
    [53,28,16,21,5.6], [58,79,13,18,4], [51,144,15,19,4.7], [60,195,12,24,3.5],
    [171,19,17,16,3.8], [164,75,12,23,5.4], [176,135,12,17,3.2], [166,193,15,24,5.2],
  ] : [
    [53,22,16,14,3.8], [59,60,13,13,2.7], [49,164,13,12,4.1], [57,201,14,17,3],
    [172,25,16,12,3.2], [163,56,12,17,3.6], [172,159,14,16,3], [164,204,13,15,4],
  ];
  const lanes = valley ? [56,112,168] : [40,76,112,148,184];
  const squares = valley ? [[101,103,122,122],[78,83,93,94]] :
    [[101,100,124,122],[100,30,122,49],[104,175,121,194],[86,117,101,145]];
  return {
    name: valley ? 'Pine Valley' : 'Iron Junction',
    blurb: valley ? 'Orchards, red barns and winding ridge trails around a village green.' : 'A brick market district with open crossings, service alleys and warehouse yards.',
    paint() {
      P.base();
      for (const [x,edges] of [[3,[3,35,82,109,153,193,222]],[188,[2,49,74,117,143,175,221]]])
        for (let i=1;i<edges.length;i++) P.field(x,edges[i-1]+2,x+33,edges[i]-1,(i+x)%3,i%2===0);
      for(const [x,z,w,d] of hills) if (x<55 || z>145) P.field(x-w,z-d,x+w,z+d,valley?1:0,x<112);
      if (valley) {
        P.field(78,123,98,154,0,true);
        P.field(120,176,144,208,2,false);
        P.field(118,6,146,46,1,true);
      }
      for (const [x,z,style] of lots) {
        if (!valley || style==='barn') P.plaza(x-1,z-1,x+(style==='barn'?10:8.5),z+8);
      }
      for (const square of squares) P.plaza(...square);
      P.road([[40,0],[52,26],[44,55],[59,82],[47,114],[55,142],[42,186],[60,224]],2.2,false);
      P.road([[173,0],[163,39],[181,67],[177,91],[162,112],[172,159],[165,182],[181,224]],2.4,false);
      P.road([[67,0],[74,40],[74,112],[70,148],[74,184],[69,224]],3.4,!valley);
      P.road([[151,0],[151,76],[148,112],[154,168],[149,224]],3.4,!valley);
      P.road([[111,0],[112,40],[111,81],[112,112],[110,156],[112,184],[115,224]],5,true);
      for (const [i,z] of lanes.entries()) {
        const dir=i%2 ? -1 : 1;
        P.road([[0,z+dir*9],[42,z-dir*5],[74,z],[150,z],[176,z+dir*6],[224,z-dir*12]],z===112?5:4,z===112 || !valley);
      }
      // Short back lanes stop inside the district, giving each block a different approach.
      const alleys = valley ? [
        [[74,56],[87,56],[89,80],[93,91],[111,91]], [[112,133],[129,133],[134,159],[154,168]],
        [[74,184],[89,184],[89,202],[97,211],[115,218]],
      ] : [
        [[88,0],[88,40],[88,76],[88,95],[89,112]], [[131,40],[131,56],[143,56],[151,66]],
        [[74,94],[88,94],[102,94],[112,100]], [[132,112],[132,130],[148,130]],
        [[91,148],[91,184],[88,202],[73,202]], [[117,184],[117,202],[135,202],[135,184]],
      ];
      for(const pts of alleys) P.road(pts,1.8,false);
    },
    build() {
      used=[]; setHills(hills);
      for (const [x,z,w,d] of hills) claim((x-w)*5,(z-d)*5,(x+w)*5,(z+d)*5);
      for (const [x,z,u,v] of squares) claim(x*5,z*5,u*5,v*5);
      for (const [x,z,style] of lots) {
        const a=x*5,b=z*5;
        B.brick=BRICKS[(x+z*3)%BRICKS.length];
        if (style==='tower') tower(a,b,26,30,3);
        else if (style==='block') block(a,b,38,31,2);
        else if (style==='barn') barn(a,b,40,32,10);
        else house(a,b);
        claim(a-4,b-4,a+43,b+36);
      }
      const landmarks = valley ? [[106,105],[85,89]] : [[117,105],[106,34],[96,136]];
      for (const [x,z] of landmarks) statue(x*5,z*5);
      // Leave the full width of every street clear for steering and picking.
      for (const {pts,w} of roadLines) claimRoad(pts,w);
      for (const z of (valley?[56,91,112,133,168]:lanes)) claim(490,(z-4)*5,630,(z+4)*5);
      for (const [x,z,style] of lots) {
        const a=x*5+5,b=z*5+42;
        if (!free(a-1,b-1,a+23,b+11)) continue;
        if (style==='barn') { hay(a,b); hay(a+9,b+3); }
        else if ((x+z)%3===0) { car(a,b,true,CARS[(x+z)%CARS.length]); claim(a-1,b-1,a+23,b+11); }
        else if ((x+z)%3===1) wall(a,b,a+20,b,5,0xb2a18b);
      }
      if (valley) for(const x of [119,124,129,134,139,144]) for(let z=176;z<211;z+=5) {
        const a=x*5,b=z*5;
        if (!free(a-9,b-9,a+9,b+9)) continue;
        tree(a,b,14,5,x+z); claim(a-9,b-9,a+9,b+9);
      }
      scatterTrees(valley?157:104,190,930,10,1110,valley ? 89 : 63,valley ? .68 : .36);
    },
  };
}
function crownfall() {
  const hills=[[52,45,27,21,6],[39,161,19,31,4],[175,42,22,28,7],[163,175,23,19,3.8]];
  const village=[[59,65],[46,79],[136,33],[149,42],[174,146],[166,138],[76,185],[61,175],[48,185],[149,200]];
  return {
    name:'Crownfall', blurb:'Climb the stone stairs, cross the sunken moat and contest the four gates of the citadel.',
    paint(){
      P.base();
      for(const [x,z,w,h,c] of [[5,12,37,44,0],[9,60,30,38,1],[3,126,21,53,2],[46,4,41,18,1],
        [162,7,52,11,0],[188,66,31,20,1],[189,134,29,39,0],[58,197,41,23,0],[124,173,20,46,1],[181,185,34,29,2]])
        P.field(x,z,x+w,z+h,c,z%2);
      for(const [x,z] of village) P.plaza(x-1,z-1,x+8,z+8);
      for(const path of [[[5,81],[46,78],[74,112],[58,143],[70,183],[116,196]],
        [[143,5],[144,41],[112,60],[78,45],[62,64],[60,90]],
        [[216,182],[176,149],[154,112],[171,86],[197,97]],
        [[103,180],[146,198],[174,152]]]) P.road(path,2,false);
      // A shallow, traversable moat with stony sloping banks. The water is painted
      // on the terrain so craters, shadows and units all agree with its depth.
      const {g,k}=paint;
      g.save(); g.scale(k,k);
      for(const [w,color] of [[7,'#786c50'],[6,'#a69769'],[5,'#365e61'],[4,'#408789'],[2,'#529997']]){
        g.lineWidth=w; g.strokeStyle=color; g.lineJoin='round'; g.strokeRect(76,72,72,80);
      }
      for(let i=0;i<900;i++){
        const t=hash3(i,3,7), v=(hash3(i,2,8)-.5)*4;
        const x=i%2?76+t*72:(i%4?76:148)+v, z=i%2?(i%4===1?72:152)+v:72+t*80;
        g.fillStyle=i%7?'#bce4cb55':'#23594a88';g.fillRect(x,z,.2+hash3(i,1,9)*.9,.14);
      }
      g.restore();
      P.plaza(84,80,140,144);
      for(const [x,z] of [[0,112],[224,112],[112,0],[112,224]]){
        const b=x===112;
        P.road([[x,z],[b?112:x===0?51:178,b?z===0?46:186:112],[112,112]],6,false);
      }
      for(const [x,z] of [[76,112],[148,112],[112,72],[112,152]]){
        g.save(); g.translate(k*x,k*z); g.scale(k,k); if(x===112) g.rotate(Math.PI/2);
        for(let i=-6;i<6;i+=.6){
          g.fillStyle=i%1>.5?'#a47b50':'#8c6944'; g.fillRect(i,-4,.58,8);
          g.fillStyle='#513e30'; g.fillRect(i,-4,.6,.3); g.fillRect(i,3.7,.6,.3);
        }
        g.restore();
      }
      P.plaza(103,103,121,121);
      g.save();g.scale(k,k);g.translate(112,112);
      for(let i=0;i<8;i++){
        g.rotate(Math.PI/4);g.fillStyle='#78665a';g.beginPath();g.moveTo(0,8);g.lineTo(-1,4);g.lineTo(1,4);g.fill();
      }
      g.restore();
    },
    build(){
      used=[];
      setHills(hills,(x,z)=>{
        const d=Math.abs(Math.max(Math.abs(x-112)-36,Math.abs(z-112)-40));
        return Math.min(0,d-3)*.32*Math.min(1,Math.max(0,Math.min(Math.abs(x-112),Math.abs(z-112))-4));
      });
      buildCitadel(pv);
      claim(330,298,790,829);
      // Keep all four paths clear while breaking up the flat ground around the banks.
      for(const [x,z] of [[69,79],[68,83],[71,85],[71,138],[94,66],[98,66],
          [132,158],[137,159],[142,157],[152,86],[155,89],[153,94],[154,137],
          [94,88],[99,88],[128,88],[96,136],[101,136],[130,136]]){
        tree(x*5,z*5,15+Math.floor(7*hash3(x,z,5)),5.8,x+z*5);
      }
      for(const [x,z] of [[89,89],[90,90],[131,91],[132,91],[91,132],[129,134]]) hay(x*5,z*5);
      for(const [x,z] of [[83,66],[127,66],[155,142],[80,157],[137,161]]) {
        for(let i=0;i<4;i++) fir(x*5+14*i,z*5+3*i,19+(i%3)*5,x+i);
      }
      for(const [x,z,w,d] of hills) claim((x-w)*5,(z-d)*5,(x+w)*5,(z+d)*5);
      for(const [i,[x,z]] of village.entries()) H2(x*5,z*5,i);
      for(const {pts,w} of roadLines) claimRoad(pts,w);
      scatterTrees(112,189,930,8,1110,174,.62);
    }
  };
}

function sunspire(){
  const hills=[[52,53,42,36,9],[85,160,33,30,6],[120,29,21,23,5],[137,195,20,22,8],[210,17,14,26,4]];
  const village=[[61,91],[74,98],[81,120],[54,128],[115,82],[124,130],[139,48],[157,41],[197,177],[205,189],[74,191],[96,203]];
  return {
    name:'Sunspire',blurb:'Three gates, one wall and a last stand beneath the lantern.',
    paint(){
      P.base();
      for(const [x,z,w,h] of [[4,6,40,61],[72,8,25,46],[17,132,30,45],[122,6,24,32],[88,60,39,18],[83,134,32,39],[6,183,55,35],[168,180,26,36],[195,27,23,28]])
        P.field(x,z,x+w,z+h,w%3,h%2);
      for(const [x,z] of village) P.plaza(x-1,z-1,x+8,z+8);
      P.plaza(144,64,224,160);
      P.field(163,31,203,60,0,1);
      P.plaza(162,165,205,190);
      for(const pts of [[[0,95],[53,106],[98,112],[148,112],[212,112]],[[110,0],[151,39],[184,44],[184,112]],[[198,224],[184,186],[184,112]]]) P.road(pts,7,false);
      for(const pts of [[[76,102],[96,84],[126,81],[158,43]],[[72,198],[108,195],[133,135],[144,124]],[[105,111],[125,141],[184,183]],[[184,89],[202,89],[202,136],[184,136]]]) P.road(pts,2,false);
      const {g,k}=paint;
      g.save(); g.scale(k,k);
      for(const z of [94,130]){
        for(const [r,c] of [[5,'#295555'],[4.6,'#9cd9ac'],[4.2,'#39736c'],[1.6,'#caead4']]){
          g.fillStyle=c;g.beginPath();g.arc(172,z,r,0,Math.PI*2);g.fill();
        }
        g.fillStyle='#31564c';g.fillRect(171,z-.32,2,.64);g.fillRect(171.68,z-1,.64,2);
      }
      for(const [x,r] of [[151,5],[176,10],[202,7]]){
        g.save();g.translate(x,112);
        for(const [scale,c] of [[1,'#6c573d'],[.94,'#e1be77'],[.86,'#346564'],[.74,'#284347'],[.29,'#f7c761']]){
          g.fillStyle=c;g.beginPath();g.arc(0,0,r*scale,0,Math.PI*2);g.fill();
        }
        for(let i=0;i<16;i++){
          g.rotate(Math.PI/8);g.fillStyle=i%2?'#f3ca76':'#d8903d';
          g.beginPath();g.moveTo(-r*.09,r*.32);g.lineTo(0,r*(i%2?.55:.82));g.lineTo(r*.09,r*.32);g.fill();
        }
        g.restore();
      }
      g.restore();
    },
    build(){
      used=[];setHills(hills);buildSunspire(pv);
      for(const x of [165,171,177,191,197,203]) for(const z of [34,40,50,56])
        tree(5*x,5*z,13+(x+z)%4,5.4,x*z);
      // Cut limestone blocks form broken terraces, with a broad street between them.
      for(const [x,z,w,h] of [[166,168,8,11],[162,175,10,7],[174,181,6,9],[193,168,10,8],[190,174,5,12],[194,186,6,6]]){
        for(let a=0;a<w*5;a++) for(let b=0;b<11;b++) for(let y=0;y<h-(b>>2)*2;y++){
          if(a%10===9 && y>h-5) continue;
          pv(x*5+a,y,z*5+b,CONC,y%4?0xc9b898:0xa39179);
        }
      }
      for(const z of [94,130]){
        for(const sign of [-1,1]){
          statue(172*5,(z+sign*6)*5);
          wall(168*5,(z+sign*6)*5,171*5,(z+sign*6)*5,5,0xcdbe99);
        }
      }
      claim(690,305,1119,815);
      for(const [x,z] of [[154,76],[161,76],[155,147],[161,147],[198,92],[198,133],[204,92],[204,133],[160,101],[160,123],[190,99],[190,125]])
        fir(x*5,z*5,22+(x+z)%10,x+z*5);
      for(const [x,z] of [[135,95],[135,127],[168,53],[175,51],[131,148],[159,175],[163,178],[199,166],[121,95],[128,90]])
        tree(x*5,z*5,21,7,x+z*5);
      for(const [i,[x,z]] of village.entries()) H2(x*5,z*5,i);
      for(const {pts,w} of roadLines) claimRoad(pts,w);
      claim(430,480,715,635);claim(850,40,970,1060);
      scatterTrees(145,12,655,12,1080,414,.6);
    }
  };
}
export const MAPS = MAP_M > 160 ? [grandBoard(false),grandBoard(true),crownfall(),sunspire()] : MAP_M > 96 ? [bigBoard(true), bigBoard(false)] : [
  {
    name: 'Village', blurb: 'Crossroads, a chapel and its tower, hedged fields either side.',
    paint() {
      P.base();
      P.field(4, 4, 24, 40, 0, true); P.field(4, 56, 24, 92, 1, false); P.field(72, 6, 92, 38, 2, true); P.field(72, 54, 92, 90, 0, false);
      P.field(27, 72, 40, 92, 1, true); P.field(56, 4, 69, 22, 0, false);
      P.road([[0, 48.8], [96, 48.8]], 4.4, true); P.road([[48, 0], [48, 96]], 3.2, false); P.road([[48, 70], [62, 80], [96, 82]], 2.6, false);
      P.plaza(41.5, 42.5, 55, 55);
    },
    build() {
      used = []; claim(0, 232, GRID, 256); claim(228, 0, 252, GRID); claim(206, 210, 274, 278); zonesClear();
      // chapel: a two-storey nave and an 18 m tower with a pointed roof
      B.brick = BRICKS[3]; block(196, 118, 30, 56, 2); claim(194, 116, 228, 176);
      B.brick = BRICKS[3]; tower(200, 94, 20, 20, 5); roofPyr(199, 93, 22, 22, 5 * H + 4, 0x5a5f66); claim(198, 92, 222, 116);
      H2(156, 192, 0); H2(152, 140, 4); H2(262, 186, 1); H2(300, 186, 5); H2(270, 128, 2);
      B.brick = BRICKS[2]; block(304, 118, 36, 30, 3); claim(302, 116, 342, 150);
      H2(152, 262, 3); H2(190, 300, 0); H2(282, 264, 4); H2(150, 330, 1);
      B.brick = BRICKS[0]; office(270, 320); claim(268, 318, 334, 370);
      B.brick = BRICKS[5]; tower(200, 360, 24, 24, 3); claim(198, 358, 226, 386);
      statue(240, 244);
      // garden and field walls, the hedgerows at the edge of the village
      wall(150, 226, 186, 226, 5, 0x9a8a78, CONC); wall(262, 222, 330, 222, 5, 0x9a8a78, CONC); wall(150, 300, 150, 326, 5, 0x8f6d5a); wall(186, 296, 186, 326, 5, 0x8f6d5a);
      hedge(132, 20, 132, 470, [[70, 90], [200, 240], [320, 340]]); hedge(352, 14, 352, 466, [[60, 80], [212, 250], [330, 352]]);
      hedge(132, 100, 190, 100, [[20, 30]]); hedge(290, 380, 352, 380, [[24, 34]]);
      for (const [x, z, ax] of [[150, 234, 1], [182, 234, 1], [276, 246, 1], [310, 246, 1], [231, 282, 0], [241, 150, 0]]) car(x, z, !!ax, CARS[(x + z) % CARS.length]);
      scatterTrees(16, 130, 352, 10, 470, 3, .25); scatterTrees(10, 6, 474, 6, 474, 4, .4);
    },
  },
  {
    name: 'Old Town', blurb: 'Close streets of four and five storeys around a square with a clock tower.',
    paint() {
      P.base();
      P.field(4, 4, 24, 92, 1, true); P.field(72, 4, 92, 92, 2, false);
      for (const z of [26, 48.8, 71]) P.road([[0, z], [96, z]], z === 48.8 ? 4.4 : 3.2, true);
      for (const x of [33, 48, 63]) P.road([[x, 0], [x, 96]], 3.2, true);
      P.plaza(39, 39, 57, 58);
    },
    build() {
      used = []; zonesClear();
      for (const z of [26, 48.8, 71]) claim(0, (z - 2.4) * 5, GRID, (z + 2.4) * 5);
      for (const x of [33, 48, 63]) claim((x - 1.8) * 5, 0, (x + 1.8) * 5, GRID);
      claim(195, 195, 285, 290);
      B.brick = BRICKS[1]; tower(232, 236, 16, 16, 7); roofPyr(231, 235, 18, 18, 7 * H + 4, 0x4b5560);   // the clock tower in the square
      // blocks between the streets: x lanes 175..230 / 250..305 and 130..155 / 325..345; z bands between the roads
      const lanes = [[128, 155], [176, 230], [250, 305], [324, 350]], bands = [[10, 115], [143, 230], [258, 343], [367, 470]];
      let n = 0;
      for (const [x0, x1] of lanes) for (const [z0, z1] of bands) {
        if (x0 === 176 && z0 === 143) { H2(180, 150, 1); continue; }   // the four blocks round the square keep to its far side
        if (x0 === 250 && z0 === 143) { B.brick = BRICKS[2]; tower(272, 150, 30, 36, 4); continue; }
        if (x0 === 176 && z0 === 258) { B.brick = BRICKS[5]; tower(180, 300, 30, 36, 3); continue; }
        if (x0 === 250 && z0 === 258) { B.brick = BRICKS[4]; block(258, 300, 40, 34, 2); continue; }
        const w = x1 - x0, d = z1 - z0, h = hash3(x0, z0, 7);
        B.brick = BRICKS[n++ % BRICKS.length];
        if (w < 40) { tower(x0, z0 + 6, Math.min(24, w), Math.min(40, d - 12), 3 + (h * 3 | 0)); continue; }
        if (h < .3) { block(x0 + 2, z0 + 4, w - 4, Math.min(44, d - 8), 4); if (d > 70) H2(x0 + 8, z0 + 54, n); }
        else if (h < .6) { tower(x0 + 2, z0 + 6, 24, Math.min(36, d - 12), 5); tower(x0 + 30, z0 + 6, Math.min(24, w - 32), Math.min(36, d - 12), 4); }
        else if (h < .8) { block(x0 + 2, z0 + 6, w - 4, Math.min(40, d - 12), 5); }
        else { block(x0 + 3, z0 + 6, w - 6, Math.min(30, d - 12), 3); }
        claim(x0, z0, x1, z1);
      }
      for (const [x, z] of [[205, 214], [270, 266], [205, 270]]) tree(x, z, 16, 5, x);
      hedge(124, 20, 124, 470, [[60, 90], [200, 260], [380, 400]]); hedge(356, 20, 356, 470, [[90, 120], [200, 260], [360, 380]]);
      for (const [x, z, ax] of [[140, 234, 1], [330, 247, 1], [160, 60, 0], [310, 400, 0], [200, 124, 1], [280, 358, 1]]) car(x, z, !!ax, CARS[(x * 3 + z) % CARS.length]);
      scatterTrees(14, 6, 474, 6, 474, 5, .4);
    },
  },
  {
    name: 'Farmland', blurb: 'Open fields and hedgerows, two farms, a barn and a copse to fight over.',
    paint() {
      P.base();
      const F = [[4, 4, 30, 30, 0, 1], [4, 34, 30, 62, 1, 0], [4, 66, 30, 92, 2, 1], [66, 4, 92, 30, 1, 0], [66, 34, 92, 62, 0, 1], [66, 66, 92, 92, 0, 0], [34, 4, 62, 24, 2, 0], [36, 70, 60, 92, 0, 1]];
      for (const f of F) P.field(...f);
      P.road(FROAD[0], 3, false); P.road(FROAD[1], 2.6, false);
    },
    build() {
      used = []; zonesClear();
      claimRoad(FROAD[0], 3); claimRoad(FROAD[1], 2.6);
      H2(178, 150, 4); barn(250, 140, 36, 26, 18); claim(248, 138, 288, 168);
      H2(272, 300, 1); barn(258, 252, 30, 40, 16); claim(256, 250, 290, 294);
      for (const [x, z] of [[190, 200], [198, 206], [236, 280], [300, 270], [306, 276]]) hay(x, z);
      hedge(150, 10, 150, 470, [[80, 110], [240, 270], [380, 400]]); hedge(330, 10, 330, 470, [[60, 90], [200, 240], [360, 390]]);
      hedge(150, 120, 330, 120, [[60, 80], [140, 160]]); hedge(150, 350, 330, 350, [[30, 50], [110, 130]]);
      wall(170, 230, 230, 230, 4, 0x8e8a80, CONC); wall(250, 240, 310, 240, 4, 0x8e8a80, CONC);
      scatterTrees(18, 196, 290, 360, 460, 8, .5);   // the copse
      scatterTrees(14, 150, 330, 10, 470, 9, .3); scatterTrees(8, 6, 474, 6, 474, 10, .3);
    },
  },
];

export function buildMap(i) {
  const M = MAPS[i];
  setFortress(MAP_M>160 && (i===2 || i===3),MAP_M>160 && i===3);
  if (ocean) ocean.visible = false;
  paint.g.setTransform(1, 0, 0, 1, 0, 0); roadLines.length = 0; M.paint(); paint.tex.needsUpdate = true;
  clearScorch(); clearTerrain(); clearSites(); M.build();
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ beyond the board: a ring of woodland and low hills, which are scenery and never change
{
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(), p = new THREE.Vector3(), ctr = MAP_M / 2;
  const lists = [[], [], []];
  for (let i = 0; i < 2600; i++) {
    const a = hash3(i, 1, 77) * 6.2832, d = MAP_M * .72 + Math.pow(hash3(i, 2, 77), 1.6) * 150, x = ctr + Math.cos(a) * d * 1.08, z = ctr + Math.sin(a) * d;
    if (MAP_M > 96 && x < 0) continue;
    if (x > -3 && x < MAP_M + 3 && z > -3 && z < MAP_M + 3) continue;
    if (hash3(i, 5, 77) < .25 && d > MAP_M * .8) continue;   // clearings
    lists[(hash3(i, 3, 77) * 3) | 0].push(x, z, .8 + hash3(i, 4, 77) * .7, a);
  }
  lists.forEach((L, v) => {
    const im = new THREE.InstancedMesh(treeGeo(v), VOXM, L.length / 4);
    for (let k = 0, j = 0; k < L.length; k += 4, j++) { q.setFromAxisAngle(up, L[k + 3] * 7); im.setMatrixAt(j, m4.compose(p.set(L[k], 0, L[k + 1]), q, s.setScalar(L[k + 2]))); }
    im.castShadow = true; im.receiveShadow = true; scene.add(im);
  });
  const hills = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 9, 0, 6.2832, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5f8045, roughness: 1, flatShading: true }), 26);
  for (let i = 0; i < 26; i++) { const a = i / 26 * 6.2832 + hash3(i, 1, 9) * .2, d = 260 + hash3(i, 2, 9) * 220; hills.setMatrixAt(i, m4.compose(p.set(ctr + Math.cos(a) * d, -4, ctr + Math.sin(a) * d), q.identity(), s.set(70 + hash3(i, 3, 9) * 90, 18 + hash3(i, 4, 9) * 34, 60 + hash3(i, 5, 9) * 80))); }
  hills.receiveShadow = true; scene.add(hills);
}
