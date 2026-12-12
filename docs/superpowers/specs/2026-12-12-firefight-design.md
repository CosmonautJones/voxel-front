# Firefights: design

## Why

The player, watching battles: "the AI is awful right now. The hitboxes aren't very accurate, they move randomly it
seems like, and charge each other without holding, firing, having smart firefights. Can we mathematically make it
seem like it." Then: "no ducking or laying flat for the units, just have them find cover when needed; everyone should
take advantage of everything [being] destructible: using grenades, actively running from grenades like you would in
real life. Have them intelligent and making decisions." Then three ideas of their own: an attack order shown by a mark
over the enemy, which the squad closes on through cover; selecting an ally to cover and protect it; engineers putting
up walls for quick cover. And: "flares are quite blinding."

What the code does today (read, not guessed):

- A squad with no route holds, then after 20 quiet seconds hunts: each man walks down a flow field toward the nearest
  enemy on his own. A squad on a route marches and fires as it walks, and only stops to fight when an enemy it can see
  is within **12 m**. Riflemen see 34 m but reach 24 m, so they walk in; when the man they shoot at drops behind cover
  they lose sight and walk in again. Both sides do it, so squads meet at point blank.
- Each man re-picks his mark every 0.3–0.55 s (nearest visible), and descends the field alone, so a squad smears
  around obstacles and the marks flicker.
- A man's hitbox is an upright cylinder 0.36 m round at his feet. A pinned man is drawn flat on his front, 1.7 m long
  along his heading, but his hitbox stays a 0.6 m stub at his feet. Rounds pass through friendly men untouched.
- Flares are point lights of 1,400 that drift down to 1 m: a flare near a wall burns it white.

## Goals

1. **Bodies are what you hit.** Men stand upright always (no prone, no kneeling). A man's hitbox is a capsule from
   ankle to crown around his drawn body; a shooter aims at the part of it he can see; a man does not fire when a
   friendly is in his line. A round that hits a block stops (cover is the world itself).
2. **Cover is found, not faked.** A man who needs cover moves to a cell where the world shields his body from the
   threat: full cover (a wall or corner hides him; he steps out to fire) or chest cover (a low wall, sandbags, a
   crater lip, a wreck: his legs and hips are shielded and he fires over it). Pinned men run to the nearest cover
   within 8 m instead of lying down; with none, they fall back toward their own side.
3. **Squads fight as squads.** A squad keeps a contact list (enemies any of its men saw in the last 8 s, with where
   they were last seen). With contacts, the squad chooses what to do, every second, by expected outcome:
   - **Hold** (fire from cover) while it has a line on a contact within its effective range.
   - **Bound** (half the squad moves at most 10 m to the next cover toward the contact while the other half fires,
     then they swap) when no man has had a line for 5 s, or the contact is beyond effective range.
   - **Flank** (move around to a firing position at 60–120° off the contact's facing) when the contact is in strong
     cover and the squad is not losing.
   - **Assault** (close in, rifles firing on the walk, grenades) when the contact is mostly pinned or the squad
     outguns it 2:1.
   - **Fall back** to cover behind it when it is outgunned 1:2 and more than half its men are pinned.
   Fire superiority is computed, Lanchester-style: a side's fire on a contact = Σ over its men not pinned of
   P(hit at that distance against that cover) × rounds a second; P(hit) comes from the weapon's spread, so the numbers
   in the code are the same numbers the decisions use.
4. **Steady men.** A man keeps his mark while it is alive and in his line, and switches only to a much better one
   (one that is hurting him, or 40% closer). A squad spreads its fire: no more than half its men on one enemy while
   others are in sight. Men on the move keep formation around the squad's leader instead of each running the field.
5. **Grenades.** Rifle and engineer squads carry frag grenades (one a man). A man throws one at a contact 8–22 m off
   that is behind cover he cannot shoot through, or in a building (through its window or door), when no friendly is
   within 6 m of where it lands. It is lobbed, lands, rolls a little and bursts after a 2.5 s fuse: it hurts men and
   breaks blocks like any blast. Men who see a grenade land within 6 m run from it, away and to cover, until it bursts.
6. **Orders from the player.** In battle, with squads selected:
   - **Attack**: click an enemy squad. A red mark floats over it. The selected squads move, through cover, to the
     nearest firing positions within effective range of it and fire on it (others only if they are hurting them).
     When it is dead the mark goes and the squads hold.
   - **Cover**: Ctrl+click (long press on touch) one of your own squads. A blue mark floats over it. The selected
     squads follow it at 6–10 m, hold cover when it halts, and fire on whatever fires on it.
   Plain clicks keep their meaning (a click on your own squad selects it; on the map, moves).
7. **Sandbags.** Each engineer squad carries two sandbag lines: 3 m long, 1.3 m high, stacked in 3 s across the threat
   at a spot up to 6 m off, destructible blocks like the rest of the world. Engineers lay one on their own when their
   squad, or a squad they are covering, is pinned with no cover within 8 m; the player can order one from the Build
   tray (Sandbags) like a building.
8. **Flares light, not blind.** A flare's light on the ground stays as it is at 25 m up as it falls (its strength
   scales with the square of its height), at about half today's strength, and its burning head blooms less.

