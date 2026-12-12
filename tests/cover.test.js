// Cover: a standing reference pose, ducking during reloads, and destructible cover.
module.exports = async (page, t) => {
  const pose = await page.evaluate(async () => { const C = await import('./js/rts/cover.js'); return [C.poseFor(.8), C.poseFor(1.3)]; });
  t.ok(pose.every(p => !p.crouch && p.eye === 1.5 && p.aim === 1.2), `poseNumbers: standing reference before ducking: ${JSON.stringify(pose)}`);

  // honest cover: one blue man, 20 m from a red rifle, in the open and then behind the 1 m garden wall at z 45.2 m
  const hits = await page.evaluate(async () => {
    const U = await import('./js/rts/units.js'), C = await import('./js/rts/cover.js'), { WPN } = await import('./js/rts/config.js');
    const A = RTS.actions; A.clearSide(0); A.clearSide(1);
    const rnd = Math.random; let s = 424242; Math.random = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };   // reproducible shot spread
    const shoot = (u, n, pinned = false) => {
      let hit = 0; u.duck = 0;
      for (let k = 0; k < n; k++) {
        // Sample the whole reload cycle, including the time spent up to fire.
        u.cd = 1 - (k % 20) / 20;
        C.stepDuck(u, .05);
        const hp = u.hp = 1e9; u.sup = pinned ? 1 : 0; u.pinned = pinned;   // up and fighting (near misses would pin him), or pinned
        U.__test.fire('bullet', 1, u.x, 1.32, u.z + 20, u.x, u.y + U.__test.midH(u), u.z, .028 + 20 * .0006, null);
        for (let s = 0; s < 40 && U.shots.length; s++) U.__test.stepShots(1 / 60);
        U.shots.length = 0; if (u.hp < hp) hit++;
      }
      return hit;
    };
    A.place('rifle', 0, 34.8, 50); const man = RTS.units.find(u => u.team === 0);
    for (const u of RTS.units) if (u !== man) u.alive = false;
    man.x = 10.5; man.z = 40.5; man.y = 0; man.cv = null; man.inCover = false;   // open field first
    const open = shoot(man, 200);
    man.x = 34.8; man.z = 44.95;
    const top = (await import('./js/rts/nav.js')).coverToward(man.x, man.z, man.x, man.z + 20);
    man.cv = { x: man.x, z: man.z, top, ...C.coverAt(man.x, man.z, man.x, man.z + 20), ...C.poseFor(top) }; man.inCover = true;
    // Test both poses against a fresh wall. Reusing a damaged wall biases the second sample.
    const seed = s, cover = shoot(man, 200);
    const fresh = (heavy, pinned) => {
      A.clearSide(0); A.setMap(2); A.setMap(0); A.clearSide(0); A.clearSide(1);
      A.place('rifle', 0, 34.8, 50);
      const u = RTS.units[0];
      for (const other of RTS.units) if (other !== u) other.alive = false;
      u.x = 34.8; u.z = 44.95; u.y = 0; u.inCover = true;
      // Apply the heavy pose to the same geometry to measure the pose separately.
      u.cv = { ...man.cv, shield: heavy ? .75 : man.cv.shield };
      s = seed;
      return shoot(u, 200, pinned);
    };
    const flat = fresh(false, true), heavy = fresh(true, false);
    Math.random = rnd; A.clearSide(0); return { open, cover, flat, heavy, top };
  });
  t.ok(hits.cover <= hits.open * .75, `coverIsHonest: behind the waist-high wall ${hits.cover}/200 hits, in the open ${hits.open}/200`);
  t.ok(hits.heavy > 0 && hits.heavy < hits.cover, 'heavy cover pose: ' + hits.heavy + '/200 hits');
  t.ok(hits.cover > 0, 'coverIsHonest: but he is not immune while he is up and fighting');
  t.ok(hits.flat >= hits.cover * .7, `coverIsHonest: pinned, he still rises between shots: ${hits.flat}/200 hits`);

  // a blue squad by the west hedgerow, a red one 12 m beyond it: blue takes cover behind the hedge (on its feet, the hedge hiding some of each man)
  await page.evaluate(() => { const A = RTS.actions; A.place('rifle', 0, 23.5, 31); A.place('rifle', 1, 38, 31); A.fight(); });
  let frac = 0, n = 0, dupAll = 0;
  for (let i = 0; i < 8; i++) {
    await page.evaluate(async () => { const Tc = await import('./js/rts/tactics.js'); for (const u of RTS.units) { const q = Tc.squadOf(u.grp); if (q) q.nades = 0; } RTS.tick(1 / 30, 30); });   // no grenades: they flush men out of cover (grenades.test)
    const r = await page.evaluate(() => {
      const blue = RTS.units.filter(u => u.team === 0 && u.alive), cells = new Set(); let dup = 0;
      for (const u of blue) if (u.inCover) { const k = (u.cv.x | 0) + ',' + (u.cv.z | 0); if (cells.has(k)) dup++; cells.add(k); }
      return { alive: blue.length, inCover: blue.filter(u => u.inCover && u.cv.shield >= .25 && u.cv.over).length, dup };
    });
    if (i >= 2 && r.alive) { frac += r.inCover / r.alive; n++; } dupAll += r.dup;
  }
  const r = { dup: dupAll };
  t.ok(frac / n >= .5, `menTakeCoverBehindHedge: on average ${(100 * frac / n).toFixed(0)}% of the alive blue men are in cover`);
  t.eq(r.dup, 0, 'menTakeCoverBehindHedge: one man per cell');
};
