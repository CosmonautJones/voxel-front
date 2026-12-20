// ───────────────────────── the front line (display only: nothing in the simulation reads it)
// A line on the ground where the two sides' foremost troops meet, each side's ground tinted behind it. Each side's
// distance to its nearest man is spread over a grid in two sweeps; the line is where the two distances are equal.
import * as THREE from 'three';
import { scene } from '../render.js';
import { fogU } from './post.js';
import { MAP_M } from './config.js';
import { heightAt, craterDepth } from './terrain.js';

const REACH = 14;       // metres either side of the line over which the tint comes up to full
const NEAR0 = 28, NEAR1 = 48;   // the drawing fades out where both sides are further away than this (full at NEAR0, gone at NEAR1)
const PAIR = 8;         // a man counts only with a living teammate this close, so a lone straggler draws no island

let dB = null, dR = null, cnt = null, size = 0;

// Each cell's distance to the nearest seeded cell, by a forward and a backward pass over its 8 neighbours.
function sweep(d, N, D1, D2) {
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i; let v = d[k];
    if (i > 0) v = Math.min(v, d[k - 1] + D1);
    if (j > 0) { v = Math.min(v, d[k - N] + D1); if (i > 0) v = Math.min(v, d[k - N - 1] + D2); if (i < N - 1) v = Math.min(v, d[k - N + 1] + D2); }
    d[k] = v;
  }
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) {
    const k = j * N + i; let v = d[k];
    if (i < N - 1) v = Math.min(v, d[k + 1] + D1);
    if (j < N - 1) { v = Math.min(v, d[k + N] + D1); if (i < N - 1) v = Math.min(v, d[k + N + 1] + D2); if (i > 0) v = Math.min(v, d[k + N - 1] + D2); }
    d[k] = v;
  }
}

// men: [{x, z, team, alive}]; out: N*N*2 floats, per cell (row = z) the side score (+1 blue's ground … −1 red's) and
// how near the fight is (1 … 0). Returns how many men counted.
export function measureField(men, N, cell, out) {
  const n = N * N;
  if (size !== n) { dB = new Float32Array(n); dR = new Float32Array(n); cnt = new Int32Array(n * 2); size = n; }
  const ci = v => Math.min(N - 1, Math.max(0, v / cell | 0));
  // men by cell, so each man looks only at the cells within PAIR metres for a teammate
  if (cnt.length < n + men.length) cnt = new Int32Array(n + men.length);
  const head = cnt, next = n; head.fill(-1, 0, n);
  men.forEach((u, k) => { if (u.alive) { const c = ci(u.z) * N + ci(u.x); head[next + k] = head[c]; head[c] = k; } });
  const r = Math.ceil(PAIR / cell), paired = u => {
    if (u.kind && u.kind !== 'inf') return true;   // a tank or a gun is a squad of one: it holds ground alone
    const i0 = ci(u.x), j0 = ci(u.z);
    for (let j = Math.max(0, j0 - r); j <= Math.min(N - 1, j0 + r); j++) for (let i = Math.max(0, i0 - r); i <= Math.min(N - 1, i0 + r); i++)
      for (let k = head[j * N + i]; k >= 0; k = head[next + k]) { const v = men[k]; if (v !== u && v.team === u.team && (v.x - u.x) ** 2 + (v.z - u.z) ** 2 <= PAIR * PAIR) return true; }
    return false;
  };
  dB.fill(1e9); dR.fill(1e9);
  const pairs = [false, false], keep = [];
  for (const u of men) if (u.alive && paired(u)) { keep.push(u); pairs[u.team ? 1 : 0] = true; }
  for (const u of men) if (u.alive && !pairs[u.team ? 1 : 0]) keep.push(u);   // a side with no pairs left: every man of it counts
  if (!keep.some(u => u.team) || !keep.some(u => !u.team)) { out.fill(0, 0, n * 2); return 0; }   // a side off the board (between waves): nothing to draw
  for (const u of keep) (u.team ? dR : dB)[ci(u.z) * N + ci(u.x)] = 0;
  sweep(dB, N, cell, cell * Math.SQRT2); sweep(dR, N, cell, cell * Math.SQRT2);
  for (let k = 0; k < n; k++) {
    const b = dB[k], d = dR[k];
    out[k * 2] = b === d ? 0 : Math.max(-1, Math.min(1, (d - b) / REACH));
    out[k * 2 + 1] = 1 - Math.min(1, Math.max(0, (Math.max(b, d) - NEAR0) / (NEAR1 - NEAR0)));
  }
  return keep.length;
}

// ───────────────────────── drawing
const CELL = 2, N = Math.ceil(MAP_M / CELL), LIFT = .16;   // a crater's rim stands at most 0.15 m proud
const target = new Float32Array(N * N * 2), field = new Float32Array(N * N * 2), data = new Uint8Array(N * N * 4);
const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

