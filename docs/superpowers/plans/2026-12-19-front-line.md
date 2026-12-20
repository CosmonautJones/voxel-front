# Front line Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A line on the ground where the two sides' foremost troops meet, each side's ground tinted behind it, in
Frontlines and Skirmish battles, display only.

**Architecture:** One display module, `js/rts/frontline.js`: a pure measurement (chamfer distance per side over a 2 m
grid) and a draped ground plane with a shader that reads the measured field from a texture. `main.js` calls it from
`frame()`; `ui.js` binds `G`.

**Tech Stack:** Three.js r160 ES modules, no build; tests are Playwright pages driven by `tests/run.js`.

**Spec:** `docs/superpowers/specs/2026-12-19-front-line-design.md`

## Global Constraints

- Display only: no simulation module imports `frontline.js`; it never calls `Math.random` or writes to a unit.
- At most 1 ms per measurement on a 112×112 grid with 900 men, after warm-up.
- One draw call; the texture is uploaded only when a texel changed.
- Shown in the battle phase of Frontlines and Skirmish only; `G` toggles it; on by default.
- Line core about 3 px (4 px on touch screens); in fog 1.5× wider and deep orange, tint 0.34 instead of 0.26.

## Review Focus

- A side with one man left (no pairs): it must still have ground, not vanish.
- No men on the board at all (between Frontlines waves): nothing drawn, no NaN.
- Hills on the grand maps: the plane must not be buried under a slope.
- Switching map or mode mid-session: the plane and field must reset, not glide in from the old battle.
- The `G` key during Frontlines setup is swallowed by the key filter; that is fine (the line is hidden in setup).

---

### Task 1: Measurement

**Files:** Create `js/rts/frontline.js`; Test `tests/frontline.test.js`, `tests/names.txt`, `tests/README.md`

**Interfaces:**
- Produces: `measureField(men, N, cell, out)`: `men` is an array of `{x, z, team, alive}`; `out` a Float32Array of
  `N*N*2` (score, near) per cell, row-major with row = z. Score = clamp((dRed − dBlue) / 14, −1, 1); near =
  1 − clamp((max(dB, dR) − 28) / 20, 0, 1). A man counts only with a living teammate within 8 m, unless no man of his
  side has one, in which case all that side's men count. Returns the number of men counted.

- [ ] Tests (`betweenArmies`, `bulgeShows`, `noStragglerIsland`, `lastManHasGround`, `cheap`) on the module imported
  in the page, using synthetic men; watch them fail (module missing).
- [ ] Implement; watch them pass.
- [ ] Commit.

### Task 2: Display and wiring

**Files:** Modify `js/rts/frontline.js`, `js/rts/main.js` (`frame()`), `js/rts/ui.js` (`bindKeys`), `index.html`
(keys sheet); Test `tests/frontline.test.js`

**Interfaces:**
- Consumes: `measureField`.
- Produces: `front = { on: true, mesh, uploads, shown }`; `stepFront(show, dt)`; `frontWanted({phase, mode, run})`;
  `snapFront()` (measure and jump, for tests); `fieldAt(x, z)` → `[score, near]` of the drawn field.

- [ ] Tests (`followsTheFight`, `onlyInBattle`, `gToggles`, `displayOnly`, `stillNoUpload`, `draped`,
  `readable`) and watch them fail.
- [ ] Implement; watch them pass; run the quick set with `node tests/par.js --quick`.
- [ ] Screenshots by day, night, fog and phone; look at them; send them to the player.
- [ ] Commit and push.
