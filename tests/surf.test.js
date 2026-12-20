module.exports = async(page,t)=>{
  await page.goto(new URL('?front=large',page.url()).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.RTS,null,{timeout:75000});
  const result=await page.evaluate(async()=>{
    const {scene}=await import('./js/render.js');
    const {setSurf,drawSurf}=await import('./js/rts/surf.js');
    const {W,idx}=await import('./js/world.js');
    const count=()=>scene.children.filter(c=>c.name==='Beachhead surf').length;
    const start=count();
    const clock=scene.getObjectByName('Beachhead surf').material.uniforms.time;
    const time=clock.value;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const animated=clock.value>time;
    setSurf(true);
    const mesh=scene.getObjectByName('Beachhead surf');
    const u=mesh.material.uniforms;
    const active=count(), before=[...u.boats.value];
    const cell=idx(3,1,63), old=W.mat[cell];
    W.mat[cell]=0;
    drawSurf(1);
    const after=[...u.boats.value];
    W.mat[cell]=old;
    let released=0;
    for (const res of [mesh.material,mesh.geometry,u.grain.value])
      res.addEventListener('dispose',()=>released++);
    RTS.actions.setMap(1);
    const inland=count();
    RTS.actions.setMap(0);
    return {start,animated,active,before,after,released,inland,restored:count()};
  });
  t.ok(result.start===1 && result.active===1,'one sheet of surf on Beachhead after repeated setup');
  t.ok(result.animated,'waves animate during deployment');
  t.ok(result.before.every(b=>b>0) && result.after[0]<result.before[0] &&
    result.after.slice(1).every((b,i)=>b===result.before[i+1]),'damage affects foam only at the damaged hull');
  t.ok(result.released===3 && result.inland===0 && result.restored===1,'switching maps frees and recreates surf resources');
};
