# Voxel Front, round four: night and fog, smoke, engineers, suppression

Agreed in conversation on 2026-12-10. Five pieces: battle conditions (night with flares, fog), smoke grenades,
engineers who breach walls, suppression in place of the window ducking, and an end to house-camping stalemates. The
see-inside toggle for occupied houses, press-and-drag path drawing, formation dots and simpler formations are the
next round, not this one.

## Why

The user wants battles that play out differently depending on what they plan: crossing an open street should be a
problem you solve (smoke, a breach through a side wall), the light and weather should change how the fight goes, and
men under fire should react in a way you can read at a glance. They found the window ducking (men bobbing up and
down below the sill every second) fussy and asked to keep it simple; suppression replaces it.

**The player plans; the soldiers carry it out.** All orders are still given in setup. Smoke and breaches are marked
on routes by the player (the user's choice, option "a"). Squads given no such orders, including Auto-fill's, use
smoke on their own, and Auto-fill plans breaches for its engineers.

Goals:
- A night or fog battle is visibly and tactically different from a day one: men see much less, and flares and fires
  matter.
- A planned smoke screen lets a squad cross ground it would otherwise be shot up on.
- Engineers open a new way into a building, and the squads sent into it use it.
- A man under heavy fire goes down and stops pushing; the player can see who is pinned.
- Two sides holed up out of each other's sight end in a fight, not a five-minute stand-off.

Anti-goals (carried from earlier rounds and new): units that look stupid (bobbing, standing in doorways, pressed
against walls, walking into their own charge); controls that need many clicks for a simple thing; a battle step that
breaks the perf test's 1.3× budget; a night so dark the player can't see the battle; fog that hides the board from
the camera.

Non-goals: player orders during the battle; new controls beyond the ones below; objectives or win conditions other
than deathmatch ("we'll keep the deathmatch for now"); upper floors; flare or smoke as separate units or cards.

## 1. Conditions: day, dusk, night, fog

What exists: three looks (Afternoon, Dusk, Night) cycled with L, purely cosmetic. Sight is each type's `sight` (34 m
riflemen, 60 m snipers, 42 m tanks). The scene fog is set far beyond the board (170–900 m) because the camera sits
46–100 m away.

Decided:
- **A Conditions row** in the Battlefield panel, under the maps: Day, Dusk, Night, Fog. It is part of the battle's
  setup like the map: chosen in setup, kept through Edit and Rematch, fixed during a battle. L cycles it in setup
  only (it does nothing in battle; *builder's call, from the review*). Day and Dusk play the same (Dusk is a look).
  Night and Fog change sight.
- **Night:** the existing Night look. Every unit's sight is cut to 15 m, except toward a target that is **lit**: inside
  a burning flare's light, or within 6 m of a fire (the blast fires that already burn). A lit target is seen at the
  unit's full sight.
- **Muzzle flash gives away the shooter, not a clear shot** (*builder's call, from the review*: if a flash made the
  shooter fully visible, every night firefight would play at day ranges and flares would never be needed). A man who
  fired in the last second can be **fired back at blind** out to the shooter's full range — the same blind fire tanks
  and rocket men already use at a wall a seen enemy is behind, with about three times the spread — but he is not
  "seen": he is not a clear target, and being shot at by him counts as fire from an unseen enemy (which is what
  sends a flare up). The howitzer still fires on whatever its side has
  spotted. The board must stay readable: the player can always see the units (team rings, tracers and window glow
  already help; the builder may raise ambient light for the player's view as long as the units' sight rules hold).
- **Flares:** each rifle and engineer squad carries 2. At night, a squad that takes fire from an enemy none of its men
  can see fires one: it goes up from the squad toward the side's threat point (the mean of recently spotted enemies,
  else the enemy zone; `threatPoint` in routes.js), bursting about 25 m up and 15–20 m out, and drifts down over about
  15 s. Its light reaches about 30 m on the ground. A real light (a small fixed pool, at most 4 burning at once; a
  squad does not fire while 4 are up). Not fired by day or in fog (fog: no use).
- **Fog:** a pale, low-contrast look (lighter, desaturated, the far half of the board softly hazed; the camera's
  view of the near board stays clear — do not use plain distance fog, which would hide the board from a camera 46–100
  m away). Every unit's sight is cut to 18 m; no exceptions. Optional: drifting fog banks as particles.
- Tests: at night a rifleman does not see an unlit enemy at 25 m and does see it at 12 m; he sees it at 25 m once it
  fires or a flare lights it; a squad shot at by an unseen enemy at night fires a flare and not by day; in fog sight
  stops at 18 m; the conditions survive Edit and Rematch.

## 2. Smoke grenades

Decided:
- **Marking (player):** with a squad selected, clicking one of its own numbered waypoint rings toggles a smoke mark
  on it (a small smoke-puff icon over the number). No new keys. A squad has 2 grenades, so at most 2 marks; a third
  click on an unmarked ring says "No more smoke grenades". Infantry only (riflemen, rockets, snipers, engineers);
  tanks and howitzers can't be marked.
