# Voxel Front, round seven: the campaign — The Long Week

## Why

The player's standing goal: "a complete AAA-quality in visuals and FULL SPECTRUM gameplay … someone can get lost playing
3 hours of this by accident". Round six made a skirmish you can win or lose. What turns single matches into an evening
is a thread running through them: a next mission you want to see, men you have kept alive since the first morning,
and a reason to replay a mission for a better result. The player approved the order "campaign and progression next,
then skirmish depth, then visual polish" and said "keep going".

## Goals

- A third mode, **Campaign**, beside Battle and Skirmish: **The Long Week**, eight missions over seven days, told in
  short dispatches, across the three maps and all four conditions.
- **Objectives** beyond "kill them all": clear an area, take and hold flags, hold out against waves, destroy a marked
  building, destroy the enemy HQ; plus bonus objectives that earn stars.
- **A company that carries over**: the squads you bring through a mission alive keep their name, their men and their
  rank; dead squads are gone.
- **Veterancy**: men earn kills, squads rise through four ranks, and rank makes them better shots and steadier under fire.
- **Requisition and unlocks**: stars and kills earn requisition, spent between missions on new squads; unit types unlock
  as the week goes on.
- **Difficulty** for the commander (Recruit, Regular, Veteran), used by the campaign and offered in Skirmish.
- **Saves**: progress keeps between visits, in the browser.

## Non-goals (this round)

- Branching story, cutscenes, voice. Dispatches are text with the mission's map behind them.
- New unit types or new maps; new commander tactics beyond the difficulty knobs.
- Upgrades bought per unit type (tech tree), multiplayer, cloud saves.

## Anti-goals

- A campaign that can be lost for good: a run is never dead; a squad roster with nobody in it still gets the
  mission's recruits, and any mission once won can be replayed.
- A mission whose objective the player cannot read at a glance: every mission shows its objectives on screen with a
  live count or timer.
