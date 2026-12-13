module.exports=async(page,t)=>{
  await page.goto(new URL('?front=large',page.url()).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.RTS,null,{timeout:90000});
  const result=await page.evaluate(async()=>{
    const {sites,siteAlive}=await import('./js/rts/sites.js'),{canStand}=await import('./js/rts/units.js');
    const {canWalk,doorOpen,groundAt,cellOf,coverToward,fillField,walk}=await import('./js/rts/nav.js');
    const {W,idx}=await import('./js/world.js');
    const A=RTS.actions; A.clearSide(1); A.clearSide(0); RTS.tick(1/30,90);
    const initial=RTS.info();
    const bunkers=sites.filter(s=>s.kind==='bunker').map(s=>{
      const i=sites.indexOf(s), z=(s.z0+s.z1)/2, x=(s.x0+s.x1)/2;
      const F=new Float32Array(walk.length);fillField(F,[x,z],true);
      const spawn=canStand('rifle',1,58,z);
      A.place('rifle',1,58,z);const p=RTS.G.placements.at(-1);p.occ=i;
      let roof=0;
      for(let a=-7;a<7;a++) for(let b=-7;b<7;b++) if(W.mat[idx(x*5+a,15,z*5+b)] && !W.mat[idx(x*5+a,16,z*5+b)]) roof++;
      return {x,z,spawn,roof,alive:siteAlive(i),slots:s.slots.length,front:s.slots.filter(q=>q.dx===-1).length,
        doors:s.doors.filter(k=>doorOpen[k]).length,cost:F[cellOf(58,z)],group:p.grp};
    });
    const roads=[40,80,120].every(z=>Array.from({length:9},(_,k)=>56+k).every(x=>canWalk(x,z)&&groundAt(x,z)<.03));
    const cover=coverToward(25.5,13,47,13);
    A.place('rifle',0,10,147);
    const observer=RTS.G.placements.at(-1).grp;
    A.fight(); A.hold([observer]); RTS.tick(1/30,540); A.setSpeed(0);
    for(const b of bunkers)b.inside=RTS.units.filter(u=>u.grp===b.group&&u.slot).length;
    if (bunkers.length) Object.assign(RTS.cam,{director:false,gx:51,gz:bunkers[0].z,gpitch:.61,gyaw:-1.97,gdist:30});
    return {initial,bunkers,roads,cover};
  });
  t.log(JSON.stringify(result));
  t.eq(result.initial.bodies,0,'no loose bunker or landing craft pieces on load');
  t.eq(result.bunkers.length,3,'three registered bunkers');
  t.ok(result.bunkers.every(b=>b.alive&&b.roof===196&&b.front>=6&&b.doors>=1),'bunker roofs, windows and doors are usable');
  t.ok(result.roads&&result.bunkers.every(b=>b.spawn&&b.cost<24),'open crossings and access from every courtyard');
  t.ok(result.cover>=.5,'beachside cover read by the simulation');
  t.ok(result.bunkers.every(b=>b.inside>=5),'each bunker accepts a squad');
  if(process.env.FORT_SHOT){await page.waitForTimeout(1000);await page.screenshot({path:process.env.FORT_SHOT});}
};
