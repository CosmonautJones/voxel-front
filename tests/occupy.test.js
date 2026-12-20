// Occupy: a squad sent into a house takes its window slots and fires out of them; a second squad of the same side is
// refused; a squad whose house is flattened on the way goes hunting; squads not sent in never stand in a doorway
const SEED = `let q = 99; Math.random = () => { q |= 0; q = q + 0x6D2B79F5 | 0; let x = Math.imul(q ^ q >>> 15, 1 | q); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };`;
module.exports = async (page, t) => {
  // Village: the house built at voxel (152, 140), its front (door) wall at z = 28 m
  const setup = (squads, seed) => page.evaluate(async ([squads, seed]) => {
    const A = RTS.actions, S = await import('./js/rts/sites.js');
    if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0); A.clearSide(0); A.clearSide(1);
    if (seed) { window.originalRandom = Math.random; eval(seed); }
    const site = S.sites.findIndex(s => Math.abs(s.x0 - 30.4) < .01 && Math.abs(s.z0 - 28) < .01);
    for (const [type, team, x, z, route, occ] of squads) {
      if (!RTS.place(type, team, x, z)) throw new Error('cannot place ' + [type, x, z]);
      const p = RTS.G.placements.at(-1); if (route) p.route = route; if (occ) p.occ = site;
    }
    A.fight(); if (seed) A.setSpeed(0); return { site, grps: RTS.G.placements.map(p => p.grp) };
  }, [squads, seed]);

  // Include spawn offsets and initial cooldowns in the replay seed.
  // squadTakesHouse, then firesOutOfWindows: red holds far off until blue is in, then a red squad is put 20 m in front
  let { site, grps } = await setup([['rifle', 0, 12, 30, null, true], ['rifle', 1, 85, 82, [[85, 83]]], ['rifle', 1, 85, 20, [[85, 21]]]], SEED);
  t.ok(site >= 0, `the house is site ${site}`);
  const a = await page.evaluate(async ([site, grps, SEED]) => {
    const S = await import('./js/rts/sites.js'), N = await import('./js/rts/nav.js'), U = await import('./js/rts/units.js'), { W, idx } = await import('./js/world.js'), { GLASS } = await import('./js/constants.js');
    const R = await import('./js/rts/routes.js'), Tc = await import('./js/rts/tactics.js');
    const rnd = window.originalRandom; eval(SEED); RTS.actions.setSpeed(1);   // advance only via tick until measured
    const s = S.sites[site], men = RTS.units.filter(u => u.grp === grps[0]);
    let inT = -1;
    for (let k = 0; k < 45 && inT < 0; k++) { RTS.tick(1 / 30, 30); if (men.filter(u => u.slot).length >= 4) inT = k + 1; }
    const slotted = men.filter(u => u.slot), inCells = slotted.every(u => s.cells.includes(N.cellOf(u.x, u.z)));
    const glass = () => { let n = 0; for (let x = 152; x < 184; x++) for (let y = 1; y < 15; y++) if (W.mat[idx(x, y, 140)] === GLASS) n++; return n; };
    const g0 = glass(), red = RTS.units.filter(u => u.grp === grps[2]);
    red.forEach((u, i) => { u.x = 31 + i * 1.1; u.z = 8; u.y = 0; });
    const rp = R.plans.get(grps[2]); if (rp) { rp.mode = 'hold'; rp.keep = true; rp.pts = [[33, 8]]; rp.spots = null; }   // they stay there, in the open
    const noNades = () => { const q = Tc.squadOf(grps[2]); if (q) q.nades = 0; };   // and throw nothing in (that's grenades.test)
    // A round that strikes the window in its launch tick never appears in
    // the next frame's active projectile list. Count each rifle's launches.
    const count = () => men.reduce((n,u)=>n+(u.rounds || 0),0);
    const before = count();
    for (let k=0; k<20*30; k++) { noNades(); RTS.tick(1/30,1); }
    const rounds = count()-before;
    Math.random = rnd;
    return { inT, slotted: slotted.length, inCells, holder: s.holder[0] === grps[0], g0, g1: glass(), rounds };
  }, [site, grps, SEED]);
  t.ok(a.inT > 0, `squadTakesHouse: ${a.slotted} men in window slots after ${a.inT} s`);
  t.ok(a.slotted > 0 && a.inCells, 'squadTakesHouse: every slotted man stands in a cell of the house');
  t.ok(a.holder, 'squadTakesHouse: the house is held by the squad');
  t.ok(a.g1 < a.g0, `firesOutOfWindows: front glass ${a.g0} -> ${a.g1}`);
  t.ok(a.rounds >= 6, `firesOutOfWindows: blue fired ${a.rounds} rounds`);

  // sameSideRefused: two blue squads sent into the same house
  ({ site, grps } = await setup([['rifle', 0, 12, 30, null, true], ['rifle', 0, 12, 50, null, true], ['rifle', 1, 85, 82, [[85, 83]]]]));
  const r = await page.evaluate(async grps => { const R = await import('./js/rts/routes.js'); return [R.plans.get(grps[0])?.occ, R.plans.get(grps[1])?.occ, R.plans.get(grps[1])?.pts.length]; }, grps);
  t.ok(r[0] === site && r[1] === -1 && r[2] >= 1, `sameSideRefused: first ${r[0]}, second ${r[1]} with ${r[2]} plain waypoint(s)`);

  // siteGoneMidRoute: the house is flattened while the squad is still on its way
  ({ site, grps } = await setup([['rifle', 0, 8, 12, [[20, 14]], true], ['rifle', 1, 85, 82, [[85, 83]]]]));
  const g = await page.evaluate(async ([site, grps, SEED]) => {
    const S = await import('./js/rts/sites.js'), R = await import('./js/rts/routes.js'), U = await import('./js/rts/units.js'), { WPN } = await import('./js/rts/config.js');
    const rnd = window.originalRandom; eval(SEED);
    const s = S.sites[site], cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, plan = R.plans.get(grps[0]);
    for (let k = 0; k < 54; k++) U.blast(cx + (k % 3 - 1) * 2.2, [.5, 2.5, 4, 5.5, 7, 8.5][k / 9 | 0], cz + ((k / 3 | 0) % 3 - 1) * 2.2, WPN.arty, 1, null, null);
    let dead = -1, hunt = -1, dist = 0;
    for (let k = 0; k < 15 * 30 && hunt < 0; k++) {
      RTS.tick(1 / 30, 1);
      if (dead < 0 && !S.siteAlive(site)) { dead = k / 30; dist = Math.hypot(plan.leader.x - cx, plan.leader.z - cz); }
      if (plan.mode === 'hunt') hunt = k / 30;
    }
    Math.random = rnd;
    return { dead, hunt, dist, planOf: RTS.units.filter(u => u.grp === grps[0] && R.planOf(u)).length };
  }, [site, grps, SEED]);
  t.ok(g.dead >= 0 && g.hunt >= 0 && g.hunt - g.dead <= 1.5, `siteGoneMidRoute: dead at ${g.dead.toFixed(2)} s with the squad ${g.dist.toFixed(1)} m off, hunting at ${g.hunt.toFixed(2)} s`);
  t.ok(g.dist > 8 && g.planOf === 0, 'siteGoneMidRoute: it was still on its way, and its men now have no plan');

  // hunterIgnoresDoors: thirty seconds of an ordinary battle; nobody without an order to go in stands in a doorway
  // (auto-fill sends some squads into buildings: their men walk through doorways, the rest must not)
  const h = await page.evaluate(async () => {
    const A = RTS.actions, N = await import('./js/rts/nav.js'), R = await import('./js/rts/routes.js'); A.edit(); A.setMap(0); A.clearSide(0); A.clearSide(1); A.autofill(0); A.autofill(1); A.fight();
    const { sites } = await import('./js/rts/sites.js');
    const occupied = new Map();
    let bad = 0, checks = 0, exits = 0; const left = new Map();
    for (let k = 0; k < 30 * 3; k++) {
      RTS.tick(1 / 30, 10);
      for (const u of RTS.units) if (u.alive && u.kind === 'inf') {
        const cell = N.cellOf(u.x, u.z), plan = R.planOf(u);
        if (plan?.mode === 'occupy') {
          const site = sites[plan.occ];
          if (site.cells.includes(cell) && !N.door[cell]) occupied.set(u, site);
          else if (!site.doors.includes(cell)) occupied.delete(u);
          continue;
        }
        checks++;
        // A former occupant may cross its own threshold on the way out, taking up to a second (three samples) on it.
        // Forget the site once he is outside: neither inside it nor on its doors.
        const site = occupied.get(u);
        if (N.door[cell]) {
          if (site?.doors.includes(cell)) { const n = (left.get(u) || 0) + 1; if (n === 1) exits++; else if (n > 3) bad++; left.set(u, n); }
          else bad++;
        } else if (site && !site.cells.includes(cell)) { occupied.delete(u); left.delete(u); }
      }
    }
    return { bad, checks, exits };
  });
  t.ok(h.checks > 1000 && h.bad === 0, `hunterIgnoresDoors: ${h.bad} of ${h.checks} unexpected doorway samples, ${h.exits} exits`);

  const access = await page.evaluate(async () => {
    const R = await import('./js/rts/routes.js'), N = await import('./js/rts/nav.js');
    const {sites} = await import('./js/rts/sites.js'), {NC} = await import('./js/rts/config.js');
    RTS.actions.edit(); RTS.actions.setMap(0);
    const [a,b] = sites.filter(s => s.doors.some(k=>N.doorOpen[k]));
    const xy = k => [k%NC+.5, Math.floor(k/NC)+.5];
    const [x,z] = xy(a.cells[0]), u = {x,z,leaving:true,exitSite:sites.indexOf(a)};
    const allowed = s => R.walkable(u,...xy(s.doors.find(k=>N.doorOpen[k])));
    const own = allowed(a), other = allowed(b);
    u.x = 9; u.z = 40;
    return {own,other,outside:allowed(a)};
  });
  t.ok(access.own && !access.other && !access.outside,'exit permission applies only while inside the assigned building');
};
