// A skirmish ends: a side loses when its HQ is brought down, when the enemy's infantry hold it for 20 s with none of
// its own near, or when it has had no units and too little supply to buy a squad for 30 s. While an HQ is being taken
// a bar fills at its side's end of the strip.
module.exports = async (page, t) => {
  // a skirmish on the Village; returns each HQ's middle
  const fresh = () => page.evaluate(async () => {
    const A = RTS.actions, K = await import('./js/rts/skirmish.js'), S = await import('./js/rts/sites.js');
    if (RTS.G.phase !== 'setup') A.edit(); A.setMode(0); A.setMap(0); A.setMode(1); A.fight(); K.SK.supply = [0, 0]; RTS.cam.director = false;
    return [0, 1].map(t => { const s = S.sites[K.SK.hq[t]]; return [(s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, s.x1 - s.x0, s.z1 - s.z0]; });
  });
  // every unit of side t moved far off into its own corner and kept there; red's commander buys nothing
  const AWAY = `(t) => { for (const u of RTS.units) if (u.alive && u.team === t) { u.x = t ? 92 : 4; u.z = 4 + (u.id % 20) * .6; u.cd = 99; } }`;

  // capturesHQ: three red riflemen stand at blue's HQ door (within 6 m of it), blue's men far off: at 12 s it is not
  // over; a blue man comes back within 12 m for 2 s and the count starts again; 20 s after he left, red has won
  let hq = await fresh();
  const cap = await page.evaluate(async ([hq, AWAY]) => {
    const K = await import('./js/rts/skirmish.js'), away = eval(AWAY), [hx, hz, w, d] = hq[0];
    const reds = RTS.units.filter(u => u.alive && u.team === 1 && u.type === 'rifle').slice(0, 3), blue = RTS.units.find(u => u.alive && u.team === 0 && u.kind === 'inf');
    const put = () => { away(0); away(1); reds.forEach((u, i) => { u.x = hx + (i - 1) * 1.5; u.z = hz + d / 2 + 2; u.hp = 1e9; }); K.SK.supply = [0, 0]; };
    const run = (s, back) => { for (let k = 0; k < s * 30; k++) { put(); if (back) { blue.x = hx; blue.z = hz + d / 2 + 9; } RTS.tick(1 / 30, 1); if (RTS.G.endT) break; } };
    run(12); const at12 = { endT: RTS.G.endT, cap: K.SK.cap[0] };
    run(2, true); const reset = K.SK.cap[0];
    run(12); const at12b = { endT: RTS.G.endT, cap: K.SK.cap[0] };
    run(9); return { at12, reset, at12b, endT: RTS.G.endT, win: RTS.G.win };
  }, [hq, AWAY]);
  t.ok(!cap.at12.endT && cap.at12.cap >= 11 && cap.reset === 0 && !cap.at12b.endT && cap.endT && cap.win === 1, `capturesHQ: ${JSON.stringify(cap)}`);

  // captureShows: while red stands at blue's HQ, the bar at blue's end of the strip shows and fills (half way at 10 s);
  // with no one there it is hidden
  hq = await fresh();
  const cs = await page.evaluate(async ([hq, AWAY]) => {
    const away = eval(AWAY), [hx, hz, w, d] = hq[0], bar = document.getElementById('cap0');
    const reds = RTS.units.filter(u => u.alive && u.team === 1 && u.type === 'rifle').slice(0, 3);
    const shown = () => !!bar && bar.offsetParent !== null && getComputedStyle(bar).display !== 'none';
    away(0); away(1); RTS.tick(1 / 30, 30); const before = shown();
    for (let k = 0; k < 10 * 30; k++) { away(0); away(1); reds.forEach((u, i) => { u.x = hx + (i - 1) * 1.5; u.z = hz + d / 2 + 2; u.hp = 1e9; }); RTS.tick(1 / 30, 1); }
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const fill = bar && bar.querySelector('s') ? parseFloat(bar.querySelector('s').style.width) : -1;
    return { before, during: shown(), fill };
  }, [hq, AWAY]);
  t.ok(!cs.before && cs.during && cs.fill >= 40 && cs.fill <= 60, `captureShows: ${JSON.stringify(cs)}`);

  // annihilation: red has no units and no supply: 25 s on it is not over, at 31 s blue has won
  hq = await fresh();
  const an = await page.evaluate(async () => {
    const K = await import('./js/rts/skirmish.js'), U = await import('./js/rts/units.js');
    for (const u of RTS.units) if (u.alive && u.team === 1) U.__test.kill(u);
    const run = s => { for (let k = 0; k < s * 30; k++) { K.SK.supply[1] = Math.min(K.SK.supply[1], 0); RTS.tick(1 / 30, 1); if (RTS.G.endT) break; } };
    run(25); const at25 = RTS.G.endT; run(6);
    return { at25, broke: K.SK.broke[1], remaining: RTS.units.filter(u=>u.alive && u.team===1).length, endT: RTS.G.endT, win: RTS.G.win };
  });
  t.ok(!an.at25 && an.endT && an.win === 0, `annihilation: ${JSON.stringify(an)}`);

  // A replacement paid for just before elimination must get time to leave the HQ.
  await fresh();
  const pending = await page.evaluate(async () => {
    const K = await import('./js/rts/skirmish.js'), B = await import('./js/rts/bases.js'), U = await import('./js/rts/units.js');
    for (const u of RTS.units) if (u.alive && u.team === 0) U.__test.kill(u);
    const hq = B.buildings.find(b => b.team === 0 && b.kind === 'hq');
    K.SK.broke[0] = 29;
    K.SK.supply[0] = 240;
    const bought = B.queue(hq, 'rifle');
    RTS.tick(1 / 30, 60);
    return { bought, broke: K.SK.broke[0], end: RTS.G.endT, queued: hq.q.length };
  });
  t.ok(pending.bought === 'ok' && pending.queued === 1 && !pending.end && pending.broke === 0, `reinforcing: ${JSON.stringify(pending)}`);

  // stillDestroys: red's HQ brought down: blue wins
  hq = await fresh();
  const sd = await page.evaluate(async () => {
    const K = await import('./js/rts/skirmish.js'), S = await import('./js/rts/sites.js');
    S.sites[K.SK.hq[1]].dead = true; RTS.tick(1 / 30, 30);
    return { endT: RTS.G.endT, win: RTS.G.win };
  });
  t.ok(sd.endT && sd.win === 0, `stillDestroys: ${JSON.stringify(sd)}`);
  await page.evaluate(() => { RTS.actions.edit(); RTS.actions.setMode(0); });
};
