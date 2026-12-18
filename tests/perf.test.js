// recordBaseline / withinBaseline: mean time of one battle step over a seeded battle on each map, measured against a
// fixed calibration loop timed in the same page, so a slower or faster machine moves both and the ratio holds.
// PERF_CPU_SLOW=n throttles the page's CPU n times over (Chrome DevTools) to check that it does.
const fs = require('fs'), path = require('path'), FILE = path.join(__dirname, 'baseline.json');
// nearest-foe search over 400 men, 32 times (about 10 ms, so the browser's 0.1 ms timer step is 1% of it): the shape
// of the work a battle step does. Best of seven runs.
const calibrate = page => page.evaluate(() => {
  const os = []; for (let i = 0; i < 400; i++) os.push({ x: i * 7 % 97, z: i * 13 % 89, t: i & 1 });
  let best = 1e9, acc = 0;
  for (let r = 0; r < 7; r++) {
    const t0 = performance.now();
    for (let k = 0; k < 32; k++) for (const a of os) { let md = 1e9; for (const b of os) { if (a.t === b.t) continue; const d = (a.x - b.x) ** 2 + (a.z - b.z) ** 2; if (d < md) md = d; } acc += Math.sqrt(md); }
    best = Math.min(best, performance.now() - t0);
  }
  return acc > 0 ? best : 0;
});
module.exports = async (page, t) => {
  if (+process.env.PERF_CPU_SLOW > 1) { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +process.env.PERF_CPU_SLOW }); }
  // one measurement: the mean step over the three maps, and the calibration loop's best time around it
  const measure = async () => {
    const per = [];
    let calib = await calibrate(page);
    for (let m = 0; m < 3; m++) {
      const ms = await page.evaluate(async (m) => {
        let s = 1234567 + m; Math.random = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
        const A = RTS.actions; if (A.phase() !== 'setup') A.edit();
        A.clearSide(0); A.clearSide(1); A.setMap(m); A.clearSide(0); A.clearSide(1);
        RTS.autofill(0); RTS.autofill(1); A.fight(); RTS.G.battleMs = 0; RTS.G.battleN = 0;
        for (let i = 0; i < 15; i++) { RTS.tick(1 / 30, 30); await new Promise(r => setTimeout(r, 0)); if (A.phase() !== 'battle') break; }
        return RTS.G.battleMs / Math.max(1, RTS.G.battleN);
      }, m);
      per.push(ms); t.log(`map ${m}: ${ms.toFixed(3)} ms per battle step`);
    }
    calib = Math.min(calib, await calibrate(page));
    const mean = per.reduce((a, b) => a + b) / per.length;
    t.log(`calibration loop: ${calib.toFixed(3)} ms; a step is ${(mean / calib).toFixed(3)} of it`);
    return { mean, per, calib };
  };
  if (process.env.RECORD) {   // the median of three, so one noisy moment does not set the bar
    const runs = [await measure(), await measure(), await measure()].sort((a, b) => a.mean / a.calib - b.mean / b.calib), r = runs[1];
    fs.writeFileSync(FILE, JSON.stringify({ stepBattleMs: +r.mean.toFixed(4), perMap: r.per.map(v => +v.toFixed(4)), calibMs: +r.calib.toFixed(4) }, null, 2) + '\n');
    t.ok(true, `recorded baseline ${r.mean.toFixed(3)} ms against calibration ${r.calib.toFixed(3)} ms (ratios ${runs.map(q => (q.mean / q.calib).toFixed(3)).join(', ')})`); return;
  }
  const { mean, calib } = await measure();
  const B = JSON.parse(fs.readFileSync(FILE, 'utf8')), base = B.stepBattleMs * calib / B.calibMs;   // the baseline step, scaled to this machine
  t.ok(calib > 0 && mean <= base * 1.3, `mean step ${mean.toFixed(3)} ms within 1.3× baseline ${base.toFixed(3)} ms (${B.stepBattleMs} ms on the recording machine, scaled by calibration ${calib.toFixed(3)}/${B.calibMs} ms)`);
  // skirmishWithinBaseline: both bases, five points and the red commander, three minutes in (red has built and bought)
  const sk = await page.evaluate(async () => {
    const A = RTS.actions; if (A.phase() !== 'setup') A.edit(); A.setMode(1); A.setMap(0); A.fight();
    // If a new victory condition ends this match early, measure its final active interval.
    for (let i = 0; i < 15; i++) {
      RTS.G.battleMs = 0; RTS.G.battleN = 0;
      RTS.tick(1 / 30, 300);
      if (RTS.G.endT || A.phase() !== 'battle') break;
      await new Promise(r => setTimeout(r, 0));
    }
    if (!RTS.G.endT && A.phase() === 'battle') {
      RTS.G.battleMs = 0; RTS.G.battleN = 0;
      for (let i = 0; i < 15; i++) { RTS.tick(1 / 30, 30); await new Promise(r => setTimeout(r, 0)); if (A.phase() !== 'battle') break; }
    }
    const ms = RTS.G.battleMs / Math.max(1, RTS.G.battleN), n = RTS.units.filter(u => u.alive).length;
    A.edit(); A.setMode(0); return [ms, n];
  });
  t.ok(sk[0] > 0 && sk[0] <= base * 1.3, `skirmishWithinBaseline: ${sk[0].toFixed(3)} ms a step with ${sk[1]} men, within 1.3× baseline ${base.toFixed(3)} ms`);
};
