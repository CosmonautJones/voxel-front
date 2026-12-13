# Frontlines

Choose Frontlines on the title screen, select Standard or Large and pick an operation. Try each of the three deployment buttons before pressing Deploy. You control Blue. Green rings mark independent allies whose numbers count toward Blue. Tap View objective to find the current flag.

| Operation | Flow | Starting positions |
| --- | --- | --- |
| Advance / Iron Run | Capture, defend, capture, defend, capture | North, main or south road |
| Hold the line / Valley Guard | Defend the village green from five waves | Green, west fields or north lane |
| Surrounded / Last Junction | Defend the market as the number of incoming directions grows from two to four. Green arrives 12 seconds into each wave. | Market, north or south blocks |
| Last Light / Sunspire | Defend the wall, fall back to Sun Court, then hold the beacon | Main wall, north wing or south wing |
| Take Sunspire / Sunspire | Capture a gate, hold it, take the court, defend it, capture the beacon | Main wall, orchard or quarry |
| Storm the Keep / Crownfall | Capture the first gate, hold it, take the courtyard, defend it and capture the far gate | West, north or east gate |
| Hold the Keep / Crownfall | Defend the courtyard as waves arrive from one, two and eventually three directions | Courtyard, west ward or east ward |

Sunspire occupies the eastern edge. In Last Light, a ten-second loss of control moves the flag to the next line. The same wave continues with its remaining time, surviving units and damage. Conceded lines stay lost between waves. Losing the beacon or the entire army ends the run. The fifth wave arrives from all three gates.

In both Sunspire operations, **Find allies** centers the camera on the marked green circle. Keep a Blue unit inside without Red for five uninterrupted seconds to bring in two Green squads on Standard or eight on Large. The active circle changes sides each wave. Green cannot trigger it again.

Sunspire and Crownfall give you 100 seconds to capture or 58 seconds to defend. Both sides start with artillery. Use the stairs to reach the battlements. Infantry above their opponents gain up to 8 m of sight and 4 m of range. Destroyed steps can disconnect a route. Each gate has two independent routes. To cross on top, right-click the opposite wall walk. To take the road, right-click the street beyond the arch. A destination directly in the overlap defaults to the road.

The four spans add 128 elevated nodes to the flow field. A blocked road leaves the deck usable. If the deck breaks, squads can take the stairs and regroup on the far wing. Soldiers caught on a collapsing section fall. House garrisons still use designated floor positions.

To repeat a director schedule, open `?front=waves&op=castle&seed=12` and select the same deployment. The seed controls approach and roster choices. Combat and card draws can still differ.

A local majority moves the flag meter. Progress decays when that majority disappears. Capture takes 6 seconds within an 85-second round outside Crownfall. During a defense (normally 42 seconds), Red wins if their meter reaches 10 seconds. Eliminating all enemies also clears a wave. Losing all friendly units ends the run.

Survivors, rubble and damage persist. Between waves the clock stops. Pick one of three cards by clicking, tapping or pressing 1, 2 or 3. A new draw samples without replacement. Weights below are relative, not percentages. The same option may appear in later draws. Each draft also brings 3 to 7 reserve squads on Standard or 12 to 28 on Large depending on losses. Hold orders persist. A new objective redirects automatic squads.

| Rarity | Card | Effect | Weight |
| --- | --- | --- | ---: |
| Common | Fresh boots | Two rifle squads | 36 |
| Common | Rocket team | One three-person team | 30 |
| Common | Field crew | Two engineer squads | 24 |
| Rare | Roll call | Restore up to two eliminated Blue infantry squads at full strength. Each loss can return once. | 23 |
| Rare | Second wind | Heal surviving friendly infantry | 17 |
| Rare | Reinforced | Give current friendly infantry 30 extra health | 15 |
| Epic | Green company | Three independently controlled allied squads | 10 |
| Epic | Air strike | Three automatic area effects on the incoming wave after five seconds | 9 |
| Legendary | Heavy armor | One tank that carries over if it survives | 4 |

Healing and revival only enter the deck when usable. Rewards are fixed per card in both sizes. Standard opens with 54 Blue units. Large opens with 216 Blue units and quadruples the number of incoming squads. Both use the same board size. The run lives in the tab and resets on reload.

## Next development options

1. **Run balance and pacing.** Compare several seeded playthroughs per start and army size. Record the first lost wave, capture changes, cards picked, survivors and frame times. Tune reserves against these results. Keep a playable path through the last round without a Legendary draw.
2. **More objectives.** Try an escort run with changing checkpoints, a rescue with two simultaneous extraction zones, or a branching campaign that lets the player choose which district to retain. Reuse the existing draft and boundary between waves.
3. **Army identity.** Test a choice between a squad upgrade and new arrivals. Carry veteran badges and persistent perks through a run. Add a small roster before introducing a deck editor.
4. **Independent factions.** Green currently shares Blue's victory conditions. Replace two-team assumptions in targeting, scoring, visibility, palette and selection with explicit alliances before adding 2v2 or three-way play. Verify allies never become enemy targets.
5. **Scale and scene depth.** Profile active units, bodies, navigation and shadows separately. Add distant simulation detail levels and pooled effects before increasing the map allocation. Keep contact shading and drifting cloud shadows available on WebGL. Benchmark richer reflections and lighting as an optional graphics tier.

## Verification

Run `node tests/run.js title frontlines` with the normal browser test setup. Set OP to advance, defend or surround. BIG=1 uses Large. The replay advances the simulation clock directly, so its FPS field is not a real-time performance benchmark.
