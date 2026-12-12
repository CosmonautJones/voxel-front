# Voxel Front tests

In-browser tests that drive the real game in headless Chromium through Playwright.

    node tests/run.js attack autofill bases battle bodies buildings campaign commander conditions cover craters cutaway deaths difficulty dots engineers firefight fixes formation glass grenades gunfire hud levels longweek maneuver missions nav objectives occupy orders pathfix paths perf points production push review6 review7 routes sites skirmish skirmishwin smoke sniper spots squads stalemate suppress takecover tankwall traffic ui veterancy waves windows

The traffic checks follow every soldier through hedge gaps and a doorway. The levels checks cover both floors, recall and partial collapse. The HUD checks cover world labels, production, campaign layout and the controls sheet. The attack checks use real pointer clicks. Skirmish victory checks cover interruption, elimination, HQ destruction and the capture bar.

Each `tests/<name>.test.js` exports `async (page, t)`. `page` is a Playwright page with `index.html` loaded and
`window.RTS` ready. `t.ok(cond, msg)` and `t.eq(a, b, msg)` record results. The run exits non-zero on any failure or
page error.

- `THREE_DIR=/path/to/three/package` serves Three.js r160 from a local copy instead of the CDN, for offline runs.
- `RECORD=1 node tests/run.js perf` records `baseline.json`, the mean battle step time. Without it, `perf`
  checks the current code stays within 1.3× of that.
- On Windows, set `ANGLE_BACKEND=d3d11` for hardware WebGL. Set `CHROMIUM_PATH` to use a specific Chromium executable.
- `VERBOSE=1` echoes the page's console.

Software WebGL is slow: a full run takes about an hour.
