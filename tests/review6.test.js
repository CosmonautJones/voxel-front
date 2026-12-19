// Round six's final review: the fixes it asked for, each pinned
module.exports = async (page, t) => {
  const setup = (map, squads, mode = 0) => page.evaluate(([map, squads, mode]) => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMode(mode); A.setMap(map); A.setCond(0);
    if (!mode) { A.clearSide(0); A.clearSide(1); for (const [type, team, x, z] of squads) if (!RTS.place(type, team, x, z)) throw new Error('cannot place ' + [type, x, z]); }
    return RTS.G.placements.map(p => p.grp);
  }, [map, squads, mode]);

  // pendingOrder: engineers sent off while they set a charge are told "busy", and go there once it has blown
  let g = await setup(0, [['engineer', 0, 22, 66], ['rifle', 1, 88, 86]]);
  const m = await page.evaluate(async g => {
    const A = RTS.actions, R = await import('./js/rts/routes.js'); A.addPoint(g, 54.4, 68.5); A.addPoint(RTS.G.placements[1].grp, 90, 88); A.fight();
    RTS.units.forEach(u => { u.hp = 1e9; });
    const b = R.plans.get(g).breach; let k = 0; while (b.state !== 'plant' && k++ < 60 * 30) RTS.tick(1 / 30, 1);
    const st = b.state, r = A.order([g], 20, 60);
    k = 0; while (b.state !== 'blown' && k++ < 30 * 30) RTS.tick(1 / 30, 1);
    RTS.tick(1 / 30, 30 * 20);
    const L = RTS.units.find(u => u.grp === g && u.alive);
    return { st, r, blown: b.state, at: [+L.x.toFixed(1), +L.z.toFixed(1)] };
  }, g[0]);
  t.ok(m.st === 'plant' && m.r === 'busy' && m.blown === 'blown' && Math.hypot(m.at[0] - 20, m.at[1] - 60) < 4, `pendingOrder: ${JSON.stringify(m)}`);

  // buildBusy: a building ordered from engineers setting a charge is not paid for
  // (skirmish) — and cancelRising: a building going up can be selected and cancelled, the unbuilt share coming back
  await setup(0, [], 1);
  const c = await page.evaluate(async () => {
    const A = RTS.actions, K = await import('./js/rts/skirmish.js'), B = await import('./js/rts/bases.js');
    A.fight(); RTS.units.forEach(u => { u.hp = 1e9; }); K.SK.supply[0] = 2000;
    const eng = RTS.G.placements.find(p => p.team === 0 && p.type === 'engineer').grp;
    const L = RTS.units.find(u => u.grp === eng && u.alive);
    let at = null;
    for (let r = 4; r < 20 && !at; r += 1) for (let a = 0; a < 16 && !at; a++) { const x = L.x + Math.cos(a * .39) * r, z = L.z + Math.sin(a * .39) * r; if (B.canBuild(0, 'barracks', x, z) === true) at = [x, z]; }
    const r = A.build(eng, 'barracks', at[0], at[1]), b = B.buildings.find(b => b.team === 0 && b.kind === 'barracks');
    RTS.tick(1 / 30, 30 * 3);
    RTS.ui.bsel = b; RTS.ui.group = []; (await import('./js/rts/ui.js')).refresh(); RTS.tick(1 / 30, 1);
    const btn = document.querySelector('#pkinds [data-cancel]'), before = K.SK.supply[0], done = b.done;
    btn && btn.click();
    return { r, btn: !!btn, done: +done.toFixed(2), back: Math.round(K.SK.supply[0] - before), gone: !B.buildings.includes(b), sel: RTS.ui.bsel };
  });
  t.ok(c.r === 'ok' && c.btn && c.done > 0 && c.back > 0 && c.back <= 500 && c.gone && !c.sel, `cancelRising: ${JSON.stringify(c)}`);

  // noHuntInSkirmish: in a skirmish a squad whose house falls holds by it, and doesn't march off to hunt
  await setup(0, [], 1);
  const h = await page.evaluate(async () => {
    const A = RTS.actions, S = await import('./js/rts/sites.js'), R = await import('./js/rts/routes.js'), K = await import('./js/rts/skirmish.js');
    const p = RTS.G.placements.find(p => p.team === 0 && p.type === 'rifle'), L0 = RTS.units.find(u => u.grp === p.grp);
    const si = S.sites.map((s, i) => [i, s]).filter(([i, s]) => i !== K.SK.hq[0] && i !== K.SK.hq[1] && (s.x1 + s.x0) / 2 < 40).sort((a, b) => Math.hypot((a[1].x0 + a[1].x1) / 2 - L0.x, (a[1].z0 + a[1].z1) / 2 - L0.z) - Math.hypot((b[1].x0 + b[1].x1) / 2 - L0.x, (b[1].z0 + b[1].z1) / 2 - L0.z))[0][0];
    const s = S.sites[si], cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
    A.fight(); RTS.units.forEach(u => { u.hp = 1e9; });
    const r = A.order([p.grp], cx, cz);
    RTS.tick(1 / 30, 30 * 3); s.n0 = 1e9;   // on its way in, the house is down
    const L = RTS.units.find(u => u.grp === p.grp && u.alive), x0 = L.x, z0 = L.z;
    RTS.tick(1 / 30, 30 * 25);
    const pl = R.plans.get(p.grp);
    return { r, mode: pl && pl.mode, moved: +Math.hypot(L.x - x0, L.z - z0).toFixed(1) };
  });
  t.ok(h.r === 'occupy' && h.mode === 'hold' && h.moved < 6, `noHuntInSkirmish: ${JSON.stringify(h)}`);

  // reoccupyAfterDeath: once the squad holding a building is dead, another of its side can be sent in
  g = await setup(0, [['rifle', 0, 22, 31], ['rifle', 0, 14, 40], ['rifle', 1, 88, 86]]);
  const o = await page.evaluate(async g => {
    const A = RTS.actions, S = await import('./js/rts/sites.js');
    A.addPoint(g[0], 33.6, 31.2); A.addPoint(g[2], 90, 88); A.fight();
    RTS.tick(1 / 30, 30 * 4);
    for (const u of RTS.units) if (u.grp === g[0]) { u.alive = false; u.hp = 0; }
    RTS.tick(1 / 30, 30);
    return A.order([g[1]], 33.6, 31.2);
  }, g);
  t.ok(o === 'occupy', `reoccupyAfterDeath: the second squad's order into the house: ${o}`);

  // commanderPointTimeout: a point order that gets nowhere in 90 s, or ends held far from the pole, frees the squad and
  // the point is left alone a while; tanks are never sent to take points (only infantry can)
  await setup(0, [], 1);
  const p = await page.evaluate(async () => {
    const C = await import('./js/rts/commander.js'), K = await import('./js/rts/skirmish.js');
    RTS.actions.fight(); C.cmd.t = 200;
    const pt = K.SK.points[2]; pt.holder = -1;
    C.cmd.task.set(901, { why: 'point', ref: 2, x: pt.x, z: pt.z, t: 100 });
    const stale = C.idle({ grp: 901, x: pt.x + 30, z: pt.z, mode: 'move' }, 1), skipped = C.cmd.skip.has(2);
    C.cmd.task.set(902, { why: 'point', ref: 3, x: K.SK.points[3].x, z: K.SK.points[3].z, t: 190 });
    const far = C.idle({ grp: 902, x: K.SK.points[3].x + 20, z: K.SK.points[3].z, mode: 'hold' }, 1);
    C.cmd.task.set(903, { why: 'point', ref: 4, x: K.SK.points[4].x, z: K.SK.points[4].z, t: 195 });
    const going = C.idle({ grp: 903, x: K.SK.points[4].x + 20, z: K.SK.points[4].z, mode: 'move' }, 1);
    const orders = [], api = { order: (gs, x, z) => { orders.push(gs); return 'ok'; } };
    const hq = { x0: 80, z0: 45, x1: 86, z1: 51 };
    C.cmd.task.clear(); C.cmd.skip.clear();
    C.points(1, [], api, hq, [{ grp: 1, type: 'tank', x: 70, z: 48, mode: 'hold' }, { grp: 2, type: 'tank', x: 70, z: 49, mode: 'hold' }]);
    return { stale, skipped, far, going, tankOrders: orders.length };
  });
  t.ok(p.stale && p.skipped && p.far && !p.going && p.tankOrders === 0, `commanderPointTimeout: ${JSON.stringify(p)}`);

  // skirmishSetupGuard: in a skirmish's setup, no squad can be taken back, and red's can't be picked or routed
  await setup(0, [], 1);
  const s = await page.evaluate(async () => {
    const A = RTS.actions, red = RTS.G.placements.find(p => p.team === 1), blue = RTS.G.placements.find(p => p.team === 0);
    const n0 = RTS.G.placements.length, L = RTS.units.find(u => u.grp === red.grp);
    return { n0, redCmd: A.commandable(red.grp), blueCmd: A.commandable(blue.grp), L: [L.x, L.z] };
  });
  const scr = await page.evaluate(([x, z]) => { Object.assign(RTS.cam, { tx: x, gx: x, tz: z, gz: z, dist: 40, gdist: 40 }); RTS.tick(1 / 30, 2); return RTS.toScreen(x, 0, z); }, s.L);
  await page.waitForTimeout(300);
  await page.keyboard.down('Control');
  await page.mouse.click(scr[0], scr[1], { button: 'right' });
  await page.keyboard.up('Control'); await page.waitForTimeout(200);
  const n1 = await page.evaluate(() => RTS.G.placements.length);
  t.ok(!s.redCmd && s.blueCmd && n1 === s.n0, `skirmishSetupGuard: red commandable ${s.redCmd}, blue ${s.blueCmd}; squads ${s.n0} -> ${n1} after a Ctrl-right-click on red`);

  // siegeFire: a tank with no enemy soldier in reach fires on an enemy building it can see, and breaks it
  await setup(0, [], 1);
  const f = await page.evaluate(async () => {
    const A = RTS.actions, K = await import('./js/rts/skirmish.js'), B = await import('./js/rts/bases.js'), U = await import('./js/rts/units.js');
    A.fight();
    for (const u of RTS.units) if (u.team === 1) { u.alive = false; u.hp = 0; }
    const hq = B.buildings.find(b => b.team === 1 && b.kind === 'hq'), cx = (hq.x0 + hq.x1) / 2, cz = (hq.z0 + hq.z1) / 2;
    let at = null; for (let r = 18; r < 26 && !at; r++) for (let a = 0; a < 24 && !at; a++) { const x = cx - Math.cos(a * .26) * r, z = cz + Math.sin(a * .26) * r; if (U.canStand('tank', 0, x, z)) at = [x, z]; }
    const sh0 = RTS.stats.shots, b0 = RTS.info().blocks;
    const tk = U.placeSquad('tank', 0, at[0], at[1]);
    RTS.tick(1 / 30, 30 * 30);
    return { at, shots: RTS.stats.shots - sh0, blocks: b0 - RTS.info().blocks };
  });
  t.ok(f.shots > 2 && f.blocks > 20, `siegeFire: ${JSON.stringify(f)}`);
};
