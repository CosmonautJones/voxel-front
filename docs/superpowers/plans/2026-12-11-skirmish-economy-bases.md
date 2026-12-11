# Skirmish: supply, bases, orders in battle and a red commander — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A second mode, Skirmish, where both sides earn supply from their HQ and held points, build voxel bases with
engineers, buy units from buildings, order squads during the battle, and red is played by a commander.

**Architecture:** One new state module `js/rts/skirmish.js` (mode, supply, points, buildings, queues; stepped from the
battle step); `js/rts/bases.js` (voxel building models, placement rules, construction); `js/rts/commander.js`
(`stepCommander(dt, team)`). Orders in battle reuse the setup route actions and a new single-squad `startPlan`.
Battle mode code paths are untouched unless `G.mode === 'skirmish'`.

**Tech Stack:** Three.js r160 ES modules, no build; the voxel engine in `js/*.js`; Playwright tests in `tests/`.

**Spec:** docs/superpowers/specs/2026-12-11-skirmish-economy-bases-design.md

## Global Constraints

- Battle mode behaves exactly as now: every existing test passes unchanged in Battle.
- Start supply 600; HQ income 4/s; a held point 3/s; capture 10 s, at most twice as fast with more men; 6 m radius.
- Barracks 500 / 25 s; Motor pool 800 / 35 s; Gun pit 350 / 20 s; build within 4 m by at least one engineer.
- Queue at most 5 per building; paid on queue; right-click refunds the last.
- Five points per map: one near each zone, three across the middle.
- The commander sees only what its side has spotted, and has the same income.
- The perf test stays within 1.3× its baseline with bases, points and the commander running.
- rts module tags go to ?v=7 and render.js unchanged unless touched.

## Review Focus

1. A building shelled while it rises stops rising and never counts as alive half-built (`buildingShelledRising`).
2. An order in battle on a squad inside a building, pinned, or mid-breach: it leaves cleanly or waits (`orderFromHouse`).
3. Points under smoke or at night capture by presence, not sight (`captureInSmoke`).
4. A unit finishing while its building dies: it appears at the door or the cost comes back (`queueBuildingLost`).
5. The commander with no room to build or no reachable point does something else and never pays for an unbuildable site (`commanderNoRoom`).

---

### Task 1: The mode, supply and the HQ

**Files:** Create `js/rts/skirmish.js`; modify `js/rts/main.js` (G.mode, start, end, frame), `js/rts/ui.js` (mode row,
top bar), `index.html` (mode row markup, import map); Test `tests/skirmish.test.js`.

**Interfaces:**
- Produces: `SK = { on, supply: [n, n], earned: [n, n], points: [], buildings: [], queues: Map }`;
  `startSkirmish(map)`; `stepSkirmish(dt, units)`; `income(team) -> number`; `actions.setMode(0|1)`;
  `G.mode: 'battle' | 'skirmish'`.

- [ ] Step 1: tests `modeRow` (Skirmish hides budget, Auto-fill and Clear; Battle restores them), `supplyTicks` (no
  points: +4/s per side over 10 s, ±1), `hqStands` (each side has an HQ site with a door in its zone, plus 2 rifle
  squads and 1 engineer squad at it).
- [ ] Step 2: run, expect FAIL (`setMode` undefined).
- [ ] Step 3: implement; the HQ is a 6×6 m sandbagged post written into the world grid by `bases.js`'s `hqAt(team)`
  (stub here with a block model, finished in Task 3) and registered with `addSite`/`scanSites`. A skirmish ends when a
  side's HQ site is not alive, or a side has no units and no buildings. No five-minute limit in skirmish.
- [ ] Step 4: run `skirmish ui autofill` — PASS.
- [ ] Step 5: commit "Skirmish mode: supply and an HQ for each side".

### Task 2: Supply points

**Files:** Modify `js/rts/skirmish.js`, `js/rts/map.js` (`MAPS[i].points: [[x, z] × 5]`), `js/rts/routedraw.js` or a new
`js/rts/flags.js` (pole and flag, holder colour, capture ring); Test `tests/points.test.js`.

**Interfaces:** Produces `SK.points[i] = { x, z, holder: -1|0|1, own: 0..1, by: -1|0|1 }`; `stepPoints(dt, units)`.

- [ ] Step 1: tests `pointCaptures` (a rifle squad at a neutral point holds it after 10 ± 1 s), `contestedStops`
  (an enemy man inside 6 m freezes `own`), `captureInSmoke` (the same with a smoke cloud on the point and at Night),
  `pointIncome` (with one point, 7/s).
- [ ] Step 2: run, expect FAIL.
- [ ] Step 3: implement: `own` moves toward the side present at `0.1 × min(2, 1 + (men − 1) × .25)` per second;
  taking a point from the other side first runs `own` down to 0. Points sit on open cells (checked with `canWalk`).
- [ ] Step 4: run `points skirmish` — PASS.
- [ ] Step 5: commit "Supply points: hold ground to earn".

### Task 3: Bases — models, placement, construction

**Files:** Create `js/rts/bases.js`; modify `js/rts/skirmish.js`, `js/rts/ui.js` (build bar for an engineer selection,
footprint ghost green/red), `js/rts/main.js` (`actions.build(grp, kind, x, z)`); Test `tests/bases.test.js`.

