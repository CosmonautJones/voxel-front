// Tactics: the page loads and the board is built as the map says: buildings on the building squares, open ground
// elsewhere, and a point in the middle of every square is read back as that square.
module.exports = async (page, t) => {
  const r = await page.evaluate(() => {
    const { state, board } = TAC, N = 16, out = { towns: [], open: [], wrong: [], n: state.tiles.length };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const q = state.tiles[y * N + x], b = board.blocksIn(x, y), c = board.centre(x, y), s = board.squareAt(c[0], c[1]);
      if (!s || s[0] !== x || s[1] !== y) out.wrong.push([x, y]);
      if (q.t === 'town' || q.t === 'factory' || q.t === 'hq') out.towns.push(b);
      if (q.t === 'plain' || q.t === 'road' || q.t === 'river') out.open.push(b);
    }
    out.off = [board.squareAt(-1, 5), board.squareAt(5, 97)];
    out.stand = [board.stand(state, 5, 0), board.centre(5, 0), board.stand(state, 0, 0), board.centre(0, 0)];
    return out;
  });
  t.eq(r.n, 256, 'the game has 256 squares');
  t.eq(r.towns.length, 20, 'twenty buildings');
  t.ok(Math.min(...r.towns) > 1500, `every building is built: the smallest has ${Math.min(...r.towns)} blocks`);
  t.ok(Math.max(...r.open) < 50, `open ground is open: at most ${Math.max(...r.open)} blocks on a square`);
  t.eq(r.wrong.length, 0, 'the middle of every square reads back as that square');
  t.ok(r.off[0] === null && r.off[1] === null, 'off the board is no square');
  t.ok(r.stand[0][1] > r.stand[1][1] + 1 && r.stand[0][0] === r.stand[1][0], `a unit in a town stands in the yard south of it (${r.stand[0]} against ${r.stand[1]})`);
  t.ok(r.stand[2][0] === r.stand[3][0] && r.stand[2][1] === r.stand[3][1], 'and in the middle of open ground');
  await page.waitForTimeout(800);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/tac-boot.png` });
};
module.exports.page = 'tactics.html';
module.exports.ready = 'TAC';
