module.exports=async(page,t)=>{
  await page.goto(new URL('?front=grand',page.url()).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.RTS,null,{timeout:90000});
  const result=await page.evaluate(async()=>{
    const N=await import('./js/rts/nav.js'), {W,idx,delVox}=await import('./js/world.js');
    const A=RTS.actions;
    A.clearSide(0); A.clearSide(1); A.setMap(2);
    const F=new Float32Array(N.walk.length);
    const gates=[[86,112],[138,112],[112,82],[112,142]];
    const levels=gates.map(([x,z])=>[N.groundAt(x,z),N.groundAt(x,z,6)]);
    const cost=()=>{
      N.fillField(F,[86,121],false);
      return [F[N.cellOf(86,102)],N.costAt(F,N.cellOf(86,112),6),F[N.cellOf(86,112)]];
    };
    // Temporarily obstruct the lower cell alone, then restore its columns.
    const barrier=[];
    for(let x=430;x<435;x++)for(let z=560;z<565;z++)for(let y=0;y<8;y++){
      const k=idx(x,y,z);
      barrier.push([k,W.mat[k]]); W.mat[k]=1;
    }
    N.navAround(86,112,2);
    const blocked=!N.canWalk(86,112) && cost()[0]<21;
    for(const [k,value] of barrier) W.mat[k]=value;
    N.navAround(86,112,2);
    const before=cost();
    A.place('rifle',0,86,102);A.place('rifle',0,76,112);A.place('rifle',1,210,210);
    const [top,low,far]=RTS.G.placements.map(p=>p.grp);
    A.fight();A.hold([far]);A.order([top],86,122);A.order([low],96,112);
    let overlap=false, wrong=false;
    for(let i=0;i<360;i++){
      RTS.tick(1/30,1);
      const upper=new Set();
      for(const u of RTS.units){
        if(u.grp===top && u.z>=108 && u.z<116){
          if(u.y<5) wrong=true;
          upper.add(N.cellOf(u.x,u.z));
        }
        if(u.grp===low && u.y>1) wrong=true;
      }
      if(RTS.units.some(u=>u.grp===low && upper.has(N.cellOf(u.x,u.z)))) overlap=true;
    }
    const arrived=RTS.units.filter(u=>u.grp===top && u.z>116 && u.y>5 || u.grp===low && u.x>88 && u.y<1).length;
    const positions=RTS.units.slice(0,12).map(u=>[u.x,u.y,u.z].map(Math.round));
    const walker=RTS.units.find(u=>u.grp===top);
    A.hold([top,low]);
    Object.assign(walker,{x:86.5,y:6,z:112.5});
    for(let x=84*5;x<88*5;x++)for(let z=111*5;z<114*5;z++)for(let y=10;y<40;y++){
      const k=idx(x,y,z); if(W.mat[k]) delVox(k);
    }
    N.navAround(86,112,5);
    const after=cost();
    N.fillField(F,[96,112],false);
    const road=F[N.cellOf(76,112)];
    RTS.tick(1/30,45);
    const fall=walker.y;
    A.order([top],86,102);
    // Observe arrival before automatic hunt resumes after regrouping.
    let detour=0;
    for(let i=0;i<45 && detour<6;i++){
      RTS.tick(1/30,30);
      detour=Math.max(detour,RTS.units.filter(u=>u.grp===top && u.y>5 && u.z<108).length);
    }
    return {blocked,detour,levels,before,after,road,overlap,wrong,arrived,positions,fall};
  });
  t.log(JSON.stringify(result));
  t.ok(result.blocked,'obstructing the road leaves the upper path open');
  t.ok(result.levels.every(([a,b])=>a<1 && b===6),'all four roads run beneath walkways');
  t.ok(result.before[0]<21 && result.before[1]<11 && result.before[2]>30,'distinct costs at the same coordinates');
  t.ok(result.overlap && !result.wrong,'two moving squads share a cell on different levels');
  t.ok(result.arrived>=10,'both groups cross');
  t.ok(result.after[0]>50 && result.after[0]<1e8 && result.road<22,'broken bridge reroutes upper path and preserves road');
  t.ok(result.detour>=4,'survivors reach the opposite wing by stairs');
  t.ok(result.fall<1,'lost support drops walker to road');
};
