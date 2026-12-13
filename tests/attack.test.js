module.exports = async (page, t) => {
  const [a,b,foe] = await page.evaluate(() => {
    const A = RTS.actions;
    A.setMode(0); A.setMap(2); A.clearSide(0); A.clearSide(1);
    RTS.place('rifle',0,8,30); RTS.place('rifle',0,8,42); RTS.place('rifle',1,88,86);
    A.fight(); A.setSpeed(0);
    const ids = RTS.G.placements.map(p => p.grp);
    RTS.ui.group = ids.slice(0,2);
    RTS.units.filter(u => u.team === 1).forEach((u,i) => { u.x=43; u.z=30+i; u.hp=1e6; u.cd=99; });
    Object.assign(RTS.cam,{director:false,tx:32,gx:32,tz:32,gz:32,dist:56,gdist:56,yaw:0,gyaw:0,pitch:.9,gpitch:.9});
    return ids;
  });
  await page.waitForTimeout(500);
  const [x,y] = await page.evaluate(() => RTS.toScreen(43,0,30));
  await page.mouse.click(x,y, {button:'right'});
  await page.waitForTimeout(150);
  const marks = page.locator('.attackMark:visible');
  t.eq(await marks.count(),1,'one red marker for the clicked group');
  const result = await page.evaluate(async ([a,b,foe]) => {
    const R = await import('./js/rts/routes.js'), U = await import('./js/rts/units.js'), A = RTS.actions;
    const both = [a,b].every(g => R.plans.get(g)?.attack === foe);
    const own = A.attack([a],b);
    A.setSpeed(1);
    const enemy = RTS.units.filter(u => u.team === 1);
    for (let i=0;i<420;i++) {
      enemy.forEach((u,k) => { u.x=43; u.z=30+k; });
      RTS.tick(1/30);
    }
    const advanced = [a,b].every(g => RTS.units.some(u=>u.grp===g && u.x>12));
    const focused = RTS.units.some(u => u.team===0 && u.tgt?.grp===foe && u.los);
    A.order([b],10,42);
    const cancelled = R.plans.get(b)?.attack == null;
    enemy.forEach(u => U.__test.kill(u));
    RTS.tick(1/30,2); A.setSpeed(0);
    const p = R.plans.get(a);
    return { both, own, advanced, focused, cancelled, held:p?.mode==='hold' && p.attack==null };
  },[a,b,foe]);
  t.ok(result.both && result.own==='refused' && result.advanced && result.focused && result.cancelled && result.held, JSON.stringify(result));
  await page.waitForTimeout(150);
  t.eq(await marks.count(),0,'marker removed after last enemy falls');
  const mixed = await page.evaluate(async () => {
    const R = await import('./js/rts/routes.js'), A = RTS.actions;
    A.edit(); A.clearSide(0); A.clearSide(1);
    RTS.place('sniper',0,8,30); RTS.place('rifle',0,8,42); RTS.place('tank',1,88,86);
    A.fight(); A.setSpeed(0);
    const [s,r,tank] = RTS.G.placements.map(p => p.grp);
    A.order([s],12,30);
    const original = R.plans.get(s);
    return A.attack([s],tank) === 'incompatible' && A.attack([s,r],tank) === 'ok' &&
      original && R.plans.get(s) === original && original.attack == null && R.plans.get(r)?.attack === tank;
  });
  t.ok(mixed, 'mixed selection preserves incompatible squad orders and sends the rest');
};
