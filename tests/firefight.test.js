// Firefights, measured: two rifle squads with no orders meet across open ground. They should stop at fighting range
// and trade fire from cover (not walk into each other), keep their marks, stay together as squads, and still settle it.
const PROBE = async (page, map, sec, routes = false) => page.evaluate(async ([map, sec, routes]) => {
  const A = RTS.actions, U = await import('./js/rts/units.js');
  const T = await import('./js/rts/tactics.js'), R = await import('./js/rts/routes.js');
  // Reproduce each scenario independently. Keep the tick loop synchronous so browser frames cannot add steps.
  const random = Math.random;
  let q = 99 + map + Number(routes);
  Math.random = () => {
    q = q + 0x6D2B79F5 | 0;
    let x = Math.imul(q ^ q >>> 15, 1 | q);
    x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x;
    return ((x ^ x >>> 14) >>> 0) / 4294967296;
  };
  if (RTS.G.phase !== 'setup') A.edit(); A.setMode(0); A.setMap(map); A.setCond(0); A.clearSide(0); A.clearSide(1);
  RTS.place('rifle', 0, 20, 50); RTS.place('rifle', 1, 76, 50);
  if (routes) { RTS.G.placements[0].route = [[80, 50]]; RTS.G.placements[1].route = [[16, 50]]; }   // both sent through the other
  A.fight(); RTS.cam.director = false;
  const men = RTS.units.filter(u => u.type === 'rifle'), dt = 1 / 30;
  let why = null, nn = 0, nnN = 0, contact = -1, closest = 1e9, still = 0, fighting = 0, switches = 0, spread = 0, spreadN = 0, t = 0;
  const shotD = [], last = new Map(), seen = new Set();
  for (; t < sec; t += dt) {
    RTS.tick(dt, 1);
    for (const s of U.shots) if (s.src && s.kind === 'bullet' && !seen.has(s)) { seen.add(s); const e = s.src.tgt; if (e) shotD.push(Math.hypot(e.x - s.src.x, e.z - s.src.z)); }
    const live = men.filter(u => u.alive), b = live.filter(u => !u.team), r = live.filter(u => u.team);
    if (!b.length || !r.length) break;
    let dmin = 1e9, pair = null; for (const p of b) for (const q of r) { if (!(p.tgt === q && p.los || q.tgt === p && q.los)) continue; const d = Math.hypot(p.x - q.x, p.z - q.z); if (d < dmin) { dmin = d; pair = [p, q]; } }   // men in sight of each other: across a wall is not charging
    if (contact < 0 && live.some(u => u.tgt && u.los && u.tgt.kind === 'inf')) contact = t;
    // (a side down to its last man is broken: the end of it is not judged)
    if (contact >= 0 && dmin < closest && b.length > 1 && r.length > 1) { closest = dmin; why = { t: +t.toFixed(1), at: pair.map(u => [+u.x.toFixed(1), +u.z.toFixed(1), T.actOf(u.grp), R.planOf(u)?.mode || '-', u.goal ? 'G' : '', u.cv ? (u.inCover ? 'C' : 'c') : '', u.pinned ? 'P' : '', u.tgt ? (u.los ? 'L' : 'l') : '-', u.slot ? 'W' : '', u.flee ? 'F' : ''].join(',')) }; }
    for (const u of live) {
      const k = last.get(u); if (k !== undefined && u.tgt && k && u.tgt !== k && k.alive) switches++; if (u.tgt) last.set(u, u.tgt);
      if (u.tgt && u.los && Math.hypot(u.tgt.x - u.x, u.tgt.z - u.z) <= u.T.range) { fighting++; if (u.moving < .2) still++; }
    }
    if (contact >= 0 && (Math.round(t / dt) % 15 === 0)) for (const s of [b, r]) if (s.length > 1) for (const u of s) { nn += Math.min(...s.filter(o => o !== u).map(o => Math.hypot(o.x - u.x, o.z - u.z))); nnN++; }
    if (contact < 0 && (Math.round(t / dt) % 15 === 0)) for (const s of [b, r]) {
      const cx = s.reduce((a, u) => a + u.x, 0) / s.length, cz = s.reduce((a, u) => a + u.z, 0) / s.length;
      spread += Math.max(...s.map(u => Math.hypot(u.x - cx, u.z - cz))); spreadN++;
    }
  }
  Math.random = random;
  shotD.sort((a, b) => a - b);
  const alive = [0, 1].map(k => men.filter(u => u.alive && u.team === k).length);
  return { map, why, contact: +contact.toFixed(1), closest: +closest.toFixed(1), shotMed: +(shotD[shotD.length >> 1] || 0).toFixed(1), shots: shotD.length,
    still: +(still / Math.max(1, fighting)).toFixed(2), switchesPerMin: +(switches / Math.max(1, men.length) / (t / 60)).toFixed(1),
    spread: +(spread / Math.max(1, spreadN)).toFixed(1), nn: +(nn / Math.max(1, nnN)).toFixed(1), t: +t.toFixed(1), alive };
}, [map, sec, routes]);

module.exports = async (page, t) => {
  for (let [map, routes] of [[2, false], [0, false], [2, true], [0, true]]) {
    const r = await PROBE(page, map, 120, routes); t.log(JSON.stringify(r)); map += routes ? ', routes' : '';
    // noCharging: after contact, while both sides have two men or more, no man comes within 5 m of an enemy he can see
    // (squads hold at their range, and an assault on pinned men stops about 10 m off); the share of fighting time men stand is shown, not judged: bounding and
    // flanking are movement on purpose (Task 4)
    t.ok(r.closest >= 5, `noCharging (map ${map}): closest ${r.closest} m after contact, ${Math.round(r.still * 100)}% of fighting time standing`);
    // fightsAtRange: half the rounds go at marks 15 m or more away (12 m for squads ordered to march through each other)
    t.ok(r.shotMed >= (routes ? 12 : 15), `fightsAtRange (map ${map}): median ${r.shotMed} m over ${r.shots} rounds`);
    // keepsMarks: fewer than 8 changes of mark a man a minute, one in 7.5 s (a mark that died doesn't count; squads that
    // bound, press and walk in to reach lose and find their marks as they move; the flicker was 100 and more)
    t.ok(r.switchesPerMin < 8, `keepsMarks (map ${map}): ${r.switchesPerMin} switches a man a minute`);
    // squadsTogether: on the way in, no man is more than 7 m from his squad's middle, on average
    t.ok(r.spread <= 7, `squadsTogether (map ${map}): ${r.spread} m`);
    // spacedOut: in a fight, a man's nearest squadmate is 2 m off or more, on average (one grenade, one man)
    t.ok(r.nn >= 2, `spacedOut (map ${map}): ${r.nn} m to the nearest squadmate`);
    // settles: two squads under no order, one side is broken (down to its last man) inside two minutes. (Squads sent along routes hold the
    // points they were given, as ordered; a stand-off there is for the player to break: shown, not judged)
    if (routes) t.log(`settles (map ${map}, shown): ${r.t} s, left ${r.alive}`);
    else t.ok(r.alive[0] <= 1 || r.alive[1] <= 1 || r.t < 120, `settles (map ${map}): ${r.t} s, left ${r.alive}`);   // broken: one man of six left, or none
  }
};
