// ───────────────────────── the supply points as they are seen: a pole, a flag in the holder's colour that climbs as a
// side takes the point, and a ring on the ground 6 m out with the share taken drawn round it. Scenery: shells don't
// touch them
import * as THREE from 'three';
import { scene } from '../render.js';
import { TEAMS } from './config.js';
import { groundAt } from './nav.js';

const MAX = 8, SEG = 48, R = 6;
const poleM = new THREE.MeshStandardMaterial({ color: 0x5b5f66, roughness: .5, metalness: .4 });
const pole = new THREE.CylinderGeometry(.06, .07, 4.4, 8); pole.translate(0, 2.2, 0);
const knob = new THREE.SphereGeometry(.12, 10, 8); knob.translate(0, 4.45, 0);
const cloth = new THREE.PlaneGeometry(1.4, .85, 8, 1); cloth.translate(.72, 0, 0);
const NEUTRAL = new THREE.Color(0xd8d4c8), tmpC = new THREE.Color();
const items = [];
for (let i = 0; i < MAX; i++) {
  const g = new THREE.Group(); g.visible = false;
  g.add(new THREE.Mesh(pole, poleM), new THREE.Mesh(knob, poleM));
  const fm = new THREE.MeshStandardMaterial({ color: 0xd8d4c8, side: THREE.DoubleSide, roughness: .85 });
  const flag = new THREE.Mesh(cloth.clone(), fm); flag.castShadow = true; g.add(flag);
  g.children[0].castShadow = true;
  // the ring: a faint full circle, and the share taken over it in the colour of the side taking it
  const base = new THREE.Mesh(new THREE.RingGeometry(R - .12, R, SEG), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .22, depthWrite: false }));
  base.rotation.x = -Math.PI / 2; base.position.y = .05; g.add(base);
  const arcG = new THREE.RingGeometry(R - .3, R, SEG, 1, 0, Math.PI * 2);
  const arc = new THREE.Mesh(arcG, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .75, depthWrite: false }));
  arc.rotation.x = -Math.PI / 2; arc.position.y = .06; g.add(arc);
  scene.add(g); items.push({ g, flag, fm, arc, arcG, shown: -1, wave: cloth.attributes.position.array.slice() });
}

// points: SK.points; t: seconds, for the flag's flutter
export function drawFlags(points, t) {
  for (let i = 0; i < MAX; i++) {
    const it = items[i], p = points[i]; it.g.visible = !!p; if (!p) continue;
    it.g.position.set(p.x, groundAt(p.x, p.z), p.z);
    it.flag.position.y = 1.2 + 2.9 * (p.holder >= 0 ? 1 : p.prog);   // up the pole as it is taken
    it.fm.color.copy(p.holder >= 0 ? tmpC.setHex(TEAMS[p.holder].ring) : p.side >= 0 ? NEUTRAL.clone().lerp(tmpC.setHex(TEAMS[p.side].ring), p.prog) : NEUTRAL);
    const a = it.flag.geometry.attributes.position;   // the cloth ripples from the pole out
    for (let k = 0; k < a.count; k++) { const x = it.wave[k * 3]; a.array[k * 3 + 2] = Math.sin(x * 3.2 - t * 5 + i) * .12 * x; }
    a.needsUpdate = true;
    const share = Math.round((p.holder >= 0 ? 1 : p.prog) * SEG);
    if (share !== it.shown) {   // the arc's index range is the share taken
      it.shown = share; it.arcG.setDrawRange(0, share * 6); it.arc.visible = share > 0;
      it.arc.material.color.setHex(TEAMS[p.holder >= 0 ? p.holder : Math.max(0, p.side)].ring);
    }
  }
}
