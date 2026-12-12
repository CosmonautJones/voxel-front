# Firefights Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gunfire with the rhythm of a real firefight, deaths that read, and squads that hold at fighting range, fight from real cover upright, bound, flank, assault, fall back, throw and
dodge grenades, take attack and cover orders, and lay sandbags; hitboxes that match the bodies; flares that don't blind.

**Architecture:** A per-squad brain (`js/rts/tactics.js`) keeps contacts, computes fire superiority from the weapons'
own spread, scores options each second and sets each man's posture and spot; men keep their firing and moving code in
`units.js`. Bodies (`js/rts/body.js`) give the capsule, the visible aim point and the line-of-fire check. Cover search
(`js/rts/cover.js`) scores cells by how much of a standing body the world shields.

**Tech Stack:** Three.js r160 ES modules, no build; in-browser checks via `node tests/run.js`.

**Spec:** `docs/superpowers/specs/2026-12-12-firefight-design.md`

## Global Constraints

- Men never go prone or kneel. No `pinned` pose in `draw()`.
- Rifle effective range: where P(hit a standing man) ≈ 0.3 with the rifle's spread; hold distance ≈ 0.85 × range.
- Contact memory 8 s. Bound after 5 s with no line; bounds ≤ 10 m. Decisions held ≥ 1 s.
- Grenades: one a man (rifle, engineer); 8–22 m; fuse 2.5 s; no friendly within 6 m of the landing; men within 6 m run.
- Sandbags: two lines an engineer squad; 3 m × 1.3 m; 3 s to stack; spot ≤ 6 m off.
- Attack: click an enemy squad; Cover: Ctrl+click an own squad (long press on touch). Plain clicks unchanged.
- Flare light ∝ (height / 25)², at most half of today's 1,400.
- Perf check budget unchanged. Module tags stay `?v=10` for round 8.

## Review Focus

- A battle that never ends because both sides hold out of each other's sight (stalemate check, battle-ends checks).
- Men inside buildings (window slots): the brain must leave them at their windows, and grenades must reach them.
- Night and fog: sight shorter than effective range — holding must use what is seen, not the weapon's reach.
- Player route orders and `plan.forced` / `plan.dash`: a player's order still goes; the brain fights around it.
- Grenades landing on own men; dodging into the enemy's fire or off the board.

---

### Task 1: Bodies and flares

**Files:** Create `js/rts/body.js`; modify `js/rts/units.js` (unitHit, aim, draw, fire), `js/rts/conditions.js`
(flares); Test `tests/firefight.test.js`, adjust `tests/suppress.test.js`.

**Interfaces:** Produces `capsule(u) -> [ax, ay, az, bx, by, bz, r]`, `aimPoint(shooter, u) -> [x, y, z]` (highest
visible point of the capsule, else its middle), `clearLine(u, x, y, z) -> bool` (no friendly within 0.5 m of the line
in its first 90%).

- [ ] Checks `upright` (a pinned man's drawn body and capsule stand: capsule top ≥ 1.6 m), `hitWhereDrawn` (rounds at
  his head height 1.6 m hit; rounds 0.6 m to his side miss; rounds at a wall in front of him stop at the wall),
  `holdsFireThroughFriends` (a man with a friend 3 m ahead on the line does not fire), `flaresDim` (a flare at 3 m up
  lights the ground under it no brighter than at 25 m; peak intensity ≤ 700).
- [ ] Run: fail.  Implement.  Run firefight, suppress, cover, sniper, windows, craters, perf: pass (suppress's prone
  assertions become "runs to cover"; ruling).
- [ ] Commit.

### Task 2: Cover for men on their feet

**Files:** `js/rts/cover.js`, `js/rts/units.js` (thinkCover, pinned), `js/rts/nav.js` (shield test).

**Interfaces:** Produces `shield(x, z, tx, tz) -> 0..1` (share of four body points 0.3/0.8/1.2/1.6 m hidden from
(tx, tz) by blocks within 3 m), `findCover(u, tx, tz, r = 8) -> {x, z, shield, fire}` (fire: he can see over or step
to see).

