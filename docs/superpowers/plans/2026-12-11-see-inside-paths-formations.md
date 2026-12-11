# See Inside, Drawn Paths, Formation Dots Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Round five of Voxel Front: a cutaway view of occupied buildings, paths drawn by dragging, real per-man spots at a squad's last point shown as dots, and groups with no line/column key.

**Architecture:** Spots are a pure function (`spots.js`) used by both the march (routes.js holds men on them) and the drawing (routedraw.js dots), so the dots cannot drift from the behaviour. Drawn paths are simplified in `select.js` and fed through the existing point actions. The cutaway is one engine hook: a uniform box list on the voxel materials in `render.js`, filled each frame by `rts/cutaway.js`.

**Tech Stack:** Three.js r160 ES modules, no build step; tests in Playwright via `node tests/run.js <names>` (env `THREE_DIR`).

**Spec:** docs/superpowers/specs/2026-12-11-see-inside-paths-formations-design.md

## Global Constraints

- No build step; every changed module's `?v=` tag in index.html is bumped in the release task (rts modules ?v=6, render.js ?v=3).
- The engine (js/*.js outside js/rts) changes only by the cut-box hook in render.js.
- Copy: "Cutaway on" / "Cutaway off"; group select: "N squads: click the map to send them, or drag from one of them to draw a path"; one squad: "Squad selected: click to add a point, or drag from it to draw a path".
- Cut height 1.2 m; footprint margin 0.2 m; at most 16 cut boxes.
- Path simplify: RDP 1.5 m, then drop points < 4 m from the previous (keep the end), at most 12; a line < 3 m is a click.
- Spots: rifle 3 across × 2 deep (1.6 m across, 1.5 m deep); rocket/engineer 3 across 1.8 m; sniper 2 across 2 m; tank/arty at the point; unwalkable spot → nearest walkable cell centre within 2 m, else the point.
- perf test stays within 1.3× tests/baseline.json.

## Review Focus

1. A cut building that collapses or is flattened while cut: its box leaves the list as soon as no man stands in it, or the site is dead (`cutawayFollowsSites`).
2. A drag from a selected squad that ends off the board or in the enemy zone: points snap or are dropped, no throw, no point off the board (`dragOffBoard`).
3. Spots for a squad whose last point is in a narrow alley: every spot is a walkable cell or the point itself (`spotsInAlley`).
4. Cutaway at night: cut houses draw with the night grade, and glass is cut too (covered by `cutawayShowsMen` run under Night as well).
5. Performance: spots computed once per plan, dots only when the plan is drawn; perf within 1.3×.

---

### Task 1: Spots and simpler groups

**Files:**
- Create: `js/rts/spots.js`
- Modify: `js/rts/routes.js` (startPlans: `plan.spots`; routeDir 'hold': men to their spots), `js/rts/ui.js` (drop G, `ui.form`, new select copy), `js/rts/main.js` (addGroupPoint default fan; keep the 'column' form internal for Task 3)
- Test: `tests/spots.test.js` (new); update `tests/formation.test.js` (columnMode → `noGKey`), `tests/fixes.test.js` (drop `RTS.ui.form`)

**Interfaces:**
- Produces: `spotsFor(type, x, z, dx, dz) → [[x, z], ...]` (one per man of a full squad; dx, dz the unit direction of the last leg; falls back as in Global Constraints). `lastSpots(p) → [[x,z],...] | null` for a placement whose route ends in the open (no occ, no breach), else null.
- routes.js: `plan.spots` set in startPlans from `lastSpots`; man k of the squad (in spawn order) walks to `plan.spots[k]` in 'hold' (`toward(u, spot, .4, out)`), else stands.

- [ ] Step 1: write `tests/spots.test.js` — `spotsLayout` (rifle: 6 spots, pairwise ≥ 1.4 m, the 3 across perpendicular to the leg), `spotsInAlley` (a point in a 2-cell alley of the Village: every spot walkable or equal to the point), `menTakeSpots` (a rifle squad sent 20 m into the open: 6 s after the plan turns 'hold', every man within 1 m of his spot); `noGKey` in formation.test (G leaves `RTS.ui.form` undefined and a group click fans out 4 m apart). Run: `node tests/run.js spots formation` — FAIL (no spots.js; G still toggles).
- [ ] Step 2: implement spots.js, plan.spots and the hold walk; drop G/form from ui.js; new copy.
- [ ] Step 3: run `node tests/run.js spots formation fixes routes push` — PASS.
- [ ] Step 4: commit "Men take their own spots at the last point; groups simply fan out (no G)".

### Task 2: Formation dots

**Files:**
- Modify: `js/rts/routedraw.js` (dots layer; `drawRoutes(placements, sel, alpha, aim)`), `js/rts/main.js` (`actions.preview(gs, x, z) → [{ team, spots }]` without changing any route), `js/rts/ui.js` (aim from `ui.hover` when squads are selected)
- Test: `tests/dots.test.js` (new)

**Interfaces:**
- Consumes: `spotsFor`, `lastSpots` (Task 1).
- Produces: `actions.preview(gs, x, z)` — the spots each selected squad would get for a click at (x, z) (group: the fanned points; a building: none for the squad going in); `counts()` gains `dots`.

- [ ] Step 1: write `dotsShowSpots` (aim at an open point with one rifle squad selected: 6 dots; click; run the battle until 'hold' + 6 s; each man within 1.5 m of a dot drawn while aiming), `dotsOnPlan` (after the click the plan draws 6 dots at the last point; none for a route ending in a building). Run — FAIL.
- [ ] Step 2: implement the dots layer (a small disc, 0.22 m radius, side colour lifted to white like the rings), preview, aim.
- [ ] Step 3: run `node tests/run.js dots ui formation` — PASS.
- [ ] Step 4: commit "Dots show where each man will stand, while aiming and on the plan".

### Task 3: Drawn paths

**Files:**
- Modify: `js/rts/select.js` (`simplify(pts) → pts`), `js/rts/ui.js` (press on a selected squad or its last waypoint starts a path; draft line; release → points), `js/rts/main.js` (`actions.addPath(gs, pts) → 'ok' | 'occupy' | 'breach' | 'assault' | 'refused'`), `js/rts/routedraw.js` (draft line)
- Test: `tests/paths.test.js` (new)

**Interfaces:**
- Consumes: addPoint / addGroupPoint (existing; 'column' form kept internal), spots (Task 1).
- Produces: `simplify(pts)` per Global Constraints; `addPath`: one squad — `addPoint` per point; a group — every point but the last through `addGroupPoint(gs, x, z, 'column')`, the last through `addGroupPoint(gs, x, z)` (fan, or the building rules).

- [ ] Step 1: write `simplifyKeepsShape` (an L of 60 samples → 3 points, corner within 1.5 m), `dragDrawsPath` (mouse drag from a selected squad along an L: 2–4 new points, the last within 1 m of the release point, all walkable), `dragFromGroundSelects` (a drag from empty ground still box-selects), `groupDrawnPath` (3 squads: shared middle points, ranks 0..2, last points 4 m apart), `dragOffBoard` (release off the board: no throw, no point outside 0..96). Run — FAIL.
- [ ] Step 2: implement.
- [ ] Step 3: run `node tests/run.js paths ui formation fixes` — PASS.
- [ ] Step 4: commit "Drag from a selected squad to draw its path".

### Task 4: Cutaway

**Files:**
- Modify: `js/render.js` (engine hook: `cutU = { boxes: { value: Array(16) of Vector4 }, n: { value: 0 } }` on lsMat and glassMat; fragment discard inside a box above 1.2 m), `js/rts/main.js` (call `stepCut(G.cut)` each frame; V key via ui.js), `js/rts/ui.js` (V)
- Create: `js/rts/cutaway.js` (`stepCut(on)`: the boxes of live sites with a living man inside, margin 0.2 m, at most 16)
- Test: `tests/cutaway.test.js` (new)

**Interfaces:**
- Produces: `G.cut` (boolean), `cutList() → [site index]` for tests.

- [ ] Step 1: write `cutawayToggles` (V on/off and the message; list = sites with men), `cutawayShowsMen` (squad in a house: blue pixels over the house with the cut ≥ 1.5× without; an empty house's pixels unchanged within 2 %; repeat under Night), `cutawayFollowsSites` (flatten the house: its box leaves the list). Run — FAIL.
- [ ] Step 2: implement.
- [ ] Step 3: run `node tests/run.js cutaway conditions ui perf` — PASS.
- [ ] Step 4: commit "V cuts open the buildings your men are in".

### Task 5: Release v0.5.0

**Files:** index.html (tags, brand v0.5.0, keys panel: V, drag; no G), README.md (input table, features, code layout: spots, cutaway; engine note: two hooks), shots (a cutaway shot, a drawn path with dots), the portfolio (scripts/ship-voxel-front.sh; case-study copy and gallery; constants version; `npm test`, `npm run build`).

- [ ] Step 1: the full suite: `node tests/run.js glass nav cover sites routes push occupy ui autofill buildings windows craters sniper formation fixes tankwall suppress smoke conditions engineers stalemate spots dots paths cutaway battle perf` — PASS.
- [ ] Step 2: commit "Round five: see inside, drawn paths, formation dots (v0.5.0)"; push; ship to the portfolio; its tests and build; commit and push the portfolio.
