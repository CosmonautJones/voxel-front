// The Long Week: each of the eight missions loads (both sides set out, its orders listed), is won when a cheat removes
// each objective's target, and is lost when blue is gone; mission 3's waves keep their timetable; mission 6 starts with
// two red gun pits, a howitzer in each, and the depot and the church carry their pennants
module.exports = async (page, t) => {
  const r = await page.evaluate(async () => {
    const A = RTS.actions, C = await import('./js/rts/campaign.js'), O = await import('./js/rts/objectives.js'), Sk = await import('./js/rts/skirmish.js'),
      Si = await import('./js/rts/sites.js'), B = await import('./js/rts/bases.js'), P = await import('./js/rts/pennant.js'), out = { m: [] };
    localStorage.removeItem(C.SAVE_KEY); A.campaign(); C.camp.done.fill(true);
    for (const type of ['rocket', 'tank', 'sniper', 'arty']) C.camp.company.push(C.newSquad(type));   // a company with one of everything
    const spots = []; for (let x = 7; x <= 22; x += 5) for (let z = 12; z <= 84; z += 6) spots.push([x, z]);
    const deployAll = () => { let n = 0; for (const c of A.campCards()) for (const [x, z] of spots) { const k = A.placeCard(c.key, x, z); if (k === 'ok') { n++; break; } if (k === 'cap') return n; } return n; };
    const kill = team => { for (const u of RTS.units) if (u.team === team) { u.alive = false; u.hp = 0; } };
    const over = () => { for (let i = 0; i < 300 && RTS.G.phase !== 'over'; i++) RTS.tick(1 / 30, 10); return RTS.G.phase === 'over' ? document.getElementById('endT').textContent : RTS.G.phase; };
    const cheat = () => {
      for (const o of O.obj.list) {
        if (o.k === 'clear') kill(1);
        else if (o.k === 'hold') o.held = o.t;
        else if (o.k === 'survive') O.obj.t = Math.max(O.obj.t, o.t);
        else if (o.k === 'destroy' && o.sites) { for (const i of o.sites) Si.retireDoors(i); }
        else if (o.k === 'destroy') { for (const b of B.buildings) if (b.team === 1 && b.kind === o.kind) b.dead = true; }
        else if (o.k === 'hq') Si.retireDoors(Sk.SK.hq[1]);
      }
    };
    for (let i = 0; i < 8; i++) {
      const m = C.MISSIONS[i], row = { i, brief: A.brief(i) };
      row.red = RTS.units.filter(u => u.team === 1).length; row.orders = document.querySelectorAll('#bObjs > div:not(.meta)').length;
      row.want = m.objectives.length + m.bonus.length;
      A.deploy(); row.placed = deployAll(); row.cap = m.cap;
      A.fight(); RTS.tick(1 / 30, 30); row.lines = O.objLines().length;
      cheat(); row.won = over();
      A.retry(); A.fight(); RTS.tick(1 / 30, 30);
      if (m.kind === 'skirmish') Si.retireDoors(Sk.SK.hq[0]); else kill(0);
      row.lost = over(); A.cont();
      out.m.push(row);
    }

    // wavesOnTime: The Long Field's first two waves come in at 30 s and 80 s
    A.brief(2); A.deploy(); deployAll(); A.fight(); RTS.units.forEach(u => { if (u.team === 0) u.hp = 1e9; });
    const red = () => RTS.G.placements.filter(p => p.team === 1).length, n0 = red(), at = [];
    for (const s of [29.5, 30.5, 79.5, 80.5]) { RTS.tick(1 / 30, Math.round((s - RTS.G.time) * 30)); at.push(red() - n0); }
    out.waves = at; A.cont();

    // prebuiltPits and the pennants
    A.brief(5);
    const pits = B.buildings.filter(b => b.team === 1 && b.kind === 'pit');
    out.pits = { n: pits.length, done: pits.every(b => b.done >= 1), guns: pits.map(b => RTS.units.some(u => u.team === 1 && u.type === 'arty' && u.x > b.x0 - 1 && u.x < b.x1 + 1 && u.z > b.z0 - 1 && u.z < b.z1 + 1)),
      pins: P.pins.filter(p => p.on).map(p => p.team), church: RTS.G.mission.bonus[0].site };
    A.brief(3); out.depot = { pins: P.pins.filter(p => p.on).map(p => p.team), sites: RTS.G.mission.objectives[0].sites };
    A.cont(); out.after = P.pins.filter(p => p.on).length;
    localStorage.removeItem(C.SAVE_KEY);
    return out;
  });
  for (const m of r.m) {
    t.ok(m.brief && m.red > 0 && m.orders === m.want && m.placed >= 1 && m.placed <= m.cap && m.lines === m.want, `mission ${m.i + 1} loads: ${JSON.stringify(m)}`);
    t.ok(m.won === 'Victory', `mission ${m.i + 1} winnable: ${m.won}`);
    t.ok(m.lost === 'Defeat', `mission ${m.i + 1} losable: ${m.lost}`);
  }
  t.ok(r.waves.join() === '0,2,2,4', `wavesOnTime: new red squads at 29.5, 30.5, 79.5, 80.5 s: ${r.waves}`);
  t.ok(r.pits.n === 2 && r.pits.done && r.pits.guns.every(Boolean) && r.pits.pins.join() === '0' && r.pits.church >= 0, `prebuiltPits: ${JSON.stringify(r.pits)}`);
  t.ok(r.depot.pins.join() === '1' && r.depot.sites?.length === 1 && r.depot.sites[0] >= 0 && r.after === 0, `pennants: depot ${JSON.stringify(r.depot)}, none after ${r.after}`);
};
