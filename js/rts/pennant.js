// Voxel Front — a mission's marked buildings: a pennant on a pole over the roof (red: one to bring down; blue: one to
// keep standing) and its outline round the roof. Scenery
import * as THREE from 'three';
import { scene } from '../render.js';
import { W, idx } from '../world.js';
import { VS } from '../constants.js';
import { TEAMS } from './config.js';
import { sites, siteAlive } from './sites.js';

const MAX = 3;
const poleG = new THREE.CylinderGeometry(.05, .06, 2.6, 6); poleG.translate(0, 1.3, 0);
const poleM = new THREE.MeshStandardMaterial({ color: 0x4a4d52, roughness: .5, metalness: .4 });
// two triangles crossed on the pole, so the pennant reads from any side
const flagG = new THREE.BufferGeometry(); flagG.setAttribute('position', new THREE.Float32BufferAttribute([0, 2.55, 0, 1.4, 2.25, 0, 0, 1.95, 0, 0, 2.55, 0, 0, 2.25, 1.4, 0, 1.95, 0], 3)); flagG.computeVertexNormals();
const strip = new THREE.PlaneGeometry(1, 1); strip.rotateX(-Math.PI / 2);
export const pins = [];
for (let i = 0; i < MAX; i++) {
  const g = new THREE.Group(); g.visible = false; g.scale.setScalar(1.8);
  const fm = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, fog: false, toneMapped: false });
  const flag = new THREE.Mesh(flagG, fm), pole = new THREE.Mesh(poleG, poleM); pole.castShadow = true; g.add(pole, flag);
  // the outline: four flat strips round the roof's edge
  const lm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .7, depthWrite: false, fog: false, toneMapped: false });
  const line = new THREE.Group(); for (let k = 0; k < 4; k++) line.add(new THREE.Mesh(strip, lm)); line.visible = false; scene.add(line);
  scene.add(g); pins.push({ g, flag, fm, line, lm, on: false, site: -1, team: 0 });
}
// the roof's height over a site: the highest block in its footprint (sampled every metre)
function roofOf(s) {
  let top = 0;
  for (let z = s.z0 + .5; z < s.z1; z += 1) for (let x = s.x0 + .5; x < s.x1; x += 1) {
    const vx = Math.floor(x / VS), vz = Math.floor(z / VS);
    for (let y = W.yUse - 1; y > top; y--) if (W.mat[idx(vx, y, vz)]) { top = y; break; }
  }
  return (top + 1) * VS;
}
// list: [{ site, team }]
export function setPins(list) {
  for (let i = 0; i < MAX; i++) {
    const p = pins[i], L = list[i], s = L && sites[L.site]; p.on = !!s; p.g.visible = p.line.visible = p.on; if (!s) continue;
    p.site = L.site; p.team = L.team; const col = TEAMS[L.team].ring; p.fm.color.setHex(col); p.lm.color.setHex(col);
    const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, top = roofOf(s); p.g.position.set(cx, top, cz);
    const y = top + .12, w = .3, X = s.x1 - s.x0, Z = s.z1 - s.z0, [a, b, c, d] = p.line.children;   // round the roof's edge, where it is seen from above
    a.position.set(cx, y, s.z0 + w / 2); a.scale.set(X, 1, w); b.position.set(cx, y, s.z1 - w / 2); b.scale.set(X, 1, w);
    c.position.set(s.x0 + w / 2, y, cz); c.scale.set(w, 1, Z); d.position.set(s.x1 - w / 2, y, cz); d.scale.set(w, 1, Z);
  }
}
export function drawPins(t) {
  for (const p of pins) {
    if (!p.on) continue;
    const up = !sites[p.site]?.dead && siteAlive(p.site); p.g.visible = up; p.line.visible = up;
    p.flag.rotation.y = Math.sin(t * 2.2 + p.site) * .35; p.lm.opacity = .6 + .35 * Math.sin(t * 3);
  }
}
