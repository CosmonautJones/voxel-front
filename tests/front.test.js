module.exports = async(page,t)=>{
  await page.goto(new URL('?front=large',page.url()).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.RTS,null,{timeout:20000});
  await page.waitForTimeout(1400);
  if (process.env.FRONT_SHOT) await page.screenshot({path:process.env.FRONT_SHOT,quality:87});
  const a = await page.evaluate(async()=>{
    const {W, tX0} = await import('./js/world.js'), {MAP_M} = await import('./js/rts/config.js');
    const A=RTS.actions, start=RTS.info(), bytes=W.mat.byteLength+W.hp.byteLength+W.sup.byteLength+W.seenB.byteLength;
    A.fight();RTS.cam.director=false;
    RTS.tick(1/30,30*35); A.setSpeed(0);
    const far=RTS.units.filter(u=>u.alive && u.team===0 && u.x>54).length;
    return {start,now:RTS.info(),far,bytes,ms:RTS.G.battleMs/RTS.G.battleN,tiles:tX0.length>=W.TT,size:MAP_M};
  });
  t.log(JSON.stringify(a));
  t.ok(a.size===160 && a.tiles && a.bytes<230000000,'extended board covers every physics tile within memory budget');
  t.ok(a.start.blue>=250 && a.start.red>=250 && a.far>20 && a.now.shots>0,'landing advances inland and reaches contact');
  const b=await page.evaluate(async()=>{
    const A=RTS.actions, {SK}=await import('./js/rts/skirmish.js');
    A.edit(); A.setMap(1); A.setMode(1);
    return [RTS.info().map,SK.points.length,SK.hqBox.every(Boolean),SK.points.some(p=>p.z>120)];
  });
  t.ok(b.join()==='Heartland,5,true,true','large skirmish '+b.join());
};