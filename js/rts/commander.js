// ───────────────────────── the red commander (first version): plays a side of a skirmish by the player's rules,
// thinking once a second. It knows the map, the supply points and its own side; of the enemy, only what its men have
// seen (and the enemy HQ once one of them has had it in sight). One entry, stepCommander, so it can be replaced whole.
import { SK } from './skirmish.js';
import { buildings, KINDS, canBuild, queue, unlocked } from './bases.js';
import { units, strength } from './units.js';
import { TYPES } from './config.js';

// log: every order it gives { t, why: 'point' | 'own' | 'seen' | 'hq' | 'build', x, z, ref, grps, ok }, for the tests
export const cmd = { t: 0, think: 0, attackT: 0, attacking: false, hqSeen: false, want: null, scan: 0, roomT: -1e9, log: [], seen: new Map(), spot: new Map(), task: new Map(), skip: new Map() };   // skip: points given up on lately (point -> when)
export function resetCommander() {
  Object.assign(cmd, { t: 0, think: 0, attackT: 0, attacking: false, hqSeen: false, want: null, scan: 0, roomT: -1e9, log: [] });
  cmd.seen.clear(); cmd.spot.clear(); cmd.task.clear(); cmd.skip.clear();
}
const ORDER_OF_BUILD = ['barracks', 'motor', 'pit'];
// how good it is: how often it thinks (s), how much stronger than what it has seen it waits to be before it attacks,
// with how many squads, the supply it keeps back, its income (× the rules') and (battle missions) its army (× budget)
export const DIFFS = [
  { n: 'Recruit', think: 2, ratio: 2, squads: 6, reserve: 250, income: .75, fill: .8 },
  { n: 'Regular', think: 1, ratio: 1.5, squads: 5, reserve: 150, income: 1, fill: 1 },
  { n: 'Veteran', think: .7, ratio: 1.25, squads: 4, reserve: 100, income: 1.25, fill: 1.2 },
];
export const knobs = { ...DIFFS[1] };
// harder: one notch up (a Veteran gets half as much income again)
export function setDifficulty(i, team = 1, harder = false) {
  Object.assign(knobs, DIFFS[Math.min(2, i + (harder ? 1 : 0))]); if (harder && i >= 2) knobs.income = 1.5;
  SK.mult[team] = knobs.income; SK.mult[1 - team] = 1;
}
const note = e => { cmd.log.push({ t: Math.round(cmd.t * 10) / 10, ...e }); if (cmd.log.length > 4000) cmd.log.splice(0, 1000); };
const mid = b => [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2];
const dist = (a, x, z) => Math.hypot(a.x - x, a.z - z);

// what its side has seen of the enemy: each man, where and when last seen (forgotten after 30 s, or when he falls)
function look(team) {
  for (const u of units) if (u.team !== team) {
    if (!u.alive) { cmd.seen.delete(u.id); continue; }
    if (u.spotT !== cmd.spot.get(u.id)) { cmd.spot.set(u.id, u.spotT); if (u.spotT > -98) cmd.seen.set(u.id, { u, x: u.x, z: u.z, t: cmd.t }); }
  }
  for (const [id, s] of cmd.seen) if (cmd.t - s.t > 30) cmd.seen.delete(id);
  const box = SK.hqBox[1 - team];
  if (box && !cmd.hqSeen) { const x = (box[0] + box[2]) * .1, z = (box[1] + box[3]) * .1; cmd.hqSeen = units.some(u => u.alive && u.team === team && Math.hypot(u.x - x, u.z - z) < u.T.sight); }
}
const seenStrength = () => { let s = 0; for (const { u } of cmd.seen.values()) s += u.T.cost / u.T.squad; return s; };

// an order through the game's own: its squads go there, and what it was for is remembered
function send(api, sqs, x, z, why, ref) {
  const r = api.order(sqs.map(s => s.grp), x, z);
  note({ why, x, z, ref, grps: sqs.map(s => s.grp), ok: r });
  if (r !== 'refused' && r !== 'busy') for (const s of sqs) cmd.task.set(s.grp, { why, x, z, ref, t: cmd.t });
  return r;
}
// a squad with nothing to do: no task, or one it has finished (holding there a while), except a point's garrison. A
// point not taken in 90 s, or one its squad has stopped short of (held more than 8 m off), is given up for a minute
export function idle(s, team) {
  const k = cmd.task.get(s.grp); if (!k) return true;
  if (k.why === 'point') {
    const p = SK.points[k.ref];
    if (p && p.holder !== team) {
      if (cmd.t - k.t < 90 && !(s.mode === 'hold' && dist(s, p.x, p.z) > 8 && cmd.t - k.t > 5)) return false;
      cmd.skip.set(k.ref, cmd.t); cmd.task.delete(s.grp); return true;
    }
    if (cmd.t - k.t < 20 || s.mode !== 'hold') return false; return !k.garrison;
  }
  return s.mode === 'hold' && cmd.t - k.t > 20;
}

