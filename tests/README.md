# Voxel Front tests

In-browser tests that drive the real game in headless Chromium through Playwright.

    node tests/run.js armor attack autofill bases battle bluffs bodies buildings campaign clash commander conditions contact cover craters crownfall cursors cutaway deaths debris difficulty dots emplacements engineers fallpose fieldcache fieldcost firefight fixes formation formationflow forts front frontline frontlines glass glow grand graphics grenades gunfire highlights hud initiative landing levels longweek maneuver missions mix mobile mouse nav newbattle objectives occupy orders overpass pace pathfix paths perf points production push records review6 review7 routes shelter sites skirmish skirmishwin smoke sniper spots squads stairs stalemate sunspire suppress surf takecover tankwall title traces traffic ui veterancy wavecards waves windows

To run them several at a time, use `tests/par.js`:

    node tests/par.js              # every test, three at a time, perf alone at the end
    node tests/par.js --quick      # 21 tests on fights, deaths, orders, squads, the front line and the HUD
    node tests/par.js --jobs 2 deaths smoke

It starts the longest tests first, using the times in `durations.json`; `--record` rewrites those from the run.
Record them from a run of one at a time, as tests running side by side take longer. On a 4-core machine with
software WebGL the whole suite took 31 minutes three at a time, against 102 minutes one at a time. `perf` waits
for the rest and runs alone, because it measures speed.

Clicks and taps wait up to 120 s for the page to draw steady frames (`STEP_MS` changes it): with software WebGL a
big map can take seconds a frame.

The traffic checks follow every soldier through hedge gaps and a doorway. The levels checks cover both floors, recall and partial collapse. The HUD checks cover world labels, production, campaign layout and the controls sheet. The attack checks use real pointer clicks. Skirmish victory checks cover interruption, elimination, HQ destruction and the capture bar.

Each `tests/<name>.test.js` exports `async (page, t)`. `page` is a Playwright page with `index.html` loaded and
`window.RTS` ready. `t.ok(cond, msg)` and `t.eq(a, b, msg)` record results. The run exits non-zero on any failure or
page error.

- `THREE_DIR=/path/to/three/package` serves Three.js r160 from a local copy instead of the CDN, for offline runs.
- `RECORD=1 node tests/run.js perf` records `baseline.json`: the mean battle step time, and the time of a fixed
  calibration loop (about 10 ms) run in the same page. It measures three times and keeps the median. Without it, `perf` scales the recorded step by this machine's calibration time
  and checks the current code stays within 1.3× of that, so a slower machine does not fail it. `PERF_CPU_SLOW=2`
  throttles the page's CPU to check that: at 2× the step and the calibration both doubled and the check still passed.
- On Windows, set `ANGLE_BACKEND=d3d11` for hardware WebGL. Set `CHROMIUM_PATH` to use a specific Chromium executable.
- `VERBOSE=1` echoes the page's console.

Software WebGL is slow: a full run takes about two hours.

On a 4-core machine with software WebGL (SwiftShader), the big maps draw at about one frame every 1 to 5 seconds.
Crownfall alone has about 805,000 blocks. Nine checks then fail on time, not on game logic:

- Clicks and taps wait for the button to hold still across animation frames and run past their timeouts: crownfall,
  frontlines, sunspire, graphics, landing, levels, mobile.
- `title` waits for 4.3 s of game time.
- `mix` measures the stereo signal in real time.

Run those on a GPU (`ANGLE_BACKEND=d3d11` on Windows) or a fast machine.
