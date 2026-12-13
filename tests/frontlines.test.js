module.exports=async(page,t)=>{
  const op=process.env.OP||'advance',mass=!!process.env.BIG;
  await page.goto(new URL('?front=waves&op='+op+(mass?'&army=mass':''),page.url()).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.RTS,null,{timeout:30000});
  const first=await page.evaluate(()=>RTS.info());
  t.log(first);
  t.ok(first.blue===(mass?216:54)+(['castle','siege','spire','lastlight'].includes(op)?1:0) && first.red>0,'both armies present');
  await page.click('#waveHUD [data-start="2"]');
  t.ok(await page.evaluate(()=>RTS.frontlines.start===2),'redeploy');
  await page.click('#waveHUD [data-start="1"]');
  await page.waitForTimeout(1200);
  if(process.env.SHOT) await page.screenshot({path:'work/'+op+'setup.jpg'});
  await page.click('#fight');
  const test=await page.evaluate(async()=>{
    const {deal}=await import('./js/rts/frontlines.js');
    const A=RTS.actions;
    return !A.commandable(RTS.units.find(u=>u.team).grp) && Array.from({length:50},()=>deal(false,false)).every(d=>new Set(d.map(c=>c.id)).size===3 && d.every(c=>!['medic','revive'].includes(c.id)));
  });
  t.ok(test,'only Blue commandable, no duplicate or unusable cards');
  for(let n=1;n<=5;n++){
    const status=await page.evaluate(()=>{
      const w=RTS.frontlines;
      for(let i=0;i<105 && !w.cards && RTS.G.phase==='battle';i++) RTS.tick(1/30,30);
      return [w.wave,RTS.info(),w.cards?.map(c=>c.id),RTS.G.win];
    });
    t.log(JSON.stringify(status));
    if(!status[2]) {
      t.ok(status[1].phase==='over' && status[3]!=null && n>1,'match completes after at least one draft');
      return;
    }
    await page.waitForSelector('#waveDraft[open]');
    if(process.env.SHOT && n===1) await page.screenshot({path:'work/'+op+'draft.jpg'});
    t.ok(await page.evaluate(()=>{const time=RTS.G.time;RTS.tick(1/30,60);return RTS.G.time===time && RTS.frontlines.cards.length===3;}),'three choices with clock stopped');
    const pick=['tank','revive','air','rifle','rocket','shield','engineer','medic'].find(id=>status[2].includes(id));
    await page.click('[data-card="'+pick+'"]');
    t.ok(await page.evaluate(n=>RTS.frontlines.wave===n+1 && !RTS.frontlines.cards && RTS.frontlines.history.length===n,n),'one pick resumes next wave');
  }
};
