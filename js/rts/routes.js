// ───────────────────────── routes: a squad's planned waypoints, and the flow fields that lead it from one to the next
// A plan belongs to a squad (its group). The squad's leader is its first living man; the waypoint advances when he
// is within 2 m of it, or when he has been stuck (6 s without getting on). After the last waypoint the squad
// holds, or occupies the building the route ends in. Squads without a route have no plan and hunt as before.
import { costAt, fillField, flowDirF, cellOf, canWalk, canStep, groundAt, doorOpen, nav } from './nav.js';
import { NC, ZONES, ZZ } from './config.js';
import { sites, siteAt, siteAlive, siteLeft, claimSlot, freeSlots, retireDoors, capacity, releaseFloor } from './sites.js';
import { coverAt } from './cover.js';
import { seesFrom } from './units.js';
import { nearestContact, fileLat } from './tactics.js';
import { addCloud } from './smoke.js';
import { breaches, breachOf, stepBreach, stepBreaches, clearBreaches, wallFacing, openShare } from './breach.js';
import { buildings } from './bases.js';
import { sightOf } from './conditions.js';
import { puff } from '../fx.js';
import { lastSpots, clear } from './spots.js';

export const plans = new Map();
const cache = new Map();   // key cell*2 + doors -> { F, t, v, u }: flow fields toward waypoints, shared by every squad going there
let clock = 0, budget = 2, sweep = 0, now = 0, all = [];
const AGE = 3;   // a field is rebuilt at most every 3 s, and only when the ground has changed since