- [ ] Checks `coverShields` (behind a 1.3 m wall shield ≥ 0.5 and fire true; behind a house corner shield 1 and fire
  via step-out; open field 0), `pinnedRunsToCover` (a pinned man with a wall 5 m off is behind it within 4 s and never
  lies down), `noCoverFallsBack` (pinned in the open with none within 8 m, he moves away from the threat).
- [ ] Run: fail.  Implement.  Run firefight cover suppress craters windows battle: pass.
- [ ] Commit.

### Task 3: The squad brain: contacts, holding at range, steady marks, keeping together

**Files:** Create `js/rts/tactics.js`; modify `js/rts/units.js` (acquire, stepUnit, moveUnit), `js/rts/routes.js`
(the 12 m fight trigger → effective range; hunt uses the brain).

**Interfaces:** Produces `stepTactics(dt, units)`, `squadOf(grp) -> {contacts, order, posture, sup}`,
`pHit(type, d, shield) -> 0..1`, `effRange(type) -> m`, `fire(grp, contact) -> rounds·hits/s`.

- [ ] Checks (already in `tests/firefight.test.js`): `holdsAtRange`, `fightsAtRange`, `keepsMarks`, `squadsTogether`,
  `settles` on Farmland and Village; plus `spreadsFire` (six men, three enemies in sight: no enemy has more than
  three of them on it).
- [ ] Run: fail (baseline in ledger).  Implement.  Run firefight battle stalemate push routes orders formation
  skirmish commander perf: pass.
- [ ] Commit.

### Task 4: Fire and movement: bound, flank, assault, fall back

**Files:** `js/rts/tactics.js`, `js/rts/units.js`.

- [ ] Checks `boundsWhenBlind` (contact behind a house, no line for 5 s: half the squad moves while half holds, never
  all at once), `flanksStrongCover` (contact in chest cover, even fight: the squad's firing positions end ≥ 45° off the
  line it came on), `assaultsPinned` (contact pinned: the squad closes to under 12 m), `fallsBack` (outgunned 1:3 and
  pinned: it ends further from the enemy, in cover).
- [ ] Run: fail.  Implement.  Run firefight battle stalemate skirmish commander missions perf: pass.
- [ ] Commit.

### Task 5: Grenades, and running from them

**Files:** `js/rts/tactics.js`, `js/rts/units.js` (lobbed projectile, fuse, burst through `blast`), `js/rts/config.js`
(`WPN.frag`).

- [ ] Checks `throwsAtCover` (a contact behind a 1.3 m wall at 15 m draws a grenade within 10 s), `noGrenadeOnFriends`
  (a friend within 6 m of the contact: none thrown), `fragBreaks` (a burst against a hedge removes blocks and kills
  a man at 1 m), `runsFromGrenade` (men within 6 m of a landed grenade are ≥ 6 m off when it bursts, if they can be),
  `intoBuildings` (a contact at a window draws a grenade that bursts inside the building).
- [ ] Run: fail.  Implement.  Run firefight suppress windows occupy battle perf: pass.
- [ ] Commit.

### Task 6: Attack and Cover orders, with marks

**Files:** `js/rts/ui.js` (clicks), `js/rts/main.js` (actions `attack(gs, g)`, `cover(gs, g)`), `js/rts/tactics.js`,
`js/rts/worldui.js` (marks), `index.html` (mark CSS).

- [ ] Checks `attackOrder` (click an enemy squad with a squad selected: `#mark-atk` floats over it; the squad fires
  only on it while it lives and ends within effective range in cover; the mark goes when it dies),
  `coverOrder` (Ctrl+click an own squad: the selected squad stays 6–10 m from it as it moves and fires on what fires on
  it; the blue mark floats over it), `plainClickSelects` (a plain click on an own squad still selects it).
- [ ] Run: fail.  Implement.  Run firefight orders ui hud skirmish: pass.
- [ ] Commit.

### Task 7: Sandbags

**Files:** `js/rts/tactics.js`, `js/rts/bases.js` or a new `js/rts/sandbags.js`, `js/rts/ui.js` (Build tray button),
`js/rts/main.js` (action `sandbag(g, x, z)`).

