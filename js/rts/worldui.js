// ───────────────────────── labels in the world: DOM elements pinned to points on the table, moved each frame to where
// the point is on screen (a message about a place, a building's cards, the selected squad's name)
import * as THREE from 'three';
import { camera } from '../render.js';

const v = new THREE.Vector3();
// a world point on screen: [x, y, on], on when it is in front of the camera and inside the view
export function toScreen(x, y, z) {
  camera.updateMatrixWorld(); v.set(x, y, z).project(camera);
  const on = v.z > -1 && v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
  return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight, on];
}

// pinned: el → { at: () => [x, y, z] | null, off(el, gone) }: the point is read each frame (it may move with a squad)
const pins = new Map();
export function pin(el, at, off = null) { pins.set(el, { at: typeof at === 'function' ? at : () => at, off }); el.classList.add('pinned'); place(el); }
export function unpin(el) { if (!pins.delete(el)) return; el.classList.remove('pinned', 'away'); el.style.transform = ''; }
// the element's bottom centre goes to the point; a point off screen hides the element (or hands it to its off())
function place(el) {
  const p = pins.get(el), w = p && p.at(); if (!p) return;
  const s = w && toScreen(w[0], w[1], w[2]);
  if (!s || !s[2]) { el.classList.add('away'); if (p.off) p.off(el); return; }
  el.classList.remove('away');
  // Keep purchase controls reachable when the building is close to a screen edge.
  if (el.id === 'prod') {
    const half = el.offsetWidth / 2 + 6;
    s[0] = Math.max(half, Math.min(innerWidth - half, s[0]));
    s[1] = Math.max(el.offsetHeight + 8, s[1]);
  }
  el.style.transform = `translate(${s[0].toFixed(1)}px, ${s[1].toFixed(1)}px) translate(-50%, -100%)`;
}
export function stepWorldUI() { for (const el of [...pins.keys()]) place(el); }
