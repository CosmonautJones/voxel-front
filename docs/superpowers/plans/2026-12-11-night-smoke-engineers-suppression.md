# Night, Fog, Smoke, Engineers, Suppression Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Battles change with the conditions (night with flares, fog), squads can cross open ground under smoke,
engineers blow new doorways for an assault, men under heavy fire pin down instead of bobbing, and two armies hiding
out of each other's sight end in a fight.

**Architecture:** Zero-build Three.js ES modules in js/rts/. New modules: `smoke.js` (clouds, the sight test against
them, drawing), `conditions.js` (the Day/Dusk/Night/Fog setting, sight ranges, light from flares and fires, the flare
pool) and `breach.js` (breach orders, the charge, turning the hole into a doorway). Suppression lives in units.js
(replacing the duck cycle); the stalemate rule lives in routes.js and main.js. Everything else extends config, models,
routes, sites, ui, routedraw, post and main in place, following their patterns.

**Tech Stack:** Three.js r160 (import map in index.html), Playwright browser tests (`node tests/run.js <names>` with
`THREE_DIR` set to the local three package).

**Spec:** docs/superpowers/specs/2026-12-10-night-smoke-engineers-suppression-design.md

## Global Constraints

- No build step; new modules go in index.html's import map; every changed js/rts module's tag goes to `?v=5` once, in Task 6.
- The perf test's mean battle step stays within 1.3× tests/baseline.json.
- Every existing test file stays green: glass nav cover sites routes push occupy ui autofill buildings windows craters sniper formation fixes tankwall battle perf (a test whose subject this plan removes is rewritten, with a ruling).
- Lights are a fixed pool created once (adding or removing lights recompiles every material); at most 4 flare lights.
- No plain distance fog for the Fog condition: the camera is 46–100 m from the board.
- No model identifiers in code, commits or PR text; commits end with the session's Co-Authored-By and Claude-Session lines.
- Battle tests that need a settled outcome tick inside one `page.evaluate` and don't yield to the page in their loops.
- `sites[12]` on map 0 (Village) is the office at x 54–66.4, z 64–73.4 (tankwall.test.js); prefer finding sites by kind and position over hard indices.

## Review Focus

1. Night readability: the player must still see both armies at night (Task 3, `nightBoardReadable`: mean luminance of the unit pixels in a night screenshot ≥ 0.6× the day value at the same spot).
2. A breach whose building is destroyed, or whose wall is already open, before the charge is set: no blast, engineers hold, the assault squad uses a door (Task 4, `breachTargetGone`).
3. A breach marked on a wall with windows in it, or on the door wall: it still opens a hole and the building still stands (Task 4, `breachWindowWall`).
4. The stalemate rule with only snipers on perches and a howitzer left: the snipers leave their perches and hunt, and the gun is ignored (Task 5, `stalemateSnipersHunt`).
5. A smoke grenade thrown toward the board edge or onto a building: the cloud stays on the board, sits outside the walls, and never blocks sight inside the building it landed against (Task 2, `smokeStaysOutside`).

---

### Task 1: Suppression replaces ducking

**Files:**
- Modify: `js/rts/units.js` (`eyeH`, `midH`, `unitHit`, `stepShots`, `blast`, `stepUnit`, `rifleShot`/`sniperShot` spread, `draw`), `js/rts/routes.js` (`stepPlans`, `routeDir`)
- Test: `tests/suppress.test.js`; rewrite `windows.test.js`'s `duckedIsHarderToHit`

**Interfaces:**
- Produces: on every infantry man `u.sup` (0–1), `u.supT` (seconds since the last suppressing event), `u.pinned` (bool, hysteresis 0.6 on / 0.3 off); `suppress(u, amt)` in units.js; `__test.suppress(u, amt)`; `plan.pinned` (bool) in routes.js. `u.duck` is removed everywhere.

