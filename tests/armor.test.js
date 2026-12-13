// Use the regular squad AI and event loop. Mute other damage to isolate the HP change.
module.exports = async (page, t) => {
  for (const [type, team, friend] of [['rifle', 0, false], ['engineer', 1, false], ['rifle', 0, true]]) {
    const r = await page.evaluate(async ([type, team, friend]) => {
      const N = await import('./js/rts/grenades.js'), T = await import('./js/rts/tactics.js');
      const A = RTS.actions;
      if (RTS.G.phase !== 'setup') A.edit();
      A.setMode(0); A.setMap(2); A.clearSide(0); A.clearSide(1);
      if (!RTS.place(type, team, team ? 84 : 12, 50) || !RTS.place('tank', 1-team, team ? 12 : 84, 50))
        throw new Error('armor fixture placement');
      A.fight();
      const squad = RTS.units.filter(u => u.team === team), tank = RTS.units.find(u => u.kind === 'tank');
      const before = tank.hp, thrown = N.stats.thrown, bursts = N.stats.bursts.length;
      for (const u of RTS.units) u.cd = u.mgCd = 99;
      for (let i = 0; i < 5 * 30; i++) {
        tank.x = 43; tank.z = 49;
        squad.forEach((u, j) => { u.x = 28; u.z = 45 + j * 2; });
        if (friend) { squad[0].x = 43; squad[0].z = 54; }
        RTS.tick(1/30, 1);
      }
      return { thrown: N.stats.thrown-thrown, bursts: N.stats.bursts.length-bursts,
        left: T.squadOf(squad[0].grp).nades, loss: (before-tank.hp)/before };
    }, [type, team, friend]);
    const label = type + ' vs tank ' + JSON.stringify(r);
    if (friend) t.ok(!r.thrown && r.left === 3 && !r.loss, 'friendly nearby ' + label);
    else {
      t.ok(r.thrown === 1 && r.bursts === 1 && r.left === (type === 'rifle' ? 2 : 1), 'shared inventory ' + label);
      t.ok(r.loss > .02 && r.loss < .25, 'partial damage ' + label);
    }
  }
};
