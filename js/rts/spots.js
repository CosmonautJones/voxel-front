// ───────────────────────── spots: where each man of a squad stands at its last point in the open, laid out across
// the last leg. The route renderer shows the destination. The squad fans out automatically on arrival.
import { TYPES } from './config.js';
import { canWalk, canStep } from './nav.js';

// [across, metres apart, ranks deep, metres between ranks]; a tank or a howitzer stands at the point
const LAY = { rifle: [3, 1.6, 2, 1.5], rocket: [3, 1.8, 1, 0], engineer: [3, 1.8, 1, 0], sniper: [2, 2, 1, 0] };

// one [x, z] per man of a full squad at (x, z), the last leg running (dx, dz)
export function spotsFor(type, x, z, dx, dz) {
  const lay = LAY[type]; if (!lay) return [[x, z]];
  let L = Math.hypot(dx, dz); if (L < 1e-6) { dx = 1; dz = 0; L = 1; }
  dx /= L; dz /= L;
  // A click on a hedge should spread the squad on nearby grass, never on the blocked cell.
  if (!canWalk(x, z)) {
    let best = Infinity, bx = x, bz = z;
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const a = Math.floor(x) + i + .5, b = Math.floor(z) + j + .5;
      const score = Math.hypot(a-x,b-z) - .05 * ((a-x)*dx + (b-z)*dz);
      if (score < best && canWalk(a,b)) { best = score; bx = a; bz = b; }
    }
    x = bx; z = bz;
  }
  const [across, gap, deep, step] = lay, px = -dz, pz = dx, out = [];
  for (let r = 0; r < deep; r++) for (let i = 0; i < across; i++) {
    const a = (i - (across - 1) / 2) * gap, d = ((deep - 1) / 2 - r) * step;   // the first rank ahead of the point
    out.push(fit(x + px * a + dx * d, z + pz * a + dz * d, x, z, out, dx, dz));
  }
  return out.slice(0, TYPES[type].squad);
}

// a spot must be walkable and reachable in a straight line from the point (the men walk to it straight); one that is
// not moves to the nearest such cell centre within 4 m, or else to the point
export function clear(x,z,sx,sz) {
  const L=Math.hypot(sx-x,sz-z);
  let px=x, pz=z;
  for(let d=0;d<L;d+=.2) {
    const nx=x+(sx-x)*d/L, nz=z+(sz-z)*d/L;
    if(!canWalk(nx,nz) || !canStep(px,pz,nx,nz)) return false;
    px=nx; pz=nz;
  }
  return canWalk(sx,sz) && canStep(px,pz,sx,sz);
}
function fit(sx, sz, x, z, taken, dx, dz) {
  const room = (a,b) => taken.every(([tx,tz]) => Math.hypot(a-tx,b-tz) >= 1);
  if (clear(x, z, sx, sz) && room(sx, sz)) return [sx, sz];
  let best = null, bd = Infinity;
  for (let cz = Math.floor(sz) - 4; cz <= Math.floor(sz) + 4; cz++) for (let cx = Math.floor(sx) - 4; cx <= Math.floor(sx) + 4; cx++) {
    const mx = cx + .5, mz = cz + .5, d = Math.hypot(mx - sx, mz - sz);
    // Prefer filling forward instead of leaving the rear rank in a gap behind the order.
    const behind = Math.max(0, (x-mx)*dx + (z-mz)*dz - .75);
    const cost = d + .5 * Math.hypot(mx - x, mz - z) + 4 * behind;
    if (d <= 4 && cost < bd && room(mx,mz) && clear(x, z, mx, mz)) { bd = cost; best = [mx, mz]; }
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
