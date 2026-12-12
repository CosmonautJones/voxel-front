# The war table HUD: design

## Why

The player asked for a cleaner, more elegant interface that is easier to navigate, and said it should be
"baked into the game more so, rather than heavy overlays". Today every screen is built from frosted-glass
panels: a 300 px column on the left in setup, a glass bar at the top in battle, a glass block in the
bottom-right corner, glass pills for messages and glass cards for production. They cover a lot of the
miniature, they all look the same weight, and what a message is about (a wave, a building, a rally point) is
said in the middle of the screen, far from the place it is about.

## Goals

- What is about a place is shown at that place, in the world: a wave warning by its chevrons, a build result
  by the footprint, "rally point set" at the rally point, what a building makes over the building, the
  selected squad's name and rank over the squad.
- What is about the whole game sits on the screen's edges, without boxes: a top strip (the two sides, the
  clock, the speed), a bottom tray (what you can place, buy or build), and nothing else that persists.
- No frosted-glass slabs during play. Text sits on soft edge shading (gradients from the screen edge) and
  drop shadows. The middle of the view stays clear.
- Every screen uses the same three places, so the player always knows where to look: top strip, bottom
  tray, the world.

## Non-goals

- New game rules, units or missions.
- A 3D campaign map: the week stays a list (but without its box).
- Touch-first layout beyond keeping today's small-screen rules working.

## Anti-goals

- Information the player needs only reachable by hovering.
- World labels that pile up: at most one floating message at a place, and messages fade.
- Breaking the existing checks' ids: `#cards`, `#sides`, `#missions`, `#company`, `#shop`, `#brief`,
  `#fight`, `#msg`, `#prod`, `#pkinds`, `#bkinds`, `#objs`, `#feed`, `#end` keep their ids and roles.

## Approaches considered

1. **Restyle in place**: lighten the glass, shrink the panels. Cheap, but the left column and the corner
   block stay, and messages stay far from what they are about. It does not answer "baked in".
2. **Edges plus world (chosen)**: the three places above. The DOM keeps its ids, the layout moves to the
   edges, and a small world-label layer projects messages and chips onto points in the world each frame.
3. **Everything in WebGL** (labels as sprites, the tray as 3D toy soldiers on the table's rim). The most
   "in the world", but text in WebGL is blurry under the tilt-shift, hard to click and costly to build;
   most of the gain comes from position, not from the renderer.

## The design

**Top strip** (all phases, no box): blue on the left, red on the right, joined by a thin split line in the
team colours. In setup, each side shows its name, units and spend against the budget, and clicking a side
picks it (the old Armies tiles); Auto-fill and Clear sit under the picked side as small text buttons. In
battle, each end shows the men alive and, in a skirmish, supply and income; the clock is in the middle with
the speed glyphs and Plans beside it. In the campaign the strip shows requisition and the mission.

**Bottom tray** (no box, an edge gradient behind it): a row of small portrait chips. In setup, the six unit
types with cost and hotkey, then FIGHT at the right end. In deploy, the company's squads (and recruits).
On the campaign screen, the company with top-up buttons, then the recruit chips. In a skirmish, with
engineers selected, the three buildings.

**Top left** (menus only): the brand, then the menu as text tabs (Battle · Skirmish · Campaign), then the
battlefield, conditions, budget and difficulty as small chip rows. Hidden once the fight starts.

**The world**: `say(text, seconds, at)` takes an optional place; with one, the message floats above that
point and follows it on screen; without one it is a caption low in the middle, without a pill. Production
chips float above the selected building; a label floats over the selected squad (name, rank chevrons, men).
Objectives stay top left as plain lines. The kill feed is plain lines down the right edge.

**Corner**: one small settings button bottom right opens a popover with Miniature, Light, Director, Keys.

**Campaign**: the week is a frameless list down the left over edge shading; the briefing is plain text on the
left over the same shading with Deploy as the gold button; the camera looks at the objective's pennant.

**End card**: stays a centred card (a deliberate pause), made lighter.

## Left to the builder

Exact sizes, gradients and type scale, as long as the middle third of the screen stays clear during play and
everything stays legible over the brightest map (Farmland by day) and the darkest (Old Town at night).
