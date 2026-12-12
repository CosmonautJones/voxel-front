# The Long Week (campaign and progression) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Campaign mode — eight missions with objectives, waves, a company that carries over with veterancy,
requisition and unlocks, commander difficulty, and saves.

**Architecture:** Pure data and rules live in new modules (`campaign.js` missions, company and save; `objectives.js`
evaluation; `waves.js` reinforcements; `veteran.js` xp and ranks); `main.js` wires them into setup, fight, the tick and
the end; `ui.js` draws the Campaign screen, briefing, objective lines and debrief. The commander takes its knobs from a
difficulty table. Battle and Skirmish keep their paths; Campaign reuses them (battle missions are Battle setups with
fixed armies, skirmish missions are skirmishes).

**Tech Stack:** Zero-build ES modules, Three.js r160, Playwright browser tests via `tests/run.js`.

**Spec:** docs/superpowers/specs/2026-12-11-campaign-progression-design.md

## Global Constraints

- Module tags: every changed or new rts module gets `?v=8` in the import map in index.html; new modules are added to it.
- Battle and Skirmish unchanged: every existing test passes; Skirmish's Difficulty defaults to Regular, which is
  today's commander exactly (think 1 s, ×1.5, 5 squads, reserve 150, income ×1).
- Save key `voxel-front.campaign.v1`; a bad or missing save starts fresh; never throws.
- Ranks: Private 0, Corporal 4, Sergeant 10, Veteran 20 xp; per rank: spread −10 %, suppression −12 %, reload −5 %.
- Requisition: 150 per star + 5 per kill on a victory; top-up 60 per man; a new squad costs its skirmish cost.
- Start company: 1st Rifles, 2nd Rifles, 3rd Rifles, 1st Engineers; 400 requisition.
- Unlocks: rockets after mission 2 is won, tanks after 3, snipers after 4, howitzers after 6.
- Difficulty: Recruit (income ×0.75, think 2 s, ×2, 6 squads, reserve 250, auto-fill ×0.8), Regular (×1, 1 s, ×1.5, 5,
  150, ×1), Veteran (×1.25, 0.7 s, ×1.25, 4, 100, ×1.2). Mission 8 one notch up (Veteran → income ×1.5).
- Copy: plain English, the voice of the existing messages; no jargon on screen.

## Review Focus

1. Retry after a defeat (or leaving mid-mission with Edit/Esc) restores the company exactly as it went in — no xp, men or
   requisition leak from a lost run (`retryRestores`).
2. A squad placed in a mission and then taken back in setup is not lost and not duplicated (`takeBackKeepsSquad`).
3. A save from an older or corrupted shape (missing fields, wrong types, unknown squad types) loads as a fresh or
   repaired campaign, never throws (`badSaveFresh`).
4. Waves arriving while their lane is blocked by rubble or a building still enter and route (`waveBlockedLane`).
5. A destroy objective whose building is brought down by blue's own shells, or before the battle starts, still counts
   once and only once (`destroyCountsOnce`).

---

### Task 1: The campaign's data, company and save

**Files:** Create `js/rts/campaign.js`; modify `index.html` (import map); test `tests/campaign.test.js`.

**Interfaces:**
- Produces: `MISSIONS` (8 entries: `{ id, day, title, map, cond, kind: 'battle'|'skirmish', cap, recruits: [type],
  redBudget, redSeed, objectives: [obj], bonus: [obj], waves: [wave], unlocks: [type], text: [lines] }`);
  `camp` (the live state `{ v, diff, stars[8], company[], req, nextId, done[8] }`); `loadCamp()`, `saveCamp()`,
  `resetCamp()`; `newSquad(type) → squad`; `buySquad(type) → 'ok'|'locked'|'funds'`; `topUp(id) → 'ok'|'funds'|'full'`;
  `unlockedTypes() → [type]`; `missionOpen(i) → bool` (0, or the one before is done); `snapshot() / restore(snap)`;
  `commitVictory(i, result) → debrief` where result is `{ stars, kills, squads: [{ id, men, xp }] }` and debrief is
  `{ stars, req, promotions: [{name, from, to}], fallen: [name] }`; `rankOf(xp) → 0..3`, `RANKS` names; `SQUAD_MEN`
  per type (rifle 6? — the size the existing placements use for each type).
- `window.RTS.camp` exposes these for tests.

