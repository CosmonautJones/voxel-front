// ───────────────────────── Voxel Front: Tactics. A turn-based game on Voxel Front's table: the engine, the board,
// the frame loop. The rules live in rules.js and know nothing of any of this.
import * as THREE from 'three';
import { STEP } from '../constants.js';
import { S, hooks, fuelQ, timers, runTimers, touchUI } from '../state.js';
import { renderer, scene, camera, sun, setTod, placeSun } from '../render.js';
import { audioInit } from '../audio.js';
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

const G = { state: rules.newGame(), mode: 'ai', hot: 3, blocks0: 0, fast: 1 };   // mode: 'ai' (red is the computer) or '2p'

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

// Start playing this game: the board is rebuilt to match it.
export function use(state, mode = G.mode) { G.state = state; G.mode = mode; resetWorld(state); }
// Carry out one action: the rules change the game, the board plays what happened. Throws if the rules refuse it.
export async function act(action, opts = {}) {
  const events = rules.apply(G.state, action);
  wake(2); await view.play(events, G.state, opts); wake(1.5);
  return events;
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
  const playing = view.step(rdt * G.fast);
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
TS.amount = touchUI ? .35 : .5;                     // a gentler miniature than the simulator's: this board has to be read
resize();
groundSetup();
S.tod = 0; setTod(0); scene.fog.near = 170; scene.fog.far = 900;
bindCam(renderer.domElement);
resetWorld(G.state);
// the table from the south, blue's corner nearest
const upright = innerWidth < innerHeight;
Object.assign(cam, { gx: MAP_M * .42, gz: MAP_M * .6, gyaw: -.3, gpitch: 1.0, gdist: upright ? 120 : 100 });
Object.assign(cam, { tx: MAP_M / 2, tz: MAP_M / 2, yaw: -.9, pitch: 1.25, dist: 150 });   // the opening shot comes down onto it
await initTilt();
requestAnimationFrame(frame);
document.getElementById('boot')?.classList.add('gone');

// ───────────────────────── console and test hook
window.TAC = {
  get state() { return G.state; }, G, rules, board, view, cam, TS, S, wake, use, do: act,
  get fast() { return G.fast; }, set fast(k) { G.fast = k; },
  toScreen: (x, y, z) => { const v = new THREE.Vector3(x, y, z).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
  tick: (dt, n = 1) => { for (let i = 0; i < n; i++) tick(dt); },
  info: () => ({ blocks: LS.m.count + LG.m.count, bodies: chunks.length, fps, hot: G.hot }),
};
