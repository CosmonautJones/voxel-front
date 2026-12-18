// ───────────────────────── the armies: placement, the battle AI, weapons, projectiles, blasts and deaths
import * as THREE from 'three';
import { MASS, VS, NS, STEEL, GLASS, hash3 } from '../constants.js';
import { fuelQ } from '../state.js';
import { scene, camera } from '../render.js';
import { W, idx, addVox, delVox, raycast, damageSphere, solidW } from '../world.js';
import { fx, burst, puff, emit, fires, VOXM, voxBurst } from '../fx.js';
import { boom, tone, sample, gunReport, groundStrike, passBy } from '../audio.js';
import { TEAMS, TYPES, WPN, ZONES, ZZ, GRID, NC } from './config.js';
import { DECK, GARRISON, makeEmplacement, poseEmplacement, deckIntact } from './emplacements.js';
import { sites, siteAt, supports, siteAlive } from './sites.js';
import { soldierGeo, legGeo, headlessGeo, gibParts, makeTank, makeGun, SS } from './models.js';
import { flowDir, groundAt, canWalk, navAround, buildField, coverToward, rough, cellOf, door } from './nav.js';
import { coverAt } from './cover.js';
import { stepTactics, clearTactics, squadOf, nearestContact, holdRange, sawEnemy, manGoal, actOf, setSight, setPaths, goStuck, setToss } from './tactics.js';
import { dig, hillHit, heightAt } from './terrain.js';
import { scorch, blood } from './map.js';
import { findCover, claimCell, releaseCell, clearClaims, poseFor, stepDuck } from './cover.js';
import { clear as directWalk } from './spots.js';
import { stepPlans, routeDir, entering, clearPlans, planOf, walkable, threatPoint, leaveDir, goTo, fieldTo } from './routes.js';
import { shake, hotspot, cam } from './camera.js';
import { clouds, smokeBlocks } from './smoke.js';
import { sightOf, night, shotUnseen, gunGlow } from './conditions.js';
import { vetOf, creditKill } from './veteran.js';
import { BODY_R, AIM_YS, entry, hitsBody, fallPose, friendInLine } from './body.js';
import { nades, lob, windowAim, onNade, stepNades, clearNades } from './grenades.js';

export const units = [];
export const stats = { lost: [0, 0], value: [0, 0], shots: 0, kills: [0, 0], feed: [], seenT: -1, dust: 0, best: { far: null, blast: null, squads: new Map() } };   // best: the battle report's highlights (noteKill)   // dust: rounds that struck the ground or a wall   // seenT: battle time anyone last had an enemy in sight
let clock = 0, nextId = 1, nextGrp = 1;
const tmp = { x: 0, z: 0, d: 0 };

// ───────────────────────── instanced infantry: one mesh per side and weapon for bodies, one per side for legs
// In wave mode the fallen remain on the board alongside new arrivals.
const MAXI = MASS && new URLSearchParams(location.search).get('front')==='waves' ? 1200 : 700;
const bodyIM = {}, legIM = [];
for (let t = 0; t < 2; t++) {
  for (const k of ['rifle', 'rocket', 'sniper', 'engineer']) for (const h of ['', 'h', 'd']) { const m = new THREE.InstancedMesh(h === 'h' ? headlessGeo(t, k) : soldierGeo(t, k, h !== 'd'), VOXM, MAXI); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); bodyIM[t + k + h] = m; }
  const l = new THREE.InstancedMesh(legGeo(t), VOXM, MAXI * 2); l.count = 0; l.castShadow = true; l.frustumCulled = false; scene.add(l); legIM.push(l);
}
// rings under every unit, so the sides read at a glance from high up; health bars over the hurt
const ringIM = new THREE.InstancedMesh(new THREE.RingGeometry(.78, 1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: .6, depthWrite: false, toneMapped: false }), MAXI * 2);
ringIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 2 * 3), 3); ringIM.count = 0; ringIM.frustumCulled = false; ringIM.renderOrder = 2; scene.add(ringIM);
const barGeo = new THREE.PlaneGeometry(1, .14);
const barBack = new THREE.InstancedMesh(barGeo, new THREE.MeshBasicMaterial({ color: 0x15181c, transparent: true, opacity: .7, depthWrite: false, toneMapped: false }), MAXI * 2);
const barFill = new THREE.InstancedMesh(barGeo, new THREE.MeshBasicMaterial({ toneMapped: false, depthWrite: false, transparent: true }), MAXI * 2);
// rank chevrons over a ranked squad's leader, gold, facing the camera; a star over a Veteran's
const chevMat = new THREE.MeshBasicMaterial({ color: 0xf2c84b, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
const chevIM = new THREE.InstancedMesh(new THREE.ShapeGeometry(new THREE.Shape([[-.22, .14], [0, 0], [.22, .14], [.22, .06], [0, -.08], [-.22, .06]].map(([x, y]) => new THREE.Vector2(x, y)))), chevMat, 300);
const starIM = new THREE.InstancedMesh(new THREE.ShapeGeometry(new THREE.Shape(Array.from({ length: 10 }, (_, k) => { const a = Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? .07 : .17; return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r); }))), chevMat, 100);
for (const m of [chevIM, starIM]) { m.count = 0; m.frustumCulled = false; m.renderOrder = 3; scene.add(m); }
const chevSeen = new Set();
export const chevCount = () => chevIM.count;
barFill.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 2 * 3), 3);
for (const b of [barBack, barFill]) { b.count = 0; b.frustumCulled = false; b.renderOrder = 3; scene.add(b); }
barFill.renderOrder = 4;
// a ghost of the squad about to be placed
const ghostIM = new THREE.InstancedMesh(new THREE.RingGeometry(.55, 1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: .85, depthWrite: false, toneMapped: false }), 16);
ghostIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(16 * 3), 3); ghostIM.count = 0; ghostIM.frustumCulled = false; ghostIM.renderOrder = 5; scene.add(ghostIM);

// projectiles: glowing tracers for bullets and tank rounds, small solid bodies for rockets and shells
const MAXT = 600, tracerIM = new THREE.InstancedMesh(new THREE.BoxGeometry(.06, .06, 1).translate(0, 0, -.5), new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }), MAXT);
tracerIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXT * 3), 3); tracerIM.count = 0; tracerIM.frustumCulled = false; scene.add(tracerIM);
const slugIM = new THREE.InstancedMesh(new THREE.BoxGeometry(.14, .14, .55), new THREE.MeshStandardMaterial({ color: 0x3d4234, roughness: .6, metalness: .3 }), 200);
slugIM.count = 0; slugIM.frustumCulled = false; slugIM.castShadow = true; scene.add(slugIM);

const M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), M3 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), S1 = new THREE.Vector3(), C1 = new THREE.Color(), YAX = new THREE.Vector3(0, 1, 0), ZAX = new THREE.Vector3(0, 0, 1);

// ───────────────────────── physics hooks: falling buildings land on soldiers and vehicles
const nP = new Float32Array(MAXI * 2 * NS), infList = [], vehicles = [];
export function combat() { return { npcN: infList.length, nP, vehicles, flares: [] }; }
export function npcKill(i, tx, tz, pw) { const u = infList[i]; if (u && u.alive) { const l = Math.hypot(tx, tz) || 1; kill(u, tx / l * pw * 3, 2 + pw, tz / l * pw * 3, 'debris'); } }

// ───────────────────────── placement
export function formation(type, team, x, z) {
  const T = TYPES[type], f = TEAMS[team].face, out = [];
  if (type === 'rifle') for (let i = 0; i < 6; i++) out.push([x + ((i / 3) | 0) * 1.5 * f - .75 * f, z + (i % 3 - 1) * 1.6]);
  else if (type === 'rocket' || type === 'engineer') for (let i = 0; i < 3; i++) out.push([x, z + (i - 1) * 1.8]);
  else if (type === 'sniper') for (let i = 0; i < 2; i++) out.push([x, z + (i - .5) * 2]);
  else out.push([x, z]);
  return out.slice(0, T.squad);
}
// a squad's formation at (x, z) on open ground, clear of other men (anywhere: new units out of a building's door)
export function canStand(type, team, x, z) {
  for (const [px, pz] of formation(type, team, x, z)) {
    if (!canWalk(px, pz)) return false;
    for (const u of units) if (u.alive && Math.hypot(u.x - px, u.z - pz) < (u.T.r + TYPES[type].r) * .9 + .3) return false;
  }
  return true;
}
export function canPlace(type, team, x, z) {
  const [a, b] = ZONES[team], m = TYPES[type].kind === 'inf' ? .5 : 2;
  for (const [px, pz] of formation(type, team, x, z)) {
    if (px < a + m || px > b - m || pz < ZZ[0] + m || pz > ZZ[1] - m || !canWalk(px, pz)) return false;
    for (const u of units) if (u.alive && Math.hypot(u.x - px, u.z - pz) < (u.T.r + TYPES[type].r) * .9 + .3) return false;
  }
  return true;
}
export function ghost(type, team, x, z, ok) {
  if (!type) { ghostIM.count = 0; return; }
  const F = formation(type, team, x, z), r = TYPES[type].r * 1.2 + .25;
  C1.set(ok ? TEAMS[team].ring : 0xff3030);
  F.forEach(([px, pz], i) => { ghostIM.setMatrixAt(i, M1.compose(V1.set(px, groundAt(px, pz) + .06, pz), Q.identity(), S1.set(r, 1, r))); ghostIM.setColorAt(i, C1); });
  ghostIM.count = F.length; ghostIM.instanceMatrix.needsUpdate = true; ghostIM.instanceColor.needsUpdate = true;
}

export function placeSquad(type, team, x, z) {
  const grp = nextGrp++;
  for (const [px, pz] of formation(type, team, x, z)) spawn(type, team, px, pz, grp);
  return grp;
}
function spawn(type, team, x, z, grp) {
  const T = TYPES[type], h = TEAMS[team].face > 0 ? Math.PI / 2 : -Math.PI / 2;
  const u = { id: nextId++, grp, team, type, T, kind: T.kind, x, z, y: groundAt(x, z), h, aim: h, pitch: 0, hp: T.hp, alive: true, deadT: 0,
    vet: vetOf(0), vetRank: 0, tgt: null, los: false, think: Math.random() * .15, cd: type === 'rifle' ? .08 + Math.random() * .18 : .5 + Math.random() * T.rof, walkT: Math.random() * 6, moving: 0, spotT: -99, recoil: 0,
    vx: 0, vz: 0, fall: 0, fx: 0, fy: 0, fz: 0, spin: 0, stuck: 0, mgCd: 0, mgN: 0, burst: 0, hold: 0, model: null, V: null, dmgT: 0, sup: 0, supT: 9, pinned: false, flashT: -9, blindF: false };
  if (u.kind === 'tank') { u.model = makeTank(team); scene.add(u.model.g); u.V = { g: u.model.g, hp: 20, hitT: 0, parked: true, u }; vehicles.push(u.V); }
  if (u.kind === 'gun') { u.model = makeGun(team); scene.add(u.model.g); u.V = { g: u.model.g, hp: 20, hitT: 0, parked: false, u }; vehicles.push(u.V); }
  units.push(u); syncModel(u); return u;
}
// A mount replaces one placement and uses the same hit, removal and rematch
// lifecycle as the rest of its side. Crew are part of the model, not extra units.
export function mountEmplacement(grp, siteIndex) {
  const site = sites[siteIndex], u = units.find(v => v.grp === grp);
  if (!u?.alive || u.kind !== 'tank' || site?.kind !== 'bunker' || site.dead) return false;
  const x = (site.x0 + site.x1)/2, z = (site.z0 + site.z1)/2;
  if (!deckIntact({x,z})) return false;
  scene.remove(u.model.g);
  u.model = makeEmplacement(u.team);
  u.V.g = u.model.g;
  Object.assign(u, {x,z,y:DECK,mount:siteIndex,T:GARRISON,hp:GARRISON.hp,cd:.35,checkRoof:0});
  poseEmplacement(u,clock);
  scene.add(u.model.g);
  return true;
}
export function groupAt(x, z, team) {   // the squad with a man under the point, or null
  let best = null, bd = 1e9;
  for (const u of units) if (u.team === team && u.alive) { const d = Math.hypot(u.x - x, u.z - z) - u.T.r; if (d < bd) { bd = d; best = u; } }
  return best && bd <= 1.2 ? best.grp : null;
}
export function removeGroupAt(x, z, team) {   // the squad nearest the point, if the point is on one of its men
  let best = null, bd = 1e9;
  for (const u of units) if (u.team === team && u.alive) { const d = Math.hypot(u.x - x, u.z - z) - u.T.r; if (d < bd) { bd = d; best = u; } }
  if (!best || bd > 1.2) return null;
  const g = best.grp, type = best.type; for (let i = units.length - 1; i >= 0; i--) if (units[i].grp === g) dropUnit(i);
  return type;
}
// a squad gone into battle short: only its first n men (the leader first) stay on the board
export function trimGroup(g, n) { let k = 0; for (let i = 0; i < units.length; i++) if (units[i].grp === g && k++ >= n) { dropUnit(i); i--; } }
function dropUnit(i) {
  const u = units[i]; if (u.model) { scene.remove(u.model.g); if (u.turretLoose) scene.remove(u.turretLoose); }
  if (u.V) { const k = vehicles.indexOf(u.V); if (k >= 0) vehicles.splice(k, 1); }
  units.splice(i, 1);
}
export function clearUnits(team) { clearPlans(); if (team == null) { clearTactics(); clearNades(); } for (let i = units.length - 1; i >= 0; i--) if (team == null || units[i].team === team) { releaseCell(units[i]); dropUnit(i); } if (team == null) clearClaims(); for (let i = gibs.length - 1; i >= 0; i--) if (team == null || gibs[i].team === team) gibs.splice(i, 1); if (team == null) { shots.length = ends.length = tracerIM.count = slugIM.count = 0; stats.feed.length = 0; } }
export function resetStats() { stats.lost = [0, 0]; stats.value = [0, 0]; stats.shots = 0; stats.kills = [0, 0]; stats.feed.length = 0; stats.seenT = -1; stats.best = { far: null, blast: null, squads: new Map() }; clock = 0; }
// an enemy killed by src: his squad's tally, and for a round the distance, if it is the battle's longest killing shot
function noteKill(src, u, why) {
  if (src.team === u.team) return;
  if (src.grp != null) { const q = stats.best.squads.get(src.grp) || { n: 0, team: src.team, type: src.type }; q.n++; stats.best.squads.set(src.grp, q); }
  const d = Math.hypot(src.x - u.x, src.z - u.z);
  if (why === 'shot' && !(stats.best.far?.d >= d)) stats.best.far = { d, team: src.team, type: src.type };
}
export const alive = t => units.reduce((n, u) => n + (u.alive && u.team === t ? 1 : 0), 0);
export const strength = t => units.reduce((n, u) => n + (u.alive && u.team === t ? u.T.cost / u.T.squad * (u.hp / u.T.hp) : 0), 0);
export function armyCost(t) { const g = new Set(); let c = 0; for (const u of units) if (u.team === t && !g.has(u.grp)) { g.add(u.grp); c += u.T.cost; } return c; }

