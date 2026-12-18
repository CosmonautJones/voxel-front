// Deaths that read: where the round strikes decides how a man goes down. A head shot drops him where he stood; one in
// the chest carries him a step or so along the round's line and lays him on his back; one in the legs takes him to his
// knees first, then forward onto his face. A shot man's rifle falls apart from him, and a man hit but not killed
// flinches and fights on.
module.exports = async (page, t) => {
  const fresh = () => page.evaluate(async () => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMode(0); A.setMap(2); A.setCond(0); A.clearSide(0); A.clearSide(1);
    RTS.place('rifle', 0, 14, 50); RTS.place('rifle', 1, 88, 86); RTS.G.placements.at(-1).route = [[88, 86]]; RTS.G.placements[0].route = [[14, 50]];
    A.fight(); RTS.cam.director = false; return RTS.G.placements.map(p => p.grp);
  });
  // one round from a blue man 12 m west at height y into a red man facing him; ticks 3 s and reports how he lay down
  const SHOT = `async (g, y, hp, kind) => {
    const U = await import('./js/rts/units.js');
    const blue = RTS.units.filter(u => u.grp === g[0]), red = RTS.units.filter(u => u.grp === g[1]);
    blue.forEach((u, i) => { u.x = 10; u.z = 20 + i * 3; u.cd = 99; }); red.forEach((u, i) => { u.x = 80; u.z = 20 + i * 3; u.cd = 99; });
    const s = blue[0], v = red[0]; s.x = 28; s.z = 50; s.cd = 99; v.x = 40; v.z = 50; v.h = -Math.PI / 2; v.hp = hp; v.cd = 99; v.tgt = s;
    const x0 = v.x, z0 = v.z;
    U.__test.fire(kind, 0, s.x + .7, s.y + 1.32, s.z, v.x, v.y + y, v.z, 0, s);
    let kneelFirst = false, flinch = 0, rx = [];
    for (let k = 0; k < 3 * 30; k++) {
      for (const u of RTS.units) if (u.alive) u.cd = Math.max(u.cd, 5);
      RTS.tick(1 / 30, 1);
      if (!v.alive && (v.dk || 0) > .8 && Math.abs(v.rx) < .3) kneelFirst = true;
      flinch = Math.max(flinch, v.flinch || 0); rx.push(+v.rx?.toFixed(2));
    }
    const gun = U.__test.gibs().find(b => b.key.endsWith('gun') && Math.hypot(b.x - v.x, b.z - v.z) < 4);
    return { alive: v.alive, moved: +Math.hypot(v.x - x0, v.z - z0).toFixed(2), along: +(x0 - v.x < 0 ? v.x - x0 : -(x0 - v.x)).toFixed(2), rx: +(v.rx ?? 0).toFixed(2), kneelFirst, flinch: +flinch.toFixed(2),
      gun: gun ? +Math.hypot(gun.x - v.x, gun.z - v.z).toFixed(2) : -1, armed: v.armed !== false };
  }`;
  const shot = async (y, hp, kind = 'bullet') => { const g = await fresh(); return page.evaluate(async ([g, S, y, hp, kind]) => eval(S)(g, y, hp, kind), [g, SHOT, y, hp, kind]); };

  // deathByZone: head: down where he stood (≤ 0.5 m); chest: 0.5-1.5 m on along the round's line (east), on his back
  // (rx near -90°); legs: to his knees before he tips, then onto his front (rx near +90°)
  const h = await shot(1.58, 1), c = await shot(1.15, 1), l = await shot(.5, 1);
  t.ok(!h.alive && h.moved <= .5, `deathByZone head: ${JSON.stringify(h)}`);
  t.ok(!c.alive && c.along >= .5 && c.along <= 1.5 && c.rx < -1.2, `deathByZone chest: ${JSON.stringify(c)}`);
  t.ok(!l.alive && l.kneelFirst && l.rx > 1.2, `deathByZone legs: ${JSON.stringify(l)}`);

  const direct = await shot(1.15, 100, 'snipe');
  t.ok(!direct.alive && direct.rx < -1.2 && direct.along >= .5, 'direct sniper hits use the chest fall');

  // gunFalls: the chest-shot man's rifle lies apart from him (0.4-4 m), and his body no longer carries it
  t.ok(c.gun >= .4 && !c.armed, `gunFalls: ${JSON.stringify(c)}`);

  // headShotsVary: a head shot has three falls, all where he stood (≤ 0.5 m). With every random draw pinned:
  // 0.1 folds at the knees first; 0.5 goes stiff straight onto his back, away from the shooter, never kneeling; 0.9 is
  // spun round by the round (heading turned > 0.6 rad) before he drops
  const head = async rc => page.evaluate(async ([g, rc]) => {
    const U = await import('./js/rts/units.js');
    const blue = RTS.units.filter(u => u.grp === g[0]), red = RTS.units.filter(u => u.grp === g[1]);
    blue.forEach((u, i) => { u.x = 10; u.z = 20 + i * 3; u.cd = 99; }); red.forEach((u, i) => { u.x = 80; u.z = 20 + i * 3; u.cd = 99; });
    const s = blue[0], v = red[0]; s.x = 28; s.z = 50; s.cd = 99; v.x = 40; v.z = 50; v.h = -Math.PI / 2; v.hp = 1; v.cd = 99; v.tgt = s;
    const x0 = v.x, z0 = v.z, R = Math.random;
    U.__test.fire('bullet', 0, s.x + .7, s.y + 1.32, s.z, v.x, v.y + 1.58, v.z, 0, s);
    Math.random = () => rc;
    let dk = 0, turn = 0, hd = null;
    try {
      for (let k = 0; k < 3 * 30; k++) {
        for (const u of RTS.units) if (u.alive) u.cd = Math.max(u.cd, 5);
        RTS.tick(1 / 30, 1);
        if (!v.alive && hd == null) hd = v.h;   // the twist counts from the moment he dies
        dk = Math.max(dk, v.dk || 0); if (hd != null) turn = Math.max(turn, Math.abs(v.h - hd));
      }
    } finally { Math.random = R; }
    return { alive: v.alive, zone: v.zone, moved: +Math.hypot(v.x - x0, v.z - z0).toFixed(2), dk: +dk.toFixed(2), turn: +turn.toFixed(2), rx: +(v.rx ?? 0).toFixed(2) };
  }, [await fresh(), rc]);
  const [fold, stiff, spun] = [await head(.1), await head(.5), await head(.9)];
  const inPlace = r => !r.alive && r.zone === 'head' && r.moved <= .5;
  t.ok(inPlace(fold) && fold.dk > .8, `headShotsVary fold: ${JSON.stringify(fold)}`);
  t.ok(inPlace(stiff) && stiff.dk < .1 && stiff.rx < -1.2, `headShotsVary stiff: ${JSON.stringify(stiff)}`);
  t.ok(inPlace(spun) && spun.turn > .6, `headShotsVary spun: ${JSON.stringify(spun)}`);

  // flinch: a man with 1000 hp hit in the chest flinches (flinch > 0) and is alive and still on his mark after
  const f = await shot(1.15, 1000);
  t.ok(f.alive && f.flinch > 0, `flinch: ${JSON.stringify(f)}`);

  // bodiesStay: the fallen lie where they fell for bodyRules.life (120 s): one killed is still there, flat on the ground,
  // at 100 s, and gone by 126 s. bodiesCapped: past bodyRules.cap lying, the oldest sink first: with the cap at 4 and
  // six men killed a second apart, 6 s later the two killed first are gone and the four killed last remain.
  const g = await fresh();
  const st = await page.evaluate(async g => {
    const U = await import('./js/rts/units.js');
    const red = RTS.units.filter(u => u.grp === g[1]), blue = RTS.units.filter(u => u.grp === g[0]);
    const hold = () => { for (const u of RTS.units) if (u.alive) { u.cd = 99; u.hp = 1e9; } };
    blue.forEach((u, i) => { u.x = 10; u.z = 20 + i * 3; }); red.forEach((u, i) => { u.x = 80; u.z = 20 + i * 3; });
    const v = red[0]; v.hp = 1; U.__test.kill(v);
    const run = s => { for (let k = 0; k < s * 30; k++) { hold(); RTS.tick(1 / 30, 1); } };
    run(100); const at100 = RTS.units.includes(v), y100 = +(v.y - 0).toFixed(2); run(26); const at126 = RTS.units.includes(v);
    const cap0 = U.bodyRules.cap; U.bodyRules.cap = 4;
    const six = blue.slice(0, 6); for (const u of six) { U.__test.kill(u); run(1); }
    run(6); const kept = six.map(u => RTS.units.includes(u));
    U.bodyRules.cap = cap0;
    return { at100, y100, at126, kept, n: six.length };
  }, g);
  t.ok(st.at100 && !st.at126, `bodiesStay: ${JSON.stringify(st)}`);
  t.ok(st.n === 6 && st.kept.join() === 'false,false,true,true,true,true', `bodiesCapped: ${JSON.stringify(st.kept)}`);
};
