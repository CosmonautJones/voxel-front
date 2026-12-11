// Voxel Front — waves: a mission's red reinforcements, on a timetable. Each wave is warned three seconds ahead (a message
// and a marker where it will come in), then its squads come in at the east edge of the map in their lane and make for
// their target: 'hunt' (no route: they hunt), [x, z], { point: i } (a capture point) or { zone: 0 } (blue's ground).
export const LANES = { n: 18, mid: 48, s: 78 };
export const EDGE_X = 93;   // where they come in: the east edge, 3 m in
const WARN = 3;
export const wv = { list: [], t: 0 };

export function startWaves(list) { wv.t = 0; wv.list = (list || []).map(w => ({ ...w, warned: false, done: false })); }
export function stopWaves() { wv.list = []; wv.t = 0; }
export const wavesLeft = () => wv.list.reduce((n, w) => n + (w.done ? 0 : 1), 0);

// api: { warn(w, x, z) — tell the player; spawn(w, x, z) — bring the wave in at the lane's mouth }
export function stepWaves(dt, api) {
  wv.t += dt;
  for (const w of wv.list) {
    const z = LANES[w.lane] ?? LANES.mid;
    if (!w.warned && wv.t >= w.t - WARN) { w.warned = true; api.warn(w, EDGE_X, z); }
    if (!w.done && wv.t >= w.t) { w.done = true; api.spawn(w, EDGE_X, z); }
  }
}

// the spots a squad may come in at, nearest the lane's mouth first: inward from the edge and along it, 1.6 m apart
export const MOUTH = (() => {
  const out = [];
  for (let k = 0; k <= 8; k++) for (let s = -8; s <= 8; s++) out.push([-k * 1.6, s * 1.6, Math.hypot(k * 1.6, s * 1.6)]);
  return out.sort((a, b) => a[2] - b[2]);
})();
