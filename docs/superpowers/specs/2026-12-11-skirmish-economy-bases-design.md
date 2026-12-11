# Voxel Front, round six: skirmish — supply, bases, orders in battle, and a commander who fights back

## Why

The player's standing goal: "a complete AAA-quality in visuals and FULL SPECTRUM gameplay … someone can get lost playing
3 hours of this by accident". The battle simulator is one fight you set up and watch; it ends in five minutes. What makes
an RTS eat an evening is the loop of *earn, build, spend, fight, take ground, earn more*, against an opponent that does
the same. The player's own order for the full RTS was "economy and base building, AI opponent and skirmish, campaign".
Economy with no one to spend against is not a game, so this round builds the loop end to end with a first commander
for red; round seven makes that commander good (difficulty levels, tactics), round eight the campaign.

## Goals

- A second mode, **Skirmish**, next to the battle simulator (which stays exactly as it is).
- One resource, **supply**, earned over time from your HQ and from supply points you hold on the map.
- A **base**: an HQ you start with, and buildings your engineers put up in your zone, each one unlocking units.
- **Orders in battle**: select squads and send them while the fight goes on, as in setup.
- **Production**: buy units from a building; they walk out to its rally point.
- **A red commander** that builds, buys, takes supply points and attacks, so a skirmish can be won or lost.
- Everything is made of blocks: bases are voxel buildings that shells open and that fall down.

## Non-goals (this round)

- Difficulty levels, scouting, and the commander's tactics beyond the simple ones below (round seven).
- Campaign, saves, unlocks between games (round eight).
- More than two sides; multiplayer.
- Upgrades or tech trees beyond "building unlocks units".
- Workers that gather: supply comes from held ground, not from harvesting.

## Anti-goals

- A skirmish that is decided in the first minute by whoever clicks fastest: income must be slow enough that plans and
  ground matter more than clicks.
- Breaking the battle simulator: its setup, budget, Auto-fill and every existing test behave as now.
- A base that can't be hurt: buildings are real voxels, the same solver brings them down.
- A commander that cheats on sight: red's commander only orders against enemies its side has seen (the existing
  spotted lists), and has the same income rules.

## Decided

### Mode

- The setup panel gets a row **Battle · Skirmish** above the maps. Battle is today's game. Skirmish keeps the map and
  conditions choices; the budget row and the Auto-fill / Clear buttons give way to "Start skirmish".
- A skirmish has no time limit. It ends when a side's HQ is destroyed (its site no longer alive) or a side has no
  units and no buildings left. The end card shows time, units built and lost on each side, and supply earned.

### Supply

- Each side starts with 600 supply. The HQ gives 4 a second.
- **Supply points:** each map gets 5 (one near each zone, three across the middle), drawn as a flag on a pole in the
  holder's colour (grey when neutral). A point is taken by infantry: a side with men within 6 m of the pole and none of
  the other side's goes from 0 to 100 % in 10 s (faster with more men, at most twice as fast); contested, it stops.
  A held point gives 3 a second. Points can't be destroyed.
- The top bar shows each side's supply and income in skirmish, in place of the strength bar.

### Buildings

- **HQ** (start): a sandbagged command post in the middle of each zone; unlocks riflemen and engineers.
- **Barracks** (500, 25 s): unlocks rocket teams and snipers.
- **Motor pool** (800, 35 s): unlocks tanks.
- **Gun pit** (350, 20 s): unlocks one howitzer per pit.
- An engineer squad builds: select it, pick a building from the build bar (B, or the bar that replaces the deploy cards
  for an engineer selection), and click a spot in your zone or within 10 m of a supply point you hold. The footprint
  shows green where it fits (flat, open, not on a road, 2 m clear of other buildings) and red where it doesn't. The
  engineers walk there and build; the building rises layer by layer while at least one engineer works within 4 m.
  Cost is paid when you place it; cancelling a site refunds the unbuilt share.
- Buildings are voxel models written into the world grid with a door (so infantry can also hold them), registered as
  sites. A building whose site is no longer alive stops producing and is gone (rubble stays).

### Production and orders

