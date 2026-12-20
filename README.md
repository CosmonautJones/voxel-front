# Voxel Front

A tilt-shift real-time strategy game on a destructible voxel engine: a battle simulator, a skirmish against a red commander with supply, bases and production, and a campaign, The Long Week, fought by one company that carries its veterans from mission to mission.

**Play it:** https://travisjohnjones.com/voxel-front/index.html ([case study](https://travisjohnjones.com/work/voxel-front)), or run it locally (below). Version 0.15.0: squads that count their friends before falling back, new ways to fall, the fallen staying on the field, gunfire that lights the night, a battle report with highlights and records, a front line you can switch on (G or Settings), drag-to-select on phones, and no health bars. Sunspire came in 0.14.0. [Defend three lines in Last Light](https://travisjohnjones.com/voxel-front/index.html?front=waves&op=lastlight) or [choose a gate in Take Sunspire](https://travisjohnjones.com/voxel-front/index.html?front=waves&op=spire). Use **Find allies** to locate the active relief circle.

Version 0.13.0 connects the two wings of every Crownfall gate with a destructible bridge. Order squads to the far wall walk to cross above the road, or right-click beyond the arch to go underneath. [Storm the Keep](https://travisjohnjones.com/voxel-front/index.html?front=waves&op=siege) or [Hold the Keep](https://travisjohnjones.com/voxel-front/index.html?front=waves&op=castle) on a fortress map with destructible towers and stairways.

Version 0.11.0 introduced [Frontlines](https://travisjohnjones.com/voxel-front/index.html?front=waves&op=advance), a five-wave run on the 224 m maps. See [operations, card rules and expansion plan](docs/frontlines.md).

Version 0.10.0 introduced [Operation Breakwater](https://travisjohnjones.com/voxel-front/index.html?front=large) for 546 units and a [910-unit preset](https://travisjohnjones.com/voxel-front/index.html?front=large&army=mass).

Press **Land** to play or watch. Blue must hold two of three crossings together for 40 uninterrupted seconds before the four-minute clock runs out. Red can retake crossings. Elimination also ends the game. A local infantry majority moves each capture bar. Taking down the rooftop turret doubles Blue's capture speed at that crossing. Tap Quarry, Causeway or Orchard to watch a sector, then tap again to see the whole board. Clear Red to return to sandbox rules.

Select squads and right-click a destination. **F** cycles line, wedge, box and file. Oversized formations fold into a box to fit the map. Nearby moving squads can encourage each other to advance when they have no player orders. **Hold** stops them. Use **Advance** in free battles to restore independent movement or give a fresh order in any mode.

Beachhead has a climbable ridge over 11 m high and three road cuts. Terrain changes visibility, travel cost and the path of shots. Both large army presets include engineers. Autonomous engineers can respond to spotted, occupied buildings, and call off the approach if the occupants leave. Use **H** to keep selected squads in place. Squads completing automatic routes regroup for 1.5–2.7 seconds before moving on if the area is quiet.

Cracked blocks support less weight and resist falling debris less effectively. Heavy sections throw out a rolling dust cloud on impact. Zoom in to hear passing shots and ground strikes. The stereo mix uses the bundled ElevenLabs clips, with the camera's viewing direction and distance controlling balance and tone.

Choose **Large battles** for [Iron Junction](https://travisjohnjones.com/voxel-front/index.html?front=grand) or [Pine Valley](https://travisjohnjones.com/voxel-front/index.html?front=grand&map=valley). Both measure 224 × 224, with rolling ground that blocks sight, open crossings, side lanes and five skirmish objectives. Iron Junction has 52 building sites across its market district and warehouse yards. Pine Valley has 28 among orchards, barns and a village green. The grid trades vertical headroom for area. Larger battles can be demanding on phones.

[Street Clash](https://travisjohnjones.com/voxel-front/index.html?front=grand&start=clash) puts five pairs of squads in the streets at the start. Press Fight to bring in the rest. The [910-unit setup](https://travisjohnjones.com/voxel-front/index.html?front=grand&start=clash&army=mass) is intended for faster hardware.

Click to select, Ctrl-click to add or remove squads and right-click to issue an order in battle. Green chevrons mean move, red crosshairs mean attack and a blue doorway means enter. Double-click a squad to select visible squads of the same type on its side. Ctrl-drag adds squads to the selection. The wheel zooms at the pointer, middle-drag pans and right-drag rotates. Ctrl-right-click queues a ground destination. Touch players tap to give orders. H holds selected field squads in place. On touchscreens, long-press a selected squad during battle. Free squads advance in alternating groups, and a completed automatic route can now release a squad that sees a stationary rival beyond reach. Explicit holds and occupied buildings are preserved.

The main menu opens on a silent, 46-second orbit over a live Village battle. Pause the scene with the corner button. Reduced motion starts it paused. Choose a mode to start fresh, or link directly with `?play=battle`, `?play=skirmish`, `?play=campaign` or `?front=large`. Settings includes a link back to the main menu.

Open **Menu** to switch modes, select a battlefield or change match rules. The sliders button opens Settings during setup or battle. On touchscreens, tap a squad and choose **Add squad** to include more friendly squads. Tap the formation button, then tap the destination. Drag to pan and pinch to zoom.

**[Play Beachhead](https://travisjohnjones.com/voxel-front/index.html?front=large)** opens a fictional D-Day-inspired landing with 273 units per side. Press Space to simulate it, or change the setup and command either army. Heartland offers an inland alternative with farm villages and market squares. Both large boards support Battle and Skirmish. Changing size loads a fresh board. Classic maps retain the campaign.

**[Load 910 units](https://travisjohnjones.com/voxel-front/index.html?front=large&army=mass)** starts a fresh 455-a-side Beachhead with a 24k budget. Use the size buttons in setup to switch. The larger preset can run slowly on some machines.

Open the gear to see frame rate and render resolution. **Auto** lowers resolution under sustained load and recovers it when there is headroom. **Performance** lowers resolution and shadow detail. **Max** renders at up to twice the CSS resolution, capped at 12.6 megapixels and the browser's GPU limits, and refreshes 4096-pixel shadows every moving frame when supported. Graphics settings are saved locally. Changing them leaves both armies intact.

In free battles and skirmishes, one red rifle squad at a time can stop at a nearby building on the way forward. It leaves after six quiet seconds at a window or 18 seconds total. Campaign scripts and explicit player routes take priority. Window positions soften ordinary body hits by 20%. Blasts and building collapse still apply in full. Soldiers only sidestep to nearby fighting cover when they can reach it directly.

![Voxel Front on the Farmland map](shots/voxel-front.jpg)

| | |
| --- | --- |
| ![Both armies' plans on the Village: flanks, and squads sent into the houses nearest the middle](shots/vf-plans.jpg) | ![Blue infantry holding a village house](shots/vf-house.jpg) |
| ![Shell holes in the grass and the road after a barrage, with the fight going on round them](shots/vf-craters.jpg) | ![A group of rifle squads and a tank with their planned routes](shots/vf-line.jpg) |
| ![A night battle on the Village](shots/vf-night.jpg) | ![A rifle squad running a street under its own smoke screen](shots/vf-smoke.jpg) |
| ![Engineers standing back as a new doorway opens in a wall](shots/vf-breach.jpg) | ![A house cut open with the cutaway, the blue riflemen inside it in plain view](shots/vf-cutaway.jpg) |
| ![Three selected squads with a shared path across Farmland](shots/vf-path.jpg) | ![A skirmish on the Village with both HQs and the supply flags between them](shots/vf-skirmish.jpg) |
| ![Blue engineers at their barracks with the build tray visible](shots/vf-build.jpg) | ![The Campaign screen: the week's eight missions and the company, with requisition to spend](shots/vf-campaign.jpg) |
| ![A mission's briefing: the dispatch and its orders, with the old town at night behind it](shots/vf-briefing.jpg) | ![The Long Field with the survival objective and the approach across the wheat](shots/vf-mission.jpg) |

A miniature war on a table top, seen through a tilt-shift lens. Two armies, blue
in the west and red in the east, are set out in their deployment zones; press Fight and they find their way to
each other through a destructible village, old town or farmland. Shells open walls, tanks ram through hedges and
houses, and a building that loses enough of itself comes down under the engine's structural solver. Before
the fight you can plan each squad's route, mark where it throws smoke, send infantry into buildings to hold them and
engineers to blow new ways in, and choose to fight by day, at dusk, at night or in fog.

**Firefights.** Squads move in groups, duck behind cover between shots and react to nearby impacts.
Every rifle shot leaves a short streak, with a brighter trace every fourth round. The muzzle and
trace use the same aim direction. Hits use the animated body pose and resolve at first contact,
including in the first frame. Legs share one volume and equipment is excluded. Riflemen now
react sooner and fire faster, with a reload after eight rounds. Misses throw up dust, and a
fallen soldier drops his rifle. Select one or more squads and right-click an enemy squad to attack. A red
triangle tracks the target. A new move order cancels the attack. When the last target falls, the
attackers hold their position. In Battle, deselect first if you want to control the other army.

**Interface.** Select a squad to see its strength above the field. Select engineers to open the build
tray, or select a building to buy units and inspect its queue. Open the gear menu and choose Keys
for controls specific to your mode. Escape or a click outside closes the sheet.

**Skirmish** (the Battlefield row in setup) is the strategy game: each side starts with an HQ, two rifle squads and
engineers, and 600 supply. Your HQ earns 4 supply a second and every supply flag your infantry holds earns 3 more.
Engineers put up a barracks (rocket teams, snipers), a motor pool (tanks) and gun pits (one howitzer each); you buy
units from your buildings and send them out to take the flags, hold houses and break the enemy. Red is played by a
commander that builds, buys, takes ground, defends and attacks, and knows only what its men have seen. Destroy their HQ or hold it with infantry for 20 consecutive seconds.
Stay within 6 m of the building. Defending infantry within 12 m reset the capture bar. A side also loses
after 30 consecutive seconds with no living or queued units and too little supply for the cheapest squad (240). A **Difficulty** row
sets the commander: Recruit, Regular (the default) or Veteran.

**Campaign** (the third button on the row) is **The Long Week**: eight missions over seven days across the three maps
and all four conditions, told in short dispatches from a field officer. You fight them with one **company**: 1st, 2nd
and 3rd Rifles and 1st Engineers to begin with, and 400 requisition. Each mission is briefed (its map and light load
behind the dispatch), then deployed: your cards are the company's squads, each set down once, and the mission's
recruits; a mission may cap how many squads you bring. Objectives sit top left with a live count or timer: clear the
enemy, hold flags for a time, hold out until the clock runs down, destroy a marked building (a red pennant over it), or
break the enemy HQ; bonus objectives (losses, time, a building to keep standing under a blue pennant) earn stars.
Red sends **waves** in from the east edge on a timetable, warned three seconds ahead by a message and red chevrons
where they will come in. After a victory the squads with anyone left alive stay in the company with the men they have
left (topped up for 60 requisition a man), the dead are listed as fallen, and requisition comes in: 150 a star and 5 a
kill, spent on new squads of the types the week has unlocked (rockets after mission 2, tanks after 3, snipers after 4,
howitzers after 6). A defeat, or Retry, puts the company back as it went in; a run is never lost for good, and any
mission won can be played again. Progress is saved in the browser.

**The interface** (round 8, in progress) keeps to the edges of the table, so the board stays clear. In setup the
battlefield menu (mode, map, light, difficulty, budget) runs down the left edge, the two sides sit in the strip at the
top, and the unit cards lie in a tray along the bottom with Fight at its right end. In battle a thin strip across the
top carries each side's men and supply, the balance of strength, the clock, the speed, Plans and Withdraw; the kill
feed runs down the right edge and the objectives down the left, as text on the table rather than in boxes. A message
about a place floats over that place with a short stem down to it (a wave's way in, a building put up, a rally
point), and other messages are a caption low in the middle. The view settings (miniature, light, director camera,
keys) open from the ⚙ in the bottom right corner.

| Input | Action |
| --- | --- |
| 1–6 | Pick a unit: riflemen, rocket team, tank, howitzer, sniper team, engineers (during the battle: 1–4 set the speed ½×, 1×, 2×, 4×) |
| Right-click the board | Set the unit down. The zone decides the side: the west zone is blue's, the east red's |
| Click a squad | Select it to plan its route: right-click the map for waypoints, a building to hold it (for engineers, a wall to blow). Right-click one of its own waypoints to mark smoke there. Ctrl-right-click undoes a point. Esc clears selection. |
| Ctrl + right drag | Draw its path: the line becomes waypoints when you let go (for a group, a shared path that fans out at the end) |
| Drag a box | Select every squad of one side inside it, then right-click the map to send them together, using the current formation |
| F or the formation button | Cycle Line, Wedge, Box and File for the next group destination |
| V | Cutaway: cut open the buildings men are in, to see them inside |
| Ctrl + right-click a squad | Take it back (a long press on a touch screen) |
| Tab | The side Auto-fill and Clear act on |
| Space | Fight; during the battle, pause |
| Select squads, then right-click an enemy in battle | Attack and follow that squad until it is gone |
| During the battle: click or box squads, then right-click the map or draw a path | Orders in battle: they drop what they were doing and go (in a skirmish, your own squads only). Engineers setting a charge go once it has blown |
| B, or the Build bar (skirmish, engineers selected) | Pick a building, then right-click a spot in your zone or within 10 m of a flag you hold: green where it fits, red where it doesn't. Escape cancels |
| Click one of your buildings (skirmish) | Its panel: click a card to buy (paid when queued, five at most), right click a card to take the last off, right-click the map to set where new units gather. A building still going up can be cancelled for the unbuilt share back |
| Mouse wheel, right drag, Shift-right or middle drag | Zoom, turn, pan (WASD pans, Q/E turn, Page Up/Down tilt, or R/F without a group selected) |
| P | Show plans in battle |
| ⚙ (bottom right) | View settings and the keys |
| C | Director camera, which follows the fighting |
| T, L | Tilt-shift on or off; the conditions (Day, Dusk, Night, Fog), set before the battle |
| Campaign: click a mission, Brief | Load its briefing; double-click a mission to brief it at once. Deploy (or Space) goes on to setting out |
| Campaign: click a squad card, then right-click the blue zone | Set that squad down (1–9 pick a card); Ctrl + right-click takes it back. Continue after the debrief goes back to the Campaign screen, Retry plays the mission again |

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
- **Plans:** before the fight, click a squad and then right-click the map to give it waypoints to march through. Squads on a route push
  on, firing as they go, and stop to fight when they see an enemy within 12 m, are targeted within 8 m, or lose half
  their men. At the last point they hold, and after 20 quiet seconds go hunting. Squads without a route hunt the
  nearest enemy as before. Routes fade as the battle starts; P shows them again.
- **Line of sight and cover:** everyone fires only on what they can see; walls, hedges and buildings block the view
  (glass does not), and bullets are real projectiles that hit whatever is in the way. Riflemen in a fight look for a
  wall, hedge or car between them and the enemy and crouch behind it, so they are harder to hit.
- **Suppression:** rounds that crack past a man, and blasts close by, wear his nerve down; enough of them and he is
  pinned, flat on the ground (or below the sill at a window), firing back at nothing until it eases. He can still
  crawl to cover a few metres away. A squad whose leader or half its men are pinned holds where it is.
- **Smoke:** every infantry squad carries two smoke grenades. Right-click one of a selected squad's own waypoints to mark
  smoke there: when its leader reaches the point he throws a cloud along the next leg, shifted toward the enemy, and
  the squad runs that leg without stopping. At the last point he throws it toward the enemy. A squad on its way that
  is being hit by fire it cannot see throws one by itself. A cloud blocks sight for about 20 s, drifts with the wind
  and thins away; it never forms inside a building.
- **Conditions:** Day, Dusk, Night or Fog, chosen in setup (L, or the row under the maps). At night men see 15 m, and
  anything lit by a fire or a flare at their full sight; a man who fires gives his position away for a second, and
  blind fire at the flash goes wide. Rifle and engineer squads carry two flares each and send one up toward the enemy
  when they are hit by fire none of them can see; a flare climbs, lights 30 m round it and drifts down for 15 s. In
  fog men see 18 m and the board fades into the haze.
- **Engineers:** a squad of three sappers. Select them and right-click a building's wall: they walk to it, one man kneels and
  sets a charge (a red light blinks), they pull back 6 m and it blows a doorway about 2 m wide. The hole is a door from
  then on. Send them in a group with riflemen at a building and the engineers take the wall facing the group while the
  riflemen wait off to one side, then go in through the hole as it blows. The charge is called off if the engineers are
  all killed first or the wall is already open. Auto-fill buys one squad when it sends a squad into a building.
- **Buildings:** a route that ends on a house, office, tower or barn sends infantry in through the door. They take
  the windows facing the enemy. Large offices, apartment blocks and towers with six usable upstairs windows
  can hold a second squad. Click a **1F** or **2F** badge to select that squad and send it elsewhere.
  Soldiers move upstairs automatically. If their floor breaks, they fall and lose 45 health on landing.
  Losing upstairs space can reduce a building to one squad again.
  Doorways are kept clear: a squad within 8 m of the door goes straight in rather than stopping to fight, and a man
  whose door is busy waits beside it, not in it. Bring the building down and they come out hunting.
- **Craters:** shells and rockets dig the ground. A heavy shell leaves a bowl about 3.5 m across and 0.75 m deep, and
  holes that overlap get deeper. A man lying in a crater is hidden from fire at ground level and is hard to hit, and
  riflemen use craters as cover. Churned ground slows everyone down, vehicles most. Blocks that fall into a hole fill
  it, and nothing digs under a building.
- **Formations:** drag a box round squads to select them together (of the side with more squads in the box), and a
  right-click on the map uses the selected formation. The default line spaces squads 4 m apart. The group keeps pace on the way: a squad that
  gets more than 6 m ahead waits for the rest. Clicking a building fills available floors with nearby infantry. Extra squads
  stop outside it. At its last point each man has his own spot (riflemen three across and two deep), and one ring marks
  the shared destination. Longer routes keep their numbered waypoints.
- **Drawn paths:** press on a selected squad (or its last waypoint) and drag to draw its route down an alley in one
  go; the line is simplified into waypoints you can still undo one by one. A group follows a drawn path one squad
  behind another and fans out at the end. A drag that starts anywhere else is the selection box.
- **Cutaway:** V cuts every building with men inside it open at the window sills, in setup or battle, so you can
  watch the squads at their windows. It is only a view: sight, cover and hits are unchanged.
- **Budget:** each side gets 2,000, 4,000, 8,000 (16,000 on large boards) or unlimited points, and Auto-fill spends them on a mixed army and
  gives it plans: some squads hold, some swing round a flank, and up to two take the buildings nearest the middle.
- **Stand-offs:** when no one has seen an enemy for 90 s from the start, or for a minute since the last contact, the
  stronger side gives up its buildings and perches and goes looking (both sides, if they are within 5 % of each
  other). The message bar says who goes on the attack.
- **The end:** a side wins when the other has no one left. After five minutes on classic maps or ten on large maps, the stronger side wins, or it is a
  stalemate. A skirmish has no time limit: it ends when an HQ falls, and the end card adds the units each side built
  and the supply it earned.
- **Supply flags:** five flags stand across the map. Infantry within 6 m take one in 10 s (a full squad in 5 s); a
  flag with both sides at it does not move; a flag held by the enemy runs down before it turns. Capture is by
  presence, so it works in smoke and at night.
- **Bases:** a building is paid for when it is placed and goes up layer by layer, real blocks, while an engineer works
  within 4 m of it: a barracks in 25 s of work, a motor pool in 35 s, a gun pit in 20 s. Finished, it is a building like
  any other, with a door and windows infantry can hold. Shells stop a building going up and can bring it down; a
  building lost stops producing and pays back what it had queued. Tanks, rocket teams and howitzers with no enemy soldier
  to shoot fire on the enemy's buildings they can see (a howitzer, on those its side has seen), so a base can be broken.
- **The red commander:** thinks once a second. It builds a barracks (at two minutes, or sooner with 500 to spare),
  then a motor pool and a gun pit; buys riflemen most, rockets when it has seen tanks, a tank or two, a gun and a
  sniper, keeping 150 in reserve; sends squads in pairs to the flags it doesn't hold and keeps one at each it does;
  sends the squads near a building after any enemy seen within 30 m of it; and attacks when its army has been half as
  strong again as what it has seen of yours for 30 s: your nearest flag first, then your HQ once it has seen it.
- **Veterancy:** every kill earns the killer's squad xp (a tank or a gun, 2). At 4, 10 and 20 xp a squad becomes
  Corporal, Sergeant and Veteran: each rank tightens its aim by 10 % and quickens its reload by 5 %, and it takes 12 %
  less suppression (a Veteran: 30 %, 15 % and 36 %). Chevrons over the squad show its rank, a star for a Veteran.
- **Difficulty:** Recruit gives red 75 % income, a thought every 2 s, an attack only at twice your seen strength with
  six squads, and 250 kept back; Veteran 125 %, 0.7 s, 1.25× and four squads, 100 kept back. Regular is the commander
  above. Battle missions scale red's set-out the same way (×0.8, ×1, ×1.2); the last mission plays a notch harder.
- **How it is drawn:** classic boards measure 96 m across (480² voxels), large boards 160 m (800²). The tilt-shift is a two-pass blur whose radius grows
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
  `cutaway.js` which buildings the cutaway opens; `skirmish.js` supply, the flags and the skirmish's end; `bases.js`
  the HQ and the buildings engineers put up, and production; `footprint.js` the placing footprint and the frames of
  buildings going up; `flags.js` the supply flags; `commander.js` the red commander and its difficulty; `campaign.js` The Long Week's
  missions, the company, requisition and the save; `objectives.js` a mission's objectives, stars and lines;
  `waves.js` and `wavemark.js` red's waves and their chevrons; `veteran.js` ranks and xp; `pennant.js` the marked
  buildings; `ui.js` the setup and battle interface; `map.js` the three battlefields; `post.js` the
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
