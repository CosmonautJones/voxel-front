// A house order by itself is not a target. A spotted occupant can trigger one
// dynamic job, using the same destructible wall and door records as a click.
module.exports = async (page, t) => {
  const result = await page.evaluate(async () => {
    const A = RTS.actions, R = await import('./js/rts/routes.js'), B = await import('./js/rts/breach.js');
    const { sites } = await import('./js/rts/sites.js'), T = await import('./js/rts/tactics.js');
    let seed = 42;
    Math.random = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
    A.setMap(0); A.clearSide(0); A.clearSide(1);
    const i = sites.findIndex(s=>Math.abs(s.x0-54)<.01 && Math.abs(s.z0-64)<.01);
    for (const [type,team,x,z] of [['rifle',1,84,68],['engineer',0,24,68],['engineer',0,21,57],['engineer',0,22,78]])
      if (!RTS.place(type,team,x,z)) throw new Error('cannot place '+[type,x,z]);
    const [enemy,a,b,c] = RTS.G.placements;
    enemy.occ = i;
    A.fight(); RTS.tick(1/30,1);
    for (const u of RTS.units) { u.cd = 99; T.squadOf(u.grp).nades = 0; }
    A.hold([a.grp]);
    const def = RTS.units.find(u=>u.grp===enemy.grp);
    def.spotT=0;
    RTS.tick(1/30,25);
    const reservation = B.breaches.length;
    const slot = sites[i].slots[0];
    Object.assign(def, {slot, slotQ:slot, x:slot.x, z:slot.z, spotT:1}); slot.by=def.id;
    RTS.tick(1/30,22);
    const first = B.breaches[0];
    const count = B.breaches.length, held = R.plans.get(a.grp).explicitHold;
    const before = first && B.openShare(first);
    for (let k=0; k<26 && first?.state!=='blown'; k++) RTS.tick(1/30,30);
    return { reservation, count, held, assigned:first?.si===i && [b.grp,c.grp].includes(first.grp),
      before, after:first && B.openShare(first), state:first?.state, total:B.breaches.length,
      resumed:R.plans.get(first?.grp)?.mode, clean:!b.breach && !c.breach };
  });
  t.log(result);
  t.eq(result.reservation,0,'no job for an empty reserved site');
  t.ok(result.count===1 && result.assigned && result.held,'one available squad responds and explicit hold persists');
  t.ok(result.before<.6 && result.after>.9 && result.state==='blown','the ordinary destruction loop opens the occupied building');
  t.ok(result.total===1 && result.resumed==='hunt' && result.clean,'engineers resume play without changing rematch orders');

  const abandoned = await page.evaluate(async () => {
    const R = await import('./js/rts/routes.js'), B = await import('./js/rts/breach.js');
    const { sites } = await import('./js/rts/sites.js');
    RTS.actions.rematch();
    const enemy = RTS.G.placements[0];
    const def = RTS.units.find(u=>u.grp===enemy.grp), slot = sites[enemy.occ].slots[0];
    Object.assign(def, {slot, slotQ:slot, x:slot.x, z:slot.z, spotT:0}); slot.by=def.id;
    R.stepPlans(1/30,RTS.units,0);
    const job = B.breaches[0], before = job?.state;
    R.reorder({...enemy, occ:-1, route:[[84,68]]}, RTS.units);
    for(let n=1;n<=30;n++) R.stepPlans(1/30,RTS.units,n/30);
    return {before,after:job?.state,mode:R.plans.get(job?.grp)?.mode};
  });
  t.log(abandoned); t.ok(abandoned.before==='go' && abandoned.after==='off' && abandoned.mode==='hunt','abandoned site releases an en-route engineer');

  // Equal groups in parallel lanes. Only the first two are moving together.
  const rally = await page.evaluate(async () => {
    const A = RTS.actions, T = await import('./js/rts/tactics.js'), U = await import('./js/rts/units.js');
    A.edit(); A.setMode(0); A.setMap(2); A.clearSide(0); A.clearSide(1);
    for (const z of [30,42,54,66]) RTS.place('rifle',0,12,z);
    RTS.place('rifle',1,86,50);
    A.fight();
    const groups = RTS.G.placements.map(p=>RTS.units.filter(u=>u.grp===p.grp));
    A.hold([groups[3][0].grp]);
    const enemy=groups[4][0];
    for(const u of RTS.units) { u.think=99; u.cd=99; }
    // Keep a contact just beyond reach without a shot or a casualty changing the measurement.
    for (let i=0;i<3;i++) groups[i].forEach((u,j)=>{
      u.x=12-(j%3)*2; u.z=[46,50,68][i]+Math.floor(j/3)*2;
      u.tgt=enemy; u.los=true;
    });
    enemy.x=42; enemy.z=50;
    T.sawEnemy(groups[0][0],enemy); T.sawEnemy(groups[1][0],enemy); T.sawEnemy(groups[2][0],enemy);
    RTS.tick(1/30,15);
    const moving=groups.slice(0,3).map(g=>g.filter(u=>u.goal && u.moving>.5).length);
    for (const i of [0,2]) U.__test.suppress(groups[i][0],1,enemy);
    RTS.tick(1/30,90);
    const pinned=groups.slice(0,3).map(g=>g[0].pinned);
    const ret=A.order([groups[0][0].grp],7,33);
    RTS.tick(1/30,8);
    return {moving,pinned,ret,manual:groups[0].every(u=>!u.goal && u.plan?.forced),
      held:groups[3].every(u=>!u.goal && u.plan?.explicitHold)};
  });
  t.log(rally);
  t.ok(rally.moving[0]>3 && rally.moving[1]>3 && rally.moving[2]<=3,'nearby free squads advance together, isolated squad keeps alternating');
  t.ok(!rally.pinned[0] && rally.pinned[2],'nearby allies help a squad recover from a pause sooner');
  t.ok(rally.held && rally.ret==='ok' && rally.manual,'hold and player movement override initiative');
};
