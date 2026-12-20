// ───────────────────────── cover: a hedge, a low wall or a heap of rubble between a man and the enemy he is fighting
import { NC } from './config.js';
import { clear } from './spots.js';
import { canWalk, cellOf, shieldMask } from './nav.js';

const claims = new Int32Array(NC * NC);   // the id of the man holding each cell, so two never share one

// Standing reference for picking a spot. The same simulated offset drives pose and collision.
export function stepDuck(u, dt) {
  const safe = u.inCover && u.cv && !u.cv.fall && !u.slot && !u.planting && !u.flee;
  const down = safe && u.cd > .19 + (u.id % 5) * .014;
  const offset = down ? (u.cv.shield >= .75 ? .36 : .15) : 0;
  const prev = u.duck || 0;
  u.duck = prev + Math.max(-dt * 4, Math.min(dt * 4, offset - prev));
}

export function poseFor() { return { eye: 1.5, aim: 1.2, crouch: false }; }

// a standing man's cover at (x, z) against fire from (tx, tz): shield, the share of him hidden (shins, hips, chest,
// head: 0, .25 … 1), and over, whether he can still see and fire over it
const bits = m => (m & 1) + (m >> 1 & 1) + (m >> 2 & 1) + (m >> 3 & 1);
export function coverAt(x, z, tx, tz) { const m = shieldMask(x, z, tx, tz); return { shield: bits(m) / 4, over: !(m & 16) }; }

// cover near him against (tx, tz): a free cell within R m that hides some of him (a hedge or a crater's rim his shins,
// a garden wall his hips too, a house all of him). Fighting (safe false) it must let him fire over it, and the nearest
// wins, the better shield breaking near-ties; pinned (safe true) the best shield wins, the nearer on a tie.
// { x, z, shield, over } or null
export function findCover(u, tx, tz, R = 4, safe = false) {
  const anchor = u.plan?.mode === 'hold' && u.plan.pts.at(-1);
  const cx = Math.floor(u.x), cz = Math.floor(u.z); let best = null, bs = -1e9;
  for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
    const x = cx + dx + .5, z = cz + dz + .5, d = Math.hypot(x - u.x, z - u.z);
    if (d > R + .5 || x < 0 || z < 0 || x >= NC || z >= NC || !canWalk(x, z)) continue;
    if (anchor && Math.hypot(x - anchor[0], z - anchor[1]) > 5) continue;
    const c = claims[cellOf(x, z)]; if (c && c !== u.id) continue;
    if (spaced(u, x, z)) continue;   // a squadmate's cover next door: a man to each two metres
    const fd = Math.hypot(x - tx, z - tz); if (fd < 9 && fd < Math.hypot(u.x - tx, u.z - tz) + .5) continue;   // not in at him: never to 9 m of him, nearer than he is
    const k = coverAt(x, z, tx, tz); if (k.shield < .25 || !safe && !k.over) continue;
    const s = safe ? k.shield * 10 - d : -d + k.shield * .5;
    // A quick sidestep must be reachable without routing around the obstacle.
    if (s > bs && clear(u.x, u.z, x, z)) { bs = s; best = { x, z, ...k }; }
  }
  return best;
}
const spaced = (u, x, z) => { for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const c = claims[cellOf(x + a, z + b)]; if (c && c !== u.id) return true; } return false; };
export function claimCell(u, x, z) { releaseCell(u); const k = cellOf(x, z); claims[k] = u.id; u.claimK = k; }
export function releaseCell(u) { if (u.claimK != null && claims[u.claimK] === u.id) claims[u.claimK] = 0; u.claimK = null; }
export function clearClaims() { claims.fill(0); }