- [ ] Checks `sandbagsStack` (an ordered line goes up in ~3 s: 3 m × 1.3 m of blocks; shield behind it ≥ 0.5),
  `twoOnly` (a third is refused), `engineersLayUnderFire` (engineers covering a pinned squad with no cover lay one
  between it and the threat), `sandbagsBreak` (a rocket takes a hole out of one).
- [ ] Run: fail.  Implement.  Run firefight engineers bases production skirmish: pass.
- [ ] Commit.

### Task 8: Gunfire like a firefight

**Files:** `js/rts/units.js` (rifleShot, stepUnit), `js/rts/tactics.js`, `js/rts/fx.js` use only.

- [ ] Checks `clipsAndReloads` (a rifleman fires 8 rounds, then pauses ≥ 2 s before the next), `fireRhythm` (at 20 m+
  aimed shots ≥ 1 s apart; under 12 m quicker, ≤ 0.6 s), `suppressesLastSeen` (a squad bounding has its holding half
  firing at a contact's last-seen spot when it has no line, and that contact's meter rises), `tracersAndStrikes`
  (every 4th rifle round carries a tracer; a miss that hits a block or the ground leaves a dust puff).
- [ ] Run: fail.  Implement.  Run firefight suppress battle perf: pass.
- [ ] Commit.

### Task 9: Deaths that read

**Files:** `js/rts/units.js` (kill, stepDead, draw, hurt).

**Interfaces:** `hitZone(u, y) -> 'head' | 'chest' | 'legs'` from where on the capsule the round struck.

- [ ] Checks `deathByZone` (a head kill drops where he stood, ≤ 0.5 m; a chest kill is carried 0.5–1.5 m along the
  round's line and ends on his back; a leg kill goes to his knees first, then forward onto his front), `gunFalls`
  (a shot man's rifle lands apart from him), `flinch` (a man hit and not killed turns his torso away for ~0.3 s and
  keeps fighting).
- [ ] Run: fail.  Implement.  Run firefight battle perf: pass.
- [ ] Commit.

### Task 9b: A skirmish ends (added by the player: "no way to win skirmish? goes on forever")

**Files:** `js/rts/skirmish.js`, `js/rts/ui.js` (the strip), `tests/skirmishwin.test.js`.

Today a side loses only when its HQ building is brought down (`skirmishWinner`); a side with no men and no money
left, or an HQ nobody defends, goes on for ever.
- [ ] Checks `capturesHQ` (infantry of one side within 6 m of the other's HQ, none of its owner's within 12 m, for
  20 s: that side wins; an owner's man walking back in stops and resets the count), `captureShows` (the strip shows
  the count, as a bar filling over the HQ's corner of the strip, while it runs), `annihilation` (a side with no units
  and too little supply to buy the cheapest squad for 30 s loses), `stillDestroys` (bringing down the HQ still wins).
- [ ] Run: fail.  Implement in `skirmishWinner`: `SK.cap[t]` seconds held against side t, `SK.broke[t]` seconds without
  men or money.  Run skirmish commander ui perf: pass.
- [ ] Commit.

### Task 9c: Formation facing and shape (added by the player: "set a key to be able to rotate formation")

**Files:** `js/rts/select.js` (`formation`), `js/rts/main.js` (keys, the ghost), `tests/formation.test.js`.

- [ ] Checks `xTurnsFacing` (X while placing a move point turns the formation's facing 45° each press: the men's
  points, taken about their middle, turn with it), `zCyclesShape` (Z cycles line, wedge, column, staggered: a wedge's
  middle man is furthest forward, a staggered line alternates 2 m deep), `ghostShows` (while the button is down, a
  ghost point per man is drawn where he will stand), `keysSheetLists` (the keys sheet lists X and Z under Select & order).
- [ ] Run: fail.  Implement `formation(from, x, z, form, facing)`; facing null keeps today's (along the march).  Run
  formation orders routes ui: pass.
- [ ] Commit.

### Task 10: The whole suite, the README

- [ ] Full suite; fix regressions (each a ruling or a fix with its check).
- [ ] README: a Firefights paragraph (holding, cover, bounding, grenades, orders, sandbags) and the controls rows
  (click an enemy: attack; Ctrl+click a squad: cover it; Sandbags in the Build tray); tests/README lists firefight.
- [ ] Commit; the round-8 release (HUD plan Task 6) ships it.