// ───────────────────────── sight
// men are always on their feet: they see from 1.5 m and are sighted on at the chest (the body's capsule is in body.js)
const eyeH = u => u.kind === 'inf' ? 1.5 - (u.duck || 0) : u.kind === 'tank' ? 1.6 : 1.1;
// the squad brain asks whether a man standing at (x, z) would see a man at (tx, tz)
setPaths((x, z) => fieldTo(x, z, false));
// a grenade thrown: lobbed onto a man in the open or behind a wall; in through the window at one in a house
// (at a man at a window, or indoors by one: in through the middle of it, a flat throw that comes down a metre and a
// half inside)
setToss((u, x, z, e) => {
  const st = sites[siteAt(x, z)], q = e && e.slot || st && st.slots.reduce((b, w) => { const d = Math.hypot(w.x - x, w.z - z); return d < 2.5 && (!b || d < b.d) ? { w, d } : b; }, null)?.w;
  const w = q && windowAim(q);
  if (!(w ? lob(u, w.x, w.y, w.z, true) : lob(u, x, groundAt(x, z) + .1, z))) return false;
  u.flashT = clock; return true;
});
// one comes down near men: those who see it (any side) run, after a moment
onNade.land = g => { for (const u of units) if (u.alive && u.kind === 'inf' && Math.hypot(u.x - g.x, u.z - g.z) < 6 && !u.flee) { u.flee = g; u.fleeT = .2 + Math.random() * .25; u.fleeA = null; } };
setSight((x, z, tx, tz) => sees({ x, z, y: groundAt(x, z), kind: 'inf' }, { x: tx, z: tz, y: groundAt(tx, tz), kind: 'inf' }, 1.2));
const midH = u => u.kind === 'inf' ? (u.alive ? 1.2 - (u.duck || 0) : .2) : u.kind === 'tank' ? 1.0 : .7;
// can a see b? For a man, any of chest, head, belly or legs will do: a.aimY is the height on him a can see (and aims at)
function los(a, b) {
  const ys = b.kind === 'inf' && b.alive ? AIM_YS : [midH(b)];
  for (const h of ys) {
    const y = ys === AIM_YS ? Math.max(.3, h - (b.duck || 0)) : h;
    if (sees(a, b, y)) { a.aimY = y; return true; }
  }
  return false;
}
function sees(a, b, y) {
  const ox = a.x, oy = a.y + eyeH(a), oz = a.z, dx = b.x - ox, dy = b.y + y - oy, dz = b.z - oz, d = Math.hypot(dx, dy, dz);
  if (d < .5) return true;
  if (hillHit(ox,oy,oz,dx,dy,dz) <= 1) return false;
  if (clouds.length && smokeBlocks(ox, oy, oz, b.x, b.y + y, b.z)) return false;   // a thick cloud between
  const t = raycast(ox + dx / d * .45, oy + dy / d * .45, oz + dz / d * .45, dx / d, dy / d, dz / d, d - .45, 1600, GLASS);   // you can see through a window
  return t < 0 || t > d - .45 - (b.kind === 'inf' ? BODY_R : b.T.r + .2);
}
// the height a shooter aims at on e: the part of him he last saw, else the chest
const aimY = (u, e) => e.kind === 'inf' && u.tgt === e && u.los && u.aimY != null ? u.aimY : midH(e);

const PRIO = { rocket: -20, engineer: -18, sniper: -15, rifle: -10 };   // a sniper's marks: the men who can hurt most first
// could a man standing at (x, z) see e? (a window he might move to)
export function seesFrom(x, z, e) {
  const oy = groundAt(x, z) + 1.45, dx = e.x - x, dy = e.y + midH(e) - oy, dz = e.z - z, d = Math.hypot(dx, dy, dz); if (d < .5) return true;
  if (hillHit(x,oy,z,dx,dy,dz) <= 1) return false;
  if (clouds.length && smokeBlocks(x, oy, z, e.x, e.y + midH(e), e.z)) return false;
  const t = raycast(x + dx / d * .45, oy + dy / d * .45, z + dz / d * .45, dx / d, dy / d, dz / d, d - .45, 1600, GLASS);
  return t < 0 || t > d - .45 - (e.T.r + .2);
}
// siege: the enemy's base buildings, as marks to fire on when no enemy man is in reach (main sets posts: team -> the
// marks of the other side's buildings). Tanks and rocket teams fire on one they can see; a howitzer on one its side has
export const siege = { posts: null };
function siegePost(u) {
  if (!siege.posts || !(u.type === 'tank' || u.type === 'rocket' || u.kind === 'gun')) return null;
  let best = null, bd = 1e9;
  for (const p of siege.posts(u.team)) {
    if (!p.alive) continue;
    const d = Math.hypot(p.x - u.x, p.z - u.z); if (d > u.T.range || d >= bd) continue;
    if (u.kind === 'gun') { if (d < u.T.min || !p.seen[u.team]) continue; }
    else { if (d > sightOf(u, p)) continue; p.seen[u.team] = true; }
    if (p.y == null) p.y = groundAt(p.x, p.z) + (p.lift || 0);   // lift: aim up the walls, not through a doorway
    best = p; bd = d;
  }
  return best;
}
// a man's aim: his weapon's spread, tightened by his squad's rank, doubled while he is pinned; his reload, quickened by it
export const aimSpread = (u, base) => base * u.vet.spread * (u.pinned ? 2 : 1);
export const reloadRate = u => 1 / u.vet.reload;
// a squad's rank, on its men (0 Private … 3 Veteran)
export function setVet(grp, rank) { for (const u of units) if (u.grp === grp) { u.vetRank = rank; u.vet = vetOf(rank); } }
// The sight bonus is bounded and still subject to fog, darkness and occlusion.
const lookout = u => u.kind==='inf' && !u.slot && u.y>1 ? Math.min(8,(u.y-1)*1.6) : 0;
const reachOf = (u,e) => u.T.range + Math.min(4,lookout(u)*.5,Math.max(0,u.y-e.y));
function acquire(u) {
  const T = u.T; let best = null, bd = 1e9, blind = null, bbd = 1e9, flash = null, fd = 1e9;
  u.blindF = false;
  if (u.slot && u.pinned) { u.tgt = null; u.los = false; return; }   // down below the sill
  const reach = Math.max(T.sight, T.range) + lookout(u);
  const cand = [], sq = squadOf(u.grp), attack = planOf(u)?.attack;
  for (const e of units) {
    if (!e.alive || e.team === u.team || e.slot && e.pinned) continue;
    // Reject distant groups before the costly sight and angle calculations.
    if (Math.abs(e.x - u.x) > reach || Math.abs(e.z - u.z) > reach) continue;
    const dx = e.x-u.x, dz = e.z-u.z;
    if (dx*dx + dz*dz > reach*reach) continue;
    const d = Math.sqrt(dx*dx + dz*dz);
    if (attack != null && e.grp !== attack && !(u.hitBy === e && u.dmgT > 0)) continue;
    if (u.kind === 'gun') {   // the howitzer fires on whatever anyone on its side has seen lately
      if (d < T.min || d > T.range || clock - e.spotT > 5) continue;
      const s = d * (.85 + .3 * hash3(e.id, u.id, (clock * 2) | 0)) - (e.kind === 'tank' ? 12 : e.kind === 'gun' ? 8 : 0);
      if (s < bd) { bd = s; best = e; }
      continue;
    }
    if (u.slot && Math.abs(wrap(Math.atan2(e.x - u.x, e.z - u.z) - Math.atan2(u.slot.dx, u.slot.dz))) > 1.4) continue;   // at a window he sees only out of it
    if (d > sightOf(u, e)) {   // out of sight; at night a man who has just fired gives himself away to blind fire
      if (d <= T.range && d < fd && clock - e.flashT < 1 && night()) { flash = e; fd = d; }
      continue;
    }
    if (u.mount != null && e.kind !== 'inf') continue;
    if (u.type === 'sniper') { if (e.kind !== 'tank') cand.push([d + (PRIO[e.type] ?? 0), e, d]); continue; }   // a sniper picks his mark, and leaves tanks alone
    const on = (sq?.on.get(e) || 0) - (u.tgt === e ? 1 : 0);   // squadmates already on him: spread the fire
    cand.push([d - (u.lastMark === e && clock < u.markUntil ? 5 : 0) - (u.type === 'rocket' && e.kind !== 'inf' ? 10 : 0) + (sq && on >= Math.ceil(sq.n / 2) ? 12 : on * 1.5), e, d]);
  }
  if (u.kind === 'gun') { u.tgt = best || (attack == null ? siegePost(u) : null); u.los = !!best; return; }
  // Only the first four candidates are examined. Avoid sorting the entire crowd.
  for (let i = 1; i < cand.length; i++) {
    const c = cand[i];
    let j = Math.min(i,4);
    if (c[0] >= cand[j-1][0]) continue;
    while (j && c[0] < cand[j-1][0]) { if (j < 4) cand[j] = cand[j-1]; j--; }
    cand[j] = c;
  }
  const cur = u.tgt;
  if (cur && !(cur.slot && cur.pinned) && (attack == null || cur.grp === attack) && cur.alive && cur.kind === 'inf' && cur.team !== u.team && u.kind === 'inf' && u.type !== 'sniper' && u.los) {
    const dc = Math.hypot(cur.x - u.x, cur.z - u.z), b = cand[0];
    if (dc <= sightOf(u, cur) && dc <= T.range + 4 && (!b || b[1] === cur || b[2] >= dc * .6 && !(b[1] === u.hitBy && u.dmgT > 0 && b[2] < dc * .85)) && los(u, cur)) {
      // Refresh the brief preference on every confirmed sighting. Otherwise a
      // momentary obstruction after two seconds causes unnecessary switching.
      u.markUntil = clock + 2;
      cur.spotT = clock; stats.seenT = clock; sawEnemy(u, cur); return;
    }
  }
  for (let i = 0; i < cand.length && i < 4; i++) {
    const e = cand[i][1];
    if (los(u, e)) { e.spotT = clock; best = e; break; }
    if (!blind && cand[i][2] <= T.range && clock - e.spotT < 3) { blind = e; bbd = cand[i][2]; }
  }
  if (best) { u.tgt = best; u.lastMark = best; u.markUntil = clock + 2; u.los = true; stats.seenT = clock; if (u.kind === 'inf') sawEnemy(u, best); }
  else if (blind && u.kind !== 'inf' || blind && u.type === 'rocket' && bbd < T.range * .8) { u.tgt = blind; u.los = false; }   // a tank, or a rocket man, will fire into the wall a seen enemy is behind
  else if (flash) { u.tgt = flash; u.los = false; u.blindF = true; }   // at the flash, never a sighting
  else { u.tgt = attack == null ? siegePost(u) : null; u.los = false; }   // no one to shoot: an enemy building, if one is in reach
}

// ───────────────────────── projectiles
export const shots = [];
const ends = [];
const PCOL = [[1.6, 2.2, 3.2], [3.4, 1.7, .6]];
function fire(kind, team, ox, oy, oz, tx, ty, tz, spread, src) {
  const w = WPN[kind], dx = tx - ox, dy = ty - oy, dz = tz - oz, d = Math.hypot(dx, dy, dz) || 1;
  let vx, vy, vz;
  if (kind === 'arty') {
    const T = Math.max(1.6, Math.min(4.2, Math.hypot(dx, dz) / 26));
    vx = dx / T; vz = dz / T; vy = (dy + .5 * w.grav * T * T) / T;
  } else {
    const ax = (Math.random() - .5) * 2 * spread, ay = (Math.random() - .5) * 2 * spread * .6, fl = d / w.speed;
    let ux = dx / d, uy = dy / d + .5 * w.grav * fl * fl / d, uz = dz / d;   // aim a little high for the drop
    const c = Math.cos(ax), s = Math.sin(ax); const rx = ux * c - uz * s, rz = ux * s + uz * c; ux = rx; uz = rz; uy += ay;
    const l = Math.hypot(ux, uy, uz); vx = ux / l * w.speed; vy = uy / l * w.speed; vz = uz / l * w.speed;
  }
  shots.push({ kind, team, x: ox, y: oy, z: oz, vx, vy, vz, t: 0, src, w });
  if (src) src.flashT = clock;   // the muzzle flash
  gunGlow(ox, oy, oz, kind !== 'bullet' && kind !== 'snipe' && kind !== 'mg');   // and at night, its light
  stats.shots++;
}

