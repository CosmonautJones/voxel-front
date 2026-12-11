// ───────────────────────── spots: where each man of a squad stands at its last point in the open, laid out across
// the last leg. The march (routes.js) walks the men to them and the plan draws them as dots (routedraw.js), so the
// dots show where the men really go.
import { TYPES } from './config.js';
import { canWalk } from './nav.js';

// [across, metres apart, ranks deep, metres between ranks]; a tank or a howitzer stands at the point
const LAY = { rifle: [3, 1.6, 2, 1.5], rocket: [3, 1.8, 1, 0], engineer: [3, 1.8, 1, 0], sniper: [2, 2, 1, 0] };

// one [x, z] per man of a full squad at (x, z), the last leg running (dx, dz)
export function spotsFor(type, x, z, dx, dz) {
  const lay = LAY[type]; if (!lay) return [[x, z]];
  let L = Math.hypot(dx, dz); if (L < 1e-6) { dx = 1; dz = 0; L = 1; }
  dx /= L; dz /= L;
  const [across, gap, deep, step] = lay, px = -dz, pz = dx, out = [];
  for (let r = 0; r < deep; r++) for (let i = 0; i < across; i++) {
    const a = (i - (across - 1) / 2) * gap, d = ((deep - 1) / 2 - r) * step;   // the first rank ahead of the point
    out.push(fit(x + px * a + dx * d, z + pz * a + dz * d, x, z));
  }
  return out.slice(0, TYPES[type].squad);
}

// a spot must be walkable and reachable in a straight line from the point (the men walk to it straight); one that is
// not moves to the nearest such cell centre within 2 m, or else to the point
const clear = (x, z, sx, sz) => { const L = Math.hypot(sx - x, sz - z); for (let d = 0; d < L; d += .2) if (!canWalk(x + (sx - x) * d / L, z + (sz - z) * d / L)) return false; return canWalk(sx, sz); };
function fit(sx, sz, x, z) {
  if (clear(x, z, sx, sz)) return [sx, sz];
  let best = null, bd = 2.01;
  for (let cz = Math.floor(sz) - 2; cz <= Math.floor(sz) + 2; cz++) for (let cx = Math.floor(sx) - 2; cx <= Math.floor(sx) + 2; cx++) {
    const mx = cx + .5, mz = cz + .5, d = Math.hypot(mx - sx, mz - sz);
    if (d < bd && clear(x, z, mx, mz)) { bd = d; best = [mx, mz]; }
  }
  return best || [x, z];
}

// the spots of a placement whose route ends in the open (not in a building, not at a charge); null otherwise
export function lastSpots(p, from = [p.x, p.z]) {
  const r = p.route; if (!r || !r.length || (p.occ ?? -1) >= 0 || p.breach && p.breach.i === r.length - 1) return null;
  if (TYPES[p.type].kind !== 'inf') return null;
  const q = r.at(-1), f = r.length > 1 ? r.at(-2) : from;
  return spotsFor(p.type, q[0], q[1], q[0] - f[0], q[1] - f[1]);
}
