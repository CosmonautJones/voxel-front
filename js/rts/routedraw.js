// ───────────────────────── planned routes drawn on the board: dashes on the ground in the side's colour, a numbered
// ring at each waypoint, and the outline of a building a squad is sent to hold
import * as THREE from 'three';
import { scene } from '../render.js';
import { TEAMS } from './config.js';
import { sites } from './sites.js';
import { groundAt } from './nav.js';

const MAXD = 3000, MAXM = 160;
function fadeMat() {   // a flat, untoned material whose instances each carry their own opacity
  const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  m.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute float ia;\nvarying float vIa;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvIa = ia;');
    sh.fragmentShader = 'varying float vIa;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vIa;');
  };
  return m;
}
function layer(geo, max) {
  const im = new THREE.InstancedMesh(geo, fadeMat(), max);
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  im.setColorAt(0, new THREE.Color()); im.instanceColor.setUsage(THREE.DynamicDrawUsage);
  const ia = new THREE.InstancedBufferAttribute(new Float32Array(max), 1); ia.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('ia', ia);
  im.count = 0; im.frustumCulled = false; im.renderOrder = 2; scene.add(im);
  return im;
}
const dashes = layer(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), MAXD);
const rings = layer(new THREE.RingGeometry(.5, .72, 28).rotateX(-Math.PI / 2), MAXM);
// numbers over the waypoints: camera-facing sprites, one cached texture per number
const numTex = {};
function numberTex(n) {
  if (numTex[n]) return numTex[n];
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.fillStyle = 'rgba(17,21,27,.78)'; g.beginPath(); g.arc(32, 32, 27, 0, 7); g.fill();
  g.fillStyle = '#f4f1e8'; g.font = '700 38px "Barlow Condensed", "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), 32, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return (numTex[n] = t);
}
// a marked waypoint's number sits on a puff of smoke
const puffTex = {};
function smokeTex(n) {
  if (puffTex[n]) return puffTex[n];
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.fillStyle = 'rgba(226,226,220,.92)';
  for (const [x, y, r] of [[22, 36, 15], [42, 36, 15], [32, 24, 16], [32, 40, 14], [14, 42, 9], [50, 42, 9]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  g.fillStyle = '#20252c'; g.font = '700 34px "Barlow Condensed", "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), 32, 36);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return (puffTex[n] = t);
}
// the waypoint where engineers set their charge: its number on a satchel with a lit fuse
const chgTex = {};
function chargeTex(n) {
  if (chgTex[n]) return chgTex[n];
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.fillStyle = 'rgba(52,44,30,.95)'; g.beginPath(); g.roundRect(9, 16, 46, 38, 7); g.fill();
  g.strokeStyle = '#d9c38a'; g.lineWidth = 3; g.beginPath(); g.moveTo(44, 16); g.quadraticCurveTo(50, 6, 58, 8); g.stroke();
  g.fillStyle = '#ff5a2a'; g.beginPath(); g.arc(58, 8, 5, 0, 7); g.fill();
  g.fillStyle = '#f4f1e8'; g.font = '700 32px "Barlow Condensed", "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), 32, 37);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return (chgTex[n] = t);
}
const labels = [];
function label(i) {
  if (!labels[i]) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false })); s.scale.setScalar(1.15); s.renderOrder = 3; scene.add(s); labels[i] = s; }
  return labels[i];
}

const WHITE = new THREE.Color(1, 1, 1), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), scl = new THREE.Vector3(), col = new THREE.Color();
const dashN = L => Math.max(1, Math.floor((L + .4) / .9));   // 0.5 m dashes with 0.4 m gaps
let nd = 0, nm = 0, previews = 0, destinations = 0;
function destination(x, z, c, a) {
  if (nm >= MAXM) return;
  rings.setMatrixAt(nm, m4.compose(pos.set(x, groundAt(x,z) + .08, z), q.identity(), scl.set(1.55,1,1.55)));
  rings.setColorAt(nm,c); rings.geometry.attributes.ia.array[nm] = a;
  if (labels[nm]) labels[nm].visible = false;
  nm++;
}
const simple = p => p.route?.length === 1 && !p.breach && !p.smoke?.length && (p.occ ?? -1) < 0;
function dashLine(ax, az, bx, bz, c, a) {
  const L = Math.hypot(bx - ax, bz - az), n = dashN(L), step = L / n, len = Math.min(.5, step * .6), h = Math.atan2(bx - ax, bz - az);
  q.setFromAxisAngle(up, h);
  for (let i = 0; i < n && nd < MAXD; i++) {
    const f = (i + .5) / n, x = ax + (bx - ax) * f, z = az + (bz - az) * f;
    dashes.setMatrixAt(nd, m4.compose(pos.set(x, groundAt(x, z) + .06, z), q, scl.set(.24, 1, len)));
    dashes.setColorAt(nd, c); dashes.geometry.attributes.ia.array[nd++] = a;
  }
}

