module.exports = async(page,t)=>{
  await page.goto(new URL(process.env.MASS_REPLAY ? '?front=large&army=mass' : '?front=large',page.url()).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.RTS);
  for (const [width,height] of [[320,568],[390,844],[640,360],[1280,720]]) {
    await page.setViewportSize({width,height});
    await page.waitForTimeout(200);
    const visible=await page.evaluate(()=>[...document.querySelectorAll('#landing button')].every(b=>{
      const r=b.getBoundingClientRect();
      return r.width>0 && r.bottom<=innerHeight && b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }));
    t.ok(visible,'sector shortcuts reachable at '+width);
    if (process.env.BEACH_SHOT) await page.screenshot({path:'work/b'+width+'.jpg'});
  }
  const b=page.locator('#landing button').nth(1);
  await b.click();
  t.ok(await page.evaluate(()=>RTS.landing.focus===1 && RTS.cam.gz===80 && !RTS.cam.director),'focus Causeway');
  await b.click();
  t.ok(await page.evaluate(()=>RTS.landing.focus===-1),'restore overview');
  const checks=await page.evaluate(async()=>{
    const {stepLanding,landing:L,resetLanding}=await import('./js/rts/landing.js');
    const blue=L.points.slice(0,2).map(({x,z})=>({team:0,kind:'inf',x,z,alive:true}));
    const red={...blue[1],team:1};
    stepLanding(5,[...blue,red]);
    const tie=L.secured===1 && L.disabled===3;
    stepLanding(5,blue);
    const holding=stepLanding(20,[])===null && L.hold>0;
    stepLanding(11,[red]);
    const lost=L.hold===0 && L.secured===1;
    const win=stepLanding(6,blue)===null && stepLanding(40,[])===0;
    resetLanding(RTS.G.placements);
    const timeout=stepLanding(240,[])===1;
    resetLanding(RTS.G.placements);
    return [tie,holding,lost,win,timeout];
  });
  t.ok(checks.every(Boolean),'tie, hold, recapture, win and timeout '+checks);
  const fit=await page.evaluate(()=>{
    const A=RTS.actions;
    const group=RTS.G.placements.filter(p=>!p.team).map(p=>p.grp);
    A.addGroupPoint(group,120,80,'line');
    const positions=group.map(g=>A.placementOf(g).route?.at(-1));
    const distinct=new Set(positions.map(a=>JSON.stringify(a))).size;
    group.forEach(g=>A.undoPoint(g));
    return distinct/group.length;
  });
  t.ok(fit>.9,'oversized army spreads across distinct slots '+fit);
  if (process.env.REPLAY) t.log(await page.evaluate(()=>{
    const A=RTS.actions; A.fight();RTS.cam.director=false;
    const out=[];
    const roofs=RTS.units.filter(u=>u.mount!=null);
    for(let i=0;i<25 && RTS.G.phase==='battle';i++){
      RTS.tick(1/30,300);
      const {time,blue,red,shots}=RTS.info();
      out.push([time,blue,red,shots,RTS.landing.secured,RTS.landing.disabled,RTS.G.win,roofs.map(u=>Math.round(u.hp))]);
    }
    A.edit();return JSON.stringify(out);
  }));
  await page.evaluate(()=>{
    const A=RTS.actions;
    A.fight(); A.setSpeed(0);
    const g=RTS.units.find(u=>!u.team && u.kind==='inf').grp;
    A.selectSquad(g);
  });
  await page.click('#stance');
  t.ok(await page.evaluate(()=>RTS.units.find(u=>u.grp===RTS.ui.sel).plan.explicitHold),'Hold freezes selection');
  await page.click('#stance');
  t.ok(await page.evaluate(()=>RTS.units.find(u=>u.grp===RTS.ui.sel).plan.mode==='hunt'),'Advance restores initiative');
};
