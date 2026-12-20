# The front line: design

## Why

The player: "I want a visible front line in Voxel Front. What I'm after is fighting for the front, pushing the
assault toward the enemy and their base, and seeing at a glance where things need to move. Draw a line on the ground
where the two sides' foremost troops meet, tint each side's ground behind it, and have it move as the fight moves, so
a bulge or a breakthrough shows. Start with Frontlines and Skirmish. It is a display only: the simulation shouldn't
read it. It has to stay readable through the tilt-shift, at night and in fog, and on a phone, and stay inside the perf
budget."

A throwaway (scratchpad `spike/frontline-spike.js`, not in the repo) was shown over a live Village battle and on the
910-man Iron Junction. What it taught:

- A gold line with a dark edge over a light tint reads by day, reads best at night, and holds up on a phone.
- **In fog it washes out.** Fog is a post-process pass (`post.js` `fogU`) that greys everything, the line included.
- **Lone stragglers make small islands**: one man far ahead draws his own little ring of blue ground.
- Measuring by brute force cost 60–86 ms on 910 men. A two-pass chamfer distance sweep over a 2 m grid gives the same
  picture in 0.6 ms (5 ms the first time).
- The texture was uploaded every frame; it only needs uploading when the field moves.

## Goals

1. A line on the ground where the two sides' foremost troops meet, with each side's ground tinted behind it (blue
   behind blue, red behind red), in **Frontlines and Skirmish**.
2. It follows the fight smoothly, so a bulge or a breakthrough shows as a bend or a tongue of colour.
3. Readable through the tilt-shift, by day, dusk, night and in fog, at desktop and phone sizes.
4. **Display only.** No simulation module reads it; a battle plays out identically with it on or off.
5. Inside the perf budget: at most 1 ms of main-thread work per measurement on a 900-man board, one draw call,
   texture uploads only when the field changes.

## Non-goals

- No gameplay effect: no income, morale or AI decision reads the line.
- Not in plain Battle mode for now (it can be switched on there later if it proves itself).
- No other "push toward the enemy base" aids in this piece of work (see Later, below).

## Approaches

- **A. Where troops stand right now (proposed).** Every 0.25 s each side's distance to its nearest man is measured
  over the board; the line is where the two distances are equal, and ground nearer one side is tinted that side's
  colour. When troops pull back, the line follows them back. Simple, always true, and what the throwaway showed.
- **B. Ground stays yours until retaken.** Each cell remembers the last side whose front passed over it and keeps that
  colour until the other side's front passes over it. Shows gains and losses over the whole battle, but can show
  ground as "held" that nobody is near, needs more state, and is harder to read when both sides are spread thin.
- **C. Territory from control points only.** Colour the ground by which side holds the nearest point. Cheap, but it
  isn't where the troops meet, so a breakthrough between points never shows. Dropped.

**The player picked A**: "I think it'd be better for a front line to be established by advanced from units. So where
they are currently makes the most sense."

## Design (for approach A)

- **Module:** `js/rts/frontline.js`, display only. `main.js` creates it and calls `stepFront(dt)` from the render
  loop, after the simulation step. It reads `units` (alive, team, x, z) and nothing else from the simulation. No
  simulation module imports it.
- **Grid:** 2 m cells over the whole board (48×48 on the small maps, 112×112 on the grand ones).
- **Hills and craters:** the grand maps have relief (`terrain.js` `heightAt`), so the plane has one vertex per cell,
  draped 0.16 m over the ground as it lay before any crater (`heightAt` + `craterDepth`, i.e. hills only). Draped over
  the cratered ground, a vertex at a crater's bottom pulled the plane under the crater's edge and cut the line (ground
  up to 0.67 m through it after 60 craters on Sunspire). Over the undug ground nothing rises through it: a rim stands
  at most 0.15 m proud. The drape is done when the line snaps (a fresh battle, the line switched back on), not on a
  timer, since the hills never change in a battle.
- **Measure every 0.25 s:** for each side, a two-pass 8-neighbour chamfer distance transform from the cells its men
  stand in. Side score = (distance to red − distance to blue) / 14 m, clamped to −1…1. A "near" value fades the drawing out
  where either side is more than 28 m away (fully gone at 48 m), so the contested ground is what stands out. On the
  line both distances are equal, so the line itself shows once the two fronts are within about 96 m of each other;
  before that only the tint shows, at 35%. A side with nobody on the board (between Frontlines waves) draws nothing.
- **Stragglers:** a man counts only if another living man of his side is within 8 m. A lone man cannot make an island.
  A tank or a gun is a squad of one, so it always counts: an armoured breakthrough shows.
- **Movement:** the drawn field glides toward the measured one (k = 1 − e^(−3·dt)), so the line moves, not jumps.
  The texture is uploaded only when some cell has changed by more than 1/255.
- **Drawing:** one plane just above the ground (0.16 m, polygon offset, no depth write, not tone-mapped, drawn first of
  the see-through layers so smoke, unit rings, rank chevrons and routes draw over it), a shader
  reading the field texture:
  - a gold core about 3 screen pixels wide (4 on touch screens), measured with `fwidth`, with a dark edge either side;
  - side tint at 0.26 strength behind the line, in deep hues (blue 0.08/0.2/0.55, red 0.55/0.12/0.06). The
    throwaway's light tints lifted the shadows under them and washed the ground out; deep hues shift its colour and
    keep the shadows. Far from the fight the tint drops to 35%.
- **Fog:** the shader reads the fog flag (`post.js` `fogU`). In fog the core goes 1.5× wider and deep orange, the dark
  outline twice as wide and fully opaque, and the tint up to 0.34, so it survives the post-process greying (checked
  against fog screenshots on desktop and phone).
- **When it shows:** during the battle phase only (not in setup, not on the end screen) in Frontlines and Skirmish.
- **Switch:** the `G` key, which is free (B, C, F, H, L, P, T and V are taken), toggles it, and it is listed on the keys
  sheet. Off by default (2026-12-20: the player found it "a bit much"); `G` or the Front line button in Settings,
  which phones can reach, turns it on for Frontlines and Skirmish.

## Tests (`tests/frontline.test.js`)

- `betweenArmies`: two squads 40 m apart: the line crosses the gap between them, not behind either.
- `followsTheFight`: move one squad 20 m forward; within 2 s the line has moved forward with it.
- `bulgeShows`: one squad pushes ahead of a line of three: the line bends forward around it.
- `noStragglerIsland`: one lone blue man deep in red ground: no blue tint around him.
- `displayOnly`: the same seeded battle run with the line on and off ends with identical unit positions and health;
  and no simulation module imports `frontline.js`.
- `offByDefault`: off on a fresh page; the Settings button turns it on.
- `onlyInBattle`: hidden in setup and Battle mode; shown in Frontlines and Skirmish battles; `G` toggles it.
- `cheap`: one measurement on Iron Junction with 900 men takes under 1 ms after warm-up; no texture upload when
  nothing moved.
- `readable`: screenshots by day, at night, in fog and at phone size, checked by eye at first, then pinned with a
  pixel-contrast check between the line core and the ground beside it.

## Left to the builder

- The exact colours of the line edge and tints, within the throwaway's look.
- How the field texture is laid out (the throwaway used R = side score, G = near fade).

## Later (not in this work)

Ideas given to the player for making "push toward the enemy base" clearer in Frontlines, each its own piece of work:
an operation strip (own base → objectives → enemy base, with the front's position on it and the distance to the
flag), a per-wave high-water mark on the ground, blue arrows from the front toward the objective, a pulse where the
line is giving way, and the enemy base marked at the board's edge.
