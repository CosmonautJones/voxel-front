module.exports=async(page,t)=>{
  await page.goto(new URL('?front=waves&op=castle&army=mass&seed=12',page.url()).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.RTS,null,{timeout:90000});
  const result=await page.evaluate(async()=>{
    const {sightOf}=await import('./js/rts/conditions.js');
    const posts=RTS.units.filter(u=>u.alive && !u.team && u.kind==='inf' && u.y>5);
    const u=posts[0];
    return {seed:RTS.frontlines.seed, posts:new Set(posts.map(u=>u.grp)).size,
      guns:new Set(RTS.units.filter(u=>u.type==='arty').map(u=>u.team)).size,
      bonus:u && sightOf(u,{y:0})-sightOf(u,{y:u.y})};
  });
  t.log(result);
  t.ok(await page.evaluate(()=>RTS.info().blue===217),'large starting roster');
  await page.click('#fight');
  const bench=await page.evaluate(()=>{
    const start=performance.now();
    RTS.tick(1/30,300);
    return {info:RTS.info(),msPerTick:(performance.now()-start)/300};
  });
  t.log(bench);
  t.ok(bench.info.shots>0,'large battle reaches contact');
  t.ok(result.seed===12,'operation seed');
  t.ok(result.posts>=2,'two distinct squads on the walls');
  t.ok(result.guns===2,'both sides have artillery');
  t.ok(result.bonus>0 && result.bonus<=8,'height advantage only against lower targets');
};
