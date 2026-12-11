# Voxel Front

A tilt-shift battle simulator on a destructible voxel engine.

**Play it:** https://travisjohnjones.com/voxel-front/index.html ([case study](https://travisjohnjones.com/work/voxel-front)), or run it locally (below). Version 0.5.0: the battle simulator, rounds 1–5.

![Voxel Front on the Farmland map](shots/voxel-front.jpg)

| | |
| --- | --- |
| ![Both armies' plans on the Village: flanks, and squads sent into the houses nearest the middle](shots/vf-plans.jpg) | ![Blue riflemen holding a house, firing from its windows](shots/vf-house.jpg) |
| ![Shell holes in the grass and the road after a barrage, with the fight going on round them](shots/vf-craters.jpg) | ![Three rifle squads and a tank boxed together and sent on two legs in a line](shots/vf-line.jpg) |
| ![A night battle on the Village under the light of a flare](shots/vf-night.jpg) | ![A rifle squad running a street under its own smoke screen](shots/vf-smoke.jpg) |
| ![Engineers pulling back from the doorway their charge has just blown in a wall](shots/vf-breach.jpg) | ![A house cut open with the cutaway, the blue riflemen inside it in plain view](shots/vf-cutaway.jpg) |
| ![A path drawn down a lane for three squads, with dots where each man will stand at its end](shots/vf-path.jpg) | |

A miniature war on a table top, seen through a tilt-shift lens. Two armies, blue
in the west and red in the east, are set out in their deployment zones; press Fight and they find their way to
each other through a destructible village, old town or farmland. Shells open walls, tanks ram through hedges and
houses, and a building that loses enough of itself comes down under the engine's structural solver. Before
the fight you can plan each squad's route, mark where it throws smoke, send infantry into buildings to hold them and
engineers to blow new ways in, and choose to fight by day, at dusk, at night or in fog. Economy and base building
come later.

| Input | Action |
| --- | --- |
| 1–6 | Pick a unit: riflemen, rocket team, tank, howitzer, sniper team, engineers (during the battle: 1–4 set the speed ½×, 1×, 2×, 4×) |
| Click the board | Set the unit down. The zone decides the side: the west zone is blue's, the east red's |
| Click a squad | Select it to plan its route: click the map for waypoints, a building to hold it (for engineers, a wall to blow). Click one of its own waypoints to mark smoke there. Right click undoes a point; Esc lets go |
| Drag from a selected squad | Draw its path: the line becomes waypoints when you let go (for a group, a shared path that fans out at the end) |
| Drag a box | Select every squad of one side inside it, then click the map to send them together, fanned out across the march |
| V | Cutaway: cut open the buildings men are in, to see them inside |
| Right click a squad | Take it back (a long press on a touch screen) |
| Tab | The side Auto-fill and Clear act on |
| Space | Fight; during the battle, pause |
| Mouse wheel, right drag, shift or middle drag | Zoom, turn, pan (WASD pans, Q/E turn, R/F tilt) |
| P | Show plans in battle |
| C | Director camera, which follows the fighting |
| T, L | Tilt-shift on or off; the conditions (Day, Dusk, Night, Fog), set before the battle |

- **Units:** riflemen (six to a squad) fire only on what they can see. A rocket team fires into the wall an enemy
  was just seen behind and is the answer to tanks. Tanks fire on armour and walls, rake infantry with the coax gun and
  run them over. The howitzer stays behind its own troops and lobs shells at anything its side has spotted.
- **Snipers:** a team of two that sees 60 m and shoots 70 m, slowly, and a hit kills a man outright. They pick a
  spot in cover within 10 m and stay there, and after 40 quiet seconds go looking. They leave tanks alone and go for
  rocket teams first. In a building they hold windows like riflemen. Auto-fill adds at most one team a side.
- **Casualties:** soldiers come apart into the blocks they are built from. A close shell or rocket throws helmet, head,
  torso, arms, legs and rifle separately. A nearer miss takes the legs and sends the rest cartwheeling. A rifle bullet
  can take the head. A tank simply flattens them. The pieces bleed as they tumble and leave blocky splats where they
  land, and they clear away after about 40 seconds.
- **Plans:** before the fight, click a squad and then the map to give it waypoints to march through. Squads on a route push
  on, firing as they go, and stop to fight only when an enemy they can see is within 12 m or they have lost half
  their men. At the last point they hold, and after 20 quiet seconds go hunting. Squads without a route hunt the
  nearest enemy as before. Routes fade as the battle starts; P shows them again.
- **Line of sight and cover:** everyone fires only on what they can see; walls, hedges and buildings block the view
  (glass does not), and bullets are real projectiles that hit whatever is in the way. Riflemen in a fight look for a
  wall, hedge or car between them and the enemy and crouch behind it, so they are harder to hit.
- **Suppression:** rounds that crack past a man, and blasts close by, wear his nerve down; enough of them and he is
  pinned, flat on the ground (or below the sill at a window), firing back at nothing until it eases. He can still
  crawl to cover a few metres away. A squad whose leader or half its men are pinned holds where it is.
- **Smoke:** every infantry squad carries two smoke grenades. Click one of a selected squad's own waypoints to mark
  smoke there: when its leader reaches the point he throws a cloud along the next leg, shifted toward the enemy, and
  the squad runs that leg without stopping. At the last point he throws it toward the enemy. A squad on its way that
  is being hit by fire it cannot see throws one by itself. A cloud blocks sight for about 20 s, drifts with the wind
  and thins away; it never forms inside a building.
- **Conditions:** Day, Dusk, Night or Fog, chosen in setup (L, or the row under the maps). At night men see 15 m, and
  anything lit by a fire or a flare at their full sight; a man who fires gives his position away for a second, and
  blind fire at the flash goes wide. Rifle and engineer squads carry two flares each and send one up toward the enemy
  when they are hit by fire none of them can see; a flare climbs, lights 30 m round it and drifts down for 15 s. In
  fog men see 18 m and the board fades into the haze.
- **Engineers:** a squad of three sappers. Select them and click a building's wall: they walk to it, one man kneels and
  sets a charge (a red light blinks), they pull back 6 m and it blows a doorway about 2 m wide. The hole is a door from
  then on. Send them in a group with riflemen at a building and the engineers take the wall facing the group while the
  riflemen wait off to one side, then go in through the hole as it blows. The charge is called off if the engineers are
  all killed first or the wall is already open. Auto-fill buys one squad when it sends a squad into a building.
- **Buildings:** a route that ends on a house, office, tower or barn sends infantry in through the door. They take
  the windows facing the enemy and fire out of them, one squad of a side to a building, and the squad moves to windows
  that can see the enemy when he comes round the side.
  Doorways are kept clear: a squad within 8 m of the door goes straight in rather than stopping to fight, and a man
  whose door is busy waits beside it, not in it. Bring the building down and they come out hunting.
- **Craters:** shells and rockets dig the ground. A heavy shell leaves a bowl about 3.5 m across and 0.75 m deep, and
  holes that overlap get deeper. A man lying in a crater is hidden from fire at ground level and is hard to hit, and
  riflemen use craters as cover. Churned ground slows everyone down, vehicles most. Blocks that fall into a hole fill
  it, and nothing digs under a building.
- **Formations:** drag a box round squads to select them together (of the side with more squads in the box), and a
  click on the map fans them out 4 m apart across the line of march. The group keeps pace on the way: a squad that
  gets more than 6 m ahead waits for the rest. Clicking a building sends the nearest infantry squad in and the rest
  stop outside it. At its last point each man has his own spot (riflemen three across and two deep), and small dots on
  the ground show the spots: under the pointer before you click, and on the plan after.
- **Drawn paths:** press on a selected squad (or its last waypoint) and drag to draw its route down an alley in one
  go; the line is simplified into waypoints you can still undo one by one. A group follows a drawn path one squad
  behind another and fans out at the end. A drag that starts anywhere else is the selection box.
- **Cutaway:** V cuts every building with men inside it open at the window sills, in setup or battle, so you can
  watch the squads at their windows. It is only a view: sight, cover and hits are unchanged.
- **Budget:** each side gets 2,000, 4,000, 8,000 or unlimited points, and Auto-fill spends them on a mixed army and
  gives it plans: some squads hold, some swing round a flank, and up to two take the buildings nearest the middle.
- **Stand-offs:** when no one has seen an enemy for 90 s from the start, or for a minute since the last contact, the
  stronger side gives up its buildings and perches and goes looking (both sides, if they are within 5 % of each
  other). The message bar says who goes on the attack.
- **The end:** a side wins when the other has no one left. Five minutes in, the stronger side wins, or it is a
  stalemate.
- **How it is drawn:** the board is 96 m across, a 480² voxel grid. The tilt-shift is a two-pass blur whose radius grows
  with distance from a focus band; the further out the camera, the stronger the blur and the narrower the band, so
  the wide view reads as the smallest model. Bloom and a colour grade go on top. Units route on a
  1 m flow field that is rebuilt as walls fall.

## How the code is laid out

- `index.html`: the page, its panels and the import map.
- `js/rts/`: the game. `main.js` runs the phases and the frame; `units.js` the soldiers, tanks, guns, shots and
  casualties; `nav.js` the walk grid and flow fields; `routes.js` the planned routes, pacing and occupied buildings;
  `sites.js` the buildings' doors and windows; `breach.js` the engineers' charges; `smoke.js` the smoke clouds;
  `conditions.js` night, fog and flares; `terrain.js` the craters; `cover.js` where to crouch; `select.js`
  drag-select, formations and drawn-path simplifying; `spots.js` where each man stands at the end of a route;
  `cutaway.js` which buildings the cutaway opens; `ui.js` the setup and battle interface; `map.js` the three battlefields; `post.js` the
  tilt-shift, bloom and grade; `camera.js` the camera; `models.js` the voxel models; `routedraw.js` the route marks.
- `js/*.js`: the voxel engine, copied from [voxel-demolition](https://github.com/CosmonautJones/voxel-demolition): the
  world grid, the structural solver, physics, effects, rendering and audio. Voxel Front uses it unchanged but for two
  hooks in `render.js` (`setTod` calls `hooks.afterTod`, so the night lighting survives a change of map; and the
  voxel and glass materials discard fragments inside the cutaway's boxes, `cutU`); fixes to the
  engine there are not picked up here automatically.
- `snd/`: short recorded sound effects, made with ElevenLabs sound effects. Until a clip has arrived, the Web Audio
  synthesis in `js/audio.js` plays.
- `tests/`: in-browser tests driven through Playwright; see `tests/README.md`.
- `docs/superpowers/`: the design notes and plans each round was built from.

## Running locally

The only code dependency is three.js r160, loaded from a CDN through an import map, so an internet connection and a
browser from 2023 or later are needed. The interface font (Barlow Condensed) comes from Google Fonts and falls back to
a system font without it.

```
python -m http.server 8765
```

Then open http://localhost:8765. It has to be served this way: a browser will not load the modules from a page opened
straight from disk.

`window.RTS` exposes the game to the console and the tests (`RTS.place(type, team, x, z)`, `RTS.actions.fight()`,
`RTS.tick(dt, n)`, `RTS.G`, `RTS.units`).
