// Waves: red reinforcements on a timetable — warned three seconds ahead, in from the east edge in their lane, and
// sent to their target (or hunting)
module.exports = async (page, t) => {
  const r = await page.evaluate(async () => {
    const A = RTS.actions, Wv = await import('./js/rts/waves.js'), U = await import('./js/rts/units.js'), R = await import('./js/rts/routes.js'), out = {};
    const go = (map, waves) => { if (RTS.G.phase !== 'setup') A.edit(); A.setMode(0); A.setMap(map); A.setCond(0); A.clearSide(0); A.clearSide(1);
      RTS.place('rifle', 0, 10, 48); RTS.place('rifle', 1, 84, 48);
      A.setMission({ objectives: [{ k: 'survive', t: 600 }], bonus: [], waves }); A.fight(); RTS.units.forEach(u => { u.hp = 1e9; }); };
    const red = () => RTS.G.placements.filter(p => p.team === 1).length;

    // waveArrives / waveWarns: none before its time; its squads on the east edge in its lane after; the message first
    go(0, [{ t: 5, lane: 's', units: ['rifle', 'tank'], to: [60, 70], say: 'Red on the south road' }]);
    const n0 = red(); RTS.tick(1 / 30, 54); const msgEarly = document.getElementById('msg').textContent;   // 1.8 s
    RTS.tick(1 / 30, 12); const msgAt = document.getElementById('msg').textContent;                         // 2.2 s
    RTS.tick(1 / 30, 81); const before = red() - n0;                                                        // 4.9 s
    RTS.tick(1 / 30, 6); const fresh = RTS.G.placements.filter(p => p.team === 1).slice(n0);
    out.arrive = { before, after: fresh.length, types: fresh.map(p => p.type).join(), xs: fresh.map(p => +p.x.toFixed(1)), zs: fresh.map(p => +p.z.toFixed(1)), msgEarly, msgAt, left: Wv.wavesLeft() };

    // waveGoes: they make for their target
    RTS.tick(1 / 30, 30 * 25);
    const L = RTS.units.find(u => u.grp === fresh[0].grp && u.alive);
    out.goes = { at: [+L.x.toFixed(1), +L.z.toFixed(1)], route: R.plans.get(fresh[0].grp)?.pts };

    // waveBlockedLane: a lane whose mouth is taken (here by three tanks) still lets its wave in, at the nearest open ground
    go(1, [{ t: 1, lane: 'n', units: ['rifle', 'rifle', 'tank'], to: 'hunt' }]);
    for (const z of [15, 18, 21]) U.placeSquad('tank', 1, 93, z);
    const shut = !U.canStand('rifle', 1, 93, 18);
    const m0 = red(); RTS.tick(1 / 30, 45);
    out.blocked = { n: red() - m0, shut, ok: RTS.G.placements.filter(p => p.team === 1).slice(m0).every(p => RTS.units.some(u => u.grp === p.grp && u.alive)) };
    A.setMission(null); A.edit();
    return out;
  });
  const a = r.arrive;
  t.ok(a.before === 0 && a.after === 2 && a.types === 'rifle,tank' && a.xs.every(x => x > 84) && a.zs.every(z => Math.abs(z - 78) < 10) && a.left === 0,
    `waveArrives: ${JSON.stringify(a)}`);
  t.ok(!/south road/.test(a.msgEarly) && /south road/.test(a.msgAt), `waveWarns: at 1.8 s "${a.msgEarly}", at 2.2 s "${a.msgAt}"`);
  t.ok(r.goes.route && Math.hypot(r.goes.route.at(-1)[0] - 60, r.goes.route.at(-1)[1] - 70) < 3 && r.goes.at[0] < 80, `waveGoes: ${JSON.stringify(r.goes)}`);
  t.ok(r.blocked.shut && r.blocked.n === 3 && r.blocked.ok, `waveBlockedLane: ${JSON.stringify(r.blocked)}`);
};
