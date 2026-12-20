// Bodies are what you hit: men stay on their feet (no prone, no kneeling), a round hits where the toy soldier is drawn
// (0.42 m across the chest, 1.68 m to the crown), men don't fire through their own, and flares light without blinding.
module.exports = async (page, t) => {
  const fresh = (squads, cond = 0) => page.evaluate(async ([squads, cond]) => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMode(0); A.setMap(0); A.setCond(cond); A.clearSide(0); A.clearSide(1);
    for (const [type, team, x, z] of squads) if (!RTS.place(type, team, x, z)) throw new Error('cannot place ' + [type, x, z]);
    A.fight(); RTS.cam.director = false; return RTS.G.placements.map(p => p.grp);
  }, [squads, cond]);
  // z 49-52 is a clear lane from x 47 to the west edge on the Village
  const LONE = `(grp, x, z) => { const men = RTS.units.filter(u => u.grp === grp); men.forEach((u, i) => { u.x = i ? 8 + i : x; u.z = i ? 88 : z; u.y = 0; u.hp = 1e9; u.tgt = null; }); return men[0]; }`;
  const volley = `async (u, y, off, n = 1) => { const U = await import('./js/rts/units.js'); let hit = 0;
    for (let k = 0; k < n; k++) { const h = u.hp; U.shots.length = 0; U.__test.fire('bullet', 1, 47, y, u.z + off, 20, y, u.z + off, 0, null);
      for (let s = 0; s < 40 && U.shots.length; s++) U.__test.stepShots(1 / 60); if (u.hp < h) hit++; } return hit; }`;

  // upright: a pinned man stays on his feet (drawn and hit as standing): a round at his head height (1.6 m) hits him
  let g = await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86]]);
  const up = await page.evaluate(async ([g, LONE, volley]) => {
    const U = await import('./js/rts/units.js'), u = eval(LONE)(g[0], 40, 50.5), v = eval(volley);
    U.__test.suppress(u, 1); RTS.tick(1 / 30, 20); u.x = 40; u.z = 50.5; U.__test.suppress(u, 1);
    return { pinned: u.pinned, pr: +(u.pr || 0).toFixed(2), kn: +(u.kn || 0).toFixed(2), head: await v(u, 1.6, 0) };
  }, [g, LONE, volley]);
  t.ok(up.pinned && up.pr < .05 && up.kn < .05 && up.head === 1, `upright: ${JSON.stringify(up)}`);

  // hitWhereDrawn: rounds at his chest hit; rounds 0.4 m to his side (clear of his arms, which reach 0.35 m) and over his
  // helmet (1.85 m) miss; a round at his shins (0.3 m) hits
  g = await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86]]);
  const hw = await page.evaluate(async ([g, LONE, volley]) => {
    const u = eval(LONE)(g[0], 40, 50.5), v = eval(volley);
    return { chest: await v(u, 1.1, 0), side: await v(u, 1.1, .4) + await v(u, 1.1, -.4), over: await v(u, 1.85, 0), shin: await v(u, .3, 0) };
  }, [g, LONE, volley]);
  t.ok(hw.chest === 1 && hw.side === 0 && hw.over === 0 && hw.shin === 1, `hitWhereDrawn: ${JSON.stringify(hw)}`);

  // holdsFireThroughFriends: a rifleman with a friend standing 3 m ahead on the line to his mark does not fire
  g = await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86]]);
  const hf = await page.evaluate(async g => {
    const U = await import('./js/rts/units.js'), men = RTS.units.filter(u => u.grp === g[0]), foe = RTS.units.find(u => u.grp === g[1]);
    men.forEach((u, i) => { u.x = 8 + i; u.z = 88; u.hp = 1e9; }); RTS.units.filter(u => u.grp === g[1]).forEach((u, i) => { u.x = 85 + i; u.z = 10; u.hp = 1e9; });
    const [a, b] = men; a.x = 30; a.z = 50.5; b.x = 33; b.z = 50.5; foe.x = 45; foe.z = 50.5;
    const n0 = U.shots.length; let fired = 0;
    for (let k = 0; k < 90; k++) { a.x = 30; a.z = 50.5; b.x = 33; b.z = 50.5; b.tgt = null; b.cd = 9; foe.x = 45; foe.z = 50.5; RTS.tick(1 / 30, 1); for (const s of U.shots) if (s.src === a) { fired++; s.src = null; } }
    return { fired, sees: !!a.tgt };
  }, g);
  t.ok(hf.fired === 0, `holdsFireThroughFriends: ${JSON.stringify(hf)}`);

  // flaresDim: a flare's light on the ground under it is no brighter at 3 m up than at 25 m, and peaks at 700 or less
  g = await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86]], 2);
  const fl = await page.evaluate(async () => {
    const C = await import('./js/rts/conditions.js'); C.fireFlare(0, 30, 50, 60, 50);
    for (let k = 0; k < 60 && !(C.flares[0]?.burn > 0); k++) RTS.tick(1 / 30, 1);
    const f = C.flares[0]; let peak = 0; const at = y => { f.y = y; f.burn = 7; C.stepFlares(0); peak = Math.max(peak, f.light.intensity); return f.light.intensity / (y * y); };
    const hi = Math.max(at(25), at(25), at(25)), lo = Math.max(at(3), at(3), at(3));
    return { hi: +hi.toFixed(3), lo: +lo.toFixed(3), peak: Math.round(peak) };
  });
  t.ok(fl.lo <= fl.hi * 1.25 && fl.peak <= 700, `flaresDim: ground light at 3 m ${fl.lo}, at 25 m ${fl.hi} (intensity / height²), peak ${fl.peak}`);
};
