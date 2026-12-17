# Round 8 handoff (updated 2026-12-17)

**Superseded.** The 2026-12-12 version of this note listed Tasks 9, 9b and 6, HUD Tasks 4–6 and the v0.8.0 release as
open. All of them shipped in "Round eight: skirmish victories, attack orders, cover poses and war table HUD (v0.8.0)"
(`8a8c0bf`). Branch `round-8` has since moved on to **Voxel Front 0.14.0** (`7b0b940`).

0.9–0.14 added:

- Beachhead and Heartland;
- the Grand battlefields and Street Clash;
- Operation Breakwater;
- the Frontlines wave operations (see `docs/frontlines.md`);
- the Crownfall sieges;
- Sunspire.

Nothing from the old next-steps list is left. The Task 9b drafts were removed: `tests/skirmishwin.test.js` is the real
test now, and the patch script would overwrite the shipped skirmish code. The two plan ledgers are kept here as
history only.

## Health pass on 0.14.0 (2026-12-17)

Full suite, all 86 test files, run alone: **590 passed, 10 failed**. The ten failures are all this machine's speed, not
game logic. The machine has 4 cores and uses software WebGL (SwiftShader).

| Test | Failure | Cause |
|---|---|---|
| crownfall, frontlines, sunspire, landing | `click` timed out (30 s) | Big maps draw about one frame every 4.5 s (Crownfall: 805k blocks). A click needs the button to hold still across frames: 71 s measured. |
| graphics, levels, mobile | `click` or `tap` timed out (30, 4 and 3 s) | The Village setup page draws one frame every 1.2–1.8 s. The settings click took 29–39 s. |
| title | 60 s wait for 4.3 s of game time | Same frame rate |
| mix | stereo check | Measures audio in real time while frames block |
| perf | mean step 1.23 ms (1.06 alone) against a 0.896 ms budget | The budget was recorded on a faster machine. The pre-0.14 code (`181aa57`) gives 1.07 / 1.06 ms here. 0.14.0 gives 1.06 ms. No regression. |

How each was checked:

- A CPU profile of the Crownfall page: JS is idle and all the time is in the GPU process.
- The old commit shows the same frame times and click delays on this machine.

Nothing was changed in the game or in the tests. Run those ten on a GPU (`ANGLE_BACKEND=d3d11`) or a fast machine.
`tests/README.md` now lists all 86 test files; it had listed 51.

Settled since the old note:

- **Cover is honest now.** The cover poses give 35/200 hits behind a waist-high wall against 58/200 in the open
  (0.60×). `coverIsHonest` passes.

## Worth considering next

- **Interior voxels are drawn.** Every solid voxel is its own instance (`world.js`), even one buried inside a wall or a
  rampart. Crownfall sends all 805k to the GPU, twice when shadows update. Skipping voxels with all six neighbours
  solid, and showing them when a neighbour is destroyed, would cut the draw cost a lot. It would help laptops with
  integrated graphics, and it would let the software-WebGL test runs pass. This is a real change to `world.js`'s add
  and remove paths, so it wants its own plan.
- **A machine-independent perf check.** `perf` compares absolute milliseconds with a number recorded on another
  machine. One fix: time a fixed calibration loop in the same page, and record and compare the ratio.

## Working notes

- Run tests from the repo root: `THREE_DIR=<three@0.160.0 package dir> node tests/run.js <names>`. Get three with
  `npm pack three@0.160.0` and unpack it.
- Never run two browser test runs at once: they corrupt logs and inflate perf.
- Before a run, `node --check` the test files, and use `node --input-type=module --check < file` for modules.
