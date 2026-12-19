// The squad brain: what a squad knows of the enemy (contacts, kept 8 s), hit chances from the weapons' own spread,
// men who keep their marks and spread their fire, who don't walk in when the man they shoot at drops out of sight,
// and who keep a couple of metres between them.
module.exports = async (page, t) => {
  const fresh = (squads, map = 2) => page.evaluate(async ([squads, map]) => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMode(0); A.setMap(map); A.setCond(0); A.clearSide(0); A.clearSide(1);
    for (const [type, team, x, z, route] of squads) { if (!RTS.place(type, team, x, z)) throw new Error('cannot place ' + [type, x, z]); if (route) RTS.G.placements.at(-1).route = route; }
    A.fight(); RTS.cam.director = false; return RTS.G.placements.map(p => p.grp);
  }, [squads, map]);

  // hitNumbers: a rifle's chance on a standing man falls with range, about 0.27 at its 24 m reach (0.3 at about 21.5 m,
  // its effective range); his legs behind cover take a little off it (rounds go at what shows, and spread little up and
  // and down); the hold distance is 0.85 of the effective range
  const hn = await page.evaluate(async () => {
    const T = await import('./js/rts/tactics.js');
    return { p10: +T.pHit('rifle', 10).toFixed(2), p24: +T.pHit('rifle', 24).toFixed(2), p40: +T.pHit('rifle', 40).toFixed(2), half: +T.pHit('rifle', 20, .5).toFixed(2), full: +T.pHit('rifle', 20).toFixed(2), eff: T.effRange('rifle'), hold: T.holdRange('rifle') };
  });
  t.ok(hn.p24 > .24 && hn.p24 < .3 && hn.p10 > hn.p24 && hn.p40 < hn.p24 && hn.half < hn.full && hn.eff >= 21 && hn.eff <= 22 && Math.abs(hn.hold - hn.eff * .85) < .01, `hitNumbers: ${JSON.stringify(hn)}`);

  // spreadsFire: six blue men and three red ones in sight, 18 m off: no red man has more than three blue men on him
  let g = await fresh([['rifle', 0, 20, 50], ['rifle', 1, 76, 50]]);
  const sf = await page.evaluate(async g => {
    const blue = RTS.units.filter(u => u.grp === g[0]), red = RTS.units.filter(u => u.grp === g[1]);
    blue.forEach((u, i) => { u.x = 30; u.z = 44 + i * 2.4; u.hp = 1e9; }); red.forEach((u, i) => { u.hp = 1e9; if (i < 3) { u.x = 48; u.z = 46 + i * 4; } else { u.x = 88; u.z = 88 - i; } });
    let worst = 0;
    for (let k = 0; k < 4 * 30; k++) {
      blue.forEach((u, i) => { u.x = 30; u.z = 44 + i * 2.4; }); red.forEach((u, i) => { if (i < 3) { u.x = 48; u.z = 46 + i * 4; u.cd = 9; } });
      RTS.tick(1 / 30, 1); if (k > 30) for (const r of red.slice(0, 3)) worst = Math.max(worst, blue.filter(u => u.tgt === r).length);
    }
    return { worst, on: red.slice(0, 3).map(r => blue.filter(u => u.tgt === r).length) };
  }, g);
  t.ok(sf.worst <= 3, `spreadsFire: ${JSON.stringify(sf)}`);

  // holdsWhenMarkDucks: a blue squad 19 m from a red man who then drops out of sight (moved behind a house, a contact
  // now) does not walk in on him: in the next 5 s no blue man gets more than 2 m closer to where he was last seen
  g = await fresh([['rifle', 0, 20, 50], ['rifle', 1, 76, 50]]);
  const hw = await page.evaluate(async g => {
    const blue = RTS.units.filter(u => u.grp === g[0]), red = RTS.units.filter(u => u.grp === g[1]);
    blue.forEach((u, i) => { u.x = 30; u.z = 44 + i * 2.4; u.hp = 1e9; }); red.forEach((u, i) => { u.hp = 1e9; u.x = 88; u.z = 80 + i; u.cd = 9; });
    const r = red[0]; r.x = 49; r.z = 50;
    for (let k = 0; k < 2 * 30; k++) { r.x = 49; r.z = 50; r.cd = 9; RTS.tick(1 / 30, 1); }
    const sawIt = blue.some(u => u.tgt === r), d0 = Math.min(...blue.map(u => Math.hypot(u.x - 49, u.z - 50)));
    r.x = 88; r.z = 70;   // gone out of sight: what blue knows is where he was
    for (let k = 0; k < 5 * 30; k++) { r.x = 88; r.z = 70; r.cd = 9; RTS.tick(1 / 30, 1); }
    const d1 = Math.min(...blue.map(u => Math.hypot(u.x - 49, u.z - 50)));
    return { sawIt, d0: +d0.toFixed(1), d1: +d1.toFixed(1) };
  }, g);
  t.ok(hw.sawIt && hw.d1 >= hw.d0 - 2, `holdsWhenMarkDucks: ${JSON.stringify(hw)}`);

  // keepsMarksUnderFire: a man on a red rifleman keeps him while a second red man, no closer, comes into sight
  g = await fresh([['rifle', 0, 20, 50], ['rifle', 1, 76, 50]]);
  const km = await page.evaluate(async g => {
    const blue = RTS.units.filter(u => u.grp === g[0]), red = RTS.units.filter(u => u.grp === g[1]);
    blue.forEach((u, i) => { u.hp = 1e9; u.x = 8 + i; u.z = 88; }); red.forEach((u, i) => { u.hp = 1e9; u.x = 88; u.z = 80 + i; u.cd = 9; });
    const b = blue[0], [r1, r2] = red; b.x = 30; b.z = 50; r1.x = 48; r1.z = 50;
    for (let k = 0; k < 30; k++) { b.x = 30; b.z = 50; r1.x = 48; r1.z = 50; r1.cd = 9; RTS.tick(1 / 30, 1); }
    const first = b.tgt === r1; let changes = 0, last = b.tgt;
    for (let k = 0; k < 4 * 30; k++) { b.x = 30; b.z = 50; r1.x = 48; r1.z = 50; r2.x = 47.5; r2.z = 53 + Math.sin(k / 7); r1.cd = r2.cd = 9; RTS.tick(1 / 30, 1); if (b.tgt !== last) { changes++; last = b.tgt; } }
    return { first, changes, remembered: b.lastMark === r1 && b.markUntil > RTS.G.time, on: b.tgt === r1 ? 'r1' : b.tgt === r2 ? 'r2' : 'other' };
  }, g);
  t.ok(km.first && km.changes === 0 && km.on === 'r1', `keepsMarksUnderFire: ${JSON.stringify(km)}`);

  t.ok(km.remembered, 'a five-second sighting refreshes short-term memory');

  // spacedOnTheMove: a squad sent 40 m across open ground keeps 2 m or more between each man and his nearest squadmate
  g = await fresh([['rifle', 0, 14, 50, [[60, 50]]], ['rifle', 1, 88, 86, [[88, 86]]]]);
  const sp = await page.evaluate(async g => {
    const men = RTS.units.filter(u => u.grp === g[0]); let nn = 0, n = 0;
    for (let k = 0; k < 12 * 30; k++) { RTS.tick(1 / 30, 1); if (k > 90 && k % 15 === 0) for (const u of men) { nn += Math.min(...men.filter(o => o !== u).map(o => Math.hypot(o.x - u.x, o.z - u.z))); n++; } }
    return { nn: +(nn / n).toFixed(2) };
  }, g);
  t.ok(sp.nn >= 2, `spacedOnTheMove: ${JSON.stringify(sp)}`);
};
