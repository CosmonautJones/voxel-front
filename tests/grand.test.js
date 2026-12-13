module.exports = async(page,t)=>{
  await page.goto(new URL('?front=grand',page.url()).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.RTS,null,{timeout:60000});
  await page.waitForTimeout(1800);
  if(process.env.GRAND_SHOT) await page.screenshot({path:process.env.GRAND_SHOT});
  for (const i of [0,1]) {
    const a=await page.evaluate(async i=>{
      const A=RTS.actions, {W,LS,tX0}=await import('./js/world.js'), {sites}=await import('./js/rts/sites.js');
      const {hillHit,heightAt}=await import('./js/rts/terrain.js'),{canWalk,groundAt}=await import('./js/rts/nav.js');
      const {SK}=await import('./js/rts/skirmish.js');
      if(i) { A.setMode(0); A.setMap(i); }
      RTS.tick(1/30,90);
      const {chunks}=await import('./js/physics.js');
      const debris=chunks.slice(0,3).map(c=>[c.x,c.y,c.z,c.n,c.mesh?.position]);
      const start=RTS.info(), z=i?56:40, high=i?28:22;
      const tunnel=Array.from({length:23},(_,j)=>canWalk(101+j,z)).every(Boolean);
      const hill=groundAt(53,high), blocked=hillHit(36,1,high,34,0,0)<1;
      const n=sites.length,tiles=tX0.length>=W.TT, size=W.NX, solids=LS.m.count;
      if(!i){ A.fight(); RTS.tick(1/30,120); A.edit(); }
      A.setMode(1); RTS.tick(1/30,90);
      return {hqChunks:chunks.slice(0,4).map(c=>[c.n,c.mesh.position]),hqDebris:RTS.info().bodies,debris,start,n,tiles,size,solids,tunnel,hill,blocked,points:SK.points.length,hqs:SK.hqBox.every(Boolean)};
    },i);
    t.log(JSON.stringify(a));
    t.ok(a.size===1120 && a.tiles && a.solids<1000000,'extended grid and block capacity');
    t.eq(a.hqDebris,0,'skirmish remains stable');
    t.eq(a.start.bodies,0,'no spontaneous collapses');
    t.ok(a.tunnel && a.hill>3 && a.blocked,'clear passage and elevated terrain');
    t.ok(a.n>=24 && a.points===5 && a.hqs,'towns and both skirmish bases');
    if(!i)t.ok(a.start.blue+a.start.red>=500,'both armies loaded');
  }
};
