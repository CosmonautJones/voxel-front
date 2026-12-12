// Fire and movement: a squad that has lost its line bounds (half moves while half holds), one facing an enemy in
// chest cover works round his flank, one facing a pinned enemy closes in, and one outgunned and pinned falls back into
// cover. The squad brain picks these; each man then goes to his own point near the squad's.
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
      most = Math.max(most, blue.filter(u => u.alive && u.moving > .5).length);
      if (line < 0 && blue.some(u => u.tgt === r && u.los)) line = k / 30;
    }
    return { most, line: +line.toFixed(1), moved: +Math.max(...blue.map((u, i) => Math.hypot(u.x - x0[i][0], u.z - x0[i][1]))).toFixed(1), house: [s.x0, s.x1, s.z0, s.z1] };
  }, g);
  t.ok(bw.most <= 4 && bw.moved >= 3 && bw.line >= 0, `boundsWhenBlind: ${JSON.stringify(bw)}`);

  // flanksStrongCover: six men behind the Village's garden wall (chest cover from the north), six coming from the north;
  // an even fight, so the squad works round: its rounds in the last 10 of 25 s go from 45° or more off the line it came on
  g = await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86, [[88, 86]]]], 0);
  const fl = await page.evaluate(async g => {
    const U = await import('./js/rts/units.js'), C = await import('./js/rts/cover.js');
    const blue = RTS.units.filter(u => u.grp === g[0]), reds = RTS.units.filter(u => u.grp === g[1]);
    reds.forEach((e, i) => { e.x = 32.3 + i; e.z = 44.95; e.hp = 1e9; });
    blue.forEach((u, i) => { u.x = 31.8 + i * 1.2; u.z = 68; u.hp = 1e9; });
    const cover = reds.map(e => C.coverAt(e.x, e.z, 34.8, 68).shield);
    const seen = new Set(), angs = [];
    for (let k = 0; k < 25 * 30; k++) {
      reds.forEach((e, i) => { e.x = 32.3 + i; e.z = 44.95; });
      RTS.tick(1 / 30, 1);
      if (k > 15 * 30) for (const s of U.shots) if (s.src && s.src.grp === g[0] && !seen.has(s)) { seen.add(s); angs.push(Math.abs(Math.atan2(s.src.x - 34.8, s.src.z - 44.95)) * 57.3); }
    }
    angs.sort((a, b) => a - b);
    return { cover: Math.min(...cover), shots: angs.length, med: +(angs[angs.length >> 1] ?? 0).toFixed(0) };
  }, g);
  t.ok(fl.cover >= .5 && fl.shots >= 5 && fl.med >= 45, `flanksStrongCover: ${JSON.stringify(fl)}`);

  // assaultsPinned: three enemies 22 m off in the open, pinned and not firing; the squad closes to under 12 m in 15 s
  g = await fresh([['rifle', 0, 14, 50], ['rifle', 1, 88, 86, [[88, 86]]]], 2);
  const as = await page.evaluate(async g => {
    const U = await import('./js/rts/units.js');
    const blue = RTS.units.filter(u => u.grp === g[0]), reds = RTS.units.filter(u => u.grp === g[1]);
    blue.forEach((u, i) => { u.x = 36; u.z = 46 + i * 1.6; u.hp = 1e9; });
    const red = reds.slice(0, 3); reds.slice(3).forEach(e => U.__test.kill(e));
    red.forEach((e, i) => { e.x = 58; e.z = 48 + i * 2; e.hp = 1e9; });
    for (let k = 0; k < 15 * 30; k++) {
      red.forEach((e, i) => { e.x = 58; e.z = 48 + i * 2; e.cd = 99; U.__test.suppress(e, 1, blue[0]); });
      RTS.tick(1 / 30, 1);
    }
    const cx = blue.reduce((a, u) => a + u.x, 0) / 6, cz = blue.reduce((a, u) => a + u.z, 0) / 6;
    return { d: +Math.hypot(cx - 58, cz - 50).toFixed(1), pinned: red.every(e => e.pinned) };
  }, g);
  t.ok(as.pinned && as.d < 12, `assaultsPinned: ${JSON.stringify(as)}`);

  // fallsBack: two men against six at 18 m in the open, pinned: in 15 s they are 8 m or more further off, in cover
  g = await fresh([['rifle', 0, 14, 50], ['rifle', 1, 88, 86, [[88, 86]]]], 2);
  const fb = await page.evaluate(async g => {
    const U = await import('./js/rts/units.js'), C = await import('./js/rts/cover.js');
    const blue = RTS.units.filter(u => u.grp === g[0]), reds = RTS.units.filter(u => u.grp === g[1]);
    blue.slice(2).forEach(u => U.__test.kill(u)); const two = blue.slice(0, 2);
    two.forEach((u, i) => { u.x = 42; u.z = 48 + i * 4; u.hp = 1e9; });
    reds.forEach((e, i) => { e.x = 60; e.z = 45 + i * 2; e.hp = 1e9; });
    const d0 = 18; let pinnedT = 0;
    for (let k = 0; k < 15 * 30; k++) {
      reds.forEach((e, i) => { e.x = 60; e.z = 45 + i * 2; });
      RTS.tick(1 / 30, 1); if (two.some(u => u.pinned)) pinnedT += 1 / 30;
    }
    const d = two.reduce((a, u) => a + Math.hypot(u.x - 60, u.z - 50), 0) / 2;
    return { gained: +(d - d0).toFixed(1), pinnedT: +pinnedT.toFixed(1), cover: two.map(u => +C.coverAt(u.x, u.z, 60, 50).shield.toFixed(2)) };
  }, g);
  t.ok(fb.pinnedT > 0 && fb.gained >= 8 && Math.min(...fb.cover) >= .25, `fallsBack: ${JSON.stringify(fb)}`);
};
