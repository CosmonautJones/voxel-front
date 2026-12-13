module.exports=async(page,t)=>{
  await page.goto(new URL('?front=grand&start=clash&army=mass',page.url()).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.RTS,null,{timeout:75000});
  const r=await page.evaluate(()=>{
    const A=RTS.actions,start=RTS.info(), forward=RTS.G.placements.filter(p=>p.forward).length;
    A.fight(); RTS.tick(1/30,90);
    const fight=RTS.info();
    A.rematch();
    return {start,forward,fight,again:RTS.info()};
  });
  t.log(JSON.stringify(r));
  t.ok(r.start.blue+r.start.red===910 && r.forward===10,'five street encounters');
  t.ok(r.fight.shots>0 && r.again.blue===r.start.blue && r.again.red===r.start.red,'immediate action and repeatable setup');
};