- Veterans so strong the campaign plays itself: the best rank is a nudge (about a third better), not a different unit.
- Breaking Battle or Skirmish: both behave as now (Skirmish gains only the difficulty row, Regular by default, which is
  today's commander exactly).

## Decided

### Mode and screens

- The mode row becomes **Battle · Skirmish · Campaign**.
- **Campaign screen** (replaces the setup panel's map, conditions and budget rows while Campaign is picked): the eight
  missions in a column, day and name, its stars (0–3) or a lock; the next unplayed mission is highlighted. Right of it,
  the **Company** card: each squad with its type, name ("2nd Rifles"), men left, rank chevrons; and the requisition total.
  Buttons: **Brief** (the highlighted or clicked mission) and **Reset campaign** (asks once).
- **Briefing**: the mission's map and conditions load behind; a dispatch card shows the day, title, two to four lines of
  story, the objectives and bonus objectives, and **Deploy**.
- **Deploy** is the battle setup, but the cards are the mission's: your company's squads (each placed once, veterans
  marked), plus that mission's recruits, which are free and fixed per mission. A mission may cap how many squads you
  bring (e.g. "up to 6"). Routes, smoke, buildings to hold all work as in setup. Red is placed by the mission (Auto-fill
  with a fixed seed and budget, or a commander skirmish). Fight starts it.
- **Debrief** (the end card, campaign version): victory or defeat, each objective ticked or not, stars, requisition
  earned (and why), promotions ("3rd Rifles: Corporal → Sergeant"), and the fallen squads by name. Buttons: **Continue**
  (to the Campaign screen, the next mission highlighted) and **Retry** (same mission, the company as it was before).
- A defeat keeps nothing from the mission: the company is restored to how it went in. A victory commits the survivors,
  ranks, requisition and stars.

### Objectives

An objective is one of these, each with an on-screen line (top left, under the brand) and a live count:

- **clear**: no enemy unit left alive (inside an optional area: "Clear the village square").
- **hold**: hold N flags at once for T seconds in total ("Hold 3 flags: 0:41 / 1:00").
- **survive**: have units alive when the timer runs out ("Hold out: 2:10 left"). Waves come during it.
- **destroy**: a marked building (an existing house, or a pre-built red building) is down ("Destroy the depot").
- **hq**: the enemy HQ falls (skirmish missions).

Each mission has one to two main objectives (all must be met) and one or two bonus objectives: **losses** (lose at
most N squads), **time** (win within T), **intact** (a named building of yours still standing). Stars: 1 for victory, +1
per bonus met (missions with one bonus give 2 stars for it). A mission is lost when blue has no units left (and, in
skirmish missions, no HQ), or a **survive**/**hold** mission's flag line falls (survive: all blue units dead).

### Waves

- A mission may list waves: at time T, a red group (type and count) enters from the east edge at a given lane and is
  ordered to a target (a flag, a building, the blue zone's middle) or to hunt. Waves use the same production path as
  the skirmish (a placement at the edge, startPlan, the forced flag off so they fight on the way).
- The message bar warns three seconds before a wave arrives ("Red tanks on the north road"), and an arrow marker at the
  map edge shows where.

### The company and veterancy

- A **squad** in the company: `{ id, type, name, men, rank, xp }`. Names count up per type ("1st Rifles", "2nd
  Rockets", "1st Engineers", "Tank 3", "Gun 1"), never reused.
- Units in a battle remember their squad id; a kill by any man of the squad gives the squad 1 xp (a tank or a gun kill:
  2). Ranks: Private 0, Corporal 4, Sergeant 10, Veteran 20 xp.
- Rank effects, per rank above Private: aim spread −10 %, suppression taken −12 %, reload −5 %. At Veteran: aim −30 %,
  suppression −36 %, reload −15 %. Chevrons (one to three, and a star for Veteran) float over the squad's ring in setup
  and when it is selected.
- After a victory: a squad with any man alive survives, with the men it has left; a squad at under full strength is
  topped up for 60 requisition per man in the Company card (a button per squad), or goes into the next mission short.
  A squad with nobody alive is gone (listed as fallen).

### Requisition and unlocks

- Earned on a victory: 150 per star, plus 5 per kill. Spent on the Campaign screen: a new squad of an unlocked type at
  the type's skirmish cost (rifle 240, rocket 270, sniper 300, engineer 260, tank 650, arty 480), and top-ups.
- Unlocks by mission won: start with rifles and engineers; rockets after mission 2, tanks after 3, snipers after 4,
  howitzers after 6. The skirmish missions' buildings follow the same unlocks (a building unlocks only types you have).
- The company starts with 1st Rifles, 2nd Rifles, 3rd Rifles and 1st Engineers, and 400 requisition.

### Difficulty

- **Recruit**: red earns 75 % income, thinks every 2 s, needs 2× seen strength and 6 squads to attack, keeps 250 in
  reserve. **Regular**: today's commander (1 s, 1.5×, 5 squads, 150). **Veteran**: 125 % income, 0.7 s, 1.25×, 4
  squads, 100 reserve. Battle missions scale red's Auto-fill budget the same way (×0.8, ×1, ×1.2).
- Skirmish gets a **Difficulty** row (Regular by default). Campaign picks it on the Campaign screen (applies to all
  missions; changing it does not reset progress; stars note the difficulty they were won at only as a tooltip).

### The missions

| # | Day | Title | Map, light | Kind | Main objective | Bonus | Recruits | Unlocks |
|---|-----|-------|-----------|------|----------------|-------|----------|---------|
| 1 | Monday, dawn | First Light | Village, dusk | battle | clear | losses ≤ 1 | — | — |
| 2 | Monday, evening | The Crossroads | Village, dusk | battle + waves | hold 3 flags for 60 s | time 6:00 | 1 rifle | rockets |
| 3 | Tuesday | The Long Field | Farmland, day | survive 4:00, waves with tanks | survive | losses ≤ 2 | 2 rockets | tanks |
| 4 | Wednesday night | Lights Out | Old Town, night | battle | destroy the depot | losses ≤ 1, time 7:00 | 1 engineer | snipers |
| 5 | Thursday | Fog on the Fields | Farmland, fog | skirmish | hq | time 15:00 | — | — |
| 6 | Friday | The Guns | Old Town, day | battle + waves | destroy 2 gun pits | intact: the church | 1 tank | howitzers |
| 7 | Saturday night | Counterstroke | Village, night | survive 5:00 + hold | survive, hold 2 flags for 90 s | losses ≤ 2 | 1 rocket, 1 sniper | — |
| 8 | Sunday | The Last Table | Old Town, dusk | skirmish (one notch harder) | hq | time 20:00, losses ≤ 3 | 1 tank | — |

Mission 8 plays one difficulty above the chosen one (Veteran stays Veteran with 150 % income). Each mission's red
force, budgets, waves and dispatch text live in one data file (`js/rts/campaign.js`), tuned so a fresh company can win
missions 1–4 on Regular with sensible play, and so the Auto-fill plan for blue loses mission 3 (the waves must be
answered).

Dispatches are short, in the voice of a field officer writing home about the week: the miniature conceit is
acknowledged lightly (the table, the lamps) but the war is played straight.

### Saves

- `localStorage['voxel-front.campaign.v1']`: `{ v: 1, diff, stars: [8], company: [...], req, nextId, done: [8] }`.
  Written on each committed victory, on each requisition spend, and on reset. A bad or missing save starts fresh.

## Left to the builder

- Exact wave contents and red placements per mission (tuned by playing and by tests, within the table above).
- The dispatch text, in the voice above.
- The exact layout of the Campaign screen and the objective lines, in the style of the existing panels.
- Which existing house is "the depot" on Old Town and "the church": pick a distinctive building; mark it with a red
  (or blue) pennant over its roof and an outline when hovered.

## Testing

- campaign.test: the save round-trips; a bad save starts fresh; reset empties it; requisition buys a squad and refuses
  without funds; unlocks follow missions won.
- objectives.test: each kind evaluates (clear, hold with a timer, survive, destroy, hq) and the bonus objectives score
  stars; a defeat restores the company.
- waves.test: a wave enters at its time from its lane and goes to its target; the warning shows first.
- veterancy.test: kills give xp to the killer's squad; ranks at 4/10/20; a Veteran squad's spread and suppression are
  lower by the stated amounts; survivors and the fallen after a victory.
- difficulty.test: the three settings set the commander's knobs and income; Regular equals today.
- missions.test: each of the eight missions loads, places both sides, shows its objectives and can be won by a scripted
  test cheat (killing the right targets) and lost by losing blue's units.
- All existing tests pass; perf stays within budget for a mission with waves.
