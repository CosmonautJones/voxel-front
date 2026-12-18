// Tactics, played: actions go through the rules and are played on the board; afterwards the board shows exactly what
// the rules hold. Then the same by hand: taps on units, squares and buttons.
module.exports = async (page, t) => {
  const shot = async n => { if (process.env.SHOT_DIR) { await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.SHOT_DIR}/${n}.png` }); } };
  const look = (x, y, d = 46) => page.evaluate(([x, y, d]) => { const c = TAC.board.centre(x, y); Object.assign(TAC.cam, { tx: c[0], gx: c[0], tz: c[1], gz: c[1], dist: d, gdist: d, yaw: -.3, gyaw: -.3, pitch: 1, gpitch: 1 }); TAC.wake(1); }, [x, y, d]);
  // what the board shows against what the rules hold
  const same = () => page.evaluate(() => {
    const a = TAC.view.units().map(u => [u.id, u.x, u.y, u.hp, u.done]).sort((p, q) => p[0] - q[0]);
    const b = TAC.state.units.map(u => [u.id, u.x, u.y, u.hp, u.done]).sort((p, q) => p[0] - q[0]);
    return JSON.stringify(a) === JSON.stringify(b) ? '' : JSON.stringify(a) + ' against ' + JSON.stringify(b);
  });

  // ── a tank fires on riflemen in a town
  let r = await page.evaluate(async () => {
    TAC.fast = 6;
    const R = TAC.rules, s = R.newGame(); s.units = []; let id = 1;
    const put = (type, team, x, y) => { s.units.push({ id: id++, type, team, x, y, hp: 100, done: false }); return id - 1; };
    const tank = put('tank', 0, 3, 1), foe = put('rifle', 1, 5, 0); put('tank', 0, 6, 1); put('tank', 0, 5, 2); put('rifle', 1, 15, 15); s.nextId = id;
    TAC.use(s, '2p');
    const b0 = TAC.board.blocksIn(5, 0), figs0 = TAC.view.units().find(u => u.id === foe).figures;
    const p = R.preview(s, s.units[0], 4, 0, 5, 0);
    await TAC.do({ a: 'move', id: tank, x: 4, y: 0, then: 'fire', tx: 5, ty: 0 });
    const v = TAC.view.units();
    return { b0, b1: TAC.board.blocksIn(5, 0), figs0, figs1: v.find(u => u.id === foe).figures, hp: TAC.state.units.find(u => u.id === foe).hp, want: p.left, tank: v.find(u => u.id === tank), busy: TAC.view.busy() };
  });
  t.eq(await same(), '', 'after a tank attack the board shows what the rules hold');
  t.eq(r.hp, r.want, 'the riflemen are left with what the preview said');
  t.ok(r.figs0 === 5 && r.figs1 === Math.ceil(r.hp / 20), `figures on the board fell from ${r.figs0} to ${r.figs1} for strength ${r.hp}`);
  t.ok(r.tank.x === 4 && r.tank.y === 0 && r.tank.done, 'the tank drove to its square and is done');
  t.ok(r.b1 < r.b0 && r.b1 > r.b0 * .6, `the shell knocked a hole in the town without felling it: ${r.b0} blocks to ${r.b1}`);
  t.eq(r.busy, false, 'nothing is still playing once the action resolves');
  await look(5, 0); await shot('tac-fight');

  // ── two more and the town comes down
  r = await page.evaluate(async () => {
    const s = TAC.state, before = TAC.board.blocksIn(5, 0);
    const tanks = s.units.filter(u => u.type === 'tank' && !u.done);
    await TAC.do({ a: 'move', id: tanks[0].id, x: 6, y: 0, then: 'fire', tx: 5, ty: 0 });
    const mid = { t: s.tiles[5].t, st: s.tiles[5].st };
    await TAC.do({ a: 'move', id: tanks[1].id, x: 5, y: 1, then: 'fire', tx: 5, ty: 0 });
    TAC.tick(1 / 30, 240);   // let the dust settle
    return { mid, t: s.tiles[5].t, owner: s.tiles[5].owner, left: TAC.board.blocksIn(5, 0), before, flags: TAC.view.flags().filter(f => f.x === 5 && f.y === 0).length };
  });
  t.ok(r.mid.t === 'town' && r.mid.st === 1, `after two hits the town still stands with 1 structure (${JSON.stringify(r.mid)})`);
  t.eq(r.t, 'rubble', 'after the third the square is rubble');
  t.eq(await same(), '', 'and the board still shows what the rules hold');
  t.eq(r.flags, 0, 'its flag is gone');
  await look(5, 0); await shot('tac-rubble');
  const all = await page.evaluate(() => TAC.board.blocksIn(6, 14));   // an untouched town, for scale
  t.ok(r.left < all * .4, `the town has come down: ${r.left} blocks left of about ${all}`);
};
module.exports.page = 'tactics.html';
module.exports.ready = 'TAC';
