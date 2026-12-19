// ───────────────────────── smoke: grenade clouds that hide men without stopping a round
// A cloud is a sphere that grows to r 4.5 over 2 s, holds 20 s and thins over 5 s, drifting with the battle's wind. While
// thick (1.2 s grown, more than 3 s to go) it blocks any sight line through it, except where the line is
// inside a building: smoke lies against walls, not through them. Drawn as soft white-grey particles of its own.
import * as THREE from 'three';
import { scene } from '../render.js';
import { dustMat } from '../fx.js';
import { MAP_M } from './config.js';
import { sites } from './sites.js';
import { groundAt } from './nav.js';

export const clouds = [];   // { x, y, z, r, age, life }: life is the seconds it has left
const MAX = 12, GROW = 2, HOLD = 20, THIN = 5, R = 4.5, CORE = 1;   // the core is the cloud as drawn
let wx = 0, wz = 0;

export function setWind(seed) {   // a fixed drift for the battle, 0.12 m/s from a direction picked by the seed
  const a = ((Math.sin(seed * 12.9898 + 78.233) * 43758.5453) % 1 + 1) % 1 * Math.PI * 2;
  wx = Math.cos(a) * .12; wz = Math.sin(a) * .12;
}
const inBox = (s, x, z, m = 0) => x > s.x0 - m && x < s.x1 + m && z > s.z0 - m && z < s.z1 + m;
const clampB = v => Math.max(2, Math.min(MAP_M - 2, v));

// a cloud at (x, z), kept on the board 2 m in from the edge and out of every building (1.5 m beyond its nearest wall)
export function addCloud(x, z) {
  if (clouds.length >= MAX) return null;
  x = clampB(x); z = clampB(z);
  for (let pass = 0; pass < 3; pass++) {
    const s = sites.find(s => !s.dead && inBox(s, x, z)); if (!s) break;
    const opts = [[s.x0 - 1.5, z, x - s.x0], [s.x1 + 1.5, z, s.x1 - x], [x, s.z0 - 1.5, z - s.z0], [x, s.z1 + 1.5, s.z1 - z]]
      .filter(o => o[0] >= 2 && o[0] <= MAP_M - 2 && o[1] >= 2 && o[1] <= MAP_M - 2).sort((a, b) => a[2] - b[2]);
    if (!opts.length) break;
    x = opts[0][0]; z = opts[0][1];
  }
  const c = { x, y: groundAt(x, z) + 1.4, z, r: .6, age: 0, life: GROW + HOLD + THIN };
  clouds.push(c); pop(c);
  return c;
}
export function clearSmoke() { clouds.length = 0; pLife.fill(0); pA.fill(0); geo.attributes.aAlpha.needsUpdate = true; }

const thick = c => c.age >= 1.2 && c.life > 3;
// does the segment a-b pass through a thick cloud's core (outside any building)?
export function smokeBlocks(ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, L2 = dx * dx + dy * dy + dz * dz || 1e-9;
  for (const c of clouds) {
    if (!thick(c)) continue;
    const t = Math.max(0, Math.min(1, ((c.x - ax) * dx + (c.y - ay) * dy + (c.z - az) * dz) / L2));
    const px = ax + dx * t, py = ay + dy * t, pz = az + dz * t, rr = c.r * CORE;
    if ((px - c.x) ** 2 + (py - c.y) ** 2 + (pz - c.z) ** 2 >= rr * rr) continue;
    if (sites.some(s => !s.dead && inBox(s, px, pz, -.3))) continue;   // the nearest point is indoors: the wall keeps it out
    return true;
  }
  return false;
}

