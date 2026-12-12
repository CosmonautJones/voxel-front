// ───────────────────────── a man's body as rounds see it: a capsule around the toy soldier as he is drawn (0.42 m
// across the chest, 0.7 m with his arms, 1.68 m to the crown), lowered while ducking. Vehicles and guns keep their own
// boxes in units.js.
export const BODY_R = .27, BODY_A = BODY_R, BODY_B = 1.68 - BODY_R;   // radius, and the axis from ankle to crown
// the heights a shooter tries, best first: chest, head, belly, legs
export const AIM_YS = [1.2, 1.5, .85, .45];

// the shortest distance between segments p0-p1 and q0-q1, and where along p it is (0..1)
export function segSeg(p0x, p0y, p0z, p1x, p1y, p1z, q0x, q0y, q0z, q1x, q1y, q1z) {
  const ux = p1x - p0x, uy = p1y - p0y, uz = p1z - p0z, vx = q1x - q0x, vy = q1y - q0y, vz = q1z - q0z, wx = p0x - q0x, wy = p0y - q0y, wz = p0z - q0z;
  const a = ux * ux + uy * uy + uz * uz, b = ux * vx + uy * vy + uz * vz, c = vx * vx + vy * vy + vz * vz, d = ux * wx + uy * wy + uz * wz, e = vx * wx + vy * wy + vz * wz;
  const D = a * c - b * b; let s, t;
  if (D < 1e-9) { s = 0; t = c > 1e-9 ? e / c : 0; }
  else { s = (b * e - c * d) / D; t = (a * e - b * d) / D; }
  s = s < 0 ? 0 : s > 1 ? 1 : s;
  t = c > 1e-9 ? (b * s + e) / c : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  s = a > 1e-9 ? (b * t - d) / a : 0; s = s < 0 ? 0 : s > 1 ? 1 : s;
  const dx = wx + ux * s - vx * t, dy = wy + uy * s - vy * t, dz = wz + uz * s - vz * t;
  return [Math.hypot(dx, dy, dz), s, t];
}

// does the segment pass through the man standing at (x, y, z)? [along the segment 0..1, height on him] or null
export function hitsBody(x, y, z, x0, y0, z0, x1, y1, z1, duck = 0) {
  const [d, s, t] = segSeg(x0, y0, z0, x1, y1, z1, x, y + BODY_A, z, x, y + BODY_B - duck, z);
  return d < BODY_R ? [s, BODY_A + (BODY_B - duck - BODY_A) * t] : null;
}

// would a round from (x0, y0, z0) to (x1, y1, z1) pass within 0.5 m of a friend in the first 90% of its way?
export function friendInLine(list, self, x0, y0, z0, x1, y1, z1) {
  const sx = x1 - x0, sz = z1 - z0, L2 = sx * sx + sz * sz || 1e-6;
  for (const o of list) {
    if (o === self || !o.alive || o.team !== self.team) continue;
    const ex = o.x - x0, ez = o.z - z0; let t = (ex * sx + ez * sz) / L2; if (t <= 0 || t >= .9) continue;
    const px = ex - sx * t, pz = ez - sz * t, r = o.kind === 'inf' ? .5 : o.T.r + .3;
    if (px * px + pz * pz < r * r) return true;
  }
  return false;
}
