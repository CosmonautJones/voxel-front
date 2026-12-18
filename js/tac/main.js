// ───────────────────────── Voxel Front: Tactics. A turn-based game on Voxel Front's table: the engine, the board,
// the frame loop. The rules live in rules.js and know nothing of any of this.
import * as THREE from 'three';
import { STEP } from '../constants.js';
import { S, hooks, fuelQ, timers, runTimers, touchUI, settings } from '../state.js';
import { renderer, scene, camera, sun, setTod, placeSun } from '../render.js';
import { audioInit, applyVolume } from '../audio.js';
import { W, ihReset, LS, LG, LAYERS, tX0, tX1, tZ0, tZ1, setGrid, resizeLayer, anyDirty, bakeAO, uploadLayers, matter } from '../world.js';
import { getPc, resetParticles, stepParticles, shed, dustMat, resetDust, stepDust, fx, resetFx, stepFx, stepFires } from '../fx.js';
import { solve, solveAll, chunks, stepChunks } from '../physics.js';
import { GRID, MAP_M } from '../rts/config.js';
import { groundSetup, zoneMeshes } from '../rts/map.js';
import { navAll, navRows } from '../rts/nav.js';
import { cam, stepCam, bindCam, zoomK, shake } from '../rts/camera.js';
import { TS, initTilt, resizeTilt, renderFrame } from '../rts/post.js';
import * as rules from './rules.js';
import * as board from './board.js';
import * as view from './view.js';
import * as ai from './ai.js';
const { nextAction } = ai;
import { KEY, pack, unpack } from './store.js';
import { ui, initUI, bindBoard, stepUI, lock, reset as resetUI, onEvents, openMenu, say } from './ui.js';

// mode: 'ai' (red is the computer) or '2p'. touched: something has been done in this game. rush: whatever is playing
// is being hurried to its end because a new game is waiting. abandon: the computer is to stop after its current action.
const G = { state: rules.newGame(), mode: 'ai', hot: 3, blocks0: 0, fast: 1, touched: false, rush: false, abandon: false, thinking: false, hurry: false };
const saved = kept();   // a game left unfinished last time
if (saved && saved.state.winner == null) { G.state = saved.state; G.mode = saved.mode; G.touched = true; }
const resuming = G.state === saved?.state;

// ───────────────────────── hooks the engine calls upward. There are no soldiers for falling blocks to land on: who
// is hurt, and by how much, is the rules' business.
Object.assign(hooks, {
  getSceneExt: () => 52, resize, shed, fx,
  getCombat: () => ({ npcN: 0, nP: null, vehicles: [], flares: [] }),
  bigFall: (c, m) => { shake(Math.min(1, m / 20000)); wake(4); },
});

// Nothing moves between actions, so the frame is only worked out and drawn while something is going on: wake(t)
// keeps it running for t more seconds.
export function wake(t = 1.5) { if (t > G.hot) G.hot = t; }

function resize() {
  const a = innerWidth / innerHeight;
  renderer.setSize(innerWidth, innerHeight);
  // a narrow lens for the miniature look; on an upright phone it opens up so the board is not a sliver
  camera.fov = a >= 1 ? 30 : Math.min(70, 2 * Math.atan(Math.tan(15 * Math.PI / 180) / a) * 180 / Math.PI);
  camera.aspect = a; camera.updateProjectionMatrix();
  dustMat.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
  resizeTilt(); wake();
}

// ───────────────────────── a fresh board for a game: empty the grid, build the map, settle it
export function resetWorld(state) {
  for (const c of chunks) { scene.remove(c.mesh); c.mesh.dispose(); }
  chunks.length = 0; resetParticles();
  for (const L of LAYERS) for (let c = 0, n = L.m.count; c < n; c++) W.mat[L.cell[c]] = 0;
  W.sup.fill(0, 0, W.yUse * W.NXZ); W.yUse = 0; ihReset();
  if (W.NX !== GRID) setGrid(GRID);
  for (const L of LAYERS) { L.m.count = 0; if (L.stress) L.stress.fill(0); resizeLayer(L, 65536); }
  resetDust(); tX0.fill(W.NX); tX1.fill(-1); tZ0.fill(W.NZ); tZ1.fill(-1); resetFx(); matter.reset(); fuelQ.length = 0; timers.length = 0;
  S.structDirty = false; S.solveWait = 0; S.peakLoad = 0; S.blast = null;
  board.buildBoard(state);
  bakeAO();
  for (const L of LAYERS) resizeLayer(L, L.m.count + (L.m.count >> 2) + 8192);
  solveAll(); navAll();
  G.blocks0 = LS.m.count + LG.m.count;
  const sc = sun.shadow.camera, ext = 52; placeSun(); sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.far = 260; sc.updateProjectionMatrix();
  view.clear(); view.sync(state);
  S.shadowDirty = true; wake(3);
}

