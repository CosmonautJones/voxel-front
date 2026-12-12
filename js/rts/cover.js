// ───────────────────────── cover: a hedge, a low wall or a heap of rubble between a man and the enemy he is fighting
import { NC } from './config.js';
import { coverToward, canWalk, cellOf } from './nav.js';

const claims = new Int32Array(NC * NC);   // the id of the man holding each cell, so two never share one

// how a man stands behind cover: on his feet, always (the wall in front of him stops what it stops)
export function poseFor() { return { eye: 1.5, aim: 1.2, crouch: false }; }

// the nearest free cell within 4 m with cover toward (tx, tz); ties go to the lower cover, which is easier to fire over
export function findCover(u, tx, tz) {
  const cx = Math.floor(u.x), cz = Math.floor(u.z); let best = null, bd = 1e9, bt = 9;
  for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    const x = cx + dx + .5, z = cz + dz + .5;
    if (x < 0 || z < 0 || x >= NC || z >= NC || !canWalk(x, z)) continue;
    const c = claims[cellOf(x, z)]; if (c && c !== u.id) continue;
    const top = coverToward(x, z, tx, tz); if (top < .5) continue;
    const d = Math.hypot(x - u.x, z - u.z);
    if (d < bd - 1e-6 || Math.abs(d - bd) < 1e-6 && top < bt) { bd = d; bt = top; best = { x, z, top }; }
  }
  return best;
}
export function claimCell(u, x, z) { releaseCell(u); const k = cellOf(x, z); claims[k] = u.id; u.claimK = k; }
export function releaseCell(u) { if (u.claimK != null && claims[u.claimK] === u.id) claims[u.claimK] = 0; u.claimK = null; }
export function clearClaims() { claims.fill(0); }
