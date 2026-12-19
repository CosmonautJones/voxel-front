// Engineers: a wall click plans a breach (one a squad); the squad plants a charge, backs off and blows a doorway that
// becomes a door of the building; an assault squad waits for it and goes in through it; dead engineers, or a wall
// already open, call it off; window walls and door walls open too; auto-fill buys engineers only for a building order.
module.exports = async (page, t) => {
  // the office (54, 64)-(66.4, 73.4) on the Village; its west wall at x 54
  const fresh = (squads) => page.evaluate(async squads => {
    const A = RTS.actions, S = await import('./js/rts/sites.js');
    if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0); A.clearSide(0); A.clearSide(1);
    const office = S.sites.findIndex(s => Math.abs(s.x0 - 54) < .01 && Math.abs(s.z0 - 64) < .01);
    for (const [type, team, x, z, route, extra] of squads) {
      if (!RTS.place(type, team, x, z)) throw new Error('cannot place ' + [type, x, z]);
      const p = RTS.G.placements.at(-1); if (route) p.route = route; if (extra) Object.assign(p, extra, extra.occ === 'office' ? { occ: office } : {});
    }
    return { office, grps: RTS.G.placements.map(p => p.grp) };
  }, squads);
  const FAR = ['rifle', 1, 88, 86, [[88, 86]]];
  // the share of a 2 m wide patch of wall, 0.2 to 2 m up, that is empty
  const OPEN = `(W, idx, b) => { let n = 0, e = 0; const vx = b.nx ? Math.floor((b.nx < 0 ? b.x + .1 : b.x - .1) / .2) : 0, vz = b.nz ? Math.floor((b.nz < 0 ? b.z + .1 : b.z - .1) / .2) : 0;
    for (let a = -4; a <= 5; a++) for (let y = 1; y < 10; y++) { const x = b.nx ? vx : Math.floor(b.x / .2) + a, z = b.nz ? vz : Math.floor(b.z / .2) + a; n++; if (!W.mat[idx(x, y, z)]) e++; } return e / n; }`;

  // wallClickBreach: real clicks — select the engineers, click the office's west wall, then another wall, then open ground
  const at = async (x, z, y = 0) => {
    const p = await page.evaluate(([x, y, z]) => RTS.toScreen(x, y, z), [x, y, z]);
    if (!(p[0] > 330 && p[0] < 1260 && p[1] > 90 && p[1] < 640)) throw new Error(`(${x}, ${z}) is off the clear part of the screen at ${p}`);
    return p;
  };
  const click = async (x, z, y = 0, button = 'right') => { const p = await at(x, z, y); await page.mouse.click(p[0], p[1], {button}); await page.waitForTimeout(60); };
  let { office } = await fresh([['engineer', 0, 24, 68], FAR]);
  await page.evaluate(() => { RTS.ui.sel = null; Object.assign(RTS.cam, { tx: 35, gx: 35, tz: 72, gz: 72, dist: 60, gdist: 60, yaw: 0, gyaw: 0, pitch: .86, gpitch: .86 }); });
  await page.waitForTimeout(400);
  const P = () => page.evaluate(() => { const p = RTS.G.placements[0]; return { route: p.route || [], breach: p.breach || null, occ: p.occ ?? -1, msg: document.getElementById('msg').textContent }; });
  await click(24, 68, .9, 'left'); await click(53.6, 68.5, 1.2);
  const w1 = await P(); await click(60, 64, 1.2); const w2 = await P();
  await click(32, 82); const w3 = await P();
  t.ok(w1.breach && w1.breach.si === office && w1.breach.nx === -1 && w1.occ < 0, `wallClickBreach: breach ${JSON.stringify(w1.breach)} (office ${office}); route ${JSON.stringify(w1.route)}; said "${w1.msg}"`);
  t.ok(JSON.stringify(w2.breach) === JSON.stringify(w1.breach) && /One breach per engineer squad/.test(w2.msg), `wallClickBreach: second wall click said "${w2.msg}"`);
  t.ok(w3.route.length === w1.route.length + 1, `wallClickBreach: a click on open ground still adds a waypoint (${w1.route.length} -> ${w3.route.length}; said "${w3.msg}")`);
  await page.keyboard.press('Escape');

  // engineersBlowHole, then holeIsDoor
  let g = await fresh([['engineer', 0, 22, 68], ['rifle', 0, 14, 40], FAR]);
  const bh = await page.evaluate(async ([office, OPEN]) => {
    const A = RTS.actions, B = await import('./js/rts/breach.js'), R = await import('./js/rts/routes.js'), S = await import('./js/rts/sites.js'), N = await import('./js/rts/nav.js'), { W, idx } = await import('./js/world.js');
    const open = eval(OPEN), g = RTS.G.placements[0].grp, r = A.addPoint(g, 53.8, 68.5);
    A.fight(); RTS.units.forEach(u => { if (u.team === 0) u.hp = 1e9; });
    const plan = R.plans.get(g), b = plan.breach, men = RTS.units.filter(u => u.grp === g), states = [];
    let blownT = -1, far = 99, before = open(W, idx, b);
    for (let k = 0; k < 40 * 30 && blownT < 0; k++) {
      RTS.tick(1 / 30, 1); if (states.at(-1) !== b.state) states.push(b.state);
      if (b.state === 'blown') { blownT = k / 30; far = Math.min(...men.filter(u => u.alive).map(u => Math.hypot(u.x - b.x, u.z - b.z))); }
    }
    RTS.tick(1 / 30, 15);
    const s = S.sites[office], cells = [];
    for (let cz = Math.floor(b.z - 1); cz <= b.z + 1; cz++) if (Math.abs(cz + .5 - b.z) <= 1) cells.push(cz * 96 + Math.floor(b.x + .01));
    const res = { r, b: [b.x, b.z, b.nx, b.nz], states, blownT, far, before, after: open(W, idx, b), alive: S.siteAlive(office), cells, inDoors: cells.every(k => s.doors.includes(k)), doors0: s.doors.length };
    // a rifle squad sent in from the west while the office's own door is elsewhere
    const rp = RTS.G.placements[1], rmen = RTS.units.filter(u => u.grp === rp.grp);
    rmen.forEach((u, i) => { u.x = 40 + (i % 3) * .8; u.z = 68 + (i / 3 | 0) * .8; u.y = N.groundAt(u.x, u.z); u.tgt = null; });
    rp.route = [[(s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2]]; rp.occ = office; R.startPlans([rp], RTS.units);
    let through = -1, inside = -1;
    for (let k = 0; k < 30 * 30 && through < 0; k++) { RTS.tick(1 / 30, 1); if (rmen.some(u => u.alive && cells.includes(N.cellOf(u.x, u.z)))) through = k / 30; }
    for (let k = 0; k < 10 * 30 && inside < 0; k++) { RTS.tick(1 / 30, 1); if (rmen.some(u => u.alive && s.cells.includes(N.cellOf(u.x, u.z)))) inside = k / 30; }
    res.through = through; res.inside = inside; res.otherDoors = s.doors.filter(k => !cells.includes(k) && k % 96 !== Math.floor(s.x0)).length;
    return res;
  }, [office, OPEN]);
  t.ok(bh.r === 'breach' && bh.blownT > 0, `engineersBlowHole: addPoint said ${bh.r}; states ${bh.states.join(' > ')}; blown at ${bh.blownT.toFixed(1)} s`);
  t.ok(bh.after >= .9 && bh.before < .6, `engineersBlowHole: the patch was ${(bh.before * 100).toFixed(0)} % open, now ${(bh.after * 100).toFixed(0)} %`);
  t.ok(bh.far >= 5 && bh.alive, `engineersBlowHole: the nearest engineer ${bh.far.toFixed(1)} m off when it blew; the office still stands ${bh.alive}`);
  t.ok(bh.inDoors && bh.otherDoors > 0, `holeIsDoor: cells ${bh.cells} are doors ${bh.inDoors} (${bh.doors0} door cells; ${bh.otherDoors} on other walls)`);
  t.ok(bh.through >= 0 && bh.inside >= 0, `holeIsDoor: a rifleman stepped through the hole at ${bh.through.toFixed(1)} s and was inside ${bh.inside.toFixed(1)} s later`);

  // breachAssault: engineers and riflemen box-selected, a click on the office
  ({ office } = await fresh([['engineer', 0, 24, 64], ['rifle', 0, 23, 72], FAR]));
  await page.evaluate(() => { RTS.ui.sel = null; Object.assign(RTS.cam, { tx: 35, gx: 35, tz: 72, gz: 72, dist: 60, gdist: 60, yaw: 0, gyaw: 0, pitch: .86, gpitch: .86 }); });
  await page.waitForTimeout(400);
  const a0 = await at(21, 61), a1 = await at(26, 76);
  await page.mouse.move(a0[0], a0[1]); await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(a0[0] + (a1[0] - a0[0]) * k / 8, a0[1] + (a1[1] - a0[1]) * k / 8);
  await page.mouse.up(); await page.waitForTimeout(60);
  const nSel = await page.evaluate(() => RTS.ui.group.length);
  await click(60, 68.5, 6);
  const ba = await page.evaluate(async ([office, OPEN]) => {
    const A = RTS.actions, R = await import('./js/rts/routes.js'), S = await import('./js/rts/sites.js'), N = await import('./js/rts/nav.js');
    const [pe, pr] = RTS.G.placements, order = { breach: pe.breach, eOcc: pe.occ ?? -1, rOcc: pr.occ ?? -1 };
    A.fight(); RTS.units.forEach(u => { if (u.team === 0) u.hp = 1e9; });
    const b = R.plans.get(pe.grp).breach, rmen = RTS.units.filter(u => u.grp === pr.grp), s = S.sites[office];
    let near = 99, blownT = -1, through = -1;
    for (let k = 0; k < 70 * 30 && through < 0; k++) {
      RTS.tick(1 / 30, 1);
      if (blownT < 0) { if (b.state === 'blown') blownT = k / 30; else for (const u of rmen) near = Math.min(near, Math.hypot(u.x - b.x, u.z - b.z)); }
      else if (rmen.some(u => u.alive && N.cellOf(u.x, u.z) % 96 === Math.floor(b.x + .01) && Math.abs(u.z - b.z) < 1.5)) through = k / 30;
    }
    return { order, office, near, blownT, through, state: b.state };
  }, [office, OPEN]);
  t.ok(nSel === 2 && ba.order.breach && ba.order.breach.si === office && ba.order.breach.nx === -1 && ba.order.eOcc < 0 && ba.order.rOcc === office, `breachAssault: ${nSel} selected; engineers' breach ${JSON.stringify(ba.order.breach)}, engineers occ ${ba.order.eOcc}, riflemen occ ${ba.order.rOcc}`);
  t.ok(ba.blownT > 0 && ba.near >= 6 && ba.through > ba.blownT, `breachAssault: the riflemen came no nearer than ${ba.near.toFixed(1)} m before the blast at ${ba.blownT.toFixed(1)} s; through the hole at ${ba.through.toFixed(1)} s (${ba.state})`);

  // deadEngineersNoBlast: the engineers die while planting
  g = await fresh([['engineer', 0, 22, 68], FAR]);
  const de = await page.evaluate(async ([office, OPEN]) => {
    const A = RTS.actions, R = await import('./js/rts/routes.js'), U = await import('./js/rts/units.js'), { W, idx } = await import('./js/world.js');
    const open = eval(OPEN), gp = RTS.G.placements[0].grp; A.addPoint(gp, 53.8, 68.5); A.fight();
    RTS.units.forEach(u => { if (u.team === 0) u.hp = 1e9; });
    const b = R.plans.get(gp).breach, men = RTS.units.filter(u => u.grp === gp);
    let k = 0; for (; k < 40 * 30 && b.state !== 'plant'; k++) RTS.tick(1 / 30, 1);
    const planting = b.state === 'plant', o0 = open(W, idx, b);
    RTS.tick(1 / 30, 30); men.forEach(u => U.__test.kill(u));
    const seen = new Set(); for (let j = 0; j < 10 * 30; j++) { RTS.tick(1 / 30, 1); seen.add(b.state); }
    return { planting, at: k / 30, state: b.state, seen: [...seen], o0, o1: open(W, idx, b) };
  }, [office, OPEN]);
  t.ok(de.planting && de.state === 'off' && !de.seen.includes('blown') && de.o1 - de.o0 < .05, `deadEngineersNoBlast: planting at ${de.at.toFixed(1)} s; then ${de.seen.join(', ')}; the patch ${(de.o0 * 100).toFixed(0)} % -> ${(de.o1 * 100).toFixed(0)} % open`);

  // breachTargetGone: the wall is blown open by rockets before the engineers get there; the assault squad goes in anyway
  g = await fresh([['engineer', 0, 22, 66], ['rifle', 0, 20, 72], FAR]);
  const tg = await page.evaluate(async ([office, OPEN]) => {
    const A = RTS.actions, R = await import('./js/rts/routes.js'), U = await import('./js/rts/units.js'), S = await import('./js/rts/sites.js'), N = await import('./js/rts/nav.js'), { WPN } = await import('./js/rts/config.js'), { W, idx } = await import('./js/world.js');
    const open = eval(OPEN), [pe, pr] = RTS.G.placements; A.addPoint(pe.grp, 53.8, 68.5); A.addPoint(pr.grp, 60, 68.5);
    A.fight(); RTS.units.forEach(u => { if (u.team === 0) u.hp = 1e9; });
    const b = R.plans.get(pe.grp).breach;
    for (const [dz, y] of [[-.6, .6], [.6, .6], [-.6, 1.6], [.6, 1.6], [0, 1.1]]) U.blast(b.x - .3, y, b.z + dz, WPN.rocket, 1, null);
    const o = open(W, idx, b), seen = []; let inside = -1, blasts = 0;
    const rmen = RTS.units.filter(u => u.grp === pr.grp), s = S.sites[office];
    for (let k = 0; k < 60 * 30 && inside < 0; k++) {
      RTS.tick(1 / 30, 1); if (seen.at(-1) !== b.state) seen.push(b.state);
      if (rmen.some(u => u.alive && s.cells.includes(N.cellOf(u.x, u.z)))) inside = k / 30;
    }
    return { o, seen, inside, alive: S.siteAlive(office) };
  }, [office, OPEN]);
  t.ok(tg.o >= .6 && tg.seen.includes('off') && !tg.seen.includes('blown') && !tg.seen.includes('fuse'), `breachTargetGone: the patch ${(tg.o * 100).toFixed(0)} % open by rockets; states ${tg.seen.join(' > ')}`);
  t.ok(tg.inside >= 0, `breachTargetGone: the assault squad got in at ${tg.inside.toFixed(1)} s (office standing ${tg.alive})`);

  // breachWindowWall: two engineer squads on the house at (30.4, 28): one on its west wall, one on its front (door) wall
  g = await fresh([['engineer', 0, 18, 24], ['engineer', 0, 18, 36], FAR]);
  const ww = await page.evaluate(async OPEN => {
    const A = RTS.actions, R = await import('./js/rts/routes.js'), S = await import('./js/rts/sites.js'), { W, idx } = await import('./js/world.js'), { NC } = await import('./js/rts/config.js');
    const open = eval(OPEN), si = S.sites.findIndex(s => Math.abs(s.x0 - 30.4) < .01 && Math.abs(s.z0 - 28) < .01), s = S.sites[si];
    const doorX = s.doors.filter(k => (k / NC | 0) === Math.floor(s.z0)).map(k => k % NC + .5);
    // on the front wall, beside the doorway, so the patch takes in its frame
    const fx = doorX.length ? Math.min(...doorX) - 1.4 : (s.x0 + s.x1) / 2;
    const [p1, p2] = RTS.G.placements;
    const r1 = A.addPoint(p1.grp, fx, 28.1), r2 = A.addPoint(p2.grp, 30.5, 31.2);
    A.fight(); RTS.units.forEach(u => { if (u.team === 0) u.hp = 1e9; });
    const b1 = R.plans.get(p1.grp).breach, b2 = R.plans.get(p2.grp).breach;
    for (let k = 0; k < 50 * 30 && !(b1.state === 'blown' || b1.state === 'off') | !(b2.state === 'blown' || b2.state === 'off'); k++) RTS.tick(1 / 30, 1);
    RTS.tick(1 / 30, 30);
    return { r1, r2, doorX, s1: b1.state, s2: b2.state, n1: [b1.nx, b1.nz], n2: [b2.nx, b2.nz], o1: open(W, idx, b1), o2: open(W, idx, b2), alive: S.siteAlive(si) };
  }, OPEN);
  t.ok(ww.s1 === 'blown' && ww.o1 >= .8 && ww.n1[1] === -1, `breachWindowWall: door wall (door at x ${ww.doorX.join(',')}) ${ww.r1} on ${ww.n1} -> ${ww.s1}, ${(ww.o1 * 100).toFixed(0)} % open`);
  t.ok(ww.s2 === 'blown' && ww.o2 >= .8 && ww.n2[0] === -1 && ww.alive, `breachWindowWall: west wall ${ww.r2} -> ${ww.s2}, ${(ww.o2 * 100).toFixed(0)} % open; the house stands ${ww.alive}`);

  // autofillBreach: ten auto-fills with an unlimited budget
  const af = await page.evaluate(async () => {
    const A = RTS.actions, S = await import('./js/rts/sites.js'), { NC, ZONES, ZZ } = await import('./js/rts/config.js');
    if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0); RTS.ui.budget = 3;
    const bad = [], tally = { eng: 0, runs: 0 };
    const doorOn = (s, nx, nz) => s.doors.some(k => { const cx = k % NC, cz = k / NC | 0; return nx < 0 ? cx === Math.floor(s.x0) : nx > 0 ? cx === Math.floor(s.x1 - .2) : nz < 0 ? cz === Math.floor(s.z0) : cz === Math.floor(s.z1 - .2); });
    for (let run = 0; run < 10; run++) {
      A.clearSide(0); A.clearSide(1); A.autofill(0); tally.runs++;
      const mine = RTS.G.placements.filter(p => p.team === 0), eng = mine.filter(p => p.type === 'engineer'), occ = mine.filter(p => (p.occ ?? -1) >= 0).map(p => p.occ);
      if (!eng.length) continue;
      tally.eng++;
      if (eng.length > 1) bad.push(`run ${run}: ${eng.length} engineer squads`);
      const b = eng[0].breach;
      if (!occ.length || !b || !occ.includes(b.si)) { bad.push(`run ${run}: breach ${JSON.stringify(b)} with building orders ${occ}`); continue; }
      const s = S.sites[b.si], cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, zx = (ZONES[0][0] + ZONES[0][1]) / 2 - cx, zz = (ZZ[0] + ZZ[1]) / 2 - cz;
      const walls = [[-1, 0], [1, 0], [0, -1], [0, 1]].filter(([nx, nz]) => !doorOn(s, nx, nz)).sort((a, c) => (c[0] * zx + c[1] * zz) - (a[0] * zx + a[1] * zz));
      if (doorOn(s, b.nx, b.nz) || b.nx !== walls[0][0] || b.nz !== walls[0][1]) bad.push(`run ${run}: breach on wall ${[b.nx, b.nz]}, best ${walls[0]}`);
    }
    RTS.ui.budget = 1; return { bad, tally };
  });
  t.ok(af.tally.eng > 0 && af.bad.length === 0, `autofillBreach: engineers in ${af.tally.eng} of ${af.tally.runs} fills; problems: ${af.bad.join('; ') || 'none'}`);

  // releaseKeepsCharge: a stand-off release while the engineers back off from their charge: it still blows and its
  // lamp goes; a release before the charge is set calls it off with no lamp left on the wall
  const rel = async when => { await fresh([['engineer', 0, 22, 68], FAR]); return page.evaluate(async when => {
    const A = RTS.actions, R = await import('./js/rts/routes.js');
    const gp = RTS.G.placements[0].grp; A.addPoint(gp, 53.8, 68.5); A.fight(); RTS.units.forEach(u => { if (u.team === 0) u.hp = 1e9; });
    const b = R.plans.get(gp).breach; let k = 0;
    while (b.state !== when && k++ < 40 * 30) RTS.tick(1 / 30, 1);
    const at = b.state; R.releasePlans(0, RTS.units);
    for (k = 0; k < 15 * 30 && b.state !== 'blown'; k++) RTS.tick(1 / 30, 1);
    return { at, state: b.state, lamp: !!b.lamp };
  }, when); };
  const rb = await rel('back'), rgo = await rel('go');
  t.ok(rb.at === 'back' && rb.state === 'blown' && !rb.lamp && rgo.state === 'off' && !rgo.lamp, `releaseKeepsCharge: released in ${rb.at}: ${rb.state}, lamp ${rb.lamp}; released in ${rgo.at}: ${rgo.state}, lamp ${rgo.lamp}`);
};
