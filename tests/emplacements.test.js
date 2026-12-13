module.exports = async (page,t)=>{
  await page.goto(new URL('?front=large',page.url()).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.RTS,null,{timeout:75000});
  const result = await page.evaluate(async()=>{
    const U = await import('./js/rts/units.js'), S = await import('./js/rts/sites.js');
    const V = await import('./js/world.js'), {VS} = await import('./js/constants.js');
    const A = RTS.actions, mounts = ()=>RTS.units.filter(u=>u.mount!=null);
    const us = mounts(), scene = us[0].model.g.parent;
    const count = ()=>scene.children.filter(c=>c.name==='Bunker turret').length;
    const placed = us.length===3 && us.every(u=>S.sites[u.mount].kind==='bunker' && !A.commandable(u.grp)
      && u.model.crew.length===2 && u.T.speed===0 && u.model.g.parent===scene);
    const start = us.map(u=>[u.x,u.y,u.z,u.aim]);
    const firing = new Set();
    A.fight(); A.setSpeed(1);
    for (let i=0;i<90;i++) {
      RTS.tick(1/30);
      for (const s of U.shots) if (s.src?.mount!=null) firing.add(s.src);
    }
    const fixed = us.every((u,i)=>u.x===start[i][0] && u.y===start[i][1] && u.z===start[i][2]);
    const active = us.some((u,i)=>firing.has(u) && Math.abs(u.aim-start[i][3])>.01);
    // Remove just the platform support, leaving the rest of the site standing.
    const [a,b] = us, x = Math.round(a.x/VS), z = Math.round(a.z/VS), y = Math.round(a.y/VS)-1;
    for (let i=-5;i<=5;i++) for (let j=-5;j<=5;j++) {
      const k = V.idx(x+i,y,z+j);
      if (V.W.mat[k]) V.delVox(k);
    }
    U.__test.kill(b);
    RTS.tick(1/30,12);
    const gone = [a,b].every(u=>!u.alive && !u.model.g.parent && !U.combat().vehicles.includes(u.V));
    A.rematch();
    const restored = count()===3 && us.every(u=>!u.model.g.parent) && mounts().length===3
      && mounts().every(u=>u.alive && U.combat().vehicles.includes(u.V));
    A.edit(); A.setMap(1);
    return {placed,fixed,active,gone,restored,clear:!count() && !mounts().length};
  });
  t.ok(result.placed,'three bunkers have paired crews and cannot receive move orders');
  t.ok(result.fixed && result.active,'turrets turn and fire while anchored to the roof');
  t.ok(result.gone,'losing roof support or taking lethal damage removes model and collision');
  t.ok(result.restored && result.clear,'rematch replaces mounts once and changing maps clears them');
};
