// Isolated hands validate rewards independently of random draws and split-second battle outcomes.
module.exports=async(page,t)=>{
  await page.goto(new URL('?front=waves&op=defend',page.url()).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.RTS,null,{timeout:60000});
  const report=await page.evaluate(async()=>{
    const {operation,deal}=await import('./js/rts/frontlines.js');
    const {__test,onBlast}=await import('./js/rts/units.js');
    const {plans}=await import('./js/rts/routes.js');
    const {G,actions:A,units}=RTS;
    A.fight();A.setSpeed(0);
    const pool=new Map(),out={};
    for(let i=0;i<200;i++)for(const c of deal(true,true,()=>i/200))pool.set(c.id,c);
    const live=()=>units.filter(u=>u.alive && !u.team);
    for(const [id,card] of pool){
      const run=operation('defend',G,A);
      run.deploy(0);run.start();
      const lost=live()[0].grp;
      for(const u of live()) if(u.grp===lost) __test.kill(u);
      const L=live()[0]; L.hp=20;
      A.hold([L.grp]);
      run.step(43);
      const before=live().length;
      run.state.cards=[card];
      const rejected=!run.pick('unknown');
      const accepted=run.pick(id) && !run.pick(id);
      const added=live().length-before;
      const reserves=Math.ceil((70-before)/6)*6;
      const held=plans.get(L.grp)?.explicitHold;
      const counts={rifle:12,engineer:6,rocket:3,ally:18,revive:6,tank:1};
      let effect=added===reserves+(counts[id]||0);
      if(id==='shield')effect&&=L.hp===50;
      if(id==='medic')effect&&=L.hp===100;
      if(id==='ally')effect&&=live().filter(u=>u.ally && !A.commandable(u.grp)).length===18;
      if(id==='tank')effect&&=live().some(u=>u.kind==='tank');
      if(id==='air'){
        const orig=onBlast.f;let n=0;
        onBlast.f=()=>n++;
        run.step(4);effect&&=n===0;
        run.step(1);run.step(.4);run.step(.4);
        onBlast.f=orig;
        effect&&=n===3;
      }
      out[id]=!!(held && rejected && accepted && effect);
    }
    return out;
  });
  t.eq(Object.keys(report).length,9,'nine cards reachable');
  for(const [key,value] of Object.entries(report))t.ok(value,key+' applies once and preserves Hold');
};