- [ ] Step 1: write campaign.test with `saveRoundTrip` (buy, save, wipe `camp`, load: equal), `badSaveFresh` (each of
  `'{'`, `'null'`, `{v:1, company:'x'}`, a squad of type 'laser': loads fresh or drops the bad squad, no throw),
  `resetEmpties`, `buyAndFunds` (rifle bought for 240 from 400, then a tank refused 'locked', then rifles until
  'funds'), `unlocksFollow` (done[1] → rockets; done[2] → tanks; done[3] → snipers; done[5] → arty), `commitVictory`
  (a squad with 0 men is fallen; a squad from 3 to 5 xp is promoted Private → Corporal; req += 150 × stars + 5 × kills;
  stars keep the best of old and new), `startCompany` (four squads named as in the spec, 400 req).
- [ ] Step 2: run `node tests/run.js campaign` — FAIL (no camp).
- [ ] Step 3: implement campaign.js (mission texts may be placeholders here; Task 7 writes them).
- [ ] Step 4: run `node tests/run.js campaign` — PASS.
- [ ] Step 5: commit "Campaign: the missions, the company and the save".

### Task 2: Difficulty

**Files:** Modify `js/rts/commander.js` (knobs from a table), `js/rts/skirmish.js` (income × red's multiplier),
`js/rts/main.js` (actions.setDiff, auto-fill × budget factor), `js/rts/ui.js` + `index.html` (Difficulty row in setup,
skirmish and campaign); test `tests/difficulty.test.js`.

**Interfaces:**
- Produces: `DIFFS` (`[{ n:'Recruit', income, think, ratio, squads, reserve, fill }, …]`) and `setDifficulty(i, team)`
  in commander.js; `SK.mult = [1, m]`; `actions.setDiff(i)`, `actions.diff()`.

- [ ] Step 1: difficulty.test: `regularIsToday` (diff 1: knobs 1 / 1.5 / 5 / 150, income 4 at the HQ), `recruitKnobs`,
  `veteranKnobs` (red income 5 at the HQ alone; blue stays 4), `fillScales` (Auto-fill red at Recruit spends ≤ 0.8 ×
  the budget), `rowShows` (the row is visible in Skirmish and Campaign, hidden in Battle).
- [ ] Step 2: run — FAIL. Step 3: implement. Step 4: `node tests/run.js difficulty commander skirmish` — PASS.
- [ ] Step 5: commit "Difficulty: Recruit, Regular and Veteran commanders".

### Task 3: Veterancy

**Files:** Create `js/rts/veteran.js`; modify `js/rts/units.js` (spread, suppression, reload scaled by `u.vet`; kill
credit to the killer's `grp`), `js/rts/main.js` (placement `cid` → units' `vet`), `js/rts/routedraw.js` or a new draw in
`footprint.js` (chevrons over a ranked squad's ring); test `tests/veterancy.test.js`.

**Interfaces:**
- Produces: `vetOf(rank) → { spread, sup, reload }` (1, .9, .8, .7 / 1, .88, .76, .64 / 1, .95, .9, .85);
  `squadXp` (Map grp → xp earned this battle); `creditKill(src, victim)` (1 xp, 2 for a tank or gun victim).
- Consumes: Task 1's `rankOf`, squads' `cid`.

- [ ] Step 1: veterancy.test: `killGivesXp` (a blue rifle kills a red rifle: its grp +1; kills a tank: +2),
  `vetSpread` (a Veteran rifleman's shot spread = 0.7 × a Private's at the same range, pinned or not),
  `vetSuppression` (the same near-miss raises a Veteran's sup by 0.64 × a Private's), `vetReload` (cd × 0.85),
  `chevronsDrawn` (a ranked squad selected draws its chevrons; a Private none).
- [ ] Step 2: FAIL. Step 3: implement. Step 4: `node tests/run.js veterancy suppress sniper` — PASS.
- [ ] Step 5: commit "Veterancy: squads earn ranks and shoot straighter for it".

### Task 4: Objectives

**Files:** Create `js/rts/objectives.js`; modify `js/rts/main.js` (campaign end check in the frame), `js/rts/ui.js` +
`index.html` (objective lines panel `#objs`), `js/rts/sites.js` if a marker is needed (pennant over a target building);
test `tests/objectives.test.js`.

**Interfaces:**
- Produces: `startObjectives(mission, ctx)`, `stepObjectives(dt, units) → null | { win: bool }`, `objLines() →
  [{ text, done, failed }]`, `starsFor(result) → 1..3`; objective shapes `{ k:'clear', area? }`, `{ k:'hold', n, t }`,
  `{ k:'survive', t }`, `{ k:'destroy', site | buildingKind, label }`, `{ k:'hq' }`; bonus `{ k:'losses', n }`,
  `{ k:'time', t }`, `{ k:'intact', site, label }`.
- Consumes: SK.points (hold), sites/siteAlive (destroy, intact), hqAlive (hq), stats.lost / squads lost.

- [ ] Step 1: objectives.test: `clearWins`, `holdTimer` (3 flags held 60 s — not 59 — wins; dropping to 2 pauses the
  timer), `surviveTimer` (alive at t: win; all dead first: loss), `destroyCountsOnce` (a target downed by blue's shell
  and one down before Fight each count once), `hqWins`, `bonusStars` (losses and time give the stated stars),
  `linesShow` (the panel lists each objective with its live count).
- [ ] Step 2: FAIL. Step 3: implement. Step 4: PASS. Step 5: commit "Objectives: clear, hold, survive, destroy, HQ".

### Task 5: Waves

**Files:** Create `js/rts/waves.js`; modify `js/rts/main.js` (spawn through the production path, edge marker, warning);
test `tests/waves.test.js`.

**Interfaces:**
- Produces: `startWaves(list)`, `stepWaves(dt, spawn)` where a wave is `{ t, lane: 'n'|'mid'|'s', units: [type],
  to: 'hunt'|[x,z]|{point:i}|{zone:0} , say }` and `spawn(team, type, x, z, route)` places a squad at the east edge.
- Consumes: `produce`'s spawn-at-a-spot logic in main.js (factored to `spawnSquad(team, type, x, z, route)`).

- [ ] Step 1: waves.test: `waveArrives` (a wave at 5 s: none at 4.9, its squads at 5.1 on the east edge in its lane),
  `waveWarns` (the message shows at t − 3), `waveGoes` (it routes to its target), `waveBlockedLane` (a lane with a
  building at its mouth: the squad still enters at the nearest open edge cell and routes).
- [ ] Step 2: FAIL. Step 3: implement. Step 4: `node tests/run.js waves production` — PASS.
- [ ] Step 5: commit "Waves: red reinforcements on a timetable".

### Task 6: The Campaign mode: screen, briefing, deploy, debrief

**Files:** Modify `js/rts/ui.js` (mode row third button, Campaign screen, briefing card, company cards in Deploy,
debrief end card), `js/rts/main.js` (campaign setup and fight paths, commit on victory, restore on defeat or leaving),
`index.html` (panels and CSS); test `tests/missions.test.js` (first part).

**Interfaces:**
- Produces: `actions.campaign()`, `actions.brief(i)`, `actions.deploy()`, `actions.retry()`, `actions.cont()`,
  `actions.buy(type)`, `actions.topUp(id)`; placements carry `cid` (the company squad) or `recruit: true`.
- Consumes: Tasks 1–5.

- [ ] Step 1: missions.test: `campaignScreen` (the mode row has Campaign; the screen lists 8 missions, 1 open, 2–8
  locked; the company card lists 4 squads and 400), `briefLoads` (brief(0) loads its map and conditions and shows the
  dispatch and objectives), `deployCards` (cards are the company's squads and the recruits; each placed once),
  `takeBackKeepsSquad` (place 1st Rifles, take it back, place again: one 1st Rifles), `retryRestores` (fight, kill a
  red man, lose: the company's xp and men are as before; retry starts the same mission), `victoryCommits` (a cheat win
  on mission 1: stars ≥ 1, req up, mission 2 open, debrief shows).
- [ ] Step 2: FAIL. Step 3: implement. Step 4: `node tests/run.js missions ui skirmish` — PASS.
- [ ] Step 5: commit "The Campaign: the company, briefings and the debrief".

### Task 7: The Long Week — the eight missions

**Files:** Modify `js/rts/campaign.js` (mission data and dispatches), `js/rts/bases.js` (pre-built red buildings:
`prebuild(kind, team, x, z)`), `js/rts/sites.js` (target pennant); test `tests/missions.test.js` (second part).

- [ ] Step 1: missions.test: `everyMissionLoads` (each of the 8 loads, both sides placed, objectives listed, no page
  errors), `everyMissionWinnable` (a cheat that removes each objective's target wins it), `everyMissionLosable` (killing
  blue loses it), `wavesOnTime` (mission 3's waves arrive on the timetable), `prebuiltPits` (mission 6 starts with two red
  gun pits with howitzers).
- [ ] Step 2: FAIL. Step 3: write the missions (data in the spec's table; dispatches in the spec's voice). Step 4: PASS,
  plus `node tests/run.js perf` within budget.
- [ ] Step 5: commit "The Long Week: eight missions".

### Task 8: Release v0.7.0

**Files:** index.html (tags ?v=8, brand v0.7.0, keys panel), README (Campaign section, inputs, code layout), shots (the
Campaign screen; a briefing; a mission with objectives and a wave), the portfolio (ship script, case study, constants,
tests, build).

- [ ] Step 1: the full suite — PASS.
- [ ] Step 2: commit "Round seven: the campaign — The Long Week (v0.7.0)"; push; ship to the portfolio; `npm test`,
  `npm run build`; commit and push the portfolio.
