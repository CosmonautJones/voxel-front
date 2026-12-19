// Stand-offs: when no one has seen anyone for a minute and a half (or a minute since the last contact), the stronger
// side — or both, if they are even — gives up its buildings and perches and goes looking for the enemy.
module.exports = async (page, t) => {
  // squads in the Village's westmost and eastmost houses, in fog (sight 18 m) so the houses cannot see each other
  const camp = (blue, red) => page.evaluate(async ([blue, red]) => {
    const A = RTS.actions, S = await import('./js/rts/sites.js');
    if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0); A.setCond(3); A.clearSide(0); A.clearSide(1);
    const held = S.sites.map((s, i) => [s, i]).filter(([s]) => s.slots.length && s.kind === 'house');
    const west = held.sort((a, b) => a[0].x0 - b[0].x0).map(h => h[1]), east = [...west].reverse();
    const put = (type, team, x, z, site) => {
      if (!RTS.place(type, team, x, z)) throw new Error('cannot place ' + [type, x, z]);
      const s = S.sites[site]; if (site >= 0) A.addPoint(RTS.G.placements.at(-1).grp, (s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2);
    };
    blue.forEach(([type, x, z, k]) => put(type, 0, x, z, k < 0 ? -1 : west[k]));
    red.forEach(([type, x, z, k]) => put(type, 1, x, z, k < 0 ? -1 : east[k]));
    A.fight();
    return RTS.G.placements.map(p => [p.team, p.type, p.grp, p.occ ?? -1]);
  }, [blue, red]);
  const run = (until) => page.evaluate(async until => {
    const R = await import('./js/rts/routes.js'), U = await import('./js/rts/units.js');
    const modes = () => RTS.G.placements.map(p => R.plans.get(p.grp)?.mode ?? 'none');
    let at90 = null, msg = '', firstSeen = -1;
    for (let k = 0; RTS.G.time < until && RTS.G.phase === 'battle'; k++) {
      RTS.tick(1 / 30, 1);
      if (!at90 && RTS.G.time >= 92) { at90 = modes(); msg = document.getElementById('msg').textContent; }
      if (firstSeen < 0 && U.stats.seenT > 0) firstSeen = U.stats.seenT;
    }
    return { at90, msg, firstSeen, attackT: RTS.G.attackT, time: RTS.G.time };
  }, until);
  const reset = () => page.evaluate(() => { RTS.actions.edit(); RTS.actions.setCond(0); });

  // campersAttack: blue riflemen in the west house; red riflemen and a rocket team in the east, so red is stronger
  let q = await camp([['rifle', 14, 30, 0]], [['rifle', 84, 40, 0], ['rocket', 84, 60, 1]]);
  let r = await run(300);
  t.ok(q.every(p => p[3] >= 0) && r.at90 && r.at90[0] === 'occupy' && r.at90[1] === 'hunt' && r.at90[2] === 'hunt', `campersAttack: orders ${JSON.stringify(q)}; modes at 92 s ${r.at90}`);
  t.ok(/Red goes on the attack/.test(r.msg) && r.firstSeen > 90 && r.firstSeen < 300, `campersAttack: said "${r.msg}"; first contact at ${r.firstSeen.toFixed(1)} s`);
  await reset();

  // evenBothAttack: one rifle squad a side
  q = await camp([['rifle', 14, 30, 0]], [['rifle', 84, 40, 0]]);
  r = await run(96);
  t.ok(r.at90 && r.at90.every(m => m === 'hunt') && /Both sides go on the attack/.test(r.msg), `evenBothAttack: modes at 92 s ${r.at90}; said "${r.msg}"`);
  await reset();

  // huntersStayOutOfDoors: blue holds the west house. A house with an enemy in it is reached at its doors: in red's
  // field the cells just outside each doorway are where blue is, never the doorway itself (no one but its own squad
  // stands in a doorway)
  q = await camp([['rifle', 14, 30, 0]], [['rifle', 80, 30, -1]]);
  const d = await page.evaluate(async () => {
    const N = await import('./js/rts/nav.js'), S = await import('./js/rts/sites.js'), { NC } = await import('./js/rts/config.js');
    const s0 = S.sites[RTS.G.placements[0].occ], allIn = () => RTS.units.every(u => u.team !== 0 || !u.alive || s0.cells.includes(N.cellOf(u.x, u.z)) && !N.door[N.cellOf(u.x, u.z)]);
    let k = 0; while (k++ < 30 * 30 && !allIn()) RTS.tick(1 / 30, 1);   // every blue man in a room, none still in the doorway
    RTS.tick(1 / 30, 30);   // red's field rebuilt with blue inside
    const s = S.sites[RTS.G.placements[0].occ], F = N.field[1];
    const inDoor = s.doors.map(c => F[c]), outside = s.doors.map(c => Math.min(...[c - 1, c + 1, c - NC, c + NC].filter(n => !s.cells.includes(n) && !N.door[n]).map(n => F[n])));
    return { inside: k / 30, inDoor, outside };
  });
  t.ok(d.inDoor.every(v => v > 0) && d.outside.every(v => v < 1), `huntersStayOutOfDoors: blue inside after ${d.inside.toFixed(1)} s; red's field in the doorways ${d.inDoor.map(v => v > 1e8 ? '∞' : v.toFixed(1))}, just outside ${d.outside.map(v => v.toFixed(1))}`);
  await reset();

  // releaseIgnoresGuns: a howitzer with a route is left holding when its side goes on the attack
  const rg = await page.evaluate(async () => {
    const A = RTS.actions, R = await import('./js/rts/routes.js');
    if (RTS.G.phase !== 'setup') A.edit(); A.setMap(2); A.clearSide(0); A.clearSide(1);
    RTS.place('arty', 0, 10, 50); RTS.G.placements[0].route = [[14, 50]]; RTS.place('rifle', 0, 10, 30); RTS.G.placements[1].route = [[14, 30]]; RTS.place('rifle', 1, 85, 50);
    A.fight(); R.releasePlans(0, RTS.units);
    return RTS.G.placements.slice(0, 2).map(p => R.plans.get(p.grp)?.mode);
  });
  t.ok(rg[0] !== 'hunt' && rg[1] === 'hunt', `releaseIgnoresGuns: after the release the howitzer's plan is ${rg[0]}, the riflemen's ${rg[1]}`);
  await reset();

  // leaveOnlyWhenCalledOut: a man with no orders in a house stays put; a man whose squad gave the house up heads out
  const lo = await page.evaluate(async () => {
    const A = RTS.actions, R = await import('./js/rts/routes.js'), S = await import('./js/rts/sites.js'), N = await import('./js/rts/nav.js'), { NC } = await import('./js/rts/config.js');
    if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0); A.clearSide(0); A.clearSide(1);
    RTS.place('rifle', 0, 12, 50); RTS.place('rifle', 1, 85, 50); A.fight();
    const s = S.sites.find(s => s.kind === 'house' && s.cells.filter(k => !N.door[k]).length > 3), k = s.cells.find(k => !N.door[k]);
    const u = RTS.units.find(u => u.team === 0); R.plans.delete(u.grp); u.x = k % NC + .5; u.z = (k / NC | 0) + .5; u.leaving = false;
    const out = { x: 0, z: 0 }, idle = R.leaveDir(u, out);
    // Use a real order so the plan records which building the squad must exit.
    A.order([u.grp],12,50);
    const called = R.leaveDir(u, out);
    return { idle, called };
  });
  t.ok(!lo.idle && lo.called, `leaveOnlyWhenCalledOut: no orders, leaves ${lo.idle}; called out, leaves ${lo.called}`);
  await reset();

  // contactNeverTriggers: an ordinary Auto-fill battle on the Farmland
  const c = await page.evaluate(async () => {
    const A = RTS.actions, U = await import('./js/rts/units.js');
    if (RTS.G.phase !== 'setup') A.edit(); A.setMap(2); A.setCond(0); A.clearSide(0); A.clearSide(1); A.autofill(0); A.autofill(1); A.fight();
    let stale = 0, fired = false;
    while (RTS.G.time < 120 && RTS.G.phase === 'battle') {
      RTS.tick(1 / 30, 10);
      const s = U.stats.seenT, q = s < 0 ? RTS.G.time : RTS.G.time - s; stale = Math.max(stale, q);
      if (RTS.G.attackT != null) fired = true;
    }
    return { stale, fired, time: RTS.G.time };
  });
  t.ok(c.stale <= 60 ? !c.fired : true, `contactNeverTriggers: the longest spell without contact ${c.stale.toFixed(1)} s in ${c.time.toFixed(0)} s; the rule fired ${c.fired}`);
  t.ok(c.stale <= 60, `contactNeverTriggers: an ordinary battle keeps in contact (longest gap ${c.stale.toFixed(1)} s)`);
  await reset();

  // stalemateSnipersHunt: blue snipers on a perch and a howitzer, red riflemen in the east house; blue is stronger
  q = await camp([['sniper', 10, 50, -1], ['arty', 21, 46, -1]], [['rifle', 84, 40, 0]]);
  const sn = await page.evaluate(async () => {
    const U = await import('./js/rts/units.js');
    const [ps, pa] = RTS.G.placements, men = RTS.units.filter(u => u.grp === ps.grp), gun = RTS.units.find(u => u.grp === pa.grp);
    let fireT = -1, perch = null, g0 = null, moved = 0, gunMoved = 0, err = null;
    try {
      while (RTS.G.time < 130 && RTS.G.phase === 'battle') {
        if (fireT < 0) men.forEach(u => { u.perchIdle = 0; });   // still watching: a sniper leaves a quiet perch after 40 s of his own accord
        RTS.tick(1 / 30, 1);
        if (fireT < 0 && RTS.G.time > 20 && !perch) { perch = men.map(u => [u.x, u.z]); g0 = [gun.x, gun.z]; }
        if (fireT < 0 && RTS.G.attackT != null) fireT = RTS.G.time;
        if (fireT >= 0 && RTS.G.time - fireT <= 20) moved = Math.max(moved, ...men.filter(u => u.alive).map((u, i) => Math.hypot(u.x - perch[i][0], u.z - perch[i][1])));
        if (g0) gunMoved = Math.max(gunMoved, Math.hypot(gun.x - g0[0], gun.z - g0[1]));
      }
    } catch (e) { err = String(e); }
    return { fireT, moved, gunMoved, err, msg: document.getElementById('msg').textContent, seenT: U.stats.seenT, time: RTS.G.time, phase: RTS.G.phase };
  });
  t.ok(sn.fireT > 0 && sn.moved > 5 && !sn.err, `stalemateSnipersHunt: the rule fired at ${sn.fireT.toFixed(1)} s ("${sn.msg}"); the snipers went ${sn.moved.toFixed(1)} m from their perch in 20 s; ${sn.err || 'no error'} (seen ${sn.seenT}, ${sn.time.toFixed(0)} s, ${sn.phase})`);
  t.ok(sn.gunMoved < 3, `stalemateSnipersHunt: the howitzer stays (moved ${sn.gunMoved.toFixed(2)} m: men squeezing past nudge it, a gun that joined the hunt would go much further)`);
  await reset();
};
