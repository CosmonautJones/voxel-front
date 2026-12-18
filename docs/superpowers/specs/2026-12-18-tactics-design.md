# Voxel Front: Tactics — a turn-based game for phones on the same table

Agreed in conversation on 2026-12-18. The user asked for "a mobile game like Advance Wars 2" on the voxel engine, and
approved the design below as proposed ("Let's do that"). Lines marked *builder's call* were not discussed: they are
the builder's choices and can be changed without reopening the rest.

## Why

Voxel Front's README has said "economy and base building come later" since the first round. This is that step, done
as its own game: one you play, turn by turn, on a phone in about ten minutes, instead of one you set up and watch.

**It is a game in the genre, not a copy of one.** Square grid, turns, capturing buildings for income, building
units: those are the genre's. The name, units, maps and look are Voxel Front's own. No commanders, maps, names or
artwork from Advance Wars.

Goals:
- A complete game against a computer opponent on a phone: start, play, win or lose, play again.
- Every result can be read before it is chosen: the damage an attack will do and take is shown first, and it is what
  happens.
- Destruction counts. A town that is shelled down is gone from the game: no income, no capture, little cover.
- It looks like Voxel Front: the same table, models, shells, rubble and tilt-shift.
- Closing the tab loses nothing.

Non-goals (this version): fog of war, commanders and powers, a campaign, online play, more than one map, air and sea
units, transports, fuel and ammunition, an app-store build, playing offline.

Anti-goals: a result that differs from its preview; a rule the player can only learn by losing to it; taps that land
on the wrong square on a phone; a board where a unit can't be found behind a building; changing how Voxel Front (the
battle simulator, `index.html`) plays.

## Approaches

1. **A second game in this repository, sharing the engine and the models** (chosen). `tactics.html` beside
   `index.html`, its code in `js/tac/`. Nothing is copied a third time, the soldiers and tanks are the same ones, and
   Voxel Front itself is not edited. Costs: two games in one repo, and a release of one ships the other.
2. **Turn Voxel Front itself into the turn-based game.** One game to maintain, but it throws away the simulator that
   exists and round four that is already planned. Rejected: the user asked for a new game.
3. **A new repository with its own copy of the engine**, as Voxel Front was made from voxel-demolition. Clean
   separation, but a third copy of the engine and of the models to keep in step. Can still be done later by moving
   `tactics.html` and `js/tac/` out.

How attacks resolve was the other fork, put to the user as three options: destruction for show only; **destruction
that counts, with damage from a fixed table** (chosen); or playing each attack out live in the simulator (rejected:
neither the player nor a computer opponent can plan around it).

## Constraints

- No build step: static files, native ES modules, three.js r160 from the CDN through an import map, as now.
- The engine (`js/*.js`) and the simulator (`js/rts/*.js`, `index.html`) are used as they are, not edited. The
  tactics game imports what it needs from them (the world grid, physics, effects, audio, the camera, the tilt-shift,
  the models, the painted ground) and does **not** import `js/rts/units.js`, the real-time soldiers.
- The rules, the computer opponent and the map are plain modules with no three.js and no DOM, so they run under
  Node and are tested there in seconds. (The existing browser tests take about forty minutes on software WebGL.)
- Phones first: portrait and landscape, touch targets at least 44 px, safe-area insets, nothing that needs a
  keyboard, hover or right click. Mouse and keyboard still work.

## The game

### Board
16 × 16 squares of 6 m on the existing 96 m table. One map, **Twin Bridges** (*builder's call*): a river down the
middle with two bridges, a headquarters in opposite corners, a factory beside each, towns on both banks and woods
between. It is symmetric under a half turn, so neither side has the better ground.

| Square | Cover | On foot | Tracks | Wheels | Notes |
| --- | --- | --- | --- | --- | --- |
| Road, bridge | 0 | 1 | 1 | 1 | |
| Grass | 1 | 1 | 1 | 2 | |
| Woods | 2 | 1 | 2 | 3 | |
| Town | 3 | 1 | 1 | 1 | pays, can be taken, can be shelled down |
| Factory | 3 | 1 | 1 | 1 | pays, can be taken, builds units; reinforced |
| Headquarters | 4 | 1 | 1 | 1 | pays, lose it and you lose; reinforced |
| Rubble | 1 | 1 | 2 | 3 | what a town leaves |
| River | – | – | – | – | cannot be entered |

Numbers are the cost to enter. A unit may pass through its own side's units but not the enemy's, and may not stop on
an occupied square.

### Units
Each has 10 strength. The five existing models.

| Unit | Cost | Moves | Goes on | Range | |
| --- | --- | --- | --- | --- | --- |
| Riflemen | 1,000 | 3 | foot | 1 | take buildings |
| Rocket team | 3,000 | 2 | foot | 1 | take buildings; the answer to tanks |
| Sniper team | 2,500 | 2 | foot | 2 | may move and fire; only another sniper can answer; cannot hurt tanks |
| Tank | 7,000 | 5 | tracks | 1 | |
| Howitzer | 6,000 | 3 | wheels | 2–3 | fires or moves, not both; never fires back |

### Fighting
Strength is kept as 0–100 and shown as 1–10 (rounded up). An attack does

    damage = base × (attacker's shown strength ÷ 10) × (1 − cover × defender's shown strength ÷ 100), rounded

with no luck in it. `base`, attacker down the side, defender across:

| | Riflemen | Rockets | Snipers | Tank | Howitzer |
| --- | --- | --- | --- | --- | --- |
| Riflemen | 55 | 45 | 60 | 5 | 15 |
| Rocket team | 65 | 55 | 70 | 55 | 70 |
| Sniper team | 70 | 65 | 55 | – | 20 |
| Tank | 75 | 70 | 75 | 55 | 70 |
| Howitzer | 85 | 80 | 85 | 60 | 70 |

If the defender survives, is not a howitzer, can hurt the attacker and has the attacker within its own range, it
fires back with the strength it has left. The preview shows both numbers, and anything else the attack will do,
before the player confirms.

### Buildings
- **Income:** 1,000 a turn for each building a side holds, paid at the start of its turn.
- **Repairs:** a unit that starts its turn on one of its own side's buildings gains 2 strength, free. (*Builder's
  call*: the genre usually charges; free is one rule fewer.)