// ───────────────────────── kept between visits: the game after every action, and two switches
const SET = KEY + '-set';
function keep() { try { localStorage.setItem(KEY, pack(G.state, G.mode)); } catch (e) { /* private browsing, or full: play on without it */ } }
function kept() { try { return unpack(localStorage.getItem(KEY)); } catch (e) { return null; } }
function saveSettings() { try { localStorage.setItem(SET, JSON.stringify({ mute: settings.mute, tilt: TS.on })); } catch (e) { /* as above */ } }
function loadSettings() {
  try { const o = JSON.parse(localStorage.getItem(SET) || '{}'); if (typeof o.mute === 'boolean') settings.mute = o.mute; if (typeof o.tilt === 'boolean') TS.on = o.tilt; } catch (e) { /* defaults */ }
  applyVolume();
}

// Start playing this game: the board is rebuilt to match it.
export function use(state, mode = G.mode) { G.state = state; G.mode = mode; G.touched = true; resetWorld(state); resetUI(); keep(); }
// A new game. If something is still playing (the computer's turn, an attack), it is hurried to its end first, never
// torn down under itself: a shell in the air belongs to the old board.
let starting = false;
export async function newGame(mode = 'ai') {
  if (starting) return; starting = true;
  try {
    G.abandon = G.rush = true;
    for (const t0 = performance.now(); (ui.locked || view.busy()) && performance.now() - t0 < 8000;) { wake(); await new Promise(r => setTimeout(r, 40)); }
    G.abandon = G.rush = false;
    const fresh = rules.newGame();
    if (!G.touched && rules.save(fresh) === rules.save(G.state)) { G.mode = mode; resetUI(); keep(); }   // the board is already set out for exactly this
    else use(fresh, mode);
    G.touched = false;
    onEvents([{ e: 'turn', team: 0, day: 1, income: fresh.funds[0], repaired: [] }]);
    const game = G.state; setTimeout(() => { if (G.state === game && game.day === 1 && ui.mode === 'idle' && !ui.locked) say('Tap one of your squads to move it', 4); }, 1900);
  } finally { starting = false; G.abandon = G.rush = false; }
}
// Carry out one action: the rules change the game, the board plays what happened, the interface is told.
// While it plays nothing else can be started. Throws if the rules refuse the action.
export async function act(action, opts = {}) {
  const game = G.state, events = rules.apply(game, action);
  G.touched = true; keep();   // at once: closing the page while it plays loses nothing
  const mine = !ui.locked; if (mine) lock(true);
  try { wake(2); await view.play(events, G.state, { ...opts, current: () => G.state }); }   // current: a new game may be started while this plays
  finally { if (mine) lock(false); }
  if (G.state === game) onEvents(events);
  wake(events.some(e => e.e === 'fire' || e.e === 'die' || e.e === 'collapse') ? 8 : 1.5);   // smoke and fires outlast the playing
  return events;
}
// Against the computer, red plays its whole turn before the board is handed back. (Also how a game that was closed
// during red's turn picks up again.)
async function computerPlays() {
  if (G.mode !== 'ai') return;
  const game = G.state, was = G.fast; G.hurry = false; G.thinking = true;
  try { while (!G.abandon && G.state === game && game.winner == null && game.turn === 1) { G.fast = Math.max(was, G.hurry ? 7 : 2.2); await act(nextAction(game), { follow: !G.hurry }); } }
  finally { G.fast = was; G.thinking = false; }
}
// a tap during the computer's turn: play the rest of it quickly
function hurry() { if (G.thinking && !G.hurry) { G.hurry = true; G.fast = Math.max(G.fast, 7); } }
export async function endTurn() {
  lock(true);
  try { await act({ a: 'end' }); await computerPlays(); } finally { lock(false); }
}
export async function resume() {
  if (G.mode !== 'ai' || G.state.turn !== 1 || G.state.winner != null || ui.locked) return;
  lock(true); try { await computerPlays(); } finally { lock(false); }
}

