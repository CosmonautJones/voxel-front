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

    // cheap: 900 men on the grand boards' 112 × 112 grid
    const NB = 112, big = new Float32Array(NB * NB * 2), men = [];
    for (let k = 0; k < 900; k++) men.push({ x: 10 + (k % 30) * 6.5, z: (k < 450 ? 60 : 150) + ((k / 30 | 0) % 15) * 1.5, team: k < 450 ? 0 : 1, alive: true });
    for (let k = 0; k < 20; k++) F.measureField(men, NB, C, big);
    const t0 = performance.now(); for (let k = 0; k < 50; k++) F.measureField(men, NB, C, big);
    const ms = (performance.now() - t0) / 50;
    return { between, bulge, island, last, empty, ms };
  });
  const b = m.between;
  t.ok(b.cross >= 36 && b.cross <= 44 && b.blue > 0 && b.red < 0 && b.behindBlue === 1 && b.behindRed === -1, `betweenArmies: the line crosses midway, each side's ground behind it: ${JSON.stringify(b)}`);
  t.ok(b.nearMid === 1 && b.nearFar < 1, `betweenArmies: drawn full strength between the armies, fading far from both: ${JSON.stringify(b)}`);
  t.ok(m.bulge.mid - m.bulge.flank >= 6, `bulgeShows: the line bends forward where blue pushed: ${JSON.stringify(m.bulge)}`);
  t.ok(m.island.atLone < 0 && m.island.counted === 30, `noStragglerIsland: a lone man deep in red ground draws no blue round him: ${JSON.stringify(m.island)}`);
  t.ok(m.last.atHim < 0 && m.last.deadCorner > 0, `lastManHasGround: red's last man still holds ground; the dead count for nothing: ${JSON.stringify(m.last)}`);
  t.ok(!m.empty.nan && m.empty.near === 0, `nobody: an empty board draws nothing: ${JSON.stringify(m.empty)}`);
  t.ok(m.ms < 1, `cheap: one measurement of 900 men on a 112 × 112 grid takes ${m.ms.toFixed(3)} ms (under 1)`);
};
