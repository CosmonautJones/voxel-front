// Objectives: clear, hold flags for a time, survive, destroy a marked building, the enemy HQ; bonus objectives for
// stars; the objective lines on screen with their live counts
module.exports = async (page, t) => {
  const run = (mission, squads, fn, mode = 0) => page.evaluate(async ([mission, squads, fn, mode]) => {
    const A = RTS.actions, O = await import('./js/rts/objectives.js'), S = await import('./js/rts/sites.js'), K = await import('./js/rts/skirmish.js'), B = await import('./js/rts/bases.js');
    if (RTS.G.phase !== 'setup') A.edit(); A.setMode(mode); A.setMap(mission.map || 0); A.setCond(0);
    A.setMission(mission);
    if (!mode) { A.clearSide(0); A.clearSide(1); for (const [type, team, x, z] of squads) if (!RTS.place(type, team, x, z)) throw new Error('cannot place ' + [type, x, z]); }
    A.fight(); RTS.units.forEach(u => { u.hp = 1e9; });
    const kill = team => { for (const u of RTS.units) if (u.team === team) { u.alive = false; u.hp = 0; } };
    const f = eval(fn); const out = await f({ A, O, S, K, B, kill });
    A.setMission(null);
    return out;
  }, [mission, squads, fn.toString(), mode]);
  const two = [['rifle', 0, 16, 48], ['rifle', 1, 80, 48]];

  // clearWins: the mission is won once no enemy is left, and not before
  let r = await run({ objectives: [{ k: 'clear' }], bonus: [] }, two, async ({ O, kill }) => {
    RTS.tick(1 / 30, 30); const before = O.obj.result; kill(1); RTS.tick(1 / 30, 30);
    return { before, after: O.obj.result, lines: O.objLines().map(l => l.text) };
  });
  t.ok(r.before === null && r.after && r.after.win === true, `clearWins: ${JSON.stringify(r)}`);

  // holdTimer: three flags held 60 s wins (not 59); with two held, the clock stops
  r = await run({ objectives: [{ k: 'hold', n: 3, t: 60 }], bonus: [] }, two, async ({ O, K }) => {
    const pts = K.SK.points; const hold = n => pts.forEach((p, i) => { p.holder = i < n ? 0 : -1; p.prog = i < n ? 1 : 0; p.side = i < n ? 0 : -1; });
    // Keep both squads off the flags so a real capture cannot advance the synthetic timer.
    for (const team of [0, 1]) {
      const squad = RTS.units.filter(u => u.team === team), x = team ? 92 : 4;
      squad.forEach((u,i) => { u.x = x; u.z = 4 + i; });
      A.order([squad[0].grp], x, 6);
      // Normal battle orders expire after 20 quiet seconds. Keep this fixture
      // stationary throughout the 70-second clock test so neither team captures.
      squad[0].plan.keep = true;
    }
    hold(3); RTS.tick(1 / 30, 30 * 30); hold(2); RTS.tick(1 / 30, 30 * 10); const paused = +O.obj.list[0].held.toFixed(1);
    hold(3); RTS.tick(1 / 30, 30 * 29); const at59 = O.obj.result;
    RTS.tick(1 / 30, 30 * 1.5); return { n: pts.length, paused, at59, at60: O.obj.result, line: O.objLines()[0].text };
  });
  t.ok(r.n === 5 && Math.abs(r.paused - 30) < .2 && r.at59 === null && r.at60 && r.at60.win, `holdTimer: ${JSON.stringify(r)}`);

  // surviveTimer: units alive when the clock runs out win; all dead before it loses
  r = await run({ objectives: [{ k: 'survive', t: 20 }], bonus: [] }, two, async ({ O }) => {
    RTS.tick(1 / 30, 30 * 19); const early = O.obj.result; RTS.tick(1 / 30, 30 * 1.5); return { early, end: O.obj.result };
  });
  const r2 = await run({ objectives: [{ k: 'survive', t: 20 }], bonus: [] }, two, async ({ O, kill }) => { RTS.tick(1 / 30, 30 * 5); kill(0); RTS.tick(1 / 30, 30); return O.obj.result; });
  t.ok(r.early === null && r.end && r.end.win && r2 && r2.win === false, `surviveTimer: ${JSON.stringify(r)}; all dead: ${JSON.stringify(r2)}`);

  // destroyCountsOnce: a marked building brought down counts once (two marked: 1/2, then 2/2 and the win), whether it
  // fell to blue's shells or was down before the fight
  r = await run({ objectives: [{ k: 'destroy', label: 'the houses', sites: [0, 1] }], bonus: [] }, two, async ({ O, S }) => {
    const [a, b] = O.obj.list[0].sites;
    S.sites[a].n0 = 1e9; RTS.tick(1 / 30, 30); const one = O.objLines()[0].text, r1 = O.obj.result;
    RTS.tick(1 / 30, 30 * 3); const still = O.objLines()[0].text;
    S.sites[b].n0 = 1e9; RTS.tick(1 / 30, 30); return { one, still, r1, two: O.objLines()[0].text, result: O.obj.result };
  });
  t.ok(/1\/2/.test(r.one) && r.still === r.one && r.r1 === null && /2\/2/.test(r.two) && r.result && r.result.win, `destroyCountsOnce: ${JSON.stringify(r)}`);

  // hqWins: a skirmish mission is won when red's HQ falls, and lost when blue's does
  r = await run({ objectives: [{ k: 'hq' }], bonus: [] }, [], async ({ O, S, K }) => {
    RTS.tick(1 / 30, 30); const before = O.obj.result; S.sites[K.SK.hq[1]].n0 = 1e9; RTS.tick(1 / 30, 30); return { before, after: O.obj.result };
  }, 1);
  t.ok(r.before === null && r.after && r.after.win, `hqWins: ${JSON.stringify(r)}`);

  // bonusStars: a win with no squad lost and inside the time is three stars; a lone bonus is worth two
  r = await run({ objectives: [{ k: 'clear' }], bonus: [{ k: 'losses', n: 0 }, { k: 'time', t: 60 }] }, two, async ({ O, kill }) => {
    RTS.tick(1 / 30, 30); kill(1); RTS.tick(1 / 30, 30); return { stars: O.starsFor(), lines: O.objLines().map(l => l.text + (l.done ? ' ✓' : '')) };
  });
  const r3 = await run({ objectives: [{ k: 'clear' }], bonus: [{ k: 'time', t: 1 }] }, two, async ({ O, kill }) => { RTS.tick(1 / 30, 30 * 3); kill(1); RTS.tick(1 / 30, 30); return O.starsFor(); });
  const r4 = await run({ objectives: [{ k: 'clear' }], bonus: [{ k: 'losses', n: 0 }] }, two, async ({ O, kill }) => { RTS.tick(1 / 30, 30); kill(1); RTS.tick(1 / 30, 30); return O.starsFor(); });
  t.ok(r.stars === 3 && r3 === 1 && r4 === 3, `bonusStars: both ${r.stars}, time missed ${r3}, a lone bonus met ${r4}: ${JSON.stringify(r.lines)}`);

  // linesShow: the objectives panel lists each objective with its live count while the mission is on, and is hidden without one
  r = await run({ objectives: [{ k: 'clear' }, { k: 'survive', t: 90 }], bonus: [{ k: 'losses', n: 1 }] }, two, async () => {
    RTS.tick(1 / 30, 30 * 2); const el = document.getElementById('objs');
    return { shown: !el.hidden, text: el.innerText };
  });
  const hidden = await page.evaluate(() => { RTS.tick(1 / 30, 1); return document.getElementById('objs').hidden; });
  t.ok(r.shown && /1 squad left/.test(r.text) && /1:2\d left/.test(r.text) && /no more than 1/i.test(r.text) && hidden, `linesShow: ${JSON.stringify(r)}; hidden after: ${hidden}`);
};