// ── drawing: a pool of soft particles, a few spawned a frame inside each cloud
const MAXP = 1400, pPos = new Float32Array(MAXP * 3), pVel = new Float32Array(MAXP * 3), pS = new Float32Array(MAXP), pA = new Float32Array(MAXP);
const pLife = new Float32Array(MAXP), pMax = new Float32Array(MAXP).fill(1), pS0 = new Float32Array(MAXP), pFade = new Float32Array(MAXP);
let head = 0;
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
geo.setAttribute('aSize', new THREE.BufferAttribute(pS, 1).setUsage(THREE.DynamicDrawUsage));
geo.setAttribute('aAlpha', new THREE.BufferAttribute(pA, 1).setUsage(THREE.DynamicDrawUsage));
export const smokeTint = { value: new THREE.Color(.86, .86, .84) };   // the light on the smoke (dimmed at dusk and night)
const mat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { uScale: dustMat.uniforms.uScale, uLin: dustMat.uniforms.uLin, uK: smokeTint },
  vertexShader: 'attribute float aSize;attribute float aAlpha;uniform float uScale;varying float vA;varying float vY;void main(){vA=aAlpha;vec4 w=modelMatrix*vec4(position,1.);vY=w.y;vec4 mv=viewMatrix*w;gl_PointSize=aSize*uScale/max(.1,-mv.z);gl_Position=projectionMatrix*mv;}',
  // a soft disc, a little darker underneath, as if lit from above
  fragmentShader: 'varying float vA;varying float vY;uniform float uLin;uniform vec3 uK;void main(){vec2 c=gl_PointCoord-.5;float r=dot(c,c)*4.;float a=smoothstep(1.,.15,r);vec3 k=uK*(.8+.2*clamp(.5-c.y,0.,1.))*(.9+.04*vY);gl_FragColor=vec4(mix(k,k*k,uLin),a*vA);}'
});
const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 2; scene.add(pts);

function spawn(c, k, burstV) {
  const i = head; head = (head + 1) % MAXP;
  const a = Math.random() * 6.283, e = Math.random() * 2 - 1, q = Math.sqrt(1 - e * e), d = Math.cbrt(Math.random()) * c.r * .8;
  pPos[i * 3] = c.x + Math.cos(a) * q * d; pPos[i * 3 + 1] = Math.max(c.y - 1.1, c.y + e * d * .55); pPos[i * 3 + 2] = c.z + Math.sin(a) * q * d;
  pVel[i * 3] = Math.cos(a) * burstV + wx; pVel[i * 3 + 1] = .08 + Math.random() * .12; pVel[i * 3 + 2] = Math.sin(a) * burstV + wz;
  pMax[i] = pLife[i] = 4 + Math.random() * 3; pS0[i] = (1.4 + Math.random() * 1.2) * k; pFade[i] = 1;
}
function pop(c) { for (let k = 0; k < 10; k++) spawn(c, .6, 1.5 + Math.random()); }

let acc = 0;
export function stepSmoke(dt) {
  for (let i = clouds.length - 1; i >= 0; i--) {
    const c = clouds[i];
    c.age += dt; c.life -= dt;
    const nx = c.x + wx * dt, nz = c.z + wz * dt;   // it drifts, but not off the board or into a building
    if (nx >= 2 && nx <= MAP_M - 2 && !sites.some(s => !s.dead && inBox(s, nx, c.z, 1.2))) c.x = nx;
    if (nz >= 2 && nz <= MAP_M - 2 && !sites.some(s => !s.dead && inBox(s, c.x, nz, 1.2))) c.z = nz;
    if (c.life <= 0) { clouds.splice(i, 1); continue; }
    c.r = c.age < GROW ? .6 + (R - .6) * c.age / GROW : R + .25 * Math.max(0, c.age - GROW - HOLD);   // spreads a little as it thins
  }
  if (dt <= 0) return;
  acc += dt;
  if (clouds.length) while (acc >= 1 / 30) {   // ~16 new particles a second a cloud while it holds, fewer as it thins
    acc -= 1 / 30;
    for (const c of clouds) { const f = Math.min(1, c.life / THIN); if (Math.random() < .55 * f) spawn(c, .7 + .3 * Math.min(1, c.age / GROW), c.age < GROW ? .7 : .05); }
  } else acc = 0;
  const k = Math.max(0, 1 - .9 * dt); let live = 0;
  for (let i = 0; i < MAXP; i++) {
    if (pLife[i] <= 0) { pA[i] = 0; continue; }
    live++; pLife[i] -= dt; const t = 1 - pLife[i] / pMax[i], o = i * 3;
    pPos[o] += pVel[o] * dt; pPos[o + 1] += pVel[o + 1] * dt; pPos[o + 2] += pVel[o + 2] * dt;
    pVel[o] = wx + (pVel[o] - wx) * k; pVel[o + 2] = wz + (pVel[o + 2] - wz) * k;
    pS[i] = pS0[i] * (.7 + .9 * t); pA[i] = .34 * Math.min(1, t * 6) * Math.max(0, 1 - t) ** .7;
  }
  if (live || clouds.length) { const A = geo.attributes; A.position.needsUpdate = A.aSize.needsUpdate = A.aAlpha.needsUpdate = true; }
}
