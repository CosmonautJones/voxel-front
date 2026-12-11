// Dots: with a squad selected, aiming at the ground shows a dot where each man would stand; after the click the plan
// shows them at the route's end, and the men do stand there once they hold the point
module.exports = async (page, t) => {
  const at = async (x, z) => {
    const p = await page.evaluate(([x, z]) => RTS.toScreen(x, 0, z), [x, z]);
    if (!(p[0] > 330 && p[0] < 1260 && p[1] > 90 && p[1] < 640)) throw new Error(`(${x}, ${z}) is off the clear part of the screen at ${p}`);
    return p;
  };
  await page.evaluate(() => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMap(2); A.clearSide(0); A.clearSide(1);
    RTS.place('rifle', 0, 8, 30); RTS.place('rifle', 1, 88, 86);   // red has no route, so no dots of its own
    RTS.ui.sel = RTS.G.placements[0].grp;
    Object.assign(RTS.cam, { tx: 14, gx: 14, tz: 44, gz: 44, dist: 50, gdist: 50, yaw: 0, gyaw: 0, pitch: .86, gpitch: .86 });
  });
  await page.waitForTimeout(500);

  // dotsShowSpots: aiming at (8, 50) draws six dots; after the click and the march the men stand on them
  const p = await at(8, 50); await page.mouse.move(p[0], p[1]); await page.waitForTimeout(200);
  const aim = await page.evaluate(async () => { const RD = await import('./js/rts/routedraw.js'); return { n: RD.counts().dots, aim: RTS.ui.aim, route: (RTS.G.placements[0].route || []).length }; });
  await page.mouse.click(p[0], p[1]); await page.waitForTimeout(100);
  const after = await page.evaluate(async () => {
    const RD = await import('./js/rts/routedraw.js'); RTS.ui.sel = null; await new Promise(r => setTimeout(r, 150));
    return { n: RD.counts().dots, route: RTS.G.placements[0].route.length };
  });
  const spots = aim.aim && aim.aim[0] && aim.aim[0].spots || [];
  t.ok(aim.n === 6 && spots.length === 6 && aim.route === 0, `dotsShowSpots: ${aim.n} dots while aiming, nothing added (route ${aim.route})`);
  t.ok(after.n === 6 && after.route === 1, `dotsOnPlan: after the click the plan draws ${after.n} dots (route ${after.route})`);
  const m = await page.evaluate(async spots => {
    const A = RTS.actions, R = await import('./js/rts/routes.js'); A.fight();
    const g = RTS.G.placements[0].grp, plan = R.plans.get(g), men = RTS.units.filter(u => u.grp === g);
    let k = 0; while (plan.mode !== 'hold' && k++ < 30 * 30) RTS.tick(1 / 30, 1);
    RTS.tick(1 / 30, 6 * 30);
    return men.map(u => Math.min(...spots.map(s => Math.hypot(u.x - s[0], u.z - s[1]))));
  }, spots);
  t.ok(m.length === 6 && m.every(d => d < 1.5), `dotsShowSpots: each man ${m.map(d => d.toFixed(2))} m from the nearest dot shown while aiming`);

  // noDotsIntoBuilding: a route that ends in a building draws no dots for it
  const b = await page.evaluate(async () => {
    const A = RTS.actions, RD = await import('./js/rts/routedraw.js'), S = await import('./js/rts/sites.js');
    A.edit(); A.clearSide(0); RTS.place('rifle', 0, 8, 30);
    const s = S.sites.find(s => s.kind === 'barn'), r = A.addPoint(RTS.G.placements.find(p => p.team === 0).grp, (s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2);
    await new Promise(r => setTimeout(r, 150)); return { r, n: RD.counts().dots };
  });
  t.ok(b.r === 'occupy' && b.n === 0, `noDotsIntoBuilding: ${b.r}, ${b.n} dots`);
};
