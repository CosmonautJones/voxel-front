// ───────────────────────── the front line (display only: nothing in the simulation reads it)
// A line on the ground where the two sides' foremost troops meet, each side's ground tinted behind it. Each side's
// distance to its nearest man is spread over a grid in two sweeps; the line is where the two distances are equal.

const REACH = 14;       // metres either side of the line over which the tint comes up to full
const NEAR0 = 28, NEAR1 = 48;   // the drawing fades out where both sides are further away than this (full at NEAR0, gone at NEAR1)
const PAIR = 8;         // a man counts only with a living teammate this close, so a lone straggler draws no island

let dB = null, dR = null, cnt = null, size = 0;

// Each cell's distance to the nearest seeded cell, by a forward and a backward pass over its 8 neighbours.
function sweep(d, N, D1, D2) {
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i; let v = d[k];
    if (i > 0) v = Math.min(v, d[k - 1] + D1);
    if (j > 0) { v = Math.min(v, d[k - N] + D1); if (i > 0) v = Math.min(v, d[k - N - 1] + D2); if (i < N - 1) v = Math.min(v, d[k - N + 1] + D2); }
    d[k] = v;
  }
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) {
    const k = j * N + i; let v = d[k];
    if (i < N - 1) v = Math.min(v, d[k + 1] + D1);
    if (j < N - 1) { v = Math.min(v, d[k + N] + D1); if (i < N - 1) v = Math.min(v, d[k + N + 1] + D2); if (i > 0) v = Math.min(v, d[k + N - 1] + D2); }
    d[k] = v;
  }
}

// men: [{x, z, team, alive}]; out: N*N*2 floats, per cell (row = z) the side score (+1 blue's ground … −1 red's) and
// how near the fight is (1 … 0). Returns how many men counted.
export function measureField(men, N, cell, out) {
  const n = N * N;
  if (size !== n) { dB = new Float32Array(n); dR = new Float32Array(n); cnt = new Uint16Array(n * 2); size = n; }
  const ci = v => Math.min(N - 1, Math.max(0, v / cell | 0));
  cnt.fill(0);
  for (const u of men) if (u.alive) cnt[(ci(u.z) * N + ci(u.x)) * 2 + (u.team ? 1 : 0)]++;
  // a man is paired when his side has another man in the cells within PAIR metres
  const r = Math.ceil(PAIR / cell), paired = u => {
    const i0 = ci(u.x), j0 = ci(u.z), t = u.team ? 1 : 0; let c = 0;
    for (let j = Math.max(0, j0 - r); j <= Math.min(N - 1, j0 + r); j++) for (let i = Math.max(0, i0 - r); i <= Math.min(N - 1, i0 + r); i++) if ((c += cnt[(j * N + i) * 2 + t]) > 1) return true;
    return false;
  };
  dB.fill(1e9); dR.fill(1e9);
  const pairs = [false, false], keep = [];
  for (const u of men) if (u.alive && paired(u)) { keep.push(u); pairs[u.team ? 1 : 0] = true; }
  for (const u of men) if (u.alive && !pairs[u.team ? 1 : 0]) keep.push(u);   // a side with no pairs left: every man of it counts
  for (const u of keep) (u.team ? dR : dB)[ci(u.z) * N + ci(u.x)] = 0;
  sweep(dB, N, cell, cell * Math.SQRT2); sweep(dR, N, cell, cell * Math.SQRT2);
  for (let k = 0; k < n; k++) {
    const b = dB[k], d = dR[k];
    out[k * 2] = b === d ? 0 : Math.max(-1, Math.min(1, (d - b) / REACH));
    out[k * 2 + 1] = 1 - Math.min(1, Math.max(0, (Math.max(b, d) - NEAR0) / (NEAR1 - NEAR0)));
  }
  return keep.length;
}
