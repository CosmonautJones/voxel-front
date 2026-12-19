// New battle: on the battle report, one button starts another battle on a random field, in random light, with two
// fresh armies. It is a battle-mode button: a skirmish's report does not show it.
module.exports = async (page, t) => {
  const r = await page.evaluate(async () => {
    let s = 4242; Math.random = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
    const A = RTS.actions, C = await import('./js/rts/conditions.js'), $ = id => document.getElementById(id);
    const shown = id => !!$(id) && $(id).offsetParent !== null;
    const finish = () => { for (const u of RTS.units) if (u.team === 1) { u.alive = false; u.hp = 0; } for (let i = 0; i < 300 && RTS.G.phase !== 'over'; i++) RTS.tick(1 / 30, 10); };
    if (A.phase() !== 'setup') A.edit(); A.setMode(0); A.setMap(0); A.clearSide(0); A.clearSide(1); RTS.autofill(0); RTS.autofill(1); A.fight(); finish();
    const over = { phase: RTS.G.phase, button: shown('rand'), label: $('rand')?.textContent };
    const maps = new Set(), lights = new Set(); let fresh = true;
    for (let k = 0; k < 10; k++) {
      if (k) finish();
      $('rand').click();
      const i = RTS.info(); maps.add(i.map); lights.add(C.cond.i);
      fresh &&= RTS.G.phase === 'battle' && i.blue > 0 && i.red > 0 && $('end').hidden && RTS.G.time < 1;
    }
    // a skirmish's report has no New battle
    // Red is wiped out and kept broke (its HQ earns supply, so it would otherwise rebuild): it loses after 30 s
    const Sk = await import('./js/rts/skirmish.js'), B = await import('./js/rts/bases.js');
    A.edit(); A.setMode(1); A.fight();
    for (let i = 0; i < 400 && RTS.G.phase !== 'over'; i++) {
      for (const u of RTS.units) if (u.team === 1) { u.alive = false; u.hp = 0; }
      Sk.SK.supply[1] = 0; for (const b of B.buildings) if (b.team === 1) b.q.length = 0;
      RTS.tick(1 / 30, 30);
    }
    const sk = { phase: RTS.G.phase, button: shown('rand') };
    A.edit(); A.setMode(0);
    return { over, maps: [...maps], lights: [...lights], fresh, sk };
  });
  t.ok(r.over.phase === 'over' && r.over.button && r.over.label === 'New battle', `buttonOnReport: ${JSON.stringify(r.over)}`);
  t.ok(r.fresh && r.maps.length >= 2 && r.lights.length >= 2, `randomFieldAndLight: maps ${r.maps}, lights ${r.lights}, fresh ${r.fresh}`);
  t.ok(r.sk.phase === 'over' && !r.sk.button, `notInSkirmish: ${JSON.stringify(r.sk)}`);
};
