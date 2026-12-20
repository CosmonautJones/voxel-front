// ───────────────────────── Voxel Front: a tilt-shift battle simulator on the demolition engine
import { operation } from './frontlines.js';
import { initWaveUI, drawWaveUI } from './waveui.js';
import { drawScenery } from './scenery.js';
import * as THREE from 'three';
import { LARGE, MASS, STEP, TOD } from '../constants.js';
import { S, hooks, fuelQ, timers, runTimers } from '../state.js';
import { renderer, scene, camera, sun, setTod, placeSun, R } from '../render.js';
import { audioInit, trackMix } from '../audio.js';
import { W, ihReset, LS, LG, LAYERS, tX0, tX1, tZ0, tZ1, setGrid, resizeLayer, anyDirty, bakeAO, uploadLayers, matter } from '../world.js';
import { getPc, collapseDust, resetParticles, stepParticles, shed, dustMat, resetDust, stepDust, fx, resetFx, stepFx, stepFires } from '../fx.js';
import { solve, solveAll, chunks, stepChunks } from '../physics.js';
import { GRID, MAP_M, TYPES, ORDER, ZONES, ZZ, BUDGETS, WPN } from './config.js';
import { groundSetup, buildMap, zoneMeshes, MAPS } from './map.js';
import { navAll, navRows } from './nav.js';
import { scanSites, capacity } from './sites.js';
import { startPlans, startPlan, tryShelter, releasePlans, reorder, plans, planOpts } from './routes.js';
import { stepSmoke, clearSmoke, setWind } from './smoke.js';
import { COND, cond, setCond, armFlares, clearFlares, stepFlares } from './conditions.js';
import { sites, siteAt, siteAlive, retireDoors } from './sites.js';
import { canWalk } from './nav.js';
import { drawRoutes } from './routedraw.js';
import { toScreen, stepWorldUI } from './worldui.js';
import { wallAt, wallFacing } from './breach.js';
import { formation } from './select.js';
import { cam, stepCam, bindCam, frameMap, zoomK, shake, hotspot } from './camera.js';
import { TS, initTilt, resizeTilt, renderFrame } from './post.js';
import { setSurf, drawSurf } from "./surf.js";
import { landing, resetLanding, stepLanding, drawLanding, reportLanding } from "./landing.js";
import { mountEmplacement, trimGroup, siege, blast, onBlast, setVet, units, combat, npcKill, placeSquad, canPlace, canStand, groupAt, removeGroupAt, clearUnits, resetStats, stepBattle, afterPhysics, stepDead, draw, setRings, alive, strength, armyCost, stats } from './units.js';
import { ui, makeThumbs, initUI, refresh, bindBoard, bindKeys, stepGhost, drawBattle, showEnd, showDebrief, hideEnd, say, stepMsg, budgetLeft, showObjs } from './ui.js';
import { stepCut } from './cutaway.js';
import { SK, findHQs, startSkirmish, stepSkirmish, skirmishWinner, placePoints, resetPoints, stepPoints } from './skirmish.js';
import { obj, startObjectives, stepObjectives, stopObjectives, objLines, starsFor } from './objectives.js';
import { drawFlags } from './flags.js';
import { hqSpot, buildHQ, KINDS, buildings, resetBuildings, registerHQ, canBuild, startBuilding, cancelBuilding, stepBuildings, unlocked, queue, unqueue, stepProduction, doorSpot, buildingAt, BUILD_T, allow, prebuild } from './bases.js';
import { setPins, drawPins } from './pennant.js';
import { drawFootprint, drawRising } from './footprint.js';
import { stepCommander, resetCommander, setDifficulty, DIFFS } from './commander.js';
import { resetXp, squadXp } from './veteran.js';
import { MISSIONS, camp, loadCamp, saveCamp, resetCamp, missionOpen, unlockedTypes, buySquad, topUp, snapshot, restore, commitVictory } from './campaign.js';
import { startWaves, stopWaves, stepWaves, wavesLeft, MOUTH } from './waves.js';
import { addMark, clearMarks, stepMarks, drawMarks } from './wavemark.js';
import { stepFront, frontWanted } from './frontline.js';

const G = { gidN: 0, battles: 0, phase: 'setup', map: 0, speed: 1, time: 0, endT: 0, blocks0: 0, slowT: 0, placements: [], battleMs: 0, battleN: 0, plansOn: false, cut: false, mode: 'battle', diff: 1, mission: null, cp: null };   // cp: the campaign, while it is picked: { screen: 'camp'|'brief'|'deploy', i: the mission briefed, sel: the mission highlighted, snap, last }   // mission: the campaign mission being played (its objectives), or null   // diff: the red commander's (0 Recruit, 1 Regular, 2 Veteran)   // mode: 'battle' (the simulator) or 'skirmish'   // cut: the cutaway (V) is on   // battleMs/N: time spent in the battle step, read by the tests

// ───────────────────────── hooks the engine calls upward
Object.assign(hooks, {
  getSceneExt: () => 52,
  resize, shed, fx,
  getCombat: combat, npcKill,
  bigFall: c => hotspot(c.mesh.position.x, c.mesh.position.z, 5),
  collapseImpact(p, energy, vx, vz) {
    collapseDust(p, energy, vx, vz);
    const near = Math.max(0, 1 - Math.hypot(p.x - cam.tx, p.z - cam.tz) / 48);
    if (near) shake(.65 * energy * near);
    hotspot(p.x, p.z, 2 + energy * 3);
  },
  onGridResize: () => {}, npcBlast: () => {}, npcScare: () => {}, npcHear: () => {}, vehDie: () => {}, say: () => {}, hurt: () => {}, blastHero: () => {},
});

function resize() {
  pxr = quality === 'auto' ? Math.min(pxr, pixelLimit()) : pixelLimit();
  if (renderer.getPixelRatio() !== pxr) renderer.setPixelRatio(pxr);
  renderer.setSize(innerWidth, innerHeight);
  stillFrame = false;
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  dustMat.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
  resizeTilt();
}

// ───────────────────────── a fresh board: empty the grid, build the map, settle it
function resetWorld() {
  for (const c of chunks) { scene.remove(c.mesh); c.mesh.dispose(); }
  chunks.length = 0; resetParticles();
  for (const L of LAYERS) for (let c = 0, n = L.m.count; c < n; c++) W.mat[L.cell[c]] = 0;
  W.sup.fill(0, 0, W.yUse * W.NXZ); W.yUse = 0; ihReset();
  if (W.NX !== GRID) setGrid(GRID);
  for (const L of LAYERS) { L.m.count = 0; if (L.stress) L.stress.fill(0); resizeLayer(L, 65536); }
  resetDust(); clearSmoke(); clearFlares(); tX0.fill(W.NX); tX1.fill(-1); tZ0.fill(W.NZ); tZ1.fill(-1); resetFx(); matter.reset(); fuelQ.length = 0; timers.length = 0;
  S.structDirty = false; S.solveWait = 0; S.peakLoad = 0; S.blast = null;
  resetLanding();
  buildMap(G.map);
  setSurf(MAP_M===160 && G.map===0);
  SK.hqBox = [null, null]; if (G.mode === 'skirmish') for (let t = 0; t < 2; t++) { const at = hqSpot(t); SK.hqBox[t] = at && buildHQ(t, at[0], at[1]); }
  bakeAO();
  for (const L of LAYERS) resizeLayer(L, L.m.count + (L.m.count >> 2) + 8192);
  solveAll(); navAll(); scanSites(); findHQs(); resetBuildings(); if (G.mode === 'skirmish') { placePoints(); for (let t = 0; t < 2; t++) registerHQ(t, SK.hqBox[t], SK.hq[t]); } else if (needsPoints(G.mission)) placePoints(); else SK.points = [];
  dressMission();
  G.blocks0 = LS.m.count + LG.m.count;
  const sc = sun.shadow.camera, ext = LARGE ? MAP_M * .68 : 52; placeSun(); sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.far = Math.max(260, MAP_M*1.6); sc.updateProjectionMatrix();
  S.shadowDirty = true;
}

