# Voxel Front

A tilt-shift battle simulator on a destructible voxel engine.

**Play it:** https://travisjohnjones.com/voxel-front/index.html ([case study](https://travisjohnjones.com/work/voxel-front)), or run it locally (below). Version 0.3.0: the battle simulator, rounds 1–3.

![Voxel Front on the Farmland map](shots/voxel-front.jpg)

| | |
| --- | --- |
| ![Both armies' plans on the Village: flanks, and squads sent into the houses nearest the middle](shots/vf-plans.jpg) | ![Blue riflemen holding a house, firing from its windows](shots/vf-house.jpg) |
| ![Shell holes in the grass and the road after a barrage, with the fight going on round them](shots/vf-craters.jpg) | ![Three rifle squads and a tank boxed together and sent on two legs in a line](shots/vf-line.jpg) |

A miniature war on a table top, seen through a tilt-shift lens. Two armies, blue
in the west and red in the east, are set out in their deployment zones; press Fight and they find their way to
each other through a destructible village, old town or farmland. Shells open walls, tanks ram through hedges and
houses, and a building that loses enough of itself comes down under the engine's structural solver. Before
the fight you can plan each squad's route and send infantry into buildings to hold them. Economy and base building
come later.

| Input | Action |
| --- | --- |
| 1–5 | Pick a unit: riflemen, rocket team, tank, howitzer, sniper team (during the battle: 1–4 set the speed ½×, 1×, 2×, 4×) |
| Click the board | Set the unit down. The zone decides the side: the west zone is blue's, the east red's |
| Click a squad | Select it to plan its route: click the map for waypoints, a building to hold it. Right click undoes a point; Esc lets go |
| Drag a box | Select every squad of one side inside it, then click the map to send them together |
| G | Send a group in a line (4 m apart across the march) or a column (all to the same point) |
| Right click a squad | Take it back (a long press on a touch screen) |
| Tab | The side Auto-fill and Clear act on |
| Space | Fight; during the battle, pause |
| Mouse wheel, right drag, shift or middle drag | Zoom, turn, pan (WASD pans, Q/E turn, R/F tilt) |
| P | Show plans in battle |
| C | Director camera, which follows the fighting |
| T, L | Tilt-shift on or off; time of day |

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
- **Buildings:** a route that ends on a house, office, tower or barn sends infantry in through the door. They take
  the windows facing the enemy and fire out of them, one squad of a side to a building. A man ducks below the sill
  between shots, so he is hard to hit, and the squad moves to windows that can see the enemy when he comes round the side.
  Doorways are kept clear: a squad within 8 m of the door goes straight in rather than stopping to fight, and a man
  whose door is busy waits beside it, not in it. Bring the building down and they come out hunting.
- **Craters:** shells and rockets dig the ground. A heavy shell leaves a bowl about 3.5 m across and 0.75 m deep, and
  holes that overlap get deeper. A man lying in a crater is hidden from fire at ground level and is hard to hit, and
  riflemen use craters as cover. Churned ground slows everyone down, vehicles most. Blocks that fall into a hole fill
  it, and nothing digs under a building.
- **Formations:** drag a box round squads to select them together (of the side with more squads in the box), and a
  click on the map gives each its own point: in a line 4 m apart across the march, or, after G, a column to the same
  point. The group keeps pace on the way: a squad that gets more than 6 m ahead waits for the rest. Clicking a building
  sends the nearest infantry squad in and the rest stop outside it.
- **Budget:** each side gets 2,000, 4,000, 8,000 or unlimited points, and Auto-fill spends them on a mixed army and
  gives it plans: some squads hold, some swing round a flank, and up to two take the buildings nearest the middle.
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
  `sites.js` the buildings' doors and windows; `terrain.js` the craters; `cover.js` where to crouch; `select.js`
  drag-select and formations; `ui.js` the setup and battle interface; `map.js` the three battlefields; `post.js` the
  tilt-shift, bloom and grade; `camera.js` the camera; `models.js` the voxel models; `routedraw.js` the route marks.
- `js/*.js`: the voxel engine, copied from [voxel-demolition](https://github.com/CosmonautJones/voxel-demolition): the
  world grid, the structural solver, physics, effects, rendering and audio. Voxel Front uses it unchanged; fixes to
  the engine there are not picked up here automatically.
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
