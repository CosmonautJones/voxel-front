// Grenades: a squad lobs one at an enemy it can't hit behind cover or at a window, never onto its own men; it flies,
// bounces off what it hits, passes through window openings and bursts on its fuse; men who see one land near them run.
module.exports = async (page, t) => {
  const fresh = (squads, map) => page.evaluate(async ([squads, map]) => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMode(0); A.setMap(map); A.setCond(0); A.clearSide(0); A.clearSide(1);
    for (const [type, team, x, z, route] of squads) { if (!RTS.place(type, team, x, z)) throw new Error('cannot place ' + [type, x, z]); if (route) RTS.G.placements.at(-1).route = route; }
    A.fight(); RTS.cam.director = false; return RTS.G.placements.map(p => p.grp);
  }, [squads, map]);
  // a blue rifle squad 15 m north of the Village garden wall (z 45.2), a red man behind it; everyone tough, red not firing
  // and with no grenades
  const WALL = `async (g, friend) => {
    const N = await import('./js/rts/grenades.js'), Tc = await import('./js/rts/tactics.js'); N.stats.thrown = 0; N.stats.bursts.length = 0;
    const noRed = () => { const s = Tc.squadOf(g[1]); if (s) s.nades = 0; };   // only blue throws
    const blue = RTS.units.filter(u => u.grp === g[0]), reds = RTS.units.filter(u => u.grp === g[1]), r = reds[0];
    reds.forEach((e, i) => { e.x = 90 + i * .5; e.z = 6; e.hp = 1e9; e.cd = 99; });
    blue.forEach((u, i) => { u.x = 31.8 + i * 1.2; u.z = 60; u.hp = 1e9; });
    if (friend) { blue[5].x = 34.8; blue[5].z = 40.5; }
    let first = -1; const why = [];
    for (let k = 0; k < 10 * 30; k++) {
      reds.forEach((e, i) => { e.cd = 99; if (i) { e.x = 90 + i * .5; e.z = 6; } }); r.x = 34.8; r.z = 44.95; r.cv = null; noRed();
      if (friend) { blue[5].x = 34.8; blue[5].z = 40.5; blue[5].cd = 99; }
      RTS.tick(1 / 30, 1); if (first < 0 && N.stats.thrown) first = k / 30;
      if (k % 30 === 29 && first < 0) { const C = await import('./js/rts/cover.js'), sq = Tc.squadOf(g[0]), c = sq && sq.contacts.get(r); why.push(!c ? 'nc' : [+(Tc.tacticsClock() - c.t).toFixed(1), sq.act, blue.filter(u => !u.pinned && !u.goal).length, +C.coverAt(c.x, c.z, blue[0].x, blue[0].z).shield.toFixed(2)].join(' ')); }
    }
    return { why: first < 0 && !friend ? why : undefined, first: +first.toFixed(1), thrown: N.stats.thrown, last: N.stats.last, f: [blue[5].x, blue[5].z].map(v => +v.toFixed(1)), g, rn: Tc.squadOf(g[1])?.nades, bn: Tc.squadOf(g[0])?.nades };
  }`;

  // throwsAtCover: an enemy behind a waist-high wall 15 m off draws a grenade within 10 s
  let g = await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86, [[88, 86]]]], 0);
  const tc = await page.evaluate(async ([g, W]) => eval(W)(g, false), [g, WALL]);
  t.ok(tc.first >= 0, `throwsAtCover: ${JSON.stringify(tc)}`);

  // noGrenadeOnFriends: the same, with one of the squad's own men 4.5 m beyond the enemy: none thrown
  g = await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86, [[88, 86]]]], 0);
  const nf = await page.evaluate(async ([g, W]) => eval(W)(g, true), [g, WALL]);
  t.ok(nf.thrown === 0, `noGrenadeOnFriends: ${JSON.stringify(nf)}`);

  // Measure the same solid section of an actual Village house before and after one game event.
  await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86]], 0);
  const wall = await page.evaluate(async () => {
    const N = await import('./js/rts/grenades.js'), { W, idx } = await import('./js/world.js');
    const { GLASS } = await import('./js/constants.js');
    const count = z => {
      let n = 0;
      for (let x = 152; x < 184; x++) for (let y = 1; y <= 14; y++) {
        const m = W.mat[idx(x,y,z)];
        if (m && m !== GLASS) n++;
      }
      return n;
    };
    const before = count(140), back = count(171);
    N.burstAt(31.7,.45,27.8,0,null);
    return { before, lost: before-count(140), farLoss: back-count(171) };
  });
  t.ok(wall.lost >= 20 && wall.lost < wall.before / 2 && wall.farLoss === 0, 'local wall damage ' + JSON.stringify(wall));

  // fragBreaks: a burst against the Village's west hedgerow (at z 60, clear of its gaps) knocks blocks out of it, and kills a man 1 m from it
  g = await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86, [[88, 86]]]], 0);
  const fb = await page.evaluate(async g => {
    const N = await import('./js/rts/grenades.js'), { W, idx } = await import('./js/world.js'), { VS, AIR } = await import('./js/constants.js');
    let hx = -1, hz = 60; for (let x = 20; x < 27 && hx < 0; x += VS) if (W.mat[idx(Math.floor(x / VS), Math.floor(.6 / VS), Math.floor(hz / VS))] !== AIR) hx = x;
    const solid = () => { let n = 0; for (let x = hx - 1.5; x <= hx + 1.5; x += VS) for (let y = 0; y < 2; y += VS) for (let z = hz - 1.5; z <= hz + 1.5; z += VS) if (W.mat[idx(Math.floor(x / VS), Math.floor(y / VS), Math.floor(z / VS))] !== AIR) n++; return n; };
    const red = RTS.units.find(u => u.grp === g[1]); red.x = hx + 1.6; red.z = hz; red.cd = 99;
    const before = solid(); N.burstAt(hx + .6, .3, hz, 0, null); RTS.tick(1 / 30, 2);
    return { hx: +hx.toFixed(2), before, after: solid(), dead: !red.alive };
  }, g);
  t.ok(fb.hx > 0 && fb.after < fb.before && fb.dead, `fragBreaks: ${JSON.stringify(fb)}`);

  // runsFromGrenade: a grenade lands 3 m from a man in the open; when it bursts he is 6 m or more from it
  g = await fresh([['rifle', 0, 14, 50], ['rifle', 1, 88, 86, [[88, 86]]]], 2);
  const rf = await page.evaluate(async g => {
    const N = await import('./js/rts/grenades.js'); N.stats.bursts.length = 0;
    const men = RTS.units.filter(u => u.grp === g[0]); men.forEach((u, i) => { u.x = 10 + i * 3; u.z = 80; });
    const u = men[0]; u.x = 40; u.z = 50; u.hp = 1e9;
    RTS.units.filter(e => e.grp === g[1]).forEach(e => { e.cd = 99; });
    N.drop(43, .2, 50, 1, 3, null);
    for (let k = 0; k < 4 * 30 && !N.stats.bursts.length; k++) RTS.tick(1 / 30, 1);
    const b = N.stats.bursts[0];
    return { burst: !!b, d: b ? +Math.hypot(u.x - b[0], u.z - b[2]).toFixed(1) : -1 };
  }, g);
  t.ok(rf.burst && rf.d >= 6, `runsFromGrenade: ${JSON.stringify(rf)}`);

  // intoBuildings: an enemy at a ground-floor window of a Village house, a squad 15 m out in front of it: within 15 s a
  // grenade bursts inside the house
  g = await fresh([['rifle', 0, 12, 50], ['rifle', 1, 88, 86, [[88, 86]]]], 0);
  const ib = await page.evaluate(async g => {
    const N = await import('./js/rts/grenades.js'), S = await import('./js/rts/sites.js'), Nv = await import('./js/rts/nav.js'), { raycast } = await import('./js/world.js'), { GLASS } = await import('./js/constants.js');
    // a window with open ground 15 m out in front of it, outdoors, from where the window can be seen
    const seen = (ox, oz, w) => { const y = Nv.groundAt(ox, oz) + 1.6, L = Math.hypot(w.x - ox, w.z - oz) - .5, h = raycast(ox, y, oz, (w.x - ox) / (L + .5), 0, (w.z - oz) / (L + .5), L, 400, GLASS); return h < 0; };
    N.stats.bursts.length = 0; N.stats.thrown = 0; const Tc = await import('./js/rts/tactics.js');
    let site = null, q = null;
    for (const s of S.sites) { if (s.dead) continue; for (const w of s.slots) { const ox = w.x + w.dx * 15, oz = w.z + w.dz * 15; if (Nv.canWalk(ox, oz) && S.siteAt(ox, oz) < 0 && seen(ox, oz, w) && Nv.canWalk(ox + w.dz * 3, oz - w.dx * 3) && Nv.canWalk(ox - w.dz * 3, oz + w.dx * 3)) { site = s; q = w; break; } } if (q) break; }
    if (!q) return { none: true };
    const blue = RTS.units.filter(u => u.grp === g[0]), reds = RTS.units.filter(u => u.grp === g[1]), r = reds[0];
    reds.forEach((e, i) => { e.x = 90 + i * .5; e.z = 6; e.hp = 1e9; e.cd = 99; });
    blue.forEach((u, i) => { u.x = q.x + q.dx * 15 + q.dz * (i - 2.5) * 1.5; u.z = q.z + q.dz * 15 - q.dx * (i - 2.5) * 1.5; u.hp = 1e9; });
    let inside = 0;
    for (let k = 0; k < 15 * 30 && !inside; k++) {
      reds.forEach((e, i) => { e.cd = 99; if (i) { e.x = 90 + i * .5; e.z = 6; } }); r.x = q.x; r.z = q.z; r.cv = null; const sr = Tc.squadOf(g[1]); if (sr) sr.nades = 0;
      RTS.tick(1 / 30, 1);
      for (const b of N.stats.bursts) if (b[0] > site.x0 && b[0] < site.x1 && b[2] > site.z0 && b[2] < site.z1) inside++;
    }
    return { q: [q.x, q.z, q.dx, q.dz], last: N.stats.last, thrown: N.stats.thrown, bursts: N.stats.bursts.map(b => [+b[0].toFixed(1), +b[2].toFixed(1)]), box: [site.x0, site.z0, site.x1, site.z1], inside };
  }, g);
  t.ok(ib.inside > 0, `intoBuildings: ${JSON.stringify(ib)}`);
};
