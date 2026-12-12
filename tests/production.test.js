// Production: units bought from a side's buildings, paid when queued, come out of the door in turn and walk to its
// rally point; the last one queued can be taken off for its cost back; a building lost refunds its queue
module.exports = async (page, t) => {
  const start = map => page.evaluate(map => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMode(1); A.setMap(map); A.setCond(0); A.fight();
    RTS.units.forEach(u => { u.hp = 1e9; });
  }, map);

  // queueAndRally: two rifle squads at the HQ: 480 paid at once; out of the door one after the other; to the rally
  await start(2);
  const q = await page.evaluate(async () => {
    const A = RTS.actions, Bs = await import('./js/rts/bases.js'), K = await import('./js/rts/skirmish.js'), S = await import('./js/rts/sites.js');
    const hq = Bs.buildings.find(b => b.kind === 'hq' && b.team === 0), s0 = K.SK.supply[0], n0 = RTS.G.placements.length;
    const r = [A.queue(hq, 'rifle'), A.queue(hq, 'rifle'), A.queue(hq, 'tank')], paid = s0 - K.SK.supply[0];
    const rally = [(hq.x0 + hq.x1) / 2 + 12, (hq.z0 + hq.z1) / 2 + 6]; A.setRally(hq, rally[0], rally[1]);
    const out = [];
    const mine = () => RTS.G.placements.slice(n0).filter(p => p.team === 0);   // red's commander buys too
    // Isolate rally navigation from the commander reaching the rally and displacing the arrivals.
    for (let s = 0; s < 40; s++) {
      for (const u of RTS.units) if (u.team === 1) { u.x = 88 + u.id % 4; u.z = 76 + u.id % 12; }
      RTS.tick(1 / 30, 30);
      const n = mine().length; if (n > out.length) out.push(s + 1);
    }
    const fresh = mine(), door = S.sites[hq.site].doors.length;
    const at = fresh.map(p => { const L = RTS.units.find(u => u.grp === p.grp && u.alive); return L ? +Math.hypot(L.x - rally[0], L.z - rally[1]).toFixed(1) : -1; });
    return { r, paid, out, types: fresh.map(p => p.type), at, door, left: hq.q.length };
  });
  t.ok(q.r.join() === 'ok,ok,locked' && q.paid === 480 && q.out.length === 2 && Math.abs(q.out[0] - 12) <= 1 && Math.abs(q.out[1] - 24) <= 1 && q.left === 0,
    `queueAndRally: ${JSON.stringify(q)}`);
  t.ok(q.types.join() === 'rifle,rifle' && q.at.every(d => d >= 0 && d < 6.5), `queueAndRally: at the rally: ${JSON.stringify(q.at)}`);   // the second squad stands beside the first (the door is 13 m off)

  // refund: the last one queued comes off and its cost comes back; poor and full say so
  const f = await page.evaluate(async () => {
    const A = RTS.actions, Bs = await import('./js/rts/bases.js'), K = await import('./js/rts/skirmish.js');
    const hq = Bs.buildings.find(b => b.kind === 'hq' && b.team === 0); K.SK.supply[0] = 1000;
    A.queue(hq, 'rifle'); A.queue(hq, 'engineer'); const s1 = K.SK.supply[0], back = A.unqueue(hq), s2 = K.SK.supply[0];
    while (hq.q.length) A.unqueue(hq); K.SK.supply[0] = 5000; const full = []; for (let i = 0; i < 6; i++) full.push(A.queue(hq, 'rifle'));
    while (hq.q.length) A.unqueue(hq);
    K.SK.supply[0] = 100; const poor = A.queue(hq, 'rifle');
    return { back, refund: s2 - s1, full: full.at(-1), n: full.filter(r => r === 'ok').length, poor };
  });
  t.ok(f.back === 'engineer' && f.refund === 260 && f.full === 'full' && f.n === 5 && f.poor === 'poor', `refund: ${JSON.stringify(f)}`);

  // queueBuildingLost: a barracks shelled down mid-build: the queue is refunded and cleared
  await start(2);
  const l = await page.evaluate(async () => {
    const A = RTS.actions, Bs = await import('./js/rts/bases.js'), K = await import('./js/rts/skirmish.js'), U = await import('./js/rts/units.js'), { WPN } = await import('./js/rts/config.js');
    const eng = RTS.G.placements.find(p => p.team === 0 && p.type === 'engineer').grp, L = RTS.units.find(u => u.grp === eng);
    let spot = null;
    for (const dz of [0, 9, -9, 18, -18, 27, -27]) for (const dx of [0, -5, 5, 9]) if (!spot && Bs.canBuild(0, 'barracks', L.x + dx, L.z + dz) === true) spot = [L.x + dx, L.z + dz];
    A.build(eng, 'barracks', spot[0], spot[1]); const b = Bs.buildings.at(-1);
    let k = 0; while (b.done < 1 && k++ < 400) RTS.tick(1 / 30, 15);
    K.SK.supply[0] = 1000; const r = [A.queue(b, 'rocket'), A.queue(b, 'sniper')], s1 = K.SK.supply[0];
    RTS.tick(1 / 30, 30 * 5);
    A.order([eng], 8, 10); const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    for (let n = 0; n < 54 && !b.dead; n++) { U.blast(cx + (n % 3 - 1) * 2.4, [.5, 1.5, 2.5, 3.5, 2.6, 1][n / 9 | 0], cz + ((n / 3 | 0) % 3 - 1) * 1.8, WPN.arty, 1, null, null); RTS.tick(1 / 30, 6); }
    RTS.tick(1 / 30, 30 * 2);
    return { r, dead: b.dead, refund: K.SK.supply[0] - s1, q: b.q.length };
  });
  t.ok(l.r.join() === 'ok,ok' && l.dead && l.refund >= 570 && l.q === 0, `queueBuildingLost: ${JSON.stringify(l)}`);
  await page.evaluate(() => { RTS.actions.edit(); RTS.actions.setMode(0); });
};
