// Cutaway: V cuts open, at the sills, every building with men inside, so the men show from above; empty buildings
// stay whole; a building flattened or left drops out of the cut. A view only.
module.exports = async (page, t) => {
  // a blue rifle squad stood in the rooms of the house at (30.4, 28)-(36.8, 34.4) on the Village, in setup
  const setup = (cond = 0) => page.evaluate(async cond => {
    const A = RTS.actions, S = await import('./js/rts/sites.js'), N = await import('./js/rts/nav.js'), { NC } = await import('./js/rts/config.js');
    if (RTS.G.phase !== 'setup') A.edit(); A.setCond(cond); A.setMap(0); A.clearSide(0); A.clearSide(1); RTS.G.cut = false;
    const si = S.sites.findIndex(s => Math.abs(s.x0 - 30.4) < .01 && Math.abs(s.z0 - 28) < .01), s = S.sites[si];
    const empty = S.sites.findIndex((q, i) => i !== si && q.kind === 'house' && q.x0 > 40 && q.x1 < 60);
    RTS.place('rifle', 0, 14, 30); RTS.place('rifle', 1, 82, 50);
    const cells = s.cells.filter(k => !N.door[k]);
    RTS.units.filter(u => u.team === 0).forEach((u, i) => { const k = cells[i % cells.length]; u.x = k % NC + .5; u.z = (k / NC | 0) + .5; u.y = 0; });
    Object.assign(RTS.cam, { tx: 38, gx: 38, tz: 34, gz: 34, dist: 42, gdist: 42, yaw: 0, gyaw: 0, pitch: 1.05, gpitch: 1.05 });
    return { si, empty, box: [s.x0, s.z0, s.x1, s.z1], ebox: [S.sites[empty].x0, S.sites[empty].z0, S.sites[empty].x1, S.sites[empty].z1] };
  }, cond);
  const list = () => page.evaluate(async () => (await import('./js/rts/cutaway.js')).cutList());

  // cutawayToggles: V on lists exactly the house with men in it; V again, nothing
  let h = await setup(); await page.waitForTimeout(300);
  await page.keyboard.press('KeyV'); await page.waitForTimeout(150);
  const on = { cut: await page.evaluate(() => RTS.G.cut), list: await list(), msg: await page.evaluate(() => document.getElementById('msg').textContent) };
  await page.keyboard.press('KeyV'); await page.waitForTimeout(150);
  const off = { cut: await page.evaluate(() => RTS.G.cut), list: await list(), msg: await page.evaluate(() => document.getElementById('msg').textContent) };
  t.ok(on.cut && on.list.join() === String(h.si) && /Cutaway on/.test(on.msg) && !off.cut && off.list.length === 0 && /Cutaway off/.test(off.msg),
    `cutawayToggles: on ${JSON.stringify(on)}, off ${JSON.stringify(off)} (house ${h.si})`);

  // cutawayShowsMen: blue uniform pixels over the house with the cut and without; the empty house looks the same
  const shot = async (box) => {
    const png = (await page.screenshot()).toString('base64');
    const pts = await page.evaluate(b => [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]].map(([x, z]) => RTS.toScreen(x, 0, z)), box);
    return page.evaluate(async ([png, pts]) => {
      const im = new Image(); im.src = 'data:image/png;base64,' + png; await im.decode();
      const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height; const g = cv.getContext('2d'); g.drawImage(im, 0, 0);
      const k = im.width / innerWidth, xs = pts.map(p => p[0] * k), ys = pts.map(p => p[1] * k);
      const x0 = Math.max(0, Math.min(...xs) | 0), y0 = Math.max(0, Math.min(...ys) - 40 * k | 0), x1 = Math.min(im.width, Math.max(...xs) | 0), y1 = Math.min(im.height, Math.max(...ys) | 0);
      const d = g.getImageData(x0, y0, x1 - x0, y1 - y0).data; let blue = 0, sum = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i + 2] > d[i] + 25 && d[i + 2] > d[i + 1]) blue++; sum += d[i] + d[i + 1] + d[i + 2]; }
      return { blue, mean: sum / (d.length / 4) };
    }, [png, pts]);
  };
  for (const [cond, name] of [[0, 'day'], [2, 'night']]) {
    h = await setup(cond); await page.waitForTimeout(1200);
    const a = await shot(h.box), ea = await shot(h.ebox);
    await page.evaluate(() => { RTS.G.cut = true; }); await page.waitForTimeout(400);
    const b = await shot(h.box), eb = await shot(h.ebox);
    await page.evaluate(() => { RTS.G.cut = false; });
    t.ok(b.blue >= 1.5 * a.blue + 20 && Math.abs(eb.mean - ea.mean) / ea.mean < .02, `cutawayShowsMen (${name}): blue pixels over the house ${a.blue} -> ${b.blue}; the empty house's mean ${ea.mean.toFixed(1)} -> ${eb.mean.toFixed(1)}`);
  }
  await page.evaluate(() => RTS.actions.setCond(0));

  // cutawayFollowsSites: the house flattened under the cut (its men spared) drops out of the list
  h = await setup(); await page.evaluate(() => { RTS.G.cut = true; }); await page.waitForTimeout(100);
  const before = await list();
  const f = await page.evaluate(async h => {
    const U = await import('./js/rts/units.js'), S = await import('./js/rts/sites.js'), { WPN } = await import('./js/rts/config.js');
    RTS.actions.fight(); RTS.units.forEach(u => { u.hp = 1e9; });
    const [x0, z0, x1, z1] = h.box, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (let k = 0; k < 54; k++) { U.blast(cx + (k % 3 - 1) * 2.2, [.5, 2.5, 4, 5.5, 7, 8.5][k / 9 | 0], cz + ((k / 3 | 0) % 3 - 1) * 2.2, WPN.arty, 1, null, null); RTS.tick(1 / 30, 4); }
    for (let k = 0; k < 120; k++) RTS.tick(1 / 30, 3);
    const shelled = !!S.sites[h.si].dead; if (!shelled) S.retireDoors(h.si);   // the shelling is chance: if the house stands, it is lost the way the game loses one
    RTS.tick(1 / 30, 90);
    const B = await import('./js/rts/cutaway.js'); return { shelled, dead: !!S.sites[h.si].dead, men: RTS.units.filter(u => u.alive && S.siteAt(u.x, u.z) === h.si).length, list: B.cutList() };
  }, h);
  await page.evaluate(() => { RTS.G.cut = false; RTS.actions.edit(); });
  t.ok(before.join() === String(h.si) && f.dead && !f.list.includes(h.si), `cutawayFollowsSites: before ${before}; after (shelled down ${f.shelled}) dead ${f.dead}, ${f.men} men still in its footprint, list ${f.list}`);
};