// a waypoint at (x, z): the point itself if it is walkable and exact, else the nearest walkable cell centre within 3 m
function snap(x, z, exact) {
  if (exact && canWalk(x, z)) return [x, z];
  let best = null, bd = 3.01;
  for (let cz = Math.floor(z - 3); cz <= z + 3; cz++) for (let cx = Math.floor(x - 3); cx <= x + 3; cx++) {
    const d = Math.hypot(cx + .5 - x, cz + .5 - z); if (d < bd && canWalk(cx + .5, cz + .5)) { bd = d; best = [cx + .5, cz + .5]; }
  }
  return best;
}
// a skirmish's starting force: two rifle squads and an engineer squad out in front of each HQ's door
function startForce(teams = [0, 1]) {
  for (const t of teams) {
    const b = SK.hqBox[t]; if (!b) continue;
    const cx = (b[0] + b[2]) / 2 * .2, cz = (b[1] + b[3]) / 2 * .2, f = t ? -1 : 1;
    const spots = [[6, -5], [6, 5], [9, 0], [6, -9], [6, 9], [10, -6], [10, 6], [3, -8], [3, 8], [12, 0]];
    for (const type of ['rifle', 'rifle', 'engineer']) for (const [dx, dz] of spots) { const x = cx + f * dx, z = cz + dz; if (canPlace(type, t, x, z)) { actions.place(type, t, x, z); break; } }
  }
}
// engineers in the middle of setting a charge: they can't be sent off until it has blown
const busy = g => { const b = plans.get(g)?.breach; return !!b && (b.state === 'plant' || b.state === 'back' || b.state === 'fuse'); };
// a squad's placement made ready for a new order in battle: no route, starting from its leader
function fresh(p) {
  p.route = []; p.smoke = []; p.occ = -1; delete p.breach; untie(p);
  const L = units.find(u => u.grp === p.grp && u.alive); if (L) { p.x = L.x; p.z = L.z; }
}
function untie(p) { delete p.gid; delete p.g0; delete p.rank; }   // out of its group: its group points are gone
const needsPoints = m => !!m && (m.objectives || []).some(o => o.k === 'hold');
// what the objectives read of the battle
const squadsAlive = t => G.placements.filter(p => p.team === t && units.some(u => u.grp === p.grp && u.alive)).length;
const missionCtx = () => ({
  skirmish: G.mode === 'skirmish', aliveSquads: squadsAlive,
  lostSquads: () => G.placements.filter(p => p.team === 0 && p.grp >= 0 && !units.some(u => u.grp === p.grp && u.alive)).length,
  heldBy: t => SK.points.reduce((n, p) => n + (p.holder === t ? 1 : 0), 0), wavesLeft,
});
// a mission's waves: warned with a message and chevrons at the lane's mouth, then each squad in at the nearest open
// spot there, sent to the wave's target (or hunting)
function waveTarget(to, z) {
  if (Array.isArray(to)) return to;
  if (to && to.point != null) { const p = SK.points[to.point]; return p ? [p.x, p.z] : null; }
  if (to && to.zone != null) { const [a, b] = ZONES[to.zone]; return [(a + b) / 2, z]; }
  return null;   // 'hunt'
}
const waveApi = {
  warn(w, x, z) { if (w.say) say(w.say, 3.4, [x, z]); addMark(x, z, 6); hotspot(x, z, 1); },
  spawn(w, x, z) {
    const to = waveTarget(w.to, z), q = to && snap(to[0], to[1]);
    for (const type of w.units) {
      const m = MOUTH.find(([dx, dz]) => canStand(type, 1, x + dx, z + dz)); if (!m) continue;
      spawnSquad(1, type, x + m[0], z + m[1], q ? [q] : []);
    }
  },
};
// the campaign's cards: the company's squads, then the mission's recruits
function campCards() {
  if (!G.cp || !G.mission) return [];
  return [...camp.company.map(q => ({ key: 'c' + q.id, id: q.id, type: q.type, name: q.name, men: q.men, rank: q.rank, recruit: false })),
    ...(G.mission.recruits || []).map((type, k) => ({ key: 'r' + k, type, name: `New ${TYPES[type].name}`, men: TYPES[type].squad, rank: 0, recruit: true }))];
}
const MOUTH_PIT = [[0, 0], [.5, 0], [-.5, 0], [0, .5], [0, -.5], [1, 0], [0, 1], [0, -1]];   // where a pit's howitzer may stand, from its middle
const nextMission = () => { const i = MISSIONS.findIndex((m, i) => missionOpen(i) && !camp.done[i]); return i < 0 ? MISSIONS.length - 1 : i; };
// the campaign's own table, between missions: the board cleared, no mission
function toTable() {
  clearMarks(); G.saved = null; G.mission = null; stopObjectives(); stopWaves(); allow[0] = null; G.mode = 'battle';
  ui.sel = null; clearUnits(); G.placements = []; resetWorld(); setPhase('setup');
}
function leaveCampaign() { if (!G.cp) return; G.cp = null; G.mission = null; stopObjectives(); stopWaves(); allow[0] = null; }
// red's set-out for a mission is the same every time: Auto-fill on the mission's seed
const mulberry = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function seeded(seed, f) { const r = Math.random; Math.random = mulberry(seed); try { return f(); } finally { Math.random = r; } }
// a mission over: a victory commits the survivors, their xp, the requisition and the stars; a defeat puts the company
// back as it went in. The end card is the debrief
function debrief() {
  const i = G.cp.i, win = G.win === 0 && !!obj.result?.win, lines = objLines();
  const men = g => units.filter(u => u.grp === g && u.alive).length, blue = G.placements.filter(p => p.team === 0);
  let d = null;
  if (win) {
    const kills = stats.lost[1];
    d = commitVictory(i, { stars: starsFor(), kills,
      squads: blue.filter(p => p.cid != null).map(p => ({ id: p.cid, men: men(p.grp), xp: squadXp.get(p.grp) || 0 })),
      recruits: blue.filter(p => p.recruit).map(p => ({ type: p.type, men: men(p.grp), xp: squadXp.get(p.grp) || 0 })) });
    d.kills = kills;
  } else if (G.cp.snap) restore(G.cp.snap);
  G.cp.last = { win, d }; G.cp.sel = win ? nextMission() : i;
  showDebrief(win, MISSIONS[i], lines, d, G.time);
}
// what a mission adds to its map: red's gun pits, put up whole; its marked buildings found (the site at each mark) and
// pennanted: red over one to bring down, blue over one to keep
function dressMission() {
  const m = G.mission, pins = [];
  if (m) {
    for (const [x, z] of m.pits || []) prebuild('pit', 1, x, z);
    for (const o of m.objectives) if (o.k === 'destroy' && o.at) { o.sites = [siteAt(o.at[0], o.at[1])].filter(i => i >= 0); pins.push(...o.sites.map(site => ({ site, team: 1 }))); }
    for (const b of m.bonus) if (b.k === 'intact' && b.at) { b.site = siteAt(b.at[0], b.at[1]); if (b.site >= 0) pins.push({ site: b.site, team: 0 }); }
  }
  setPins(pins);
}
function respawn() {
  ui.sel = null; clearUnits();
  for (const p of G.placements) {
    if (p.mount != null) {
      p.grp = placeSquad(p.type,p.team,p.x,p.z);
      mountEmplacement(p.grp,p.mount);
      continue;
    }
    const fits = opening || p.forward ? canStand : canPlace;
    p.grp = fits(p.type,p.team,p.x,p.z) ? placeSquad(p.type,p.team,p.x,p.z) : -1;
    if (p.vet) setVet(p.grp,p.vet);
    if (p.men != null && p.grp >= 0) trimGroup(p.grp,p.men);
  }
  resetLanding(G.placements);
}
function syncPlacements() {   // keep the list of placements in step with what is on the board (squads can be removed)
  const groups = new Set(units.map(u => u.grp)); G.placements = G.placements.filter(p => groups.has(p.grp));
}

