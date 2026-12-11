// Battle conditions: Day, Dusk, Night, Fog. At night a man sees 15 m except toward a lit target (a flare, a fire); a
// muzzle flash draws blind fire but is not a sighting; a squad shot at by an enemy it cannot see fires a flare (night
// only). Fog cuts every sight to 18 m. The condition is part of the setup: it survives Edit, Rematch and a map change.
module.exports = async (page, t) => {
  // two lone men on the open north field: blue at (40, 80), red at (rx, 80); everyone else far off; nobody dies
  const duel = (c, rx, extra = '') => page.evaluate(async ([c, rx, extra]) => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setCond(c); A.setMap(0); A.clearSide(0); A.clearSide(1);
    RTS.place('rifle', 0, 12, 80); RTS.place('rifle', 1, 80, 80); RTS.G.placements.forEach(p => p.route = [[p.x, p.z]]);
    A.fight();
    const U = await import('./js/rts/units.js'), Cn = await import('./js/rts/conditions.js'), fx = await import('./js/fx.js');
    const [b, r] = RTS.G.placements.map(p => p.grp), a = RTS.units.find(u => u.grp === b), e = RTS.units.find(u => u.grp === r);
    RTS.units.forEach((u, i) => { u.hp = 1e9; if (u !== a && u !== e) { u.x = u.team ? 90 : 6; u.z = 6 + i; } });
    const P = { rx }, hold = () => { a.x = 40; a.z = 80; e.x = P.rx; e.z = 80; for (const u of [a, e]) { u.y = 0; u.sup = 0; u.pinned = false; } };
    const run = s => { for (let k = 0; k < s * 30; k++) { hold(); RTS.tick(1 / 30, 1); } hold(); };
    const sees = () => a.tgt === e && a.los;
    return await (eval(extra || '() => null'))({ U, Cn, fx, a, e, hold, run, sees, P });
  }, [c, rx, extra]);

  // nightSight: an unlit man at 25 m is not seen; at 12 m he is
  let r = await duel(2, 65, `async ({ run, a, P, sees }) => { run(2); const far = a.tgt; P.rx = 52; run(2); return { far: !!far, near: sees() }; }`);
  t.ok(!r.far && r.near, `nightSight: at 25 m target ${r.far}; at 12 m seen ${r.near}`);

  // litTargetSeen: a fire beside him, then a flare over him, lights him up at 25 m
  r = await duel(2, 65, `async ({ run, sees, fx, Cn, e }) => {
    fx.fires.push([65, 0, 80, 30, 1]); run(1.5); const byFire = sees(); fx.fires.length = 0;
    run(1.5); const dark = sees();
    Cn.clearFlares(); Cn.fireFlare(1, 63, 80, 65, 80); run(3); const byFlare = sees();
    return { byFire, dark, byFlare, lit: Cn.lit(e) };
  }`);
  t.ok(r.byFire && !r.dark && r.byFlare, `litTargetSeen: by a fire ${r.byFire}; dark again ${r.dark}; under a flare ${r.byFlare} (lit ${r.lit})`);

  // flashBlindFire: a man who has just fired, beyond night sight but in range, is fired at blind and not spotted
  r = await duel(2, 62, `async ({ run, U, a, e, hold, Cn }) => {
    Cn.flareN.clear(); run(1); const spot0 = e.spotT; let blind = false, shots = 0;
    for (let k = 0; k < 60; k++) { e.flashT = U.__test.clock(); hold(); const n = RTS.stats.shots; RTS.tick(1 / 30, 1); if (a.tgt === e && !a.los) blind = true; shots += RTS.stats.shots - n; }
    return { blind, spotSame: e.spotT === spot0, shots };
  }`);
  t.ok(r.blind && r.spotSame && r.shots > 0, `flashBlindFire: blind target ${r.blind}; spotted ${!r.spotSame}; ${r.shots} rounds fired in 2 s`);

  // flareWhenShotUnseen: at night a squad under fire from a man it cannot see sends up a flare; by day it does not
  const flare = c => page.evaluate(async c => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setCond(c); A.setMap(0); A.clearSide(0); A.clearSide(1);
    RTS.place('rifle', 0, 12, 80); RTS.place('rifle', 1, 80, 80); RTS.G.placements.forEach(p => p.route = [[p.x, p.z]]); A.fight();
    const U = await import('./js/rts/units.js'), Cn = await import('./js/rts/conditions.js');
    const [b, r] = RTS.G.placements.map(p => p.grp), men = RTS.units.filter(u => u.grp === b), e = RTS.units.find(u => u.grp === r);
    RTS.units.forEach((u, i) => { u.hp = 1e9; if (u.team === 1 && u !== e) { u.x = 90; u.z = 6 + i; } });
    let first = -1;
    for (let k = 0; k < 5 * 30; k++) {
      men.forEach((u, i) => { u.x = 40 + (i % 3) * 1.1; u.z = 79 + (i / 3 | 0) * 1.2; u.y = 0; }); e.x = 62; e.z = 80; e.y = 0; e.cd = 99;
      if (k % 15 === 0) U.__test.fire('bullet', 1, 61.5, 1.02, 80, 40.5, 1, 79.8, .01, e);
      RTS.tick(1 / 30, 1); if (first < 0 && Cn.flares.some(f => f.grp === b)) first = k / 30;
    }
    return { n: Cn.flares.filter(f => f.grp === b).length, left: Cn.flareN.get(b), first };
  }, c);
  const fn = await flare(2), fd = await flare(0);
  t.ok(fn.n === 1 && fn.left === 1 && fd.n === 0, `flareWhenShotUnseen: night ${fn.n} flare(s) up after ${fn.first.toFixed?.(1)} s, ${fn.left} left; day ${fd.n}`);

  // fogSight: 20 m is not seen in fog; 16 m is
  r = await duel(3, 60, `async ({ run, a, P, sees }) => { run(2); const far = a.tgt; P.rx = 56; run(2); return { far: !!far, near: sees() }; }`);
  t.ok(!r.far && r.near, `fogSight: at 20 m target ${r.far}; at 16 m seen ${r.near}`);

  // condSurvives: chosen in setup, kept through Fight, Edit, Rematch and a new map; L changes it in setup only
  const cs = await page.evaluate(async () => {
    const A = RTS.actions, out = [];
    if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0); A.setCond(2); A.clearSide(0); A.clearSide(1);
    RTS.place('rifle', 0, 12, 50); RTS.place('rifle', 1, 82, 50); A.fight(); out.push(A.cond());
    A.edit(); out.push(A.cond()); A.fight(); A.rematch(); out.push(A.cond()); A.edit(); A.setMap(1); out.push(A.cond());
    A.setMap(0); RTS.place('rifle', 0, 12, 50); RTS.place('rifle', 1, 82, 50); A.fight(); return out;
  });
  await page.keyboard.press('KeyL'); await page.waitForTimeout(60);
  const inBattle = await page.evaluate(() => RTS.actions.cond());
  await page.evaluate(() => RTS.actions.edit()); await page.keyboard.press('KeyL'); await page.waitForTimeout(60);
  const inSetup = await page.evaluate(() => RTS.actions.cond());
  t.ok(cs.join() === '2,2,2,2' && inBattle === 2 && inSetup === 3, `condSurvives: fight/edit/rematch/map ${cs.join(',')}; L in battle ${inBattle}; L in setup ${inSetup}`);

  // nightBoardReadable: the same squad at the default view, by day and by night; the night pixels keep 60 % of the light
  const shot = async (c, team = 0) => {
    const pts = await page.evaluate(async ([c, team]) => {
      const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setCond(c); A.setMap(0); A.clearSide(0); A.clearSide(1);
      RTS.place('rifle', 0, 16, 40); RTS.place('rifle', 1, 82, 50);
      if (team === 1) { const b = RTS.units.filter(u => u.team === 0), r = RTS.units.filter(u => u.team === 1); r.forEach((u, i) => { const v = b[i % b.length]; [u.x, u.z, v.x, v.z] = [v.x, v.z, 82, 50 + i]; }); }
      Object.assign(RTS.cam, { tx: 17, gx: 17, tz: 41, gz: 41, dist: 46, gdist: 46, yaw: -.62, gyaw: -.62, pitch: .86, gpitch: .86 });
      return RTS.units.filter(u => u.team === team).map(u => RTS.toScreen(u.x, u.y + .8, u.z));
    }, [c, team]);
    await page.waitForTimeout(1500);
    const png = (await page.screenshot()).toString('base64');
    return page.evaluate(async ([png, pts]) => {
      const im = new Image(); im.src = 'data:image/png;base64,' + png; await im.decode();
      const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height; const g = cv.getContext('2d'); g.drawImage(im, 0, 0);
      const k = im.width / innerWidth; let sum = 0, n = 0;
      for (const [x, y] of pts) { const d = g.getImageData(Math.round(x * k) - 10, Math.round(y * k) - 10, 20, 20).data; for (let i = 0; i < d.length; i += 4) { sum += (.2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]) / 255; n++; } }
      return sum / n;
    }, [png, pts]);
  };
  const day = await shot(0), night = await shot(2), rday = await shot(0, 1), rnight = await shot(2, 1);
  await page.evaluate(() => RTS.actions.setCond(0));
  t.ok(night >= .6 * day, `nightBoardReadable: mean luminance round the squad by day ${day.toFixed(3)}, by night ${night.toFixed(3)} (${(night / day * 100).toFixed(0)} %)`);
  t.ok(rnight >= .6 * rday, `nightBoardReadable: red at the same spot by day ${rday.toFixed(3)}, by night ${rnight.toFixed(3)} (${(rnight / rday * 100).toFixed(0)} %)`);

  // gradeFollowsMiniature: the grade's saturation follows the Miniature amount (none with tilt-shift at 0)
  const sat = async a => { await page.evaluate(a => { RTS.TS.amount = a; }, a); await page.waitForTimeout(200); return page.evaluate(() => RTS.TS.grade.uniforms.uSat.value); };
  const s0 = await sat(0), s1 = await sat(.75); await page.evaluate(() => { RTS.TS.amount = .75; });
  t.ok(Math.abs(s0 - 1) < 1e-6 && Math.abs(s1 - (1 + .35 * Math.min(1, .75 * 1.3))) < 1e-6, `gradeFollowsMiniature: saturation ${s0} at 0, ${s1} at 0.75`);
};
