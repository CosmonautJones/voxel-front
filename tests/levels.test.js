module.exports = async (page,t) => {
  const result = await page.evaluate(async () => {
    const S = await import('./js/rts/sites.js'), {W} = await import('./js/world.js');
    const A = RTS.actions;
    A.setMode(0); A.setMap(1); A.clearSide(0); A.clearSide(1);
    for (const z of [28,37,46]) RTS.place('rifle',0,12,z);
    RTS.place('rifle',1,88,86);
    const [a,b,c,r] = RTS.G.placements;
    r.route = [[88,86]];
    const i = S.sites.findIndex(s=>s.x0===25.6 && Math.abs(s.z0-29.8)<.01);
    const order = A.addGroupPoint([a.grp,b.grp],28,33), full = A.addPoint(c.grp,28,33);
    c.route = [[12,46]];
    A.fight(); RTS.cam.director=false;
    // Keep the observers in their starting corners throughout the recall and collapse.
    for (const u of RTS.units) if (u.grp === r.grp || u.grp === c.grp) u.plan.keep = true;
    RTS.tick(1/30,30*28); A.setSpeed(0);
    const s = S.sites[i], low = RTS.units.filter(u=>u.grp===s.holder[0] && u.slot);
    const high = RTS.units.filter(u=>u.grp===s.upperHolder[0] && u.slot?.y && u.y>3);
    const out = {order,full,low:low.length,high:high.length, group:s.upperHolder[0], i};
    if (!high.length) return out;
    const v = high[0], hp=v.hp;
    W.mat[v.slot.slab]=0;
    A.setSpeed(1); RTS.tick(1/30,33); A.setSpeed(0);
    out.fall = v.y<1 && hp>v.hp && !v.slot?.y;
    out.others = high.slice(1).every(u=>u.y>3);
    return out;
  });
  t.ok(result.order==='occupy' && result.full==='refused' && result.low===6 && result.high===6, JSON.stringify(result));
  await page.evaluate(() => Object.assign(RTS.cam, {director:false, tx:28, gx:28, tz:33, gz:33}));
  const floor = page.locator('.garrison.upper');
  await floor.click({timeout:4000});
  const exit = await page.evaluate(async () => {
    const S = await import('./js/rts/sites.js'), A = RTS.actions, g = RTS.ui.sel;
    const order = A.order([g],12,35);
    A.setSpeed(1); RTS.tick(1/30,30*22); A.setSpeed(0);
    return {g,order, phase:RTS.G.phase, left: RTS.units.filter(u=>u.alive && u.grp===g && (u.y>1 || S.siteAt(u.x,u.z)>=0)).length};
  });
  t.ok(exit.g===result.group && exit.order==='ok' && !exit.left, 'recall from floor badge ' + JSON.stringify(exit));
  const collapse = await page.evaluate(async ({i, group}) => {
    const S = await import('./js/rts/sites.js'), {W} = await import('./js/world.js');
    const A = RTS.actions, s = S.sites[i], g = group;
    A.order([g],28,33); A.setSpeed(1); RTS.tick(1/30,30*24);
    const up = RTS.units.filter(u=>u.alive && u.slot?.y);
    for (const q of s.upstairs) W.mat[q.slab] = 0;
    RTS.tick(1/30,36);
    return {phase:RTS.G.phase,n:up.length, down:up.filter(u=>!u.slot?.y && u.y<1).length, capacity:S.capacity(s)};
  }, result);
  t.ok(collapse.n>0 && collapse.down===collapse.n && collapse.capacity===1,'floor loss removes upstairs capacity ' + JSON.stringify(collapse));
  t.ok(result.fall && result.others,'only occupants above missing floor drop and take damage');
};
