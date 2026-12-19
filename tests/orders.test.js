// Orders in battle: select squads while the fight goes on and send them, by click or drawn path; out of a house they
// held; not while engineers are setting a charge; in a skirmish only your own, and squads without orders hold
module.exports = async (page, t) => {
  const scr = async (x, z) => {
    const p = await page.evaluate(([x, z]) => RTS.toScreen(x, 0, z), [x, z]);
    if (!(p[0] > 330 && p[0] < 1260 && p[1] > 90 && p[1] < 640)) throw new Error(`(${x}, ${z}) is off the clear part of the screen at ${p}`);
    return p;
  };
  const setup = (map, squads, mode = 0) => page.evaluate(([map, squads, mode]) => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMode(mode); A.setMap(map); A.setCond(0);
    if (!mode) { A.clearSide(0); A.clearSide(1); for (const [type, team, x, z] of squads) if (!RTS.place(type, team, x, z)) throw new Error('cannot place ' + [type, x, z]); }
    return RTS.G.placements.map(p => p.grp);
  }, [map, squads, mode]);
  const lead = g => page.evaluate(g => { const u = RTS.units.find(u => u.grp === g && u.alive); return u && [+u.x.toFixed(1), +u.z.toFixed(1)]; }, g);

  // ordersInBattle: a squad clicked and sent during the battle goes there; then a drawn path; Edit puts it back where
  // it was set out
  let g = await setup(2, [['rifle', 0, 8, 30], ['rifle', 1, 88, 86]]);
  await page.evaluate(() => { RTS.actions.fight(); RTS.units.forEach(u => { u.hp = 1e9; }); Object.assign(RTS.cam, { tx: 16, gx: 16, tz: 40, gz: 40, dist: 56, gdist: 56, yaw: 0, gyaw: 0, pitch: .9, gpitch: .9 }); RTS.actions.setSpeed(0); });
  await page.waitForTimeout(400);
  const a = await scr(8, 30); await page.mouse.click(a[0], a[1]); await page.waitForTimeout(100);
  const b = await scr(8, 50); await page.mouse.click(b[0], b[1], {button:'right'}); await page.waitForTimeout(100);
  const o1 = await page.evaluate(async g => { const R = await import('./js/rts/routes.js'), pl = R.plans.get(g); return { sel: RTS.ui.group, pts: pl && pl.pts, mode: pl && pl.mode }; }, g[0]);
  await page.evaluate(() => { RTS.actions.setSpeed(1); RTS.tick(1 / 30, 30 * 14); });
  const at1 = await lead(g[0]);
  t.ok(o1.sel.join() === String(g[0]) && o1.pts && Math.hypot(o1.pts.at(-1)[0] - 8, o1.pts.at(-1)[1] - 50) < 1.5 && Math.hypot(at1[0] - 8, at1[1] - 50) < 3,
    `ordersInBattle: selected ${o1.sel}, plan ${JSON.stringify(o1.pts)} (${o1.mode}); after 14 s the leader is at ${at1}`);
  const o2 = await page.evaluate(async g => { const R = await import('./js/rts/routes.js'), r = RTS.actions.order([g], 0, 0, [[8, 58], [14, 64]]); RTS.tick(1 / 30, 30 * 12); return { r, pts: R.plans.get(g).pts }; }, g[0]);
  const at2 = await lead(g[0]);
  t.ok(o2.r === 'ok' && o2.pts.length === 2 && Math.hypot(at2[0] - 14, at2[1] - 64) < 3, `ordersInBattle: drawn path ${o2.r} ${JSON.stringify(o2.pts)}, leader at ${at2}`);
  const back = await page.evaluate(() => { RTS.actions.edit(); const p = RTS.G.placements[0]; return [p.x, p.z, (p.route || []).length]; });
  t.ok(back[0] === 8 && back[1] === 30 && back[2] === 0, `ordersInBattle: Edit sets the squad out where it was, unrouted: ${back}`);

  // orderFromHouse: a squad holding a house, sent out: it leaves by the door, frees the house and its windows, and goes
  g = await setup(0, [['rifle', 0, 22, 31], ['rifle', 1, 88, 86]]);
  const h = await page.evaluate(async g => {
    const A = RTS.actions, S = await import('./js/rts/sites.js'), R = await import('./js/rts/routes.js');
    const si = S.sites.findIndex(s => Math.abs(s.x0 - 30.4) < .01 && Math.abs(s.z0 - 28) < .01); A.addPoint(g, 33.6, 31.2); A.fight();
    RTS.units.forEach(u => { u.hp = 1e9; }); const men = RTS.units.filter(u => u.grp === g);
    let k = 0; while (men.filter(u => u.slot).length < 4 && k++ < 60) RTS.tick(1 / 30, 30);
    const inT = k, r = A.order([g], 20, 40);
    let out = -1; for (let s = 0; s < 30 && out < 0; s++) { RTS.tick(1 / 30, 30); if (men.every(u => S.siteAt(u.x, u.z) !== si)) out = s + 1; }
    RTS.tick(1 / 30, 30 * 10);
    const L = men[0];
    return { inT, r, out, holder: S.sites[si].holder[0], slots: S.sites[si].slots.filter(q => q.by != null).length, at: [+L.x.toFixed(1), +L.z.toFixed(1)], mode: R.plans.get(g)?.mode };
  }, g[0]);
  t.ok(h.inT < 60 && h.r === 'ok' && h.out > 0 && h.holder === null && h.slots === 0 && Math.hypot(h.at[0] - 20, h.at[1] - 40) < 3,
    `orderFromHouse: ${JSON.stringify(h)}`);

  // orderMidCharge: engineers setting a charge can't be sent off until it has blown
  g = await setup(0, [['engineer', 0, 22, 66], ['rifle', 1, 88, 86]]);
  const m = await page.evaluate(async g => {
    const A = RTS.actions, R = await import('./js/rts/routes.js'); A.addPoint(g, 54.4, 68.5); A.addPoint(RTS.G.placements[1].grp, 90, 88); A.fight();   // red holds in its corner a while RTS.units.forEach(u => { u.hp = 1e9; });
    const b = R.plans.get(g).breach; let k = 0; while (b.state !== 'plant' && k++ < 60 * 30) RTS.tick(1 / 30, 1);
    const st = b.state, r = A.order([g], 20, 60);
    k = 0; while (b.state !== 'blown' && k++ < 30 * 30) RTS.tick(1 / 30, 1);
    const r2 = A.order([g], 20, 60);
    return { st, r, blown: b.state, r2 };
  }, g[0]);
  t.ok(m.st === 'plant' && m.r === 'busy' && m.blown === 'blown' && m.r2 === 'ok', `orderMidCharge: ${JSON.stringify(m)}`);

  // skirmishOwnOnly / skirmishHolds: in a skirmish the player orders blue only, and squads with no orders hold where
  // they stand instead of going hunting
  g = await setup(2, [], 1);
  const s = await page.evaluate(async () => {
    const A = RTS.actions, R = await import('./js/rts/routes.js'); A.fight();
    const blue = RTS.G.placements.find(p => p.team === 0).grp, red = RTS.G.placements.find(p => p.team === 1).grp;
    const start = RTS.units.filter(u => u.alive && u.team === 0).map(u => [u.id, u.x, u.z]);   // red's commander moves red's own
    RTS.tick(1 / 30, 30 * 40);
    const moved = Math.max(...start.map(([id, x, z]) => { const u = RTS.units.find(u => u.id === id); return Math.hypot(u.x - x, u.z - z); }));
    return { rRed: A.order([red], 60, 40), rBlue: A.order([blue], 30, 40), can: [A.commandable(blue), A.commandable(red)], modes: [...new Set([...R.plans.values()].filter(p => p.team === 0).map(p => p.mode))], moved: +moved.toFixed(1) };
  });
  t.ok(s.rRed === 'refused' && s.rBlue === 'ok' && s.can.join() === 'true,false', `skirmishOwnOnly: ${JSON.stringify(s)}`);
  t.ok(!s.modes.includes('hunt') && s.moved < 8, `skirmishHolds: after 40 quiet seconds plans ${s.modes}, furthest a man moved ${s.moved} m`);
  await page.evaluate(() => { RTS.actions.edit(); RTS.actions.setMode(0); });
};
