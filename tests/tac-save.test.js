// Tactics: closing the page loses nothing. The game is kept after every action; a fallen town is rubble again on the
// rebuilt board; a save that cannot be read starts a fresh game; a game left on red's turn carries on from there.
module.exports = async (page, t) => {
  const again = async () => { await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => window.TAC, null, { timeout: 120000 }); };
  const idle = (ms = 100000) => page.waitForFunction(() => !TAC.ui.locked && !TAC.view.busy(), null, { timeout: ms });

  // a first visit: the menu, with nothing to continue
  t.ok(await page.isVisible('#menu') && !(await page.isVisible('#mResume')), 'a first visit opens on the menu with no game to continue');
  await page.click('#mAI');
  t.ok(!(await page.isVisible('#menu')) && await page.evaluate(() => TAC.state.day === 1 && TAC.G.mode === 'ai'), 'New game against the computer starts one');

  // shell a town down, then come back
  const before = await page.evaluate(async () => {
    TAC.fast = 8;
    const s = TAC.rules.newGame(); s.tiles[5].st = 1; const id = s.nextId++; s.units.push({ id, type: 'tank', team: 0, x: 4, y: 0, hp: 100, done: false });
    TAC.use(s, '2p');
    await TAC.do({ a: 'move', id, x: 4, y: 0, then: 'fire', tx: 5, ty: 0 });
    return JSON.stringify(TAC.state);
  });
  await again();
  let r = await page.evaluate(() => ({ s: JSON.stringify(TAC.state), mode: TAC.G.mode, t: TAC.state.tiles[5].t, heap: TAC.board.blocksIn(5, 0), town: TAC.board.blocksIn(6, 14), flags: TAC.view.flags().length,
    same: JSON.stringify(TAC.view.units().map(u => [u.id, u.x, u.y, u.hp]).sort()) === JSON.stringify(TAC.state.units.map(u => [u.id, u.x, u.y, u.hp]).sort()) }));
  t.ok(await page.isVisible('#mResume'), 'coming back, the menu offers to continue');
  t.eq(r.s, before, 'the game is exactly as it was left');
  t.eq(r.mode, '2p', 'and still for two players');
  t.ok(r.t === 'rubble' && r.heap > 50 && r.heap < r.town * .4, `the fallen town is built as rubble: ${r.heap} blocks against a town's ${r.town}`);
  t.eq(r.flags, 19, 'with no flag on it');
  t.ok(r.same, 'and the units stand where the game has them');
  await page.click('#mResume');
  t.ok(!(await page.isVisible('#menu')), 'Continue goes back to the board');
  if (process.env.SHOT_DIR) { await page.evaluate(() => { const c = TAC.board.centre(5, 1); Object.assign(TAC.cam, { tx: c[0], gx: c[0], tz: c[1], gz: c[1], dist: 46, gdist: 46 }); TAC.wake(1); }); await page.waitForTimeout(600); await page.screenshot({ path: `${process.env.SHOT_DIR}/tac-saved-rubble.png` }); }

  // a save that cannot be read
  await page.evaluate(() => localStorage.setItem('voxtac', '{"v":1,"mode":"ai","state":{"oops":1}}'));
  await again();
  r = await page.evaluate(() => ({ day: TAC.state.day, n: TAC.state.units.length, funds: TAC.state.funds }));
  t.ok(r.day === 1 && r.n === 4 && r.funds[0] === 4000 && !(await page.isVisible('#mResume')), 'a damaged save gives a fresh game and nothing to continue');

  // left while red was to move
  await page.evaluate(() => { const s = TAC.rules.newGame(); TAC.rules.apply(s, { a: 'end' }); localStorage.setItem('voxtac', JSON.stringify({ v: 1, mode: 'ai', state: s })); });
  await again();
  t.ok(await page.evaluate(() => TAC.state.turn === 1), 'a game left on red\'s turn comes back on red\'s turn');
  await page.evaluate(() => { TAC.fast = 8; }); await page.click('#mResume');
  await page.waitForFunction(() => TAC.state.turn === 0 && TAC.state.day === 2 && !TAC.ui.locked && !TAC.view.busy(), null, { timeout: 100000 });
  t.ok(true, 'and the computer finishes its turn once it is continued');
  await again();
  t.ok(await page.evaluate(() => TAC.state.turn === 0 && TAC.state.day === 2), 'which is kept too');
};
module.exports.page = 'tactics.html';
module.exports.ready = 'TAC';