// ───────────────────────── building
function build(team, sq, api, hq) {
  const rising = buildings.find(b => b.team === team && !b.dead && b.done < 1), engs = sq.filter(s => s.type === 'engineer');
  if (rising) {   // keep engineers at it
    const [cx, cz] = mid(rising);
    for (const s of engs) if (dist(s, cx, cz) > Math.max(rising.x1 - rising.x0, rising.z1 - rising.z0) / 2 + 4 && idle(s, team)) send(api, [s], cx + (hq.x0 < rising.x0 ? -1 : 1) * ((rising.x1 - rising.x0) / 2 + 1.5), cz, 'own', rising);
    return;
  }
  cmd.want = null;
  const k = ORDER_OF_BUILD.find(k => !buildings.some(b => b.team === team && b.kind === k && !b.dead)); if (!k || !engs.length) return;
  const K = KINDS[k], spare = SK.supply[team] - knobs.reserve;
  // Short HQ holds can end a match before a late barracks finishes. Start saving after the opening minute.
  if (k === 'barracks' && cmd.t < 60 && spare < K.cost) return;
  if (cmd.t - cmd.roomT < 30) return;   // nowhere to put it lately: buy and take ground instead
  if (spare < K.cost) { cmd.want = k; return; }   // saving for it
  // a spot: rings round the HQ, then by points it holds; a few looked at each second
  const [hx, hz] = mid(hq), spots = [];
  for (const r of [9, 13, 17, 21, 25]) for (let a = 0; a < 12; a++) spots.push([hx + r * Math.cos(a * Math.PI / 6), hz + r * Math.sin(a * Math.PI / 6)]);
  for (const p of SK.points) if (p.holder === team) for (let a = 0; a < 8; a++) spots.push([p.x + 7 * Math.cos(a * Math.PI / 4), p.z + 7 * Math.sin(a * Math.PI / 4)]);
  for (let n = 0; n < 10; n++, cmd.scan++) {
    if (cmd.scan >= spots.length) { cmd.scan = 0; cmd.roomT = cmd.t; return; }
    const [x, z] = spots[cmd.scan], ok = canBuild(team, k, x, z);
    if (ok !== true) continue;
    const e = engs.slice().sort((a, b) => dist(a, x, z) - dist(b, x, z))[0], r = api.build(e.grp, k, x, z);
    note({ why: 'build', kind: k, x, z, grps: [e.grp], ok: r }); cmd.scan = 0;
    if (r === 'ok') { const b = buildings.at(-1); cmd.task.set(e.grp, { why: 'own', x, z, ref: b, t: cmd.t }); }
    return;
  }
}

// ───────────────────────── buying: riflemen most; rockets against tanks it has seen; a tank or two; a gun; a sniper
function buy(team, sq) {
  const U = new Set(unlocked(team)), mine = buildings.filter(b => b.team === team && !b.dead && b.done >= 1);
  const has = t => sq.filter(s => s.type === t).length + mine.reduce((n, b) => n + b.q.filter(q => q === t).length, 0);
  for (let k = 0; k < 2; k++) {
    const tanks = [...cmd.seen.values()].filter(s => s.u.kind === 'tank').length;
    const t = !has('engineer') ? 'engineer'
      : U.has('arty') && !has('arty') ? 'arty'
      : U.has('rocket') && tanks && has('rocket') < tanks + 1 ? 'rocket'
      : U.has('tank') && has('tank') < 1 + Math.floor(sq.length / 6) ? 'tank'
      : U.has('sniper') && !has('sniper') ? 'sniper' : 'rifle';
    const save = cmd.want ? KINDS[cmd.want].cost : 0;
    if (SK.supply[team] - TYPES[t].cost < (t === 'engineer' ? 0 : knobs.reserve + save)) return;
    const b = mine.filter(b => KINDS[b.kind].makes.includes(t)).sort((a, c) => a.q.length - c.q.length)[0];
    if (!b || b.q.length >= 2 || queue(b, t) !== 'ok') return;
  }
}

