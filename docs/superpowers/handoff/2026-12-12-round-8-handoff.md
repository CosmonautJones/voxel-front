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
| perf | mean step 1.23 ms (1.06 alone) against a 0.896 ms budget | The budget was recorded on a faster machine. The pre-0.14 code (`181aa57`) gives 1.07 / 1.06 ms here. 0.14.0 gives 1.06 ms. No regression. **Fixed since:** `perf` now scales its budget by a calibration loop timed in the same page (see below). |

How each was checked:

- A CPU profile of the Crownfall page: JS is idle and all the time is in the GPU process.
- The old commit shows the same frame times and click delays on this machine.

Nothing was changed in the game or in the tests. Run those ten on a GPU (`ANGLE_BACKEND=d3d11`) or a fast machine.
`tests/README.md` now lists all 86 test files; it had listed 51.

After `9d43183`: the full suite gives **593 passed, 10 failed**. That is the 590 plus the three `headShotsVary`
checks, with the same ten failures. That run was on a different machine, where `perf` gave 0.928 ms.

After `295b78f` (route-field cache sized by memory, faster `fillField`): **597 passed, 10 failed**, the same ten. The
new passes are `fieldcache`, the head-shot checks, and three `graphics` checks that got further before their click
timed out.

After `d1ab4d2` (squads count nearby friends; calibrated `perf`): **604 passed, 9 failed**. `perf` passes now. Eight
failures are the render-bound ones (`landing` got through this time). The ninth was `tankwall`: its unseeded blasts
leave 0 to 9 blocks of the 77 in a hull's outline, and the check allows 7.7. The hull never overlapped standing wall
in 12 fresh tries. `tankwall` is now in `run.js`'s seeded list, which leaves 2 blocks every time.

After `df45a1a` (dying kicks, bodies that stay, steadier `perf`): **590 passed, 11 failed**. Nine are the render-bound
ones. `skirmish` also timed out on its first click (`#hub`) this time, and so did the pre-session code (`bf2d8cc`) on
the same machine, so it joins the render-bound list. Its checks did not run, which accounts for most of the passes
that went missing. `fieldcache` found a real bug. The route-field cache evicted the field with the oldest build time,
and a field waiting to be rebuilt kept its old time even while squads asked for it every step. When the squad-strength
change set more squads moving, those fields got thrown out: 0 to 633 lost lookups a run. The cache now evicts the
field asked for longest ago (`c.u`). That gave 0 to 6 lost a run, and `fieldcache keepsFieldsInUse` pins it.

After `add0ac3` (route-cache eviction fix; battle highlights in the report): **605 passed, 9 failed**, the nine
render-bound ones. `fieldcache` lost 0, `highlights` passed, and `skirmish` got through its clicks this time.

After `623e328` (campaign debrief highlights; New battle button): **617 passed, 8 failed**, all render-bound
(`landing` got through this time).

After `a34637f` (records in the report): **620 passed, 9 failed**: the eight render-bound ones, plus
`smoke improvisedSmoke`, which threw no smoke. That check was unseeded. Improvised smoke is only for a squad still on
its way, the route takes about 7 s to walk, and in 1 of 16 random streams the sniper's first hit landed at 8.2 s, after
the squad had arrived. That is the design working, not a bug. The check now sets up and replays in one evaluate with
its own seeded stream, so no real frame runs in between, and gives the same throw (1.2 s) on every run. Putting
`smoke` in `run.js`'s seeded list does not work, because the paused clock breaks its screen clicks.

After `5de4b29` (gunfire lights the night; `improvisedSmoke` repeatable): **634 passed, 7 failed**, all render-bound
(crownfall, frontlines, graphics, levels, mix, mobile, title; `sunspire` got through this time). A worker restart
cut the run off at `skirmish`, so the tests from `skirmish` on were run again in a second pass; the totals add both.
`glow` (new) and `smoke` passed.

After `fb84d10` and the test fixes that follow it: **677 passed, 0 failed**, in 30.5 minutes with `tests/par.js`
running three at a time (102 minutes one at a time). What had been put down to the machine had causes:

- `crownfall`, `frontlines`, `graphics`, `levels`, `sunspire`: clicks timed out while software WebGL drew a frame. Pages
  now get 120 s (`STEP_MS`). `levels`' badge took 5.9 s to show and 15 s to click, then passed.
- `mobile`: once its taps got through, its ground tap at (22, 45) landed on the formation button, which sits at the
  right edge mid-screen on a phone. It taps (18, 45) now.
- `title`: the title battle runs at about 1 frame a second here, so 4.3 s of game time took 2.5 minutes. The check
  now waits for the clock to move on its own, then steps 4 s directly.
- `mix`: its meters were read from the main thread, which slow frames stalled for seconds, so the shot came and went
  unseen. Peaks are now kept by an audio worklet and read after 0.25 s of audio time. The right-panned rifle shot
  passes 1.51× against 1.5× on every run: the sample itself is louder on its left channel.
- `newbattle notInSkirmish`: red's HQ keeps earning supply, so a wiped-out red only lost when it happened to be
  between spends. The check keeps red broke now.

