module.exports=async(page,t)=>{
  await page.goto(new URL('?front=grand',page.url()).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.RTS,null,{timeout:90000});
  const r=await page.evaluate(async()=>{
    const N=await import('./js/rts/nav.js'), {clear}=await import('./js/rts/spots.js');
    const {fieldTo}=await import('./js/rts/routes.js');
    const {W,idx,delVox}=await import('./js/world.js');
    const A=RTS.actions;
    A.clearSide(0); A.clearSide(1); A.setMap(2);
    const F=new Float32Array(N.walk.length);
    const flood=()=>N.fillField(F,[86.5,96.5],false);
    flood();
    const yard=N.cellOf(103,96), near=N.cellOf(88,99);
    const costs=[F[yard],F[near]];
    const direct=clear(103.5,96.5,86.5,96.5);
    const cliff=clear(88.5,99.5,87.5,99.5);
    const slope=N.groundAt(93.5,96.5), crest=N.groundAt(87.99,99.5);
    const decks=[[86,96],[86,128],[138,96],[138,128],[105,82],[118,82],[105,142],[118,142]];
    const fromCenter=new Float32Array(F.length);
    N.fillField(fromCenter,[112,112],false);
    const routes=decks.map(([x,z])=>[N.groundAt(x+.5,z+.5),fromCenter[N.cellOf(x,z)]]);
    A.place('rifle',0,102.5,96);
    const grp=RTS.G.placements.at(-1).grp;
    A.place('rifle',1,213,213);
    const far=RTS.G.placements.at(-1).grp;
    A.fight(); A.hold([far]); A.order([grp],86.5,96);
    RTS.tick(1/30,480);
    const at=()=>RTS.units.filter(u=>u.grp===grp).map(u=>[u.x,u.y,u.z].map(n=>+n.toFixed(1)));
    const up=at();
    A.order([grp],102.5,96);
    RTS.tick(1/30,480);
    const down=at();
    A.setSpeed(0);
    const version=N.nav.ver;
    const previous=fieldTo(86.5,96.5,false)?.[yard];
    // A horizontal gap across the middle of the flight. A disconnected
    // rampart must not remain accessible through the side of a wall.
    for(let x=94*5;x<96*5;x++)for(let z=94*5;z<98*5;z++)for(let y=0;y<30;y++){
      const k=idx(x,y,z); if(W.mat[k]) delVox(k);
    }
    N.navAround(95,96,4); flood();
    const gap=[N.groundAt(95.5,96.5),N.nav.ver>version,F[yard],clear(103.5,96.5,86.5,96.5)];
    const next=fieldTo(86.5,96.5,false)?.[yard];
    return {previous,next,costs,direct,cliff,slope,crest,routes,up,down,gap};
  });
  t.log(JSON.stringify(r));
  t.ok(r.direct && !r.cliff && r.crest>5.9 && r.slope>3 && r.slope<4,'continuous ramp and abrupt drop at wall edge');
  t.ok(r.routes.every(([height,cost])=>height>5.9 && cost<90),'eight stair flights connect to the courtyard');
  t.ok(r.costs[0]<40 && r.costs[1]>25,'a ground squad must reach stairs instead of moving through stone');
  t.ok(r.up.filter(([x,y])=>x<88 && y>5.8).length>=5,'squad climbs onto walkway');
  t.ok(r.down.filter(([x,y])=>x>=101 && y<.3).length>=5,'squad returns down the stairs');
  t.ok(r.previous<40 && r.next>1e8,'a destroyed deck invalidates a fresh cached route');
  t.ok(r.gap[0]<.2 && r.gap[1] && r.gap[2]>1e8 && !r.gap[3],'removing treads invalidates both the route and the direct shortcut');
};