// ───────────────────────── fighting
function defend(team, sq, api) {   // an enemy seen within 30 m of one of its buildings: the squads near it go for him
  for (const b of buildings) {
    if (b.team !== team || b.dead) continue;
    const [cx, cz] = mid(b);
    let foe = null, fd = 30;
    for (const s of cmd.seen.values()) { const d = Math.hypot(s.x - cx, s.z - cz); if (cmd.t - s.t < 5 && d < fd) { fd = d; foe = s; } }
    if (!foe) continue;
    const near = sq.filter(s => s.type !== 'arty' && s.type !== 'engineer' && dist(s, cx, cz) < 30 && cmd.task.get(s.grp)?.why !== 'seen');
    if (near.length) send(api, near, foe.x, foe.z, 'seen', foe.u.id);
  }
}
export function points(team, sq, api, hq, pool) {   // the points it doesn't hold, nearest first: two infantry squads each
  const [hx, hz] = mid(hq);
  pool = pool.filter(s => s.type !== 'tank');   // only infantry take a point
  const want = SK.points.map((p, i) => ({ p, i })).filter(({ p, i }) => p.holder !== team && !(cmd.t - (cmd.skip.get(i) ?? -1e9) < 60)).sort((a, b) => Math.hypot(a.p.x - hx, a.p.z - hz) - Math.hypot(b.p.x - hx, b.p.z - hz));
  for (const { p, i } of want) {
    const going = sq.filter(s => { const k = cmd.task.get(s.grp); return k && k.why === 'point' && k.ref === i; }).length;
    if (going >= 2 || !pool.length) continue;
    const pick = pool.sort((a, b) => dist(a, p.x, p.z) - dist(b, p.x, p.z)).splice(0, 2 - going);
    send(api, pick, p.x, p.z, 'point', i);
  }
  for (const p of SK.points) if (p.holder === team) {   // a point held keeps one squad
    const g = sq.filter(s => { const k = cmd.task.get(s.grp); return k && k.why === 'point' && SK.points[k.ref] === p; }).sort((a, b) => dist(a, p.x, p.z) - dist(b, p.x, p.z));
    g.forEach((s, j) => { cmd.task.get(s.grp).garrison = j === 0; });
  }
}
function attack(team, sq, api, hq) {
  const mine = strength(team), theirs = seenStrength();
  cmd.attackT = mine >= knobs.ratio * theirs ? cmd.attackT + knobs.think : 0;   // seconds at that strength
  if (!cmd.attacking && cmd.attackT >= 30 && sq.length >= knobs.squads) cmd.attacking = true;
  if (cmd.attacking && theirs > 0 && mine < theirs) cmd.attacking = false;
  if (!cmd.attacking) return false;
  // the target: the enemy's nearest held point, then his HQ once seen, then the nearest enemy seen, else a point to take
  const [hx, hz] = mid(hq), foe = 1 - team;
  let x, z, why, ref;
  const held = SK.points.map((p, i) => ({ p, i })).filter(({ p }) => p.holder === foe).sort((a, b) => Math.hypot(a.p.x - hx, a.p.z - hz) - Math.hypot(b.p.x - hx, b.p.z - hz))[0];
  const box = SK.hqBox[foe];
  if (held) { x = held.p.x; z = held.p.z; why = 'point'; ref = held.i; }
  else if (cmd.hqSeen && box) { x = (box[0] + box[2]) * .1; z = (box[1] + box[3]) * .1; why = 'hq'; ref = foe; }
  else { const s = [...cmd.seen.values()].sort((a, b) => Math.hypot(a.x - hx, a.z - hz) - Math.hypot(b.x - hx, b.z - hz))[0]; if (!s) return false; x = s.x; z = s.z; why = 'seen'; ref = s.u.id; }
  const army = sq.filter(s => s.type !== 'engineer' && s.type !== 'arty').sort((a, b) => dist(a, hx, hz) - dist(b, hx, hz));
  const go = army.slice(1).filter(s => { const k = cmd.task.get(s.grp); return !k || k.why !== why || k.ref !== ref || s.mode === 'hold' && cmd.t - k.t > 15; });   // one stays home
  if (go.length) send(api, go, x, z, why, ref);
  return true;
}

// once a second. api (from main): squads(team) -> [{ grp, type, x, z, mode }], order(grps, x, z) -> result,
// build(grp, kind, x, z) -> result
export function stepCommander(dt, team, api) {
  cmd.t += dt; if ((cmd.think -= dt) > 0) return; cmd.think = knobs.think;
  const hq = buildings.find(b => b.team === team && b.kind === 'hq' && !b.dead); if (!hq) return;
  look(team);
  const sq = api.squads(team);
  for (const g of cmd.task.keys()) if (!sq.some(s => s.grp === g)) cmd.task.delete(g);
  build(team, sq, api, hq);
  buy(team, sq);
  defend(team, sq, api);
  if (attack(team, sq, api, hq)) return;
  points(team, sq, api, hq, sq.filter(s => s.type !== 'engineer' && s.type !== 'arty' && idle(s, team)));
}