Settled since the old note:

- **Massed battles no longer freeze.** A squad used to weigh only its own men against every enemy it knew of, so in a
  900-man battle every squad thought it was outgunned three to one and took `stay`: 130–330 men sat idle with an enemy
  within 40 m. Now it counts every friendly rifleman within 15 m of its middle (`s.strength` in `tactics.js`). Idle men
  near the enemy dropped to 0–16, and Clash on `?front=grand&army=mass` grinds 880 men down to 224 in 69 s.
  `maneuver countsFriends` pins it; the fight set (21 tests, 163 checks) passes, apart from the machine-speed `perf` budget.
- **`perf` no longer depends on the machine.** It times a fixed calibration loop (a nearest-foe search over 400 men) in
  the same page and scales the recorded step by it. `baseline.json` was re-recorded here (1.021 ms a step against a
  1.200 ms loop), which is fair because the A/B runs above showed no regression. With the CPU throttled 2×
  (`PERF_CPU_SLOW=2`) the step took 2.316 ms, the loop 2.600 ms, and the check passed. The suite's known failures are now
  nine.
  The first loop took 1.2 ms, and browser timers here tick in 0.1 ms steps, so it read 1.1 or 1.2 ms and swung the
  budget 8%. It now runs about 10 ms, and `RECORD` keeps the median of three measurements: step/loop ratios 0.107,
  0.110, 0.111 recorded; 0.124 and 0.128 in later checks, against the 0.143 allowed.
- **Cover is honest now.** The cover poses give 35/200 hits behind a waist-high wall against 58/200 in the open
  (0.60×). `coverIsHonest` passes.

## Worth considering next

- **Interior voxels are drawn, but hiding them is a modest win.** Every solid voxel is its own instance (`world.js`).
  Measured on Crownfall in software WebGL:
  - 312,703 of 798,084 voxels (39%) have all six neighbours solid;
  - a frame takes 4.9 s with every voxel, 2.2 s with a quarter of them, and 1.0 s with none;
  - so hiding the enclosed ones would save roughly 1.5 s a frame, about 30%.

  That would not make the slow test runs pass. On the D3D11 backend 600k voxels cost about 3 ms a frame (the comment
  on `resizeLayer`). The change would touch every path that uses `inst()`: damage colour, stress and collapse. So it
  is only worth doing if players on integrated graphics report slow big maps.

## Working notes

- Run tests from the repo root: `THREE_DIR=<three@0.160.0 package dir> node tests/run.js <names>`. Get three with
  `npm pack three@0.160.0` and unpack it.
- Never run two browser test runs at once: they corrupt logs and inflate perf.
- Before a run, `node --check` the test files, and use `node --input-type=module --check < file` for modules.

## The front line (2026-12-19)

The player asked for a line on the ground where the two sides' foremost troops meet, each side's ground tinted
behind it, in Frontlines and Skirmish, display only, and picked "where troops stand right now" over "ground stays
yours until retaken". Design: `docs/superpowers/specs/2026-12-19-front-line-design.md`; plan:
`docs/superpowers/plans/2026-12-19-front-line.md`.

- `js/rts/frontline.js`: `measureField` (two-sweep chamfer distance per side over a 2 m grid, 0.5 ms for 900 men on
  the grand grid) and the drawing (a plane draped 0.16 m over the undug ground, one draw call, texture uploaded only when a texel
  changes). `main.js` calls `stepFront` from `frame()`; `G` toggles it (`ui.js`, keys sheet).
- Lone stragglers draw no islands; a side off the board (between waves) draws nothing.
- The throwaway's light tints washed the shadows out; the tints are deep hues now. In fog the line goes deep orange
  with a wider dark outline.
- `tests/frontline.test.js`: 19 checks, in the quick set. Quick set after the change: 160 passed, 0 failed.
- Later ideas for "push toward the enemy base" (operation strip, per-wave high-water mark, arrows, a pulse where the
  line gives way, the enemy base marked at the edge) are listed in the design and not built.
- Full suite at `19c57d0`: 700 passed, 0 failed (677 before plus the front line's 23), three at a time. The first
  run stopped at the 30-minute background limit after 40 tests; the other 52 ran separately.

## Front line off by default, and a box for phones (2026-12-20)

- The player found the front line "a bit much" and picked "Off by default". `front.on` starts false; `G` or the new
  Front line button in Settings (`#frontLine`, so phones can reach it) turns it on. `offByDefault` in
  `tests/frontline.test.js`.
- The player asked for an easy way to select several squads on a phone and picked "Add squad drags a box". With Add
  squad on, one finger draws the selection box and adds every squad of your side under it; the camera does not pan
  (`cam.fingerBox`, set in `refresh()`). Off, the finger pans as before. Two fingers still pinch, turn and tilt.
  `boxDrag` in `tests/mobile.test.js` drives a real touch drag through the DevTools protocol.
- Add squad still appears only once a squad is selected: tap one squad, press Add squad, drag over the rest.
- After both: quick set 167 passed, 0 failed; mobile 22 passed, 0 failed.
- Full suite at `81e7c84`: 705 passed, 0 failed, three at a time (46 min).