- **Taking one:** a building has 20 capture points. Riflemen or a rocket team standing on a building that is not
  theirs can Capture: it takes off their shown strength. At 0 the building is theirs and back at 20. Moving off,
  or dying, resets it. Taking the enemy headquarters wins.
- **Shelling one down** (the rule the engine makes possible): a town has 3 structure. An attack by a tank or a
  rocket team on a unit in a town takes 1 off; a howitzer takes 2. Tanks, rocket teams and howitzers may also fire
  on a town with nobody in it, if it is not their own side's. At 0 the town comes down: the square is rubble for the
  rest of the game, nobody owns it, and a unit in it loses 2 more strength. Rifle and sniper fire does nothing to
  structure. Factories and headquarters are reinforced and never come down. (*Builder's call*: so a game can't be
  stalled by levelling the one thing it is won by.)

### A turn
Income and repairs, then the side moves each unit once, in any order: move (or stay), then Fire, Capture or Wait. A
factory with nothing on it can build one unit a turn if the side can pay; the new unit acts next turn. End turn hands
over. A side wins by taking the enemy headquarters or destroying the enemy's last unit. Each side starts with two
squads of riflemen and its headquarters, its factory and two towns. (*Builder's call.*)

### Playing it
- Tap a unit of yours that has not acted: the squares it can reach are tinted blue and those it could hit red.
- Tap a tinted square: it walks there and the action buttons come up (Fire, Capture, Wait). Tap elsewhere or Back to
  put it back.
- Fire: tap a marked target. A card shows what you will do and what you will take; tap again, or Confirm, to fire.
- Tap an empty factory of yours for the build sheet: five cards with portrait, cost and one line each.
- Tap any other unit or square to read it: what it is, strength, cover; for an enemy, where it can reach (in red).
- A tap during the computer's turn plays the rest of it quickly.
- One finger drags the board, two pinch, turn and tilt. A button re-centres.
- End turn is on screen during your turn except while a unit's action is being chosen (the bar is full then), and
  asks first if units have not moved.
- Units that have acted show a dimmed ring. Every unit carries a marker in its side's colour, and its strength when
  below 10, drawn over whatever is in front of it, so nothing is lost behind a building.
- Buildings fly their owner's colour; one being captured shows the points left.

### Opponents
- **Computer** (red): takes its turn with the same rules and the same animations, sped up. It takes buildings with
  infantry, attacks when the exchange favours it, keeps howitzers back, buys to answer what it sees, and shells a
  town the player holds when it has nothing better to shoot. One difficulty.
- **Two players** on one phone: a banner between turns says whose it is.

### Saving
The whole game is written to the browser's storage after every action and at the end of every turn. Opening the page
offers to continue. A saved game rebuilds its board with the fallen towns already rubble.

## How it is built (builder's calls throughout)

- `tactics.html`: the page, its own styles, the import map (engine and simulator files at their current version
  tags, so both games share a cache).
- `js/tac/rules.js`: the whole game as data and pure functions: new game, what a unit can reach, what it can hit,
  the preview of an attack, applying a move, ending a turn, who has won. Applying an action returns the new state and
  a list of events (walked, fired, lost, fired back, captured, came down, built) for the view to play.
- `js/tac/data.js`: squares, units, the damage table, the map as a grid of letters.
- `js/tac/ai.js`: the computer opponent: a function from a state to the next action.
- `js/tac/board.js`: paints the ground and builds the map from voxels: small buildings set at the back of their
  square so a unit stands in the yard in front, trees round the edge of a woods square, the river and bridges.
  Brings a town down with the engine when the rules say so.
- `js/tac/view.js`: draws units (instanced soldiers, tank and gun models), rings, markers, tints and flags, and plays
  the event list: walking, tracers, shells that really hit the blocks, casualties, flags changing, the collapse.
- `js/tac/ui.js`: panels, buttons, taps.
- `js/tac/main.js`: the frame loop, saving, the console and test hook `window.TAC`.
- **Battery:** nothing simulates between actions, so the frame is redrawn only while something is moving (camera,
  animation, falling blocks). Shadows and resolution are lowered on phones; the tilt-shift is gentler than in the
  simulator so the board stays readable, and can be turned off.
- **Blocks follow rules, not the other way round.** Shells on a town that still has structure are sized to knock
  holes in it, not fell it; at 0 the engine is made to bring it down. Fire on reinforced buildings chips them.

## Tests

- Under Node (`node --test "tests/tac/*.test.mjs"`): movement costs and blocking; ranges; every cell of the damage table through
  the formula; counter-fire rules; capture, reset and the headquarters win; income and repairs; structure, collapse
  and its extra damage; building units; the preview equals the result; saving and loading; the computer opponent only
  ever returns legal actions, and two of them playing each other reach a winner.
- In the browser (the existing runner, pointed at `tactics.html`): the board builds without page errors; a tap on a
  unit, a square and Wait moves it; an attack ends with the strengths the rules gave; a shelled-down town has lost
  most of its blocks and reads as rubble; the computer finishes its turn; reload restores the game; the same at a
  phone-sized viewport with touch.

## Left to the builder

The map's exact layout; the computer opponent's weights; animation timings; colours and wording; whether the river
is dug as well as painted.
