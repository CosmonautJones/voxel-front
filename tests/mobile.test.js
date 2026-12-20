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
  // boxDrag: with Add squad on, one finger drags a box that adds every blue squad under it; with it off, the finger pans again
  const cdp = await page.context().newCDPSession(page);
  const drag = async (a,b) => {
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:a[0],y:a[1]}]});
    for (let k=1;k<=8;k++) await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:a[0]+(b[0]-a[0])*k/8,y:a[1]+(b[1]-a[1])*k/8}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  const rockets = await page.evaluate(()=>{ const n=RTS.G.placements.length; RTS.place('rocket',0,8,46); return RTS.G.placements.length>n; });
  await page.waitForTimeout(100);
  await tap(12,40);
  t.eq(await page.evaluate(()=>RTS.ui.group.length),1,'a tap on one squad of a group picks just that squad');
  await page.tap('#touchGroup');
  await page.evaluate(()=>Object.assign(RTS.cam,{tx:11,gx:11,tz:47,gz:47})); await page.waitForTimeout(350);
  const corners = await page.evaluate(()=>{ const a=RTS.toScreen(5,0,44), b=RTS.toScreen(16,0,53), c=(v,m)=>Math.max(4,Math.min(m-4,v));
    return [[c(Math.min(a[0],b[0]),innerWidth),c(Math.min(a[1],b[1]),innerHeight)],[c(Math.max(a[0],b[0]),innerWidth),c(Math.max(a[1],b[1]),innerHeight)]]; });
  const camBefore = await page.evaluate(()=>[RTS.cam.gx,RTS.cam.gz]);
  await drag(corners[0],corners[1]);
  const boxed = await page.evaluate(()=>({ got:RTS.ui.group.map(g=>{const p=RTS.actions.placementOf(g); return p.team+p.type;}).sort().join(), multi:RTS.ui.multi, cam:[RTS.cam.gx,RTS.cam.gz] }));
  t.ok(rockets && boxed.got==='0rifle,0rifle,0rocket' && boxed.multi && Math.hypot(boxed.cam[0]-camBefore[0],boxed.cam[1]-camBefore[1])<.01,
    `boxDrag: the box adds the other rifles and the rockets, not the red squad, and the camera stays put: ${rockets} ${JSON.stringify(boxed)} ${camBefore}`);
  await page.tap('#touchGroup');
  await drag(corners[0],corners[1]);
  const after = await page.evaluate(()=>({ n:RTS.ui.group.length, cam:[RTS.cam.gx,RTS.cam.gz] }));
  t.ok(after.n===3 && Math.hypot(after.cam[0]-boxed.cam[0],after.cam[1]-boxed.cam[1])>1, `boxDrag: with Add squad off, the same drag pans and keeps the selection: ${JSON.stringify(after)}`);
  await page.evaluate(()=>Object.assign(RTS.cam,{tx:18,gx:18,tz:45,gz:45}));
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