const muzzle = new THREE.Vector3();
const inverse = new THREE.Matrix4(), tilt = new THREE.Matrix4(), localA = new THREE.Vector3(), localB = new THREE.Vector3();
function pose(u, m) {
  const firing = clock < u.aimUntil;
  const bob = Math.abs(Math.sin(u.walkT * 2.6)) * .045 * u.moving;
  const y = u.y + bob - (u.planting ? .5 * (u.kn || 0) : u.duck || 0);
  const jolt = firing ? 0 : Math.max(0,u.flinch || 0);
  m.makeRotationY(firing ? u.fireYaw : u.h + (u.flinchS || 0) * jolt * 1.2).setPosition(u.x,y,u.z);
  if (firing) {
    m.elements[13] += u.pivotY;
    m.multiply(tilt.makeRotationX(u.firePitch)).multiply(tilt.makeTranslation(0,-u.pivotY,0));
  } else if (jolt || u.type === 'rocket') {
    m.elements[13] += .85;
    m.multiply(tilt.makeRotationX(-jolt*.7 - u.recoil*.12)).multiply(tilt.makeTranslation(0,-.85,0));
  }
  return m;
}

function unitHit(s, x0, y0, z0, x1, y1, z1) {
  const sx = x1 - x0, sy = y1 - y0, sz = z1 - z0;
  let bt = 2, bu = null, height;
  for (const u of units) {
    if (!u.alive || u.team === s.team) continue;
    const ex = u.x - x0, ez = u.z - z0;
    const pad = u.kind === 'inf' ? 1 : 2.1;
    if (ex < Math.min(0,sx)-pad || ex > Math.max(0,sx)+pad || ez < Math.min(0,sz)-pad || ez > Math.max(0,sz)+pad) continue;
    if (u.kind === 'inf') {
      pose(u,inverse).invert();
      const h = hitsBody(localA.set(x0,y0,z0).applyMatrix4(inverse),localB.set(x1,y1,z1).applyMatrix4(inverse));
      if (h && h[0] < bt) { bt = h[0]; bu = u; height = h[1]; }
      continue;
    }
    // Hull and turret turn independently. Only the occupied volume counts.
    const box = (angle, ox, oy, oz, w, h, d) => {
      const c = Math.cos(angle), v = Math.sin(angle);
      return entry(-ex*c + ez*v - ox, y0-u.y-oy, -ex*v - ez*c - oz,
        sx*c-sz*v, sy, sx*v+sz*c, w,h,d);
    };
    const t = u.mount != null
      ? Math.min(box(u.h,0,.35,0,.96,.35,.96), box(u.aim,0,1.2,0,1,.5,.8),
                 box(u.aim,-.88,1,-.73,.27,.85,.24), box(u.aim,.88,1,-.73,.27,.85,.24))
      : u.kind === 'tank'
      ? Math.min(box(u.h,0,.5,0,1.1,.5,1.6),box(u.aim,0,1.3,-.1,.7,.3,.85))
      : Math.min(box(u.h,0,.34,0,.88,.34,.48),box(u.h,0,.85,.28,.64,.27,.04),
          box(u.h,-.44,.2,-1.12,.16,.14,.8),box(u.h,.44,.2,-1.12,.16,.14,.8));
    if (t < bt) { bt = t; bu = u; }
  }
  return bu ? [bt, bu, height] : null;
}

// a round that passes within 1.5 m of a man without hitting him: he feels it (once a round)
function nearMiss(s, x0, y0, z0, x1, y1, z1, tmax, struck) {
  const sx = (x1 - x0) * tmax, sy = (y1 - y0) * tmax, sz = (z1 - z0) * tmax, L2 = sx * sx + sy * sy + sz * sz || 1e-6;
  for (const u of units) {
    if (!u.alive || u.kind !== 'inf' || u.team === s.team || u === struck) continue;
    const ex = u.x - x0; if (Math.abs(ex) > Math.abs(sx) + 1.5) continue;
    const ez = u.z - z0; if (Math.abs(ez) > Math.abs(sz) + 1.5) continue;   // past the round's reach
    let t = (ex * sx + (u.y + .8 - y0) * sy + ez * sz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = x0 + sx * t - u.x, py = y0 + sy * t - u.y - .8, pz = z0 + sz * t - u.z;
    if (px * px + py * py + pz * pz < 2.25 && !(s.near ||= new Set()).has(u.id)) { s.near.add(u.id); suppress(u, s.kind === 'snipe' ? .3 : u.slot ? .08 : .12, s.src); unseenFire(u, s.src); }
  }
}
export function suppress(u, a, src = null) { if (u.kind !== 'inf' || !u.alive) return; if (src) u.supFrom = { x: src.x, z: src.z }; u.sup = Math.min(1, u.sup + a * u.vet.sup); u.supT = 0; if (u.sup > .6 && !planOf(u)?.dash) u.pinned = true; }   // a squad dashing under its smoke keeps going

function stepShots(dt) {
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i], w = s.w;
    s.t += dt; s.vy -= w.grav * dt;
    if (s.site) { const b = s.site.box; if (s.x > b[0] && s.x < b[2] && s.z > b[1] && s.z < b[3]) { if (onBlast.into) onBlast.into(s.site, w, s.team); s.site = null; } }
    const x0 = s.x, y0 = s.y, z0 = s.z, x1 = x0 + s.vx * dt, y1 = y0 + s.vy * dt, z1 = z0 + s.vz * dt;
    const L = Math.hypot(x1 - x0, y1 - y0, z1 - z0) || 1e-6;
    let tv = raycast(x0, y0, z0, (x1 - x0) / L, (y1 - y0) / L, (z1 - z0) / L, L, 200); const tvn = Math.min(tv >= 0 ? tv / L : 2, hillHit(x0,y0,z0,x1-x0,y1-y0,z1-z0));
    const uh = unitHit(s, x0, y0, z0, x1, y1, z1);
    if (s.kind === 'rocket') { fx(x0, y0, z0, (Math.random() - .5) * .4, .3, (Math.random() - .5) * .4, .5, 1.4, .18, .5); fx(x0, y0, z0, -s.vx * .03, 0, -s.vz * .03, .25, .1, 1, 0); }
    if (s.kind === 'arty' && Math.random() < .5) fx(x0, y0, z0, 0, .2, 0, .25, .5, .08, .3);
    if (s.kind === 'arty' && s.vy < 0 && !s.whistle) { s.whistle = 1; tone('sine', 1500, 380, Math.min(2.5, -y0 / s.vy * 1.2 + .3), .05, { x: s.x, y: 0, z: s.z }, .01); }
    let hit = null;
    if (uh && uh[0] <= tvn) hit = uh; else if (tvn <= 1) hit = [tvn, null];
    if (w.splash === 0 && s.t > .04) passBy(x0,y0,z0,x1-x0,y1-y0,z1-z0,hit ? hit[0] : 1);
    if (w.splash === 0 && s.t > .02) nearMiss(s, x0, y0, z0, x1, y1, z1, hit ? hit[0] : 1, hit && hit[1]);
    if (hit) {
      const t = hit[0], hx = x0 + (x1 - x0) * t, hy = y0 + (y1 - y0) * t, hz = z0 + (z1 - z0) * t;
      s.hitHeight = hit[2];
      if (s.kind === 'bullet' || s.kind === 'mg' || s.kind === 'snipe') {
        s.x = hx; s.y = hy; s.z = hz; s.t -= dt * (1-t);
        s.until = clock + .045; ends.push(s);
      }
      impact(s, hx, Math.max(0, hy), hz, hit[1]); shots.splice(i, 1); continue;
    }
    s.x = x1; s.y = y1; s.z = z1;
    if (s.t > 6 || s.y < -1 || s.x < -20 || s.z < -20 || s.x > GRID * VS + 20 || s.z > GRID * VS + 20) shots.splice(i, 1);
  }
  while (ends.length && ends[0].until <= clock) ends.shift();
  let nt = 0, ns = 0;
  for (let i = 0; i < shots.length + ends.length; i++) {
    const s = i < shots.length ? shots[i] : ends[i-shots.length];
    const sp = Math.hypot(s.vx, s.vy, s.vz) || 1;
    Q.setFromUnitVectors(ZAX, V2.set(s.vx / sp, s.vy / sp, s.vz / sp));
    const dim = s.kind === 'bullet' && !s.tracer;
    if (s.kind === 'bullet' || s.kind === 'snipe' || s.kind === 'mg' || s.kind === 'shell') {
      if (nt >= MAXT) continue;
      const big = s.kind === 'shell', len = Math.min(big ? 4 : dim ? 1.6 : 3, s.t * sp);
      tracerIM.setMatrixAt(nt, M1.compose(V1.set(s.x, s.y, s.z), Q, S1.set(big ? 2.4 : 1, big ? 2.4 : 1, len)));
      const c = big ? [3.5, 2.6, 1.4] : PCOL[s.team]; C1.setRGB(c[0], c[1], c[2]); if (dim) C1.multiplyScalar(.52); tracerIM.setColorAt(nt++, C1);
    } else if (ns < 200) slugIM.setMatrixAt(ns++, M1.compose(V1.set(s.x, s.y, s.z), Q, S1.set(1, 1, s.kind === 'arty' ? 1.3 : 1)));
  }
  tracerIM.count = nt; slugIM.count = ns; tracerIM.instanceMatrix.needsUpdate = true; if (nt) tracerIM.instanceColor.needsUpdate = true; slugIM.instanceMatrix.needsUpdate = true;
}

function impact(s, x, y, z, u) {
  const w = s.w;
  if (u && u.kind === 'inf') { const l = Math.hypot(s.vx, s.vz) || 1; u.hitY = s.hitHeight ?? (y - u.y + (u.duck || 0)); u.hitD = [s.vx / l, s.vz / l]; }   // where on him, and which way the round was going
  if (s.kind === 'bullet' || s.kind === 'mg' || s.kind === 'snipe') {
    if (u && s.kind === 'snipe') {
      hurt(u, w.dmg * (w.vs[u.kind] ?? 1) * (u.team === s.team ? .6 : 1), s.vx * .05, 1.2, s.vz * .05, s.src, 'shot');
      return;
    }
    if (u) {   // a round in the head kills (any man: none has over 100 hp); one in the legs does least
      const zn = u.kind === 'inf' && hitZone(u, u.hitY), dmg = w.dmg * (w.vs[u.kind] ?? 1) * (.75 + Math.random() * .5) * (zn === 'legs' ? .6 : zn === 'chest' ? 1.25 : 1);
      hurt(u, zn === 'head' ? dmg + 100 : u.slot ? dmg * .8 : dmg, s.vx * .05, 1.2, s.vz * .05, s.src, 'shot'); if (u.kind !== 'inf') fx(x, y, z, 0, 1, 0, .25, .12, .9, 0);
    }
    else {
      damageSphere(x, y, z, w.r, w.pw, 0, 0, 0, .5, true);
      puff(x, y, z, 1, .15, .35); stats.dust++;   // where it struck
      const ground = Math.max(0, heightAt(x,z));
      if (y < ground + .08) groundStrike({x,y,z});
      if (y < ground + .08) emit(x, ground + .05, z, (Math.random() - .5) * 1.5, 1.5 + Math.random() * 1.5, (Math.random() - .5) * 1.5, .42, .36, .22, .1, false);
    }
    return;
  }
  if (u && s.kind !== 'arty') { const l = Math.hypot(s.vx, s.vz) || 1; x -= s.vx / l * .3; z -= s.vz / l * .3; }
  blast(x, y, z, w, s.team, s.src, u);
}

// main listens: a mission's building to bring down counts what hits it: f, a burst near it; into, a rocket or shell
// fired at it that reaches it (one that flies on through a gap counts as well)
export const onBlast = { f: null, into: null };
onNade.blast = (x, y, z, w, team, src) => blast(x, y, z, w, team, src);
export function blast(x, y, z, w, team, src, direct) {
  if (onBlast.f) onBlast.f(x, y, z, w, team);
  const broken = damageSphere(x, y + .1, z, w.r, w.pw, 0, 0, 0, 1, true);
  burst(x, y + .3, z, Math.min(2.2, w.r * .6)); puff(x, y + .3, z, 4 + (w.r * 4 | 0), w.r * 1.2, 2 + w.r);
  for (let k = 0; k < 6 + w.r * 6; k++) { const a = Math.random() * 6.28, v = 3 + Math.random() * 6 * w.r; emit(x, y + .2, z, Math.cos(a) * v * .4, 4 + Math.random() * 6 * w.r, Math.sin(a) * v * .4, .32, .27, .18, .1 + Math.random() * .12, false); }   // thrown earth
  const ground = heightAt(x,z);
  if (y < ground + .7 && !(w.crater && dig(x, z, w.crater[0], w.crater[1]))) scorch(x, z, w.r * 1.7 + .4);   // a crater, or where the ground can't be dug a scorch mark
  if (w.r > 1.4 && Math.random() < .5 || broken > 60) fires.push([x, Math.max(ground + .2, y), z, 5 + Math.random() * 7, .6 + w.r * .3]);
  const pos = { x, y, z }, big = w.r > 2;
  if (!sample(big ? 'blast' : Math.random() < .5 ? 'boom1' : 'boom2', big ? .9 : .65, pos, .012, big ? .85 : 1)) boom(big ? .8 : .55, big ? 900 : 1400, big ? 1.6 : .9, pos, .012);
  const cd = Math.hypot(x - cam.tx, z - cam.tz); shake(Math.max(0, (w.r * .45) * (1 - cd / 60)));
  hotspot(x, z, w.pw / 100);
  navAround(x, z, w.r + 1.5);
  let felled = 0;   // enemies this blast kills
  for (const u of units) {
    if (!u.alive && u.kind === 'inf') continue;
    const dx = u.x - x, dy = u.y + midH(u) - y, dz = u.z - z, d = Math.hypot(dx, dy * .7, dz), R = w.splash + (u.kind === 'inf' ? 0 : u.T.r * .5);
    if (u.kind === 'inf' && u.alive && d < w.splash * 2) suppress(u, .6 - .3 * d / (w.splash * 2));   // a close blast puts a man down
    if (d >= R && u !== direct) continue;
    const f = u === direct ? 1 : Math.pow(1 - d / R, 1.2), ff = u.team === team ? .6 : 1;
    const l = d || 1, kick = 4 + 9 * f;
    const was = u.alive; hurt(u, w.dmg * f * (w.vs[u.kind] ?? 1) * ff, dx / l * kick, 3 + 7 * f, dz / l * kick, src, 'blast', f * w.dmg / 100);
    if (was && !u.alive && src && u.team !== src.team) felled++;
  }
  if (felled >= 2 && !(stats.best.blast?.n >= felled)) stats.best.blast = { n: felled, team: src.team, type: src.type };
}

