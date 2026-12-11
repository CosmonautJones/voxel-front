// Supply points: five a map, taken by infantry standing near the pole, each held one giving 3 supply a second
module.exports = async (page, t) => {
  // on map m in a skirmish, keep `who` ([[team, n], ...] men) standing round point i for s seconds; the point's state
  // every second. Everyone else is sent far off; nobody dies
  const hold = (m, i, who, s, cond = 0, smoke = false) => page.evaluate(async ([m, i, who, s, cond, smoke]) => {
    const A = RTS.actions, K = await import('./js/rts/skirmish.js'), Sm = await import('./js/rts/smoke.js');
    if (RTS.G.phase !== 'setup') A.edit(); A.setMode(1); A.setMap(m); A.setCond(cond); A.fight();
    const P = K.SK.points[i], men = [];
    for (const [team, n] of who) men.push(...RTS.units.filter(u => u.team === team && u.kind === 'inf').slice(0, n));
    RTS.units.forEach(u => { u.hp = 1e9; });
    if (smoke) Sm.addCloud(P.x, P.z, 0, 0, 1);
    const log = [];
    for (let k = 0; k < s * 30; k++) {
      RTS.units.forEach(u => { if (men.includes(u)) { const a = men.indexOf(u) * 1.3; u.x = P.x + Math.cos(a) * 2; u.z = P.z + Math.sin(a) * 2; } else if (u.kind === 'inf') { u.x = u.team ? 90 : 6; u.z = 6 + (u.id % 20); } });
      RTS.tick(1 / 30, 1);
      if (k % 30 === 29) log.push([P.holder, +P.prog.toFixed(2), P.side]);
    }
    return { log, inc: [K.income(0), K.income(1)], P: { x: P.x, z: P.z } };
  }, [m, i, who, s, cond, smoke]);
  const doneAt = (log, team) => { const k = log.findIndex(e => e[0] === team); return k < 0 ? -1 : k + 1; };

  // pointsPlaced: five on every map, each on open ground outside the buildings, one near each zone, three in the middle
  for (const m of [0, 1, 2]) {
    const pp = await page.evaluate(async m => {
      const A = RTS.actions, K = await import('./js/rts/skirmish.js'), N = await import('./js/rts/nav.js'), S = await import('./js/rts/sites.js');
      if (RTS.G.phase !== 'setup') A.edit(); A.setMode(1); A.setMap(m);
      return K.SK.points.map(p => ({ x: +p.x.toFixed(1), z: +p.z.toFixed(1), walk: N.canWalk(p.x, p.z), site: S.siteAt(p.x, p.z), holder: p.holder }));
    }, m);
    const xs = pp.map(p => p.x).sort((a, b) => a - b);
    t.ok(pp.length === 5 && pp.every(p => p.walk && p.site < 0 && p.holder === -1) && xs[0] < 38 && xs[4] > 58 && xs.slice(1, 4).every(x => x > 38 && x < 58),
      `pointsPlaced (map ${m}): ${JSON.stringify(pp)}`);
  }

  // pointCaptures: one man takes the middle point in 10 s; a full squad in 5 s (twice as fast at most)
  let r = await hold(2, 2, [[0, 1]], 12);
  t.ok(Math.abs(doneAt(r.log, 0) - 10) <= 1, `pointCaptures: one man held it after ${doneAt(r.log, 0)} s ${JSON.stringify(r.log)}`);
  r = await hold(2, 2, [[0, 6]], 7);
  t.ok(Math.abs(doneAt(r.log, 0) - 5) <= 1, `pointCaptures: six men after ${doneAt(r.log, 0)} s`);
  t.ok(r.inc.join() === '7,4', `pointIncome: blue holds one point: income ${r.inc}`);

  // contestedStops: a red man beside the blue one: it doesn't move
  r = await hold(2, 2, [[0, 1], [1, 1]], 5);
  t.ok(r.log.every(e => e[0] === -1 && e[1] === 0), `contestedStops: ${JSON.stringify(r.log)}`);

  // captureInSmoke: at night, under smoke, one man still takes it in 10 s: it is presence, not sight
  r = await hold(2, 2, [[0, 1]], 12, 2, true);
  t.ok(Math.abs(doneAt(r.log, 0) - 10) <= 1, `captureInSmoke: held after ${doneAt(r.log, 0)} s at night under smoke`);

  // retake: red takes a point blue holds by first running it down to nothing (neutral at 10 s), then up again
  const rt = await page.evaluate(async () => {
    const K = await import('./js/rts/skirmish.js'), P = K.SK.points[2]; RTS.units.forEach(u => { u.hp = 1e9; });
    const red = RTS.units.find(u => u.team === 1 && u.kind === 'inf'); const log = [];
    for (let k = 0; k < 21 * 30; k++) {
      RTS.units.forEach(u => { if (u === red) { u.x = P.x + 1; u.z = P.z; } else if (u.kind === 'inf') { u.x = u.team ? 90 : 6; u.z = 6 + (u.id % 20); } });
      RTS.tick(1 / 30, 1); if (k % 30 === 29) log.push([P.holder, +P.prog.toFixed(2), P.side]);
    }
    RTS.actions.edit(); RTS.actions.setCond(0); RTS.actions.setMode(0); return log;
  });
  const neutral = rt.findIndex(e => e[0] === -1) + 1, red = doneAt(rt, 1);
  t.ok(Math.abs(neutral - 10) <= 1 && Math.abs(red - 20) <= 1.5, `retake: neutral after ${neutral} s, red's after ${red} s ${JSON.stringify(rt)}`);
};