## Non-goals

- New unit types, maps or missions. Tanks, howitzers and the commander's strategy stay as they are (the commander's
  squads use the new squad behaviour like anyone's).
- Morale, routing off the map, or wounded men.

## Anti-goals

- Stalemates: holding must not freeze a battle. Bounding, flanking and assaulting must still settle a fight between
  two rifle squads in open ground within two minutes, and every existing battle-ends check must hold.
- Twitching: men visibly flipping between moving and stopping every few frames. Decisions are held for at least a
  second, and moves run to their cover.
- Frame time: the new thinking runs per squad, not per man per frame; the perf check's budget stands.
- A wall of sandbags across the map: two lines a squad, ever.

## Approaches

1. **Tune the existing rules** (raise the 12 m trigger, slow re-targeting, fix the cylinder). Cheapest, and it fixes
   the charge, but leaves men acting alone, no bounding, no grenades, no decisions. It does not answer "intelligent".
2. **A squad brain with scored options** (chosen): a small per-squad module scores hold / bound / flank / assault /
   fall back from computed fire superiority and contact memory, and hands each man a posture and a spot. Men keep
   their existing machinery (cover cells, firing, routes) underneath. Moderate cost, testable with numbers.
3. **Full utility AI per man** with influence maps. The most lifelike on paper, the most expensive per frame, and hard
   to test; squads would still need coordinating on top.

## Decided

- Approach 2, built as `js/rts/tactics.js` (squad brain, contacts, fire superiority, grenades and dodging) and
  `js/rts/body.js` (capsule, visible aim point, line-of-fire), with cover search rewritten in `js/rts/cover.js`.
- Ctrl+click for Cover, so a plain click keeps selecting (the player's idea, with that one change).
- Sandbags carried and slow-ish, not instant (the player's idea, limited).
- The ledger records each tuning number as a ruling.

## Left to the builder

- Exact scoring weights, the effective-range threshold (around P(hit) 0.3 against a standing man), and bounding
  distances, within the numbers above, tuned against the firefight checks.
- How the attack and cover marks are drawn (world-pinned DOM like the HUD round, or sprites).

## Added by the player during design

- "The gun fire should be like real fire fights": magazines and reloads (riflemen fire a clip of 8, then reload),
  aimed single shots at range and quicker fire close in, suppressing fire at where a contact was last seen (the
  holding half of a bounding squad does this), tracers on one round in four, dust where misses strike.
- "Add to the detail of the death animations": how a man falls depends on where he was hit (head: drops where he
  stands; chest: carried back along the round's line onto his back; legs: to his knees, then forward); his rifle falls
  apart from him; a man hit and not killed flinches and fights on. Blasts keep today's throws and gibs.
