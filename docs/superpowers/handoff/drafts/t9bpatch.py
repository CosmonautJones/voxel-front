D = ''   # run from the repo root
def sub(s, old, new, n=1):
    assert s.count(old) == n, (old[:90], s.count(old)); return s.replace(old, new)

p = D + 'js/rts/skirmish.js'; s = open(p).read()
s = sub(s, "import { canWalk } from './nav.js';", "import { canWalk } from './nav.js';\nimport { TYPES } from './config.js';")
s = sub(s, "export const START = 600, HQ_INCOME = 4, POINT_INCOME = 3, POINT_R = 6, TAKE = 10;",
           "export const START = 600, HQ_INCOME = 4, POINT_INCOME = 3, POINT_R = 6, TAKE = 10, HOLD_HQ = 20, BROKE = 30;")
s = sub(s, "export const SK = { supply: [0, 0], earned: [0, 0], built: [0, 0], hq: [-1, -1], hqBox: [null, null], checkT: 0, points: [], mult: [1, 1] };   // mult: each side's income × (difficulty)",
           "export const SK = { supply: [0, 0], earned: [0, 0], built: [0, 0], hq: [-1, -1], hqBox: [null, null], checkT: 0, points: [], mult: [1, 1], cap: [0, 0], broke: [0, 0] };   // mult: each side's income × (difficulty); cap: seconds side t's HQ has been held against it; broke: seconds side t has had no units and no money for a squad")
s = sub(s, "export function startSkirmish() { SK.supply = [START, START]; SK.earned = [0, 0]; SK.built = [0, 0]; SK.checkT = 0; resetPoints(); }",
           "export function startSkirmish() { SK.supply = [START, START]; SK.earned = [0, 0]; SK.built = [0, 0]; SK.checkT = 0; SK.cap = [0, 0]; SK.broke = [0, 0]; resetPoints(); }")
s = sub(s, """// the winner once a side has lost its HQ (-1: both at once), else null; checked twice a second. A side with its HQ
// standing still has a building, and can buy more men, so it is not out while the HQ stands
export function skirmishWinner(dt) {
  if ((SK.checkT -= dt) > 0) return null; SK.checkT = .5;
  const lost = [0, 1].map(t => !hqAlive(t));
  return lost[0] && lost[1] ? -1 : lost[0] ? 1 : lost[1] ? 0 : null;
}""", """// the winner once a side is out (-1: both at once), else null; checked twice a second. A side is out when its HQ is
// brought down; when the enemy's infantry have stood within 6 m of it for 20 s with none of its own within 12 m (one
// of its men coming back starts the count again); or when it has had no units left and too little supply to buy the
// cheapest squad for 30 s
const CHEAPEST = Math.min(...Object.values(TYPES).map(T => T.cost));
const boxD = (s, x, z) => Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1));   // 0 inside it
export function skirmishWinner(dt, units = []) {
  if ((SK.checkT -= dt) > 0) return null; SK.checkT = .5;
  const lost = [0, 1].map(t => {
    if (!hqAlive(t)) return true;
    const s = sites[SK.hq[t]]; let them = 0, us = 0, any = false;
    for (const u of units) {
      if (!u.alive) continue; if (u.team === t) any = true;
      if (u.kind !== 'inf') continue; const d = boxD(s, u.x, u.z);
      if (u.team === t ? d < 12 : d < 6) u.team === t ? us++ : them++;
    }
    SK.cap[t] = them && !us ? SK.cap[t] + .5 : 0;
    SK.broke[t] = !any && SK.supply[t] < CHEAPEST ? SK.broke[t] + .5 : 0;
    return SK.cap[t] >= HOLD_HQ || SK.broke[t] >= BROKE;
  });
  return lost[0] && lost[1] ? -1 : lost[0] ? 1 : lost[1] ? 0 : null;
}""")
open(p, 'w').write(s)

p = D + 'js/rts/main.js'; s = open(p).read()
s = sub(s, "w = G.mode === 'skirmish' && !G.endT ? skirmishWinner(dt) : null;", "w = G.mode === 'skirmish' && !G.endT ? skirmishWinner(dt, units) : null;")
s = sub(s, "    else if (G.mode === 'skirmish') { if (w != null) { G.endT = .01; G.slowT = 1.6; G.win = w; } }   // a skirmish: until an HQ falls, no time limit",
           "    else if (G.mode === 'skirmish') { if (w != null) { G.endT = .01; G.slowT = 1.6; G.win = w; } }   // a skirmish: until a side is out (skirmishWinner), no time limit")
open(p, 'w').write(s)

p = D + 'js/rts/ui.js'; s = open(p).read()
s = sub(s, "import { SK, income, START } from './skirmish.js';", "import { SK, income, START, HOLD_HQ } from './skirmish.js';")
s = sub(s, "  if (sk) for (let t = 0; t < 2; t++) $('sup' + t).innerHTML = `${Math.floor(SK.supply[t]).toLocaleString()}<small>+${income(t)}/s</small>`;",
           """  if (sk) for (let t = 0; t < 2; t++) {
    $('sup' + t).innerHTML = `${Math.floor(SK.supply[t]).toLocaleString()}<small>+${income(t)}/s</small>`;
    const c = $('cap' + t), f = SK.cap[t] / HOLD_HQ; c.hidden = !f; if (f) c.firstChild.style.width = (Math.min(1, f) * 100).toFixed(1) + '%';   // their HQ being taken
  }""")
open(p, 'w').write(s)

p = D + 'index.html'; s = open(p).read()
s = sub(s, """  <div class="end blue"><span class="n" id="n0">0</span><b id="sup0"></b></div>""",
           """  <div class="end blue"><span class="n" id="n0">0</span><b id="sup0"></b><i class="cap" id="cap0" hidden title="Your HQ is being taken"><s></s></i></div>""")
s = sub(s, """  <div class="end red"><span class="n" id="n1">0</span><b id="sup1"></b></div>""",
           """  <div class="end red"><span class="n" id="n1">0</span><b id="sup1"></b><i class="cap" id="cap1" hidden title="Their HQ is being taken"><s></s></i></div>""")
s = sub(s, "  #bar .end{display:flex;flex-direction:column;align-items:flex-start;line-height:1} #bar .end.red{align-items:flex-end}",
           "  #bar .end{display:flex;flex-direction:column;align-items:flex-start;line-height:1} #bar .end.red{align-items:flex-end}\n  #bar .cap{display:block;width:64px;height:4px;margin-top:4px;border-radius:2px;background:rgba(255,255,255,.18);overflow:hidden} #bar .cap[hidden]{display:none} #bar .cap s{display:block;height:100%;width:0;background:#f2c230} #bar .end.red .cap s{margin-left:auto}")
open(p, 'w').write(s)
print('ok')
