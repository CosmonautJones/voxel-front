# The War Table HUD Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the frosted-glass panels with an interface on the screen's edges and in the world: a top strip, a bottom tray, world-anchored messages and chips, and one settings button.

**Architecture:** The DOM keeps its ids; index.html's markup and CSS move the panels to the edges and drop the glass. A new `js/rts/worldui.js` projects world points to the screen each frame and places DOM labels there (messages, production chips, the selected squad's label). `ui.say` gains an optional place.

**Tech Stack:** Three.js r160 ES modules, no build step; Playwright checks through tests/run.js.

**Spec:** docs/superpowers/specs/2026-12-11-war-table-hud-design.md

## Global Constraints

- Ids keep their roles: `#cards`, `#sides`, `#missions`, `#company`, `#shop`, `#brief`, `#fight`, `#msg`, `#prod`, `#pkinds`, `#bkinds`, `#objs`, `#feed`, `#end`, `#modes`, `#maps`, `#conds`, `#diffs`, `#budgets`, `#auto`, `#clear`, `#speed`, `#plans`, `#tilt`, `#tod`, `#dir`, `#help`, `#keys`.
- No `backdrop-filter` on anything shown during the battle phase.
- During battle, nothing persistent may cover the middle third of the screen (x 33%–67%, y 25%–75%).
- Every module tag in index.html is bumped to `?v=9`; the brand reads v0.8.0.
- Existing checks stay green; the perf check's budget holds.

## Review Focus

- A message with a place whose point is off screen or behind the camera: it must fall back to the caption, not sit at a wrong spot.
- The selected building dies or the selection ends while its chips float: the chips must go.
- Clicks on the tray or strip must not reach the board (no squad placed under the tray).
- Small screens (max-width rules): the tray and strip must still fit without overlapping.
- The tray during deploy with more squads than fit in one row: it must scroll or wrap, not overflow off screen.

---

### Task 1: The world-label layer and placed messages

**Files:** Create `js/rts/worldui.js`; modify `js/rts/ui.js` (`say`, `stepMsg`), `js/rts/main.js` (frame call, places for wave warnings, builds, rally, occupy), `index.html`; Test: `tests/hud.test.js`.

**Interfaces:**
- Produces: `toScreen(x, y, z) -> {x, y, on}` (on: in front of the camera and inside the viewport); `stepWorldUI()` called once a frame after the camera moves; `say(s, t = 2.2, at = null)` where `at` is `[x, z]` or `[x, y, z]`.

- [ ] Test `placedMessage`: `say('here', 2, [48, 48])` puts `#msg` within 40 px of `toScreen(48, 2, 48)`; `say('nowhere', 2)` puts it at the caption spot (bottom third, centred); a place behind the camera falls back to the caption.
- [ ] Run it; it fails (no `toScreen`).
- [ ] Implement; wave warnings, build results, rally point and occupy messages pass their place.
- [ ] Run hud, waves, bases, production, ui; all pass.

### Task 2: The top strip, the corner button, no glass in battle

**Files:** `index.html`, `js/rts/ui.js`; Test: `tests/hud.test.js`.

- [ ] Test `noGlassInBattle`: after Fight, no visible element has a computed `backdrop-filter` other than `none`, and no visible element other than `#msg` and world labels intersects the middle third.
- [ ] Test `settingsPopover`: `#view` shows only a button; clicking it shows `#tilt`, `#tod`, `#dir`, `#help`; clicking again hides them.
- [ ] Run; they fail.
- [ ] Implement the strip (`#bar` without a box, a split line, team ends), the `#gear` button with `#view` as its popover, frameless `#feed` and `#objs`, brand hidden in battle.
- [ ] Run hud, ui, skirmish, objectives; pass.

### Task 3: Setup on the edges: the menu, the sides in the strip, the tray

**Files:** `index.html`, `js/rts/ui.js`; Test: `tests/hud.test.js`, adjust `tests/ui.test.js` only where it relied on the old layout.

- [ ] Test `setupEdges`: in setup, `#cards` is within 160 px of the bottom edge and horizontally centred; `#sides` is within 140 px of the top; `#fight` is in the tray row; the menu (`#modes`) is in the top-left quarter; no element has `backdrop-filter`.
- [ ] Test `trayBlocksBoard`: a click on a tray card does not place a unit.
- [ ] Run; they fail.
- [ ] Implement: `#army` becomes the top-left menu column (frameless), `#sides` moves into the strip with Auto-fill/Clear under the picked side, `#cards` becomes the tray with portrait chips and FIGHT at its end.
- [ ] Run hud, ui, battle, skirmish; pass.

### Task 4: Production over the building, the build tray, the squad label

**Files:** `js/rts/worldui.js`, `js/rts/ui.js`, `index.html`; Test: `tests/hud.test.js`.

- [ ] Test `prodOverBuilding`: selecting a finished barracks shows `#prod` within 120 px of `toScreen` of the building's centre; it hides when the building dies.
- [ ] Test `squadLabel`: selecting a squad shows `#sqLabel` with its type name and men count near its men; letting go hides it.
- [ ] Run; they fail.
- [ ] Implement.
- [ ] Run hud, production, bases, orders; pass.

### Task 4b: The keys sheet

**Files:** `index.html` (#keys markup and CSS), `js/rts/ui.js`; Test: `tests/hud.test.js`.

The player's screenshot (v0.7.1): the Keys panel is one wall of eight run-on lines, opened over the production card.

- [ ] Test `keysSheet`: opening Keys shows `#keys` centred (its middle within 10% of the screen's), in columns
  (`#keys .col` ≥ 3), only the current mode's columns (in a skirmish no Campaign column, in the campaign no Skirmish
  column), no line wider than its column (no horizontal overflow), and nothing else open under it (#prod and #view
  hidden while it is open); Esc or a click outside closes it.
- [ ] Run; fails.  Implement: grouped columns (Camera · Select & order · Battle · Skirmish · Campaign), each a short
  list of `<kbd>` + a few words, filtered by `body[data-mode]`/`[data-camp]`; opening it closes the others.
- [ ] Run hud ui; pass.

### Task 5: The campaign on the edges

**Files:** `index.html`, `js/rts/ui.js`; Test: `tests/hud.test.js`, `tests/missions.test.js` if a selector moved.

- [ ] Test `campaignEdges`: on the campaign screen `#missions` is in the left 30% with no `backdrop-filter`; `#company` is in the bottom tray; requisition is in the strip; the briefing (`#brief`) has no box and Deploy is gold.
- [ ] Run; fails.
- [ ] Implement.
- [ ] Run hud, missions, campaign, longweek; pass.

### Task 6: Release v0.8.0

- [ ] Full suite PASS.
- [ ] `?v=9` on every module tag, brand v0.8.0, README (intro, gallery shots retaken with the new HUD, an Interface paragraph), tests/README lists hud.
- [ ] Commit "Round eight: the war table HUD (v0.8.0)", push, ship to the portfolio (`npm test`, `npm run build`), commit and push the portfolio.
