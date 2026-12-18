// Smoke grenades: clicking a selected squad's own waypoint ring marks smoke there (two grenades a squad); the squad
// throws when its leader reaches the mark; a thick cloud blocks sight and clears after it thins; squads in trouble
// without marks improvise; clouds stay on the board and outside buildings.
module.exports = async (page, t) => {
  const fresh = (squads) => page.evaluate(async squads => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0); A.clearSide(0); A.clearSide(1);
    for (const [type, team, x, z, route, smoke] of squads) {
      if (!RTS.place(type, team, x, z)) throw new Error('cannot place ' + [type, x, z]);
      const p = RTS.G.placements.at(-1); if (route) p.route = route; if (smoke) p.smoke = smoke;
    }
    A.fight(); return RTS.G.placements.map(p => p.grp);
  }, squads);

  // ringTogglesSmoke: real clicks on the numbered rings of the selected squad
  const at = async (x, z, y = 0) => {
    const p = await page.evaluate(([x, y, z]) => RTS.toScreen(x, y, z), [x, y, z]);
    if (!(p[0] > 330 && p[0] < 1260 && p[1] > 90 && p[1] < 640)) throw new Error(`(${x}, ${z}) is off the clear part of the screen at ${p}`);
    return p;
  };
  const click = async (x, z, y = 0, button = 'right') => { const p = await at(x, z, y); await page.mouse.click(p[0], p[1], {button}); await page.waitForTimeout(60); };
  await page.evaluate(() => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0); A.clearSide(0); A.clearSide(1);
    RTS.place('rifle', 0, 16, 38); RTS.place('tank', 0, 22, 28); RTS.place('rifle', 1, 82, 50); RTS.ui.sel = null;
    Object.assign(RTS.cam, { tx: 26, gx: 26, tz: 40, gz: 40, dist: 46, gdist: 46, yaw: -.62, gyaw: -.62, pitch: .86, gpitch: .86 });
  });
  await page.waitForTimeout(400);
  const P = i => page.evaluate(i => { const p = RTS.G.placements[i]; return { route: p.route || [], smoke: [...(p.smoke || [])], msg: document.getElementById('msg').textContent, sel: RTS.ui.sel, grp: p.grp }; }, i);
  await click(16, 38, .9, 'left');
  for (const [x, z] of [[20, 42], [24, 40], [22, 34]]) await click(x, z);
  let s = await P(0); const marks = [];
  const ring = async k => { const q = s.route[k]; await click(q[0], q[1]); s = await P(0); marks.push(JSON.stringify(s.smoke)); };
  await ring(0); await ring(1); await ring(2); const third = s.msg; await ring(0);
  const rifleOk = s.route.length === 3 && marks.join() === '[0],[0,1],[0,1],[1]' && /No more smoke grenades/.test(third);
  await page.keyboard.press('Escape'); await page.waitForTimeout(60);
  await click(22, 28, .9, 'left'); await click(27, 30); let tk = await P(1); const tq = tk.route[0];
  if (tq) await click(tq[0], tq[1]); tk = await P(1);
  t.ok(rifleOk && tk.smoke.length === 0, `ringTogglesSmoke: marks after each click ${marks.join(' ')}; third said "${third}"; rifle points ${s.route.length}; tank marks ${JSON.stringify(tk.smoke)} (tank selected ${tk.sel === tk.grp})`);
  await page.keyboard.press('Escape');

  const FAR = [['rifle', 1, 88, 86, [[88, 86]]]];   // a red squad out of the way, so the battle runs

  // throwsAtMarkedPoint: the cloud appears 8 m on along the next leg, within a second of reaching the mark
  let g = await fresh([['rifle', 0, 12, 50, [[30, 50], [50, 50]], [0]], ...FAR]);
  const th = await page.evaluate(async g => {
    const Sm = await import('./js/rts/smoke.js'), R = await import('./js/rts/routes.js'), plan = R.plans.get(g[0]);
    RTS.units.forEach(u => u.hp = 1e9);
    let k = 0; for (; k < 40 * 30 && plan.i === 0; k++) RTS.tick(1 / 30, 1);
    const reachT = k / 30; let cloud = null, waited = 0;
    for (; waited < 30 && !cloud; waited++) { cloud = Sm.clouds.find(c => Math.hypot(c.x - 38, c.z - 50) < 3); if (!cloud) RTS.tick(1 / 30, 1); }
    return { reachT, waited: waited / 30, cloud: cloud && [cloud.x, cloud.z], n: Sm.clouds.length, nades: plan.nades };
  }, g);
  t.ok(th.cloud && th.waited <= 1 && th.nades === 1, `throwsAtMarkedPoint: reached the mark at ${th.reachT.toFixed(1)} s; cloud ${JSON.stringify(th.cloud)} after ${th.waited.toFixed(2)} s (${th.n} clouds); grenades left ${th.nades}`);

  // smokeBlocksSight: two men in the open see each other; a cloud between hides them until it thins
  g = await fresh([['rifle', 0, 12, 80], ['rifle', 1, 80, 80, [[80, 80]]]]);
  const sb = await page.evaluate(async g => {
    const U = await import('./js/rts/units.js'), Sm = await import('./js/rts/smoke.js');
    const a = RTS.units.find(u => u.grp === g[0]), b = RTS.units.find(u => u.grp === g[1]);
    RTS.units.forEach((u, i) => { u.hp = 1e9; if (u !== a && u !== b) { u.x = 8 + i * .8; u.z = 10; } });
    const hold = () => { a.x = 40; a.z = 80; b.x = 60; b.z = 80; for (const u of [a, b]) { u.sup = 0; u.pinned = false; u.y = 0; } };
    hold(); const before = U.__test.los(a, b);
    Sm.setWind(0); Sm.addCloud(50, 80);
    for (let k = 0; k < 60; k++) { hold(); RTS.tick(1 / 30, 1); } hold();
    const during = U.__test.los(a, b), during2 = U.__test.los(b, a);
    for (let k = 0; k < 26 * 30; k++) { hold(); RTS.tick(1 / 30, 1); } hold();
    return { before, during, during2, after: U.__test.los(a, b), left: Sm.clouds.length };
  }, g);
  t.ok(sb.before && !sb.during && !sb.during2 && sb.after, `smokeBlocksSight: sight before ${sb.before}; 2 s into the cloud ${sb.during}/${sb.during2}; 28 s on ${sb.after} (${sb.left} clouds left)`);

  // smokeStaysOutside: a cloud thrown into the office, and one at the board's edge
  const so = await page.evaluate(async () => {
    const Sm = await import('./js/rts/smoke.js'), S = await import('./js/rts/sites.js'), { MAP_M } = await import('./js/rts/config.js');
    Sm.clearSmoke(); const a = Sm.addCloud(60, 68), b = Sm.addCloud(95.5, 50);
    const inside = c => S.sites.some(s => !s.dead && c.x > s.x0 && c.x < s.x1 && c.z > s.z0 && c.z < s.z1);
    const on = c => c.x >= 2 - 1e-6 && c.x <= MAP_M - 2 + 1e-6 && c.z >= 2 - 1e-6 && c.z <= MAP_M - 2 + 1e-6;
    // a sight line across the office's floor, beside the cloud against its wall: never blocked by it
    a.age = 5; const office = S.sites.find(s => s.kind === 'office' && s.x0 > 50);
    const near = Math.abs(a.x - office.x0) < 2 ? office.x0 + .6 : Math.abs(a.x - office.x1) < 2 ? office.x1 - .6 : a.x;
    const nz = Math.abs(a.z - office.z0) < 2 ? office.z0 + .6 : Math.abs(a.z - office.z1) < 2 ? office.z1 - .6 : a.z;
    const indoor = Sm.smokeBlocks(near, a.y, office.z0 + .6, near, a.y, office.z1 - .6) || Sm.smokeBlocks(office.x0 + .6, a.y, nz, office.x1 - .6, a.y, nz);
    const r = { a: [a.x, a.z], b: [b.x, b.z], aIn: inside(a), bIn: inside(b), aOn: on(a), bOn: on(b), indoor };
    Sm.clearSmoke(); return r;
  });
  t.ok(!so.aIn && !so.bIn && so.aOn && so.bOn && !so.indoor, `smokeStaysOutside: office throw lands at ${so.a.map(v => v.toFixed(1))} (inside ${so.aIn}), edge throw at ${so.b.map(v => v.toFixed(1))}; on the board ${so.aOn}/${so.bOn}; blocks sight indoors ${so.indoor}`);

  // smokeSavesCrossing: a squad dashes south down the lane at x 50, across the street two red squads hold 16 m off at
  // (66, 46); smoke marked on its first two points screens the dash
  const cross = async (smoke, trial) => {
    // Match the random stream at setup for each pair of runs.
    await page.evaluate(trial => {
      let s = trial + 1;
      Math.random = () => ((s = Math.imul(1664525, s) + 1013904223 >>> 0) / 4294967296);
    }, trial);
    const g = await fresh([['rifle', 0, 12, 60, [[50, 61], [50, 55], [50, 36]], smoke ? [0, 1] : null], ['rifle', 1, 80, 40, [[66, 46]]], ['rifle', 1, 80, 56, [[66, 48]]]]);
    return page.evaluate(async ([g, seed]) => {
      const Sm = await import('./js/rts/smoke.js'); Sm.setWind(seed);
      RTS.units.filter(u => u.grp === g[0]).forEach((u, i) => { u.x = 49.5 + (i % 2) * 1.1; u.z = 64 + (i / 2 | 0) * 1.2; u.y = 0; });
      RTS.units.filter(u => u.team === 1).forEach((u, i) => { u.x = 66 + (i % 2) * 1.2; u.z = 44.5 + (i / 2 | 0) * .8; u.y = 0; });
      for (let k = 0; k < 25 * 30; k++) RTS.tick(1 / 30, 1);
      return RTS.units.filter(u => u.grp === g[0] && !u.alive).length;
    }, [g, 3]);
  };
  const dead = [[], []];
  for (let r = 0; r < 6; r++) { dead[0].push(await cross(false, r)); dead[1].push(await cross(true, r)); }
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  t.ok(mean(dead[1]) <= .7 * mean(dead[0]) && mean(dead[0]) > 0, `smokeSavesCrossing: blue dead without smoke ${dead[0]} (mean ${mean(dead[0]).toFixed(2)}), with ${dead[1]} (mean ${mean(dead[1]).toFixed(2)})`);

  // improvisedSmoke: a squad on the move, hit by a sniper 38 m off it cannot see, throws toward the threat; once per 15 s.
  // Seeded: smoke is only for a squad still on its way, and with a stray stream the first hit can come after it arrives.
  // Setup and replay run in one evaluate, so no real frame steps the battle in between.
  const im = await page.evaluate(async () => {
    let s = 7919; Math.random = () => ((s = Math.imul(1664525, s) + 1013904223 >>> 0) / 4294967296);
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0); A.clearSide(0); A.clearSide(1);
    for (const [type, team, x, z, route] of [['rifle', 0, 12, 84, [[28, 84], [28, 74]]], ['sniper', 1, 80, 82, [[80, 82]]]]) {
      if (!RTS.place(type, team, x, z)) throw new Error('cannot place ' + [type, x, z]);
      RTS.G.placements.at(-1).route = route;
    }
    A.fight(); const g = RTS.G.placements.map(p => p.grp);
    const Sm = await import('./js/rts/smoke.js'), R = await import('./js/rts/routes.js'), plan = R.plans.get(g[0]);
    RTS.units.filter(u => u.grp === g[0]).forEach((u, i) => { u.x = 28 + (i % 2) * 1.1; u.z = 92 - (i / 2 | 0) * 1.2; u.y = 0; });
    const sn = RTS.units.filter(u => u.grp === g[1]); sn.forEach((u, i) => { u.hp = 1e9; u.x = 66; u.z = 82 + i * 1.2; u.y = 0; });
    if (plan.pts.length !== 2) return { throws: [], why: 'route ' + JSON.stringify(plan.pts) };
    const throws = []; let n0 = 0;
    for (let k = 0; k < 30 * 30; k++) {
      RTS.tick(1 / 30, 1);
      if (Sm.clouds.length > n0) { const c = Sm.clouds.at(-1), [tx, tz] = R.threatPoint(0), L = plan.leader || RTS.units.find(u => u.grp === g[0] && u.alive); throws.push({ t: k / 30, c: [c.x, c.z], toward: L ? ((c.x - L.x) * (tx - L.x) + (c.z - L.z) * (tz - L.z)) / (Math.hypot(c.x - L.x, c.z - L.z) * Math.hypot(tx - L.x, tz - L.z) || 1) : 0 }); }
      n0 = Sm.clouds.length;
    }
    return { throws, marks: plan.smoke.size, nades: plan.nades };
  });
  const t0 = im.throws[0], t1 = im.throws[1];
  t.ok(t0 && t0.t <= 10 && t0.toward > .7 && (!t1 || t1.t - t0.t >= 15), `improvisedSmoke: throws ${JSON.stringify(im.throws.map(x => ({ t: +x.t.toFixed(1), at: x.c.map(v => +v.toFixed(1)), toward: +x.toward.toFixed(2) })))}; grenades left ${im.nades}`);

  // smokeDriftStaysOut: with the wind blowing east, a cloud by the east edge and one beside a building's west wall
  // drift for 25 s and stay on the board and out of the building
  const dr = await page.evaluate(async () => {
    const A = RTS.actions, Sm = await import('./js/rts/smoke.js'), S = await import('./js/rts/sites.js'), { MAP_M } = await import('./js/rts/config.js');
    if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0); A.clearSide(0); A.clearSide(1);
    let seed = 0; for (; seed < 200; seed++) { Sm.clearSmoke(); Sm.setWind(seed); const c = Sm.addCloud(40, 2.5); const x0 = c.x; Sm.stepSmoke(1); if (c.x - x0 > .09) break; }
    Sm.clearSmoke();
    const s = S.sites.filter(s => !s.dead && s.x0 > 6).sort((a, b) => (b.z1 - b.z0) - (a.z1 - a.z0))[0], zm = (s.z0 + s.z1) / 2;
    const edge = Sm.addCloud(MAP_M - 2.2, 50), wall = Sm.addCloud(s.x0 - 1.5, zm);
    for (let i = 0; i < 25 * 30; i++) Sm.stepSmoke(1 / 30);
    const inside = S.sites.some(q => !q.dead && wall.x > q.x0 && wall.x < q.x1 && wall.z > q.z0 && wall.z < q.z1);
    Sm.clearSmoke(); return { seed, edge: edge.x, max: MAP_M - 2, wall: wall.x, x0: s.x0, inside };
  });
  t.ok(dr.edge <= dr.max + 1e-6 && dr.wall < dr.x0 - 1 && !dr.inside, `smokeDriftStaysOut: wind seed ${dr.seed}; edge cloud at x ${dr.edge.toFixed(2)} (limit ${dr.max}); wall cloud at ${dr.wall.toFixed(2)}, the wall at ${dr.x0}`);
};
