// Drawn paths: Ctrl-right dragging a selected squad draws its path, simplified into waypoints; a drag from empty
// ground still draws the selection box; a group follows the drawn line in file and fans out at its end
module.exports = async (page, t) => {
  const scr = async (x, z) => {
    const p = await page.evaluate(([x, z]) => RTS.toScreen(x, 0, z), [x, z]);
    if (!(p[0] > 330 && p[0] < 1260 && p[1] > 90 && p[1] < 640)) throw new Error(`(${x}, ${z}) is off the clear part of the screen at ${p}`);
    return p;
  };
  const drag = async (pts, draw = true) => {   // press at the first ground point, move through the rest, let go at the last
    const s = []; for (const [x, z] of pts) s.push(await scr(x, z));
    await page.mouse.move(s[0][0], s[0][1]); if (draw) await page.keyboard.down('Control');
    await page.mouse.down({button:draw?'right':'left'});
    for (let i = 1; i < s.length; i++) await page.mouse.move(s[i][0], s[i][1], { steps: 12 });
    await page.mouse.up({button:draw?'right':'left'});
    if (draw) await page.keyboard.up('Control'); await page.waitForTimeout(100);
  };
  const fresh = (squads) => page.evaluate(squads => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMap(2); A.clearSide(0); A.clearSide(1);
    for (const [x, z] of squads) RTS.place('rifle', 0, x, z);
    RTS.place('rifle', 1, 88, 86);
    Object.assign(RTS.cam, { tx: 16, gx: 16, tz: 38, gz: 38, dist: 56, gdist: 56, yaw: 0, gyaw: 0, pitch: .9, gpitch: .9 });
    return RTS.G.placements.filter(p => p.team === 0).map(p => p.grp);
  }, squads);

  // simplifyKeepsShape: an L of 60 samples, (8, 30) up to (8, 45) and across to (23, 45): its corner and its end
  const sk = await page.evaluate(async () => {
    const S = await import('./js/rts/select.js'), pts = [];
    for (let i = 0; i <= 30; i++) pts.push([8, 30 + i * .5]); for (let i = 1; i < 30; i++) pts.push([8 + i * .5, 45]);
    return S.simplify(pts);
  });
  t.ok(sk.length === 2 && Math.hypot(sk[0][0] - 8, sk[0][1] - 45) < 1.5 && Math.hypot(sk[1][0] - 22.5, sk[1][1] - 45) < .01, `simplifyKeepsShape: ${JSON.stringify(sk)}`);

  // dragDrawsPath: the squad at (8, 30) selected; a drag from it up and across adds 2 to 4 walkable points ending
  // within 1 m of where the drag let go
  let g = await fresh([[8, 30]]); await page.evaluate(g => { RTS.ui.sel = g; }, g[0]); await page.waitForTimeout(400);
  await drag([[8, 30], [8, 37], [8, 44], [14, 44], [20, 44]]);
  const d = await page.evaluate(async g => { const N = await import('./js/rts/nav.js'), r = RTS.actions.placementOf(g).route || []; return { r, walk: r.map(p => N.canWalk(p[0], p[1])), sel: RTS.ui.group, msg: document.getElementById('msg').textContent }; }, g[0]);
  t.ok(d.r.length >= 2 && d.r.length <= 4 && Math.hypot(d.r.at(-1)[0] - 20, d.r.at(-1)[1] - 44) < 1 && d.walk.every(Boolean), `dragDrawsPath: ${JSON.stringify(d.r.map(p => p.map(v => +v.toFixed(1))))} walkable ${d.walk}; still selected ${JSON.stringify(d.sel)}`);

  // dragFromGroundSelects: a drag on empty ground round the squad still selects it with the box
  await page.evaluate(() => { RTS.ui.sel = null; }); await drag([[4, 26], [12, 34]],false);
  const bs = await page.evaluate(() => RTS.ui.group);
  t.ok(bs.length === 1 && bs[0] === g[0], `dragFromGroundSelects: the box selected ${JSON.stringify(bs)}`);

  // groupDrawnPath: three squads at (8, 24), (8, 30), (8, 36), all selected; a path from the middle one up to (8, 50)
  // and across to (22, 50): they share the points before the last, rank 0..2, and their last points fan out 4 m apart
  g = await fresh([[8, 24], [8, 30], [8, 36]]); await page.evaluate(g => { RTS.ui.group = g; }, g); await page.waitForTimeout(400);
  await drag([[8, 30], [8, 40], [8, 50], [15, 50], [22, 50]]);
  const gp = await page.evaluate(g => g.map(k => { const p = RTS.actions.placementOf(k); return { r: p.route || [], rank: p.rank }; }), g);
  const mids = gp.map(o => JSON.stringify(o.r.slice(0, -1))), lasts = gp.map(o => o.r.at(-1)).filter(Boolean).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const gaps = lasts.slice(1).map((p, i) => Math.hypot(p[0] - lasts[i][0], p[1] - lasts[i][1]));
  t.ok(gp[0].r.length >= 2 && mids.every(m => m === mids[0]) && gp.map(o => o.rank).sort().join() === '0,1,2' && gaps.length === 2 && gaps.every(v => Math.abs(v - 4) < .3),
    `groupDrawnPath: routes ${JSON.stringify(gp.map(o => o.r.map(p => p.map(v => +v.toFixed(1)))))}, ranks ${gp.map(o => o.rank)}, last gaps ${gaps.map(v => v.toFixed(2))}`);

  // dragOffBoard: a drag from the squad off the west edge of the board: no error, no point off the board
  g = await fresh([[8, 30]]); await page.evaluate(g => { RTS.ui.sel = g; window.__err = null; addEventListener('error', e => { window.__err = e.message; }); }, g[0]); await page.waitForTimeout(400);
  const s0 = await scr(8, 30), off = await page.evaluate(() => RTS.toScreen(-12, 0, 30));
  await page.mouse.move(s0[0], s0[1]); await page.keyboard.down('Control'); await page.mouse.down({button:'right'}); await page.mouse.move(off[0], off[1], { steps: 15 }); await page.mouse.up({button:'right'}); await page.keyboard.up('Control'); await page.waitForTimeout(100);
  const ob = await page.evaluate(g => ({ r: RTS.actions.placementOf(g).route || [], err: window.__err }), g[0]);
  t.ok(!ob.err && ob.r.every(([x, z]) => x >= 0 && x <= 96 && z >= 0 && z <= 96), `dragOffBoard: route ${JSON.stringify(ob.r)}, error ${ob.err}`);
};
