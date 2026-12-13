// One hover ring and one destination per move. The six individual positions stay in the simulation.
module.exports = async (page, t) => {
  const at = async (x, z) => {
    const p = await page.evaluate(([x, z]) => RTS.toScreen(x, 0, z), [x, z]);
    if (!(p[0] > 330 && p[0] < 1260 && p[1] > 90 && p[1] < 640)) throw new Error(`(${x}, ${z}) is off the clear part of the screen at ${p}`);
    return p;
  };
  await page.evaluate(() => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMap(2); A.clearSide(0); A.clearSide(1);
    RTS.place('rifle', 0, 8, 30); RTS.place('rifle', 1, 88, 86);   // red has no order of its own
    RTS.ui.sel = RTS.G.placements[0].grp;
    Object.assign(RTS.cam, { tx: 14, gx: 14, tz: 44, gz: 44, dist: 50, gdist: 50, yaw: 0, gyaw: 0, pitch: .86, gpitch: .86 });
  });
  await page.waitForTimeout(500);

  // Hovering never commits an order.
  const p = await at(8, 50); await page.mouse.move(p[0], p[1]); await page.waitForTimeout(200);
  const aim = await page.evaluate(async () => { const RD = await import('./js/rts/routedraw.js'); return { n: RD.counts().previews, aim: RTS.ui.aim, route: (RTS.G.placements[0].route || []).length }; });
  await page.mouse.click(p[0], p[1], {button:'right'}); await page.waitForTimeout(100);
  const after = await page.evaluate(async () => {
    const RD = await import('./js/rts/routedraw.js'); RTS.ui.sel = null; await new Promise(r => setTimeout(r, 150));
    return { n: RD.counts().destinations, route: RTS.G.placements[0].route.length };
  });
  t.ok(aim.n === 1 && aim.route === 0 && Math.hypot(aim.aim.x-8,aim.aim.z-50)<1, 'one hover ring without an order');
  t.ok(after.n === 1 && after.route === 1, 'one committed destination');
  const m = await page.evaluate(async () => {
    const A = RTS.actions, R = await import('./js/rts/routes.js'); A.fight();
    const g = RTS.G.placements[0].grp, plan = R.plans.get(g), men = RTS.units.filter(u => u.grp === g);
    let k = 0; while (plan.mode !== 'hold' && k++ < 30 * 30) RTS.tick(1 / 30, 1);
    RTS.tick(1 / 30, 6 * 30);
    return men.map(u => Math.hypot(u.x-plan.spots[u.spotK][0], u.z-plan.spots[u.spotK][1]));
  });
  t.ok(m.length === 6 && m.every(d => d < 1.5), 'squad still takes six distinct assigned positions');
  const group = await page.evaluate(async () => {
    const A = RTS.actions, RD = await import('./js/rts/routedraw.js');
    A.edit(); A.clearSide(0);
    for (const z of [30,38,46]) RTS.place('rifle',0,8,z);
    const ps = RTS.G.placements.filter(p=>!p.team), gs = ps.map(p=>p.grp);
    const aim = A.preview(gs,20,38);
    RD.drawRoutes(ps,gs,1,aim);
    const before = RD.counts();
    A.addGroupPoint(gs,20,38);
    RD.drawRoutes(ps,null,1);
    return {before, after:RD.counts(), orders:ps.filter(p=>p.route?.length===1).length};
  });
  t.ok(group.before.previews===1 && group.after.destinations===1 && group.after.markers===1 && group.orders===3, 'three squads share a single order ring');
  // A building keeps its outline instead of a ground destination.
  const b = await page.evaluate(async () => {
    const A = RTS.actions, RD = await import('./js/rts/routedraw.js'), S = await import('./js/rts/sites.js');
    A.edit(); A.clearSide(0); RTS.place('rifle', 0, 8, 30);
    const s = S.sites.find(s => s.kind === 'barn'), r = A.addPoint(RTS.G.placements.find(p => p.team === 0).grp, (s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2);
    await new Promise(r => setTimeout(r, 150)); return { r, n: RD.counts().destinations };
  });
  t.ok(b.r === 'occupy' && b.n === 0, `building: ${b.r}, ${b.n} ground destinations`);
};
