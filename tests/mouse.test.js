module.exports = async (page,t) => {
  const ids = await page.evaluate(() => {
    const A = RTS.actions;
    A.setMap(2); A.clearSide(0); A.clearSide(1);
    RTS.place('rifle',0,12,30); RTS.place('rifle',0,12,42);
    RTS.place('engineer',0,19,36); RTS.place('rifle',0,12,80); RTS.place('rifle',1,88,86);
    A.fight(); A.setSpeed(0);
    RTS.units.filter(u=>u.team).forEach((u,i)=>{u.x=30;u.z=34+i;});
    Object.assign(RTS.cam,{director:false,tx:21,gx:21,tz:36,gz:36,dist:55,gdist:55,yaw:0,gyaw:0,pitch:1,gpitch:1});
    return RTS.G.placements.map(p=>p.grp);
  });
  const at = (x,z) => page.evaluate(([x,z])=>RTS.toScreen(x,0,z),[x,z]);
  const selected = () => page.evaluate(()=>RTS.ui.group);
  await page.waitForTimeout(450);
  await page.mouse.dblclick(...await at(12,30));
  const same = await selected();
  t.ok(same.length===2 && same.includes(ids[0]) && same.includes(ids[1]),'double-click selects only same-type friendly squads on screen '+same);
  const start = await at(12,30), end = await at(34,40);
  await page.keyboard.down('Control');
  await page.mouse.move(...start); await page.mouse.down();
  await page.mouse.move(...end,{steps:4}); await page.mouse.up();
  await page.keyboard.up('Control');
  const added = await selected();
  t.ok(added.length===3 && added.includes(ids[2]) && !added.includes(ids[4]),'Ctrl-drag from selected squad adds allies without duplicates '+added);
  const point = await at(24,38);
  await page.mouse.move(...point); await page.mouse.down({button:'right'});
  await page.mouse.move(point[0]+70,point[1]); await page.mouse.move(...point); await page.mouse.up({button:'right'});
  t.ok(await page.evaluate(async()=>{
    const R=await import('./js/rts/routes.js');
    return RTS.ui.group.every(g=>R.plans.get(g)?.mode!=='move');
  }),'returning from a rotation does not issue an order');
  await page.mouse.move(...start); await page.mouse.down(); await page.mouse.move(...point);
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await page.mouse.up();
  t.ok(await page.evaluate(()=>!RTS.ui.draft && document.getElementById('box').hidden),'lost focus cancels the selection gesture');
  await page.waitForTimeout(450);
  const before = await at(27,39);
  await page.mouse.move(...before);
  await page.mouse.wheel(0,-320);
  await page.waitForFunction(()=>RTS.cam.dist<48);
  const after = await at(27,39);
  t.ok(Math.hypot(after[0]-before[0],after[1]-before[1])<3,'zoom keeps the ground under the pointer');
  await page.evaluate(()=>{
    Object.assign(RTS.cam,{tx:12,gx:12,tz:30,gz:30,dist:23,gdist:23,yaw:0,gyaw:0,pitch:.38,gpitch:.38});
    RTS.ui.group=[];
  });
  await page.waitForTimeout(450);
  const head = await page.evaluate(()=>{
    const u=RTS.units.find(u=>u.team===0);
    return RTS.toScreen(u.x,u.y+1.5,u.z);
  });
  await page.mouse.click(...head);
  t.eq((await selected())[0],ids[0],'shallow angle selects the visible figure');
};
