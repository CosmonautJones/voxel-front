# Voxel Front, round five: see inside, drawn paths, formation dots, simpler groups

## Why

The player's words, from the round-three feedback: "the ability to maybe transparent a house on toggle once units are
inside to see them would be nice. we should do path setting (multi-waypoint?) so you can direct them through specific
alleyways and such, and simplify the formation, show the formation as the little dots". Round four came first ("we'll
do this first then do the rest"); this round is the rest.

Each item takes friction out of the part of the game the player spends most time in: planning a battle in setup and
then watching it. Today a squad in a house disappears behind its roof; threading a route down an alley means clicking
every corner; a group's "line or column" key is a thing to learn; and nothing shows where the men will end up.

## Goals

- See the men inside buildings on demand, without losing the look of the board.
- Lay a winding route in one gesture.
- Groups need no formation key: they just fan out across where you send them.
- Before you click, see where each man will stand; after, see it on the plan.

## Non-goals

- Touch gestures for drawing paths (touch keeps tap and long-press as now).
- Formations chosen per squad, facing control, or orders during the battle.
- Upper floors: squads still hold ground floors only.

## Anti-goals

- A cutaway that changes how the battle plays (sight, cover and hits stay exactly as they are; it is a view).
- A drag that steals the selection box: dragging from empty ground must still box-select.
- Dots that lie: they must show where the men actually go.

## Decided

### 1. See inside (cutaway)

- **V** toggles the cutaway, in setup and in battle; a short message says "Cutaway on" / "Cutaway off". Off at start.
- While on, every building (site) with a living man of either side standing inside its footprint is drawn cut at
  1.2 m above the board (the window sills): its walls and glass above that height, and its roof, are not drawn inside
  its footprint (plus 0.2 m all round, so the wall tops are cut clean). Buildings with nobody inside stay whole.
- It is a view only: nothing in the voxel world, the nav grid, sight lines or physics changes. Falling pieces and
  debris are drawn as usual. Shadows stay as they are (the roof still shades the rooms), which keeps the lighting of
  the board steady as the cut comes and goes. *Builder's call, from the brainstorm: a dollhouse cut rather than
  see-through outlines.*
- Up to 16 buildings can be cut at once (more than any map has).
- Implementation: one engine hook. The world's voxel materials (`lsMat`, `glassMat` in js/render.js) get a shared
  uniform list of cut boxes (x0, z0, x1, z1) and a count; the fragment shader discards a fragment inside a box above
  1.2 m. The game fills the list each frame from the sites that have men in them.

### 2. Drawn paths

- In setup, with one squad or a group selected, a left press **on one of the selected squads** (within 1.5 m of one
  of its men) or on the last waypoint of a selected squad, then a drag, draws a path: a line in the side's colour
  follows the pointer over the ground.
- On release the line is simplified into waypoints (Ramer–Douglas–Peucker, 1.5 m tolerance; then points closer than
  4 m to the previous one are dropped, the end point is always kept; at most 12 points) and appended to the route(s),
  each through the same snapping as a click. A drawn line shorter than 3 m on the ground is a click.
- A left drag that starts anywhere else is the selection box, as now.
- **For a group:** the drawn points are shared: the squads follow the line one behind another (nearest first, the
  existing column pacing), and at the last point they fan out across the line of march as a group click does. A path
  ending on a building ends like a click on it (one squad goes in, engineers breach, the rest wait outside).
- The message on selecting a group says "N squads: click the map to send them, or drag from one of them to draw a
  path"; selecting one squad says "Squad selected: click to add a point, or drag from it to draw a path".

### 3. Where the men stand (formation dots)

- **Spots:** at a squad's last point (a route that ends in the open, not in a building or a breach) each man has his
  own spot, laid out across the direction of the last leg: riflemen 3 across and 2 deep (1.6 m across, 1.5 m deep);
  rocket teams and engineers 3 across, 1.8 m apart; snipers 2 across, 2 m apart; a tank or a howitzer at the point.
  A spot that is not walkable moves to the nearest walkable cell within 2 m, or else falls back to the point.
- When the squad holds its last point, each man walks to his spot (instead of stopping where he is when the leader
  arrives), then holds. Cover-seeking under fire works as now and takes priority.
- **Dots:** small round dots on the ground in the side's colour show the spots:
  - while aiming: with squads selected and the pointer over the ground in setup, the dots for each selected squad's
    spots if you clicked there (a group: each squad's fanned point); during a path drag, at the line's end;
  - on the plan: at each squad's last point, wherever the plan is drawn (setup, and battle with P).
- Dots are never drawn on an unwalkable spot.

### 4. Simpler groups

- The G key and the line/column choice go. A group sent with a click always fans out across the line of march, 4 m
  between squads (today's "line"). A drawn path gives the file-then-fan behaviour above.
- The keys panel and README lose G and gain V and the drag.

## Tests (each in the task that owns it)

- `cutawayToggles`: V turns it on and off; the cut list holds exactly the sites with men inside.
- `cutawayShowsMen`: with a squad in a house, a screenshot with the cutaway on shows more of the squad's colour over
  the house than with it off; a house with nobody inside renders the same either way.
- `dragDrawsPath`: a drag from a selected squad along an L-shaped line adds 2–4 waypoints, the last within 1 m of the
  release point, each on a walkable cell; a drag from empty ground still box-selects.
- `groupDrawnPath`: a drawn path for 3 squads: all share the middle points, ranks 0..2, and their last points fan out
  4 m apart.
- `menTakeSpots`: a rifle squad sent to an open point stands, after arriving, with every man within 1 m of his spot
  and the six spots at least 1.4 m apart.
- `dotsShowSpots`: the dots drawn while aiming at a point are where the men stand after a click there and the march
  (each within 1.5 m).
- `noGKey`: G does nothing; a group click fans out.

## Review focus

1. A cutaway house that collapses or is flattened while cut: the cut disappears with it (no hole floating over rubble).
2. A drag that starts on a selected squad and ends off the board or in the enemy zone: points snap or are dropped, no
   throw, no waypoint off the board.
3. Spots for a squad whose last point is in a narrow alley: spots fall back, men do not try to stand in walls.
4. The cutaway and night: cut houses at night are still drawn correctly (glass and the night grade).
5. Performance: the cut list and dots add no measurable cost to the battle step (perf test within 1.3× baseline).

## Approaches considered

- **See inside:** (a) a dollhouse cut in the voxel shader — chosen: cheap, per building, the look of a tilt-shift
  model; (b) coloured outlines through walls — cheaper but reads as a UI overlay, not a model; (c) hiding the
  building's voxels in the world grid — changes the world, rejected.
- **Drawn paths:** (a) drag from the squad, simplified into waypoints — chosen: the waypoints stay editable with
  right-click undo; (b) a freehand path followed exactly — more data, no undo by point, men cut corners anyway.
- **Formation:** (a) fixed spots per type at the last point — chosen: honest dots, neater arrivals; (b) dots only, men
  as now — the dots would lie.
