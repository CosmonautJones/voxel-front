# Voxel Front tests

In-browser tests that drive the real game in headless Chromium through Playwright.

    node tests/run.js glass nav cover sites routes push occupy ui autofill buildings windows craters sniper formation fixes battle perf

Each `tests/<name>.test.js` exports `async (page, t)`. `page` is a Playwright page with `index.html` loaded and
`window.RTS` ready. `t.ok(cond, msg)` and `t.eq(a, b, msg)` record results. The run exits non-zero on any failure or
page error.

- `THREE_DIR=/path/to/three/package` serves Three.js r160 from a local copy instead of the CDN, for offline runs.
- `RECORD=1 node tests/run.js perf` records `baseline.json`, the mean battle step time. Without it, `perf`
  checks the current code stays within 1.3× of that.
- `VERBOSE=1` echoes the page's console.

Software WebGL is slow: a full run takes about forty minutes.

## Voxel Front: Tactics

The rules, the computer opponent and saving have no three.js and no page in them, and are tested under Node in a
second or two:

    node --test "tests/tac/*.test.mjs"

The board, the playing of actions, the interface, saving across a reload and a phone-sized touch screen are tested in
the browser by the same runner, which opens `tactics.html` for them (a test module names its page with
`module.exports.page`, the global that says it is ready with `module.exports.ready`, and asks for a 390 × 844 touch
screen with `module.exports.mobile = true`):

    node tests/run.js tac-boot tac-play tac-save tac-touch

`SHOT_DIR=/some/dir` saves screenshots along the way. On software WebGL the four take about ten minutes.