// ───────────────────────── loop
let last = performance.now(), acc = 0, fpsT = 0, fpsN = 0, fps = 60, frameN = 0, slowN = 0, pxr = Math.min(devicePixelRatio, 2);
function tick(dt) {
  runTimers(dt);
  acc += dt; let steps = 0;
  while (acc >= STEP && steps < 4) { stepChunks(STEP); stepParticles(STEP); acc -= STEP; steps++; }
  if (steps === 4) acc = 0;
  if (S.crushT > 0 && (S.crushT -= dt) <= 0) S.structDirty = true;
  S.solveWait -= dt;
  if (S.structDirty && S.solveWait <= 0) {
    const t0 = performance.now(); solve(); S.solveMs = performance.now() - t0; S.solveWait = Math.min(.45, S.solveMs * .003);
    S.structDirty = anyDirty(); if (!S.structDirty) S.blast = null;
  }
  stepDust(dt); stepFx(dt); stepFires(dt);
  navRows(2);
  if (timers.length || chunks.length || getPc() || S.structDirty) wake(2.5);
}
const camMoving = () => cam.drag || Object.values(cam.keys).some(Boolean) || cam.shake > .001 ||
  Math.abs(cam.gx - cam.tx) + Math.abs(cam.gz - cam.tz) + Math.abs(cam.gdist - cam.dist) > .01 || Math.abs(cam.gyaw - cam.yaw) + Math.abs(cam.gpitch - cam.pitch) > .0005;

function frame(now) {
  requestAnimationFrame(frame);
  const rdt = Math.min(.05, (now - last) / 1000); last = now;
  if (camMoving() || view.busy()) wake(.4);
  if (G.hot <= 0) return;   // nothing is happening: leave the last frame on the screen
  G.hot -= rdt; frameN++;
  tick(rdt);
  stepCam(rdt, rdt);
  const playing = view.step(rdt * G.fast * (G.rush ? 12 : 1)); if (stepUI(rdt)) wake(.3);
  uploadLayers();
  const moving = playing || chunks.length > 0 || getPc() > 0;
  if (S.shadowDirty || (moving && frameN % (fps < 40 ? 3 : 1) === 0)) { renderer.shadowMap.needsUpdate = true; S.shadowDirty = false; }
  renderFrame(zoomK());
  fpsN++; if ((fpsT += rdt) > .5) {
    fps = Math.round(fpsN / fpsT); fpsT = fpsN = 0;
    if (fps < 26 && pxr > .7) { if (++slowN >= 4) { slowN = 0; pxr *= .8; renderer.setPixelRatio(pxr); resize(); } } else slowN = 0;
  }
}

// ───────────────────────── boot
renderer.shadowMap.autoUpdate = false;
sun.shadow.mapSize.set(touchUI ? 2048 : 4096, touchUI ? 2048 : 4096); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
addEventListener('resize', resize);
for (const e of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart', 'touchmove']) addEventListener(e, () => wake(), { capture: true, passive: true });
const hear = () => audioInit(); addEventListener('pointerdown', hear, true); addEventListener('keydown', hear, true);
zoneMeshes.forEach(m => { m.visible = false; });   // the simulator's deployment zones
TS.amount = touchUI ? .35 : .45; TS.band = .2;      // a gentler miniature than the simulator's, sharp across more of the frame: this board has to be read
resize();
groundSetup();
S.tod = 0; setTod(0); scene.fog.near = 170; scene.fog.far = 900;
bindCam(renderer.domElement); bindBoard(renderer.domElement);
loadSettings();
initUI({ state: () => G.state, mode: () => G.mode, inProgress: () => G.touched && G.state.winner == null, act, endTurn, newGame, resume, hurry, wake, saveSettings });
resetWorld(G.state); resetUI();
// the table from the south, blue's corner nearest
// (an upright phone starts close in on blue's corner, so a square is big enough for a thumb)
const upright = innerWidth < innerHeight;
Object.assign(cam, upright ? { gx: MAP_M * .2, gz: MAP_M * .74, gyaw: -.3, gpitch: 1.0, gdist: 80 } : { gx: MAP_M * .42, gz: MAP_M * .6, gyaw: -.3, gpitch: 1.0, gdist: 100 });
Object.assign(cam, { tx: MAP_M / 2, tz: MAP_M / 2, yaw: -.9, pitch: 1.25, dist: 150 });   // the opening shot comes down onto it
await initTilt();
requestAnimationFrame(frame);
document.getElementById('boot')?.classList.add('gone');
openMenu(resuming);   // the way in: carry on with the game that was left, or start one

// ───────────────────────── console and test hook
window.TAC = {
  get state() { return G.state; }, G, rules, ai, board, view, ui, cam, TS, S, wake, use, newGame, endTurn, resume, do: act,
  get fast() { return G.fast; }, set fast(k) { G.fast = k; },
  toScreen: (x, y, z) => { const v = new THREE.Vector3(x, y, z).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
  tick: (dt, n = 1) => { for (let i = 0; i < n; i++) tick(dt); },
  info: () => ({ blocks: LS.m.count + LG.m.count, bodies: chunks.length, fps, hot: G.hot }),
};
