module.exports = async(page,t)=>{
  await page.click('#gear');
  for(const mode of ['performance','max','auto']){
    await page.selectOption('#quality',mode);
    await page.waitForTimeout(180);
    const r = await page.evaluate(async()=>{
      const {renderer,sun}=await import('./js/render.js');
      return [RTS.info().quality,renderer.getPixelRatio(),sun.shadow.mapSize.x];
    });
    t.ok(r[0]===mode && r[1]>0 && r[1]<=2 && r[2]<=4096, JSON.stringify(r));
  }
  await page.click('#gear');
  await page.click('#hub');
  await page.click('#scale');
  await page.waitForFunction(()=>window.RTS && RTS.info().map==='Beachhead');
  await page.click('#hub');
  await page.click('#mass');
  await page.waitForFunction(()=>window.RTS && location.search.includes('army=mass'));
  const r=await page.evaluate(()=>{
    const start=RTS.info();
    RTS.actions.fight(); RTS.cam.director=false;
    RTS.tick(1/30,30*32); RTS.actions.setSpeed(0);
    return {start,now:RTS.info(),ms:RTS.G.battleMs/RTS.G.battleN};
  });
  t.log(JSON.stringify(r));
  t.ok(r.start.blue===455 && r.start.red===455 && r.now.shots>0,'910 units reach battle');
};