// fire from a man none of the victim's squad has in sight: at night the squad sends up a flare toward the enemy
function unseenFire(u, src) {
  if (!src || !night() || u.kind !== 'inf') return;
  for (const m of units) if (m.grp === u.grp && m.alive && m.tgt === src && m.los) return;
  const [tx, tz] = threatPoint(u.team), L = units.find(m => m.grp === u.grp && m.alive) || u;
  shotUnseen(u.grp, L, tx, tz);
}
function hurt(u, dmg, kx, ky, kz, src, why = 'fire', sev = 0) {
  if (!u.alive || dmg <= 0) return;
  u.hp -= dmg; u.dmgT = 3; if (src) u.hitBy = src; unseenFire(u, src);
  if (src && src.alive && !u.tgt) { u.tgt = src; u.think = 0; }
  if (u.hp <= 0) { if (src) { stats.kills[src.team]++; creditKill(src, u); noteKill(src, u, why); } kill(u, kx, ky, kz, why, sev); }
  else if (u.kind === 'inf') { u.flinch = .3; u.flinchS = Math.random() < .5 ? -1 : 1; }   // hit and still up: a jolt, and he fights on
}
// where on a man a round at height y (above his feet) struck him
export const hitZone = (u, y) => y >= 1.36 ? 'head' : y >= .8 ? 'chest' : 'legs';

const FNAME = { rifle: 'rifleman', rocket: 'rocket trooper', tank: 'tank', arty: 'howitzer', sniper: 'sniper', engineer: 'engineer' };
function kill(u, kx, ky, kz, why, sev = 0) {
  if (!u.alive) return;
  u.alive = false; u.hp = 0; u.deadT = 0; u.tgt = null; releaseCell(u); u.cv = null; u.inCover = false;
  if (u.slotQ) u.slotQ.by = null; if (u.slot) u.slot.by = null; u.slot = u.slotQ = null;   // his window is free for the next man
  stats.lost[u.team]++; stats.value[u.team] += u.T.cost / u.T.squad;
  if (u.kind === 'inf') {   // how a toy soldier dies depends on what hit him: blown to his blocks, legs taken off, a head shot away, or just knocked flat
    u.fx = kx; u.fy = ky; u.fz = kz; u.spin = (Math.random() - .5) * 10; u.fall = 0; u.fdir = Math.random() < .5 ? -1 : 1;
    u.rx = 0; u.wx = 0; u.rxT = null; u.legs = 3; u.head = true; u.piv = 0; u.landed = false;
    const P = TEAMS[u.team].pal, pos = { x: u.x, y: u.y + 1, z: u.z }, r = Math.random();
    if (why === 'crush' || sev > .75 + r * .5) {   // in pieces
      const soft = why === 'crush' ? .35 : 1;
      u.gibbed = true; spawnGibs(u, kx, ky, kz, soft, ['head', 'torso', 'armL', 'armR', 'legL', 'legR', 'gun']);
      bleed(u.x, u.y + 1, u.z, why === 'crush' ? 12 : 26, kx, ky, kz, soft);
      blood(u.x + (Math.random() - .5) * .6, groundAt(u.x, u.z,u.y), u.z + (Math.random() - .5) * .6, .5 + Math.random() * .3 + (why === 'crush' ? .25 : 0));
      sample('gore', .55, pos, .03, .85 + Math.random() * .3, 30);
    } else if (sev > .35 + r * .4 || why === 'debris' && Math.random() < .5) {   // the legs go one way, the rest cartwheels the other
      const lose = Math.random() < .55 ? 3 : Math.random() < .5 ? 1 : 2;
      spawnGibs(u, kx * .7, ky * .6, kz * .7, .8, [lose & 1 ? 'legL' : '', lose & 2 ? 'legR' : '']);
      u.legs = 3 & ~lose;
      if (!u.legs) { u.piv = 1.05; u.y += 1.05; }   // without legs he turns about his middle
      u.fy = ky * 1.1 + 2.5; u.fx *= .8; u.fz *= .8; u.wx = u.fdir * (8 + Math.random() * 9);
      bleed(u.x, u.y + (u.piv ? 0 : .7), u.z, 14, kx, ky, kz, .8);
      sample('gore', .5, pos, .03, 1 + Math.random() * .2, 30);
    } else if (why === 'shot') {   // a round: where it struck decides how he goes down
      const zone = hitZone(u, u.hitY ?? 1.1), [dx, dz] = u.hitD || [Math.sin(u.h + Math.PI), Math.cos(u.h + Math.PI)];
      const behind = dx * Math.sin(u.h) + dz * Math.cos(u.h) > 0;   // shot from behind: the round's way is the way he faces
      u.fx = u.fz = u.fy = 0; u.spin = 0; u.zone = zone;
      if (zone === 'head') {   // down where he stood, one of three ways
        const hf = Math.random();
        if (hf < .4) { u.kneel = .12; u.dkR = 9; }   // his knees go, then he folds either way
        else if (hf < .7) { u.kneel = 0; u.fdir = behind ? 1 : -1; }   // snapped back: stiff, straight over away from the round
        else { u.kneel = .3; u.dkR = 4; u.twist = (Math.random() < .5 ? -1 : 1) * 4.5; }   // spun half round by the round, then down
        if (Math.random() < .35) { u.head = false; spawnGibs(u, kx * .35, 2.5, kz * .35, 1, ['head']); bleed(u.x, u.y + 1.35, u.z, 8, kx, 2, kz, .5); sample('flesh', .45, pos, .04, 1.1, 40); }
        else bleed(u.x, u.y + 1.45, u.z, 4, kx, 1, kz, .4);
      } else if (zone === 'chest') {   // knocked a step back along the round's line, onto his back (onto his face if shot from behind)
        u.fx = dx * 2.8; u.fz = dz * 2.8; u.fy = 1.6; u.fdir = behind ? 1 : -1;
        bleed(u.x, u.y + 1.1, u.z, 5, kx, ky, kz, .45);
      } else {   // the legs: down onto his knees, a moment there, then forward onto his face
        u.kneel = .55; u.dkR = 4.5; u.fdir = 1;
        bleed(u.x, u.y + .5, u.z, 4, kx, .5, kz, .35);
      }
      if (u.head !== false) { u.armed = false; spawnGibs(u, dx * 2, 1.5, dz * 2, .7, ['gun']); }   // his rifle falls from his hands
    } else {
      if (why === 'blast') u.wx = u.fdir * (2.5 + sev * 9);   // a near miss still sends him head over heels
      bleed(u.x, u.y + 1.1, u.z, why === 'shot' ? 3 : 6, kx, ky, kz, .4);
      if (why === 'debris') sample('flesh', .25, pos, .03, 1, 80);
    }
    for (let k = 0; k < 3; k++) { C1.setHex(k ? P.uni : P.top); emit(u.x, u.y + 1, u.z, kx * .3 + (Math.random() - .5) * 2, 2 + Math.random() * 2, kz * .3 + (Math.random() - .5) * 2, C1.r, C1.g, C1.b, .25, false); }
    return;
  }
  // a vehicle or gun goes up
  feed(`${TEAMS[u.team].name} ${u.mount != null ? 'bunker turret' : FNAME[u.type]} destroyed`, u.team);
  const x = u.x, y = u.y, z = u.z;
  burst(x, y + 1.2, z, 1.8); puff(x, y + 1, z, 14, 2.5, 3); if (u.mount == null) fires.push([x, y + 1, z, 30 + Math.random() * 20, u.kind === 'tank' ? 1.4 : .9]);
  if (!sample('blast', 1, { x, y, z }, .01, .8)) boom(.9, 700, 2, { x, y, z }, .01);
  shake(.5); hotspot(x, z, 4);
  damageSphere(x, y + .8, z, 1.4, 120, 0, 0, 0, 1.2, true);
  if (u.V) { const k = vehicles.indexOf(u.V); if (k >= 0) vehicles.splice(k, 1); }
  const dark = c => c.traverse(m => { if (m.isMesh) { m.material = WRECK; } });
  if (u.mount != null) {
    voxBurst(u.model.g, 6, 5, .16);
    scene.remove(u.model.g);
  } else if (u.kind === 'tank') {   // the turret is thrown, the hull becomes a burnt-out shell of steel blocks that can be shot apart
    const T = u.model.turret, wp = new THREE.Vector3(); T.getWorldPosition(wp);
    u.model.g.remove(T); T.position.copy(wp); T.rotation.set(0, u.aim, 0); scene.add(T); dark(T);
    u.turretLoose = T; u.tv = [(Math.random() - .5) * 4, 9 + Math.random() * 4, (Math.random() - .5) * 4]; u.tw = [(Math.random() - .5) * 6, (Math.random() - .5) * 6];
    stampWreck(u); scene.remove(u.model.g);
  } else { dark(u.model.g); for (const c of u.model.crew) { c.rotation.x = -Math.PI / 2; c.position.y = .15; } u.model.pivot.rotation.x = .3; }
  navAround(x, z, 3.5);
}
const WRECK = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x2e2b28, roughness: 1 });

function stampWreck(u) {   // the hull's box, turned to its heading, written into the grid as charred steel
  const c = Math.cos(u.h), s = Math.sin(u.h), x0 = Math.floor((u.x - 2.2) / VS), x1 = Math.ceil((u.x + 2.2) / VS), z0 = Math.floor((u.z - 2.2) / VS), z1 = Math.ceil((u.z + 2.2) / VS), yb = Math.max(0, Math.round(u.y / VS));
  for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) {
    if (gx < 2 || gz < 2 || gx >= W.NX - 2 || gz >= W.NZ - 2) continue;
    const px = (gx + .5) * VS - u.x, pz = (gz + .5) * VS - u.z, lx = px * c - pz * s, lz = px * s + pz * c;
    if (Math.abs(lx) > 1.12 || Math.abs(lz) > 1.6) continue;
    const top = Math.abs(lx) > .92 ? 3 : 5;
    for (let y = yb; y < yb + top; y++) {
      const i = idx(gx, y, gz); if (W.mat[i]) continue;
      const v = .05 + .06 * hash3(gx, y, gz), r = Math.abs(lx) > .92 ? .025 : v * 1.2;
      addVox(i, STEEL, 45, r, r * .95, r * .9);
    }
  }
}

function feed(s, t) { stats.feed.push({ s, t, at: clock }); if (stats.feed.length > 6) stats.feed.shift(); }

// ───────────────────────── one step of the battle
let fieldT = 0, fieldSide = 0; const screen = [0, 0];
export function stepBattle(dt) {
  clock += dt;
  stepPlans(dt, units, clock);
  stepTactics(dt, units);
  if ((fieldT -= dt) <= 0) {   // re-plan each side's routes in turn
    fieldT = .35; const t = fieldSide, src = [], heights = [], held = new Set();
    for (const e of units) if (e.alive && e.team !== t) {
      heights[src.length/2]=e.y; src.push(e.x, e.z);
      const i = siteAt(e.x, e.z), s = sites[i]; if (!s || s.dead || held.has(i)) continue;
      held.add(i);   // a man in a building is reached at its doors: from just outside them, never in the doorway
      for (const k of s.doors) for (const n of [k - 1, k + 1, k - NC, k + NC]) if (!door[n] && !s.cells.includes(n) && canWalk(n % NC + .5, (n / NC | 0) + .5)) src.push(n % NC + .5, (n / NC | 0) + .5);
    }
    buildField(t, src, heights); fieldSide ^= 1;
  }
  screen[0] = screen[1] = 0; for (const u of units) if (u.alive && u.kind !== 'gun') screen[u.team]++;
  for (const u of units) if (u.alive) {
    u.stepX = u.x; u.stepZ = u.z;
    stepUnit(u, dt);
  }
  separate(dt);
  for (const u of units) if (u.alive && u.kind === 'inf') {
    const x = u.stepX, z = u.stepZ;
    // Drive the gait from actual travel, including shuffling to a window. A blocked step plants the feet.
    const moved = Math.hypot(u.x - x, u.z - z);
    u.walkT += Math.min(moved, 4 * dt) * 2.2;
    if (moved < .15 * dt) u.moving = Math.max(0, u.moving - dt * 10);
  }
  stepShots(dt); stepNades(dt);
  for (let i = fuelQ.length - 1; i >= 0; i--) { const f = fuelQ[i]; if ((f.t -= dt) <= 0) { fuelQ.splice(i, 1); blast(f.x, f.y, f.z, WPN.shell, -1, null); burst(f.x, f.y + .5, f.z, 2.4); } }
}