// ───────────────────────── phases
function setPhase(p) {
  G.phase = p; zoneMeshes.forEach(m => { m.visible = !run && p === 'setup'; }); setRings(p === 'setup' ? .7 : .42);
  if (p !== 'setup') ui.hover = null;
  refresh();
}
const actions = {
  frontlines:()=>run?.state,
  breakwater: () => landing.points.length>0,
  setQuality, quality: () => quality,
  phase: () => G.phase, map: () => G.map, speed: () => G.speed, mode: () => G.mode,
  // Battle (0): the simulator. Skirmish (1): an HQ and a starting force each, supply, bases. Either way the board starts afresh
  setMode(i) {
    if (G.phase !== 'setup') return; if (i === 2) { actions.campaign(); return; }
    const m = i ? 'skirmish' : 'battle'; if (m === G.mode && !G.cp) return; leaveCampaign(); G.mode = m;
    ui.sel = null; clearUnits(); G.placements = []; resetWorld(); if (m === 'skirmish') startForce(); refresh();
    say(m === 'skirmish' ? 'Skirmish: earn supply, build a base, take the field. Each side starts with an HQ' : 'Battle: set out two armies and let them fight', 2.6);
  },
  setMap(i) {   // squads that fit stay; their routes and building orders were drawn for the old map
    if (G.phase !== 'setup' || i === G.map) return; G.map = i; G.placements = G.placements.filter(p=>p.mount==null && !p.coastal); for (const p of G.placements) { p.route = []; p.smoke = []; p.occ = -1; delete p.breach; untie(p); }
    resetWorld(); respawn(); syncPlacements(); if (G.mode === 'skirmish') { clearUnits(); G.placements = []; startForce(); } refresh(); say(MAPS[i].name + ': ' + MAPS[i].blurb, 3); },
  place(type, team, x, z, vet = 0) { const grp = placeSquad(type, team, x, z); G.placements.push({ type, team, x, z, grp, vet }); if (vet) setVet(grp, vet); },   // vet: the squad's rank
  removed() { syncPlacements(); },
  // routes: a squad's waypoints, set in setup. A point on a building, for infantry, sends them in and ends the route.
  groupAt: (x, z, t) => t != null ? groupAt(x, z, t) : groupAt(x, z, 0) ?? groupAt(x, z, 1),   // without a side: either
  selectSquad(g) { ui.sel = g; refresh(); },
  placementOf: g => G.placements.find(p => p.grp === g) || null,
  addPoint(g, x, z) {
    const p = actions.placementOf(g); if (!p || (p.occ ?? -1) >= 0) return 'refused';
    if (p.type === 'engineer') { const r = actions.addBreach(g, x, z); if (r !== 'refused') return r; }   // engineers on a wall: a breach, never an occupy
    const si = siteAt(x, z), s = sites[si];
    if (s && TYPES[p.type].kind === 'inf' && p.type !== 'engineer') {
      const booked = G.placements.filter(q => q !== p && q.team === p.team && q.occ === si &&
        units.some(u => u.grp === q.grp && u.alive) && (G.phase !== 'battle' || plans.get(q.grp)?.mode !== 'hunt'));
      if (booked.length >= capacity(s)) return 'refused';
      (p.route ||= []).push([(s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2]); p.occ = si; return 'occupy';
    }
    const best = snap(x, z); if (!best) return 'refused';
    (p.route ||= []).push(best); return 'ok';
  },
  // engineers' breach on the wall at (x, z) (or the wall b, worked out by the caller): the route gains the point 1.2 m
  // out from the mark; one breach a squad. 'breach', 'taken' or 'refused' (no wall there)
  addBreach(g, x, z, b) {
    const p = actions.placementOf(g); if (!p || p.type !== 'engineer') return 'refused';
    b ||= wallAt(x, z); if (!b) return 'refused';
    if (p.breach) return 'taken';
    const q = snap(b.x + b.nx * 1.2, b.z + b.nz * 1.2, true); if (!q) return 'refused';
    (p.route ||= []).push(q); p.breach = { ...b, i: p.route.length - 1 }; return 'breach';
  },
  // a group sent to (x, z): one point each, 4 m apart across the march (a drawn path's shared points use 'column':
  // all the same point, the nearest first). On a
  // building, the nearest infantry squad goes in and the rest stop outside it, on the side they come from. The
  // squads share a group id (gid): they keep pace on the way (routes.js).
  addGroupPoint(gs, x, z, form = ui.form) {
    let ps = gs.map(actions.placementOf).filter(p => p && (p.occ ?? -1) < 0);
    if (ps.length < 2) return ps.length ? actions.addPoint(ps[0].grp, x, z) : 'refused';
    let ranked = ps.some(p => p.rank);   // the order of march is set once, when the group forms (or while it has none)
    if (!ps.every(p => p.gid != null && p.gid === ps[0].gid && (p.g0 || 0) <= (p.route || []).length)) { const gid = ++G.gidN; ranked = false; for (const p of ps) { p.gid = gid; p.g0 = (p.route || []).length; } }
    const from = p => p.route?.length ? p.route.at(-1) : [p.x, p.z];
    let occ = false, ok = false;
    const s = sites[siteAt(x, z)];
    let blow = false;
    if (s) {
      // engineers in the group blow a way in on the wall facing the group, and the nearest other infantry goes through it
      const si = siteAt(x, z), eng = ps.find(p => p.type === 'engineer' && !p.breach);
      if (eng) {
        const gx = ps.reduce((a, p) => a + from(p)[0], 0) / ps.length, gz = ps.reduce((a, p) => a + from(p)[1], 0) / ps.length, b = wallFacing(si, gx, gz);
        if (b && actions.addBreach(eng.grp, 0, 0, b) === 'breach') { blow = true; ps = ps.filter(q => q !== eng); }
      }
      const inf = ps.filter(p => TYPES[p.type].kind === 'inf' && p.type !== 'engineer').sort((a, b) => Math.hypot(from(a)[0] - x, from(a)[1] - z) - Math.hypot(from(b)[0] - x, from(b)[1] - z));
      for (const p of inf) if (actions.addPoint(p.grp, x, z) === 'occupy') { occ = true; ps = ps.filter(q => q !== p); if (capacity(s) === 1) break; }
      if (!ps.length) return blow ? (occ ? 'assault' : 'breach') : 'occupy';
      // outside: 3 m beyond the building's edge, toward the rest of the group's centre
      const mx = (s.x0 + s.x1) / 2, mz = (s.z0 + s.z1) / 2, cx = ps.reduce((a, p) => a + from(p)[0], 0) / ps.length, cz = ps.reduce((a, p) => a + from(p)[1], 0) / ps.length;
      let dx = cx - mx, dz = cz - mz; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const k = Math.min(Math.abs(dx) > 1e-6 ? ((s.x1 - s.x0) / 2 + 3) / Math.abs(dx) : 1e9, Math.abs(dz) > 1e-6 ? ((s.z1 - s.z0) / 2 + 3) / Math.abs(dz) : 1e9);
      x = mx + dx * k; z = mz + dz * k;
    }
    // Slide the whole shape inside the board, so an edge click still orders every squad.
    const starts = ps.map(from);
    let shape = formation(starts, x, z, form);
    const span = a => Math.max(...a) - Math.min(...a);
    if (span(shape.map(f => f.x)) > MAP_M-2 || span(shape.map(f => f.z)) > MAP_M-2) {
      shape = formation(starts, x, z, 'box');
    }
    const shift = a => Math.max(0, 1 - Math.min(...a)) + Math.min(0, MAP_M - 1 - Math.max(...a));
    const sx = shift(shape.map(f => f.x)), sz = shift(shape.map(f => f.z));
    for (const f of shape) {
      const p = ps[f.i], q = snap(f.x + sx, f.z + sz, true) || snap(x, z); if (!q) continue;
      (p.route ||= []).push(q); if (!ranked) p.rank = f.rank; ok = true;
    }
    return blow ? (occ ? 'assault' : 'breach') : occ ? 'occupy' : ok ? 'ok' : 'refused';
  },
  // a drawn path (already simplified): one squad takes each point as a click; a group shares the points before the last
  // in file (the nearest first) and fans out at the last. Points inside buildings are passed over except the last.
  addPath(gs, pts, form = ui.form) {
    pts = pts.filter((q, i) => i === pts.length - 1 || siteAt(q[0], q[1]) < 0); if (!pts.length) return 'refused';
    const ps = gs.map(actions.placementOf).filter(p => p && (p.occ ?? -1) < 0);
    let r = 'refused';
    const last = pts.at(-1);
    if (ps.length === 1) {   // the points on the way are plain moves: only the end can be a building or a wall to blow
      const p = ps[0]; for (const [x, z] of pts.slice(0, -1)) { const q = snap(x, z); if (q) { (p.route ||= []).push(q); r = 'ok'; } }
      const k = actions.addPoint(p.grp, last[0], last[1]); return k !== 'refused' ? k : r;
    }
    for (const [x, z] of pts.slice(0, -1)) if (actions.addGroupPoint(gs, x, z, 'column') !== 'refused') r = 'ok';   // the first sets the order of march
    const k = actions.addGroupPoint(gs, last[0], last[1], form);
    return k !== 'refused' ? k : r;
  },
  // A single hover ring, even for a box selection. Never build or mutate a route on pointer movement.
  preview(gs, x, z, pts) {
    const war = G.phase === 'battle';
    const g = gs.find(id => war ? actions.commandable(id) && !busy(id) : (actions.placementOf(id)?.occ ?? -1) < 0);
    const p = actions.placementOf(g);
    if (!p || pts && !pts.length) return null;
    if (pts) [x,z] = pts.at(-1);
    if (siteAt(x,z) >= 0) return null;
    const point = snap(x,z,gs.length > 1);
    return point && {team:p.team, x:point[0], z:point[1]};
  },
  // a smoke grenade marked on waypoint i (infantry only; two a squad): 'on', 'off', 'none left' or 'refused'
  toggleSmoke(g, i) {
    const p = actions.placementOf(g); if (!p || TYPES[p.type].kind !== 'inf' || !p.route || !p.route[i]) return 'refused';
    const m = p.smoke ||= [], k = m.indexOf(i);
    if (k >= 0) { m.splice(k, 1); return 'off'; }
    if (m.length >= 2) return 'none left';
    m.push(i); m.sort((a, b) => a - b); return 'on';
  },
  undoPoint(g) { const p = actions.placementOf(g); if (!p || !p.route || !p.route.length) return false; p.route.pop(); if (p.smoke) p.smoke = p.smoke.filter(i => i < p.route.length); if (p.breach && p.breach.i >= p.route.length) delete p.breach; p.occ = -1; if (p.route.length <= (p.g0 || 0)) untie(p); return true; },
  // an order in battle: the selected squads drop what they were doing and go, from where they are, by click (x, z) or a
  // drawn path (pts); what addPoint/addGroupPoint/addPath give, or 'busy' (engineers setting a charge) or 'refused'.
  // In a skirmish, only blue's squads take orders. Edit puts every squad back as it was set out (G.saved)
  attack(gs, target) {
    if (G.phase !== 'battle') return 'refused';
    const enemy = units.find(u => u.alive && u.grp === target);
    if (!enemy) return 'refused';
    let sent = false, incompatible = false;
    for (const g of new Set(gs)) {
      const p = actions.placementOf(g);
      if (!actions.commandable(g) || p.team === enemy.team || busy(g) || !units.some(u => u.grp === g && u.alive)) continue;
      if (p.type === 'sniper' && enemy.kind === 'tank') { incompatible = true; continue; }
      fresh(p); delete p.pending;
      p.route = [[p.x, p.z]];
      reorder(p, units);
      const plan = plans.get(g);
      plan.attack = target; plan.route = p.route; plan.recheck = 0;
      sent = true;
    }
    return sent ? 'ok' : incompatible ? 'incompatible' : 'refused';
  },
  advance(gs) {
    if (G.phase!=='battle' || G.mode==='skirmish' || G.cp) return;
    for (const g of gs) {
      const plan=plans.get(g);
      if (!plan?.explicitHold || !actions.commandable(g)) continue;
      Object.assign(plan,{mode:'hunt',keep:false,explicitHold:false,forced:false});
      fresh(actions.placementOf(g));
    }
  },
  hold(gs) {
    if (G.phase !== 'battle') return 0;
    let count=0;
    for(const g of gs) {
      const L=units.find(u=>u.grp===g && u.alive);
      if (!L || busy(g) || !actions.commandable(g) || L.slot || L.slotQ) continue;
      const p=actions.placementOf(g);
      fresh(p); delete p.pending;
      p.route=[[L.x,L.z]];
      if(reorder(p,units)==='ok') { const plan=plans.get(g); plan.keep=true; plan.explicitHold=true; count++; }
    }
    return count;
  },
  queueMove(gs,x,z) {
    if(G.phase!=='battle' || siteAt(x,z)>=0) return 'refused';
    const ids=[...new Set(gs)].filter(g=>actions.commandable(g) && !busy(g) && units.some(u=>u.alive && u.grp===g));
    if(!ids.length) return 'refused';
    const legs=ids.map(g=>{
      const plan=plans.get(g);
      return plan && plan.mode==='move' && plan.attack==null && !plan.breach && plan.occ<0
        ? plan.pts.slice(plan.i,plan.last) : [];
    });
    const from=ids.map((g,i)=>{
      const u=units.find(u=>u.alive && u.grp===g);
      return legs[i].at(-1) || [u.x,u.z];
    });
    const slots=formation(from,x,z,ui.form);
    let sent=false;
    for(const f of slots){
      const q=snap(f.x,f.z,true) || snap(x,z);
      if(!q) continue;
      const p=actions.placementOf(ids[f.i]);
      fresh(p); delete p.pending;
      p.route=[...legs[f.i],q];
      if(reorder(p,units)==='ok') sent=true;
    }
    return sent?'ok':'refused';
  },
  order(gs, x, z, pts) { return G.phase === 'battle' ? command(gs.filter(actions.commandable), x, z, pts, ui.form) : 'refused'; },
  // a skirmish building by an engineer squad of the player's: paid now, put up as the engineers work at it. The engineers
  // are sent to its nearer side. 'ok', or why not ('supply', 'zone', 'road', 'building', 'blocked', 'refused')
  build(g, kind, x, z) { return actions.commandable(g) ? buildFor(g, kind, x, z) : 'refused'; },
  unlocked: t => unlocked(t),
  // production at a building (skirmish): queue one ('ok', 'locked', 'full', 'poor'), take the last off (its type, or null),
  // and where new units go
  queue: (b, type) => G.phase === 'battle' ? queue(b, type) : 'locked',
  unqueue: b => unqueue(b),
  setRally(b, x, z) { if (!b || b.dead) return false; b.rally = [x, z]; return true; },
  cancelBuilding: b => G.phase === 'battle' && b && b.team === 0 ? cancelBuilding(b) : 0,   // a building still going up: the unbuilt share back
  buildingAt: (x, z) => buildingAt(x, z),
  buildTime: t => BUILD_T[t],
  buildingKinds: () => KINDS,
  // whether the player can give this squad orders: any squad in setup, and in battle any squad except the enemy's in a skirmish
  commandable(g) { const p = actions.placementOf(g); return !!p && (!run || !p.team && !p.ally) && p.mount==null && (G.mode !== 'skirmish' && !G.cp || p.team === 0); },   // in a skirmish, setup too: your own only
  toggleCut() { G.cut = !G.cut; say(G.cut ? 'Cutaway on' : 'Cutaway off', 1.2); },
  togglePlans() { G.plansOn = !G.plansOn; say(G.plansOn ? 'Plans shown' : 'Plans hidden', 1); refresh(); },
  plansOn: () => G.plansOn,
  clearSide(t) { clearUnits(t); syncPlacements(); if (t===1) resetLanding(); },
  autofill,
  fight() {
    if (G.phase !== 'setup' || !alive(0) || !alive(1)) { if (G.phase === 'setup') say('Both sides need an army: place units, or press Auto-fill for each side', 2.6); return; }
    resetStats(); G.time = 0; G.endT = 0; G.slowT = 0; G.attackT = null; ui.sel = null; setWind(G.map * 7 + ++G.battles); armFlares(units);
    G.saved = structuredClone(G.placements);   // the board as set out: Edit and Rematch go back to it, whatever orders were given
    if (G.cp) G.cp.snap = snapshot();   // the company as it went in: a defeat puts it back
    planOpts.hunt = G.mode !== 'skirmish'; POSTS[0] = []; POSTS[1] = []; postT = 0; resetXp();
    if (G.mission) { if (G.mode !== 'skirmish') resetPoints(); startObjectives(G.mission, missionCtx()); startWaves(G.mission.waves); } else { stopObjectives(); stopWaves(); }
    clearMarks();
    if (G.mode === 'skirmish') for (const p of G.placements) if (!(p.route || []).length && (p.occ ?? -1) < 0) p.route = [[p.x, p.z]];   // no orders: hold there
    shelterAt = 2; startPlans(G.placements, units);
    if (landing.points.length) for (const p of G.placements) {
      if (p.crossing && p.autoEnd===p.route?.at(-1) && plans.has(p.grp)) Object.assign(plans.get(p.grp),{forced:true,keep:true});
    }
    if (G.mode === 'skirmish') { setDifficulty(G.diff, 1, !!G.mission?.harder); startSkirmish(); resetCommander(); } setPhase('battle'); setSpeed(1);
    if(run) run.start();
    else say(landing.points.length ? 'Hold two crossings for 40s' : 'Battle!', 1.8); hotspot(MAP_M / 2, MAP_M / 2, 1);
  },
  setSpeed,
  rematch() { if(run) return location.reload(); actions.edit(); actions.fight(); },
  // New battle: a random field and light, two fresh armies, and fight. Battle mode only (not a skirmish, mission or operation)
  randomBattle() {
    if (run || G.cp || G.mission || G.mode !== 'battle') return false;
    actions.edit();
    const m = Math.floor(Math.random() * MAPS.length); if (m !== G.map) actions.setMap(m);
    actions.setCond([0, 0, 0, 1, 1, 2, 3][Math.floor(Math.random() * 7)]);   // day most often; dusk, night and fog now and then
    actions.clearSide(0); actions.clearSide(1); autofill(0); autofill(1); actions.fight(); return true;
  },
  edit() { if(run) return location.assign('?'); hideEnd(); clearMarks(); if (G.saved) { G.placements = G.saved; G.saved = null; } resetWorld(); respawn(); syncPlacements(); setPhase('setup'); },
  // conditions: part of the setup, like the map; fixed once the battle starts
  cond: () => cond.i,
  diff: () => G.diff,
  // a mission's objectives for the next fight (a battle mission's flags are put out for it); null: none
  setMission(m) {
    if (m && G.phase !== 'setup') return false;
    G.mission = m || null; if (!m) stopObjectives();
    if (G.mode !== 'skirmish' && G.phase === 'setup') { if (needsPoints(G.mission)) { if (!SK.points.length) placePoints(); } else SK.points = []; }
    return true;
  },
  setDiff(i) { if (G.phase !== 'setup' || ![0, 1, 2].includes(i)) return false; G.diff = i; if (G.cp) { camp.diff = i; saveCamp(); } refresh(); return true; },
  // ───────────── the campaign
  inCamp: () => !!G.cp, campScreen: () => G.cp?.screen || null, campSel: () => G.cp?.sel ?? null, mission: () => G.mission,
  campaign() {
    if (G.phase !== 'setup') return false;
    loadCamp(); G.diff = camp.diff; G.cp = { screen: 'camp', i: null, sel: nextMission(), snap: null, last: null };
    toTable(); say('The Long Week: eight missions, one company. Pick a mission and brief it', 2.6); return true;
  },
  pickMission(i) { if (!G.cp || !MISSIONS[i] || !missionOpen(i)) return false; G.cp.sel = i; refresh(); return true; },
  // a mission's briefing: its map and light, red set out by the mission (Auto-fill on its seed and budget, or the
  // skirmish's starting force), the dispatch on screen
  brief(i) {
    if (!G.cp || G.phase !== 'setup' || !MISSIONS[i] || !missionOpen(i)) return false;
    const m = structuredClone(MISSIONS[i]); Object.assign(G.cp, { screen: 'brief', i, sel: i });   // a copy: its targets are found on the map
    G.mode = m.kind; G.map = m.map; setCond(m.cond); fogFit(); G.mission = m; stopObjectives(); stopWaves();
    allow[0] = m.kind === 'skirmish' ? unlockedTypes() : null;
    ui.sel = null; clearUnits(); G.placements = []; G.saved = null; resetWorld();
    for (const [x, z] of m.pits || []) { const at = MOUTH_PIT.map(([dx, dz]) => [x + dx, z + dz]).find(([px, pz]) => canPlace('arty', 1, px, pz)); if (at) actions.place('arty', 1, at[0], at[1]); }   // a howitzer in each pit
    if (m.kind === 'skirmish') startForce([1]); else seeded(m.redSeed, () => autofill(1, Math.round(m.redBudget * DIFFS[camp.diff].fill) + armyCost(1)));
    refresh(); return true;
  },
  deploy() { if (!G.cp || G.cp.i == null || G.phase !== 'setup') return false; G.cp.screen = 'deploy'; ui.card = campCards()[0]?.key ?? null; refresh(); say(`Set your squads down in the blue zone: up to ${G.mission.cap}`, 2.4); return true; },
  campCards: () => campCards(),
  placedCard: key => G.placements.some(p => p.card === key && units.some(u => u.grp === p.grp)),
  // a company squad (key 'c' + id) or one of the mission's recruits ('r' + index) set down at (x, z): 'ok', 'placed'
  // (it is on the table already), 'cap' (the mission's squads are all down) or 'blocked'
  placeCard(key, x, z) {
    if (G.cp?.screen !== 'deploy' || G.phase !== 'setup') return 'refused';
    const c = campCards().find(c => c.key === key); if (!c) return 'refused';
    if (G.placements.some(p => p.card === key)) return 'placed';
    if (G.placements.filter(p => p.team === 0).length >= G.mission.cap) return 'cap';
    if (!canPlace(c.type, 0, x, z)) return 'blocked';
    actions.place(c.type, 0, x, z, c.rank);
    const p = G.placements.at(-1); p.card = key; if (c.recruit) p.recruit = true; else p.cid = c.id;
    if (c.men < TYPES[c.type].squad) { p.men = c.men; trimGroup(p.grp, c.men); }
    refresh(); return 'ok';
  },
  // after the debrief: Continue goes back to the Campaign screen (the next mission highlighted); Retry plays the same
  // mission again, set out as before, the company as it went in (a win just had is taken back)
  cont() {
    if (!G.cp) return false;
    hideEnd(); G.cp.screen = 'camp'; G.cp.i = null; toTable(); return true;
  },
  retry() {
    if (!G.cp || G.cp.i == null || G.phase !== 'over') return false;
    if (G.cp.snap) { restore(G.cp.snap); saveCamp(); }   // a win taken back: the company, requisition and stars as they went in
    actions.edit(); G.cp.screen = 'deploy'; refresh();
    return true;
  },
  buy(type) { const r = buySquad(type); refresh(); return r; },
  topUp(id) { const r = topUp(id); refresh(); return r; },
  resetCampaign() { if (!G.cp || G.phase !== 'setup') return false; resetCamp(); G.cp.sel = 0; refresh(); return true; },
  setCond(i) { if (G.phase !== 'setup' || G.cp) return false;   // a mission's light is the mission's
    setCond(i); fogFit(); refresh(); say(['Day', 'Dusk', 'Night: men see 15 m, except what flares and fires light', 'Fog: men see 18 m'][cond.i], 2); return true; },
  cycleTod() { if (G.cp) say('The mission sets the light', 1.4); else if (G.phase === 'setup') actions.setCond(cond.i + 1); else say('Conditions are set before the battle', 1.4); },
  // a mission given up: a defeat, and the company goes back as it went in
  withdraw() { if (!G.mission || G.phase !== 'battle' || G.endT) return false; G.endT = .01; G.win = 1; say('Withdrawn', 1.6); return true; },
};
// an order (the player's, or the red commander's): the squads drop what they were doing and go, from where they are, by click
// (x, z) or a drawn path (pts); what addPoint/addGroupPoint/addPath give, or 'busy' (engineers setting a charge) or 'refused'
function command(gs, x, z, pts, form = 'line') {
  gs = gs.filter(g => units.some(u => u.grp === g && u.alive)); if (!gs.length) return 'refused';
  for (const g of gs) { const p = actions.placementOf(g); if (p) { if (busy(g)) p.pending = { x, z, pts }; else delete p.pending; } }   // busy: given once the charge has blown
  const free = gs.filter(g => !busy(g)); if (!free.length) return 'busy';
  const ps = free.map(actions.placementOf), K = ['route', 'occ', 'breach', 'gid', 'g0', 'rank', 'smoke', 'x', 'z'];
  const kept = ps.map(p => { const o = {}; for (const k of K) if (k in p) o[k] = structuredClone(p[k]); return o; });
  ps.forEach(fresh);
  const r = pts ? actions.addPath(free, pts, form) : free.length > 1 ? actions.addGroupPoint(free, x, z, form) : actions.addPoint(free[0], x, z);
  if (r === 'refused' || r === 'taken') { ps.forEach((p, i) => { for (const k of K) delete p[k]; Object.assign(p, kept[i]); }); return r; }
  for (const p of ps) reorder(p, units);
  return r;
}
// a building begun by an engineer squad (see actions.build)
function buildFor(g, kind, x, z) {
  const p = actions.placementOf(g);
  if (G.phase !== 'battle' || G.mode !== 'skirmish' || !p || p.type !== 'engineer') return 'refused';
  const L = units.find(u => u.grp === g && u.alive); if (!L) return 'refused';
  if (busy(g)) return 'busy';   // setting a charge: not paid for, not begun
  const ok = canBuild(p.team, kind, x, z); if (ok !== true) return ok;
  const b = startBuilding(p.team, kind, x, z, g);
  // where they work from: the point 1.5 m out from the side nearest them
  const cl = (v, a, c) => Math.min(c, Math.max(a, v));
  let wx = cl(L.x, b.x0 - 1.5, b.x1 + 1.5), wz = cl(L.z, b.z0 - 1.5, b.z1 + 1.5);
  if (wx > b.x0 - 1.5 && wx < b.x1 + 1.5 && wz > b.z0 - 1.5 && wz < b.z1 + 1.5) {   // standing on it: out by the nearest side
    const e = [[wx - b.x0, b.x0 - 1.5, wz], [b.x1 - wx, b.x1 + 1.5, wz], [wz - b.z0, wx, b.z0 - 1.5], [b.z1 - wz, wx, b.z1 + 1.5]].sort((a, c) => a[0] - c[0])[0]; wx = e[1]; wz = e[2];
  }
  { const q = snap(wx, wz); fresh(p); delete p.pending; if (q) p.route = [q]; reorder(p, units); }   // a plain move: never a breach on a wall nearby
  return 'ok';
}
// the red commander's hands: its squads, its orders and its builds go through the same rules as the player's
let shelterAt = 2;
const red = {
  squads: t => G.placements.filter(p => p.team === t).map(p => { const L = units.find(u => u.grp === p.grp && u.alive); return L && { grp: p.grp, type: p.type, x: L.x, z: L.z, mode: plans.get(p.grp)?.mode || null }; }).filter(Boolean),
  order: (gs, x, z) => command(gs, x, z),
  build: (g, kind, x, z) => buildFor(g, kind, x, z),
};
function setSpeed(s) { G.speed = s; }

// an army that spends the budget: a backbone of riflemen, rockets to answer armour, some tanks and a gun or two
function autofill(t, budget) {
  const B = budget ?? Math.min(BUDGETS[ui.budget].v, MASS ? 21600 : LARGE ? 13200 : 5200), [a, b] = ZONES[t], f = t ? -1 : 1;
  let left = B - armyCost(t); const from = G.placements.length;
  const keep = left >= 2000 && !G.placements.some(p => p.team === t && p.type === 'engineer') ? TYPES.engineer.cost : 0;   // money kept back for engineers, if a building is to be taken
  const want = left > 3000 ? ['tank', 'rifle', 'rocket', 'rifle', 'arty', 'tank', 'sniper', 'rocket', 'rifle', 'rifle', 'rocket', 'tank', 'rifle'] : ['rifle', 'rocket', 'tank', 'rifle', 'sniper', 'rocket', 'arty', 'rifle'];
  let snipers = G.placements.filter(p => p.team === t && p.type === 'sniper').length;
  const fill = res => {
    for (let i = 0, tries = 0; tries < 400 && left - res >= 240; tries++) {
      const type = want[i % want.length], T = TYPES[type];
      if (type === 'sniper' && snipers) { i++; continue; }   // one sniper team an army
      if (T.cost > left - res) { i++; if (i > want.length * 2) break; continue; }
      const depth = type === 'arty' ? .15 : type === 'sniper' ? .35 : type === 'tank' ? .55 : .8, span = (b - a) - 5;
      const x = (t ? b - 2.5 : a + 2.5) + f * span * (depth * (.6 + Math.random() * .4)), z = ZZ[0] + 5 + Math.random() * (ZZ[1] - ZZ[0] - 10);
      if (!canPlace(type, t, x, z)) continue;
      actions.place(type, t, x, z); left -= T.cost; i++; if (type === 'sniper') snipers++;
    }
  };
  fill(keep); autoPlans(t, from);
  // engineers, for the first building the side was sent to take: they blow the wall that faces their zone (never one
  // with a door in it) and the squad sent there goes in through the hole. With no building to take, the money is spent
  const occ = G.placements.find(p => p.team === t && (p.occ ?? -1) >= 0), w = keep && occ && wallFacing(occ.occ, (a + b) / 2, (ZZ[0] + ZZ[1]) / 2, true);
  let sappers = false;
  for (let k = 0; w && left >= keep && k < 30 && !sappers; k++) {
    const x = (t ? b - 2.5 : a + 2.5) + f * ((b - a) - 5) * (.7 + Math.random() * .3), z = Math.min(ZZ[1] - 5, Math.max(ZZ[0] + 5, (w.nx ? w.z : (sites[w.si].z0 + sites[w.si].z1) / 2) + (Math.random() - .5) * 16));
    if (!canPlace('engineer', t, x, z)) continue;
    actions.place('engineer', t, x, z);
    if (actions.addBreach(G.placements.at(-1).grp, 0, 0, w) === 'breach') { left -= keep; sappers = true; }
    else { const p = G.placements.at(-1); removeGroupAt(p.x, p.z, t); syncPlacements(); break; }
  }
  if (keep && !sappers) { const n = G.placements.length; fill(0); autoPlans(t, n); }
  refresh();
}

// plans for the squads auto-fill placed (guns stay put): about a third hold where they stand, 40 % swing round a flank,
// and up to two infantry squads a side take the buildings on their own half nearest the middle
function autoPlans(t, from) {
  const mid = MAP_M / 2, front = ZONES[t][t ? 0 : 1], efront = ZONES[1 - t][t ? 1 : 0];
  let held = G.placements.filter(p => p.team === t && (p.occ ?? -1) >= 0).length;
  const offSite = (x, z) => { for (let k = 0; k < 9 && siteAt(x, z) >= 0; k++) z += z < mid ? -1 : 1; return z; };   // a flank point never lands on a building
  for (const p of G.placements.slice(from)) {
    if (p.type === 'arty' || p.type === 'sniper') continue;   // guns stay put; snipers find their own perch
    const r = Math.random();
    if (r < .35) continue;
    if (r >= .75 && TYPES[p.type].kind === 'inf' && held < 2) {
      let best = -1, bd = 1e9;
      sites.forEach((s, i) => {
        const cx = (s.x0 + s.x1) / 2, d = Math.abs(cx - mid);
        if ((cx < mid) === (t === 0) && s.slots.length && d < bd && !G.placements.some(q => q.team === t && q.occ === i)) { bd = d; best = i; }
      });
      if (best >= 0 && actions.addPoint(p.grp, (sites[best].x0 + sites[best].x1) / 2, (sites[best].z0 + sites[best].z1) / 2) === 'occupy') { held++; continue; }
    }
    const fz = (Math.random() < .5 ? 18 : MAP_M - 18) + Math.random() * 8 - 4;
    for (const [x, z] of [[front, fz], [mid, fz], [efront, p.z]]) actions.addPoint(p.grp, x, offSite(x, z));
    // Keep the generated endpoint by reference. Editing the route replaces it.
    if (p.route?.length) p.autoEnd = p.route.at(-1);
  }
}

// a stand-off: no one has seen anyone for 90 s from the start, or 60 s since the last contact. The stronger side (both,
// within 5 %) leaves its buildings and perches and goes looking; it fires once a quiet spell, contact re-arms it
function stalemate() {
  if (G.endT) return;
  const s = stats.seenT, quiet = s < 0 ? G.time : G.time - s;
  if (quiet < (s < 0 ? 90 : 60) || G.attackT != null && s <= G.attackT) return;
  const s0 = strength(0), s1 = strength(1), both = Math.abs(s0 - s1) <= .05 * Math.max(s0, s1);
  for (const t of both ? [0, 1] : [s0 > s1 ? 0 : 1]) releasePlans(t, units);
  say(both ? 'Both sides go on the attack' : `${s0 > s1 ? 'Blue' : 'Red'} goes on the attack`, 2.6);
  G.attackT = G.time;
}

function fogFit() { scene.fog.near = 170; scene.fog.far = 900; }

// ───────────────────────── loop
let last = performance.now(), acc = 0, fpsT = 0, fpsN = 0, fps = 60, frameN = 0, slowN = 0, pxr = Math.min(devicePixelRatio, 2);
// Rendering can adapt without changing the number of simulated units or the game clock.
let quality = 'auto', fastN = 0;
const gl = renderer.getContext();
const maxSide = Math.min(renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
function pixelLimit() {
  const requested = quality === 'max' ? 2 : quality === 'performance' ? .8 : Math.min(devicePixelRatio, 2);
  const pixels = quality === 'max' ? 12582912 : quality === 'performance' ? 2073600 : 8388608;
  return Math.min(requested, Math.sqrt(pixels / Math.max(1, innerWidth * innerHeight)), maxSide / Math.max(1, innerWidth, innerHeight));
}
function setQuality(mode) {
  if (!['auto','performance','max'].includes(mode)) return;
  quality = mode; slowN = fastN = 0;
  const size = Math.min(maxSide, mode === 'performance' ? 2048 : 4096);
  if (sun.shadow.mapSize.x !== size) {
    sun.shadow.mapSize.set(size, size);
    sun.shadow.map?.dispose(); sun.shadow.map = null; S.shadowDirty = true;
  }
  pxr = pixelLimit(); resize();
  try { localStorage.setItem('vf.graphics', mode); } catch {}
}
let objOn = false, objT = 0;
function tick(rdt) {
  if(run?.state.cards) return;
  if (obj.on !== objOn || obj.on && (objT -= rdt) <= 0) { objOn = obj.on; objT = .25; showObjs(obj.on ? objLines() : null); }   // the objective lines, four times a second
  let sp = G.phase === 'battle' ? G.speed : 1;
  if (G.slowT > 0) { G.slowT -= rdt; sp *= .3; }
  const dt = rdt * sp;
  if (G.phase === 'battle' && dt > 0) { const t0 = performance.now(); stepBattle(dt); pendingOrders();
    if (!G.mission && G.time >= shelterAt) {
      shelterAt = G.time + 1;
      tryShelter(G.placements.filter(p => p.team === 1 && units.some(u => u.alive && u.grp === p.grp)), units, G.mode === 'skirmish');
    }
    if (G.mode === 'skirmish') { stepPosts(dt); stepSkirmish(dt, units); stepBuildings(dt, units); stepProduction(dt, produce); stepCommander(dt, 1, red); } if (G.mission && !G.endT) stepWaves(dt, waveApi); if (G.mission && G.mode !== 'skirmish') stepPosts(dt); if (G.mission && G.mode !== 'skirmish' && buildings.length) stepBuildings(dt, units); stepMarks(dt); G.battleMs += performance.now() - t0; G.battleN++; G.time += dt; }
  runTimers(dt);
  acc += dt; let steps = 0; const maxS = Math.ceil(4 * Math.max(1, sp));
  while (acc >= STEP && steps < maxS) { stepChunks(STEP); stepParticles(STEP); acc -= STEP; steps++; }
  if (steps === maxS) acc = 0;
  afterPhysics(dt); stepDead(dt);
  matter.step(dt);
  if (S.crushT > 0 && (S.crushT -= dt) <= 0) S.structDirty = true;
  S.solveWait -= rdt;
  if (S.structDirty && S.solveWait <= 0) {
    const t0 = performance.now(); solve(); S.solveMs = performance.now() - t0; S.solveWait = Math.min(.45, S.solveMs * .003);
    S.structDirty = anyDirty(); if (!S.structDirty) S.blast = null;
  }
  stepDust(dt); stepFx(dt); stepFires(dt); stepSmoke(dt); if (G.phase === 'battle') stepFlares(dt);
  navRows(G.phase === 'battle' ? 3 : 1);
  if (G.phase === 'battle') {
    const a0 = alive(0), a1 = alive(1), w = G.mode === 'skirmish' && !G.mission && !G.endT ? skirmishWinner(dt, units, buildings) : null;
    if (G.mission) { if (G.mode !== 'skirmish' && SK.points.length) stepPoints(dt, units); const res = stepObjectives(dt); if (res && !G.endT) { G.endT = .01; G.slowT = 1.6; G.win = res.win ? 0 : 1; } }   // a mission: its objectives decide it
    else if (G.mode === 'skirmish') { if (w != null) { G.endT = .01; G.slowT = 1.6; G.win = w; } }   // a skirmish: until a side is out (skirmishWinner), no time limit
    else if (run) {
      if (!G.endT) {
        const winner=run.step(dt);
        if(winner!=null){ G.endT=.01; G.win=winner; G.slowT=1.6; }
      }
    }
    else if (landing.points.length) {
      if (!G.endT) {
        const objective = stepLanding(dt,units);
        const winner = !a0 || !a1 ? (a0 ? 0 : a1 ? 1 : -1) : objective;
        if (winner!=null) { G.endT=.01; G.slowT=1.6; G.win=winner; }
      }
    }
    else if (stalemate(), (!a0 || !a1) && !G.endT) { G.endT = .01; G.slowT = 1.6; G.win = a0 ? 0 : a1 ? 1 : -1; }
    else if (G.time > (LARGE ? 600 : 300) && !G.endT) { const s0 = strength(0), s1 = strength(1); G.endT = .01; G.win = s0 > s1 * 1.05 ? 0 : s1 > s0 * 1.05 ? 1 : -2; }   // five minutes in, the stronger side has it
    if (G.endT && (G.endT += rdt) > 3.2) { G.phase = 'over'; refresh(); if (G.cp) debrief(); else { showEnd(G.win, G.time, G.blocks0 - LS.m.count - LG.m.count); if(run){
      const w=run.state;
      document.getElementById('endT').textContent=G.win===0?'Operation complete':'Line broken';
      document.getElementById('endP').textContent=w.name+' / Wave '+w.wave+' of 5 / '+w.history.length+' cards played';
      document.getElementById('edit').textContent='Main menu';
    }
    if (landing.points.length) reportLanding(G.win,!alive(0)||!alive(1)); } }
  }
}

// a squad bought from building b comes out of its door (the nearest room there) and goes to the rally point, to hold:
// its group, or -1 when there is no room yet
function produce(b, type) {
  const [x, z, nx, nz] = doorSpot(b), T = TYPES[type].kind === 'inf' ? 1.6 : 3.2;
  for (const k of [0, 1, 2, 3]) for (const s of [0, 1, -1, 2, -2]) {
    const px = x + nx * k * T - nz * s * T, pz = z + nz * k * T + nx * s * T;
    if (!canStand(type, b.team, px, pz)) continue;
    const [rx, rz] = b.rally || [x + nx * 6, z + nz * 6], q = snap(rx, rz);
    SK.built[b.team]++;
    return spawnSquad(b.team, type, px, pz, q ? [q] : []);
  }
  return -1;
}
// a squad brought onto the board in battle (bought, or a wave): placed at (x, z), its placement kept, and its route
// (if any) started; its group
function spawnSquad(team, type, x, z, route) {
  const grp = placeSquad(type, team, x, z), p = { type, team, x, z, grp, route };
  G.placements.push(p); startPlan(p, units);
  return grp;
}
// in battle a placement follows its squad: its leader, and the waypoints already reached (drawn no more)
// what each side's tanks, rocket teams and howitzers may fire on when no enemy man is in reach: the other side's
// buildings (a skirmish's), each as a mark at its middle; refreshed twice a second
const POSTS = [[], []]; let postT = 0, postN = 0;
// a mission's building to bring down: each burst by blue against it (a rocket counts 1, a shell or a charge a little
// more) wears it down; at DOWN_HP it is blown down
const DOWN_HP = 24;
onBlast.f = (x, y, z, w, team) => {
  if (team !== 0 || !G.mission || G.phase !== 'battle' || w === WPN.rocket || w === WPN.shell) return;   // those count going in
  for (const o of G.mission.objectives) for (const i of o.sites || []) {
    const s = sites[i]; if (!s || s.dead || x < s.x0 - 1.5 || x > s.x1 + 1.5 || z < s.z0 - 1.5 || z > s.z1 + 1.5) continue;
    s.hits = (s.hits || 0) + w.dmg / 120; if (s.hits >= DOWN_HP) demolish(i);
  }
};
onBlast.into = (post, w, team) => {
  const i = post.site, s = sites[i]; if (team !== 0 || !G.mission || G.phase !== 'battle' || !s || s.dead) return;
  s.hits = (s.hits || 0) + w.dmg / 120; if (s.hits >= DOWN_HP) demolish(i);
};
function demolish(i) {   // the building comes down: bursts through it, floor by floor, and the solver does the rest
  const s = sites[i]; retireDoors(i);
  for (let y = 1; y < 9; y += 2.5) for (let x = s.x0 + 1.5; x < s.x1 - 1; x += 3) for (let z = s.z0 + 1.5; z < s.z1 - 1; z += 3) blast(x, y, z, WPN.arty, -1, null);
  hotspot((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, 1);
}
const postOf = b => { const p = b.post ||= { id: -1 - postN++, x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, y: null, team: b.team, kind: 'post', type: 'post', T: { r: 1 }, alive: true, seen: [false, false], spotT: -99, flashT: -99, slot: null, pinned: false }; p.alive = !b.dead; return p; };
siege.posts = t => POSTS[t];
function stepPosts(dt) {
  if ((postT -= dt) > 0) return; postT = .5;
  for (let t = 0; t < 2; t++) POSTS[t] = G.mode === 'skirmish' || (G.mission && t === 0) ? buildings.filter(b => b.team !== t && !b.dead).map(postOf) : [];
  if (G.mission && G.mode !== 'skirmish') for (const o of G.mission.objectives) for (const i of o.sites || []) {   // a mission's building to bring down
    const s = sites[i]; if (s && !s.dead && siteAlive(i)) POSTS[0].push(Object.assign(postOf(s), { lift: 2, box: [s.x0, s.z0, s.x1, s.z1], site: i }));
  }
}
// orders kept for engineers who were setting a charge: given once it has blown
function pendingOrders() {
  for (const p of G.placements) if (p.pending && !busy(p.grp)) { const o = p.pending; delete p.pending; command([p.grp], o.x, o.z, o.pts); }
}
function follow() {
  for (const p of G.placements) {
    const pl = plans.get(p.grp), L = pl?.leader?.alive ? pl.leader : units.find(u => u.grp === p.grp && u.alive); if (!L) continue;
    p.x = L.x; p.z = L.z; p.done = pl ? Math.min(pl.i, (p.route || []).length) : 0;
  }
}
const query=new URLSearchParams(location.search);
const run=query.get('front')==='waves' ? operation(query.get('op'),G,actions) : null;
const play = new URLSearchParams(location.search).get('play');
if (MAP_M > 160 && new URLSearchParams(location.search).get('map') === 'valley') G.map=1;
if(run) G.map=run.map;
const clash = MAP_M > 160 && new URLSearchParams(location.search).get('start') === 'clash';
const opening = !LARGE && !['battle','skirmish','campaign'].includes(play);
let cinema, stillFrame = false;
function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = Math.max(0, (now - last) / 1000), rdt = Math.min(.05, elapsed); last = now; frameN++;
  if (document.hidden) return;
  if (cinema) {
    const dt = cinema(rdt);
    if (!dt && stillFrame) return;
    stillFrame = !dt;
    if (dt) tick(dt);
    cam.shake = 0;
    stepCam(dt, dt);
    draw();
  } else {
    tick(rdt);
    stepCam(rdt * (G.slowT > 0 ? .6 : 1), rdt);
    trackMix(cam);
    stepGhost(); draw(); stepMsg(rdt); stepWorldUI();
    stepCut(G.cut); drawLanding(G.phase,G.time,G.plansOn); drawFlags(run ? run.state.flags : landing.points.length ? landing.points : SK.points, now / 1000); drawMarks(now / 1000); drawPins(now / 1000); drawRising(buildings, now / 1000);
    const fp = G.phase === 'battle' && ui.build && ui.hover; drawFootprint(fp ? ui.build : null, fp && ui.hover[0], fp && ui.hover[1], fp && canBuild(0, ui.build, ui.hover[0], ui.hover[1]) === true);
    if (G.phase === 'battle') follow();
    const war = G.phase === 'battle', bs = war && ui.bsel && !ui.bsel.dead ? ui.bsel : null, picked = war && (ui.group.length || bs) && !G.plansOn;   // in battle the selected squads' orders show
    const rally = bs ? (() => { const [x, z, nx, nz] = doorSpot(bs); return [{ team: bs.team, x, z, grp: -99, route: [bs.rally || [x + nx * 6, z + nz * 6]] }]; })() : [];   // a selected building: the way to its rally point
    drawRoutes((picked ? G.placements.filter(p => ui.group.includes(p.grp)) : G.cp ? G.placements.filter(p => p.team === 0) : G.placements).concat(rally), bs ? [-99] : ui.group,   // the campaign: red's plans are the enemy's
      G.phase === 'setup' ? 1 : picked ? .9 : G.plansOn ? .6 : war ? Math.max(0, 1 - G.time / 2) : 0,
      (G.phase === 'setup' || war) && ui.group.length ? ui.aim : null, G.phase === 'setup' || war ? ui.draft : null, G.phase !== 'setup');   // routes fade out as the battle starts
  }
  stepFront(!cinema && frontWanted({ phase: G.phase, mode: G.mode, run }), rdt, units);   // the front line: display only
  if (run) {
    drawWaveUI(G.phase==='over'?null:run.state);
    drawScenery(G.time,G.map);
  }
  drawSurf(now/1000);
  uploadLayers();
  const moving = G.phase === 'battle' || chunks.length > 0 || getPc() > 0;
  if (S.shadowDirty || (moving && frameN % (quality === 'max' ? 1 : quality === 'performance' || fps < 40 ? 3 : 1) === 0)) { renderer.shadowMap.needsUpdate = true; S.shadowDirty = false; }
  renderFrame(zoomK());
  if (!cinema && G.phase !== 'setup') drawBattle(G.time, G.speed, G.mode === 'skirmish');
  fpsN++; if ((fpsT += Math.min(1, elapsed)) > .5) {
    fps = Math.round(fpsN / fpsT); fpsT = fpsN = 0;
    if (quality === 'auto' && !document.hidden) {
      slowN = fps < 30 && pxr > .65 ? slowN + 1 : 0;
      fastN = fps >= 55 && pxr < pixelLimit() ? fastN + 1 : 0;
      if (slowN >= 4 || fastN >= 10) {
        pxr = slowN ? Math.max(.65, pxr * .8) : Math.min(pixelLimit(), pxr * 1.15);
        slowN = fastN = 0; resize();
      }
    }
    document.getElementById('renderInfo').textContent = fps + ' fps · ' + renderer.domElement.width + ' × ' + renderer.domElement.height;
    if (statsOn) document.getElementById('stats').textContent = `${fps} fps · ${(LS.m.count + LG.m.count).toLocaleString()} blocks · ${chunks.length} bodies · ${units.filter(u => u.alive).length} units`;
  }
}
let statsOn = false;
addEventListener('keydown', e => { if (e.code === 'Backquote') { statsOn = !statsOn; document.getElementById('stats').hidden = !statsOn; } });

// ───────────────────────── boot
renderer.shadowMap.autoUpdate = false;
let savedQuality;
try { savedQuality = localStorage.getItem('vf.graphics'); } catch {}
setQuality(['max','performance'].includes(savedQuality) ? savedQuality : 'auto');
addEventListener('resize', resize);
const wake = () => { if (!opening) audioInit(); }; addEventListener('pointerdown', wake, true); addEventListener('keydown', wake, true);
groundSetup();
S.tod = 0; setTod(0); fogFit();
makeThumbs();
initUI(actions);
if (!opening) { bindCam(renderer.domElement); bindBoard(renderer.domElement); bindKeys(); }
resetWorld(); setPhase('setup'); frameMap();
if (LARGE && !run) {
  ui.budget = 2;
  // An editable opening. The first wave starts on the sand, the second behind it.
  const rows = MASS ? 20 : 12;
  const forts = sites.map((s,i)=>({s,i})).filter(({s})=>s.kind==='bunker').sort((a,b)=>a.s.z0-b.s.z0);
  let turret=0;
  for (let i = 0; i < rows; i++) {
    const z = MAP_M > 160 ? 14 + Math.round(i*(MAP_M-28)/(rows-1)) : MASS ? 12 + i * 7 : 14 + i * 12;
    for (const [team, x, type] of [
      [0, 30, 'rifle'], [0, 22, 'rifle'], [0, 17, 'rifle'], [0, 12, i % 4 === 1 ? 'tank' : 'rifle'],
      [1, 129, 'rifle'], [1, 136, 'rifle'], [1, 143, 'rifle'], [1, 149, i % 4 === 1 ? 'tank' : 'rifle'],
    ]) {
      const row = z + (x === 17 || x === 143 ? 4 : x === 30 || x === 129 ? -3 : 0);
      if (forts.length===3) {
        if (team && type==='tank' && turret<forts.length) {
          const {s,i:si}=forts[turret++];
          actions.place(type, team, (s.x0+s.x1)/2,(s.z0+s.z1)/2);
          const p=G.placements.at(-1);
          p.mount=si; mountEmplacement(p.grp,si);
          continue;
        }
        if (team && x===129 && i<3) {
          const {s,i:si}=forts[i], z0=(s.z0+s.z1)/2;
          if (canStand(type,team,58,z0)) {
            actions.place(type,team,58,z0);
            Object.assign(G.placements.at(-1),{forward:true,coastal:true,occ:si});
            continue;
          }
        }
        if (team && x===129 && i>=3 && i<9) {
          const pass=((i-3)%3+1)*40, line=i<6?63:70;
          if (canStand(type,team,line,pass)) {
            actions.place(type,team,line,pass);
            Object.assign(G.placements.at(-1),{forward:true,coastal:true});
            continue;
          }
        }
        if (!team && x===22 && i===2 && canPlace('rocket',team,21,row) && canPlace('rocket',team,23,row)) {
          actions.place('rocket',team,21,row); actions.place('rocket',team,23,row);
          continue;
        }
      }
      // Forward squads meet in the streets while the main armies approach.
      if (clash && (x===30 || x===129) && i<5) {
        const a=team?121:103, b=G.map ? [56,91,112,133,168][i] : 40+i*36;
        if (canStand(type,team,a,b)) {
          actions.place(type,team,a,b);
          G.placements.at(-1).forward=true;
          continue;
        }
      }
      const at = team ? x + MAP_M - 160 : x;
      // Split a few six-person placements into two autonomous three-person teams.
      if ((x === 17 || x === 143) && i % 6 === 2 &&
          canPlace('engineer', team, at-1, row) && canPlace('engineer', team, at+1, row)) {
        actions.place('engineer', team, at-1, row);
        actions.place('engineer', team, at+1, row);
        continue;
      }
      if (!canPlace(type, team, at, row)) continue;
      actions.place(type, team, at, row);
      if (MAP_M > 160) continue;
      const p = G.placements.at(-1);
      if (team && x === 136) {
        if (forts.length===3 && i%2===1) {
          const pass=Math.min(3, Math.max(1,Math.round(z/40)))*40;
          actions.addPoint(p.grp,59,pass+(i%3-1)*1.5); p.crossing=true;
        }
        else if (i % (MASS ? 6 : 4) === (MASS ? 3 : 2)) actions.addPoint(p.grp, 96, 33 + Math.floor(i / (MASS ? 6 : 4)) * 40);
        else actions.addPoint(p.grp, 98, z);
      }
      if (!team && x === 22) {
        const pass = Math.min(3, Math.max(1,Math.round(z/40)))*40;
        actions.addPoint(p.grp,59,pass+(i%3-1)*1.5); p.crossing=true;
      }
      if (p.route?.length) p.autoEnd = p.route.at(-1);
    }
  }
  resetLanding(G.placements);
  refresh(); if (!landing.points.length) say(MAP_M > 160 ? MAPS[G.map].name + ' · 224 × 224 · Space to simulate' : 'Beachhead · 160 × 160 · Command either side or press Space to simulate', 6);
}
// A portrait phone sees the battle along its long axis, blue in the foreground.
function orientBoard() {
  if (innerWidth < innerHeight) {
    cam.gyaw = -Math.PI / 2; cam.gpitch = .65; cam.gdist = MAP_M * 1.87;
  } else {
    cam.gyaw = LARGE ? -.22 : -.62; cam.gpitch = LARGE ? .78 : .86; cam.gdist = LARGE ? MAP_M * 1.5125 : 92;
  }
}
orientBoard();
if(run){
  document.body.dataset.frontlines='';
  const deploy=i=>{run.deploy(i);refresh();drawWaveUI(run.state);};
  initWaveUI(id=>{run.pick(id);drawWaveUI(run.state);},deploy);
  deploy(run.state.role==='Attack'?1:0);
}
matchMedia('(orientation: portrait)').addEventListener('change', () => { if (G.phase === 'setup') { orientBoard(); if(run) cam.gdist=innerWidth<innerHeight?204:146; } });
cam.tx = cam.gx; cam.tz = cam.gz; cam.dist = 160; cam.pitch = 1.2; cam.yaw = -1.4;   // the opening shot sweeps down onto the board
if (opening) {
  const { startTitle } = await import('./title.js?v=17');
  cinema = startTitle(actions, demolish);
} else if (play === 'campaign') actions.campaign();
else if (play === 'skirmish') actions.setMode(1);
await initTilt();
requestAnimationFrame(frame);
document.getElementById('boot').classList.add('gone');

// ───────────────────────── console and test hooks
window.RTS = {
  G, units, stats, actions, cam, TS, S, ui, landing, frontlines:run?.state,
  camera, toScreen,
  place: (type, team, x, z) => { if (G.mode === 'skirmish' || !canPlace(type, team, x, z)) return false; actions.place(type, team, x, z); refresh(); return true; },
  autofill: t => autofill(t),
  tick: (dt, n = 1) => { for (let i = 0; i < n; i++) tick(dt); draw(); },
  info: () => ({ phase: G.phase, map: MAPS[G.map].name, blue: alive(0), red: alive(1), blocks: LS.m.count + LG.m.count, bodies: chunks.length, shots: stats.shots, time: G.time, fps, quality, pxr }),
};
