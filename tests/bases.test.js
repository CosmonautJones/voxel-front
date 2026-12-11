// Bases: engineers put up buildings in a skirmish. The building rises layer by layer while an engineer works within
// 4 m, becomes a site with a door when done and unlocks units; footprints off the zone, on a road or on another
// building are refused and cost nothing; shelling stops a rising building and can take it down; the HQ's fall ends it
module.exports = async (page, t) => {
  const start = map => page.evaluate(map => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMode(1); A.setMap(map); A.setCond(0); A.fight();
    RTS.units.forEach(u => { u.hp = 1e9; });
  }, map);

  // buildingRises: engineers sent to build a barracks next to them; it rises while they work, then is a site that unlocks rockets
  await start(2);
  const r = await page.evaluate(async () => {
    const A = RTS.actions, Bs = await import('./js/rts/bases.js'), S = await import('./js/rts/sites.js'), K = await import('./js/rts/skirmish.js');
    const eng = RTS.G.placements.find(p => p.team === 0 && p.type === 'engineer').grp, men = RTS.units.filter(u => u.grp === eng);
    let spot = null;
    for (const dz of [0, 9, -9, 18, -18, 27, -27]) for (const dx of [0, -5, 5, 9]) if (!spot && Bs.canBuild(0, 'barracks', men[0].x + dx, men[0].z + dz) === true) spot = [men[0].x + dx, men[0].z + dz];
    if (!spot) return { err: 'no spot' };
    const before = A.unlocked(0).slice(), sup = K.SK.supply[0], res = A.build(eng, 'barracks', spot[0], spot[1]), b = Bs.buildings.at(-1), paid = sup - K.SK.supply[0];
    const near = () => men.some(u => u.alive && Math.max(b.x0 - u.x, u.x - b.x1, 0) ** 2 + Math.max(b.z0 - u.z, u.z - b.z1, 0) ** 2 <= 16);
    let tt = 0, work = 0, tops = new Set(), siteMid = null;
    while (b.done < 1 && tt < 120) { RTS.tick(1 / 30, 15); tt += .5; if (near()) work += .5; tops.add(b.top); if (b.done > .5 && b.done < .9 && siteMid == null) siteMid = S.siteAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2); }
    const s = S.sites[b.site];
    return { res, paid, before, after: A.unlocked(0), done: b.done, work, tt, layers: tops.size, siteMid, site: b.site, doors: s ? s.doors.length : 0, alive: s ? S.siteAlive(b.site) : false };
  });
  t.ok(r.res === 'ok' && r.paid === 500 && r.layers >= 8 && r.siteMid === -1 && r.done >= 1 && Math.abs(r.work - 25) <= 3, `buildingRises: ${JSON.stringify(r)}`);
  t.ok(r.site >= 0 && r.doors > 0 && r.alive && !r.before.includes('rocket') && r.after.includes('rocket') && r.after.includes('sniper'), `buildingRises: a site with a door, unlocks rockets and snipers: ${JSON.stringify(r)}`);

  // buildRules: on a road, out of the zone, on another building, without the supply: refused with a reason, nothing paid;
  // near a point the side holds: allowed
  await start(0);
  const q = await page.evaluate(async () => {
    const A = RTS.actions, Bs = await import('./js/rts/bases.js'), K = await import('./js/rts/skirmish.js');
    const eng = RTS.G.placements.find(p => p.team === 0 && p.type === 'engineer').grp, sup = K.SK.supply[0];
    const road = Bs.canBuild(0, 'pit', 14, 48.8), zone = Bs.canBuild(0, 'pit', 50, 8), r1 = A.build(eng, 'pit', 14, 48.8), paid1 = sup - K.SK.supply[0];
    let spot = null; for (let z = 10; z < 88 && !spot; z += 3) for (let x = 6; x < 24 && !spot; x += 3) if (Bs.canBuild(0, 'barracks', x, z) === true) spot = [x, z];
    const r2 = A.build(eng, 'barracks', spot[0], spot[1]); K.SK.supply[0] = 2000; const over = Bs.canBuild(0, 'pit', spot[0] + 1, spot[1]);   // supply is checked first
    K.SK.supply[0] = 100; const poor = Bs.canBuild(0, 'motor', 12, 20); K.SK.supply[0] = 2000;
    // a point outside the zone: refused there until it is held
    let held = null;
    for (const pt of K.SK.points.filter(p => p.x > 30)) for (const [dx, dz] of [[0, 6], [0, -6], [6, 0], [-6, 0], [5, 5], [-5, 5], [5, -5], [-5, -5], [0, 8], [8, 0], [-8, 0], [0, -8]]) {
      const x = pt.x + dx, z = pt.z + dz; if (held || Bs.canBuild(0, 'pit', x, z) !== 'zone') continue;
      pt.holder = 0; pt.prog = 1; const c = Bs.canBuild(0, "pit", x, z); pt.holder = -1; pt.prog = 0;
      if (c === true) held = [x, z, c];
    }
    return { road, zone, r1, paid1, r2, over, poor, held };
  });
  t.ok(q.road === 'road' && q.zone === 'zone' && q.r1 === 'road' && q.paid1 === 0, `buildRules: road ${q.road}, out of the zone ${q.zone}, build ${q.r1}, paid ${q.paid1}`);
  t.ok(q.r2 === 'ok' && q.over === 'building' && q.poor === 'supply' && q.held && q.held[2] === true, `buildRules: ${JSON.stringify(q)}`);

  // buildingShelledRising: half built, the engineers sent off: it stops; not a site; shelled, it is gone from the list
  await start(2);
  const sh = await page.evaluate(async () => {
    const A = RTS.actions, Bs = await import('./js/rts/bases.js'), S = await import('./js/rts/sites.js'), U = await import('./js/rts/units.js'), { WPN } = await import('./js/rts/config.js');
    const eng = RTS.G.placements.find(p => p.team === 0 && p.type === 'engineer').grp, L = RTS.units.find(u => u.grp === eng);
    let spot = null;
    for (const dz of [0, 9, -9, 18, -18, 27, -27]) for (const dx of [0, -5, 5, 9]) if (!spot && Bs.canBuild(0, 'barracks', L.x + dx, L.z + dz) === true) spot = [L.x + dx, L.z + dz];
    A.build(eng, 'barracks', spot[0], spot[1]); const b = Bs.buildings.at(-1);
    let k = 0; while (b.done < .5 && k++ < 400) RTS.tick(1 / 30, 15);
    A.order([eng], 8, 10); RTS.tick(1 / 30, 30 * 8);
    const d0 = b.done; RTS.tick(1 / 30, 30 * 6); const d1 = b.done, site = S.siteAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    for (let n = 0; n < 36; n++) { U.blast(cx + (n % 3 - 1) * 2.4, [.5, 1.5, 2.5, 3.5][n / 9 | 0], cz + ((n / 3 | 0) % 3 - 1) * 1.8, WPN.arty, 1, null, null); RTS.tick(1 / 30, 4); }
    RTS.tick(1 / 30, 30 * 4);
    return { half: +d0.toFixed(3), later: +d1.toFixed(3), site, dead: b.dead, listed: Bs.buildings.includes(b) };
  });
  t.ok(sh.half >= .5 && sh.later === sh.half && sh.site === -1 && sh.dead && !sh.listed, `buildingShelledRising: ${JSON.stringify(sh)}`);

  // hqDeathEnds: red's HQ shelled until it can no longer be held: blue wins
  await start(2);
  const h = await page.evaluate(async () => {
    const U = await import('./js/rts/units.js'), K = await import('./js/rts/skirmish.js'), { WPN } = await import('./js/rts/config.js');
    const [x0, z0, x1, z1] = K.SK.hqBox[1].map(v => v * .2), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (let n = 0; n < 45 && K.hqAlive(1); n++) { U.blast(cx + (n % 3 - 1) * 1.8, [.5, 1.5, 2.5, 3.5, 2][n / 9 | 0], cz + ((n / 3 | 0) % 3 - 1) * 1.8, WPN.arty, 1, null, null); RTS.tick(1 / 30, 6); }
    let k = 0; while (RTS.G.phase === 'battle' && k++ < 40) RTS.tick(1 / 30, 15);
    return { alive: K.hqAlive(1), phase: RTS.G.phase, win: RTS.G.win, end: document.getElementById('endS').textContent.replace(/\s+/g, ' ') };
  });
  t.ok(!h.alive && h.phase === 'over' && h.win === 0, `hqDeathEnds: ${JSON.stringify(h)}`);
  t.ok(/Units built blue · red\s*\d+ · \d+/.test(h.end) && /Supply earned blue · red\s*[\d,]+ · [\d,]+/.test(h.end), `endCard: the skirmish's end card counts units built and supply earned: ${h.end}`);
  await page.evaluate(() => { RTS.actions.edit(); RTS.actions.setMode(0); });
};
