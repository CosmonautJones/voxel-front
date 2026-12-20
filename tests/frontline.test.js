// The front line: a line on the ground where the two sides' foremost troops meet, each side's ground tinted behind it,
// in Frontlines and Skirmish battles. A display only: nothing in the simulation reads it.
module.exports = async (page, t) => {
  // ── measurement, on synthetic men: blue is team 0, red team 1; score > 0 is blue's ground
  const m = await page.evaluate(async () => {
    const F = await import('./js/rts/frontline.js');
    const N = 48, C = 2, out = new Float32Array(N * N * 2);
    const at = (x, z) => out[((z / C | 0) * N + (x / C | 0)) * 2];
    const near = (x, z) => out[((z / C | 0) * N + (x / C | 0)) * 2 + 1];
    const row = (team, z, x0, x1, step = 4) => { const a = []; for (let x = x0; x <= x1; x += step) a.push({ x, z, team, alive: true }); return a; };
    // the zero crossing down the column at x
    const cross = x => { for (let z = 1; z < 95; z += 2) if (at(x, z) > 0 && at(x, z + 2) <= 0) return z + 1; return -1; };

    // betweenArmies: blue along z 20, red along z 60
    F.measureField([...row(0, 20, 20, 76), ...row(1, 60, 20, 76)], N, C, out);
    const between = { cross: cross(48), blue: at(48, 24), red: at(48, 56), behindBlue: at(48, 6), behindRed: at(48, 90), nearMid: near(48, 40), nearFar: near(4, 4) };

    // bulgeShows: the same, but the middle of blue's row has pushed 16 m forward
    F.measureField([...row(0, 20, 20, 40), ...row(0, 36, 44, 52), ...row(0, 20, 56, 76), ...row(1, 60, 20, 76)], N, C, out);
    const bulge = { mid: cross(48), flank: cross(24) };

    // noStragglerIsland: blue's line at z 20, red's at 60, one lone blue man deep in red ground at (48, 76)
    const n1 = F.measureField([...row(0, 20, 20, 76), ...row(1, 60, 20, 76), { x: 48, z: 76, team: 0, alive: true }], N, C, out);
    const island = { atLone: at(48, 76), counted: n1 };

    // lastManHasGround: red is down to one man: he still holds the ground round him; the dead count for nothing
    F.measureField([...row(0, 20, 20, 76), { x: 48, z: 70, team: 1, alive: true }, { x: 10, z: 10, team: 1, alive: false }], N, C, out);
    const last = { atHim: at(48, 70), deadCorner: at(10, 10) };

    // nobody: an empty board measures to nothing, no NaN
    F.measureField([], N, C, out);
    const empty = { nan: out.some(v => Number.isNaN(v)), near: Math.max(...out.filter((v, i) => i % 2)) };

    // loneTankCounts: a tank or a gun is a squad of one: it holds ground alone, so an armoured breakthrough shows
    F.measureField([...row(0, 20, 20, 76), ...row(1, 60, 20, 76), { x: 48, z: 52, team: 0, alive: true, kind: 'tank' }], N, C, out);
    const tank = { atTank: at(48, 52) };

    // pairingIsEightMetres: two men 10 m apart are each alone; 6 m apart, a pair
    const far = F.measureField([...row(0, 20, 20, 76), ...row(1, 60, 20, 76), { x: 40, z: 84, team: 0, alive: true }, { x: 50, z: 84, team: 0, alive: true }], N, C, out);
    const diag = F.measureField([...row(0, 20, 20, 76), ...row(1, 60, 20, 76), { x: 40, z: 80, team: 0, alive: true }, { x: 47, z: 87, team: 0, alive: true }], N, C, out);
    const close = F.measureField([...row(0, 20, 20, 76), ...row(1, 60, 20, 76), { x: 40, z: 84, team: 0, alive: true }, { x: 46, z: 84, team: 0, alive: true }], N, C, out);
    const pair = { far, diag, close };

    // oneSideGone: between Frontlines waves red has nobody on the board: nothing is drawn, not a blue board
    F.measureField(row(0, 20, 20, 76), N, C, out);
    const gone = { near: Math.max(...out.filter((v, i) => i % 2)), score: Math.max(...out.filter((v, i) => !(i % 2)).map(Math.abs)) };

    // cheap: 900 men on the grand boards' 112 × 112 grid
    const NB = 112, big = new Float32Array(NB * NB * 2), men = [];
    for (let k = 0; k < 900; k++) men.push({ x: 10 + (k % 30) * 6.5, z: (k < 450 ? 60 : 150) + ((k / 30 | 0) % 15) * 1.5, team: k < 450 ? 0 : 1, alive: true });
    for (let k = 0; k < 20; k++) F.measureField(men, NB, C, big);
    const t0 = performance.now(); for (let k = 0; k < 50; k++) F.measureField(men, NB, C, big);
    const ms = (performance.now() - t0) / 50;
    return { between, bulge, island, last, empty, gone, tank, pair, ms };
  });
  const b = m.between;
  t.ok(b.cross >= 36 && b.cross <= 44 && b.blue > 0 && b.red < 0 && b.behindBlue === 1 && b.behindRed === -1, `betweenArmies: the line crosses midway, each side's ground behind it: ${JSON.stringify(b)}`);
  t.ok(b.nearMid === 1 && b.nearFar < 1, `betweenArmies: drawn full strength between the armies, fading far from both: ${JSON.stringify(b)}`);
  t.ok(m.bulge.mid - m.bulge.flank >= 6, `bulgeShows: the line bends forward where blue pushed: ${JSON.stringify(m.bulge)}`);
  t.ok(m.island.atLone < 0 && m.island.counted === 30, `noStragglerIsland: a lone man deep in red ground draws no blue round him: ${JSON.stringify(m.island)}`);
  t.ok(m.last.atHim < 0 && m.last.deadCorner > 0, `lastManHasGround: red's last man still holds ground; the dead count for nothing: ${JSON.stringify(m.last)}`);
  t.ok(!m.empty.nan && m.empty.near === 0, `nobody: an empty board draws nothing: ${JSON.stringify(m.empty)}`);
  t.ok(m.tank.atTank > 0, `loneTankCounts: a lone tank ahead of the line holds the ground round it: ${JSON.stringify(m.tank)}`);
  t.ok(m.pair.far === 30 && m.pair.diag === 30 && m.pair.close === 32, `pairingIsEightMetres: 10 m apart, or 9.9 m on the diagonal, is alone; 6 m apart is a pair: ${JSON.stringify(m.pair)}`);
  t.ok(m.gone.near === 0 && m.gone.score === 0, `oneSideGone: with one side off the board nothing is drawn, line or tint: ${JSON.stringify(m.gone)}`);
  t.ok(m.ms < 1, `cheap: one measurement of 900 men on a 112 × 112 grid takes ${m.ms.toFixed(3)} ms (under 1)`);

  // ── the drawing, in a live Skirmish on the Village
  const fs = require('fs'), path = require('path'), JS = path.join(__dirname, '..', 'js');
  const importers = [];
  const walk = d => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.js$/.test(f) && /from '\.\/frontline\.js'|from '\.\/rts\/frontline\.js'/.test(fs.readFileSync(p, 'utf8'))) importers.push(path.relative(JS, p)); } };
  walk(JS);
  const src = fs.readFileSync(path.join(JS, 'rts', 'frontline.js'), 'utf8');
  t.ok(importers.sort().join() === 'rts/main.js,rts/ui.js' && !/Math\.random/.test(src) && !/from '\.\/(units|skirmish|commander|frontlines|squads|physics)\.js'/.test(src),
    `displayOnly: only main.js (to draw it) and ui.js (its key) import it, and it imports no simulation module: ${importers}`);

  const skirmish = (cond = 0) => page.evaluate(cond => { const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMode(0); A.setMap(0); A.setCond(cond); A.setMode(1); A.fight(); RTS.cam.director = false; }, cond);
  const frames = n => page.evaluate(n => new Promise(r => { let k = 0; const f = () => ++k >= n ? r() : requestAnimationFrame(f); requestAnimationFrame(f); }), n);

  // onlyInBattle: when it is wanted, and the live mesh follows
  const w = await page.evaluate(async () => {
    const F = await import('./js/rts/frontline.js'), W = F.frontWanted;
    return [W({ phase: 'battle', mode: 'skirmish', run: null, on: true }), W({ phase: 'battle', mode: 'battle', run: {}, on: true }),
      W({ phase: 'battle', mode: 'battle', run: null, on: true }), W({ phase: 'setup', mode: 'skirmish', run: null, on: true }),
      W({ phase: 'over', mode: 'skirmish', run: null, on: true }), W({ phase: 'battle', mode: 'skirmish', run: null, on: false })];
  });
  t.ok(w.join() === 'true,true,false,false,false,false', `onlyInBattle: wanted in Skirmish and Frontlines battles only, and only while on: ${w}`);
  // offByDefault: a fresh game shows no line, even in a skirmish; the settings button (reachable on a phone) turns it on
  await skirmish(); await frames(3);
  const fresh = await page.evaluate(async () => { const F = await import('./js/rts/frontline.js'), b = document.getElementById('frontLine');
    return [F.front.on, F.front.mesh.visible, !!b && b.getAttribute('aria-pressed')]; });
  await page.evaluate(() => document.getElementById('frontLine')?.click()); await frames(3);
  const turned = await page.evaluate(async () => { const F = await import('./js/rts/frontline.js');
    return [F.front.on, F.front.mesh.visible, document.getElementById('frontLine')?.getAttribute('aria-pressed')]; });
  t.ok(fresh.join() === 'false,false,false' && turned.join() === 'true,true,true', `offByDefault: off on a fresh page, the settings button turns it on: ${fresh} ${turned}`);
  await page.evaluate(() => { const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMode(0); A.setMap(0); A.fight(); });
  await frames(3);
  const inBattleMode = await page.evaluate(async () => (await import('./js/rts/frontline.js')).front.mesh.visible);
  await skirmish(); await frames(3);
  const inSkirmish = await page.evaluate(async () => (await import('./js/rts/frontline.js')).front.mesh.visible);
  t.ok(!inBattleMode && inSkirmish, `onlyInBattle: hidden in a plain battle, shown in a skirmish: ${inBattleMode} ${inSkirmish}`);

  // underTheRest: the ground overlay is drawn before every other see-through layer (smoke, rings, chevrons, routes)
  const under = await page.evaluate(async () => {
    const F = await import('./js/rts/frontline.js'), R = await import('./js/render.js'), me = F.front.mesh.renderOrder, over = [];
    R.scene.traverse(o => { const m = o.material; if (o !== F.front.mesh && m && !Array.isArray(m) && m.transparent && o.renderOrder <= me) over.push(o.type + ':' + o.renderOrder); });
    return { me, over };
  });
  t.ok(!under.over.length, `underTheRest: smoke, unit rings, chevrons and routes draw over the line: ${JSON.stringify(under)}`);

  // gToggles (Ctrl+G and Cmd+G are the browser's find-next: left alone)
  const isOn = () => page.evaluate(async () => (await import('./js/rts/frontline.js')).front.on);
  await page.keyboard.press('Control+KeyG'); await frames(2); const ctrl = await isOn();
  await page.keyboard.press('Meta+KeyG'); await frames(2); const meta = await isOn();
  t.ok(ctrl === true && meta === true, `gToggles: Ctrl+G and Cmd+G leave it alone: ${ctrl} ${meta}`);
  await page.keyboard.press('KeyG'); await frames(2);
  const off = await page.evaluate(async () => { const F = await import('./js/rts/frontline.js'); return [F.front.on, F.front.mesh.visible]; });
  await page.keyboard.press('KeyG'); await frames(2);
  const back = await page.evaluate(async () => { const F = await import('./js/rts/frontline.js'); return [F.front.on, F.front.mesh.visible]; });
  const sheet = await page.evaluate(() => /<kbd>G<\/kbd> Front line/.test(document.getElementById('keys').innerHTML));
  t.ok(off.join() === 'false,false' && back.join() === 'true,true' && sheet, `gToggles: G hides it and shows it again, and the keys sheet lists it: ${off} ${back} ${sheet}`);

  // followsTheFight, stillNoUpload, draped: stepped by hand inside one evaluate, so no real frame runs in between.
  // Distances are measured along the segment from blue's middle to red's.
  const f = await page.evaluate(async () => {
    const F = await import('./js/rts/frontline.js'), T = await import('./js/rts/terrain.js'), us = RTS.units.filter(u => u.alive);
    const mid = t => { const a = us.filter(u => u.team === t); return [a.reduce((s, u) => s + u.x, 0) / a.length, a.reduce((s, u) => s + u.z, 0) / a.length]; };
    const B = mid(0), R = mid(1), L = Math.hypot(R[0] - B[0], R[1] - B[1]), ux = (R[0] - B[0]) / L, uz = (R[1] - B[1]) / L;
    const cross = () => { for (let d = 0; d < L; d += .25) { const a = F.fieldAt(B[0] + ux * d, B[1] + uz * d)[0], b = F.fieldAt(B[0] + ux * (d + .25), B[1] + uz * (d + .25))[0]; if (a > 0 && b <= 0) return d + .125; } return null; };
    F.snapFront(RTS.units); const c0 = cross();
    const u0 = F.front.uploads; for (let k = 0; k < 30; k++) F.stepFront(true, 1 / 30, RTS.units); const still = F.front.uploads - u0;
    const saved = us.map(u => [u.x, u.z]);
    for (const u of us) if (u.team === 0) { u.x += ux * 12; u.z += uz * 12; }
    for (let k = 0; k < 9; k++) F.stepFront(true, 1 / 30, RTS.units); const c1 = cross();   // just after the next measurement: still gliding
    for (let k = 0; k < 60; k++) F.stepFront(true, 1 / 30, RTS.units); const c2 = cross();  // two seconds on: there
    us.forEach((u, k) => { u.x = saved[k][0]; u.z = saved[k][1]; }); F.snapFront(RTS.units);
    // draped: dig craters where the line runs, then no ground may rise above the plane anywhere (sampled every 0.4 m,
    // the terrain's own spacing, inside each plane triangle)
    for (let k = 0; k < 40; k++) T.dig(10 + (k % 10) * 8.3, 14 + (k / 10 | 0) * 17.7, 2 + (k % 3), .6 + (k % 4) * .2);
    F.snapFront(RTS.units);
    const P = F.front.mesh.geometry.attributes.position, CELL = 2, N = Math.round(Math.sqrt(P.count)) - 1, V = N + 1, MAP = N * CELL;
    const planeY = (x, z) => {
      const i = Math.min(N - 1, x / CELL | 0), j = Math.min(N - 1, z / CELL | 0), fx = x / CELL - i, fz = z / CELL - j, a = j * V + i, y = k => P.getY(k);
      return fx + fz <= 1 ? y(a) + (y(a + 1) - y(a)) * fx + (y(a + V) - y(a)) * fz : y(a + V + 1) + (y(a + V) - y(a + V + 1)) * (1 - fx) + (y(a + 1) - y(a + V + 1)) * (1 - fz);
    };
    let worst = -1, high = 0;
    for (let z = .2; z < MAP - .2; z += .4) for (let x = .2; x < MAP - .2; x += .4) { worst = Math.max(worst, T.heightAt(x, z) - planeY(x, z)); high = Math.max(high, planeY(x, z) - T.heightAt(x, z) - T.craterDepth(x, z)); }
    T.clearTerrain(); F.snapFront(RTS.units);
    return { B, R, L, c0, c1, c2, still, worst: +worst.toFixed(3), high: +high.toFixed(3), moved: c2 - c0, part: c1 - c0 };
  });
  t.ok(f.c0 != null && f.moved >= 4 && f.part < f.moved - 1, `followsTheFight: blue moves 12 m forward and the line glides after it: ${JSON.stringify(f)}`);
  t.ok(f.still === 0, `stillNoUpload: nothing moved, nothing uploaded: ${f.still}`);
  t.ok(f.worst < -.01 && f.high < .35, `draped: craters dug under the line: no ground rises through the plane, which lies under 0.35 m over the undug ground (rims included): ${JSON.stringify({ worst: f.worst, high: f.high })}`);

  // displayOnly, live: the same seeded skirmish stepped with and without the line ends the same
  const d = await page.evaluate(async () => {
    const F = await import('./js/rts/frontline.js'), A = RTS.actions, rnd = Math.random;
    const play = async withLine => {
      let s = 4242; Math.random = () => ((s = Math.imul(1664525, s) + 1013904223 >>> 0) / 4294967296);
      if (RTS.G.phase !== 'setup') A.edit(); A.setMode(0); A.setMap(0); A.setMode(1); A.fight();
      for (let k = 0; k < 40; k++) { RTS.tick(1 / 30, 10); if (withLine) F.stepFront(true, 1 / 3, RTS.units); }
      const sig = RTS.units.reduce((a, u) => a + u.x * 3 + u.z * 7 + u.hp * 11 + (u.alive ? 1 : 0), 0);
      Math.random = rnd; return sig;
    };
    return [await play(false), await play(true), await play(false)];
  });
  t.ok(d[0] === d[2] && d[1] === d[0], `displayOnly: a seeded skirmish plays out the same with the line drawn: ${d}`);

  // readable: by day, at night and in fog the line shows on screen (pixels differ with it on and off)
  for (const [cond, name] of [[0, 'day'], [2, 'night'], [3, 'fog']]) {
    await skirmish(cond);
    const pt = await page.evaluate(async () => {
      const A = RTS.actions, F = await import('./js/rts/frontline.js'); A.setSpeed(0);
      const us = RTS.units.filter(u => u.alive);
      const mid = t => { const a = us.filter(u => u.team === t); return [a.reduce((s, u) => s + u.x, 0) / a.length, a.reduce((s, u) => s + u.z, 0) / a.length]; };
      const B = mid(0), R = mid(1);
      F.snapFront(RTS.units);
      let p = [(B[0] + R[0]) / 2, (B[1] + R[1]) / 2];
      for (let k = 0; k < 400; k++) { const q = [B[0] + (R[0] - B[0]) * k / 400, B[1] + (R[1] - B[1]) * k / 400]; if (F.fieldAt(q[0], q[1])[0] <= 0) { p = q; break; } }
      Object.assign(RTS.cam, { gx: p[0], gz: p[1], tx: p[0], tz: p[1], gdist: 60, dist: 60 });
      return { x: p[0], z: p[1] };
    });
    await frames(4);
    const sp = await page.evaluate(({ x, z }) => RTS.toScreen(x, 0, z), pt);
    const vp = page.viewportSize(), clip = { x: Math.min(vp.width - 240, Math.max(0, sp[0] - 120)), y: Math.min(vp.height - 120, Math.max(0, sp[1] - 60)), width: 240, height: 120 };
    const on = await page.screenshot({ clip });
    await page.evaluate(async () => { (await import('./js/rts/frontline.js')).front.on = false; }); await frames(4);
    const offShot = await page.screenshot({ clip });
    await page.evaluate(async () => { (await import('./js/rts/frontline.js')).front.on = true; RTS.actions.setSpeed(1); });
    const diff = await page.evaluate(async ([a, b]) => {
      const px = async s => { const im = new Image(); im.src = 'data:image/png;base64,' + s; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
      const A = await px(a), B = await px(b); let sum = 0, strong = 0;
      for (let k = 0; k < A.length; k += 4) { const dd = Math.abs(A[k] - B[k]) + Math.abs(A[k + 1] - B[k + 1]) + Math.abs(A[k + 2] - B[k + 2]); sum += dd; if (dd > 90) strong++; }
      return { mean: +(sum / (A.length / 4)).toFixed(1), strong };
    }, [on.toString('base64'), offShot.toString('base64')]);
    t.ok(diff.strong >= 120, `readable (${name}): the line stands out from the ground: ${JSON.stringify({ sp, ...diff })}`);
  }
};
