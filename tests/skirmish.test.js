// Skirmish mode: the mode row, an HQ and a starting force for each side, supply that ticks up, no time limit
module.exports = async (page, t) => {
  const vis = id => page.evaluate(id => { const e = document.getElementById(id); return !!e && e.offsetParent !== null && getComputedStyle(e).display !== 'none'; }, id);

  // modeRow: Skirmish hides the budget and Auto-fill / Clear and keeps the maps and conditions; Battle brings them back
  await page.evaluate(() => { const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0); A.setMode(1); });
  await page.waitForTimeout(150);
  t.ok(!await vis('maps') && !await vis('conds'), 'setup starts with menu collapsed');
  await page.click('#hub');
  await page.click('#rules summary');
  const sk = { budgets: await vis('budgets'), auto: await vis('auto'), clear: await vis('clear'), maps: await vis('maps'), conds: await vis('conds'), modes: await vis('modes'), mode: await page.evaluate(() => RTS.G.mode) };
  await page.click('#modes [data-mode="0"]'); await page.waitForTimeout(150);
  const bt = { budgets: await vis('budgets'), auto: await vis('auto'), clear: await vis('clear'), mode: await page.evaluate(() => RTS.G.mode), units: await page.evaluate(() => RTS.units.length) };
  t.ok(sk.mode === 'skirmish' && !sk.budgets && !sk.auto && !sk.clear && sk.maps && sk.conds && sk.modes, `modeRow: skirmish ${JSON.stringify(sk)}`);
  t.ok(bt.mode === 'battle' && bt.budgets && bt.auto && bt.clear && bt.units === 0, `modeRow: battle ${JSON.stringify(bt)}`);

  await page.click('#closeHub');

  // hqStands: each side has an HQ, a building with a door inside its own zone, and 2 rifle squads and an engineer
  // squad beside it; units can't be dropped by hand
  for (const map of [0, 1, 2]) {
    const h = await page.evaluate(async map => {
      const A = RTS.actions, S = await import('./js/rts/sites.js'), K = await import('./js/rts/skirmish.js'), { ZONES, ZZ } = await import('./js/rts/config.js');
      A.setMode(0); A.setMap(map); A.setMode(1);
      return [0, 1].map(t => {
        const i = K.SK.hq[t], s = S.sites[i]; if (!s) return { t, i };
        const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, near = RTS.G.placements.filter(p => p.team === t);
        return { t, i, kind: s.kind, doors: s.doors.length, inZone: cx > ZONES[t][0] && cx < ZONES[t][1] && cz > ZZ[0] && cz < ZZ[1],
          types: near.map(p => p.type).sort().join(), far: Math.max(...near.map(p => Math.hypot(p.x - cx, p.z - cz))) };
      });
    }, map);
    t.ok(h.every(o => o.kind === 'hq' && o.doors > 0 && o.inZone && o.types === 'engineer,rifle,rifle' && o.far < 14), `hqStands (map ${map}): ${JSON.stringify(h)}`);
  }
  const drop = await page.evaluate(() => { const n = RTS.units.length; RTS.place('tank', 0, 14, 20); return RTS.units.length - n; });
  t.ok(drop === 0, `hqStands: dropping a unit by hand in a skirmish is refused (${drop} added)`);

  // supplyTicks: both start with 600 and their HQ gives 4 a second (red's commander spends as it goes: what it earned)
  const s = await page.evaluate(async () => {
    const K = await import('./js/rts/skirmish.js'); RTS.actions.fight();
    const s0 = [...K.SK.supply], inc = [K.income(0), K.income(1)]; RTS.tick(1 / 30, 300);
    return { s0, s1: [...K.SK.supply], earned: [...K.SK.earned], inc, phase: RTS.G.phase };
  });
  t.ok(s.phase === 'battle' && s.s0.join() === '600,600' && s.inc.join() === '4,4' && Math.abs(s.s1[0] - 640) <= 1 && s.earned.every(v => Math.abs(v - 40) <= 1), `supplyTicks: ${JSON.stringify(s)}`);

  // noTimeLimit: past five minutes a skirmish goes on
  const nl = await page.evaluate(() => { RTS.G.time = 301; RTS.tick(1 / 30, 30); return { endT: RTS.G.endT, phase: RTS.G.phase }; });
  t.ok(!nl.endT && nl.phase === 'battle', `noTimeLimit: ${JSON.stringify(nl)}`);
  await page.evaluate(() => { RTS.actions.edit(); RTS.actions.setMode(0); });
};
