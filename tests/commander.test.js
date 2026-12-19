// The red commander: left alone it builds, buys and takes ground; every order it gives is at a point, one of its own
// buildings, or an enemy its side has seen; with no room to build, it buys and takes points instead
module.exports = async (page, t) => {
  const start = map => page.evaluate(map => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMode(1); A.setMap(map); A.setCond(0); A.fight();
  }, map);
  // a skirmish run for `secs` of game time, ticked fast; what red did
  const run = secs => page.evaluate(async secs => {
    const K = await import('./js/rts/skirmish.js'), Bs = await import('./js/rts/bases.js'), C = await import('./js/rts/commander.js');
    let held = 0, barracks = false;
    for (let s = 0; s < secs && RTS.G.phase === 'battle'; s += 10) {
      // A quick HQ capture can end this economy replay before production.
      // Reset only the capture timer between ten-second slices. Keep supply,
      // losses, building damage and the production queue running normally.
      // skirmishwin.test.js covers the uninterrupted 20-second victory.
      K.SK.cap.fill(0);
      RTS.tick(1 / 30, 300);
      held = Math.max(held, K.SK.points.filter(p => p.holder === 1).length);
      barracks ||= Bs.buildings.some(b => b.team === 1 && b.kind === 'barracks' && b.done >= 1);
    }
    // fairness: each order's target against what it may know
    const pts = K.SK.points, own = (b, x, z) => b && b.team === 1 && x > b.x0 - 8 && x < b.x1 + 8 && z > b.z0 - 8 && z < b.z1 + 8;
    const bad = C.cmd.log.filter(e => e.why !== 'build').filter(e => {
      if (e.why === 'point') return !pts.some(p => Math.hypot(p.x - e.x, p.z - e.z) < 9);
      if (e.why === 'own') return !own(e.ref, e.x, e.z);   // ref: the building
      if (e.why === 'seen') { const u = RTS.units.find(u => u.id === e.ref); return !u || u.team !== 0 || u.spotT < -98; }
      if (e.why === 'hq') return !C.cmd.hqSeen;
      return true;
    });
    return { time: Math.round(RTS.G.time), phase: RTS.G.phase, held, barracks, bought: K.SK.built[1], orders: C.cmd.log.filter(e => e.why !== 'build').length,
      whys: [...new Set(C.cmd.log.map(e => e.why))], bad: bad.slice(0, 3), builds: C.cmd.log.filter(e => e.why === 'build').map(e => e.kind + ':' + e.ok) };
  }, secs);

  // commanderPlays / commanderFair: six minutes alone against a blue that only holds
  await start(2);
  const p = await run(360);
  t.ok(p.barracks && p.held >= 2 && p.bought >= 6, `commanderPlays: ${JSON.stringify(p)}`);
  t.ok(p.orders >= 6 && p.bad.length === 0, `commanderFair: ${p.orders} orders, unfair ${JSON.stringify(p.bad)}`);

  // commanderNoRoom: its zone taken up (a blue gun pit over all of it): it buys and takes points, and no build is refused
  await start(2);
  await page.evaluate(async () => {
    const Bs = await import('./js/rts/bases.js'), { ZONES, ZZ } = await import('./js/rts/config.js');
    Bs.buildings.push({ kind: 'pit', team: 0, x0: ZONES[1][0], z0: ZZ[0], x1: ZONES[1][1], z1: ZZ[1], vx0: 0, vz0: 0, vox: [], n: 0, top: 0, done: 1, site: -1, dead: false, grp: -1, chk: 0, q: [], qt: 0, rally: null, made: null });
  });
  const n = await run(180);
  t.ok(n.bought >= 4 && n.held >= 1 && n.builds.every(b => b.endsWith(':ok')), `commanderNoRoom: ${JSON.stringify(n)}`);
  await page.evaluate(() => { RTS.actions.edit(); RTS.actions.setMode(0); });
};