- [ ] **Step 1: Write `tests/suppress.test.js`**:
  - `nearMissesPin`: blue rifleman standing in the open at (40, 50); fire 12 seeded `__test.fire('bullet', 1, …)` shots from (60, 50) that pass 0.8–1.2 m to his side (never hitting), stepping `__test.stepShots`. He is `pinned`; his drawn pose is prone (`midH` ≤ .35). Tick 8 s with no fire: `pinned === false`, `sup < .3`.
  - `pinnedHarderToHit`: 120 shots at a standing man's aim point vs 120 at the same man pinned (`__test.suppress(u, 1)` before each); hits pinned ≤ 0.3 × hits standing.
  - `pinnedSquadHolds`: blue rifle squad routed 40 m east; after it starts, pin the leader every frame for 5 s: leader moves < 1 m in those 5 s and `plan.stuck` stays < 1; stop pinning: within 15 s the squad is ≥ 10 m further on.
  - `windowsSteady`: the windows test's blue squad in its house; over 3 s a slotted man with a target never changes `midH` (sample every frame).
  - `blastPins`: an arty blast 4 m from a man raises `sup` by 0.3–0.6; one 15 m away raises it by 0; a blast beside a tank leaves it without `sup` (vehicles are never suppressed).
- [ ] **Step 2: Run `suppress`.** Expected: FAIL (no `sup`, `__test.suppress` undefined).
- [ ] **Step 3: Implement.** In `stepShots`, for bullet/mg/snipe shots, each enemy infantry man within 1.5 m of the step's segment that the shot doesn't hit gets `suppress(u, .12)` (snipe .3) once per shot (`s.near` set of ids). In `blast`, infantry within 2 × splash get `.6 - .3 × (d / (2 × splash))`. `supT` resets on each; after 1.5 s, `sup` drains .25/s. Pinned: `midH` and `unitHit` half-height .3 (prone; in a slot: .5, below the sill, and he cannot fire or be seen through the window: `acquire` skips slotted pinned men as targets and they acquire nothing); he doesn't move (`move = false`), `cd` reloads at half speed and spread ×2. Crater: a man down in a crater (`pit(u)`) is at .3 unless he has a target and `cd < .6`, then at the crater crouch (`u.cv.aim`). Window men no longer duck. `draw`: pinned men lie flat (rotate the body model to horizontal, legs back), slotted pinned men kneel. Routes: `plan.pinned = leader.pinned || pinnedMen * 2 >= aliveMen`; while pinned `routeDir` returns (0, 0) and the stuck timer resets (like `plan.wait`).
- [ ] **Step 4: Rewrite `windows.test.js` `duckedIsHarderToHit` as `belowSillWhenPinned`** (pinned slotted man: hits ≤ 0.25 × standing), then run `suppress windows craters occupy`. Expected: PASS (`craterHides` included).
- [ ] **Step 5: Commit** "Suppression in place of ducking: near misses pin men down, pinned squads hold".

### Task 2: Smoke

