// Fire and movement: a squad that has lost its line bounds (half moves while half holds), and one outgunned and
// pinned falls back into cover. The squad brain picks these; each man then goes to his own point near the squad's.
// (Flanking and assaulting were tried and taken out: in whole fights they kept squads on the move through the
// firing, churning lines of sight and bringing men face to face. Kept simple, at the player's word.)
module.exports = async (page, t) => {
  const fresh = (squads, map) => page.evaluate(async ([squads, map]) => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMode(0); A.setMap(map); A.setCond(0); A.clearSide(0); A.clearSide(1);
    for (const [type, team, x, z, route] of squads) { if (!RTS.place(type, team, x, z)) throw new Error('cannot place ' + [type, x, z]); if (route) RTS.G.placements.at(-1).route = route; }
    A.fight(); RTS.cam.director = false; return RTS.G.placements.map(p => p.grp);
  }, [squads, map]);

  // boundsWhenBlind: the enemy was seen, then went behind a house; with no line for 5 s the squad moves to get one,
  // half at a time (never more than 4 of 6 on the move at once), and someone has a line on him again inside 14 s
  let g = await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86, [[88, 86]]]], 0);
  const bw = await page.evaluate(async g => {
    const S = await import('./js/rts/sites.js'), T = await import('./js/rts/tactics.js');
    const s = S.sites.find(s => !s.dead && s.x1 - s.x0 >= 6 && s.z1 - s.z0 >= 6 && s.x0 > 30 && s.x1 < 80), zm = (s.z0 + s.z1) / 2;
    const blue = RTS.units.filter(u => u.grp === g[0]), reds = RTS.units.filter(u => u.grp === g[1]), r = reds[0];
    reds.forEach((e, i) => { e.x = 90 + i * .5; e.z = 6; e.hp = 1e9; e.cd = 99; });
    const rx = s.x1 + 3, bx = s.x0 - 20;
    blue.forEach((u, i) => { u.x = bx - (i >> 1) * 2; u.z = zm - 2 + (i & 1) * 4; u.hp = 1e9; u.tgt = null; });
    r.x = rx; r.z = zm; T.sawEnemy(blue[0], r);
    let most = 0, line = -1; const x0 = blue.map(u => [u.x, u.z]);
    for (let k = 0; k < 14 * 30; k++) {
      reds.forEach((e, i) => { e.cd = 99; if (i) { e.x = 90 + i * .5; e.z = 6; } }); r.x = rx; r.z = zm;
      RTS.tick(1 / 30, 1);
      if (k > 30) most = Math.max(most, blue.filter(u => u.alive && u.moving > .5).length);   // from 1 s: they come in at a walk
      if (line < 0 && blue.some(u => u.tgt === r && u.los)) line = k / 30;
    }
    return { most, line: +line.toFixed(1), moved: +Math.max(...blue.map((u, i) => Math.hypot(u.x - x0[i][0], u.z - x0[i][1]))).toFixed(1), house: [s.x0, s.x1, s.z0, s.z1] };
  }, g);
  t.ok(bw.most <= 4 && bw.moved >= 3 && bw.line >= 0, `boundsWhenBlind: ${JSON.stringify(bw)}`);

  // fallsBack: two men against six at 18 m in the open, pinned: in 15 s they are 8 m or more further off, half of them
  // or more in cover (open farmland may have none free near the second man)
  g = await fresh([['rifle', 0, 14, 50], ['rifle', 1, 88, 86, [[88, 86]]]], 2);
  const fb = await page.evaluate(async g => {
    const U = await import('./js/rts/units.js'), C = await import('./js/rts/cover.js');
    const blue = RTS.units.filter(u => u.grp === g[0]), reds = RTS.units.filter(u => u.grp === g[1]);
    blue.slice(2).forEach(u => U.__test.kill(u)); const two = blue.slice(0, 2);
    two.forEach((u, i) => { u.x = 42; u.z = 48 + i * 4; u.hp = 1e9; });
    reds.forEach((e, i) => { e.x = 60; e.z = 45 + i * 2; e.hp = 1e9; });
    // Start the retreat clock with the documented pressure already present.
    // Without it, a late first hit could consume most of the 15 s window.
    for (const u of two) U.__test.suppress(u, 1, reds[2]);
    const d0 = 18; let pinnedT = 0;
    for (let k = 0; k < 15 * 30; k++) {
      reds.forEach((e, i) => { e.x = 60; e.z = 45 + i * 2; e.cv = null; e.inCover = false; });   // held in a line in the open, firing (a man making for cover he can never reach holds his fire)
      RTS.tick(1 / 30, 1); if (two.some(u => u.pinned)) pinnedT += 1 / 30;
    }
    const d = two.reduce((a, u) => a + Math.hypot(u.x - 60, u.z - 50), 0) / 2;
    const res = { gained: +(d - d0).toFixed(1), pinnedT: +pinnedT.toFixed(1), cover: two.map(u => +C.coverAt(u.x, u.z, 60, 50).shield.toFixed(2)) };
    // and then 10 s more of the same fire: a man who lies in cover stays down there (or shifts to the cover next to it)
    const at = two.map(u => C.coverAt(u.x, u.z, 60, 50).shield >= .25 ? [u.x, u.z] : null); let left = 0;
    for (let k = 0; k < 10 * 30; k++) {
      reds.forEach((e, i) => { e.x = 60; e.z = 45 + i * 2; e.cv = null; e.inCover = false; });
      RTS.tick(1 / 30, 1); two.forEach((u, i) => { if (at[i]) left = Math.max(left, Math.hypot(u.x - at[i][0], u.z - at[i][1])); });
    }
    return { ...res, inCover: at.filter(Boolean).length, left: +left.toFixed(1) };
  }, g);
  t.ok(fb.pinnedT > 0 && fb.gained >= 8 && fb.cover.filter(c => c >= .25).length * 2 >= fb.cover.length, `fallsBack: ${JSON.stringify(fb)}`);
  t.ok(fb.inCover && fb.left <= 3, `staysDownInCover: ${JSON.stringify(fb)}`);

  // closesToReach: two squads of six that see each other 26 m apart in the open (just past rifle reach, inside the
  // distance a squad holds at) walk in to reach and trade fire: 50 rounds or more between them in 15 s (twelve men in reach fire about 90; the
  // side fired on first is pinned and fires less), not a stare-down
  g = await fresh([['rifle', 0, 14, 50], ['rifle', 1, 88, 86]], 2);   // both under no order
  const cr = await page.evaluate(async g => {
    const U = await import('./js/rts/units.js'), Tc = await import('./js/rts/tactics.js'); Tc.tacticsOpts.nades = false;
    const blue = RTS.units.filter(u => u.grp === g[0]), reds = RTS.units.filter(u => u.grp === g[1]);
    blue.forEach((u, i) => { u.x = 37; u.z = 45 + i * 2; u.hp = 1e9; }); reds.forEach((e, i) => { e.x = 63; e.z = 45 + i * 2; e.hp = 1e9; });
    const seen = new Set(), rounds = [0, 0];
    for (let k = 0; k < 15 * 30; k++) {
      RTS.tick(1 / 30, 1); [...blue, ...reds].forEach(u => { u.hp = 1e9; });
      for (const s of U.shots) if (s.kind === 'bullet' && !seen.has(s)) { seen.add(s); rounds[s.team]++; }
    }
    Tc.tacticsOpts.nades = true;
    return { rounds, gap: +(reds.reduce((a, u) => a + u.x, 0) / 6 - blue.reduce((a, u) => a + u.x, 0) / 6).toFixed(1) };
  }, g);
  t.ok(cr.rounds[0] + cr.rounds[1] >= 50, `closesToReach: ${JSON.stringify(cr)}`);

  // pressesWhenStronger: six men against two, and five against three, at 20 m in the open (none of them pinned, the reds
  // not firing): in 20 s the stronger squad has closed to 13 m or less, by halves, finishing it instead of trading
  // rounds at its usual 18 m (a squad half as strong again as the enemy it knows of presses)
  for (const [nb, nr] of [[6, 2], [5, 3]]) {
    g = await fresh([['rifle', 0, 14, 50], ['rifle', 1, 88, 86, [[88, 86]]]], 2);
    const pw = await page.evaluate(async ([g, nb, nr]) => {
      const U = await import('./js/rts/units.js'), Tc = await import('./js/rts/tactics.js'); Tc.tacticsOpts.nades = false;
      const all = RTS.units.filter(u => u.grp === g[0]); all.slice(nb).forEach(u => U.__test.kill(u));
      const blue = all.slice(0, nb), reds = RTS.units.filter(u => u.grp === g[1]).slice(0, nr);
      blue.forEach((u, i) => { u.x = 42; u.z = 45 + i * 2; u.hp = 1e9; });
      let most = 0;
      for (let k = 0; k < 20 * 30; k++) {
        RTS.units.filter(u => u.grp === g[1]).forEach((e, i) => { e.cd = 99; e.hp = 1e9; if (i >= nr) { e.x = 90; e.z = 6 + i; } });
        reds.forEach((e, i) => { e.x = 62; e.z = 47 + i * 3; e.cv = null; });
        blue.forEach(u => { u.sup = 0; u.pinned = false; });
        RTS.tick(1 / 30, 1); most = Math.max(most, blue.filter(u => u.goal).length);
      }
      Tc.tacticsOpts.nades = true;
      const d = blue.reduce((a, u) => a + Math.hypot(u.x - 62, u.z - 50), 0) / blue.length;
      return { d: +d.toFixed(1), act: Tc.squadOf(g[0])?.act, most };
    }, [g, nb, nr]);
    t.ok(pw.d <= 13 && pw.most <= 4, `pressesWhenStronger (${nb} v ${nr}): ${JSON.stringify(pw)}`);
  }

  // countsFriends: three squads abreast against three in a block, 24 m off in the open (nobody pinned, the reds not
  // firing). Each blue squad knows of all 18 reds, but with its neighbours it is 18 too: it is not outgunned, so after 6 s no blue
  // squad has taken 'stay' (a squad that counted only its own six saw three to one and stayed, freezing big battles)
  g = await fresh([['rifle', 0, 14, 40], ['rifle', 0, 14, 50], ['rifle', 0, 14, 60], ['rifle', 1, 88, 76, [[88, 76]]], ['rifle', 1, 88, 86, [[88, 86]]], ['rifle', 1, 88, 66, [[88, 66]]]], 2);
  const cf = await page.evaluate(async g => {
    const Tc = await import('./js/rts/tactics.js'); Tc.tacticsOpts.nades = false;
    const side = t => RTS.units.filter(u => u.alive && u.team === t && u.kind === 'inf');
    side(0).forEach((u, i) => { u.x = 42; u.z = 36 + i * 1.5; u.hp = 1e9; });
    const acts = new Set();
    for (let k = 0; k < 6 * 30; k++) {
      side(1).forEach((e, i) => { e.x = 66 + (i % 3) * 1.5; e.z = 45 + (i / 3 | 0) * 1.5; e.cd = 99; e.hp = 1e9; e.cv = null; });   // a block 3 deep
      side(0).forEach(u => { u.sup = 0; u.pinned = false; });
      RTS.tick(1 / 30, 1);
      if (k > 4 * 30) for (const q of g.slice(0, 3)) acts.add(Tc.squadOf(q)?.act ?? '-');
    }
    Tc.tacticsOpts.nades = true;
    return { acts: [...acts], seen: g.slice(0, 3).map(q => Tc.squadOf(q)?.foes?.length ?? 0) };
  }, g);
  t.ok(!cf.acts.includes('stay') && cf.seen.every(n => n >= 18), `countsFriends: ${JSON.stringify(cf)}`);
};
