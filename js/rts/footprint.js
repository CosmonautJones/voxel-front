// ───────────────────────── a building's footprint while it is being placed (green where it fits, red where it doesn't),
// and the frame of each building going up: its outline at full height in the side's colour, and how far along it is
import * as THREE from 'three';
import { scene } from '../render.js';
import { TEAMS } from './config.js';
import { KINDS } from './bases.js';

const boxEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0));
const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const mk = (geo, line, o) => {
  const m = line ? new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, opacity: o }))
    : new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, opacity: o, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  m.visible = false; m.renderOrder = 3; scene.add(m); return m;
};
const ghostBox = mk(boxEdges, true, .9), ghostPad = mk(plane, false, .32);
const GOOD = new THREE.Color(.45, 1, .55), BAD = new THREE.Color(1, .35, .3);
const HT = { barracks: 3.8, motor: 4.4, pit: 1.2, hq: 3 };

// kind null hides it
export function drawFootprint(kind, x, z, ok) {
  const on = !!kind && KINDS[kind]; ghostBox.visible = ghostPad.visible = !!on; if (!on) return;
  const K = KINDS[kind], c = ok ? GOOD : BAD;
  ghostBox.position.set(x, 0, z); ghostBox.scale.set(K.w, HT[kind], K.d); ghostBox.material.color.copy(c);
  ghostPad.position.set(x, .06, z); ghostPad.scale.set(K.w + 4, 1, K.d + 4); ghostPad.material.color.copy(c);   // with the 2 m it keeps clear
}

const frames = [], bars = [];
// buildings going up: a frame at full height and a bar along the front showing how far along it is
export function drawRising(list, t) {
  let n = 0;
  for (const b of list) {
    if (b.dead || b.done >= 1 || n >= 12) continue;
    const f = frames[n] ||= mk(boxEdges, true, .55), bar = bars[n] ||= mk(plane, false, .85);
    const w = b.x1 - b.x0, d = b.z1 - b.z0, col = new THREE.Color(TEAMS[b.team].ring).lerp(new THREE.Color(1, 1, 1), .35);
    f.visible = bar.visible = true; f.position.set((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2); f.scale.set(w, HT[b.kind], d);
    f.material.color.copy(col); f.material.opacity = .35 + .2 * Math.sin(t * 3);
    bar.position.set(b.x0 + w * b.done / 2, .08, b.z1 + .7); bar.scale.set(Math.max(.05, w * b.done), 1, .35); bar.material.color.copy(col);
    n++;
  }
  for (let i = n; i < frames.length; i++) { frames[i].visible = false; bars[i].visible = false; }
}
