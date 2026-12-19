// Review fixes for drawn paths and plan dots (round five's final review)
module.exports = async (page, t) => {
  const scr = async (x, z, y = 0) => {
    const p = await page.evaluate(([x, y, z]) => RTS.toScreen(x, y, z), [x, y, z]);
    if (!(p[0] > 330 && p[0] < 1260 && p[1] > 90 && p[1] < 640)) throw new Error(`(${x}, ${y}, ${z}) is off the clear part of the screen at ${p}`);
    return p;
  };
  const fresh = (map, squads, cam) => page.evaluate(([map, squads, cam]) => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMap(map); A.clearSide(0); A.clearSide(1); RTS.ui.sel = null;
    for (const [type, x, z] of squads) if (!RTS.place(type, 0, x, z)) throw new Error('cannot place ' + [type, x, z]);
    RTS.place('rifle', 1, 88, 86);
    if (cam) Object.assign(RTS.cam, { tx: cam[0], gx: cam[0], tz: cam[1], gz: cam[1], dist: cam[2], gdist: cam[2], yaw: 0, gyaw: 0, pitch: .9, gpitch: .9 });
    return RTS.G.placements.filter(p => p.team === 0).map(p => p.grp);
  }, [map, squads, cam]);

  // simplifyShortLastLeg: an L 20 m up and 3 m across keeps its corner as well as its end
  const sl = await page.evaluate(async () => {
    const S = await import('./js/rts/select.js'), pts = [];
    for (let i = 0; i <= 40; i++) pts.push([11, 30 + i * .5]); for (let i = 1; i <= 6; i++) pts.push([11 + i * .5, 50]);
    return S.simplify(pts);
  });
  t.ok(sl.length === 2 && Math.hypot(sl[0][0] - 11, sl[0][1] - 50) < 1.5 && Math.hypot(sl[1][0] - 14, sl[1][1] - 50) < .01, `simplifyShortLastLeg: ${JSON.stringify(sl)}`);

  // engineerPathAlongWall: an engineer squad's drawn path that runs beside a house wall is a route, not a breach
  let g = await fresh(0, [['engineer', 22, 24]]);
  const ew = await page.evaluate(g => {
    const A = RTS.actions, pts = [[29.6, 25], [29.6, 30], [29.6, 36], [24, 40]];
    const r = A.addPath([g], pts), p = A.placementOf(g); return { r, n: (p.route || []).length, breach: !!p.breach };
  }, g[0]);
  t.ok(ew.n === 4 && !ew.breach && ew.r === 'ok', `engineerPathAlongWall: ${ew.r}, ${ew.n} points, breach ${ew.breach}`);

  // groupPathOrder: three squads in a file at z 24, 30, 36, selected in that order; a path north with two shared points:
  // the one nearest the path goes first (ranks 2, 1, 0), and a later group click keeps that order
  g = await fresh(2, [['rifle', 8, 24], ['rifle', 8, 30], ['rifle', 8, 36]]);
  const go = await page.evaluate(g => {
    const A = RTS.actions; A.addPath(g, [[8, 44], [8, 54], [14, 62]]);
    const a = g.map(k => A.placementOf(k).rank); A.addGroupPoint(g, 20, 72);
    return { a, b: g.map(k => A.placementOf(k).rank), mids: g.map(k => JSON.stringify(A.placementOf(k).route.slice(0, 2))) };
  }, g);
  t.ok(go.a.join() === '2,1,0' && go.b.join() === '2,1,0' && go.mids.every(m => m === go.mids[0]), `groupPathOrder: ranks ${go.a} after the path, ${go.b} after a click`);

  // pathEndsOnRoof: a path let go over the far half of a roof sends the squad into the house, as a click there does
  g = await fresh(0, [['rifle', 22, 31]], [28, 31, 36]); await page.evaluate(g => { RTS.ui.sel = g; }, g[0]); await page.waitForTimeout(400);
  const roof = await page.evaluate(async () => { const S = await import('./js/rts/sites.js'); return S.sites.findIndex(s => Math.abs(s.x0 - 30.4) < .01 && Math.abs(s.z0 - 28) < .01); });
  const s0 = await scr(22, 31), s1 = await scr(26, 31), s2 = await scr(35.5, 31, 5);
  await page.mouse.move(s0[0], s0[1]); await page.keyboard.down('Control'); await page.mouse.down({button:'right'}); await page.mouse.move(s1[0], s1[1], { steps: 8 }); await page.mouse.move(s2[0], s2[1], { steps: 8 }); await page.mouse.up({button:'right'}); await page.keyboard.up('Control'); await page.waitForTimeout(100);
  const pr = await page.evaluate(g => { const p = RTS.actions.placementOf(g); return { occ: p.occ, r: p.route }; }, g[0]);
  t.ok(roof >= 0 && pr.occ === roof, `pathEndsOnRoof: occ ${pr.occ} (house ${roof}), route ${JSON.stringify(pr.r)}`);

  // During a drag the marker follows the endpoint.
  g = await fresh(2, [['rifle', 8, 30]], [16, 38, 56]); await page.evaluate(g => { RTS.ui.sel = g; }, g[0]); await page.waitForTimeout(400);
  const d0 = await scr(8, 30), d1 = await scr(8, 40), d2 = await scr(8, 48);
  await page.mouse.move(d0[0], d0[1]); await page.keyboard.down('Control'); await page.mouse.down({button:'right'}); await page.mouse.move(d1[0], d1[1], { steps: 8 }); await page.mouse.move(d2[0], d2[1], { steps: 8 });
  await page.waitForTimeout(150);
  const dw = await page.evaluate(async () => { const RD = await import('./js/rts/routedraw.js'); return { n: RD.counts().previews, aim: RTS.ui.aim, route: (RTS.G.placements[0].route || []).length }; });
  await page.mouse.up({button:'right'}); await page.keyboard.up('Control'); await page.waitForTimeout(100);
  t.ok(dw.n === 1 && Math.hypot(dw.aim.x - 8, dw.aim.z - 48) < 2.5 && dw.route === 0, 'one preview ring at the end of the drag');
  // The live order stays simple even if the formation changes.
  g = await fresh(2, [['rifle', 8, 30]]);
  const bd = await page.evaluate(async g => {
    const A = RTS.actions, R = await import('./js/rts/routes.js'), RD = await import('./js/rts/routedraw.js');
    A.addPoint(g, 8, 50); A.fight(); RTS.G.plansOn = true; R.plans.get(g).spots = [[8, 50], [9, 50]];
    await new Promise(r => setTimeout(r, 200)); const n = RD.counts().destinations; RTS.G.plansOn = false; A.edit(); return n;
  }, g[0]);
  t.ok(bd === 1, 'one destination for a plan with two assigned positions');
};