- **Throwing:** when the squad's leader reaches a marked waypoint, one man throws a grenade along the next leg: the
  cloud starts 8 m ahead on that leg (or at the next waypoint if it is nearer). If the marked point is the last one,
  the grenade goes toward the side's threat point instead. The squad does not stop.
- **The cloud:** grows over about 2 s to roughly 6 m across and 3 m tall, holds about 20 s, then thins over 5 s,
  drifting slowly with a fixed per-battle wind. While thick it **blocks sight**: a line of sight passing through a
  cloud's thick core is blocked, the same as a wall; looking at someone standing in the cloud is blocked too. Bullets
  and shells pass through smoke (it hides, it doesn't stop). At most about 12 clouds at once; drawn with the existing
  dust or fx particles in soft white-grey.
- **Squads without orders** (any squad whose route has no smoke marks, including Auto-fill's): a squad on the move
  that comes under fire it can't return (a man hurt or pinned and no man of the squad has the shooter in sight)
  throws one of its grenades between itself and the threat point, at most one every 15 s.
- Tests: a ring click toggles the mark and a third mark is refused; a marked squad throws at its marked point and a
  cloud appears ahead on the next leg; a rifleman's sight line through a thick cloud is blocked and is clear again
  after the cloud thins; a crossing under fire with smoke loses fewer men than the same crossing without (seeded, same
  setup; allow for the battle not repeating exactly — compare means over a few runs or use a deterministic setup).

## 3. Engineers

Decided:
- **A sixth unit card:** Engineers. Three men, cost about 260, rifle-like carbines (range about 20, sight like
  riflemen), each carrying a charge. A voxel model with a backpack and a satchel (team colours as the other
  soldiers). Keys become 1–6 (the "wide" odd card goes away).
- **Planning a breach (player):** with an engineer squad selected, clicking a wall of a building plants a breach
  marker on that wall (a small charge icon drawn on the wall's face, with the usual dashed route to it). It ends their
  route, like sending a squad into a building ends its route. One breach per engineer squad. A click on a building with
  engineers selected is always a breach, never an occupy (engineers don't hold buildings). A wall that can't be
  breached (not part of a building, too thick, the board's edge) is refused with a message.
- **Breach and assault together** (*builder's call, from the review*): a squad sent into a building that has a
  planned breach (by its own side's engineers) goes in through the breach, not the door. It goes to a waiting spot
  about 8 m out from the marked wall, off to one side and outside the charge's reach, waits for the blast, then goes
  in through the hole. If the engineers die before the charge blows, or nothing has blown 25 s after the squad
  reached its waiting spot, it uses the nearest door instead. The "committed within 8 m of a door" rule does not apply
  while it waits.
- **A group with engineers** (box-selected) and a building click: the engineers plant a breach on the wall facing the
  group (the wall whose outside is nearest the group's centre), the nearest other infantry squad is sent in (through
  the breach, as above), and the rest stop outside as now.
- **Carrying it out:** the squad walks to the outside of the marked wall, stops, one man sets the charge (about 4 s,
  kneeling, a small blinking light), then the squad backs off about 6 m along the way it came. 3 s later the charge
  blows: a directed blast at about 1 m height that opens a hole about 2 m wide and 2.2 m tall through that wall and
  little else (it must not bring the house down on its own; a weak house may still collapse under the structural
  solver, which is fine). The engineers then hold where they are, under the normal hold rules.
- **The hole is a doorway:** the new opening is registered as a door of that building, so squads sent into the
  building take whichever entrance is nearer along their path (the existing flow fields do that once the hole is
  walkable and marked as a door), and the doorway rules (no window slot in it, wait beside it) apply to it.
- **If the engineers die or the wall is already gone** before the charge is set, the breach is simply off; a dead
  engineer's charge does not go off.
- **Auto-fill** (*builder's call, from the review*): at most one engineer squad per army, and only when it also sends a
  squad into a building; when it buys engineers it makes sure one building order exists (the nearest-to-middle
  building on its half, as the building orders already choose). The breach goes on that building's wall whose
  outside faces most toward Auto-fill's own deployment zone (the wall the attackers come up to), unless that wall
  holds the front door, in which case the next best-facing wall.
- Tests: a wall click with engineers selected makes a breach marker and refuses a second; engineers reach the wall,
  plant, back off and the wall has a hole about 2 m wide afterwards; the building still stands (a sturdy house); the
  hole's cells are in the site's doors and a squad sent in from the hole's side goes in through it; killing the
  engineers before planting means no blast; Auto-fill gives its engineers a breach on a building it occupies.

## 4. Suppression (replaces ducking)

What exists: men at windows and men down in craters duck every 1.2 s (`u.duck`), lowering their aim point and hit
box. The user found it fussy.

Decided:
- **No more bobbing.** Men at windows stand at the window while they hold it; the wall below the sill already covers
  their lower half (shots hit the wall first). Men in a crater stay low the whole time (the crater crouch), so a
  crater still hides them from men on open ground (the craters round's `craterHides` must still hold). The `duck`
  cycle and its rendering go.
- **Suppression meter** per man, 0 to 1:
  - An enemy bullet or machine-gun round passing within about 1.5 m of him (and not hitting him): +0.12. A sniper
    round: +0.3. A shell, rocket or howitzer blast landing within twice its splash radius: +0.3 to +0.6 by distance.
  - It drains at about 0.25 a second once 1.5 s have passed without new fire.
- **Pinned** above 0.6 (until it drains below 0.3): he goes prone (lies flat, a pose the player can read at a
  glance; a small grey chevron over him is optional), his hit box and aim point drop to about 0.3 m, he does not
  advance, and he fires slowly and badly (about half his rate, double his spread). A man at a window who is pinned
  drops below the sill (crouched, can't be seen or hit through the window) until he recovers.
- **A man in a crater** (*builder's call, from the review*) lies low and hidden while not firing; when he has a target
  and is about to fire he rises to the crater crouch, and can be seen and hit while he is up. No timed look-about
  cycle. So a man in a crater trades fire like anyone else, but is a small, brief mark.
- **Squads:** a squad on a route whose leader is pinned, or with half or more of its men pinned, holds where it is
  until they recover; this counts as "waiting", not as being stuck (the 6 s stuck rule must not fire). This works
  alongside the existing fight-stop rule.
- Tanks and howitzers are never suppressed.
- Tests: a burst of near misses pins a man, he goes prone and recovers after the fire stops; a pinned man is much
  harder to hit than a standing one (same fire at both); a pinned squad stops advancing and goes on after; men at
  windows no longer change height between shots; `craterHides` still passes.

## 5. Ending house-camping stalemates

What exists: a squad holding a point goes hunting after 20 quiet seconds; a squad inside a building holds forever.
Two sides in far-apart houses wait out the 5-minute clock, and the stronger army wins on points.

Decided:
- If **no unit on either side has seen an enemy for 60 s** — counted from the last time anyone saw an enemy, or for
  90 s from the start of the battle if nobody has seen anyone yet (*builder's call, from the review*: at night or in
  fog the armies need longer to find each other, and planned building holds should not be thrown away before the
  first contact) — the **stronger side** (by `strength`) attacks: all its
  squads with plans — holding a point or holding a building — give them up and hunt, under the existing hunting
  rules. The weaker side keeps holding. The player is told ("Blue goes on the attack").
- If the sides are within 5% of each other, both attack.
- The five-minute rule stays as the last resort.
- Tests: two squads in far-apart buildings, out of sight of each other: after about 60 s the stronger one leaves its
  building and the battle ends in a fight before five minutes; a battle with contact never triggers it.

## Constraints

- Zero-build Three.js r160 ES modules, as now; no new dependencies.
- The battle step stays within the perf test's 1.3× budget (the baseline is in tests/baseline.json). Smoke sight
  tests run for every sight check, so they must be cheap (a handful of clouds, segment-against-sphere).
- Lights: a fixed pool (adding and removing lights recompiles every material). At most 4 flare lights.
- The repository is now github.com/CosmonautJones/voxel-front (this game alone): `index.html` is the page; tests run
  with `node tests/run.js <names>`.
- Every module tag in index.html's import map is bumped once for the round.
- Tests use the existing in-browser harness (`window.RTS`, `RTS.tick`, Playwright mouse for real UI clicks). Watch
  each new test fail before writing the code it tests.

## Approaches

The user chose the shape of each feature in conversation; the build choices below are the builder's calls, stated
so they can be checked.

- **Who triggers smoke and breaches:** (a) the player marks them on routes in setup, squads without orders improvise
  — chosen by the user; (b) the soldiers decide everything — rejected: less to plan, and planning is the game.
- **Stalemates:** (a) an objective in the middle — set aside, deathmatch stays for now; (b) squads leave buildings
  when bored — folded in as "the stronger side attacks after 60 s without contact", so the weaker side still gets
  to defend; (c) free shelling of occupied buildings — rejected as random.
- **Smoke blocking sight:** analytic clouds (spheres) tested against each sight line — chosen: few clouds, cheap,
  exact enough; a voxel smoke volume in the grid — rejected: costly and the grid is for solids.
- **Night lighting:** a small fixed pool of real point lights for flares, plus the existing glow for fires and
  windows — chosen; baked or sprite-only light — rejected: it would not light the voxels, which is the look.
- **Suppression:** a per-man meter fed by near misses found during the shot step — chosen; a per-squad meter —
  rejected: a man-level pose is what the player reads.
- **Breach:** a directed blast at a wall plus registering the opening as a door — chosen; carving an exact door
  shape — rejected: the blast is the point, and the existing nav already treats a gap as walkable.

## Left to the builder

The exact numbers above marked "about" (tune for feel, keep the tests' thresholds honest), the engineer and flare
models, the smoke and fog particle look, how the prone pose is drawn, the smoke and breach icons, the per-battle wind,
the message texts, and file layout (e.g. a new `js/rts/smoke.js`, `js/rts/flares.js`, or one `js/rts/conditions.js`).
