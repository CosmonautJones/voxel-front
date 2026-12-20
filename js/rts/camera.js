// ───────────────────────── the commander's camera: orbit a point on the board, pan, zoom, turn; a director that drifts to the fighting
import * as THREE from 'three';
import { camera } from '../render.js';
import { heightAt, hillHit, reliefTop } from './terrain.js';
import { MAP_M } from './config.js';

export const cam = {
  tx: MAP_M / 2, tz: MAP_M / 2, yaw: -.62, pitch: .86, dist: 92,      // what we have
  gx: MAP_M / 2, gz: MAP_M / 2, gyaw: -.62, gpitch: .86, gdist: 92,   // where we are easing to
  ty: 0, keys: {}, drag: null, director: false, dirT: 0, shake: 0, hot: [],
  fingerBox: false,   // set by the UI while Add squad is on: one finger draws a selection box instead of panning
};
const MIN_D = 16, MAX_D = MAP_M > 96 ? MAP_M * 2 : 150;
const clampDistance = d => Math.max(MIN_D, Math.min(innerHeight > innerWidth ? Math.max(MAX_D, MAP_M * 2.5) : MAX_D, d));
export const zoomK = () => Math.min(1, (cam.dist - MIN_D) / (MAX_D - MIN_D));

camera.fov = 30; camera.near = .3; camera.far = 2400; camera.updateProjectionMatrix();

export function frameMap() { cam.gx = MAP_M / 2; cam.gz = MAP_M / 2; cam.gdist = MAP_M > 96 ? MAP_M * 1.375 : 92; cam.gpitch = .86; }
export function lookAt(x, z, d) { cam.gx = x; cam.gz = z; if (d) cam.gdist = d; }
export function shake(s) { cam.shake = Math.min(1.2, cam.shake + s); }
export function hotspot(x, z, w) { cam.hot.push([x, z, w, 4]); if (cam.hot.length > 40) cam.hot.shift(); }

export function stepCam(dt, rdt) {
  const k = cam.keys, sp = cam.gdist * .9 * rdt, sy = Math.sin(cam.gyaw), cy = Math.cos(cam.gyaw);
  let mx = 0, mz = 0;
  if (k.KeyW || k.ArrowUp) mz -= 1; if (k.KeyS || k.ArrowDown) mz += 1; if (k.KeyA || k.ArrowLeft) mx -= 1; if (k.KeyD || k.ArrowRight) mx += 1;
  if (mx || mz) { cam.gx += (mx * cy + mz * sy) * sp; cam.gz += (-mx * sy + mz * cy) * sp; cam.director = false; }
  if (k.KeyQ) cam.gyaw += 1.6 * rdt; if (k.KeyE) cam.gyaw -= 1.6 * rdt;
  if (k.KeyR || k.PageUp) cam.gpitch = Math.min(1.35, cam.gpitch + rdt); if (k.KeyF || k.PageDown) cam.gpitch = Math.max(.35, cam.gpitch - rdt);
  if (cam.director) {   // drift toward where the shooting is, weighted by how recent and how big
    for (let i = cam.hot.length - 1; i >= 0; i--) if ((cam.hot[i][3] -= rdt) <= 0) cam.hot.splice(i, 1);
    if (cam.hot.length) {
      let sx = 0, sz = 0, sw = 0; for (const [x, z, w, t] of cam.hot) { const q = w * t; sx += x * q; sz += z * q; sw += q; }
      const e = 1 - Math.exp(-.5 * rdt); cam.gx += (sx / sw - cam.gx) * e; cam.gz += (sz / sw - cam.gz) * e;
    }
    cam.gyaw += .035 * rdt; cam.gdist += (52 - cam.gdist) * (1 - Math.exp(-.3 * rdt));
  }
  cam.gx = Math.max(-10, Math.min(MAP_M + 10, cam.gx)); cam.gz = Math.max(-10, Math.min(MAP_M + 10, cam.gz)); cam.gdist = clampDistance(cam.gdist);
  const e = 1 - Math.exp(-9 * rdt);
  cam.tx += (cam.gx - cam.tx) * e; cam.tz += (cam.gz - cam.tz) * e; cam.yaw += (cam.gyaw - cam.yaw) * e; cam.pitch += (cam.gpitch - cam.pitch) * e; cam.dist += (cam.gdist - cam.dist) * e;
  const cp = Math.cos(cam.pitch), h = Math.sin(cam.pitch) * cam.dist;
  let ox = 0, oy = 0; if (cam.shake > .001) { ox = (Math.random() - .5) * cam.shake * .5; oy = (Math.random() - .5) * cam.shake * .4; cam.shake *= Math.exp(-6 * rdt); }
  camera.position.set(cam.tx + Math.sin(cam.yaw) * cp * cam.dist + ox, h + oy, cam.tz + Math.cos(cam.yaw) * cp * cam.dist);
  // Keep the orbit target above the bluff when looking across the crest.
  const focus = reliefTop ? Math.max(0, heightAt(cam.tx,cam.tz)) : 0;
  cam.ty += (focus - cam.ty) * e;
  camera.position.y += cam.ty;
  if (reliefTop) camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x,camera.position.z) + camera.near + .2);
  camera.lookAt(cam.tx, cam.ty, cam.tz);
}

