// Runs Voxel Front's tests several at a time: node tests/par.js [--jobs N] [--record] [--quick] [<name> ...]
// With no names it runs every tests/*.test.js. Each test runs in its own `node tests/run.js <name>`, longest first
// (by tests/durations.json), so the slow ones start early and the short ones fill the gaps. perf measures speed, so it
// waits until every other test has finished and runs alone. --record writes each test's time to durations.json;
// --quick runs only the QUICK set below. Output is printed a test at a time, as each one finishes.
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const DIR = __dirname, DUR = path.join(DIR, 'durations.json');
// a quick check after a change: fights, deaths, orders, squads and the HUD, without the big maps
const QUICK = ['armor', 'attack', 'contact', 'cover', 'deaths', 'fallpose', 'firefight', 'frontline', 'glow', 'grenades', 'gunfire',
  'hud', 'maneuver', 'orders', 'routes', 'smoke', 'squads', 'suppress', 'takecover', 'traces', 'perf'];

const args = process.argv.slice(2), flag = f => { const i = args.indexOf(f); if (i < 0) return false; args.splice(i, 1); return true; };
const jobsAt = args.indexOf('--jobs'); let jobs = Math.max(1, Math.min(3, os.cpus().length - 1));
if (jobsAt >= 0) { jobs = Math.max(1, +args[jobsAt + 1] || 1); args.splice(jobsAt, 2); }
const record = flag('--record'), quick = flag('--quick');
const all = fs.readdirSync(DIR).filter(f => f.endsWith('.test.js') && !f.startsWith('zz')).map(f => f.slice(0, -8)).sort();
let names = args.length ? args : quick ? QUICK.filter(n => all.includes(n)) : all;
const missing = names.filter(n => !fs.existsSync(path.join(DIR, n + '.test.js'))); if (missing.length) { console.log('no such test: ' + missing.join(' ')); process.exit(2); }
const dur = fs.existsSync(DUR) ? JSON.parse(fs.readFileSync(DUR, 'utf8')) : {};
const solo = names.filter(n => n === 'perf'); names = names.filter(n => n !== 'perf').sort((a, b) => (dur[b] ?? 60) - (dur[a] ?? 60));

let passes = 0, fails = 0; const failed = [], took = {}, T0 = Date.now();
function run(name) {
  return new Promise(done => {
    const t0 = Date.now(), out = [];
    const p = spawn(process.execPath, [path.join(DIR, 'run.js'), name], { env: process.env });
    p.stdout.on('data', d => out.push(d)); p.stderr.on('data', d => out.push(d));
    p.on('close', code => {
      const text = Buffer.concat(out).toString(), m = text.match(/(\d+) passed, (\d+) failed\s*$/);
      const s = (Date.now() - t0) / 1000; took[name] = +s.toFixed(1);
      const ok = m ? +m[1] : 0, bad = m ? +m[2] : 1; passes += ok; fails += bad;
      if (bad || code) failed.push(name);
      process.stdout.write(text.replace(/\n*\d+ passed, \d+ failed\s*$/, '\n') + `-- ${name}: ${ok} passed, ${bad} failed in ${s.toFixed(0)} s\n`);
      done();
    });
  });
}
(async () => {
  const queue = [...names];
  await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => { while (queue.length) await run(queue.shift()); }));
  for (const n of solo) await run(n);
  if (record) fs.writeFileSync(DUR, JSON.stringify(Object.fromEntries(Object.entries({ ...dur, ...took }).sort()), null, 1) + '\n');
  console.log(`\n${passes} passed, ${fails} failed in ${((Date.now() - T0) / 60000).toFixed(1)} min with ${jobs} at a time` + (failed.length ? `\nfailed: ${failed.join(' ')}` : ''));
  process.exit(fails ? 1 : 0);
})();