export function clearPlans() {
  plans.clear(); cache.clear(); clearBreaches();
  for (const s of sites) { s.holder[0] = s.holder[1] = s.upperHolder[0] = s.upperHolder[1] = null; for (const q of [...s.slots,...s.upstairs]) q.by = null; }
}
const siteMid = s => [(s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2];

// hunt: after a short regroup on generated routes or 20 quiet seconds on player routes. In a skirmish
// they stay where they were sent
export const planOpts = { hunt: true };
export function startPlans(placements, units) {
  plans.clear(); clearBreaches(); engineerScan = 0;
  for (const p of placements) startPlan(p, units);
}
// one squad's plan from its placement's route (or building); null when it has none, or no one left
export function startPlan(p, units) {
  const pts = (p.route || []).map(q => [q[0], q[1]]), occ = p.occ ?? -1;
  if (p.grp < 0 || !pts.length && occ < 0) return null;
  const men = units.filter(u => u.grp === p.grp && u.alive); if (!men.length) return null;
  const L = men[0];
  const plan = { grp: p.grp, team: p.team, pts, occ, gid: p.gid ?? null, g0: p.g0 || 0, rank: p.rank || 0, wait: false, i: 0, mode: 'move', quiet: 0, stuck: 0, n0: men.length, leader: L, lx: L.x, lz: L.z, chk: 0,
    smoke: new Set(L.kind === 'inf' ? p.smoke || [] : []), nades: L.kind === 'inf' ? 2 : 0, nadeT: -1e9, alive: men.length };
  // Vary the regroup delay by squad without consuming random numbers used by the simulation.
  plan.autoRoute = !!p.autoEnd && p.autoEnd === p.route?.at(-1);
  plan.regroup = plan.autoRoute ? 1.5 + (p.grp % 5) * .3 : 20;
  const s = sites[occ];
  plan.upper = !!s && s.holder[p.team] !== null;
  if (occ >= 0 && (!s || s.dead || L.kind !== 'inf' || plan.upper && (capacity(s) < 2 || s.upperHolder[p.team] !== null))) {
    plan.occ = -1; if (s && !pts.length) pts.push(siteMid(s));
  }
  if (plan.occ >= 0) (plan.upper ? s.upperHolder : s.holder)[p.team] = p.grp;
  if (p.breach && L.type === 'engineer' && pts[p.breach.i]) {   // engineers with a wall to blow
    plan.breach = { ...p.breach, team: p.team, grp: p.grp, state: 'go', t: 0 }; plan.home = [L.x, L.z]; breaches.push(plan.breach);
  }
  // the last waypoint of an occupy route is usually the building itself: the squad goes in from the one before
  plan.last = plan.occ >= 0 && pts.length && siteAt(pts.at(-1)[0], pts.at(-1)[1]) === plan.occ ? pts.length - 1 : pts.length;
  if (plan.i >= plan.last) plan.mode = plan.occ >= 0 ? 'occupy' : 'hold';
  plan.spots = plan.occ < 0 ? lastSpots({ ...p, occ: plan.occ }) : null;   // where each man stands at the end
  plans.set(p.grp, plan); men.forEach((u, k) => { u.plan = plan; u.displaced = false; u.spotK = k; });
  return plan;
}
// a new order in battle: the squad's old plan is dropped (its building and window slots let go, a charge not yet being
// set called off; men inside a building leave by a door) and the new one starts from where the squad is. 'busy' while
// its engineers are setting a charge: that goes off first
export function reorder(p, units) {
  const old = plans.get(p.grp), b = old?.breach;
  if (b && (b.state === 'plant' || b.state === 'back' || b.state === 'fuse')) return 'busy';
  if (old) {
    if (b && b.state === 'go') b.state = 'off';
    const s = sites[old.occ]; releaseFloor(s, old.team, old.grp);
    plans.delete(p.grp);
  }
  const building = sites[old?.occ], exits = [];
  if (building?.upstairs.length >= 6 && p.occ !== old.occ) {
    for (const k of building.doors) if (doorOpen[k]) {
      for (const n of [k-1,k+1,k-NC,k+NC]) {
        const x = n % NC + .5, z = (n / NC | 0) + .5;
        if (canWalk(x,z) && siteAt(x,z) < 0 && !exits.includes(n)) exits.push(n);
      }
    }
  }
  for (const u of units) if (u.grp === p.grp && u.alive) {
    if (old && old.occ >= 0) freeSlots(old.occ, u);
    if (exits.length && u.slot && !u.falling) {
      // Reverse the indoor transfer onto walkable ground immediately outside an open door.
      const k = exits[u.fi % exits.length], a = u.fi * 2.4;
      u.x = k % NC + .5 + .32 * Math.cos(a);
      u.z = (k / NC | 0) + .5 + .32 * Math.sin(a);
      u.y = groundAt(u.x,u.z);
      u.leaving = false;
    } else if (u.slot?.y && !u.falling) u.y = groundAt(u.x,u.z);
    u.slot = u.slotQ = null; u.plan = null;
    const i = siteAt(u.x, u.z); u.leaving = i >= 0 && (p.occ ?? -1) !== i; u.exitSite = u.leaving ? i : -1;   // out by a door first
  }
  let plan = startPlan(p, units);
  if (!plan && !planOpts.hunt) { const L = units.find(u => u.grp === p.grp && u.alive); if (L) { p.route = [[L.x, L.z]]; p.occ = -1; plan = startPlan(p, units); } }   // nowhere to go: hold here, never hunt
  if (!plan) return 'refused';
  plan.forced = true;   // the player's order: they go, firing as they can, and don't stop to fight on the way
  return 'ok';
}

// a smoke grenade from the leader: 8 m toward (x, z), or onto it if that is nearer; screen: up to 2 m off that line
// toward the enemy, so a cloud on a leg that crosses his view sits between the leg and him
function throwSmoke(plan, x, z, screen) {
  const L = plan.leader; if (!L || plan.nades <= 0) return null;
  const dx = x - L.x, dz = z - L.z, d = Math.hypot(dx, dz) || 1, k = Math.min(8, d) / d;
  let cx = L.x + dx * k, cz = L.z + dz * k;
  if (screen) {
    const [tx, tz] = threatPoint(plan.team), ux = dx / d, uz = dz / d, ox = tx - cx, oz = tz - cz, a = ox * ux + oz * uz;
    const px = ox - a * ux, pz = oz - a * uz, pl = Math.hypot(px, pz); if (pl > .01) { const m = Math.min(2, pl) / pl; cx += px * m; cz += pz * m; }
  }
  const c = addCloud(cx, cz); if (!c) return null;
  plan.nades--; plan.nadeT = now; puff(L.x, L.y + 1.4, L.z, 3, .4, .5);
  return c;
}
function advance(plan) {
  plan.dash = false;   // a leg under smoke is run without stopping: to the next point
  if (plan.smoke.has(plan.i)) {   // a marked point: smoke along the next leg, or at the last point toward the enemy
    const nx = plan.pts[plan.i + 1]; if (nx) { if (throwSmoke(plan, nx[0], nx[1], true)) plan.dash = true; } else { const [tx, tz] = threatPoint(plan.team); throwSmoke(plan, tx, tz); }
  }
  plan.i++; plan.stuck = 0; plan.lx = plan.leader.x; plan.lz = plan.leader.z;
  if (plan.i >= plan.last) { plan.mode = plan.occ >= 0 ? 'occupy' : 'hold'; plan.quiet = 0; }
}
function giveUp(plan, units, hunt = planOpts.hunt) {   // the building is gone (or the squad is): back to hunting, or (a skirmish) holding by it
  const s = sites[plan.occ];
  releaseFloor(s, plan.team, plan.grp);
  for (const u of units) if (u.grp === plan.grp) {
    if (s) freeSlots(plan.occ, u);
    if (u.slot?.y && u.alive) u.falling = .01;
    u.slot = u.slotQ = null;
    const k = cellOf(u.x,u.z);
    u.exitSite = plan.occ;
    u.leaving = !!s && !s.dead && (s.cells.includes(k) || s.doors.includes(k));
  }
  if (hunt || !plan.leader?.alive) plan.mode = 'hunt'; else holdHere(plan);
}
// Reconsider the approach on a short interval, while the marker follows the target every frame.
function trackAttack(plan, enemy) {
  const L = plan.leader, reach = L.kind === 'gun' ? L.T.range : Math.min(L.T.range, sightOf(L, enemy));
  const d = Math.hypot(L.x - enemy.x, L.z - enemy.z);
  if (d >= (L.T.min || 0) && d < reach * .95 && (L.kind === 'gun' || seesFrom(L.x, L.z, enemy))) {
    if (plan.mode !== 'hold') holdHere(plan);
  } else {
    // Prefer a nearby covered position with sight of the selected squad.
    const bearing = Math.atan2(L.x - enemy.x, L.z - enemy.z);
    let point = null, best = Infinity;
    for (const r of [.86, .65, .4, .2]) for (const a of [0, -.22, .22, -.55, .55, -1, 1]) {
      const x = enemy.x + reach * r * Math.sin(bearing + a), z = enemy.z + reach * r * Math.cos(bearing + a);
      if (reach * r < (L.T.min || 0) || !canWalk(x, z)) continue;
      const dist = Math.hypot(x - L.x, z - L.z);
      if (dist > best + 5) continue;
      const score = dist - 5 * coverAt(x, z, enemy.x, enemy.z).shield + (seesFrom(x, z, enemy) ? 0 : 50 + r * reach);
      if (score < best) { point = [x, z]; best = score; }
    }
    if (!point) return;
    plan.pts = [point]; plan.i = 0; plan.last = 1; plan.mode = 'move';
  }
  plan.route.splice(0, plan.route.length, ...plan.pts);
}

function holdHere(plan) {
  const L = plan.leader; plan.occ = -1; plan.pts = [[L.x, L.z]]; plan.i = plan.last = 1; plan.mode = 'hold'; plan.quiet = 0; plan.smoke = new Set();
  plan.spots = lastSpots({ grp: plan.grp, team: plan.team, type: L.type, route: plan.pts, occ: -1, x: L.x, z: L.z });
}

// One short stop on the way forward. Use the existing door navigation and window
// reservations. A new command replaces the plan and cancels the stop immediately.
export function tryShelter(placements, units, skirmish) {
  if (placements.length < 2) return;
  const [fx, fz] = threatPoint(1);
  let best = null;
  for (const p of placements) {
    const old = plans.get(p.grp);
    if (old?.shelter) return;
    if (old?.rested || p.type !== 'rifle' || (skirmish ? old?.mode !== 'move' || old.occ >= 0 : !!old)) continue;
    const u = units.find(m => m.grp === p.grp && m.alive);
    if (!u || u.pinned || u.leaving || u.los || u.flee) continue;
    const [tx, tz] = skirmish ? old.pts[old.i] : [fx, fz];
    const remaining = Math.hypot(tx - u.x, tz - u.z);
    for (const [i, s] of sites.entries()) {
      if (!['house','block','office','tower','barn'].includes(s.kind) || s.dead || !s.slots.length || s.holder.some(g => g != null) || s.upperHolder.some(g => g != null)) continue;
      const [x, z] = siteMid(s), left = Math.hypot(tx - x, tz - z);
      if (left > remaining - 3 || left < 6 || !s.slots.some(q => q.dx * (tx - x) + q.dz * (tz - z) > 0)) continue;
      for (const k of s.doors) {
        if (!doorOpen[k]) continue;
        const [a, b] = doorMid(k), walk = Math.hypot(a - u.x, b - u.z);
        const score = walk + left - remaining;
        if (walk > 14 || score > 5 || best && score >= best.score || siteLeft(i) < .75) continue;
        best = { p, i, score };
      }
    }
  }
  if (!best) return;
  const { p, i } = best;
  if (reorder({ grp: p.grp, type: p.type, team: p.team, occ: i }, units) === 'ok') {
    const plan = plans.get(p.grp);
    plan.shelter = { until: clock + 18, resume: skirmish ? p : null };
    plan.forced = false;
  }
}

// A reservation is not a garrison. Only a spotted occupant at an actual window
// invites a new job. Commitments last until the squad leaves or the site falls.
let engineerScan = 0;
function engineerJobs(units) {
  const occupied = new Set(), seen = new Set(), engineers = new Map();
  for (const u of units) if (u.alive) {
    if (u.type === 'engineer' && !engineers.has(u.grp)) engineers.set(u.grp, u);
    const p = planOf(u);
    if (p?.mode !== 'occupy') continue;
    const i = p.occ, site = sites[i];
    if (!site || site.dead || !u.slot && !site.cells.includes(cellOf(u.x,u.z))) continue;
    occupied.add(i * 2 + u.team);
    if (u.slot && now - u.spotT < 5) seen.add(i * 2 + u.team);
  }
  for (const u of engineers.values()) {
    const p = plans.get(u.grp), b = p?.breach, enemy = 1 - u.team;
    if (b?.auto && b.state === 'go') {
      if (!occupied.has(2 * b.si + enemy) || occupied.has(2 * b.si + u.team) || clock > b.until) b.state = 'off';
      continue;
    }
    if (!seen.size || u.leaving || u.pinned || u.flee || p?.keep || p?.explicitHold || p?.attack != null) continue;
    if (p && p.mode !== 'hold' && p.mode !== 'hunt') continue;
    if (planOpts.hunt) {
      if (p?.forced || p?.mode === 'hold' && !p.autoRoute && !b) continue;
    } else if (!u.team || buildings.some(s => s.team === u.team && !s.dead && s.done < 1)) continue;
    if (b && b.state !== 'off' && b.state !== 'blown') continue;
    if (b?.auto && clock < b.retry) continue;
    let job = null, best = 36;
    for (const key of seen) {
      if (key % 2 !== enemy || occupied.has(key ^ 1)) continue;
      const i = key >> 1;
      if (breachOf(u.team, i)) continue;
      const m = wallFacing(i, u.x, u.z, true) || wallFacing(i, u.x, u.z, false);
      if (!m) continue;
      const x = m.x + m.nx * 1.2, z = m.z + m.nz * 1.2, d = Math.hypot(x-u.x, z-u.z);
      if (d >= best || !canWalk(x,z) || openShare(m) >= .6 || !siteAlive(i)) continue;
      job = { grp: u.grp, team: u.team, type: u.type, x: u.x, z: u.z, route: [[x,z]],
        breach: { ...m, i: 0, auto: true, until: clock + 22, retry: clock + 28 } };
      best = d;
    }
    if (job) startPlan(job, units);
  }
}

// where a side's enemy is: the middle of those it has seen in the last 5 s; with none, his deployment zone
export function threatPoint(team) {
  let x = 0, z = 0, n = 0;
  for (const e of all) if (e.alive && e.team !== team && now - e.spotT < 5) { x += e.x; z += e.z; n++; }
  if (n) return [x / n, z / n];
  const Z = ZONES[1 - team]; return [(Z[0] + Z[1]) / 2, (ZZ[0] + ZZ[1]) / 2];
}
// a man whose window has shown nothing for 5 s moves to a free one from which he would see an enemy
function shiftWindows(plan, s, dt) {
  for (const u of all) {
    if (u.grp !== plan.grp || !u.alive || !u.slot || plan.upper) continue;
    u.slotIdle = u.tgt && u.los ? 0 : (u.slotIdle || 0) + dt;
    if (u.slotIdle < 5) continue;
    u.slotIdle = 4;   // look again in a second
    const cand = [];
    for (const q of s.slots) {
      if (q.by !== null) continue;
      for (const e of all) {
        if (!e.alive || e.team === u.team) continue;
        const ex = e.x - q.x, ez = e.z - q.z, d = Math.hypot(ex, ez);
        if (d <= sightOf(u, e) && (q.dx * ex + q.dz * ez) / (d || 1) > Math.cos(1.4)) cand.push([d, q, e]);
      }
    }
    cand.sort((a, b) => a[0] - b[0]);
    const hit = cand.slice(0, 6).find(([, q, e]) => seesFrom(q.x, q.z, e));   // the nearest few, by sight
    if (hit) { const q = hit[1]; u.slot.by = null; u.slot = null; q.by = u.id; u.slotQ = q; u.slotIdle = 0; }
  }
}
const doorMid = k => [k % NC + .5, (k / NC | 0) + .5];
// a spot against the wall beside the doorway cell k, on the side away from the enemy, for a man waiting to go in
function besideDoor(s, k, team) {
  const [cx, cz] = doorMid(k), alongX = Math.min(Math.abs(cz - s.z0), Math.abs(cz - s.z1)) < Math.min(Math.abs(cx - s.x0), Math.abs(cx - s.x1));
  const run = s.doors.map(doorMid).filter(([x, z]) => alongX ? Math.abs(z - cz) < .1 : Math.abs(x - cx) < .1).map(([x, z]) => alongX ? x : z);
  const lo = Math.min(...run) - .5, hi = Math.max(...run) + .5, [tx, tz] = threatPoint(team);
  const along = (alongX ? tx : tz) > (lo + hi) / 2 ? lo - 1.2 : hi + 1.2;
  const out = alongX ? (Math.abs(cz - s.z0) < Math.abs(cz - s.z1) ? s.z0 - .6 : s.z1 + .6) : (Math.abs(cx - s.x0) < Math.abs(cx - s.x1) ? s.x0 - .6 : s.x1 + .6);
  return alongX ? [along, out] : [out, along];
}

// where an assault squad waits for its engineers: 8 m out from the mark and 4 m to the side nearer the squad, on ground
// a man can stand on
function waitSpot(b, L) {
  const lx = -b.nz, lz = b.nx, side = (L.x - b.x) * lx + (L.z - b.z) * lz >= 0 ? 1 : -1, x = b.x + b.nx * 8 + lx * 4 * side, z = b.z + b.nz * 8 + lz * 4 * side;
  for (let r = 0; r <= 3; r += .5) for (let a = 0; a < 6.28; a += r ? .7 / r : 7) { const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (canWalk(px, pz)) return [px, pz]; }
  return [x, z];
}

// group pace: a squad's progress is (waypoints done since the group's first) × 1000 less its leader's distance to the
// next one, plus 5 m a place in a column (the nearest goes first). A squad more than 6 m ahead of its group's
// slowest (of those marching with it) waits until it is within 3 m; in a column, a squad closer than 5 m a place
// behind the preceding squad waits until it is a metre further back than that.
const progress = p => (p.i - p.g0) * 1000 - Math.hypot(p.pts[p.i][0] - p.leader.x, p.pts[p.i][1] - p.leader.z) + p.rank * 5;
const paced = p => p.gid != null && p.mode === 'move' && p.i >= p.g0 && p.leader && p.leader.alive;
const slow = new Map(), columns = new Map();   // progress by rank in each marching column
export function stepPlans(dt, units, t = 0) {
  clock += dt; budget = 2; now = t; all = units;
  slow.clear(); columns.clear();
  for (const p of plans.values()) if (paced(p)) {
    const v = progress(p); if (!(slow.get(p.gid) <= v)) slow.set(p.gid, v);
    if (!columns.has(p.gid)) columns.set(p.gid, []);
    columns.get(p.gid)[p.rank] = v;
  }
  stepBreaches(dt, units);
  if ((engineerScan -= dt) <= 0) { engineerScan = .65; engineerJobs(units); }
  if ((sweep -= dt) <= 0) { sweep = 2; sites.forEach((s, i) => { if (!s.dead && s.doors.length && s.n0 && !siteAlive(i)) retireDoors(i); }); }   // lost buildings
  for (const plan of plans.values()) {
    let L = plan.leader;
    if (!L || !L.alive) {   // the next man takes over
      L = plan.leader = units.find(u => u.grp === plan.grp && u.alive) || null;
      if (!L) { if (plan.occ >= 0 && plan.mode !== 'hunt') giveUp(plan, units); plans.delete(plan.grp); continue; }
      plan.lx = L.x; plan.lz = L.z; plan.ly = L.y; plan.stuck = 0;
    }
    if (plan.attack != null) {
      const enemy = units.find(u => u.alive && u.grp === plan.attack);
      if (!enemy) {
        delete plan.attack;
        holdHere(plan); plan.keep = true;
        plan.route.splice(0, plan.route.length, ...plan.pts);
      } else if ((plan.recheck -= dt) <= 0) {
        plan.recheck = .65;
        trackAttack(plan, enemy);
      }
      continue;
    }
    // pushing on: a squad on the move fires as it goes, and stops to fight only when an enemy it can see is within
    // 12 m or it has lost half its men (once): the player's route is an order to get on. It goes on after 3 s with
    // nothing in sight and no contact near; a held point is given up
    // for hunting once the squad has regrouped.
    let passing = false, inReach = false, sight = false, close = false, alive = 0, pinned = 0;
    for (const u of units) if (u.grp === plan.grp && u.alive) {
      alive++; if (u.pinned) pinned++; const e = u.tgt;
      if (e && e.alive && u.los) { sight = true;
        const d = Math.hypot(e.x - u.x, e.z - u.z);
        if (planOf(e)?.mode === 'move') passing = true;
        if (d <= u.T.range) inReach = true;
        if (d < 12) close = true; }
    }
    // Keep the normal 12 m stop tied to this squad's own sight. At very short range an opponent
    // already engaging the squad can also halt a march before the next scan.
    if (!close && plan.mode === 'move') close = units.some(o => o.alive && o.los && o.tgt?.alive &&
      o.tgt.grp === plan.grp && o.team !== plan.team && Math.hypot(o.x - o.tgt.x, o.z - o.tgt.z) < 8);
    plan.quiet = sight ? 0 : plan.quiet + dt;
    // Seeing a rival beyond reach must not renew a completed waypoint forever.
    const idle = plan.mode === 'hold' || plan.mode === 'fight';
    plan.standoff = idle && sight && !passing && !inReach && !pinned ? (plan.standoff || 0) + dt : 0;
    const autonomous = planOpts.hunt ? !plan.forced : plan.team===1 && L.type==='rifle';
    if (plan.standoff >= 1.5 && autonomous && !plan.keep && plan.occ < 0 && !plan.breach &&
        plan.attack == null && L.kind === 'inf' && L.type !== 'sniper') {
      plan.mode = plan.i < plan.last ? 'move' : 'hunt';
      plan.standoff = plan.stuck = 0;
      continue;
    }
    if (plan.shelter) {
      const stop = plan.shelter;
      if (L.slot && !stop.arrived) { stop.arrived = true; plan.quiet = 0; }
      if (plan.mode !== 'occupy' || clock >= stop.until || stop.arrived && plan.quiet >= 6) {
        delete plan.shelter;
        if (stop.resume) { reorder(stop.resume, units); plans.get(plan.grp).rested = true; }
        else if (plan.occ >= 0 && plan.mode !== 'hunt') giveUp(plan, units, true);
        continue;
      }
    }
    // smoke when in trouble: a squad on its way with no smoke of its own planned, a man hit (or down) or pinned, and
    // no one able to see who is doing it, throws a grenade toward the enemy; at most one every 15 s
    const lost = alive < plan.alive; plan.alive = alive;
    if ((plan.mode === 'move' || plan.mode === 'occupy' && !sites[plan.occ].cells.includes(cellOf(L.x, L.z))) && !plan.smoke.size && plan.nades > 0 && now - plan.nadeT >= 15 && !sight
      && (lost || units.some(u => u.grp === plan.grp && u.alive && (u.pinned || u.dmgT > 2)))) { const [tx, tz] = threatPoint(plan.team); throwSmoke(plan, tx, tz); }
    plan.pinned = L.pinned || pinned * 2 >= alive;   // the leader, or half the squad, down under fire: the squad holds
    if (plan.breach) {   // engineers: planting and pulling back come before everything; once it has blown, on along the route
      if (stepBreach(plan, dt, units)) continue;
      if (plan.breach.auto && plan.breach.state !== 'go' && plan.mode !== 'hunt' && plan.mode !== 'hold') {
        if (planOpts.hunt) plan.mode = 'hunt'; else holdHere(plan);
        continue;
      }
      if (plan.mode === 'breach') { plan.i = plan.breach.i; advance(plan); plan.quiet = 0; plan.stuck = 0; continue; }
    }
    if (plan.mode === 'fight') { if (plan.quiet >= 3 && !nearestContact(plan.grp, L.x, L.z, 3)) { plan.mode = plan.i < plan.last ? 'move' : plan.occ >= 0 ? 'occupy' : 'hold'; plan.stuck = 0; plan.lx = L.x; plan.lz = L.z; plan.ly = L.y; } continue; }
    if (plan.mode === 'hold') { if (!plan.keep && plan.quiet >= plan.regroup && planOpts.hunt) plan.mode = 'hunt'; continue; }
    if (plan.occ >= 0 && plan.mode !== 'hunt' && (plan.chk -= dt) <= 0) { plan.chk = .5; if (!siteAlive(plan.occ)) { retireDoors(plan.occ); giveUp(plan, units); continue; } }
    if (plan.mode === 'occupy') {
      const s = sites[plan.occ], k = cellOf(L.x, L.z);
      if (s.cells.includes(k) || s.doors.includes(k)) { shiftWindows(plan, s, dt); continue; }   // in: the windows are each man's business now
      // still on the way in. An enemy squad already inside keeps them out: they hold where they are and fight it from outside
      const foes = [s.holder[1 - plan.team], s.upperHolder[1 - plan.team]];
      if (units.some(u => foes.includes(u.grp) && u.alive && s.cells.includes(cellOf(u.x, u.z)))) { releaseFloor(s, plan.team, plan.grp); plan.occ = -1; plan.mode = 'hold'; plan.quiet = 0; continue; }
      // a breach of their own on this building: wait off to one side of it until it blows (25 s at most there)
      const b = !plan.noBreach && breachOf(plan.team, plan.occ);
      plan.bw = !!b && b.state !== 'blown';
      // Shuffling outside a sealed door is not progress. Allow time for rubble to clear or a breach to open.
      plan.sealed = !plan.bw && !s.doors.some(k => doorOpen[k]) ? (plan.sealed || 0) + dt : 0;
      if (plan.sealed >= 3) { giveUp(plan, units); continue; }
      if (plan.bw) {
        if (plan.bOf !== b) { plan.bOf = b; plan.bspot = waitSpot(b, L); plan.bt = 0; }
        if (Math.hypot(L.x - plan.bspot[0], L.z - plan.bspot[1]) < 3 && (plan.bt += dt) >= 25) { plan.noBreach = true; plan.bw = false; }
      }
    } else if (plan.mode !== 'move') continue;
    // the march's rules, on the way in as well; but within 8 m of the door the squad is committed: it goes in
    const halved = !plan.halved && alive < plan.n0 / 2;
    const committed = plan.mode === 'occupy' && !plan.bw && sites[plan.occ].doors.some(k => { const [x, z] = doorMid(k); return Math.hypot(x - L.x, z - L.z) < 8; });
    if ((close || halved) && !committed && !plan.dash && !plan.forced && !plan.breach?.auto) { if (halved) plan.halved = true; plan.mode = 'fight'; continue; }
    if (plan.pinned || plan.bw) { plan.stuck = 0; plan.lx = L.x; plan.lz = L.z; plan.ly = L.y; continue; }   // waiting for them to get up, or for the charge, is not being stuck
    if (plan.mode === 'move') { const p = plan.pts[plan.i]; if (Math.hypot(p[0] - L.x, p[1] - L.z) < 2 && Math.abs(L.y-groundAt(p[0],p[1]))<1.3 && canStep(L.x,L.z,p[0],p[1]) && !(plan.breach?.state === 'go' && plan.i === plan.breach.i)) { advance(plan); plan.wait = false; continue; } }
    if (plan.mode === 'move') {   // keeping pace with the group; waiting is not being stuck
      const column = paced(plan) && columns.get(plan.gid);
      const lead = column ? progress(plan) - slow.get(plan.gid) : 0;
      // Follow the nearest preceding squad, even if it has slowed on rough ground.
      let behind = Infinity;
      if (column) for (let i = plan.rank - 1; i >= 0; i--) {
        if (column[i] != null) { behind = column[i] - progress(plan); break; }
      }
      plan.wait = lead > (plan.wait ? 3 : 6) || behind < (plan.wait ? 1 : 0);
      if (plan.wait) { plan.stuck = 0; plan.lx = L.x; plan.lz = L.z; plan.ly = L.y; continue; }
    }
    // stuck: 6 s in a row each getting him less than half a metre on: nearer the point by the way there, or (no way
    // there) from where he was; a leader jostled along a wall by his own men is not getting on
    if ((plan.sec = (plan.sec || 0) + dt) >= 1) {
      const F = plan.mode === 'move' && fieldTo(plan.pts[plan.i][0], plan.pts[plan.i][1], false), k0 = cellOf(plan.lx, plan.lz), k1 = cellOf(L.x, L.z);
      const before=F && costAt(F,k0,plan.ly), after=F && costAt(F,k1,L.y);
      const gain = F && before < 1e8 && after < 1e8 ? before - after : Math.hypot(L.x - plan.lx, L.z - plan.lz);
      plan.sec = 0; plan.lx = L.x; plan.lz = L.z; plan.ly = L.y; if (gain >= .5) plan.stuck = 0;
    }
    if ((plan.stuck += dt) >= 6) {
      if (plan.breach?.state === 'go' && plan.i === plan.breach.i) { if (plan.stuck >= 10) { plan.breach.state = 'off'; advance(plan); } }   // the wall can't be reached
      else if (plan.mode === 'occupy') giveUp(plan, units); else advance(plan);
    }   // a way in that is blocked: give it up and hunt
  }
}

// a stand-off broken: every plan of the side goes to hunting, giving up its buildings, window slots and charges, and its
// snipers come down off their perches to go looking with the rest
export function releasePlans(team, units) {
  for (const plan of plans.values()) {
    if (plan.explicitHold || plan.attack != null || plan.team !== team || plan.mode === 'hunt' || plan.leader?.kind === 'gun') continue;   // guns stay where they were put
    const b = plan.breach;
    if (b && (b.state === 'plant' || b.state === 'back' || b.state === 'fuse')) continue;   // a charge being set goes off first
    if (b && b.state === 'go') b.state = 'off';
    if (plan.occ >= 0) giveUp(plan, units, true); else plan.mode = 'hunt';
  }
  for (const u of units) if (u.team === team && u.type === 'sniper') { u.perch = null; }   // null: no perch, and none picked again
}

export const planOf = u => u.plan && u.plan.mode !== 'hunt' && plans.get(u.grp) === u.plan ? u.plan : null;

// a flow field toward (x, z); doors: doorways count as walkable (squads sent into a building). Cached, at most two
// built a frame, each rebuilt at most every 3 s and only when the ground has changed; a stale one is used until its
// turn comes, and with none at all the caller walks straight.
// about 32 MB of route fields: every waypoint of a 900-man battle fits (868 fields at 96 m, 327 at 160 m, 167 at 224 m)
const CACHE_MAX = Math.max(48, Math.floor(32e6 / (NC * NC * 4)));
// read by the tests: blind lookups found no field at all, so the man walked straight; lost ones had a field that was evicted
export const fieldStats = { calls: 0, blind: 0, lost: 0 };
const gone = new Set();   // waypoints whose field was evicted and not built again
export function fieldTo(x, z, doors) {
  const key = cellOf(x, z) * 2 + (doors ? 1 : 0); let c = cache.get(key); fieldStats.calls++;
  if (c) c.u = clock;   // last asked for: the cache evicts the field longest unasked, never one waiting its turn to rebuild
  // A lost deck bypasses the ordinary terrain refresh delay, still under the frame budget.
  if (c && c.deckVer === nav.deckVer && (clock - c.t < AGE || c.v === nav.ver)) { c.t = Math.max(c.t, clock - AGE); return c.F; }   // fresh, or the ground has not changed since
  if (c && c.deckVer === nav.deckVer && budget <= 1) return c.F;   // a stale field still guides: the step's last build is kept for a waypoint with none
  if (budget <= 0) { if (!c) { fieldStats.blind++; if (gone.has(key)) fieldStats.lost++; } return c ? c.F : null; }
  budget--;
  if (!c) {
    if (cache.size >= CACHE_MAX) { let old = null; for (const [k, v] of cache) if (!old || v.u < old[1].u) old = [k, v]; cache.delete(old[0]); gone.add(old[0]); c = { F: old[1].F, t: 0, u: clock }; }
    else c = { F: new Float32Array(NC * NC), t: 0, u: clock };
    cache.set(key, c); gone.delete(key);
  }
  fillField(c.F, [x, z], doors); c.t = clock; c.v = nav.ver; c.deckVer = nav.deckVer;
  return c.F;
}

// which way a man on a route goes: true when out holds a direction, (0, 0) meaning wait here
const tmp = { x: 0, z: 0, d: 0 };
// a flow field toward every ground-floor cell of a building, through its doors
export function siteField(i) {
  const key = -1 - i; let c = cache.get(key); if (c) c.u = clock;
  if (c && (clock - c.t < AGE || c.v === nav.ver)) { c.t = Math.max(c.t, clock - AGE); return c.F; }
  if (budget <= 0) return c ? c.F : null;
  budget--;
  if (!c) { c = { F: new Float32Array(NC * NC), t: 0, u: clock }; cache.set(key, c); }
  const src = []; for (const k of sites[i].cells) src.push(k % NC + .5, (k / NC | 0) + .5);
  fillField(c.F, src, true); c.t = clock; c.v = nav.ver; return c.F;
}
const steer = (u, x, z, out) => { const dx = x - u.x, dz = z - u.z, l = Math.hypot(dx, dz); if (l < .05) { out.x = out.z = 0; } else { out.x = dx / l; out.z = dz / l; } return l; };
// where men with no window wait inside a building: the cell furthest from every window, never a doorway
export function reserveOf(s) {
  if (!s.reserve) {
    let best = s.cells[0], bd = -1;
    for (const c of s.cells) { if (s.doors.includes(c)) continue; const x = c % NC + .5, z = (c / NC | 0) + .5; let d = 1e9; for (const q of s.slots) d = Math.min(d, Math.hypot(q.x - x, q.z - z)); if (d > bd) { bd = d; best = c; } }
    s.reserve = [best % NC + .5, (best / NC | 0) + .5];
  }
  return s.reserve;
}
export function entering(u) {
  const p = planOf(u);
  return p?.mode === 'occupy' && !p.bw && !u.slot && sites[p.occ].doors.some(k =>
    Math.hypot(k % NC + .5 - u.x, (k / NC | 0) + .5 - u.z) < 8);
}
function occupyDir(u, plan, out) {
  const s = sites[plan.occ], k = cellOf(u.x, u.z);
  if (u.slot) { out.x = out.z = 0; return true; }
  if (u.slotQ) {   // to the window he has: through the house by its field, the last metre straight
    const q = u.slotQ;
    if (k === q.k || Math.hypot(q.x - u.x, q.z - u.z) < 1.2) { if (steer(u, q.x, q.z, out) < .2) { u.x = q.x; u.z = q.z; u.slot = q; out.x = out.z = 0; } return true; }
    const F = fieldTo(q.x, q.z, true);
    if (F && costAt(F,k,u.y) < 1e8) { flowDirF(F, u.x, u.z, out, true, u.y); if (out.x || out.z) return true; }
    steer(u, q.x, q.z, out); return true;
  }
  if (s.cells.includes(k) && (plan.upper || s.upstairs.length >= 6) && !u.displaced) {
    // Crossing the threshold transfers this man into the building. No stair micromanagement.
    const [fx, fz] = threatPoint(plan.team), q = claimSlot(plan.occ, u, fx, fz, plan.upper);
    if (q) {
      u.slot = u.slotQ = q; u.x = q.x; u.z = q.z; u.y = q.y ?? 0;
      u.h = Math.atan2(q.dx,q.dz); u.moving = out.x = out.z = 0;
      return true;
    }
  }
  if (s.cells.includes(k)) {   // inside: take the nearest free window, or wait away from the openings for one
    if (clock >= (u.slotTry || 0)) { u.slotTry = clock + 1; const [fx, fz] = threatPoint(plan.team), q = claimSlot(plan.occ, u, fx, fz); if (q) { u.slotQ = q; return occupyDir(u, plan, out); } }
    const r = reserveOf(s);
    if (steer(u, r[0], r[1], out) < .6) out.x = out.z = 0;
    return true;
  }
  const F = siteField(plan.occ);   // still outside: to the nearest door and in
  if (F && costAt(F,k,u.y) < 1e8) {
    flowDirF(F, u.x, u.z, out, true, u.y);
    // a man already in the doorway: wait against the wall beside it, not in front of it
    const blocked = c => all.some(m => m !== u && m.alive && Math.hypot(m.x - (c % NC + .5), m.z - ((c / NC | 0) + .5)) < .7);
    if (u.doorWait !== undefined && !blocked(u.doorWait)) u.doorWait = undefined;
    if (u.doorWait === undefined && !s.doors.includes(k)) { const nk = cellOf(u.x + out.x * .9, u.z + out.z * .9); if (s.doors.includes(nk) && blocked(nk)) u.doorWait = nk; }
    if (u.doorWait !== undefined) { const w = besideDoor(s, u.doorWait, plan.team); if (steer(u, w[0], w[1], out) < .4) out.x = out.z = 0; return true; }
    if (out.x || out.z) return true;
  }
  if (!s.doors.some(k => doorOpen[k])) { out.x = out.z = 0; return true; }
  const m = siteMid(s); steer(u, m[0], m[1], out); return true;
}
// to (x, z) by the ground's field, stopping within r of it
export const goTo = (u, x, z, out) => toward(u, [x, z], .5, out);
function toward(u, p, r, out) {
  if (Math.hypot(p[0] - u.x, p[1] - u.z) < r && canStep(u.x,u.z,p[0],p[1])) { out.x = out.z = 0; return true; }
  const F = fieldTo(p[0], p[1], false), k = cellOf(u.x, u.z);
  if (F && costAt(F,k,u.y) < 1e8) { flowDirF(F, u.x, u.z, out, false, u.y); if (out.x || out.z) return true; }
  steer(u, p[0], p[1], out); return true;
}
// engineers at work: the man setting the charge goes to the wall, the rest wait by the point; then all pull back
function breachDir(u, plan, out) {
  const b = plan.breach;
  if (b.state === 'plant') {
    if (u !== b.planter) { out.x = out.z = 0; return true; }
    if (steer(u, b.x + b.nx * .45, b.z + b.nz * .45, out) < .25) out.x = out.z = 0;
    return true;
  }
  return toward(u, b.back, 1.2, out);
}
// may he stand at (x, z)? Men sent into a building may also use doorways
export function walkable(u, x, z) {
  if (!canStep(u.x,u.z,x,z,u.y)) return false;
  if(u.y>3 && groundAt(x,z,u.y)>groundAt(x,z)+2) return true;
  if (canWalk(x,z)) return true;
  const k = cellOf(x,z);
  if (!doorOpen[k]) return false;
  const plan = planOf(u);
  if (plan?.mode === 'occupy' && sites[plan.occ]?.doors.includes(k)) return true;
  if (!u.leaving) return false;
  const site = sites[u.exitSite], here = cellOf(u.x,u.z);
  return !!site && site.doors.includes(k) && (site.cells.includes(here) || site.doors.includes(here));
}
// Leaving one house never gives permission to enter an unrelated doorway.
// Stay committed through the entire door cell, including its exterior half.
export function leaveDir(u, out) {
  if (!u.leaving) return false;
  const k = cellOf(u.x, u.z), s = sites[u.exitSite];
  if (!s || s.dead || !s.doors.length || !s.cells.includes(k) && !s.doors.includes(k)) { u.leaving = false; return false; }
  if (s.doors.includes(k)) {
    const side = [u.x-s.x0,s.x1-u.x,u.z-s.z0,s.z1-u.z];
    const d = side.indexOf(Math.min(...side));
    out.x = d===0 ? -1 : d===1 ? 1 : 0;
    out.z = d===2 ? -1 : d===3 ? 1 : 0;
    return true;
  }
  const F = exitField(sites.indexOf(s)); if (!F || F[k] >= 1e8) return false;
  flowDirF(F, u.x, u.z, out, true, u.y); return !!(out.x || out.z);
}
function exitField(i) {   // toward a building's doorways, through its rooms
  const key = -1000 - i; let c = cache.get(key); if (c) c.u = clock;
  if (c && (clock - c.t < AGE || c.v === nav.ver)) return c.F;
  if (budget <= 0) return c ? c.F : null;
  budget--;
  if (!c) { c = { F: new Float32Array(NC * NC), t: 0, u: clock }; cache.set(key, c); }
  const src = []; for (const k of sites[i].doors) src.push(k % NC + .5, (k / NC | 0) + .5);
  fillField(c.F, src, true); c.t = clock; c.v = nav.ver; return c.F;
}

export function routeDir(u, out) {
  const plan = planOf(u); if (!plan) return false;
  if (u.leaving && plan.mode !== 'occupy' && leaveDir(u, out)) return true;
  if (plan.mode === 'hold') {   // holding the last point: each man to his own spot (not out of cover), and fight from there
    const s = plan.spots && !u.cv && plan.spots[u.spotK]; out.x = out.z = 0; if (!s) return true;
    const d = Math.hypot(s[0] - u.x, s[1] - u.z); if (d < .4) return true;
    if (d > 6) return toward(u, plan.pts.at(-1), 1, out);
    // The leader can arrive while the rear rank is still across a hedge.
    if (!clear(u.x, u.z, s[0], s[1])) return toward(u, s, .4, out);
    steer(u, s[0], s[1], out); return true;
  }
  if (plan.mode === 'breach') return breachDir(u, plan, out);
  if (plan.mode === 'occupy' && plan.bw) return toward(u, plan.bspot, 1.5, out);
  if (plan.mode === 'occupy') { if (plan.pinned && !sites[plan.occ].cells.includes(cellOf(u.x, u.z)) && !entering(u)) { out.x = out.z = 0; return true; } return occupyDir(u, plan, out); }
  if (plan.mode !== 'move') return false;
  if (plan.wait || plan.pinned) { out.x = out.z = 0; return true; }   // ahead of the group, or pinned down: wait
  const p = plan.pts[plan.i], F = fieldTo(p[0], p[1], false), L = plan.leader;
  if (F && L && L !== u && L.alive && costAt(F,cellOf(u.x,u.z),u.y) < costAt(F,cellOf(L.x,L.z),L.y) - 5) { out.x = out.z = 0; return true; }   // too far ahead: wait for him
  if (F && costAt(F,cellOf(u.x,u.z),u.y) < 1e8) {
    flowDirF(F, u.x, u.z, tmp, false, u.y);
    if (tmp.x || tmp.z) { out.x = tmp.x; out.z = tmp.z; return inFile(u, L, p, out); }
  }
  const dx = p[0] - u.x, dz = p[1] - u.z, l = Math.hypot(dx, dz);   // no field, or it cannot reach him: straight at it
  if (l < .3) { out.x = out.z = 0; return true; }
  out.x = dx / l; out.z = dz / l; return inFile(u, L, p, out);
}
// on the march each man keeps to his file, beside the leader's line, so one burst or one grenade does not take the squad
function inFile(u, L, p, out) {
  if (u.kind !== 'inf' || !L || L === u || !L.alive || Math.hypot(L.x - u.x, L.z - u.z) > 12) return true;
  const dx = p[0] - L.x, dz = p[1] - L.z, dl = Math.hypot(dx, dz); if (dl < 3) return true;   // the leader's line, from him to the point
  const px = -dz / dl, pz = dx / dl, lat = (u.x - L.x) * px + (u.z - L.z) * pz, c = Math.max(-1, Math.min(1, fileLat(u) - lat));
  const x = out.x + px * c, z = out.z + pz * c, l = Math.hypot(x, z);
  // Keep the route direction if lateral steering cancels it.
  if (l > .001 && canStep(u.x,u.z,u.x+x/l,u.z+z/l,u.y)) { out.x = x / l; out.z = z / l; }
  return true;
}