// cover: when he is fighting, or being shot at, a man goes to ground behind the nearest cover that faces his enemy.
// Not while his squad is pushing along its route. He keeps it while the enemy is that way, for a while after he loses sight.
// Pinned, he runs for the best cover within 8 m of where the fire is coming from (on a march too), and with none he
// falls back 5 m at a time, away from it. Men at windows step back from them instead (stepUnit).
const dropCover = u => { releaseCell(u); u.cv = null; u.inCover = false; u.cvFoe = null; };
// a window's hiding place: 0.8 m back into the room and 1 m along the wall, to whichever side is still indoors
function backSpot(u, q) {
  if (q.back) return q.back;
  const s = sites[siteAt(q.x, q.z)], inS = (x, z) => s && s.cells.includes(cellOf(x, z)) && canWalk(x, z);
  const bx = q.x - q.dx * .8, bz = q.z - q.dz * .8, ax = q.dz, az = q.dx;   // along the wall
  for (const k of [1, -1, .5, -.5, 0]) { const x = bx + ax * k, z = bz + az * k; if (inS(x, z) || k === 0) return (q.back = [x, z]); }
}
function threatOf(u) {
  if (u.supFrom) return u.supFrom;
  const e = u.tgt || (u.cvFoe && u.cvFoe.alive ? u.cvFoe : null); return e ? { x: e.x, z: e.z } : null;
}
function thinkCover(u) {
  const e = u.tgt, pm = planOf(u)?.mode, pushing = pm === 'move' || pm === 'occupy' || pm === 'breach';
  if (u.slot || pushing && (!u.pinned || entering(u)) || u.goal) { if (u.cv) dropCover(u); return; }
  if (!u.pinned) u.supFrom = null;
  if (u.cv) {   // he holds it while the enemy he took it against is alive and near, even when the hedge hides him for a moment
    const f = u.pinned ? threatOf(u) : e || (u.cvFoe && u.cvFoe.alive && Math.hypot(u.cvFoe.x - u.x, u.cvFoe.z - u.z) < u.T.range + 15 ? u.cvFoe : null);   // out to where he fell back to
    const k = f ? coverAt(u.cv.x, u.cv.z, f.x, f.z) : { shield: 0, over: false };
    if (u.cv.fall) { if (!u.pinned || Math.hypot(u.cv.x - u.x, u.cv.z - u.z) < .5) dropCover(u); else return; }   // fell back that far: look again
    else if (!canWalk(u.cv.x, u.cv.z) || k.shield < .25 || !u.pinned && !k.over) dropCover(u);
    else { if (e && !u.pinned) u.cvFoe = e; Object.assign(u.cv, k); return; }
  }
  if (u.pinned) {
    const f = threatOf(u); if (!f) return;
    if (coverAt(u.x, u.z, f.x, f.z).shield >= .5) return;   // where he lies hides half of him or more: he stays down there
    const c = findCover(u, f.x, f.z, 8, true);
    if (c) { claimCell(u, c.x, c.z); u.cv = { ...c, ...poseFor() }; u.cvFoe = e; return; }
    if (pm === 'hold') return;   // stay near the rally point even under pressure
    const l = Math.hypot(u.x - f.x, u.z - f.z) || 1;   // nothing near: back, away from the fire
    for (const s of [5, 4, 3, 2]) { const x = u.x + (u.x - f.x) / l * s, z = u.z + (u.z - f.z) / l * s; if (directWalk(u.x, u.z, x, z)) { u.cv = { x, z, shield: 0, over: true, fall: true, ...poseFor() }; return; } }
    return;
  }
  if (!pm && (actOf(u.grp) === 'fallBack' || actOf(u.grp) === 'stay' && squadOf(u.grp)?.retreated)) {   // fallen back with his squad: the best cover near where he stopped, against them
    const c = nearestContact(u.grp, u.x, u.z, 30) || squadOf(u.grp)?.last, k = c && findCover(u, c.x, c.z, 8, true);
    if (k) { claimCell(u, k.x, k.z); u.cv = { ...k, ...poseFor() }; u.cvFoe = c.e; }
    return;
  }
  // The moving half follows its squad instead of picking a competing wall destination.
  if (!pm && manGoal(u)) return;
  if (!e || !u.los && u.dmgT <= 0) return;
  if (Math.hypot(e.x - u.x, e.z - u.z) > u.T.range && u.dmgT <= 0) return;
  const c = findCover(u, e.x, e.z); if (!c) return;
  claimCell(u, c.x, c.z); u.cv = { ...c, ...poseFor() }; u.cvFoe = e;
}
export const __test = { clock: () => clock, suppress: (u, a, src) => suppress(u, a, src), move: (u, dt, e) => moveUnit(u, dt, e), los: (a, b) => los(a, b), sees: (a, b, y) => sees(a, b, y), fire: (...a) => fire(...a), stepShots: dt => stepShots(dt), midH: u => midH(u), kill: u => kill(u, 0, 1, 0), gibs: () => gibs, launchRound, pose: u => pose(u,new THREE.Matrix4()), ends: () => ends };

// a friend in the way: hold fire (the turn comes back next frame)
const blocked = (u, ox, oy, oz, e) => friendInLine(units, u, ox, oy, oz, e.x, e.y + aimY(u, e), e.z);
// a rifleman's round at e, d m off: aimed and steady at 20 m and beyond, quicker and looser inside 12 m
function rifleShot(u, e, d, spread) {
  const quick = d <= 12 ? 1 : d >= 20 ? 0 : (20 - d) / 8;
  roundAt(u, e.x, e.y + aimY(u, e), e.z, aimSpread(u, (.028 + d * .0006) * spread * (1 + quick * .6)), 1 + Math.random() * .25 - quick * .7);
}
// a round into the spot c where an enemy was last seen, to keep his head down: slower, and not aimed at anyone
function spotShot(u, c) { roundAt(u, c.x, groundAt(c.x, c.z) + 1, c.z, aimSpread(u, .06), 1.35 + Math.random() * .4); }
// one round from u's rifle at (x, y, z); the next comes after rof x pace, or once the clip of 8 is out, after a reload
// of 2.05-2.4 s. Every 4th round is a tracer
function roundAt(u, x, y, z, spread, pace) {
  if (!launchRound(u, 'bullet', x,y,z,spread)) return;
  u.cd = u.T.rof * pace * .4;   // brisker volleys, same reload break
  if ((u.mag = (u.mag ?? 8) - 1) <= 0) { u.mag = 8; u.cd = 2.05 + Math.random() * .35; }
  shots.at(-1).tracer = (u.rounds = (u.rounds || 0) + 1) % 4 === 0;
}
function sniperShot(u, e, d) {
  if (!launchRound(u,'snipe',e.x,e.y+aimY(u,e),e.z,aimSpread(u,.004+d*.00005)*(u.blindF ? 3 : 1))) return;
  u.cd = u.T.rof * (.85 + Math.random() * .3);
}

// Derive both the rendered pose and the start of the trace from one sampled direction.
function launchRound(u,kind,x,y,z,spread) {
  const long = kind === 'snipe', forward = (long ? 15 : 10)*SS;
  const pivot = (long ? 18.5 : 18)*SS;
  const py = u.y + pivot - (u.duck || 0) + Math.abs(Math.sin(u.walkT*2.6))*.045*u.moving;
  if (friendInLine(units,u,u.x,py,u.z,x,y,z)) return false;
  fire(kind,u.team,u.x,py,u.z,x,y,z,spread,u);
  const s = shots.at(-1);
  u.fireYaw = Math.atan2(s.vx,s.vz);
  u.firePitch = -Math.atan2(s.vy,Math.hypot(s.vx,s.vz));
  u.aimUntil = clock + .13; u.pivotY = pivot;
  const tip = muzzle.set(.5*SS,pivot,forward).applyMatrix4(pose(u,inverse));
  const delta = localB.copy(tip).sub(V1.set(u.x,py,u.z)), len = delta.length();
  delta.normalize();
  // If the held model clips a wall or a nearby opponent, resolve the short segment too.
  if (raycast(u.x,py,u.z,delta.x,delta.y,delta.z,len,200) < 0 && !unitHit(s,u.x,py,u.z,tip.x,tip.y,tip.z)) {
    s.x = tip.x; s.y = tip.y; s.z = tip.z;
  }
  fx(s.x,s.y,s.z,0,.2,0,long ? .5 : .35,.05,1,0);
  gunReport(s, long ? 'long' : 'rifle');
  return true;
}
const shotAt = (u, e, d, spread) => u.type === 'rocket' ? rocketShot(u, e) : u.type === 'sniper' ? sniperShot(u, e, d) : rifleShot(u, e, d, spread);
// where a shot at e goes in: a building to bring down (a post with a box) is hit at the point of its walls nearest the
// shooter, not through a doorway at its middle
const aimX = (u, e) => e.box ? Math.min(e.box[2] - 1.2, Math.max(e.box[0] + 1.2, u.x)) : e.x;   // 1.2 m in: a shot through
const aimZ = (u, e) => e.box ? Math.min(e.box[3] - 1.2, Math.max(e.box[1] + 1.2, u.z)) : e.z;   // a gap bursts inside
function rocketShot(u, e) {
  const T = u.T;
  const ox = u.x + Math.sin(u.h) * .4 + Math.cos(u.h) * .2, oz = u.z + Math.cos(u.h) * .4 - Math.sin(u.h) * .2, oy = u.y + 1.55;
  if (blocked(u, ox, oy, oz, e)) return;
  u.cd = T.rof * (.85 + Math.random() * .3); u.recoil = 1;
  fire('rocket', u.team, ox, oy, oz, aimX(u, e), e.y + midH(e) * .7, aimZ(u, e), .02 * u.vet.spread, u); if (e.box) shots.at(-1).site = e;
  fx(u.x - Math.sin(u.h) * .7, oy, u.z - Math.cos(u.h) * .7, -Math.sin(u.h) * 3, .3, -Math.cos(u.h) * 3, .9, .5, .5, .3);   // back-blast
  if (!sample('rocket', .45, { x: ox, y: oy, z: oz }, .02)) tone('sawtooth', 300, 90, .4, .2, { x: ox, y: oy, z: oz }, .02);
}

function stepEmplacement(u, dt, e, d, dx, dz) {
  // Scan while idle, then let the model drive each visible shot's start.
  const track = e && u.los && d <= u.T.range;
  const want = track ? Math.atan2(dx,dz) : u.h + .65 * Math.sin(clock*.8+u.mount);
  const pitch = track ? Math.atan2(e.y + aimY(u,e) - u.y - 1.2, d) : 0;
  u.aim += clampA(wrap(want-u.aim),dt*2.8);
  u.pitch += clampA(pitch-u.pitch,dt*1.6);
  if (!track || u.cd > 0 || Math.abs(wrap(want-u.aim)) > .07 || Math.abs(pitch-u.pitch) > .05) return;
  if (!los(u,e)) { u.los=false; u.think=0; return; }
  if (!u.mgN) u.mgN = 5 + Math.floor(Math.random()*4);
  u.cd = --u.mgN ? .115 : .7 + Math.random()*.45;
  u.recoil = 1;
  poseEmplacement(u,clock);
  const from = u.model.barrel.localToWorld(muzzle.set(0,0,2));
  fire('mg', u.team, from.x, from.y, from.z, e.x, e.y+aimY(u,e), e.z, .049, u);
  fx(from.x,from.y,from.z,0,.25,0,.46,.07,1,0);
  gunReport(from,'mg');
}
// A second squad on the move can briefly bring the waiting half along.
// Follow the same cached path as the first half, keeping the current spacing.
function initiativeGoal(u) {
  const s = squadOf(u.grp);
  if (!s || !(s.rallyUntil > clock) || !s.goal || !s.line || s.pinnedN * 2 >= s.n ||
      (s.act !== 'bound' && s.act !== 'press') || clock - (s.reached ?? -10) < .7 ||
      u.cv || u.pinned || u.leaving || u.gOff > clock) return null;
  const {x:sx, z:sz} = s.goal;
  const x = sx + (u.x - s.cx) * .65, z = sz + (u.z - s.cz) * .65;
  return canWalk(x,z) ? {x,z,sx,sz} : {x:sx,z:sz,sx,sz};
}

