// Tactics, a long run: the computer plays both sides through the real board, so every kind of event is played many
// times: rockets, howitzers, captures, towns coming down, units destroyed. Slow; not part of the usual run.
//   SOAK=400 node tests/run.js tac-soak     (the number of actions; a whole game is about 350)
module.exports = async (page, t) => {
  const n = +process.env.SOAK || 150;
  const r = await page.evaluate(async n => {
    TAC.newGame('2p'); TAC.fast = 40;
    const seen = {}; let i = 0, bad = '';
    for (; i < n && TAC.state.winner == null; i++) {
      const ev = await TAC.do(TAC.ai.nextAction(TAC.state));
      for (const e of ev) seen[e.e] = (seen[e.e] || 0) + 1;
      const a = JSON.stringify(TAC.view.units().map(u => [u.id, u.x, u.y, u.hp, u.done]).sort((p, q) => p[0] - q[0])), b = JSON.stringify(TAC.state.units.map(u => [u.id, u.x, u.y, u.hp, u.done]).sort((p, q) => p[0] - q[0]));
      if (a !== b) { bad = `after action ${i}: ${a} against ${b}`; break; }
      const fl = TAC.view.flags().length, bl = TAC.state.tiles.filter(q => q.t === 'town' || q.t === 'factory' || q.t === 'hq').length;
      if (fl !== bl) { bad = `after action ${i}: ${fl} flags for ${bl} buildings`; break; }
    }
    return { i, seen, bad, day: TAC.state.day, winner: TAC.state.winner, units: TAC.state.units.length, rubble: TAC.state.tiles.filter(q => q.t === 'rubble').length, info: TAC.info() };
  }, n);
  t.log(JSON.stringify(r));
  t.eq(r.bad, '', `the board showed what the rules held after each of ${r.i} actions`);
  t.ok(r.seen.move > 10 && r.seen.capture > 3 && r.seen.build > 3 && r.seen.turn > 3, `moves, captures, builds and turns were played (${JSON.stringify(r.seen)})`);
  if (process.env.SHOT_DIR) { await page.evaluate(() => { Object.assign(TAC.cam, { gx: 48, gz: 48, gdist: 118, gyaw: -.3, gpitch: 1 }); TAC.wake(3); }); await page.waitForTimeout(2500); await page.screenshot({ path: `${process.env.SHOT_DIR}/tac-soak.png` }); }
};
module.exports.page = 'tactics.html';
module.exports.ready = 'TAC';
