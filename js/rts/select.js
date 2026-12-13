// ───────────────────────── drag-select: a box dragged on the screen takes the squads with a man inside it, of the
// side with more squads in it (blue on a tie). Formations: where each squad of a group goes for one map click.
import * as THREE from 'three';
import { camera } from '../render.js';
import { units } from './units.js';
import { groundPick } from './camera.js';

const v = new THREE.Vector3();
// Pick the nearest projected figure, independently of team. Keep distant squads
// clickable and include the full silhouette at a shallow camera angle.
export function figureAt(x, y, touch = false) {
  const scale = camera.projectionMatrix.elements[5] * innerHeight / 2;
  const ground = groundPick(x,y);
  let best = null, score = Infinity, near = null, gap = 1.2;
  for (const u of units) if (u.alive) {
    v.set(u.x, u.y, u.z).applyMatrix4(camera.matrixWorldInverse);
    const depth = -v.z;
    if (depth < camera.near || depth > camera.far) continue;
    // Preserve the forgiving gaps between the members of a dispersed squad.
    if (ground && Math.abs(ground.x-u.x) <= gap + u.T.r) {
      const dist = Math.hypot(ground.x-u.x,ground.z-u.z) - u.T.r;
      if (dist <= gap) { near = u; gap = dist; }
    }
    const px = scale / depth;
    const dx = x - (innerWidth / 2 + v.x * px);
    const radius = Math.max(touch ? 15 : 7, u.T.r * px + Math.min(px, 8));
    if (Math.abs(dx) > radius) continue;
    const feet = innerHeight / 2 - v.y * px;
    v.set(u.x, u.y + (u.T.kind === 'tank' ? 2 : 1.55), u.z).project(camera);
    const head = (1 - v.y) * innerHeight / 2;
    const dy = Math.max(head - y, y - feet, 0);
    const d = dx * dx + dy * dy;
    if (d <= radius * radius && d < score) { score = d; best = u; }
  }
  return best || near;
}

export function boxSelect(x0, y0, x1, y1, ok) {   // ok(grp): which squads may be picked (in battle, those you command)
  const [ax, bx] = x0 < x1 ? [x0, x1] : [x1, x0], [ay, by] = y0 < y1 ? [y0, y1] : [y1, y0];
  const got = [new Set(), new Set()];
  for (const u of units) if (u.alive) {
    v.set(u.x, u.y + .6, u.z).project(camera); if (v.z < -1 || v.z > 1) continue;
    const sx = (v.x + 1) / 2 * innerWidth, sy = (1 - v.y) / 2 * innerHeight;
    if (sx >= ax && sx <= bx && sy >= ay && sy <= by && (!ok || ok(u.grp))) got[u.team].add(u.grp);
  }
  return [...got[got[1].size > got[0].size ? 1 : 0]];
}

// one point per squad for a group sent to (x, z). from: each squad's start (its last point, else where it stands).
// line: 4 m apart across the leg from the group's centre, squads kept on their own side of it so paths don't cross;
// column: the same point for all, the nearest first. Returns [{ i, x, z, rank }] with i the index into from.
export function formation(from, x, z, form) {
  if (!from.length) return [];
  const n = from.length, cx = from.reduce((s, p) => s + p[0], 0) / n, cz = from.reduce((s, p) => s + p[1], 0) / n;
  let dx = x - cx, dz = z - cz; if (!dx && !dz) dx = 1; const L = Math.hypot(dx, dz); dx /= L; dz /= L;
  const px = -dz, pz = dx;   // across the march
  if (form === 'column') {
    return from.map((p, i) => ({ i, d: Math.hypot(p[0] - x, p[1] - z) })).sort((a, b) => a.d - b.d).map((o, rank) => ({ i: o.i, x, z, rank }));
  }
  // Use the direction of travel, not selection order. A short move may put the
  // click behind the leading squad, which should still lead a file.
  const order = from.map(([a,b],i) => ({ i, side: a*px + b*pz, front: a*dx + b*dz }));
  const across = (a,b) => a.side - b.side || b.front - a.front;
  const forward = (a,b) => b.front - a.front || a.side - b.side;
  const width = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / width);
  order.sort(form === 'file' || form === 'box' ? forward : across);
  if (form === 'box') {
    for (let k = 0; k < n; k += width) {
      const row = order.slice(k, k + width).sort(across);
      order.splice(k, row.length, ...row);
    }
  }
  const slots = order.map((o, k) => {
      let side = (k - (n - 1) / 2) * 4, ahead = 0;
      if (form === 'file') {
        side = 0;
        ahead = ((n - 1) / 2 - k) * 5;
      } else if (form === 'wedge') {
        ahead = n === 2 ? (k ? -2 : 2) : Math.floor(n * n / 4) * 4 / n - Math.abs(side);
      } else if (form === 'box') {
        const row = Math.floor(k / width), count = Math.min(width, n - row * width);
        side = (k % width - (count - 1) / 2) * 5;
        // Center by squad count, including a partially filled back row.
        ahead = ((rows - 1) * (1 - rows * width / (2 * n)) - row) * 5;
      }
      return { i: o.i, x: x + px * side + dx * ahead, z: z + pz * side + dz * ahead, rank: 0 };
    });
  // A pair of crossing paths gets shorter if the two squads exchange slots.
  // Bound the work for army-wide orders. Run only when an order is issued.
  const dist = (i, p) => Math.hypot(from[i][0] - p.x, from[i][1] - p.z);
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (let i = 0; i < n; i++) for (let j = i+1; j < n; j++) {
      const a = slots[i], b = slots[j];
      if (dist(a.i,b) + dist(b.i,a) + .001 >= dist(a.i,a) + dist(b.i,b)) continue;
      [a.i,b.i] = [b.i,a.i];
      changed = true;
    }
    if (!changed) break;
  }
  return slots;
}

// a drawn line (ground points from where the drag began) made into waypoints: Ramer–Douglas–Peucker at 1.5 m, then no
// two closer than 4 m (the end always kept, and the corner before it unless within 1.5 m), at most 12. The start is where the squad already is: it is not returned.
export function simplify(pts) {
  if (pts.length < 2) return [];
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const rdp = (a, b) => {
    const [ax, az] = pts[a], [bx, bz] = pts[b], L = Math.hypot(bx - ax, bz - az) || 1e-9;
    let far = -1, fd = 1.5;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((bx - ax) * (az - pts[i][1]) - (ax - pts[i][0]) * (bz - az)) / L; if (d > fd) { fd = d; far = i; } }
    if (far > 0) { keep[far] = 1; rdp(a, far); rdp(far, b); }
  };
  rdp(0, pts.length - 1);
  const out = []; let px = pts[0][0], pz = pts[0][1];
  for (let i = 1; i < pts.length; i++) if (keep[i]) {
    const [x, z] = pts[i], last = i === pts.length - 1;
    if (Math.hypot(x - px, z - pz) >= 4) { out.push([x, z]); px = x; pz = z; }
    else if (last) { if (out.length && Math.hypot(x - px, z - pz) < 1.5) out.pop(); out.push([x, z]); }   // the end stays; a corner goes only if the end is on it
  }
  return out.length > 12 ? [...out.slice(0, 11), out.at(-1)] : out;
}