function stepUnit(u, dt) {
  if (u.mount != null && (u.checkRoof -= dt) <= 0) {
    u.checkRoof = .2;
    if (sites[u.mount]?.dead || !deckIntact(u) || !siteAlive(u.mount)) {
      kill(u,0,0,0,'debris'); return;
    }
  }
  if (!u.slot && u.kind==='inf' && u.y>1.3 && !u.falling && u.y-groundAt(u.x,u.z,u.y)>1.25) u.falling=.01;
  if (u.slot?.y && !supports(u.slot)) {
    u.slot.by = null; u.slot = u.slotQ = null; u.falling = .01;
  }
  if (u.falling) {
    u.moving = 0; u.displaced = true; u.falling += dt * 9.8;
    const floor = groundAt(u.x, u.z,u.y);
    u.y = Math.max(floor, u.y - u.falling * dt);
    if (u.y <= floor) {
      u.falling = 0;
      hurt(u, 45, 0, 0, 0, null, 'fall');
      if (u.alive) { u.cd = Math.max(1, u.cd); u.pinned = true; u.sup = 1; u.supT = 0; }
    }
    return;
  }
  const T = u.T;
  if (u.flinch > 0) u.flinch = Math.max(0, u.flinch - dt);
  u.cd -= (u.pinned ? dt * .5 : dt) * reloadRate(u); u.recoil = Math.max(0, u.recoil - dt * 3); if (u.dmgT > 0) u.dmgT -= dt;   // a pinned man reloads slowly
  if (u.kind === 'inf') {   // the meter drains once the fire has stopped for 1.5 s
    if ((u.supT += dt) > 1.5 && u.sup > 0) {
      const rallied = !planOf(u) && !u.slot && squadOf(u.grp)?.rallyUntil > clock;
      u.sup = Math.max(0, u.sup - (rallied ? .52 : .25) * dt);
    }
    stepDuck(u, dt);
    if (u.pinned && u.sup < .3) u.pinned = false;
  }
  if (u.flee && !u.slot?.y && runFrom(u, dt)) return;
  if ((u.think -= dt) <= 0 || (u.tgt && !u.tgt.alive)) { u.think = u.kind === 'inf' && !u.los && (u.dmgT > 0 || u.sup > 0 || u.lastMark) ? .14 + Math.random() * .1 : .3 + Math.random() * .25; acquire(u); if (u.kind === 'inf') thinkCover(u); }
  const e = u.tgt;
  const dx = e ? e.x - u.x : 0, dz = e ? e.z - u.z : 0, d = Math.hypot(dx, dz);
  if (u.mount != null) return stepEmplacement(u,dt,e,d,dx,dz);
  const inRange = e && d <= reachOf(u,e);
  let move = true;
  if (u.kind === 'inf') {
    if (u.cv) { u.inCover = Math.hypot(u.cv.x - u.x, u.cv.z - u.z) < .35; move = !u.inCover; }
    // Two squads can pick the same piece of cover. Stop advancing toward a nearby visible rival.
    if (u.cv && !u.inCover && e && u.los && d < 10 && actOf(u.grp) !== 'fallBack' &&
        (u.cv.x - u.x) * dx + (u.cv.z - u.z) * dz > 0) dropCover(u);
    const pm = planOf(u)?.mode, push = (pm === 'move' || pm === 'occupy' || pm === 'breach') && !u.slot && (!u.pinned || entering(u)), shoot = (!u.cv || u.inCover) && inRange && (u.los || u.blindF || u.type === 'rocket') && !(u.slot && u.pinned) && !u.planting, spr = u.blindF ? 3 : 1;
    // his squad's fire and movement (tactics.js): his own point to go to; pinned, only a falling-back squad moves
    const free = !pm || pm === 'hunt';   // the squad's own moves are for squads under no order (a held point stays held)
    const mg = free && !u.slot && !u.planting && (manGoal(u) || (!inRange && initiativeGoal(u))), go = mg && !(u.inCover && actOf(u.grp) === 'fallBack' && Math.hypot(mg.x - u.x, mg.z - u.z) < 3) && Math.hypot(mg.x - u.x, mg.z - u.z) > 1.2 && (!u.pinned || actOf(u.grp) === 'fallBack') && !(e && u.los && d < 12 && actOf(u.grp) !== 'fallBack');   // run into one close by: stop and fight him
    u.goal = go ? mg : null; if (go) goStuck(u, dt); else u.gpx = null;
    const bear = Math.atan2(dx, dz);
    if ((push || go) && u.type === 'rifle') {   // on the march: he fires as he walks, less steadily
      if (shoot && (u.los || u.blindF) && u.cd <= 0 && Math.abs(wrap(bear - u.h)) < 1.6) rifleShot(u, e, d, 2.2 * spr);
    } else if (push || go) {   // a rocket man, or a sniper, stops for a moment to fire, then goes on
      if (u.halt > 0) { u.halt -= dt; move = false; turnTo(u, bear, 9, dt); if (shoot && u.cd <= 0 && Math.abs(wrap(bear - u.h)) < .25) shotAt(u, e, d, spr); }
      else if (shoot && (u.los || u.blindF) && u.cd <= 0) { u.halt = .4; move = false; }
    }
    const act = actOf(u.grp);   // his squad is moving by halves, or round them: the rest wait where they are
    if (free && !go && !u.slot && act && act !== 'hold' && !(u.cv && !u.inCover)) { move = false; if (!shoot && u.tgt) turnTo(u, bear, 4, dt); }
    const sq = !push && !go && !u.slot && !shoot && !(u.cv && !u.inCover) ? squadOf(u.grp) : null, c = sq && sq.lineT < 6 && nearestContact(u.grp, u.x, u.z, 6);
    if (c && !(e && u.los) && (act === 'hold' || c.d < holdRange(u.type) + 6)) { move = false; turnTo(u, Math.atan2(c.x - u.x, c.z - u.z), 4, dt); }   // the man he was shooting dropped out of sight: hold, don't walk in (one he sees past his reach, he walks in on)
    if (c && !u.los && c.d <= T.range && (u.type === 'rifle' || u.type === 'engineer') && !u.pinned && u.cd <= 0 && Math.abs(wrap(Math.atan2(c.x - u.x, c.z - u.z) - u.h)) < .25) spotShot(u, c);   // and keep his head down
    if (u.slot && !u.slot.y) {   // pinned at his window he steps back and aside into the room, out of its line; then back to it
      const q = u.slot, sp = backSpot(u, q), tx = u.pinned ? sp[0] : q.x, tz = u.pinned ? sp[1] : q.z, l = Math.hypot(tx - u.x, tz - u.z);
      if (l > .02) { const st = Math.min(l, 2.6 * dt); u.x += (tx - u.x) / l * st; u.z += (tz - u.z) / l * st; u.moving = 1; }
    }
    if (push || go) {} else if (u.slot && !shoot) { move = false; turnTo(u, Math.atan2(u.slot.dx, u.slot.dz), 4, dt); }   // at his window, watching out of it
    else if (shoot) {
      move = false; turnTo(u, bear, 12, dt);
      if (u.cd <= 0 && Math.abs(wrap(bear - u.h)) < .25) shotAt(u, e, d, spr);
    }
  } else if (u.kind === 'tank') {
    const want = e ? Math.atan2(dx, dz) : u.h;
    u.aim += clampA(wrap(want - u.aim), 1.5 * dt);
    if (inRange && u.los && d < T.range * .75 && planOf(u)?.mode !== 'move' && planOf(u)?.mode !== 'occupy') move = false;   // on the march it fires on the move
    if (inRange && u.cd <= 0 && Math.abs(wrap(want - u.aim)) < .05) {
      u.cd = T.rof * (.85 + Math.random() * .3); u.recoil = 1;
      const ox = u.x + Math.sin(u.aim) * 3.2, oz = u.z + Math.cos(u.aim) * 3.2, oy = u.y + 1.22;
      fire('shell', u.team, ox, oy, oz, aimX(u, e), e.y + midH(e), aimZ(u, e), (u.los ? .008 : .02) * u.vet.spread, u); if (e.box) shots.at(-1).site = e;
      burst(ox, oy, oz, .35); puff(ox, oy, oz, 4, .8, 1.5); puff(u.x, u.y + .2, u.z, 5, 2.5, 1.8);
      if (!sample('boom2', .75, { x: ox, y: oy, z: oz }, .015, 1.25)) boom(.7, 1800, .6, { x: ox, y: oy, z: oz }, .015);
      hotspot(u.x, u.z, 1);
    }
    // the coaxial machine gun, in bursts, at infantry it can see
    if ((u.mgCd -= dt) <= 0 && e && e.kind === 'inf' && u.los && d < 30 && Math.abs(wrap(want - u.aim)) < .3) {
      if (u.mgN <= 0) { u.mgN = 6 + (Math.random() * 6 | 0); }
      u.mgN--; u.mgCd = u.mgN > 0 ? .11 : .9 + Math.random() * .6;
      const ox = u.x + Math.sin(u.aim) * 1.1 + Math.cos(u.aim) * .3, oz = u.z + Math.cos(u.aim) * 1.1 - Math.sin(u.aim) * .3, oy = u.y + 1.25;
      fire('mg', u.team, ox, oy, oz, e.x, e.y + midH(e), e.z, .05, u); fx(ox, oy, oz, 0, 0, 0, .25, .04, 1, 0);
      gunReport({x:ox,y:oy,z:oz}, 'mg');
    }
  } else {   // the howitzer: limbered up while its route leads on, otherwise it fires on whatever its side has seen
    if (planOf(u)?.mode === 'move') { if (u.pitch > .05) u.pitch -= dt * .3; }
    else if (e) {
      move = false; turnTo(u, Math.atan2(dx, dz), .9, dt);
      const T2 = Math.max(1.6, Math.min(4.2, d / 26)), el = Math.atan2(.5 * 9.81 * T2 * T2, d);
      u.pitch += (el - u.pitch) * Math.min(1, dt * 2);
      if (u.cd <= 0 && Math.abs(wrap(Math.atan2(dx, dz) - u.h)) < .06) {
        u.cd = T.rof * (.85 + Math.random() * .3); u.recoil = 1;
        const sc = (1.2 + d * .045) * u.vet.spread, a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * sc;
        const ca = Math.cos(u.pitch), ox = u.x + Math.sin(u.h) * 2.4 * ca, oz = u.z + Math.cos(u.h) * 2.4 * ca, oy = u.y + .72 + Math.sin(u.pitch) * 2.4;
        fire('arty', u.team, ox, oy, oz, e.x + Math.cos(a) * r, e.y, e.z + Math.sin(a) * r, 0, u);
        burst(ox, oy, oz, .5); puff(ox, oy, oz, 8, 1.4, 2.4); puff(u.x, u.y + .2, u.z, 6, 3, 2);
        if (!sample('blast', .7, { x: ox, y: oy, z: oz }, .012, 1.3)) boom(.8, 900, 1, { x: ox, y: oy, z: oz }, .012);
        hotspot(u.x, u.z, 1.5);
      }
    } else if (u.pitch > .05) u.pitch -= dt * .3;
    if (move && screen[u.team] && planOf(u)?.mode !== 'move') { flowDir(u.team, u.x, u.z, tmp,u.y); if (tmp.d < T.range * .55 && !(e && d < T.min)) move = false; }   // guns stay back behind a screen of troops; alone, they go looking
  }
  if (u.pinned && !entering(u) && !u.goal && !(u.cv && !u.inCover && Math.hypot(u.cv.x - u.x, u.cv.z - u.z) < 9.5)) move = false;   // pinned: he goes nowhere but to cover, running (or back with his squad)
  if (move) moveUnit(u, dt, e); else {
    const waiting = u.kind === 'inf' && (actOf(u.grp) === 'bound' || actOf(u.grp) === 'press');
    u.moving = Math.max(0, u.moving - dt * (waiting ? 10 : 4));
  }
  // tanks run down enemy infantry in their way
  if (u.kind === 'tank' && u.moving > .3) for (const o of units) if (o.alive && o.kind === 'inf' && o.team !== u.team && Math.hypot(o.x - u.x, o.z - u.z) < 1.5) kill(o, Math.sin(u.h) * 4, 2, Math.cos(u.h) * 4, 'crush');
}

// a sniper with no orders picks a perch within 10 m: cover toward the enemy's side and the clearest view of it. He
// stays there until nothing has been in sight for 40 s, then goes looking like anyone else.
function perchDir(u, dt, out) {
  if (u.perch === undefined) u.perch = pickPerch(u);
  if (!u.perch) return false;
  if (u.tgt) u.perchIdle = 0; else if ((u.perchIdle = (u.perchIdle || 0) + dt) > 40) { u.perch = null; return false; }
  const dx = u.perch.x - u.x, dz = u.perch.z - u.z, l = Math.hypot(dx, dz);
  if (l < .3) { out.x = out.z = 0; return true; }
  if (!canWalk(u.perch.x, u.perch.z)) { u.perch = undefined; return false; }   // rubble on it: pick another
  out.x = dx / l; out.z = dz / l; return true;
}
function pickPerch(u) {
  const Z = ZONES[1 - u.team], tx = (Z[0] + Z[1]) / 2, tz = (ZZ[0] + ZZ[1]) / 2;
  let best = { x: u.x, z: u.z }, bs = -1, bd = 0;
  for (let dz = -10; dz <= 10; dz++) for (let dx = -10; dx <= 10; dx++) {
    const x = Math.floor(u.x) + dx + .5, z = Math.floor(u.z) + dz + .5, d = Math.hypot(x - u.x, z - u.z);
    if (d > 10 || !canWalk(x, z) || units.some(o => o !== u && o.perch && Math.hypot(o.perch.x - x, o.perch.z - z) < 1)) continue;
    if (coverToward(x, z, tx, tz) < .5) continue;
    const g = groundAt(x, z) + 1.1, h0 = Math.atan2(tx - x, tz - z); let s = 0;
    for (let k = -2; k <= 2; k++) { const h = h0 + k * .17, vx = Math.sin(h), vz = Math.cos(h); const r = raycast(x + vx * 1.3, g, z + vz * 1.3, vx, 0, vz, 40, 900, GLASS); if (r < 0) s++; }   // over the cover, toward them
    if (s > bs || s === bs && d < bd) { bs = s; bd = d; best = { x, z }; }
  }
  return best;
}

