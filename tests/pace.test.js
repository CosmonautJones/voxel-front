// Automatic route endpoints, player edits and pressure on the shared path budget.
module.exports = async (page, t) => {
  const res = await page.evaluate(async () => {
    const A = RTS.actions, T = await import('./js/rts/tactics.js'), R = await import('./js/rts/routes.js');
    A.setMap(2); A.clearSide(0); A.clearSide(1);
    for (const z of [12, 24, 36, 48, 60, 72]) {
      if (!RTS.place('rifle', 0, 12, z)) throw new Error('pace fixture ' + z);
      const p = RTS.G.placements.at(-1);
      p.route = [[12,z]];
      p.autoEnd = p.route[0];
    }
    RTS.place('rifle', 1, 88, 86);
    const ps = RTS.G.placements;
    A.addPoint(ps[2].grp, 14, 36);
    A.fight(); A.hold([ps[1].grp, ps[6].grp]);
    RTS.tick(1/30, 6*30);
    const modes = ps.map(p => R.plans.get(p.grp)?.mode);
    const own = RTS.units.filter(u => !u.team);
    const advanced = own.filter(u => u.grp === ps[0].grp).some(u => u.x > 17);
    const held = own.filter(u => u.grp === ps[1].grp).every(u => u.x < 17);
    A.edit(); A.clearSide(0); A.clearSide(1);
    for (const z of [12, 24, 36, 48, 60, 72]) RTS.place('rifle', 0, 12, z);
    RTS.place('rifle', 1, 88, 86); A.fight();
    const leaders = RTS.G.placements.slice(0,6).map(p => RTS.units.find(u => u.grp === p.grp));
    const contacts = leaders.map(u => ({alive:true, team:1, kind:'inf', x:u.x+32,z:u.z}));
    // All six requests land together. The path service can only fill two fields per tick.
    T.clearTactics();
    leaders.forEach((u,i) => T.sawEnemy(u,contacts[i]));
    const step = () => { R.stepPlans(1/30, RTS.units); T.stepTactics(1/30,RTS.units); };
    step();
    const ready = () => leaders.filter(u => T.squadOf(u.grp).goal).length;
    const first = ready();
    for(let i=0;i<20;i++) step();
    const later = ready();
    contacts.forEach(e => e.alive = false);
    for(let i=0;i<70;i++) step();
    return {modes,advanced,held,first,later,stale:leaders.filter(u => T.actOf(u.grp)).length};
  });
  t.log(res);
  t.ok(res.modes[0]==='hunt' && res.advanced, 'free squads move beyond quiet automatic waypoints');
  t.ok(res.modes[1]==='hold' && res.held && res.modes[2]==='hold','explicit hold and extended setup route stay put');
  t.ok(res.first<=2 && res.later===6,'deferred path requests find a new goal before the next full second');
  t.eq(res.stale,0,'eliminated contacts release the squad');
};
