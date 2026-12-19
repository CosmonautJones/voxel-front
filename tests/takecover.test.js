// Taking cover on their feet: a cell's cover is how much of a standing man the blocks within arm's reach shield from
// the threat; pinned men run to the best cover near them (a wall, a corner, sandbags, a crater) instead of lying down,
// fall back when there is none, and step back from their window.
module.exports = async (page, t) => {
  const fresh = (squads) => page.evaluate(async squads => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMode(0); A.setMap(0); A.setCond(0); A.clearSide(0); A.clearSide(1);
    for (const [type, team, x, z, route] of squads) { if (!RTS.place(type, team, x, z)) throw new Error('cannot place ' + [type, x, z]); if (route) RTS.G.placements.at(-1).route = route; }
    A.fight(); RTS.cam.director = false; return RTS.G.placements.map(p => p.grp);
  }, squads);
  const LONE = `(grp, x, z) => { const men = RTS.units.filter(u => u.grp === grp); men.forEach((u, i) => { u.x = i ? 8 + i : x; u.z = i ? 88 : z; u.y = 0; u.hp = 1e9; u.tgt = null; }); return men[0]; }`;

  // coverShields: behind the Village's 1 m garden wall (z 45.2) from the north, half or more of him is shielded and he
  // can fire over it; beside a house wall with the threat beyond the house, all of him and no firing over; open field none
  await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86, [[88, 86]]]]);
  const cs = await page.evaluate(async () => {
    const C = await import('./js/rts/cover.js'), S = await import('./js/rts/sites.js');
    const wall = C.coverAt(34.8, 44.95, 34.8, 65), open = C.coverAt(10.5, 40.5, 30.5, 40.5);
    const s = S.sites.find(s => !s.dead && s.x1 - s.x0 >= 6 && s.z1 - s.z0 >= 6), zm = (s.z0 + s.z1) / 2;
    const house = C.coverAt(s.x0 - .5, zm, s.x1 + 15, zm);
    return { wall, open, house };
  });
  t.ok(cs.wall.shield >= .5 && cs.wall.over && cs.open.shield === 0 && cs.house.shield === 1 && !cs.house.over, `coverShields: ${JSON.stringify(cs)}`);

  // pinnedRunsToCover: a man south of the garden wall, pinned by fire from the north, is within 4 s in a spot that
  // hides half of him or more from it, no more than 8.5 m from where he was, on his feet all the way
  let g = await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86, [[88, 86]]]]);
  const pr = await page.evaluate(async ([g, LONE]) => {
    const U = await import('./js/rts/units.js'), u = eval(LONE)(g[0], 34.8, 42), red = RTS.units.find(e => e.grp === g[1]);
    RTS.units.filter(e => e.grp === g[1]).forEach((e, i) => { e.x = 80 + i; e.z = 12; e.hp = 1e9; }); red.x = 34.8; red.z = 65; red.cd = 99;
    let down = 0; const C = await import('./js/rts/cover.js'), was = C.coverAt(34.8, 42, 34.8, 65).shield;
    for (let k = 0; k < 4 * 30; k++) { red.x = 34.8; red.z = 65; red.cd = 99; U.__test.suppress(u, 1, red); RTS.tick(1 / 30, 1); down = Math.max(down, u.pr || 0, !u.inCover ? u.kn || 0 : 0); }
    return { was, shield: C.coverAt(u.x, u.z, 34.8, 65).shield, moved: +Math.hypot(u.x - 34.8, u.z - 42).toFixed(2), inCover: u.inCover, pinned: u.pinned, down };
  }, [g, LONE]);
  t.ok(pr.pinned && pr.was === 0 && pr.shield >= .5 && pr.inCover && pr.moved <= 8.5 && pr.down < .05, `pinnedRunsToCover: ${JSON.stringify(pr)}`);

  // noCoverFallsBack: pinned in the open field with nothing within 8 m, fired on from 20 m east, he goes back west 3 m
  // or more in 4 s
  g = await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86, [[88, 86]]]]);
  const fb = await page.evaluate(async ([g, LONE]) => {
    const U = await import('./js/rts/units.js'), u = eval(LONE)(g[0], 10.5, 40.5), red = RTS.units.find(e => e.grp === g[1]);
    RTS.units.filter(e => e.grp === g[1]).forEach((e, i) => { e.x = 80 + i; e.z = 12; e.hp = 1e9; });
    for (let k = 0; k < 4 * 30; k++) { red.x = 30.5; red.z = 40.5; red.cd = 99; U.__test.suppress(u, 1, red); RTS.tick(1 / 30, 1); }
    return { back: +(10.5 - u.x).toFixed(2), pinned: u.pinned };
  }, [g, LONE]);
  t.ok(fb.pinned && fb.back >= 3, `noCoverFallsBack: ${JSON.stringify(fb)}`);

  // stepsBackFromWindow: a man at a window, pinned by fire from outside, steps back into the room where the shooter
  // can't see any of him within 1.5 s; when the fire stops and his meter drains he is back at the window
  const site = await page.evaluate(async () => {
    const A = RTS.actions, S = await import('./js/rts/sites.js'); if (RTS.G.phase !== 'setup') A.edit(); A.setMode(0); A.setMap(0); A.clearSide(0); A.clearSide(1);
    RTS.place('rifle', 0, 12, 30); RTS.place('rifle', 1, 85, 82); RTS.G.placements.at(-1).route = [[85, 83]];
    const i = S.sites.findIndex(s => !s.dead && s.slots.some(q => q.dz < 0)); RTS.G.placements[0].occ = i; A.fight(); return i;
  });
  const wb = await page.evaluate(async site => {
    const S = await import('./js/rts/sites.js'), U = await import('./js/rts/units.js'), s = S.sites[site];
    const q = s.slots.find(q => q.dz < 0 && !s.doors.includes(q.k)), men = RTS.units.filter(u => u.team === 0), u = men[0], red = RTS.units.find(e => e.team === 1);
    men.slice(1).forEach(m => { m.x = 8; m.z = 60; }); RTS.units.filter(e => e.team === 1).forEach((e, i) => { e.x = 80 + i; e.z = 12; e.hp = 1e9; });
    u.x = q.x; u.z = q.z; u.y = 0; u.slot = q; q.by = u.id; u.hp = 1e9;
    let d0 = 0, x0 = 0; for (let d = 6; d <= 20 && !d0; d += 1) for (let o = -3; o <= 3 && !d0; o += .25) { red.x = q.x + o; red.z = q.z - d; red.y = 0; if (U.__test.sees(red, u, 1.5)) { d0 = d; x0 = q.x + o; } }   // a spot outside that sees him at the window
    if (!d0) return { noView: true };
    const shooter = () => { red.x = x0; red.z = q.z - d0; red.cd = 99; };
    let hidden = -1;
    for (let k = 0; k < 45; k++) { shooter(); U.__test.suppress(u, 1, red); RTS.tick(1 / 30, 1); if (hidden < 0 && [1.5, 1.2, .85, .45].every(y => !U.__test.sees(red, u, y))) hidden = k / 30; }
    for (let k = 0; k < 12 * 30; k++) { red.x = 80; red.z = 12; RTS.tick(1 / 30, 1); }
    return { d0, hidden, back: +Math.hypot(u.x - q.x, u.z - q.z).toFixed(2), slot: u.slot === q, pinned: u.pinned };
  }, site);
  t.ok(wb.hidden > 0 && wb.hidden <= 1.5 && wb.back < .3 && wb.slot && !wb.pinned, `stepsBackFromWindow: ${JSON.stringify(wb)}`);
};