// a grenade near him: away from it at a sprint, round what is in the way, until 7 m off or it has gone off. Not into
// the enemy: with one in front and the grenade behind him he breaks off to the side
function runFrom(u, dt) {
  const g = u.flee; if (!nades.includes(g)) { u.flee = null; return false; }
  let dx = u.x - g.x, dz = u.z - g.z, l = Math.hypot(dx, dz); if (l > 7) { u.flee = null; return false; }
  if ((u.fleeT -= dt) > 0) return false;   // he hasn't seen it yet
  if (u.cv) dropCover(u); u.goal = null;
  if (l < .1) { dx = Math.sin(u.h); dz = Math.cos(u.h); l = 1; }
  dx /= l; dz /= l;
  const f = u.tgt && u.tgt.alive ? u.tgt : nearestContact(u.grp, u.x, u.z, 8), fl = f ? Math.hypot(f.x - u.x, f.z - u.z) : 99;
  const qx = fl < 25 ? (f.x - u.x) / fl : 0, qz = fl < 25 ? (f.z - u.z) / fl : 0, st = 3.6 * dt;
  let best = null, bs = -9;
  for (const a of [0, .5, -.5, 1, -1, 1.5, -1.5, 2, -2]) {   // away, or as near away as the ground lets him, and not at the enemy
    const c = Math.cos(a), s = Math.sin(a), vx = dx * c - dz * s, vz = dx * s + dz * c;
    const sc = c - 1.2 * Math.max(0, vx * qx + vz * qz) + (a === u.fleeA ? .15 : 0);   // (a little stickiness: no dithering)
    if (sc > bs && walkable(u, u.x + vx * st, u.z + vz * st)) { bs = sc; best = [a, vx, vz]; }
  }
  if (best) { const [a, vx, vz] = best; u.fleeA = a; turnTo(u, Math.atan2(vx, vz), 14, dt); u.x += vx * st; u.z += vz * st; u.moving = 1; }
  return true;
}

function moveUnit(u, dt, e) {
  const T = u.T;
  if (u.cv && !u.inCover) { const l = Math.hypot(u.cv.x - u.x, u.cv.z - u.z) || 1; tmp.x = (u.cv.x - u.x) / l; tmp.z = (u.cv.z - u.z) / l; if (l < .25) { u.x = u.cv.x; u.z = u.cv.z; } }   // to his cover, straight
  else if (u.goal) {   // to his point in his squad's move: by the way to the squad's point, then straight to his own
    const g = u.goal, l = Math.hypot(g.x - u.x, g.z - u.z);
    const offset = Math.hypot(g.x - g.sx, g.z - g.sz);
    if (l > 3 && Math.hypot(g.sx - u.x, g.sz - u.z) > offset + 1) goTo(u, g.sx, g.sz, tmp);
    else { tmp.x = (g.x - u.x) / l; tmp.z = (g.z - u.z) / l; }
  }
  else if (routeDir(u, tmp)) { if (!tmp.x && !tmp.z) { u.moving = Math.max(0, u.moving - dt * 4); return; } }   // on his squad's route, or waiting for it
  else if (u.type === 'sniper' && perchDir(u, dt, tmp)) { if (!tmp.x && !tmp.z) { u.moving = Math.max(0, u.moving - dt * 4); return; } }   // to his perch, or on it
  else if (u.kind === 'inf' && leaveDir(u, tmp)) {}   // called out of a building: out by its door first
  else {
    flowDir(u.team, u.x, u.z, tmp,u.y);
    const s = u.kind === 'inf' && squadOf(u.grp);   // strung out more than 6 m from the squad's middle: close up as he goes
    if (s && s.n > 1) { const ox = s.cx - u.x, oz = s.cz - u.z, l = Math.hypot(ox, oz); if (l > 6) { tmp.x += ox / l; tmp.z += oz / l; const m = Math.hypot(tmp.x, tmp.z) || 1; tmp.x /= m; tmp.z /= m; } }
  }
  let dx = tmp.x, dz = tmp.z;
  if (!dx && !dz) {   // no route: walk straight at the enemy, or hold
    if (!e) { u.moving = Math.max(0, u.moving - dt * 4); return; }
    const l = Math.hypot(e.x - u.x, e.z - u.z) || 1; dx = (e.x - u.x) / l; dz = (e.z - u.z) / l;
  }
  const want = Math.atan2(dx, dz), rate = u.kind === 'inf' ? 8 : u.kind === 'tank' ? 1.5 : .9;
  const off = turnTo(u, want, rate, dt);
  let sp = T.speed * (u.kind === 'inf' ? (u.pinned ? (entering(u) ? 1 : u.cv && !u.inCover || u.goal ? 1.15 : .35) : 1) : Math.max(0, 1 - Math.abs(off) * 1.3)) * (1 - (u.kind === 'inf' ? .3 : .5) * rough[cellOf(u.x, u.z)]);   // churned ground is slow going
  u.moving += (Math.min(1, sp / T.speed) - u.moving) * Math.min(1, dt * 6);
  if (sp <= 0) return;
  // In tight rooms follow the available step while the body finishes turning.
  const inside = u.kind === 'inf' && (u.y>1 || u.leaving || entering(u) || planOf(u)?.mode === 'hold' || u.slotQ);
  const hx = inside ? dx : Math.sin(u.h), hz = inside ? dz : Math.cos(u.h);
  let nx = u.x + hx * sp * dt, nz = u.z + hz * sp * dt;
  if (u.kind === 'tank' || u.kind === 'gun') {   // heavy things push through what is in front of them, and move up only once it has gone
    const tank = u.kind === 'tank', hl = tank ? 1.6 : .9, hw = tank ? 1.2 : .9, bx = u.x + hx * (hl + .5), bz = u.z + hz * (hl + .5);
    if (groundAt(nx,nz,u.y)>u.y+1.1) { u.moving=0; return; }
    if (faceBlocked(u, hx, hz, hl + .25, hw, tank ? 1.5 : 1)) {   // the whole front face, not just its middle: a hole narrower than the hull is still wall
      u.stuck += dt; nx = u.x; nz = u.z;
      if ((u.burst -= dt) <= 0) {   // claw out a hole the width and height of the hull
        u.burst = .3;
        for (const b of [-hw * .65, 0, hw * .65]) for (const y of [.55, 1.25]) damageSphere(bx + hz * b, u.y + y, bz - hx * b, .95, tank ? 120 : 45, hx, 0, hz, .8, true);
        navAround(bx, bz, 2);
      }
      if (u.kind === 'tank' && u.stuck > 2.2 && u.cd <= 0 && Math.abs(wrap(u.aim - u.h)) < .1) {   // blast a way through
        u.cd = T.rof; u.recoil = 1; u.stuck = 0;
        blast(bx + hx * .6, u.y + .9, bz + hz * .6, WPN.shell, u.team, u); burst(u.x + hx * 3.2, u.y + 1.22, u.z + hz * 3.2, .35);
      } else if (u.kind === 'tank' && u.stuck > 1.5) u.aim += clampA(wrap(u.h - u.aim), 1.5 * dt);
    } else u.stuck = Math.max(0, u.stuck - dt);
    if (u.kind === 'tank' && Math.random() < dt * 6) puff(u.x - hx * 1.8, u.y + .15, u.z - hz * 1.8, 1, .8, 1.2);
  } else {
    const ok = (x, z) => walkable(u, x, z);
    if (!ok(nx, nz) && (ok(u.x, u.z) || groundAt(nx,nz,u.y)>u.y+1)) {   // slide along walls
      if (ok(nx, u.z)) nz = u.z; else if (ok(u.x, nz)) nx = u.x; else { nx = u.x; nz = u.z; }
    }
  }
  u.x = Math.max(.6, Math.min(GRID * VS - .6, nx)); u.z = Math.max(.6, Math.min(GRID * VS - .6, nz));
  const gy = groundAt(u.x, u.z,u.y); u.y += (gy - u.y) * Math.min(1, dt * 10);
}

function faceBlocked(u, hx, hz, d, hw, top) {   // blocks in a vehicle's way: across its full width, from the ground to its top, d m ahead
  let n = 0;
  for (let b = -hw; b <= hw + 1e-6; b += hw / 3) for (let y = .35; y <= top; y += .45) if (solidW(u.x + hx * d + hz * b, u.y + y, u.z + hz * d - hx * b) && ++n > 1) return true;   // one stray block is not a wall
  return false;
}

const open = u => { const m = planOf(u)?.mode; return m !== 'hold' && m !== 'occupy' && m !== 'breach' && !sites[siteAt(u.x, u.z)]; };   // not through doors or indoors
// Bucket live actors once per tick. The 8 m bins leave room for local
// separation corrections around the 5 m interaction radius.
const stride=Math.ceil(NC/8)+2, bins=new Int32Array(stride*stride);
let link=new Int32Array(512);
const binOf=u=>1+Math.floor(u.x/8)+(1+Math.floor(u.z/8))*stride;
const offsets=[-stride-1,-stride,-stride+1,-1,0,1,stride-1,stride,stride+1];
function separate(dt) {
  const n = units.length, spatial=n>=140;
  if(spatial){
    bins.fill(-1);
    if(link.length<n) link=new Int32Array(n*2);
    for(let i=n-1;i>=0;i--) if(units[i].alive){
      const k=binOf(units[i]); link[i]=bins[k]; bins[k]=i;
    }
  }
  for (let i = 0; i < n; i++) {
    const a = units[i]; if (!a.alive) continue;
    const k=spatial?binOf(a):0;
    for(let m=0;m<(spatial?9:1);m++){
    for (let j=spatial?bins[k+offsets[m]]:i+1; j>=0 && j<n; j=spatial?link[j]:j+1) {
      if(j<=i) continue;
      const b = units[j]; if (!b.alive) continue;
      const dx = b.x - a.x;
      if (dx <= -5 || dx >= 5) continue;
      const dz = b.z - a.z, d2 = dx * dx + dz * dz;
      // Even two tanks cannot touch at five metres. Skip formation and site
      // checks for distant pairs without changing the order of collision responses.
      if (d2 >= 25 || Math.abs(a.y - b.y) > 2) continue;
      if (a.kind === 'inf' && b.kind === 'inf') {
        // Reuse the already filtered collision pairs. Momentum only spreads
        // between free, nearby field squads and cannot cross a solid wall.
        if (a.team === b.team && a.grp !== b.grp && !a.slot && !b.slot &&
            (a.moving > .35 || b.moving > .35) && !planOf(a) && !planOf(b)) {
          const sa = squadOf(a.grp), sb = squadOf(b.grp);
          if (sa && sb && (!(sa.rallyUntil > clock+.4) || !(sb.rallyUntil > clock+.4)) &&
              directWalk(a.x,a.z,b.x,b.z)) sa.rallyUntil = sb.rallyUntil = clock + 1;
        }
        if (d2 >= 4) continue;
      }
      const mates = a.grp === b.grp && a.kind === 'inf' && b.kind === 'inf' && (a.moving > .3 || b.moving > .3) && !a.slot && !b.slot && !a.inCover && !b.inCover && open(a) && open(b);
      const R = mates ? 2 : a.T.r + b.T.r + .25;   // on the move a squad keeps two metres between its men: one grenade, one man
      if (d2 >= R * R || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), push = (R - d) * Math.min(1, dt * (mates && d > .95 ? (a.moving > .5 && b.moving > .5 ? 3 : 1.5) : 8)), wa = a.kind === 'inf' ? (b.kind === 'inf' ? .5 : .95) : (b.kind === 'inf' ? .05 : .5), wb = 1 - wa;
      const nx = dx / d * push, nz = dz / d * push;
      if (a.mount != null || a.slot || a.kind === 'inf' && !walkable(a, a.x - nx * wa, a.z - nz * wa)) {} else { a.x -= nx * wa; a.z -= nz * wa; }   // a man at his window stays put
      if (b.mount != null || b.slot || b.kind === 'inf' && !walkable(b, b.x + nx * wb, b.z + nz * wb)) {} else { b.x += nx * wb; b.z += nz * wb; }
    }
    }
  }
}

const wrap = a => a - Math.round(a / 6.2832) * 6.2832;
const clampA = (a, m) => a > m ? m : a < -m ? -m : a;
function turnTo(u, want, rate, dt) { const d = wrap(want - u.h); u.h += clampA(d, rate * dt); if (u.kind !== 'tank') u.aim = u.h; return wrap(want - u.h); }

