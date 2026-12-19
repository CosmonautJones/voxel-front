module.exports=async(page,t)=>{
  await page.evaluate(()=>{
    const A=RTS.actions;
    A.setMap(2);
    RTS.place('rifle',0,12,30); RTS.place('rifle',0,12,42); RTS.place('rifle',1,88,86);
    A.fight();A.setSpeed(0);
    RTS.units.filter(u=>u.team).forEach((u,i)=>{u.x=36;u.z=34+i;});
    Object.assign(RTS.cam,{director:false,tx:24,gx:24,tz:36,gz:36,dist:55,gdist:55,yaw:0,gyaw:0,pitch:1,gpitch:1});
  });
  await page.waitForTimeout(450);
  async function point(x,z,action,button) {
    const [px,py]=await page.evaluate(([x,z])=>RTS.toScreen(x,0,z),[x,z]);
    await page.mouse.move(px,py);
    const hint=await page.evaluate(()=>document.querySelector('canvas[data-action]')?.dataset.action);
    t.eq(hint,action,'cursor '+action);
    if(button) await page.mouse.click(px,py,{button});
  }
  await point(12,30,'select','left');
  await point(21,36,'move','left');
  t.ok(await page.evaluate(async()=>{
    const R=await import('./js/rts/routes.js'), g=RTS.G.placements[0].grp;
    return !RTS.ui.group.length && R.plans.get(g)?.mode!=='move';
  }),'left-clicking ground clears selection without issuing orders');
  await point(12,30,'select','left');
  await point(36,34,'attack','left');
  t.ok(await page.evaluate(async()=>{
    const R=await import('./js/rts/routes.js');
    return R.plans.get(RTS.G.placements[0].grp)?.attack==null;
  }),'left-click on the other side issues no attack');
  await page.keyboard.press('Escape');
  await point(12,30,'select','left');
  await page.keyboard.down('Control'); await point(12,42,'select','left'); await page.keyboard.up('Control');
  t.eq(await page.evaluate(()=>RTS.ui.group.length),2,'toggle squad');
  await point(36,34,'attack','right');
  const plans=()=>page.evaluate(async()=>{const R=await import('./js/rts/routes.js');return RTS.ui.group.map(g=>R.plans.get(g));});
  t.ok((await plans()).every(p=>p.attack!=null),'right-click attack');
  await point(21,36,'move','right');
  t.ok((await plans()).every(p=>p.attack==null && p.mode==='move'),'right-click move');
  const first=await plans();
  await page.keyboard.down('Control');
  await page.mouse.click(...(await page.evaluate(()=>RTS.toScreen(26,0,44))).slice(0,2),{button:'right'});
  await page.keyboard.up('Control');
  const queued=await plans();
  t.ok(queued.length===2 && queued.every((p,i)=>p.pts.length===2 &&
    JSON.stringify(p.pts[0])===JSON.stringify(first[i].pts[0])), 'Ctrl-right appends a leg for each squad');
  const result=await page.evaluate(()=>RTS.actions.queueMove(RTS.ui.group,20,48));
  t.ok(result==='ok' && (await plans()).every(p=>p.pts.length===3),'queueMove keeps both pending waypoints');
  await point(21,36,'move','right');
  t.ok((await plans()).every(p=>p.pts.length===1),'right-click replaces the queued route');
  await page.keyboard.press('h');
  t.ok((await plans()).every(p=>p.keep && p.explicitHold),'hold cancels move');
  await page.keyboard.press('Escape');
  t.eq(await page.evaluate(()=>RTS.ui.group.length),0,'clear selection');
};