**Files:**
- Create: `js/rts/smoke.js`
- Modify: `js/rts/units.js` (`los`, `seesFrom`), `js/rts/routes.js` (`startPlans`, `advance`, `stepPlans`), `js/rts/main.js` (`actions.toggleSmoke`, placements' `smoke`, `clearSmoke` on Edit/Rematch/map), `js/rts/ui.js` (ring click), `js/rts/routedraw.js` (puff icon), `index.html` (import map)
- Test: `tests/smoke.test.js`

**Interfaces:**
- Produces: smoke.js `clouds` (`{x, y, z, r, age, life}`), `addCloud(x, z) → cloud | null` (null when 12 are up; clamped to the board 2 m in from the edge, and pushed out of any site's box to 1.5 m beyond its nearest wall), `stepSmoke(dt)`, `smokeBlocks(ax, ay, az, bx, by, bz) → bool` (segment against each thick cloud's core sphere, radius 0.8 r, thick while `age ≥ 1.2 s` and `life > 3 s`), `clearSmoke()`, `setWind(seed)`; main.js `actions.toggleSmoke(g, i) → 'on' | 'off' | 'none left' | 'refused'`, placement field `p.smoke` (array of waypoint indices); routes.js `plan.smoke` (Set), `plan.nades` (2), `plan.nadeT` (time of the last throw).

- [ ] **Step 1: Write `tests/smoke.test.js`**:
  - `ringTogglesSmoke` (real mouse clicks via `RTS.toScreen`): select a blue rifle squad, add three waypoints; click ring 1 → `p.smoke` = [0]; ring 2 → [0, 1]; ring 3 → still [0, 1] and the message reads "No more smoke grenades"; ring 1 again → [1]. A tank's ring click adds no mark.
  - `throwsAtMarkedPoint`: blue squad with points (30, 50), (50, 50), mark on 0; within 1 s of the leader reaching (30, 50), a cloud exists within 3 m of (38, 50); `plan.nades === 1`.
  - `smokeBlocksSight`: blue rifleman at (40, 50), red at (60, 50) in the open; `__test.los` true; `addCloud(50, 50)`, tick 2 s: false; tick 26 s more: true.
  - `smokeSavesCrossing`: red rifle squad holding at (60, 30) (plan hold); blue rifle squad routed (30, 50) → (55, 50) across open ground. Three runs without smoke and three with a mark on point 0; mean blue dead with smoke ≤ 0.7 × mean without. Each run ticks 25 s in one `evaluate`.
  - `improvisedSmoke`: a routed blue rifle squad with no marks, heading east across open ground, shot at by a red sniper 50 m off (beyond the riflemen's 34 m sight, within the sniper's 70 m range; red hp 1e9): within 10 s it throws one cloud between itself and `threatPoint(0)`; no second throw within 15 s of the first.
  - `smokeStaysOutside`: `addCloud` at a point inside the office, and at (95.5, 50): both clouds are on the board and outside every site's box.
- [ ] **Step 2: Run `smoke`.** Expected: FAIL (`./js/rts/smoke.js` not found).
- [ ] **Step 3: Implement smoke.js** (clouds grow to r 3 over 2 s, hold 20 s, thin over 5 s, drift with the wind at 0.3 m/s; drawn with `puff`/dust particles in white-grey, a few a frame per cloud), the `los`/`seesFrom` check (`|| smokeBlocks(...)` on the eye-to-aim segment, tested before the voxel raycast only when `clouds.length`), the marks (ui: with one squad selected, a click within 1.2 m of one of its waypoints calls `toggleSmoke` instead of adding a point; infantry only), the throw on `advance` from a marked point (from the leader, 8 m along the next leg or to the next point if nearer; at the last point toward `threatPoint`), and improvising: a squad on the move with no marks, `nades > 0`, at least 15 s since `nadeT`, with a man hurt or pinned in the last second and no man holding a line of sight on any enemy, throws 8 m toward `threatPoint`. `clearSmoke` on Edit, Rematch and `setMap`; `setWind` from `G.time`-independent seed at Fight.
- [ ] **Step 4: Run `smoke routes formation ui`.** Expected: PASS.
- [ ] **Step 5: Commit** "Smoke grenades: marked on routes, thrown by squads in trouble, clouds that block sight".

### Task 3: Conditions, night and flares, fog

**Files:**
- Create: `js/rts/conditions.js`
- Modify: `js/rts/units.js` (`acquire`, muzzle flash on every shot, blind fire for riflemen), `js/rts/main.js` (`G.cond`, `actions.setCond`, `cycleTod` → conditions in setup only), `js/rts/ui.js` (Conditions row, L key), `js/rts/post.js` (fog grade), `index.html` (row markup, import map)
- Test: `tests/conditions.test.js`

**Interfaces:**
- Consumes: `threatPoint(team)` (routes.js), `fires` (fx.js: `[x, y, z, secondsLeft, size]`), `smokeBlocks` (Task 2, already inside `los`).
- Produces: conditions.js `COND = ['Day', 'Dusk', 'Night', 'Fog']`, `cond` (`{ i }`), `setCond(i)` (sets the look: Day → TOD 0, Dusk → 1, Night → 2, Fog → TOD 0 plus the post fog grade), `sightOf(u, e) → metres` (Day/Dusk: `T.sight`; Fog: min(`T.sight`, 18); Night: `lit(e)` ? `T.sight` : min(`T.sight`, 15)), `lit(e) → bool` (within 30 m ground distance of a burning flare, or 6 m of a fire), `flares` (`{x, y, z, vy, life, light}`), `fireFlare(team, x, z) → bool` (false at 4 up or not night), `stepFlares(dt)`, `clearFlares()`, `flareN` (Map grp → flares left, 2 for rifle and engineer squads), `shotUnseen(grp)` (called when a man of grp is hit or nearly missed by a shooter none of the grp sees); units `u.flashT` (clock at his last shot); main `actions.setCond(i)`, `actions.cond()`.

- [ ] **Step 1: Write `tests/conditions.test.js`**:
  - `nightSight`: Night; blue rifleman at (40, 50), red at (65, 50) in the open: after 2 s of ticks `u.tgt` is null; red moved to (52, 50): `u.tgt === red && u.los`.
  - `litTargetSeen`: Night, red at (65, 50): push a fire `[65, 0, 50, 30, 1]` into `fires` → seen at 25 m; remove it, fire a flare over (65, 50) → seen.
  - `flashBlindFire`: Night, red at (65, 50) set `flashT = clock`: blue's `tgt === red` with `los === false`; red's `spotT` unchanged by it.
  - `flareWhenShotUnseen`: Night, blue squad at (40, 50), a red rifleman at (62, 50) firing (unlit, so unseen): within 5 s `flares.length === 1` and that squad's `flareN` is 1. Same setup by Day: no flare.
  - `fogSight`: Fog: red at (60, 50) (20 m) not acquired; at (56, 50) acquired.
  - `condSurvives`: `setCond(2)`, Fight, Edit: still 2; Rematch: still 2; `setMap(1)`: still 2. L in battle leaves it unchanged; L in setup advances it.
  - `nightBoardReadable` (Review Focus 1): screenshot of the same blue squad by Day and by Night at the default camera; mean luminance over the pixels inside the squad's projected ring ≥ 0.6 × Day's.
- [ ] **Step 2: Run `conditions`.** Expected: FAIL (module not found).
- [ ] **Step 3: Implement.** `acquire` uses `sightOf(u, e)` in place of `T.sight`; at night a candidate beyond sight but within `T.range` with `clock - e.flashT < 1` becomes the blind target (for riflemen too; blind fire spread ×3; a blind target is never `spotT`-stamped). Every shot sets the shooter's `flashT`. `shotUnseen` is called from `stepShots` (hit or near miss) when no man of the victim's grp has the shooter as a `los` target; at night, if `flareN` > 0 and fewer than 4 flares are up, the squad's leader fires one toward `threatPoint` (bursting 25 m up, 15–20 m out; falling 1.6 m/s; 15 s); the pool's PointLights (4, created at module load, intensity 0 when idle, range 32) follow the flares. Night readability: at Night, raise `hemi` for the view only (sight rules don't read light). Fog: post.js gains a `uFog` uniform (0 off, 1 on): lift toward pale grey-blue, desaturate 40 %, with a haze that grows toward the top of the screen; scene.fog stays far. UI: a Conditions row under the maps (`#conds`), L cycles it in setup only.
- [ ] **Step 4: Run `conditions sniper windows battle`.** Expected: PASS.
- [ ] **Step 5: Commit** "Conditions: night with flares and muzzle flashes, fog that shortens sight".

### Task 4: Engineers and breaches

**Files:**
- Create: `js/rts/breach.js`
- Modify: `js/rts/config.js` (`engineer` type, `ORDER`, `WPN.charge`), `js/rts/models.js` (engineer kit), `js/rts/sites.js` (`addDoor`), `js/rts/routes.js` (breach plan step, breach-assault approach), `js/rts/main.js` (`addPoint`/`addGroupPoint` for engineers, `autofill`), `js/rts/ui.js` (messages), `js/rts/routedraw.js` (charge icon), `index.html` (import map)
- Test: `tests/engineers.test.js`

**Interfaces:**
- Consumes: `planOf`, `threatPoint`, `siteField` (routes.js); `damageSphere`, `raycast` (world.js); `blast` (units.js).
- Produces: config `TYPES.engineer = { name: 'Engineers', short: 'Engineers', cost: 260, squad: 3, hp: 100, speed: 2.6, range: 20, sight: 34, rof: 1.2, kind: 'inf', r: .35, blurb: 'Three sappers. Blow a new doorway through a wall.' }`, `ORDER` ends with `'engineer'` (keys 1–6; the wide card goes away by the existing odd-count rule); breach.js `wallAt(x, z) → { si, x, z, nx, nz } | null` (the clicked point projected onto the nearest wall of a site within 1.2 m; null for the board edge), `breachOf(team, si) → breach | null`, `stepBreach(plan, dt, units)`, `blowCharge(b)`; placement field `p.breach = { si, x, z, nx, nz }`; plan field `plan.breach = { ...p.breach, state: 'go' | 'plant' | 'back' | 'fuse' | 'blown' | 'off', t }`; sites.js `addDoor(si, x, z, nx, nz)` (registers the nav cells the hole touches as doors of site si, as scanSites does, and re-reads them); main `actions.addBreach(g, x, z) → 'breach' | 'refused' | 'taken'`.

- [ ] **Step 1: Write `tests/engineers.test.js`** (Village; the office's west wall at x 54 is the usual target):
  - `wallClickBreach`: select a blue engineer squad; a real mouse click on the office's west wall → `p.breach.si` is the office and `p.breach.nx === -1`; a second wall click → 'taken' and the message "One breach per engineer squad". A click on open ground with engineers selected still adds a waypoint.
  - `engineersBlowHole`: engineers routed to that breach; tick until `plan.breach.state === 'blown'` (≤ 40 s): the wall between z ±1 of the mark, from 0.2 to 2 m up, is ≥ 90 % empty; the engineers were ≥ 5 m from the mark when it blew; `siteAlive(office)` is true.
  - `holeIsDoor`: after the blast, every nav cell along the wall within 1 m of the mark is in `sites[office].doors`; a blue rifle squad sent into the office from (40, 68) (the west, while its door is on another wall) has a man pass through a hole cell within 30 s.
  - `breachAssault`: blue engineers + rifle squad box-selected, building click: engineers get a breach on the wall facing the group's centre and the riflemen an occupy order; in the battle the riflemen wait ≥ 6 m out until the blast and enter through the hole.
  - `deadEngineersNoBlast`: kill the engineers during 'plant': state 'off', the wall is intact 10 s later.
  - `breachTargetGone` (Review Focus 2): blow the office's west wall open with `blast` before the engineers arrive (or destroy the office): state 'off', no second blast; the assault squad goes in by a door.
  - `breachWindowWall` (Review Focus 3): a breach on a house wall with windows, and on its door wall: each opens a hole and the house stands.
  - `autofillBreach`: Auto-fill with ∞ budget for blue, ten times: whenever it bought engineers it also made an occupy order, at most one engineer squad, and the engineers' breach is on that building, on the wall whose outward normal points most toward blue's zone, never the door wall.
- [ ] **Step 2: Run `engineers`.** Expected: FAIL (no `engineer` type).
- [ ] **Step 3: Implement.** Model: the rifleman's body with a backpack (dark, 4×5×3 blocks) and a satchel on the hip. Planning: `addPoint` for an engineer squad on a building calls `addBreach` (route gains the point 1.2 m out from the mark; one breach per squad; never an occupy). `addGroupPoint` on a building with engineers in the group: engineers breach the wall facing the group's centre, the nearest other infantry squad occupies, the rest stop outside. Carrying out (`stepBreach`, called from `stepPlans` for plans with a breach): 'go' until the leader is within 1.5 m of the last point; 'plant' 4 s (the nearest man kneels at the wall, a blinking light); 'back' the squad walks 6 m back along its route; 'fuse' 3 s; then `blowCharge`: damageSpheres across a 2 m × 2.2 m patch of the wall (lateral −.7/0/.7 × heights .5/1.25/1.95, R .85, power 420, through the wall's thickness along −n), one `blast` with `WPN.charge` (splash 2.5, crater none) at the wall face for the fx, sound and casualties, then `addDoor`; state 'blown', the engineers hold. Off: every engineer dead before 'fuse', or the wall already open (≥ 60 % of the patch empty) or the site lost when 'plant' would start. Breach-assault: an occupy plan whose site has a live `breachOf(team, si)` waits at a spot 8 m out from the mark and 4 m to the side (not 'committed'); on 'blown' it occupies normally (the hole is a door, so `siteField` leads through it); on 'off', engineers all dead, or 25 s waited, it goes by the doors. Auto-fill: after `autoPlans`, if the side has an occupy order and ≥ 260 left and no engineers yet, it places one engineer squad in its zone and breaches that building on the wall facing its zone (or the next best, if that wall has a door).
- [ ] **Step 4: Run `engineers occupy windows autofill ui sites`.** Expected: PASS.
- [ ] **Step 5: Commit** "Engineers: plan a breach on a wall, blow a new doorway, assault through it".

### Task 5: Ending house-camping stalemates

**Files:**
- Modify: `js/rts/routes.js` (`releasePlans(team, units)`), `js/rts/units.js` (`stats.seenT`), `js/rts/main.js` (`tick`: the quiet clock and the attack), `js/rts/units.js` perch (`pickPerch` honours a released sniper)
- Test: `tests/stalemate.test.js`

**Interfaces:**
- Consumes: `strength(t)`, `planOf`, `giveUp` (routes.js, made to free slots and holders as now).
- Produces: `stats.seenT` (battle time anyone last had a `los` target, `-1` before first contact); `releasePlans(team, units)` (every plan of the side → 'hunt', freeing buildings and slots; snipers drop their perch and hunt); `G.attackT` (battle time the rule last fired, so it fires once per quiet spell).

- [ ] **Step 1: Write `tests/stalemate.test.js`**:
  - `campersAttack`: Village; a blue rifle squad occupying the westmost house with slots and a red rifle squad (plus a red rocket team, so red is stronger) occupying the eastmost; tick in one evaluate: no one sees anyone; at 90–95 s the red plans are 'hunt' and blue's is still 'occupy'; the message reads "Red goes on the attack"; the battle has contact (`stats.seenT > 0`) before 300 s.
  - `evenBothAttack`: the same with equal squads: both sides' plans 'hunt' at 90–95 s.
  - `contactNeverTriggers`: an Auto-fill battle on the Farmland, 120 s: `G.attackT` stays unset while `stats.seenT` is never more than 60 s old.
  - `stalemateSnipersHunt` (Review Focus 4): blue sniper team on a perch and a blue howitzer, red riflemen occupying a far house, blue stronger: after the rule fires the snipers move > 5 m from their perch within 20 s; the howitzer's behaviour is unchanged (no error, it stays put).
- [ ] **Step 2: Run `stalemate`.** Expected: FAIL (`stats.seenT` undefined).
- [ ] **Step 3: Implement.** `acquire` stamps `stats.seenT = G-time` (units' `clock`) when any unit gets a `los` target. In main's battle `tick`: `quiet = seenT < 0 ? G.time : G.time - seenT`; when `quiet ≥ (seenT < 0 ? 90 : 60)` and the rule has not fired since the last contact: compare `strength(0)` and `strength(1)`: within 5 % both `releasePlans`, else the stronger one; say "Blue goes on the attack" / "Red goes on the attack" / "Both sides go on the attack". Set `G.attackT = G.time`; contact after that re-arms it.
- [ ] **Step 4: Run `stalemate occupy sniper battle`.** Expected: PASS.
- [ ] **Step 5: Commit** "End stand-offs: after a minute with no contact the stronger side attacks".

### Task 6: Release: tags, version, README, shots, the portfolio copy

**Files:**
- Modify: `index.html` (all js/rts tags `?v=5`, new modules in the import map, title `v0.4.0`, keys panel: 1–6, Conditions), `README.md` (Conditions, Smoke, Engineers, Suppression, stand-offs; the ducking text goes), `shots/` (a night battle with a flare, a smoke crossing, a breach), then the portfolio: `scripts/ship-voxel-front.sh`, `PROJECTS` version `0.4.0`, the case study's gallery and "What's next"
- Test: the whole suite

- [ ] **Step 1: Run the full suite** `glass nav cover sites routes push occupy ui autofill buildings windows craters sniper formation fixes tankwall suppress smoke conditions engineers stalemate battle perf`. Expected: all PASS; perf within 1.3× baseline.
- [ ] **Step 2: Bump tags, version and README; take the three screenshots at DPR 2.** Run `ui battle`. Expected: PASS.
- [ ] **Step 3: Commit** "Round four: night and fog, smoke, engineers, suppression, an end to stand-offs (v0.4.0)" and push.
- [ ] **Step 4: Ship to the portfolio** with `scripts/ship-voxel-front.sh`, update the card's version and the case study, run the portfolio's `npm test` and `npm run build`. Expected: both pass. Commit and push to its main.
