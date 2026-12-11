// Spots: at a squad's last point in the open each man has his own place, laid out across the last leg; the men walk
// to their places when the squad holds there; a spot that is not walkable falls back to walkable ground or the point
module.exports = async (page, t) => {
  // spotsLayout: riflemen 3 across and 2 deep, 1.6 m across and 1.5 m deep; the other types as the spec gives them
  const L = await page.evaluate(async () => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMap(2); A.clearSide(0); A.clearSide(1);
    const S = await import('./js/rts/spots.js');
    const r = S.spotsFor('rifle', 8, 50, 0, 1), d = [];   // open ground on the Farmland's west lane
    for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) d.push(Math.hypot(r[i][0] - r[j][0], r[i][1] - r[j][1]));
    return { n: r.length, min: Math.min(...d), row: r.slice(0, 3), others: ['rocket', 'engineer', 'sniper', 'tank', 'arty'].map(k => S.spotsFor(k, 30, 50, 0, 1)) };
  });
  const row = L.row, across = row.every(p => Math.abs(p[1] - row[0][1]) < 1e-6) && Math.abs(Math.abs(row[2][0] - row[0][0]) - 3.2) < 1e-6;
  t.ok(L.n === 6 && L.min >= 1.4 && across, `spotsLayout: ${L.n} rifle spots, closest pair ${L.min.toFixed(2)} m, first row ${JSON.stringify(row)}`);
  const [rk, en, sn, tk, ar] = L.others, line = (s, gap) => s.every(p => Math.abs(p[1] - 50) < 1e-6) && Math.abs(s.at(-1)[0] - s[0][0]) - gap * (s.length - 1) < 1e-6;
  t.ok(rk.length === 3 && line(rk, 1.8) && en.length === 3 && line(en, 1.8) && sn.length === 2 && line(sn, 2) && tk.length === 1 && ar.length === 1 && tk[0][0] === 30,
    `spotsLayout: rockets ${JSON.stringify(rk)}, snipers ${JSON.stringify(sn)}, tank ${JSON.stringify(tk)}`);

  // spotsInAlley: a point hard by a house wall on the Village, the leg running into the wall: every spot is walkable
  // ground or the point itself
  const al = await page.evaluate(async () => {
    const A = RTS.actions; A.setMap(0);
    const S = await import('./js/rts/spots.js'), Si = await import('./js/rts/sites.js'), N = await import('./js/rts/nav.js');
    const s = Si.sites.find(s => s.kind === 'house' && s.x0 > 20), x = s.x0 - .6, z = (s.z0 + s.z1) / 2;
    const sp = S.spotsFor('rifle', x, z, 1, 0);
    return { x, z, sp, ok: sp.map(p => N.canWalk(p[0], p[1]) || p[0] === x && p[1] === z) };
  });
  t.ok(al.ok.every(Boolean), `spotsInAlley: point (${al.x}, ${al.z}); spots ${JSON.stringify(al.sp.map(p => p.map(v => +v.toFixed(1))))} walkable ${al.ok}`);

  // menTakeSpots: a rifle squad sent 20 m north up the Farmland's west lane: 6 s after it holds there, every man is within 1 m of
  // his own spot
  const m = await page.evaluate(async () => {
    const A = RTS.actions, R = await import('./js/rts/routes.js'); A.setMap(2); A.clearSide(0); A.clearSide(1);
    RTS.place('rifle', 0, 8, 30); RTS.G.placements[0].route = [[8, 50]]; RTS.place('rifle', 1, 88, 86); RTS.G.placements[1].route = [[88, 86]];
    A.fight();
    const g = RTS.G.placements[0].grp, plan = R.plans.get(g), men = RTS.units.filter(u => u.grp === g);
    let k = 0; while (plan.mode !== 'hold' && k++ < 30 * 30) RTS.tick(1 / 30, 1);
    const held = k / 30; RTS.tick(1 / 30, 6 * 30);
    return { held, spots: plan.spots, off: men.map((u, i) => plan.spots ? Math.hypot(u.x - plan.spots[i][0], u.z - plan.spots[i][1]) : 99), mode: plan.mode };
  });
  t.ok(m.off.every(d => d < 1), `menTakeSpots: holding after ${m.held.toFixed(1)} s (${m.mode}); men off their spots by ${m.off.map(d => d.toFixed(2))} m`);

  // spotsReachable: by a hedge (the Farmland at (30, 50), marching east) every spot can be walked to straight from the
  // point, and the men get to theirs
  const h = await page.evaluate(async () => {
    const A = RTS.actions, R = await import('./js/rts/routes.js'), S = await import('./js/rts/spots.js'), N = await import('./js/rts/nav.js');
    if (RTS.G.phase !== 'setup') A.edit(); A.setMap(2); A.clearSide(0); A.clearSide(1);
    const sp = S.spotsFor('rifle', 30, 50, 1, 0), clear = sp.map(([x, z]) => { const L = Math.hypot(x - 30, z - 50); for (let d = 0; d <= L; d += .2) if (!N.canWalk(30 + (x - 30) * d / L, 50 + (z - 50) * d / L)) return false; return true; });
    RTS.place('rifle', 0, 10, 50); RTS.G.placements[0].route = [[30, 50]]; RTS.place('rifle', 1, 88, 86); RTS.G.placements[1].route = [[88, 86]];
    A.fight();
    const g = RTS.G.placements[0].grp, plan = R.plans.get(g), men = RTS.units.filter(u => u.grp === g);
    let k = 0; while (plan.mode !== 'hold' && k++ < 30 * 30) RTS.tick(1 / 30, 1);
    RTS.tick(1 / 30, 8 * 30);
    return { clear, off: men.map((u, i) => Math.hypot(u.x - plan.spots[i][0], u.z - plan.spots[i][1])) };
  });
  t.ok(h.clear.every(Boolean) && h.off.every(d => d < 1), `spotsReachable: straight from the point ${h.clear}; men off their spots by ${h.off.map(d => d.toFixed(2))} m`);
};