const mat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide,
  polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  uniforms: { uF: { value: tex }, uFog: fogU, uW: { value: touch ? 1.33 : 1 } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform sampler2D uF;uniform float uFog,uW;varying vec2 vUv;
    void main(){
      vec4 f=texture2D(uF,vUv);
      float s=f.r*2.-1.;                 // + blue's ground, - red's
      float near=f.g;                    // 1 where the fight is, 0 far from both sides
      float aa=max(fwidth(s),1e-4), w=uW*(1.+.5*uFog), px=abs(s)/aa;
      float core=1.-smoothstep(1.4*w,2.4*w,px);   // about 3 px wide whatever the zoom (4 on touch screens, wider in fog)
      float edge=1.-smoothstep(3.6*w*(1.+uFog),4.8*w*(1.+uFog),px);   // a dark outline round it, so it reads on pale ground; twice as wide in fog
      vec3 side=s>0.?vec3(.08,.2,.55):vec3(.55,.12,.06);   // deep hues: they shift the ground's colour without lifting its shadows
      float tint=mix(.26,.34,uFog)*smoothstep(.02,.35,abs(s))*max(near,.35);
      vec3 c=side; float a=tint;
      c=mix(c,vec3(.05,.06,.08),edge*near); a=max(a,mix(.85,1.,uFog)*edge*near);
      c=mix(c,mix(vec3(1.,.78,.26)*1.3,vec3(1.,.5,.06),uFog),core*near); a=max(a,core*near);
      gl_FragColor=vec4(c,a);
    }`,
});

// one vertex per cell corner, draped over the ground; uv (i/N, j/N) puts texel j's centre at z = (j + .5) cells
const geo = new THREE.BufferGeometry(), V = N + 1, pos = new Float32Array(V * V * 3), uvs = new Float32Array(V * V * 2), idx = [];
for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) { const k = j * V + i; pos[k * 3] = i * CELL; pos[k * 3 + 2] = j * CELL; uvs[k * 2] = i / N; uvs[k * 2 + 1] = j / N; }
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * V + i; idx.push(a, a + V, a + 1, a + 1, a + V, a + V + 1); }
geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); geo.setIndex(idx);
geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(MAP_M / 2, 0, MAP_M / 2), MAP_M);
const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = -1;   // first of the see-through layers: smoke, unit rings, chevrons and routes draw over it mesh.visible = false; mesh.frustumCulled = false;
scene.add(mesh);

export const front = { on: false, mesh, uploads: 0 };   // off until the player turns it on (G, or Settings)
let acc = 0, shown = false;

// over the ground as it lay before any crater (hills only), so the plane never dips into a crater and cuts the line
// at its edge; a vertex on a crater's rim stands on the rim
function drape() {
  for (let k = 0, n = V * V; k < n; k++) { const x = pos[k * 3], z = pos[k * 3 + 2]; pos[k * 3 + 1] = heightAt(x, z) + Math.max(0, craterDepth(x, z)) + LIFT; }
  geo.attributes.position.needsUpdate = true;
}
function upload() {   // into the texture, only if some texel changed
  let changed = false;
  for (let k = 0, n = N * N; k < n; k++) {
    const r = Math.round((field[k * 2] * .5 + .5) * 255), g = Math.round(field[k * 2 + 1] * 255), o = k * 4;
    if (data[o] !== r || data[o + 1] !== g || data[o + 3] !== 255) { data[o] = r; data[o + 1] = g; data[o + 3] = 255; changed = true; }
  }
  if (changed) { tex.needsUpdate = true; front.uploads++; }
}

// shown in the battle of a Skirmish or a Frontlines operation, while switched on
export const frontWanted = ({ phase, mode, run, on = front.on }) => on && phase === 'battle' && (mode === 'skirmish' || !!run);

// measure now and jump there (a fresh battle, or the line switched back on): no glide in from an old fight
export function snapFront(units) { measureField(units, N, CELL, target); field.set(target); drape(); upload(); acc = 0; shown = true; }

export function stepFront(show, dt, units) {
  mesh.visible = show;
  if (!show) { shown = false; return; }
  if (!shown) { snapFront(units); return; }
  if ((acc += dt) >= .25) { acc = 0; measureField(units, N, CELL, target); }
  const k = 1 - Math.exp(-dt * 3);   // glide toward the new front
  for (let i = 0; i < field.length; i++) field[i] += (target[i] - field[i]) * k;
  upload();
}

// the drawn field at a point: [score, near] (for tests)
export function fieldAt(x, z) { const i = Math.min(N - 1, Math.max(0, x / CELL | 0)), j = Math.min(N - 1, Math.max(0, z / CELL | 0)), k = (j * N + i) * 2; return [field[k], field[k + 1]]; }
