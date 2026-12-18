// Gunfire lights the night: at Dusk and Night the flare lights no flare is using flash where guns fire, a rifle's for
// under a tenth of a second, a cannon's longer and brighter. By day, or when four flares hold every light, nothing.
module.exports = async (page, t) => {
  const r = await page.evaluate(async () => {
    const A = RTS.actions, U = await import('./js/rts/units.js'), C = await import('./js/rts/conditions.js');
    const run = async (cond, flares) => {
      if (A.phase() !== 'setup') A.edit(); A.setMode(0); A.setMap(2); A.setCond(cond); A.clearSide(0); A.clearSide(1);
      RTS.place('rifle', 0, 14, 50); RTS.place('rifle', 1, 88, 86); A.fight(); RTS.cam.director = false;
      for (const u of RTS.units) { u.cd = 99; u.hp = 1e9; }
      for (let k = 0; k < flares; k++) C.fireFlare(0, 20 + k * 10, 20, 30 + k * 10, 30);
      if (flares) RTS.tick(1 / 30, 60);   // the flares burst and burn
      const s = RTS.units.find(u => u.team === 0);
      U.__test.fire('bullet', 0, 40, 1.4, 50, 60, 1.2, 50, 0, s);
      RTS.tick(1 / 30, 1);
      const lit = C.flareLights.filter(L => L.intensity > 0 && Math.hypot(L.position.x - 40, L.position.z - 50) < 2).map(L => +L.intensity.toFixed(1));
      RTS.tick(1 / 30, 9);
      const after = C.flareLights.filter(L => L.intensity > 0 && Math.hypot(L.position.x - 40, L.position.z - 50) < 2).length;
      U.__test.fire('shell', 0, 40, 1.4, 50, 60, 1.2, 50, 0, s); RTS.tick(1 / 30, 1);
      const big = Math.max(0, ...C.flareLights.filter(L => Math.hypot(L.position.x - 40, L.position.z - 50) < 2).map(L => L.intensity));
      return { lit, after, big: +big.toFixed(1) };
    };
    const night = await run(2, 0), dusk = await run(1, 0), day = await run(0, 0), full = await run(2, 4);
    A.edit(); A.setCond(0);
    return { night, dusk, day, full };
  });
  t.ok(r.night.lit.length === 1 && r.night.after === 0 && r.night.big > r.night.lit[0], `nightFlash: ${JSON.stringify(r.night)}`);
  t.ok(r.dusk.lit.length === 1, `duskFlash: ${JSON.stringify(r.dusk)}`);
  t.ok(r.day.lit.length === 0 && r.day.big === 0, `noneByDay: ${JSON.stringify(r.day)}`);
  t.ok(r.full.lit.length === 0, `flaresFirst: ${JSON.stringify(r.full)}`);
};