- Click one of your buildings to select it: the deploy cards show what it makes and the cost; a click on a card queues
  one (up to 5 queued; build times 10–30 s by type, shown as a bar on the card). Right-clicking a card takes the last
  one off the queue and refunds it. A unit is paid for when queued.
- A selected building's rally point is set by clicking the map; new units walk there and hold (their spots, round five).
- **Orders in battle (both modes):** click a squad or drag a box during the battle and click the map, a building, or
  draw a path, exactly as in setup. A new order replaces the squad's current route and is drawn as in setup. Battle
  mode keeps its setup planning; orders in its battle are a bonus.
- Squads without orders hold where they are and fight what comes; they no longer hunt across the map in skirmish
  (hunting stays in battle mode).

### The red commander (first version)

- Plays red with the same rules, thinking once a second:
  - keeps building: barracks at 2 minutes or when it has 500 spare, a motor pool after, a gun pit after that;
  - keeps buying a mix (riflemen most, then rockets when the player has tanks it has seen, tanks once it has a motor
    pool), spending down to a reserve of 150;
  - sends squads in pairs to the nearest supply point it doesn't hold, and to retake points it loses;
  - attacks: when its army's strength (the existing strength sum) is 1.5× what it has seen of the player's for 30 s,
    it sends everything but one squad at the player's nearest held point, then the HQ;
  - defends: squads within 30 m of its HQ or a building under fire go to it.
- It is one module with one entry (`stepCommander(dt, team)`), so round seven can replace its insides.

## Approaches considered

- **Resource:** (a) supply from held points — chosen: it makes the map matter and gives the fighting a reason;
  (b) harvesters — a second kind of unit and pathing load for little fun in a 96 m board; (c) a flat timer — no
  reason to take ground.
- **Base:** (a) a few voxel buildings that unlock units — chosen: destructible bases fit the engine; (b) a tech tree
  — more to learn, deferred; (c) no buildings, buy from the HQ only — loses the base the player asked for.
- **Opponent:** (a) a scripted commander behind one entry point — chosen: playable now, replaceable; (b) a utility
  AI — better, but a round of its own.

## Tests (each in the task that owns it)

- `modeRow`: Skirmish hides the budget and Auto-fill, keeps maps and conditions; Battle restores them; every existing
  test still runs in Battle.
- `supplyTicks`: with no points held, a side gains 4/s; with one point, 7/s.
- `pointCaptures`: a rifle squad at a neutral point takes it in 10 s (±1 s); with an enemy man inside 6 m it stops.
- `buildingRises`: engineers ordered to build a barracks reach it, it rises, completes in 25 s (±3 s) of work, is a
  site with a door, and unlocks the rocket card.
- `buildRules`: a footprint on a road, outside the zone and away from a held point, or overlapping a building is red
  and refused.
- `queueAndRally`: two riflemen squads queued at the HQ appear in turn and walk to the rally point; supply drops when
  queued; right-click refunds.
- `ordersInBattle`: a squad selected during the battle and sent to a point goes there; a drawn path works too.
- `hqDeathEnds`: shelling the red HQ until its site dies ends the skirmish for blue.
- `commanderPlays`: left alone for 6 minutes of game time (ticked fast), red builds a barracks, holds at least two
  points and has bought at least 6 squads; it never orders a squad at a player unit it has not seen.
- `perf`: the battle step with both bases, 5 points and a commander stays within 1.3× the baseline.

## Review focus

1. A building placed and then shelled while it rises: it stops, and the site never counts as alive half-built.
2. Orders in battle on a squad that is inside a building, pinned, or mid-breach: it leaves cleanly or the order waits.
3. Supply points under smoke or at night: capture works by presence, not by sight.
4. A unit finished while its building is being destroyed: it either appears at the door or the cost comes back.
5. The commander when it can't place a building (no room) or can't reach a point: it does something else, never
   spends supply on a site that can't be built.

## Left to the builder

- Building models (sizes about 8×6 m barracks, 10×8 m motor pool, 4×4 m gun pit, 6×6 m HQ), colours and flags.
- Exact build times per unit type within 10–30 s; card layout for the build bar.
- Where the five points sit on each map, within the rule above.
