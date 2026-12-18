// Tactics on a phone: an upright 390 × 844 screen with touch. Everything is done with taps; buttons are big enough to
// hit; a drag moves the board and is not a tap; turning the phone keeps it playable.
module.exports = async (page, t) => {
  const cdp = await page.context().newCDPSession(page);
  const idle = (ms = 100000) => page.waitForFunction(() => !TAC.ui.locked && !TAC.view.busy(), null, { timeout: ms });
  const ui = () => page.evaluate(() => ({ mode: TAC.ui.mode, sel: TAC.ui.sel, at: TAC.ui.at, cam: [TAC.cam.gx, TAC.cam.gz], units: TAC.state.units.map(u => [u.id, u.team, u.x, u.y, u.done]), w: innerWidth, h: innerHeight }));
  const look = (x, y, d) => page.evaluate(([x, y, d]) => { const c = TAC.board.centre(x, y); Object.assign(TAC.cam, { tx: c[0], gx: c[0], tz: c[1], gz: c[1], dist: d, gdist: d, yaw: -.3, gyaw: -.3, pitch: 1, gpitch: 1 }); TAC.wake(1); }, [x, y, d]);
  const at = (x, y) => page.evaluate(([x, y]) => { const s = TAC.board.stand(TAC.state, x, y); return TAC.toScreen(s[0], .4, s[1]); }, [x, y]);
  const tap = async (x, y) => { const p = await at(x, y), v = page.viewportSize(); if (!(p[0] > 8 && p[0] < v.width - 8 && p[1] > 70 && p[1] < v.height - (v.height > v.width ? 150 : 80))) throw new Error(`square (${x}, ${y}) is off the clear part of the screen at ${p}`); await page.touchscreen.tap(p[0], p[1]); await page.waitForTimeout(150); };
  // every button on screen: big enough for a thumb, and wholly on the screen
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.offsetParent && !b.closest('[hidden]')).map(b => { const r = b.getBoundingClientRect(); return { id: b.id || b.dataset.type || b.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), in: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + .5 && r.bottom <= innerHeight + .5 }; }));
  const check = async where => { const b = await buttons(), small = b.filter(q => q.w < 44 || q.h < 44), out = b.filter(q => !q.in); t.ok(b.length > 0 && !small.length && !out.length, `${where}: ${b.length} buttons, all at least 44 px and on the screen${small.length || out.length ? ' — but ' + JSON.stringify(small.concat(out)) : ''}`); };

  t.ok(await page.evaluate(() => matchMedia('(pointer:coarse)').matches), 'the page sees a touch screen');
  await check('the menu');
  await page.tap('#mAI'); await page.evaluate(() => { TAC.fast = 8; });
  await look(2, 12, 90); await page.waitForTimeout(400);
  await check('the board');
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/tac-phone.png` });

  let s = await ui(); const rifle = s.units.find(u => u[2] === 2 && u[3] === 13);
  await tap(2, 13); s = await ui();
  t.ok(s.mode === 'unit' && s.sel === rifle[0], `a tap on a squad selects it (${s.mode})`);
  await tap(2, 11); await idle(); s = await ui();
  t.ok(s.mode === 'moved' && s.at[1] === 11, `a tap on a blue square walks it there (${s.mode})`);
  await check('the action bar');
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/tac-phone-moved.png` });
  await page.tap('#bWait'); await idle(); s = await ui();
  t.ok(s.units.find(u => u[0] === rifle[0])[3] === 11 && s.mode === 'idle', 'Wait commits it');

  // one finger dragged across the board moves the board and selects nothing
  const p = await at(1, 13), drag = async (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  await drag('touchStart', p[0], p[1]); for (let i = 1; i <= 8; i++) await drag('touchMove', p[0] + i * 12, p[1] - i * 6); await drag('touchEnd');
  await page.waitForTimeout(200); const d = await ui();
  t.ok(Math.hypot(d.cam[0] - s.cam[0], d.cam[1] - s.cam[1]) > 3, `a drag moves the board (${Math.hypot(d.cam[0] - s.cam[0], d.cam[1] - s.cam[1]).toFixed(1)} m)`);
  t.eq(d.mode, 'idle', 'and is not taken for a tap');

  // the factory sheet fits an upright phone
  await look(2, 12, 90); await page.waitForTimeout(300);
  const f0 = await page.evaluate(() => [TAC.state.funds[0], TAC.state.units.length]);
  await tap(3, 14); await page.waitForTimeout(400);
  t.ok(await page.isVisible('#build'), 'a tap on the factory opens the build sheet');
  t.ok(await page.evaluate(f => TAC.state.funds[0] === f[0] && TAC.state.units.length === f[1], f0), 'and the same tap buys nothing through it');
  await check('the build sheet');
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/tac-phone-build.png` });
  await page.tap('#build [data-type=rifle]'); await idle();
  t.ok(await page.evaluate(() => TAC.state.units.some(u => u.x === 3 && u.y === 14 && u.type === 'rifle')), 'a tap on a card builds it');

  // turn the phone on its side
  await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(500);
  await look(2, 12, 60); await page.waitForTimeout(300);
  await check('on its side');
  const other = (await ui()).units.find(u => u[2] === 1 && u[3] === 13);
  await tap(1, 13); s = await ui();
  t.ok(s.mode === 'unit' && s.sel === other[0] && s.w === 844, `on its side a tap still lands on the right square (${s.mode}, ${s.sel})`);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/tac-phone-side.png` });
  await page.tap('#bBack');

  // and upright again: end the turn, the computer plays, the board comes back
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(400);
  await page.tap('#bEnd'); if (await page.isVisible('#ask')) { await check('the question'); await page.tap('#askYes'); }
  await page.waitForFunction(() => TAC.state.turn === 0 && TAC.state.day === 2 && !TAC.ui.locked && !TAC.view.busy(), null, { timeout: 100000 });
  t.ok(true, 'End turn: the computer plays and hands the board back on day 2');
};
module.exports.page = 'tactics.html';
module.exports.ready = 'TAC';
module.exports.mobile = true;
