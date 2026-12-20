// Exercise the same height field through rendering, cursor picks, movement and map changes.
module.exports = async (page, t) => {
  await page.goto(new URL('?front=large',page.url()).href, {waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.RTS,null,{timeout:75000});
  if (process.env.BLUFF_SHOT) {
    await page.waitForTimeout(1500);
    await page.screenshot({path:process.env.BLUFF_SHOT});
  }
  const result = await page.evaluate(async()=>{
    const {heightAt, hillHit, reliefTop} = await import('./js/rts/terrain.js');
    const {stepCam, cam, groundPick} = await import('./js/rts/camera.js');
    const {camera} = await import('./js/render.js');
    const {shieldMask,canWalk, groundAt, rough, cellOf} = await import('./js/rts/nav.js');
    const {WPN} = await import('./js/rts/config.js');
    const {seesFrom,blast} = await import('./js/rts/units.js');
    const roads = [40,80,120].every(z=>Array.from({length:29},(_,i)=>37+i).every(x=>canWalk(x,z)&&heightAt(x,z)<.01));
    const crest = heightAt(50,20), ridge = hillHit(37,7,20,27,0,0);
    const across = z => seesFrom(37,z,{x:64,y:0,z,kind:'inf',T:{r:.35}});
    const hidden = !across(20), visible = across(80);
    const slower = rough[cellOf(43,20)] > rough[cellOf(43,40)];
    let err=0, clearance=100;
    for (let i=0; i<16; i++) {
      const yaw=i*Math.PI/8;
      Object.assign(cam,{tx:50,gx:50,tz:20,gz:20,yaw,gyaw:yaw,dist:16,gdist:16,pitch:.35,gpitch:.35,director:false});
      stepCam(0,1); camera.updateMatrixWorld();
      clearance=Math.min(clearance,camera.position.y-heightAt(camera.position.x,camera.position.z));
      const p=groundPick(innerWidth/2, innerHeight/2);
      err=Math.max(err,Math.abs(p.y-heightAt(p.x,p.z)),Math.abs(p.y-crest));
    }
    blast(50,crest,20,WPN.arty,0,null);
    const crater=crest-heightAt(50,20), cover=shieldMask(50,20,50,30);
    const A=RTS.actions;
    A.setMap(1); const reset=heightAt(50,20);
    A.setMap(0); const restored=heightAt(50,20);
    A.clearSide(0); A.clearSide(1);
    A.place('rifle',0,30,20); A.addPoint(RTS.G.placements.at(-1).grp,50,20);
    A.place('rifle',1,145,120); A.fight();
    let climbed=0;
    for(let i=0;i<60;i++){
      RTS.tick(1/30,10);
      for (const u of RTS.units) if(!u.team && Math.abs(u.y-groundAt(u.x,u.z))<.6) climbed=Math.max(climbed,u.y);
    }
    return {cover,roads,crest,reliefTop,ridge,hidden,visible,slower,err,clearance,crater,reset,restored,climbed};
  });
  t.log(result);
  const r=result;
  t.ok(r.crest>9 && r.reliefTop>r.crest && r.ridge<1,'high coastal relief intercepts segments above 6 m');
  t.ok(r.hidden && r.visible && r.roads,'three open road cuts and a true sight barrier elsewhere');
  t.ok(r.slower && r.climbed>8,'a squad can climb the slower bluff face');
  t.ok(r.clearance>.45 && r.err<.08,'close camera and cursor follow high ground');
  t.ok((r.cover&1)!==0,'a crater on elevated ground provides cover');
  t.ok(r.crater>.7 && !r.reset && r.restored===r.crest,'blast into the crest and reset when changing maps');
};