// placements: [{ team, x, z, grp, route, occ }]; sel: the selected squads (an array, or one group id, or null), each
// marked by a wide ring. Simple group moves share one line and destination.
export function drawRoutes(placements, sel, alpha, aim, draft, battle) {
  nd = nm = previews = destinations = 0;
  const on = Array.isArray(sel) ? sel : sel == null ? [] : [sel];
  const groups = new Map();
  if (alpha > .001) for (const p of placements) {
    if (!simple(p) || p.gid == null || battle && p.done) continue;
    let g = groups.get(p.gid);
    if (!g) { g = {x:0,z:0,tx:0,tz:0,n:0,selected:false}; groups.set(p.gid,g); }
    g.x += p.x; g.z += p.z; g.tx += p.route[0][0]; g.tz += p.route[0][1]; g.n++;
    g.selected ||= on.includes(p.grp);
  }
  if (alpha > .001) for (const p of placements) {
    if (on.includes(p.grp) && nm < MAXM) {
      col.setHex(TEAMS[p.team].ring).lerp(WHITE, .6);
      rings.setMatrixAt(nm, m4.compose(pos.set(p.x, groundAt(p.x, p.z) + .07, p.z), q.identity(), scl.set(3.6, 1, 3.6)));
      rings.setColorAt(nm, col); rings.geometry.attributes.ia.array[nm] = alpha; label(nm).visible = false; nm++;
    }
    if (!p.route || !p.route.length) continue;
    const a = alpha * (!on.length || on.includes(p.grp) ? 1 : .6);
    col.setHex(TEAMS[p.team].ring).lerp(WHITE, .35);   // lifted toward white so it reads over the zone wash
    let px = p.x, pz = p.z, k = 0;
    const done = battle ? p.done || 0 : 0;   // in battle, the points already reached are not drawn: the line runs from the squad
    if (simple(p)) {
      if (done) continue;
      const g = groups.get(p.gid);
      if (g?.drawn) continue;
      const [x,z] = g ? [g.tx/g.n,g.tz/g.n] : p.route[0];
      const opacity = g?.selected ? alpha : a;
      if (g) { px = g.x/g.n; pz = g.z/g.n; g.drawn = true; }
      dashLine(px,pz,x,z,col,opacity);
      destination(x,z,col,opacity);
      destinations++;
      continue;
    }
    for (const [x, z] of p.route) {
      k++; if (k <= done) continue;
      dashLine(px, pz, x, z, col, a); px = x; pz = z;
      if (nm < MAXM) {
        rings.setMatrixAt(nm, m4.compose(pos.set(x, groundAt(x, z) + .07, z), q.identity(), scl.set(1, 1, 1)));
        rings.setColorAt(nm, col); rings.geometry.attributes.ia.array[nm] = a;
        const s = label(nm); s.visible = true; const t = p.breach && p.breach.i === k - 1 ? chargeTex(k) : p.smoke && p.smoke.includes(k - 1) ? smokeTex(k) : numberTex(k); if (s.material.map !== t) { s.material.map = t; s.material.needsUpdate = true; } s.material.opacity = a; s.position.set(x, groundAt(x, z) + 1.3, z);
        nm++;
      }
    }
    const b = p.breach, bq = b && p.route[b.i];
    if (bq) { dashLine(bq[0], bq[1], b.x, b.z, col, a); dashLine(b.x - b.nz * 1, b.z + b.nx * 1, b.x + b.nz * 1, b.z - b.nx * 1, col, a); }   // the leg to the wall, and the width of the hole
    const s = (p.occ ?? -1) >= 0 && sites[p.occ];
    if (s) { dashLine(s.x0, s.z0, s.x1, s.z0, col, a); dashLine(s.x1, s.z0, s.x1, s.z1, col, a); dashLine(s.x1, s.z1, s.x0, s.z1, col, a); dashLine(s.x0, s.z1, s.x0, s.z0, col, a); }
  }
  if (alpha > .001 && draft && draft.pts.length > 1) {   // a path being drawn
    col.setHex(TEAMS[draft.team].ring).lerp(WHITE, .5);
    for (let i = 1; i < draft.pts.length; i++) dashLine(draft.pts[i - 1][0], draft.pts[i - 1][1], draft.pts[i][0], draft.pts[i][1], col, alpha);
  }
  if (alpha > .001 && aim) {
    col.setHex(TEAMS[aim.team].ring).lerp(WHITE,.6);
    destination(aim.x,aim.z,col,alpha*.85);
    previews++;
  }
  for (let i = nm; i < labels.length; i++) if (labels[i]) labels[i].visible = false;
  for (const [im, n] of [[dashes, nd], [rings, nm]]) {
    im.count = n; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; im.geometry.attributes.ia.needsUpdate = true;
  }
}
export const counts = () => ({ dashes: nd, markers: nm, previews, destinations });
