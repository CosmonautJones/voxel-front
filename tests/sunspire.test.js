module.exports=async(page,t)=>{
  await page.goto(new URL('?front=waves&op=lastlight&seed=14',page.url()).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.RTS,null,{timeout:90000});
  await page.setViewportSize({width:390,height:844});
  await page.click('#fight');
  await page.getByRole('button',{name:'Find allies'}).click();
  t.ok(await page.evaluate(()=>RTS.cam.gx===RTS.frontlines.relay.x && RTS.cam.gz===RTS.frontlines.relay.z),'mobile relief control locates the active circle');
  await page.goto(new URL('?front=waves&op=lastlight&seed=14',page.url()).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.RTS,null,{timeout:90000});
  const r=await page.evaluate(async()=>{
    const {operation}=await import('./js/rts/frontlines.js');
    const N=await import('./js/rts/nav.js');
    const {G,actions:A,units}=RTS;
    const F=new Float32Array(N.walk.length);
    N.fillField(F,[202,112],false);
    const accessible=[[99,112],[184,21],[184,201],[146,102],[146,122],[176,66],[192,66],[176,158],[192,158],[172,94],[172,130]].map(([x,z])=>F[N.cellOf(x,z)]);
    const bridges=[[146,112],[184,66],[184,158]].map(([x,z])=>[N.groundAt(x,z),N.groundAt(x,z,6)]);
    const attack=operation('spire',G,A);
    const starts=[0,1,2].map(i=>{
      attack.deploy(i);
      return [attack.state.sector,attack.state.alive];
    });
    const defense=operation('lastlight',G,A), s=defense.state;
    defense.deploy(0);defense.start();
    const blue=units.find(u=>!u.team),red=units.find(u=>u.team);
    const move=(u,p)=>Object.assign(u,{x:p.x,z:p.z});
    move(blue,s.relay);defense.step(3);
    move(red,s.relay);defense.step(1);
    const contested=s.relay.time;
    move(red,{x:99,z:112});defense.step(5.1);defense.step(.2);
    const relief=units.filter(u=>u.ally).length;
    const lines=[];
    for(let i=0;i<3;i++){
      for(const u of units) if(!u.team) move(u,{x:155,z:90});
      move(red,s.flags[0]);
      const result=defense.step(10.1);
      lines.push([s.sector,s.line,result,s.remaining,s.cards]);
    }
    return {accessible,bridges,starts,contested,relief,lines};
  });
  t.log(JSON.stringify(r));
  t.ok(r.accessible.every(d=>d<200),'all approaches, wall posts and relief circles connect to beacon');
  t.ok(r.bridges.every(([a,b])=>a===0 && b===6),'three independent upper and lower gate crossings');
  t.ok(new Set(r.starts.map(v=>v[0])).size===3 && r.starts.every(v=>v[1]===55),'three full assault deployments with different objectives');
  t.ok(r.contested===0 && r.relief===12,'contests break the timer and only one relief column arrives');
  t.ok(r.lines[0][0]==='Sun court' && r.lines[1][0]==='Beacon' && r.lines[1][2]===null && r.lines[1][3]<r.lines[0][3] && !r.lines[1][4],'fallback preserves wave and clock');
  t.ok(r.lines[2][2]===1,'loss at final line ends operation');
  await page.goto(new URL('?front=waves&op=spire&seed=14&army=mass',page.url()).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.RTS,null,{timeout:90000});
  await page.click('#waveHUD [data-start="2"]');
  t.ok(await page.evaluate(()=>RTS.info().blue===217 && RTS.frontlines.sector==='Quarry'),'large army can deploy at the quarry');
  await page.click('#fight');
  const army=await page.evaluate(()=>{RTS.tick(1/30,450);return RTS.info();});
  t.log(army);
  t.ok(army.shots>0 && army.time>=14,'large army reaches contact');
};
