module.exports=async(page,t)=>{
  await page.goto(new URL('?front=grand&start=clash&army=mass',page.url()).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.RTS,null,{timeout:75000});
  const r=await page.evaluate(()=>{
    const A=RTS.actions,start=RTS.info(), forward=RTS.G.placements.filter(p=>p.forward).length;
    A.fight(); RTS.tick(1/30,90);
    const fight=RTS.info();
    A.rematch();
    return {start,forward,fight,again:RTS.info(),teams:[0,1].map(t=>RTS.units.filter(u=>u.team===t && u.type==='engineer').length)};
  });
  t.log(JSON.stringify(r));
  t.ok(r.teams.every(n=>n>=6),'both forces include engineers');
  t.ok(r.start.blue+r.start.red===910 && r.forward===10,'five street encounters');
  t.ok(r.fight.shots>0 && r.again.blue===r.start.blue && r.again.red===r.start.red,'immediate action and repeatable setup');
};