**Interfaces:** Produces `KINDS = { hq, barracks, motor, pit }` with `{ cost, time, w, d, makes: [type] }`;
`canBuild(team, kind, x, z) -> true | reason`; `startBuilding(team, kind, x, z, grp) -> b`; `stepBuildings(dt, units)`;
`b = { kind, team, x, z, site, done: 0..1, dead }`.

- [ ] Step 1: tests `buildingRises` (engineers sent to build a barracks: the model rises in layers while one works
  within 4 m, completes after 25 ± 3 s of work, is a site with a door, and the rocket card unlocks), `buildRules`
  (on a road, outside the zone and away from a held point, overlapping another building: refused with a reason, no
  supply taken), `buildingShelledRising` (blasts on a half-built barracks: `done` stops growing while engineers are
  gone; its site is not alive until done; it is removed when destroyed), `hqDeathEnds` (shelling the red HQ until its
  site dies ends the skirmish for blue).
- [ ] Step 2: run, expect FAIL.
- [ ] Step 3: implement: models written with `put` from `js/buildings.js`, one horizontal layer at a time as `done`
  rises (so a rising wall is real voxels the solver can bring down); the site and door are registered at completion
  (`addSite` + `scanSites` for the one box); a cancelled site refunds `cost × (1 − done)`.
- [ ] Step 4: run `bases skirmish occupy sites` — PASS.
- [ ] Step 5: commit "Bases: engineers put up barracks, motor pools and gun pits".

### Task 4: Orders in battle

**Files:** Modify `js/rts/routes.js` (`startPlan(p, units)` from the body of `startPlans`; `startPlans` calls it),
`js/rts/main.js` (route actions allowed in battle; a new order replaces the route from the squad's current position:
`actions.order(gs, fn)`), `js/rts/ui.js` (selection, clicks and drawn paths in battle); Test `tests/orders.test.js`.

**Interfaces:** Produces `startPlan(p, units)`; `actions.order(gs, x, z | pts)`.

- [ ] Step 1: tests `ordersInBattle` (a squad selected during the battle and clicked to a point goes there; a drawn
  path works too; the plan is redrawn), `orderFromHouse` (a squad holding a house ordered out leaves by its door and
  frees its slots; a pinned squad takes the order once unpinned; a squad mid-breach keeps the charge until it blows),
  `battleModeOrders` (the same in Battle mode).
- [ ] Step 2: run, expect FAIL.
- [ ] Step 3: implement: in battle the placement's route is cleared and rebuilt from the leader's position, then
  `startPlan`; squads in skirmish with no plan hold (no hunting): a `hold` plan at their position.
- [ ] Step 4: run `orders routes occupy engineers paths` — PASS.
- [ ] Step 5: commit "Orders in battle: select and send squads while the fight goes on".

### Task 5: Production and rally points

**Files:** Modify `js/rts/skirmish.js` (queues), `js/rts/ui.js` (building selection; the deploy cards show what it
makes, cost and a progress bar; right-click refunds), `js/rts/main.js`; Test `tests/production.test.js`.

**Interfaces:** Produces `queue(b, type) -> 'ok' | 'poor' | 'full' | 'locked'`; `unqueue(b)`; `b.rally = [x, z]`.

- [ ] Step 1: tests `queueAndRally` (two rifle squads queued at the HQ: supply drops by 480; they appear at its door
  in turn and walk to the rally point), `refund` (right-click on the card takes the last off and refunds it),
  `queueBuildingLost` (the building destroyed mid-build: the unit in progress is refunded, the queue cleared).
- [ ] Step 2: run, expect FAIL.
- [ ] Step 3: implement: build times rifle 12 s, engineer 14 s, rocket 15 s, sniper 18 s, tank 28 s, arty 24 s; a
  new squad is `placeSquad` at the door, a placement with one point (the rally) and `startPlan`.
- [ ] Step 4: run `production skirmish` — PASS.
- [ ] Step 5: commit "Production: buy units from your buildings".

### Task 6: The red commander

**Files:** Create `js/rts/commander.js`; modify `js/rts/main.js` (step it in skirmish for red); Test
`tests/commander.test.js`.

**Interfaces:** Consumes `queue`, `canBuild`, `startBuilding`, `actions.order`, `SK`, the spotted lists in units.js.
Produces `stepCommander(dt, team)`; `cmd = { t, attackT, log: [] }` for the tests.

- [ ] Step 1: tests `commanderPlays` (left alone for 6 minutes of game time ticked fast: red has a barracks, holds at
  least two points and bought at least 6 squads), `commanderFair` (every order it gives targets a point, its own
  building or an enemy its side has spotted), `commanderNoRoom` (with its zone filled so nothing fits, it buys units
  and takes points instead and its supply is never spent on a site that is refused).
- [ ] Step 2: run, expect FAIL.
- [ ] Step 3: implement the rules in the spec once a second.
- [ ] Step 4: run `commander skirmish perf` — PASS.
- [ ] Step 5: commit "A red commander: builds, buys, takes ground and attacks".

### Task 7: Release v0.6.0

**Files:** index.html (tags ?v=7, brand v0.6.0, keys panel: B build), README (Skirmish section, input table, code
layout), shots (a skirmish with both bases and flags; a barracks going up), the portfolio (ship script, case study,
constants, tests, build).

- [ ] Step 1: the full suite, including every new test file — PASS.
- [ ] Step 2: commit "Round six: skirmish — supply, bases, orders in battle, a red commander (v0.6.0)"; push; ship to
  the portfolio; `npm test`, `npm run build`; commit and push the portfolio.
