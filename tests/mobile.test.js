// Exercise real touch events, including a two-squad order and the narrowest HUD.
module.exports = async (page, t) => {
  const fits = selector => page.evaluate(selector => {
    const el = document.querySelector(selector), b = el.getBoundingClientRect();
    return b.width > 0 && b.left >= -1 && b.top >= -1 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1;
  }, selector);
  for (const [width, height] of [[320,568],[844,390],[768,1024],[390,844]]) {
    await page.setViewportSize({width,height});
    await page.tap('#hub');
    t.ok(await fits('#army') && await fits('#hub'), 'menu fits '+width);
    await page.tap('#openSettings');
    t.ok(await fits('#view') && await page.isHidden('#army'), 'settings fit '+width);
    await page.tap('#closeSettings');
    t.ok(await fits('#fight') && await fits('#gear'), 'setup fits '+width);
  }
  await page.evaluate(() => {
    const A = RTS.actions;
    A.clearSide(0); A.clearSide(1);
    RTS.place('rifle',0,12,40); RTS.place('rifle',0,12,49); RTS.place('rifle',1,84,48);
    Object.assign(RTS.cam,{tx:18,gx:18,tz:45,gz:45,yaw:0,gyaw:0,dist:72,gdist:72,pitch:1.2,gpitch:1.2});
  });
  await page.waitForTimeout(350);
  const tap = async (x,z) => {
    const [a,b] = await page.evaluate(([x,z])=>RTS.toScreen(x,0,z),[x,z]);
    await page.touchscreen.tap(a,b);
  };
  await tap(12,40);
  await page.tap('#touchGroup');
  await tap(12,49);
  t.eq(await page.evaluate(()=>RTS.ui.group.length),2,'touch adds another squad');
  await page.tap('#formation');
  await tap(18,45);   // open ground clear of the formation button, which sits at the right edge mid-screen
  t.ok(await page.evaluate(()=>RTS.ui.form==='wedge' && RTS.G.placements.slice(0,2).every(p=>p.route?.length===1)), 'both squads receive the order');
  await page.tap('#fight');
  for (const [width,height] of [[320,568],[844,390],[390,844]]) {
    await page.setViewportSize({width,height});
    t.ok(await fits('#n0') && await fits('#n1') && await fits('#speed') && await fits('#plans') &&
      await page.evaluate(()=>document.querySelector('#n1').getBoundingClientRect().right <= document.querySelector('#gear').getBoundingClientRect().left), 'battle controls fit '+width);
  }
  await page.evaluate(()=>{RTS.actions.edit(); RTS.actions.campaign();});
  t.ok(await fits('#army') && await fits('#companyP') && await page.evaluate(() =>
    document.querySelector('#army').getBoundingClientRect().bottom <= document.querySelector('#companyP').getBoundingClientRect().top),'campaign panels do not overlap');
  await page.evaluate(()=>RTS.actions.brief(0));
  await page.tap('#bDeploy');
  t.ok(await page.isHidden('#army') && await fits('#dBack'),'deployment keeps only the return control');
};