// ───────────────────────── input: right drag rotates, middle or shift-drag pans, wheel zooms toward the cursor
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
export function groundPick(cx, cy, y = 0) {
  ndc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); plane.constant = -y;
  if (!ray.ray.intersectPlane(plane, hit)) return null;
  if (reliefTop && !y) {
    // At a shallow pitch an iterative plane pick can oscillate through a slope.
    // Search down from the active board’s actual peak.
    const d = ray.ray.direction, top = Math.min(reliefTop,ray.ray.origin.y);
    const dx = d.x * top / -d.y, dz = d.z * top / -d.y;
    const t = hillHit(hit.x-dx,top,hit.z-dz,dx,-top,dz);
    if (t <= 1) hit.set(hit.x - dx*(1-t),top*(1-t),hit.z - dz*(1-t));
  }
  return hit;
}
export function bindCam(el) {
  addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; cam.keys[e.code] = true; });
  addEventListener('keyup', e => { cam.keys[e.code] = false; });
  addEventListener('blur', () => { for (const k in cam.keys) cam.keys[k] = false; });
  el.addEventListener('wheel', e => {
    e.preventDefault();
    if (!e.deltaY) return;
    cam.director = false;
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    const next = clampDistance(cam.gdist * Math.exp(Math.max(-.6, Math.min(.6, dy * .0011))));
    const p = groundPick(e.clientX, e.clientY);
    // Interpolate the focus and zoom together so the picked ground stays under the mouse.
    if (p) {
      const k = (cam.gdist - next) / Math.max(1, cam.dist - (p.y - cam.ty) / Math.sin(cam.pitch));
      const offset = (p.y - cam.ty) / Math.tan(cam.pitch);
      cam.gx += (p.x - cam.tx - offset * Math.sin(cam.yaw)) * k;
      cam.gz += (p.z - cam.tz - offset * Math.cos(cam.yaw)) * k;
    }
    cam.gdist = next;
  }, { passive: false });
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') return;
    if (e.button === 2 && !(e.ctrlKey || e.metaKey) || e.button === 1) {
      cam.drag = { x: e.clientX, y: e.clientY, mode: e.button === 1 || e.shiftKey ? 'pan' : 'turn', moved: false };
      el.setPointerCapture(e.pointerId); cam.director = false;
    }
  });
  el.addEventListener('pointermove', e => {
    const d = cam.drag; if (!d || e.pointerType === 'touch') return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx,dy) <= 6) return;
    d.moved = true;
    if (d.mode === 'turn') { cam.gyaw -= dx * .006; cam.gpitch = Math.max(.35, Math.min(1.35, cam.gpitch + dy * .004)); }
    else {
      const from = groundPick(d.x, d.y);
      if (from) {
        const {x, y, z} = from, to = groundPick(e.clientX, e.clientY, y);
        if (to) { cam.gx += x - to.x; cam.gz += z - to.z; }
      }
    }
    d.x = e.clientX; d.y = e.clientY;
  });
  const release = () => { cam.drag = null; };
  el.addEventListener('lostpointercapture', release);
  el.addEventListener('pointercancel', release);
  addEventListener('blur', release);
  // touch: one finger pans (the UI decides whether a short tap places a unit), two fingers pinch, turn and tilt
  const T = new Map(); let pinch = null;
  el.addEventListener('touchstart', e => { for (const t of e.changedTouches) T.set(t.identifier, [t.clientX, t.clientY]); if (T.size === 2) { const [a, b] = [...T.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), a: Math.atan2(b[1] - a[1], b[0] - a[0]), y: (a[1] + b[1]) / 2 }; } cam.director = false; }, { passive: true });
  el.addEventListener('touchmove', e => {
    e.preventDefault();
    if (T.size === 1 && cam.fingerBox) return;
    if (T.size === 1) { const t = e.changedTouches[0], o = T.get(t.identifier); if (!o) return; const dx = t.clientX - o[0], dy = t.clientY - o[1], s = cam.dist * .0018, sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw); cam.gx -= (dx * cy + dy * sy) * s; cam.gz -= (-dx * sy + dy * cy) * s; T.set(t.identifier, [t.clientX, t.clientY]); return; }
    for (const t of e.changedTouches) if (T.has(t.identifier)) T.set(t.identifier, [t.clientX, t.clientY]);
    if (T.size === 2 && pinch) {
      const [a, b] = [...T.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), an = Math.atan2(b[1] - a[1], b[0] - a[0]), y = (a[1] + b[1]) / 2;
      cam.gdist *= pinch.d / d; cam.gyaw += an - pinch.a; cam.gpitch = Math.max(.35, Math.min(1.35, cam.gpitch + (y - pinch.y) * .004)); pinch = { d, a: an, y };
    }
  }, { passive: false });
  const end = e => { for (const t of e.changedTouches) T.delete(t.identifier); if (T.size < 2) pinch = null; };
  el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
}
