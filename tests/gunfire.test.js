// Gunfire like a firefight: a rifleman fires a clip of 8 and reloads; slow aimed rounds at range, quick ones close in;
// a squad that has lost its line on a man it has just seen keeps his head down by firing on the spot; one round in
// four is a tracer; a round that misses kicks up dust where it strikes.
module.exports = async (page, t) => {
  const fresh = (squads, map) => page.evaluate(async ([squads, map]) => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMode(0); A.setMap(map); A.setCond(0); A.clearSide(0); A.clearSide(1);
    for (const [type, team, x, z, route] of squads) { if (!RTS.place(type, team, x, z)) throw new Error('cannot place ' + [type, x, z]); if (route) RTS.G.placements.at(-1).route = route; }
    A.fight(); RTS.cam.director = false; return RTS.G.placements.map(p => p.grp);
  }, [squads, map]);

  // a blue rifleman at x 20 in the clear lane z 50.5 (Village: open from x 47 west), a red man d m east of him; both
  // unkillable, red not firing, no one throwing; the rest out of the way. Returns blue's rounds over 20 s
  const DUEL = `async (g, d) => {
    const U = await import('./js/rts/units.js'), Tc = await import('./js/rts/tactics.js');
    const blue = RTS.units.filter(u => u.grp === g[0]), reds = RTS.units.filter(u => u.grp === g[1]), u = blue[0], r = reds[0];
    const place = () => {
      blue.forEach((m, i) => { if (i) { m.x = 19 - i; m.z = 50.5; m.cd = 99; } m.hp = 1e9; m.sup = 0; m.pinned = false; });   // his squad right behind him
      reds.forEach((e, i) => { if (i) { e.x = 90; e.z = 6 + i; } e.hp = 1e9; e.cd = 99; });
      u.x = 20; u.z = 50.5; r.x = 20 + d; r.z = 50.5; u.cv = null; r.cv = null;
      for (const q of [Tc.squadOf(g[0]), Tc.squadOf(g[1])]) if (q) q.nades = 0;
    };
    const seen = new WeakSet(), rounds = [];
    for (let k = 0; k < 20 * 30; k++) {
      place(); RTS.tick(1 / 30, 1);
      for (const s of U.shots) if (!seen.has(s)) { seen.add(s); if (s.src === u) rounds.push([Tc.tacticsClock(), !!s.tracer]); }
    }
    return rounds;
  }`;
  const gaps = rs => rs.slice(1).map((r, i) => r[0] - rs[i][0]);

  // clipsAndReloads and fireRhythm at 22 m: 8 rounds 0.42-0.56 s apart, then a pause of 2 s or more
  let g = await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86, [[88, 86]]]], 0);
  const far = await page.evaluate(async ([g, D]) => eval(D)(g, 22), [g, DUEL]);
  const fg = gaps(far), long = fg.map((x, i) => x >= 2 ? i : -1).filter(i => i >= 0), inClip = fg.filter(x => x < 2);
  t.ok(far.length >= 10 && long.length >= 1 && long[0] === 7 && long.every((x, i) => !i || x - long[i - 1] === 8),
    `clipsAndReloads: ${far.length} rounds in 20 s, pauses of 2 s+ after rounds ${long.map(i => i + 1)} (${fg.map(x => x.toFixed(1)).join(' ')})`);
  t.ok(inClip.length && Math.min(...inClip) >= .4 && Math.max(...inClip) <= .57 && far.length >= 27, `fireRhythm (22 m): rounds in a clip ${Math.min(...inClip).toFixed(2)}-${Math.max(...inClip).toFixed(2)} s apart`);

  // fireRhythm close in: at 9 m the rounds in a clip come 0.4 s apart or quicker (the median)
  g = await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86, [[88, 86]]]], 0);
  const near = await page.evaluate(async ([g, D]) => eval(D)(g, 9), [g, DUEL]);
  const ng = gaps(near).filter(x => x < 2).sort((a, b) => a - b), med = ng[ng.length >> 1];
  t.ok(ng.length >= 6 && med <= .26, `fireRhythm (9 m): ${near.length} rounds in 20 s, median ${med?.toFixed(2)} s apart in a clip`);

  // tracersAndStrikes: every 4th of his rounds is a tracer; ten rounds into the ground raise ten puffs of dust
  const tr = far.map(r => r[1]), every4 = tr.every((x, i) => x === (i % 4 === 3));
  const dust = await page.evaluate(async () => {
    const U = await import('./js/rts/units.js'), d0 = U.stats.dust;
    for (let k = 0; k < 10; k++) { U.shots.length = 0; U.__test.fire('bullet', 0, 30, 1.4, 50.5 + k * .1, 40, -1, 50.5 + k * .1, 0, null); for (let s = 0; s < 60 && U.shots.length; s++) U.__test.stepShots(1 / 60); }
    return U.stats.dust - d0;
  });
  t.ok(every4 && dust === 10, `tracersAndStrikes: tracers ${tr.map(x => x ? 'T' : '.').join('')}; ${dust} puffs from 10 rounds into the ground`);

  // suppressesLastSeen: a blue squad holding in the open lane 18 m off sees a red man; a wall goes up in front of him
  // (four voxels of concrete, so the rounds do not chip through it in the 6 s) and he steps behind it. For the next 6 s blue keeps firing on where he was, his meter rises, and after the first
  // second none of them has a line on him
  g = await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86, [[88, 86]]]], 0);
  const ls = await page.evaluate(async g => {
    const U = await import('./js/rts/units.js'), Tc = await import('./js/rts/tactics.js'), { W, idx } = await import('./js/world.js'), { CONC, VS } = await import('./js/constants.js');
    const blue = RTS.units.filter(u => u.grp === g[0]), reds = RTS.units.filter(u => u.grp === g[1]), r = reds[0];
    const at = blue.map((u, i) => [22 - (i % 2) * 1.5, 49.4 + i * .45]);
    const hold = () => {
      for (const q of [Tc.squadOf(g[0]), Tc.squadOf(g[1])]) if (q) q.nades = 0;
      blue.forEach((u, i) => { u.x = at[i][0]; u.z = at[i][1]; u.cv = null; u.hp = 1e9; });   // where they stand, none off to cover
      reds.forEach((e, i) => { e.cd = 99; e.hp = 1e9; if (i) { e.x = 90 + i * .5; e.z = 6; } }); r.cv = null;
    };
    let seenT = -1;
    for (let k = 0; k < 6 * 30 && seenT < 0; k++) { hold(); r.x = 40; r.z = 50.5; RTS.tick(1 / 30, 1); if (blue.some(u => u.tgt === r && u.los)) seenT = k; }
    if (seenT < 0) return { unseen: true };
    for (let x = 40.4; x < 41.2; x += VS) for (let z = 48.9; z < 52.1; z += VS) for (let y = 0; y < 2.8; y += VS) W.mat[idx(Math.floor(x / VS), Math.floor(y / VS), Math.floor(z / VS))] = CONC;
    const seen = new WeakSet(); let rounds = 0, sup = 0, los = 0; r.sup = 0;
    for (let k = 0; k < 6 * 30; k++) {
      hold(); r.x = 41.5; r.z = 50.5; r.pinned = false; RTS.tick(1 / 30, 1);
      for (const s of U.shots) if (!seen.has(s)) { seen.add(s); if (s.team === 0) rounds++; }
      if (k >= 30 && blue.some(u => u.tgt === r && u.los)) los++;   // (a man's line is looked at again every 0.3-0.55 s)
      sup = Math.max(sup, r.sup);
    }
    return { rounds, sup: +sup.toFixed(2), losFrames: los };
  }, g);
  t.ok(ls.rounds >= 4 && ls.sup > .1 && !ls.losFrames, `suppressesLastSeen: ${JSON.stringify(ls)}`);

  // feelsStrikesOnCover: a round that strikes the wall a man crouches behind, 1.1 m in front of him, keeps his head
  // down however the frame falls (rounds fired from 20 to 25 m off, a frame of 1/30 s, straight at him)
  g = await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86, [[88, 86]]]], 0);
  const sc = await page.evaluate(async g => {
    const U = await import('./js/rts/units.js'), { W, idx } = await import('./js/world.js'), { CONC, VS } = await import('./js/constants.js');
    const u = RTS.units.find(m => m.grp === g[0]), r = RTS.units.find(m => m.grp === g[1]);
    r.x = 41.5; r.z = 50.5; r.hp = 1e9;
    const missed = [];
    for (let ox = 15; ox < 20; ox += .25) {
      for (let x = 40.4; x < 41.2; x += VS) for (let z = 49.5; z < 51.5; z += VS) for (let y = 0; y < 2.8; y += VS) W.mat[idx(Math.floor(x / VS), Math.floor(y / VS), Math.floor(z / VS))] = CONC;
      r.sup = 0; U.shots.length = 0;
      U.__test.fire('bullet', 0, ox, 1.3, 50.5, 41.5, 1.1, 50.5, 0, u);
      for (let k = 0; k < 10 && U.shots.length; k++) U.__test.stepShots(1 / 30);
      if (!(r.sup > 0)) missed.push(ox);
    }
    return missed;
  }, g);
  t.ok(!sc.length, `feelsStrikesOnCover: rounds into his wall from x ${sc.join(', ') || '(none)'} went unfelt`);
};
