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

  // ── by hand: a new game against the computer, played with taps
  const ui = () => page.evaluate(() => ({ mode: TAC.ui.mode, sel: TAC.ui.sel, at: TAC.ui.at, locked: TAC.ui.locked, turn: TAC.state.turn, day: TAC.state.day, funds: TAC.state.funds.slice(),
    units: TAC.state.units.map(u => [u.id, u.team, u.type, u.x, u.y, u.done]), shown: TAC.view.units().map(u => [u.id, u.x, u.y]) }));
  const idle = (ms = 60000) => page.waitForFunction(() => !TAC.ui.locked && !TAC.view.busy(), null, { timeout: ms });
  const tap = async (x, y) => {   // a click on the unit or ground of a square
    const p = await page.evaluate(([x, y]) => { const s = TAC.board.stand(TAC.state, x, y); return TAC.toScreen(s[0], .4, s[1]); }, [x, y]);
    if (!(p[0] > 10 && p[0] < 1270 && p[1] > 70 && p[1] < 600)) throw new Error(`square (${x}, ${y}) is off the clear part of the screen at ${p}`);
    await page.mouse.click(p[0], p[1]); await page.waitForTimeout(120);
  };
  await page.evaluate(() => { TAC.newGame('ai'); TAC.fast = 8; });
  await look(3, 12, 62); await page.waitForTimeout(300);
  let s = await ui();
  const rifle = s.units.find(u => u[3] === 2 && u[4] === 13), other = s.units.find(u => u[3] === 1 && u[4] === 13);
  t.ok(rifle && other && s.turn === 0 && s.mode === 'idle', 'a new game: blue to move, two squads by the headquarters');

  await tap(2, 13); s = await ui();
  t.ok(s.mode === 'unit' && s.sel === rifle[0], `tapping a squad selects it (${s.mode}, ${s.sel})`);
  const tints = await page.evaluate(() => TAC.ui.tints());
  t.ok(tints.blue.includes(11 * 16 + 2) && !tints.blue.includes(9 * 16 + 2), 'the squares it can reach are tinted, and no further');
  await tap(2, 11); await idle(); s = await ui();
  t.ok(s.mode === 'moved' && s.at[0] === 2 && s.at[1] === 11, `tapping a square walks it there and offers its actions (${s.mode})`);
  t.ok(s.shown.find(u => u[0] === rifle[0])[2] === 11 && s.units.find(u => u[0] === rifle[0])[4] === 13, 'it stands there on the board but has not moved in the game yet');
  t.ok(await page.isVisible('#bWait') && !(await page.isVisible('#bFire')) && !(await page.isVisible('#bCapture')), 'Wait is offered; Fire and Capture are not');
  await shot('tac-moved');
  await page.click('#bWait'); await idle(); s = await ui();
  t.ok(s.units.find(u => u[0] === rifle[0])[4] === 11 && s.units.find(u => u[0] === rifle[0])[5] === true && s.mode === 'idle', 'Wait commits the move');
  await tap(2, 11); s = await ui();
  t.ok(s.mode !== 'unit' && s.mode !== 'moved', `a squad that has acted cannot be picked up again (${s.mode})`);

  // a tap while something is playing changes nothing
  await page.evaluate(() => { TAC.fast = .6; });
  await tap(1, 13); await tap(1, 11);
  const mid = await ui(); await tap(2, 13); await page.mouse.click(640, 300);
  await page.evaluate(() => { TAC.fast = 8; }); await idle(); s = await ui();
  t.ok(mid.locked, 'while the squad walks the board is locked');
  t.ok(s.mode === 'moved' && s.sel === other[0] && s.at[1] === 11, `taps during the walk were ignored (${s.mode}, ${s.sel}, ${s.at})`);
  await page.click('#bBack'); await idle(); s = await ui();
  t.ok(s.mode === 'unit' && s.shown.find(u => u[0] === other[0])[2] === 13, 'Back puts it where it was, still selected');
  await page.click('#bBack'); s = await ui(); t.eq(s.mode, 'idle', 'Back again lets go of it');

  // the factory
  await look(3, 13, 62); await page.waitForTimeout(300);
  await tap(3, 14);
  t.ok(await page.isVisible('#build'), 'tapping the empty factory opens the build sheet');
  t.ok(await page.evaluate(() => document.querySelector('#build [data-type=tank]').disabled && !document.querySelector('#build [data-type=rifle]').disabled), 'what cannot be paid for is greyed out');
  await shot('tac-build');
  await page.click('#build [data-type=rocket]'); await idle(); s = await ui();
  t.ok(s.units.some(u => u[2] === 'rocket' && u[3] === 3 && u[4] === 14 && u[5]) && s.funds[0] === 1000, `a rocket team stands on the factory and 3,000 is spent (${s.funds[0]})`);
  t.ok(!(await page.isVisible('#build')), 'the sheet closes');

  // end the turn: one squad has not moved, so it asks first; then the computer plays and hands back
  await page.click('#bEnd');
  t.ok(await page.isVisible('#ask'), 'End turn asks first when a squad has not moved');
  await page.click('#askYes');
  await page.waitForFunction(() => TAC.state.turn === 0 && TAC.state.day === 2 && !TAC.ui.locked && !TAC.view.busy(), null, { timeout: 100000 });
  s = await ui();
  t.ok(s.units.filter(u => u[1] === 1).some(u => !(u[3] === 13 && u[4] === 2) && !(u[3] === 14 && u[4] === 2)), 'the computer moved its squads');
  t.ok(s.units.filter(u => u[1] === 1).length === 3, 'and bought a unit');
  t.ok(s.funds[0] === 5000 && s.units.every(u => u[1] !== 0 || !u[5]), `blue is paid and its units are ready again (${s.funds[0]})`);
  t.eq(await same(), '', 'the board shows what the rules hold');
  await look(8, 8, 150); await shot('tac-day2');

  // ── by hand: Fire, the preview, Confirm
  const fight = await page.evaluate(() => {
    const R = TAC.rules, g = R.newGame(); g.units = []; let id = 1;
    const put = (type, team, x, y, hp = 100) => { g.units.push({ id: id++, type, team, x, y, hp, done: false }); return id - 1; };
    const tank = put('tank', 0, 3, 3), foe = put('rifle', 1, 5, 3); put('rifle', 0, 0, 15); put('rifle', 1, 15, 0); g.nextId = id;
    TAC.use(g, '2p'); TAC.fast = 8;
    return { tank, foe, want: R.preview(g, g.units[0], 4, 3, 5, 3) };
  });
  await look(4, 3, 50); await page.waitForTimeout(300);
  await tap(3, 3); await tap(4, 3); await idle(); s = await ui();
  t.ok(s.mode === 'moved' && await page.isVisible('#bFire') && !(await page.isVisible('#bConfirm')), 'beside an enemy, Fire is offered');
  await tap(5, 3); s = await ui();
  const card = await page.textContent('#card');
  t.ok(s.mode === 'aim' && await page.isVisible('#bConfirm') && /10 → 3/.test(card) && /scratch|→/.test(card), `tapping the target shows what the attack will do before anything happens ("${card}")`);
  t.ok(await page.evaluate(id => TAC.state.units.find(u => u.id === id).hp === 100, fight.foe), 'and nothing has happened yet');
  await shot('tac-preview');
  await tap(4, 3); s = await ui();
  t.ok(s.mode === 'moved' && !(await page.isVisible('#bConfirm')) && await page.isVisible('#bWait'), `tapping its own square takes the preview down again (${s.mode})`);
  await tap(5, 3); await page.click('#bConfirm'); await idle(); s = await ui();
  const after = await page.evaluate(f => [TAC.state.units.find(u => u.id === f.foe).hp, TAC.state.units.find(u => u.id === f.tank).hp], fight);
  t.ok(after[0] === fight.want.left && after[1] === fight.want.mine && s.mode === 'idle', `Confirm does exactly what the card said (${after} against ${fight.want.left}, ${fight.want.mine})`);

  // ── the computer's turn cannot be interfered with, and a new game can be started in the middle of it
  await page.evaluate(() => { TAC.newGame('ai'); TAC.fast = 1; });
  await look(8, 8, 150);
  await page.evaluate(() => { TAC.endTurn(); });
  await page.waitForFunction(() => TAC.G.thinking && TAC.view.busy(), null, { timeout: 30000 });
  const mid2 = await page.evaluate(() => JSON.stringify(TAC.state.units.filter(u => u.team === 0)));
  await page.mouse.click(400, 420); await page.mouse.click(500, 380);
  s = await ui();
  t.ok(s.locked && s.mode === 'idle' && await page.evaluate(m => JSON.stringify(TAC.state.units.filter(u => u.team === 0)) === m, mid2), 'taps during the computer\'s turn select and change nothing');
  t.ok(!(await page.isVisible('#bEnd')) && !(await page.isVisible('#bWait')), 'and no action button is offered');
  await page.click('#menuB'); await page.click('#mAI');
  t.ok(await page.isVisible('#ask'), 'New game asks before throwing away a game in progress');
  await page.click('#askYes');
  await page.waitForFunction(() => TAC.state.day === 1 && TAC.state.turn === 0 && TAC.state.units.length === 4 && !TAC.ui.locked && !TAC.view.busy() && !TAC.G.thinking, null, { timeout: 60000 });
  t.eq(await same(), '', 'a new game started during the computer\'s turn is set out cleanly');
  await page.evaluate(() => { TAC.fast = 8; }); await look(3, 12, 62); await page.waitForTimeout(400);
  await tap(2, 13); s = await ui();
  t.ok(s.mode === 'unit', `and can be played at once (${s.mode}, locked ${s.locked})`);
  t.ok(!(await page.isVisible('#end')) && !(await page.isVisible('#ask')), 'with no sheet left over from the old game');
};
module.exports.page = 'tactics.html';
module.exports.ready = 'TAC';