// ───────────────────────── gore: a soldier's own blocks, thrown loose, tumbling, bleeding and settling where they land
const gibs = [], gibIM = new Map(), MAXG = 1400, GIBCAP = 320, BLOOD = [0x8a0f0c, 0x6a0808, 0xa3170f];
const LX = new THREE.Vector3(), UP = new THREE.Vector3();
function gibMesh(key, geo) {
  let m = gibIM.get(key);
  if (!m) { m = new THREE.InstancedMesh(geo, VOXM, GIBCAP); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.visible = false; scene.add(m); gibIM.set(key, m); if (!geo.boundingBox) geo.computeBoundingBox(); }
  return m;
}
function spawnGibs(u, kx, ky, kz, spd, names) {
  const parts = gibParts(u.team, u.type), c = Math.cos(u.h), s = Math.sin(u.h);
  for (const n of names) {
    if (!n) continue;
    const leg = n[0] === 'l' && n[1] === 'e', p = parts[leg ? 'leg' : n], px = leg ? (n === 'legL' ? -.105 : .105) : p[1], py = p[2], pz = p[3];
    const ox = px * c + pz * s, oz = -px * s + pz * c, oy = py - 1, R = () => Math.random() - .5;   // offset from his middle, which way the part flies out
    if (gibs.length >= MAXG) gibs.shift();
    gibs.push({
      key: u.team + u.type + (leg ? 'leg' : n), geo: p[0], team: u.team, r: p[4], t: 0, rest: false, splat: false, drip: 1.2 + Math.random(),
      x: u.x + ox, y: u.y + py, z: u.z + oz,
      vx: (kx * (.25 + Math.random() * .35) + ox * 7 + R() * 2.5) * spd, vy: (ky * (.45 + Math.random() * .45) + oy * 4 + 2 + Math.random() * 3) * spd, vz: (kz * (.25 + Math.random() * .35) + oz * 7 + R() * 2.5) * spd,
      q: new THREE.Quaternion().setFromAxisAngle(YAX, u.h), ax: (R() * 22 + (Math.random() < .5 ? -6 : 6)) * Math.max(.6, spd), ay: R() * 14 * spd, az: (R() * 22 + (Math.random() < .5 ? -6 : 6)) * Math.max(.6, spd),
    });
    gibMesh(u.team + u.type + (leg ? 'leg' : n), p[0]);
  }
}
function bleed(x, y, z, n, kx, ky, kz, spd) {
  for (let k = 0; k < n; k++) {
    C1.setHex(BLOOD[k % 3]);
    emit(x + (Math.random() - .5) * .3, y + (Math.random() - .5) * .4, z + (Math.random() - .5) * .3, (kx * .35 + (Math.random() - .5) * 5) * spd, (1.5 + Math.random() * 4 + ky * .25) * spd, (kz * .35 + (Math.random() - .5) * 5) * spd, C1.r, C1.g, C1.b, .18 + Math.random() * .2, false);
  }
}
function settle(b) {   // come to rest on whichever face is most nearly down, and never on end
  const bb = b.geo.boundingBox, E = [0, 1, 2].map(a => bb.max.getComponent(a) - bb.min.getComponent(a)), long = E.indexOf(Math.max(...E)); let best = -1, ax = 0, sg = 1;
  for (let a = 0; a < 3; a++) {
    if (a === long) continue;
    LX.set(a === 0 ? 1 : 0, a === 1 ? 1 : 0, a === 2 ? 1 : 0).applyQuaternion(b.q);
    const sc = Math.abs(LX.y) / (E[a] || 1);
    if (sc > best) { best = sc; ax = a; sg = LX.y >= 0 ? 1 : -1; UP.copy(LX); }
  }
  Q.setFromUnitVectors(UP, V2.set(0, sg, 0)); b.q.premultiply(Q);
  b.h = sg > 0 ? -bb.min.getComponent(ax) : bb.max.getComponent(ax);
  b.y = groundAt(b.x, b.z) + b.h; b.rest = true;
}
function stepGibs(dt) {
  for (let i = gibs.length - 1; i >= 0; i--) {
    const b = gibs[i]; b.t += dt;
    if (b.t > 42) { b.y -= dt * .25; if (b.t > 45) { gibs.splice(i, 1); continue; } }
    if (b.rest) continue;
    b.vy -= 9.81 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    const w = Math.hypot(b.ax, b.ay, b.az); if (w > .01) { Q.setFromAxisAngle(V1.set(b.ax / w, b.ay / w, b.az / w), w * dt); b.q.premultiply(Q); }
    if (b.drip > 0) { b.drip -= dt; if (Math.random() < dt * 22) { C1.setHex(BLOOD[i % 3]); emit(b.x, b.y, b.z, b.vx * .2, b.vy * .2, b.vz * .2, C1.r, C1.g, C1.b, .14 + Math.random() * .1, false); } }
    const g = groundAt(b.x, b.z);
    if (b.y < g + b.r) {
      b.y = g + b.r;
      if (b.vy < -3 && !b.splat && b.drip > -1) { b.splat = true; blood(b.x, g, b.z, .25 + Math.random() * .25); }
      b.vy = -b.vy * .28; b.vx *= .5; b.vz *= .5; b.ax *= .45; b.ay *= .45; b.az *= .45;
      if (b.vy < 1.2 && b.vx * b.vx + b.vz * b.vz < .5) settle(b);
    }
    if (b.x < .3 || b.z < .3 || b.x > GRID * VS - .3 || b.z > GRID * VS - .3) gibs.splice(i, 1);
  }
}

// ───────────────────────── after physics: debris that hit a vehicle, the dead falling, everything drawn
export function afterPhysics(dt) {
  for (const V of vehicles) { if (V.hitT > 0) V.hitT -= dt; if (V.hp < 20) { const u = V.u; if (u.alive) hurt(u, (20 - V.hp) * 70, 0, 0, 0, null); V.hp = 20; } }
}

// The fallen lie where they fell for `life` seconds, then sink into the ground over the last 4. Past `cap` lying at once,
// the oldest go first: bodies share their instanced meshes with the living (MAXI each), so they must not crowd them out.
export const bodyRules = { life: 120, cap: 240 };
const lying = [];
export function stepDead(dt) {
  stepGibs(dt);
  const L = bodyRules.life; lying.length = 0;
  for (const u of units) if (!u.alive && u.kind === 'inf' && !u.gibbed && u.deadT < L - 4) lying.push(u);
  if (lying.length > bodyRules.cap) { lying.sort((a, b) => b.deadT - a.deadT); for (let k = lying.length - bodyRules.cap; k-- > 0;) lying[k].deadT = L - 4; }
  for (let i = units.length - 1; i >= 0; i--) {
    const u = units[i]; if (u.alive) continue;
    u.deadT += dt;
    if (u.kind === 'inf') {
      if (u.gibbed) { if (u.deadT > 44) units.splice(i, 1); continue; }
      const g = groundAt(u.x, u.z,u.y) + (u.piv ? .17 : 0);
      if (u.fy !== 0 || u.y > g + .01) {   // thrown by a blast, then lying where he lands
        u.fy -= 9.81 * dt; u.x += u.fx * dt; u.z += u.fz * dt; u.y += u.fy * dt; u.h += u.spin * dt; u.rx += u.wx * dt;
        if (u.legs < 3 && Math.random() < dt * 24) { C1.setHex(BLOOD[i % 3]); emit(u.x, u.y + (u.piv ? 0 : .7), u.z, u.fx * .2, u.fy * .2, u.fz * .2, C1.r, C1.g, C1.b, .15 + Math.random() * .1, false); }
        if (u.y <= g) {
          if (!u.landed) { u.landed = true; blood(u.x, g - (u.piv ? .17 : 0), u.z, u.legs < 3 || !u.head ? .55 + Math.random() * .3 : .3 + Math.random() * .2); if (u.fy < -5) puff(u.x, g + .1, u.z, 2, .4, .6); }
          u.y = g; u.fy = 0; u.fx *= .3; u.fz *= .3; u.spin = 0; u.wx = 0; if (Math.abs(u.fx) + Math.abs(u.fz) < .2) { u.fx = u.fz = 0; }
        }
      }
      if (u.kneel > 0) { u.kneel -= dt; u.dk = Math.min(1, (u.dk || 0) + dt * u.dkR); if (u.twist) u.h += u.twist * dt; }   // on his knees first (turning, if the round spun him)
      else if (!u.wx) {   // tip over, or finish the somersault, flat on his front or back
        if (u.rxT == null) u.rxT = u.rx === 0 ? u.fdir * Math.PI / 2 * .98 : Math.round((u.rx - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2;
        const d = u.rxT - u.rx; u.rx += Math.abs(d) < dt * 5 ? d : Math.sign(d) * dt * 5;
      }
      u.fall = Math.min(1, u.fall + dt * 3.2);
      if (u.deadT > L - 4) { u.y -= dt * .3; if (u.deadT > L) units.splice(i, 1); }
    } else if (u.turretLoose) {
      const T = u.turretLoose;
      if (u.tv) { u.tv[1] -= 9.81 * dt; T.position.x += u.tv[0] * dt; T.position.y += u.tv[1] * dt; T.position.z += u.tv[2] * dt; T.rotation.x += u.tw[0] * dt; T.rotation.z += u.tw[1] * dt;
        if (T.position.y < groundAt(T.position.x, T.position.z) + .3 && u.tv[1] < 0) { T.position.y = groundAt(T.position.x, T.position.z) + .3; u.tv = null; T.rotation.x = Math.round(T.rotation.x / Math.PI) * Math.PI; T.rotation.z = 0; puff(T.position.x, .4, T.position.z, 6, 1.5, 2); boom(.4, 400, .5, T.position, .02); } }
    }
  }
}

export function draw() {
  const cnt = {}, lc = [0, 0]; for (const k in bodyIM) cnt[k] = 0;
  let nr = 0, nb = 0, nc = 0, ns = 0; infList.length = 0; chevSeen.clear();
  const camQ = camera.quaternion;
  for (const u of units) {
    if (u.kind === 'inf') {
      if (u.gibbed) continue;
      const key = u.team + u.type + (u.head === false ? 'h' : u.armed === false ? 'd' : ''), im = bodyIM[key], k = cnt[key]++;
      if (k >= im.instanceMatrix.count) continue;
      const kneel = u.alive && u.planting ? .5 : 0;
      u.kn = !u.alive ? 0 : kneel ? (u.kn || 0) * .75 + .25 : (u.duck || 0) / .55;
      if (u.alive) pose(u,M1);
      const sw = u.alive ? Math.sin(u.walkT * 2.6) * .7 * u.moving * (1 - u.kn) + 1.1 * u.kn : fallPose(u,M1,M2);
      im.setMatrixAt(k, M1);
      for (let s = 0; s < 2; s++) {
        if (!u.alive && !(u.legs & (1 << s))) continue;
        M2.makeRotationX(s ? sw : -sw).setPosition(s ? .105 : -.105, 10 * SS, 0); M3.multiplyMatrices(M1, M2);
        legIM[u.team].setMatrixAt(lc[u.team]++, M3);
      }
      if (u.alive) { const o = infList.length * NS; nP[o] = u.x; nP[o + 1] = u.y; nP[o + 2] = u.z; infList.push(u); }
    } else if (u.mount != null) {
      if (u.alive) poseEmplacement(u,clock);
    } else if (u.alive || !u.turretLoose) {
      const m = u.model; m.g.position.set(u.x, u.y, u.z); m.g.rotation.y = u.h;
      if (u.kind === 'tank') { m.turret.rotation.y = u.aim - u.h; m.barrel.position.z = .9 - u.recoil * .35; m.barrel.rotation.x = 0; }
      else { m.pivot.rotation.x = -u.pitch; m.barrel.position.z = -u.recoil * .35; if (u.alive) m.crew.forEach((c, i) => { c.position.y = Math.abs(Math.sin(clock * 3 + i)) * .03 * (u.recoil > .2 ? 1 : 0); }); }
    }
    if (u.alive && nr < MAXI * 2) {
      const r = u.T.r + (u.kind === 'inf' ? .12 : .35);
      ringIM.setMatrixAt(nr, M1.compose(V1.set(u.x, u.y + .05, u.z), Q.identity(), S1.set(r, 1, r)));
      C1.set(u.ally ? 0x36ffa0 : TEAMS[u.team].ring); ringIM.setColorAt(nr++, C1);
    }
    if (u.alive && u.vetRank && !chevSeen.has(u.grp) && nc < 297) {   // the squad's first man alive carries its rank
      chevSeen.add(u.grp); const y0 = u.y + (u.kind === 'inf' ? 2.3 : u.kind === 'tank' ? 3.1 : 2.5);
      for (let i = 0; i < u.vetRank; i++) chevIM.setMatrixAt(nc++, M1.compose(V1.set(u.x, y0 + i * .17, u.z), camQ, S1.set(1, 1, 1)));
      if (u.vetRank === 3 && ns < 100) starIM.setMatrixAt(ns++, M1.compose(V1.set(u.x, y0 + 3 * .17 + .14, u.z), camQ, S1.set(1, 1, 1)));
    }
    if (u.alive && u.hp < u.T.hp && nb < MAXI * 2) {
      const w = u.kind === 'inf' ? .7 : 2.2, f = Math.max(0, u.hp / u.T.hp), hy = u.y + (u.kind === 'inf' ? 2.05 : 2.6);
      V1.set(u.x, hy, u.z); barBack.setMatrixAt(nb, M1.compose(V1, camQ, S1.set(w + .06, 1.4, 1)));
      V2.set(-(1 - f) * w / 2, 0, .01).applyQuaternion(camQ); V1.add(V2);
      barFill.setMatrixAt(nb, M1.compose(V1, camQ, S1.set(w * f, 1, 1)));
      C1.setRGB(f > .5 ? 1.6 - f : 1, f > .5 ? 1 : f * 2, .15); barFill.setColorAt(nb++, C1);
    }
  }
  for (const k in bodyIM) { bodyIM[k].count = cnt[k]; bodyIM[k].instanceMatrix.needsUpdate = true; }
  for (let t = 0; t < 2; t++) { legIM[t].count = lc[t]; legIM[t].instanceMatrix.needsUpdate = true; }
  for (const m of gibIM.values()) m.count = 0;
  for (const b of gibs) { const m = gibIM.get(b.key); if (m.count < GIBCAP) m.setMatrixAt(m.count++, M1.compose(V1.set(b.x, b.y, b.z), b.q, S1.set(1, 1, 1))); }
  for (const m of gibIM.values()) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; }
  chevIM.count = nc; starIM.count = ns; chevIM.instanceMatrix.needsUpdate = starIM.instanceMatrix.needsUpdate = true;
  ringIM.count = nr; ringIM.instanceMatrix.needsUpdate = true; if (nr) ringIM.instanceColor.needsUpdate = true;
  barBack.count = barFill.count = nb; barBack.instanceMatrix.needsUpdate = barFill.instanceMatrix.needsUpdate = true; if (nb) barFill.instanceColor.needsUpdate = true;
}
export function setRings(o) { ringIM.material.opacity = o; }
function syncModel(u) { if (u.model) { u.model.g.position.set(u.x, u.y, u.z); u.model.g.rotation.y = u.h; } }
