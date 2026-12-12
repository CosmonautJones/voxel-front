// Suppression: near misses and close blasts fill a man's meter; above 0.6 he is pinned (on his feet, not advancing:
// he goes for cover) until it drains below 0.3. A pinned squad holds without counting as stuck. Men at windows
// no longer bob below the sill between shots.
module.exports = async (page, t) => {
  await page.evaluate(async () => { (await import('./js/rts/tactics.js')).tacticsOpts.nades = false; });   // no grenades here: grenades.test
  const fresh = (squads) => page.evaluate(async squads => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0); A.clearSide(0); A.clearSide(1);
    for (const [type, team, x, z, route] of squads) { if (!RTS.place(type, team, x, z)) throw new Error('cannot place ' + [type, x, z]); if (route) RTS.G.placements.at(-1).route = route; }
    A.fight(); return RTS.G.placements.map(p => p.grp);
  }, squads);
  // one man of blue's first squad alone at (x, z), the rest out of the way; everyone hard to kill
  const LONE = `(grp, x, z) => { const men = RTS.units.filter(u => u.grp === grp); men.forEach((u, i) => { u.x = i ? 8 + i : x; u.z = i ? 88 : z; u.y = 0; u.hp = 1e9; }); return men[0]; }`;

  // nearMissesPin: a dozen rounds 0.8-1.2 m to his side pin him; prone; recovered 8 s after the fire stops
  let g = await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86, [[88, 86]]]]);
  const nm = await page.evaluate(async ([g, LONE]) => {
    const U = await import('./js/rts/units.js'), u = eval(LONE)(g[0], 40, 50.5); RTS.units.filter(e => e.team === 1).forEach(e => e.hp = 1e9);
    let hit = 0;   // z 49-52 is a clear lane from x 47 to the west edge (hedges and posts stop rounds elsewhere)
    for (let k = 0; k < 12; k++) {
      const off = (k % 2 ? 1 : -1) * (.8 + (k % 5) * .1), h = u.hp;
      U.shots.length = 0; U.__test.fire('bullet', 1, 47, 1, 50.5 + off, 20, 1, 50.5 + off, 0, null);
      for (let s = 0; s < 40 && U.shots.length; s++) U.__test.stepShots(1 / 60);
      if (u.hp < h) hit++;
    }
    const pinned = u.pinned, sup = u.sup, mid = U.__test.midH(u);
    for (let k = 0; k < 8 * 30; k++) { u.x = 40; u.z = 50.5; RTS.tick(1 / 30, 1); }
    return { hit, pinned, sup, mid, after: u.pinned, sup2: u.sup };
  }, [g, LONE]);
  t.ok(nm.hit === 0 && nm.pinned && nm.mid >= 1.1 && !nm.after && nm.sup2 < .3,
    `nearMissesPin: ${nm.hit} hits; pinned ${nm.pinned} (meter ${nm.sup?.toFixed(2)}, aim point ${nm.mid?.toFixed(2)} m); 8 s later pinned ${nm.after} (meter ${nm.sup2?.toFixed(2)})`);

  // pinnedNoSmaller: 120 rounds from 15 m at chest height, at him standing and pinned: the same mark either way
  const hits = [];
  for (const pin of [false, true]) {
    g = await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86, [[88, 86]]]]);
    hits.push(await page.evaluate(async ([g, LONE, pin]) => {
      const U = await import('./js/rts/units.js'), u = eval(LONE)(g[0], 40, 50); let n = 0;
      for (let k = 0; k < 120; k++) {
        if (pin) U.__test.suppress(u, 1); else { u.sup = 0; u.pinned = false; }
        U.shots.length = 0; const h = u.hp;
        U.__test.fire('bullet', 1, 55, 1.45, 50, 40, 1.0, 50, .045, null);
        for (let s = 0; s < 40 && U.shots.length; s++) U.__test.stepShots(1 / 60);
        if (u.hp < h) n++;
      }
      return n;
    }, [g, LONE, pin]));
  }
  t.ok(hits[0] >= 30 && hits[1] >= hits[0] * .7, `pinnedNoSmaller: in the open a pinned man is as easy a mark (cover, not lying flat, saves him): standing ${hits[0]} hits, pinned ${hits[1]}`);

  // pinnedSquadHolds: pin the leader of a squad on the march for 5 s: it waits (not stuck); let go: it goes on
  g = await fresh([['rifle', 0, 12, 50, [[60, 50]]], ['rifle', 1, 88, 86, [[88, 86]]]]);
  const ps = await page.evaluate(async g => {
    const U = await import('./js/rts/units.js'), R = await import('./js/rts/routes.js'), plan = R.plans.get(g[0]);
    RTS.units.forEach(u => u.hp = 1e9);
    RTS.tick(1 / 30, 60); const L = plan.leader, x0 = L.x; let stuck = 0, held = false;
    for (let k = 0; k < 5 * 30; k++) { U.__test.suppress(L, 1); RTS.tick(1 / 30, 1); stuck = Math.max(stuck, plan.stuck); held = held || plan.pinned; }
    const x1 = L.x; for (let k = 0; k < 15 * 30; k++) RTS.tick(1 / 30, 1);
    return { moved: x1 - x0, stuck, held, on: L.x - x1, mode: plan.mode };
  }, g);
  t.ok(ps.moved < 1 && ps.stuck < 1 && ps.held && ps.on >= 10, `pinnedSquadHolds: leader moved ${ps.moved.toFixed(2)} m pinned (held ${ps.held}, stuck timer ${ps.stuck.toFixed(1)} s); ${ps.on.toFixed(1)} m on in the 15 s after (${ps.mode})`);

  // windowsSteady: men at windows with a mark in sight stay at one height between shots
  const ws = await page.evaluate(async () => {
    const A = RTS.actions, S = await import('./js/rts/sites.js'), U = await import('./js/rts/units.js');
    if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0); A.clearSide(0); A.clearSide(1);
    const site = S.sites.findIndex(s => Math.abs(s.x0 - 30.4) < .01 && Math.abs(s.z0 - 28) < .01);
    RTS.place('rifle', 0, 12, 30); RTS.G.placements.at(-1).occ = site; RTS.place('rifle', 1, 85, 82); RTS.G.placements.at(-1).route = [[85, 83]];
    A.fight(); const [b, r] = RTS.G.placements.map(p => p.grp);
    const put = (grp, x, z) => RTS.units.filter(u => u.grp === grp).forEach((u, i) => { u.x = x + (i % 3) * 1.1; u.z = z + (i / 3 | 0) * 1.1; u.y = 0; u.hp = 1e9; });
    RTS.tick(1 / 30, 1); put(b, 34, 23); put(r, 19, 30);
    const men = RTS.units.filter(u => u.grp === b), reds = RTS.units.filter(u => u.grp === r);
    for (let k = 0; k < 25 * 30 && men.filter(u => u.slot && u.tgt && u.los).length < 2; k++) { reds.forEach(e => e.cd = 99); RTS.tick(1 / 30, 1); }
    const watch = men.filter(u => u.slot && u.tgt && u.los); let changes = 0;
    const last = watch.map(u => U.__test.midH(u));
    for (let k = 0; k < 90; k++) { reds.forEach(e => e.cd = 99); RTS.tick(1 / 30, 1); watch.forEach((u, i) => { const m = U.__test.midH(u); if (u.slot && Math.abs(m - last[i]) > 1e-6) changes++; last[i] = m; }); }
    return { n: watch.length, changes };
  });
  t.ok(ws.n >= 2 && ws.changes === 0, `windowsSteady: ${ws.n} men at windows with a mark; their height changed ${ws.changes} times in 3 s`);

  // blastPins: a howitzer shell 4 m off fills the meter by 0.3-0.6; 15 m off, not at all; tanks never
  g = await fresh([['rifle', 0, 12, 50], ['tank', 0, 12, 70], ['rifle', 1, 88, 86, [[88, 86]]]]);
  const bp = await page.evaluate(async ([g, LONE]) => {
    const U = await import('./js/rts/units.js'), { WPN } = await import('./js/rts/config.js');
    const u = eval(LONE)(g[0], 40, 50), tank = RTS.units.find(v => v.kind === 'tank'); tank.x = 40; tank.z = 30; tank.hp = 1e9;
    const far = RTS.units.filter(v => v.grp === g[0])[1]; far.x = 40; far.z = 70; far.sup = 0;
    u.sup = 0; U.blast(44, 0, 50, WPN.arty, 1, null, null); const near = u.sup, farS = far.sup;
    U.blast(43, 0, 30, WPN.arty, 1, null, null);
    return { near, far: farS, tank: tank.sup || 0, alive: u.alive };
  }, [g, LONE]);
  t.ok(bp.near >= .3 && bp.near <= .6 && bp.far === 0 && bp.tank === 0, `blastPins: 4 m off ${bp.near?.toFixed(2)}, 20 m off ${bp.far?.toFixed(2)}, a tank ${bp.tank}`);
};
