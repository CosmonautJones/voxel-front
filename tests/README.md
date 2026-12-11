# Voxel Front tests

In-browser tests that drive the real game in headless Chromium through Playwright.

    node tests/run.js autofill bases battle buildings campaign commander conditions cover craters cutaway difficulty dots engineers fixes formation glass longweek missions nav objectives occupy orders pathfix paths perf points production push review6 routes sites skirmish smoke sniper spots stalemate suppress tankwall ui veterancy waves windows

Each `tests/<name>.test.js` exports `async (page, t)`. `page` is a Playwright page with `index.html` loaded and
`window.RTS` ready. `t.ok(cond, msg)` and `t.eq(a, b, msg)` record results. The run exits non-zero on any failure or
page error.

- `THREE_DIR=/path/to/three/package` serves Three.js r160 from a local copy instead of the CDN, for offline runs.
- `RECORD=1 node tests/run.js perf` records `baseline.json`, the mean battle step time. Without it, `perf`
  checks the current code stays within 1.3× of that.
- `VERBOSE=1` echoes the page's console.

Software WebGL is slow: a full run takes about an hour.
