// ───────────────────────── Voxel Front: Tactics. The computer opponent: given a game, the next thing its side does.
// It looks one action ahead: for one unit at a time it weighs every square that unit can reach and everything it
// could do there, and takes the best. No dice: the same position always gets the same answer.
import { N, TERRAIN, isBuilding, UNITS } from './data.js';
import { shown, unitAt, reach, targets, preview, canCapture, canBuild } from './rules.js';

const I = (x, y) => y * N + x;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const TURN_ORDER = ['arty', 'sniper', 'tank', 'rocket', 'rifle'];   // guns fire before the others walk into the way
const FAR = 1e6;

// how far every square is from the nearest of `goals`, as this kind of unit travels, ignoring who stands where
function distances(s, on, goals) {
  const d = new Float64Array(N * N).fill(FAR), open = [];
  for (const k of goals) { d[k] = 0; open.push(k); }
  while (open.length) {
    let b = 0; for (let k = 1; k < open.length; k++) if (d[open[k]] < d[open[b]]) b = k;
    const at = open.splice(b, 1)[0], x0 = at % N, y0 = (at / N) | 0;
    const into = TERRAIN[s.tiles[at].t].cost?.[on] ?? 1;   // walking backwards from the goal: the cost is the square stepped into
    for (const [dx, dy] of DIRS) {
      const x = x0 + dx, y = y0 + dy; if (x < 0 || y < 0 || x >= N || y >= N) continue;
      const k = I(x, y); if (TERRAIN[s.tiles[k].t].cost?.[on] == null) continue;
      if (d[at] + into < d[k]) { if (d[k] === FAR) open.push(k); d[k] = d[at] + into; }
    }
  }
  return d;
}

// Each squad that can take buildings is given one to go for, nearest first, so they spread out instead of queueing
// for the same town. Returns the square index this unit should head for, or -1.
function buildingFor(s, unit) {
  const mine = s.units.filter(u => u.team === unit.team && UNITS[u.type].captures).sort((a, b) => a.id - b.id);
  const open = new Set(); s.tiles.forEach((q, k) => { if (isBuilding(q.t) && q.owner !== unit.team) open.add(k); });
  for (const u of mine) {   // a squad already standing on one keeps it
    const k = I(u.x, u.y); if (open.has(k)) { if (u === unit) return k; open.delete(k); }
  }
  for (const u of mine) {
    if (open.has(I(u.x, u.y)) || !open.size) continue;
    const d = distances(s, UNITS[u.type].on, [I(u.x, u.y)]);
    let best = -1; for (const k of open) if (best < 0 || d[k] < d[best]) best = k;
    if (u === unit) return d[best] < FAR ? best : -1;
    open.delete(best);
  }
  return -1;
}

function bestFor(s, u) {
  const U = UNITS[u.type], team = u.team, r = reach(s, u);
  const foes = s.units.filter(o => o.team !== team);
  // where it wants to be: capturers at their building, the rest near the enemy (howitzers and snipers at arm's length)
  let field, keep = 0;
  if (U.captures) { const g = buildingFor(s, u); field = distances(s, U.on, g >= 0 ? [g] : foes.map(o => I(o.x, o.y))); }
  else { field = distances(s, U.on, foes.map(o => I(o.x, o.y))); keep = u.type === 'arty' ? 3 : u.type === 'sniper' ? 2 : 1; }

  let best = null, bestV = -Infinity;
  const consider = (v, act) => { if (v > bestV) { bestV = v; best = act; } };
  for (const [k, cell] of r) {
    if (!cell.stop) continue;
    const x = k % N, y = (k / N) | 0, q = s.tiles[k];
    let pos = -150 * Math.max(0, field[k] - keep) + 60 * TERRAIN[q.t].cover;
    if (keep > 1 && foes.some(o => Math.abs(o.x - x) + Math.abs(o.y - y) === 1)) pos -= 800;   // guns do not sit next to the enemy
    if (q.t === 'factory' && q.owner === team) pos -= 500;                                       // nor does anyone block the factory
    const move = then => ({ a: 'move', id: u.id, x, y, then });
    consider(pos, move('wait'));
    if (canCapture(s, u, x, y)) {
      const left = q.cap - shown(u.hp), hq = q.t === 'hq';
      consider(pos + (left <= 0 ? (hq ? 100000 : 9000) : 4000 + 100 * shown(u.hp) + (hq ? 2000 : 0)), move('capture'));
    }
    for (const t of targets(s, u, x, y)) {
      const p = preview(s, u, x, y, t.x, t.y), tq = s.tiles[I(t.x, t.y)];
      let v;
      if (t.id == null) {   // an empty town: only worth a shell if the enemy is being paid for it
        if (tq.owner !== 1 - team) continue;
        v = p.collapse ? 2500 : 600 * p.shell;
      } else {
        const d = unitAt(s, t.x, t.y);
        v = (p.dmg + p.extra) * UNITS[d.type].cost / 100 - p.back * U.cost / 100;
        if (p.left === 0) v += 3000;
        if (p.mine === 0) v -= 3000;
        if (tq.owner === 1 - team && p.shell) v += 400 * p.shell;
        if (isBuilding(tq.t) && tq.owner === team && UNITS[d.type].captures) v += tq.t === 'hq' ? 20000 : 3000;   // it is taking something of ours
        if (v <= 0) continue;   // a bad exchange is worse than not firing
      }
      consider(pos + v, { ...move('fire'), tx: t.x, ty: t.y });
    }
  }
  return best;
}

function purchase(s) {
  const team = s.turn, mine = s.units.filter(u => u.team === team), foes = s.units.filter(u => u.team !== team);
  const n = (list, ...types) => list.filter(u => types.includes(u.type)).length;
  const spots = []; s.tiles.forEach((q, k) => { if (q.t === 'factory' && q.owner === team) spots.push(k); });
  for (const k of spots) {
    const x = k % N, y = (k / N) | 0, can = t => canBuild(s, x, y, t);
    if (!can('rifle') || mine.length >= 14) continue;
    let want = null;
    if (n(mine, 'rifle', 'rocket') < 3) want = 'rifle';
    else if (n(foes, 'tank') > n(mine, 'rocket', 'tank') && can('rocket')) want = 'rocket';
    else if (can('tank')) want = n(mine, 'tank') >= 2 && !n(mine, 'arty') ? 'arty' : 'tank';
    else if (n(mine, 'rifle', 'rocket') < 6) want = 'rifle';
    if (want && can(want)) return { a: 'build', x, y, type: want };
  }
  return null;
}

export function nextAction(s) {
  const mine = s.units.filter(u => u.team === s.turn && !u.done)
    .sort((a, b) => TURN_ORDER.indexOf(a.type) - TURN_ORDER.indexOf(b.type) || a.id - b.id);
  if (mine.length) return bestFor(s, mine[0]);
  return purchase(s) || { a: 'end' };
}
