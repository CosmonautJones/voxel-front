// Voxel Front — where a wave is coming in: three red chevrons on the ground at the lane's mouth, pointing in, that pulse
// from the warning until a little after the wave is in. Scenery
import * as THREE from 'three';
import { scene } from '../render.js';
import { TEAMS } from './config.js';
import { groundAt } from './nav.js';

const MAX = 4;
const shape = new THREE.Shape(); shape.moveTo(0, 0); shape.lineTo(1.1, 1.1); shape.lineTo(1.6, 1.1); shape.lineTo(.5, 0); shape.lineTo(1.6, -1.1); shape.lineTo(1.1, -1.1); shape.closePath();
const chev = new THREE.ShapeGeometry(shape); chev.rotateX(-Math.PI / 2);   // pointing toward -x (west), flat on the ground
const items = [];
for (let i = 0; i < MAX; i++) {
  const g = new THREE.Group(); g.visible = false;
  const m = new THREE.MeshBasicMaterial({ color: TEAMS[1].ring, transparent: true, opacity: .8, depthWrite: false });
  for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(chev, m); c.position.x = k * 1.3; g.add(c); }
  scene.add(g); items.push({ g, m });
}
export const marks = [];   // { x, z, life }
export function addMark(x, z, life) { marks.push({ x, z, life }); if (marks.length > MAX) marks.shift(); }
export function clearMarks() { marks.length = 0; }
export function stepMarks(dt) { for (let i = marks.length - 1; i >= 0; i--) if ((marks[i].life -= dt) <= 0) marks.splice(i, 1); }
export function drawMarks(t) {
  for (let i = 0; i < MAX; i++) {
    const it = items[i], p = marks[i]; it.g.visible = !!p; if (!p) continue;
    it.g.position.set(p.x - 1.5, groundAt(p.x, p.z) + .08, p.z);
    it.m.opacity = .45 + .4 * (.5 + .5 * Math.sin(t * 7));
    for (let k = 0; k < 3; k++) it.g.children[k].position.x = k * 1.3 - ((t * 2.4) % 1.3);   // creeping inward
  }
}
