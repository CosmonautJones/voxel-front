// ───────────────────────── Voxel Front: Tactics. What is on the board: units, rings, markers, flags and tints, and
// the playing of what the rules say happened: walking, firing, falling, flags changing, a town coming down.
// The rules decide every number; this only shows them. After any playback the board is set from the game again
// (sync), so the two cannot drift apart.
import * as THREE from 'three';
import { scene, camera, renderer } from '../render.js';
import { VOXM, burst, puff, emit, fx, fires, voxBurst } from '../fx.js';
import { sample, boom, tone } from '../audio.js';
import { TEAMS } from '../rts/config.js';
import { soldierGeo, legGeo, makeTank, makeGun, SS } from '../rts/models.js';
import { groundAt } from '../rts/nav.js';
import { dig } from '../rts/terrain.js';
import { scorch, blood } from '../rts/map.js';
import { cam, shake, lookAt } from '../rts/camera.js';
import { N, TILE_M, UNITS, isBuilding, CAPTURE } from './data.js';
import { shown } from './rules.js';
import * as board from './board.js';

const I = (x, y) => y * N + x;
const SRGB = THREE.SRGBColorSpace;
const M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), M3 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), S1 = new THREE.Vector3(), C1 = new THREE.Color();
const YAX = new THREE.Vector3(0, 1, 0), ZAX = new THREE.Vector3(0, 0, 1);
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const REST = [Math.PI / 2, -Math.PI / 2];   // at rest blue faces east and red west, toward each other
const INF = { rifle: 1, rocket: 1, sniper: 1 };

// where each figure of a squad stands, in its own frame (x to its right, z ahead), and how many are left at a strength
const FORM = {
  rifle: [[0, .55], [-1.15, .45], [1.15, .45], [-.6, -.6], [.6, -.6]],
  rocket: [[0, .45], [-1, -.25], [1, -.25]],
  sniper: [[-.6, 0], [.6, 0]],
};
export const figuresFor = (type, hp) => hp <= 0 ? 0 : type === 'rifle' ? Math.ceil(shown(hp) / 2) : type === 'rocket' ? Math.ceil(shown(hp) * 3 / 10) : type === 'sniper' ? Math.ceil(shown(hp) / 5) : 1;

// ───────────────────────── meshes
const MAXF = 400;
const bodyIM = {}, legIM = [];
for (let t = 0; t < 2; t++) {
  for (const k of ['rifle', 'rocket', 'sniper']) { const m = new THREE.InstancedMesh(soldierGeo(t, k), VOXM, MAXF); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); bodyIM[t + k] = m; }
  const l = new THREE.InstancedMesh(legGeo(t), VOXM, MAXF * 2); l.count = 0; l.castShadow = true; l.frustumCulled = false; scene.add(l); legIM.push(l);
}
const flat = (geo, max, opts) => {
  const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, ...opts }), max);
  m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); m.count = 0; m.frustumCulled = false; scene.add(m); return m;
};
const ringIM = flat(new THREE.RingGeometry(.84, 1, 36).rotateX(-Math.PI / 2), 80, { opacity: .8 }); ringIM.renderOrder = 3;
const tintIM = flat(new THREE.PlaneGeometry(TILE_M - .35, TILE_M - .35).rotateX(-Math.PI / 2), N * N, { opacity: .46 }); tintIM.renderOrder = 2;
const cursor = (() => {   // a white frame round the chosen square
  const s = TILE_M / 2 - .1, sh = new THREE.Shape([[-s, -s], [s, -s], [s, s], [-s, s]].map(p => new THREE.Vector2(...p)));
  sh.holes.push(new THREE.Path([[-s + .3, -s + .3], [-s + .3, s - .3], [s - .3, s - .3], [s - .3, -s + .3]].map(p => new THREE.Vector2(...p))));
  const m = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff6d8, transparent: true, opacity: .95, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }));
  m.visible = false; m.renderOrder = 4; scene.add(m); return m;
})();
const MAXT = 120, tracerIM = new THREE.InstancedMesh(new THREE.BoxGeometry(.07, .07, 1).translate(0, 0, -.5), new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }), MAXT);
tracerIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXT * 3), 3); tracerIM.count = 0; tracerIM.frustumCulled = false; scene.add(tracerIM);
const slugIM = new THREE.InstancedMesh(new THREE.BoxGeometry(.16, .16, .6), new THREE.MeshStandardMaterial({ color: 0x3d4234, roughness: .6, metalness: .3 }), 40);
slugIM.count = 0; slugIM.frustumCulled = false; slugIM.castShadow = true; scene.add(slugIM);
const PCOL = [[1.6, 2.2, 3.2], [3.4, 1.7, .6]];

// a small card that always faces the camera, the same size on screen wherever it is, drawn over everything
function card(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = SRGB;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, sizeAttenuation: false }));
  s.renderOrder = 20; s.userData = { c, g: c.getContext('2d'), w, h, px: h / 2 }; scene.add(s); return s;
}
const uncard = s => { scene.remove(s); s.material.map.dispose(); s.material.dispose(); };
const sizeCard = (s, k) => { const d = s.userData; s.scale.set(d.px * d.w / d.h * k, d.px * k, 1); };   // k: world units per screen pixel at distance 1

// ───────────────────────── what the view holds
const U = new Map();          // unit id → what is drawn for it
const F = new Map();          // square index → its flag
let kinds = [];               // what each square is, as the board stands (a falling town changes it mid-play)
let tints = { blue: [], red: [], cursor: -1 }, tintDirty = true;
let playing = 0, speed = 1, clock = 0;
const waits = [], tweens = [], shots = [], pops = [];
const wait = s => new Promise(r => waits.push({ t: s, r }));
const tween = (d, f) => new Promise(r => tweens.push({ t: 0, d, f, r }));
const ease = k => k * k * (3 - 2 * k);

function badge(u) {   // the unit's marker: its side's colour, and its strength once that is below ten
  const n = shown(u.hp), key = `${n}${u.done ? 'd' : ''}`; if (u.badgeKey === key) return; u.badgeKey = key;
  const { g, w, h } = u.badge.userData, col = TEAMS[u.team].ui;
  g.clearRect(0, 0, w, h); g.globalAlpha = u.done ? .55 : 1;
  if (n < 10) {
    g.fillStyle = 'rgba(17,21,27,.92)'; g.beginPath(); g.roundRect(10, 4, w - 20, h - 8, 14); g.fill();
    g.lineWidth = 5; g.strokeStyle = col; g.stroke();
    g.fillStyle = '#f4f1e8'; g.font = '800 40px "Barlow Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), w / 2, h / 2 + 3);
  } else {
    g.fillStyle = 'rgba(17,21,27,.9)'; g.beginPath(); g.arc(w / 2, h / 2, 15, 0, 7); g.fill();
    g.fillStyle = col; g.beginPath(); g.arc(w / 2, h / 2, 10, 0, 7); g.fill();
  }
  g.globalAlpha = 1; u.badge.material.map.needsUpdate = true;
}
function make(su) {
  const u = { id: su.id, type: su.type, team: su.team, x: su.x, y: su.y, hp: su.hp, done: su.done, px: 0, pz: 0, h: REST[su.team], aim: REST[su.team], pitch: 0, recoil: 0,
    moving: 0, walkT: Math.random() * 6, n: figuresFor(su.type, su.hp), scale: 1, model: null, badge: card(72, 56), badgeKey: '' };
  u.badge.userData.px = 26;
  if (su.type === 'tank') { u.model = makeTank(su.team); scene.add(u.model.g); }
  if (su.type === 'arty') { u.model = makeGun(su.team); scene.add(u.model.g); }
  [u.px, u.pz] = board.standOn(kinds[I(su.x, su.y)], su.x, su.y);
  U.set(su.id, u); badge(u); return u;
}
function drop(u) { if (u.model) scene.remove(u.model.g); uncard(u.badge); U.delete(u.id); }

function flagFor(k) {
  const x = k % N, y = (k / N) | 0, at = board.flagAt(kinds[k], x, y), big = kinds[k] === 'hq' ? 1.5 : 1;
  const g = new THREE.Group(), pole = new THREE.Mesh(new THREE.BoxGeometry(.09, 2.3, .09), new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: .7 }));
  const cloth = new THREE.Mesh(new THREE.BoxGeometry(1.15, .72, .07), new THREE.MeshStandardMaterial({ roughness: .8, emissiveIntensity: .25 }));
  pole.position.y = 1.15; cloth.position.set(.62, 1.9, 0); pole.castShadow = cloth.castShadow = true;
  g.add(pole, cloth); g.position.set(at[0], at[1], at[2]); g.scale.setScalar(big); g.rotation.y = -.3; scene.add(g);
  const f = { k, x, y, owner: -2, cap: CAPTURE, g, cloth, num: null }; F.set(k, f); return f;
}
const FLAGC = [0x4f8ff7, 0xf0603f];
function dress(f, owner, cap) {
  if (f.owner !== owner) { f.owner = owner; const c = owner < 0 ? 0xdedad0 : FLAGC[owner]; f.cloth.material.color.setHex(c); f.cloth.material.emissive.setHex(c); }
  if (f.cap !== cap || (cap < CAPTURE) !== !!f.num) {
    f.cap = cap;
    if (cap >= CAPTURE) { if (f.num) { uncard(f.num); f.num = null; } return; }
    if (!f.num) { f.num = card(96, 56); f.num.userData.px = 24; }
    const { g, w, h } = f.num.userData; g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(17,21,27,.92)'; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 12); g.fill(); g.lineWidth = 4; g.strokeStyle = '#ffc04a'; g.stroke();
    g.fillStyle = '#ffc04a'; g.font = '800 34px "Barlow Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(`⚑ ${cap}`, w / 2, h / 2 + 2);
    f.num.material.map.needsUpdate = true;
  }
}
function unflag(k) { const f = F.get(k); if (!f) return; scene.remove(f.g); if (f.num) uncard(f.num); F.delete(k); }

// Set the board from the game: units where and as strong as the rules say, flags as owned.
export function sync(state) {
  kinds = state.tiles.map(q => q.t);
  const seen = new Set();
  for (const su of state.units) {
    seen.add(su.id); let u = U.get(su.id);
    if (u && (u.type !== su.type || u.team !== su.team)) { drop(u); u = null; }   // another game's unit with the same number
    u ||= make(su);
    Object.assign(u, { x: su.x, y: su.y, hp: su.hp, done: su.done, n: figuresFor(su.type, su.hp), h: REST[su.team], aim: REST[su.team], pitch: 0, moving: 0, scale: 1 });
    [u.px, u.pz] = board.standOn(kinds[I(su.x, su.y)], su.x, su.y); badge(u);
  }
  for (const u of [...U.values()]) if (!seen.has(u.id)) drop(u);
  state.tiles.forEach((q, k) => { if (isBuilding(q.t)) dress(F.get(k) || flagFor(k), q.owner, q.cap); else unflag(k); });
  tintDirty = true;
}
// forget everything drawn: another game is about to be set out
export function clear() { for (const u of [...U.values()]) drop(u); for (const k of [...F.keys()]) unflag(k); for (const p of pops.splice(0)) uncard(p.s); shots.length = 0; tint(); }
export const units = () => [...U.values()].map(u => ({ id: u.id, x: u.x, y: u.y, hp: u.hp, done: u.done, figures: INF[u.type] ? u.n : 1, px: u.px, pz: u.pz }));
export const flags = () => [...F.values()].map(f => ({ x: f.x, y: f.y, owner: f.owner, cap: f.cap }));
export const busy = () => playing > 0 || waits.length > 0 || tweens.length > 0 || shots.length > 0 || pops.length > 0;
export function setSpeed(k) { speed = k; }

// Tint squares: blue where the chosen unit can go, red what it can hit; cursor: the chosen square's index, or -1.
export function tint(blue = [], red = [], cur = -1) { tints = { blue, red, cursor: cur }; tintDirty = true; }

// ───────────────────────── effects
function pop(text, x, y, z, col) {
  const s = card(128, 64); s.userData.px = 30;
  const { g, w, h } = s.userData; g.font = '800 48px "Barlow Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 8; g.strokeStyle = 'rgba(17,21,27,.95)'; g.strokeText(text, w / 2, h / 2); g.fillStyle = col; g.fillText(text, w / 2, h / 2);
  s.material.map.needsUpdate = true; s.position.set(x, y, z); pops.push({ s, t: 0, y });
}
function gore(x, z, team) {   // a figure comes apart into the blocks it is built from
  const y = groundAt(x, z), P = TEAMS[team].pal;
  for (let k = 0; k < 16; k++) {
    C1.setHex(k < 8 ? P.uni : k < 11 ? P.helm : k < 13 ? 0xe0b48e : 0x8a1410);
    emit(x + (Math.random() - .5) * .4, y + .3 + Math.random() * 1.3, z + (Math.random() - .5) * .4, (Math.random() - .5) * 5, 2 + Math.random() * 4.5, (Math.random() - .5) * 5, C1.r, C1.g, C1.b, .07 + Math.random() * .05, false);
  }
  blood(x + (Math.random() - .5) * .5, y, z + (Math.random() - .5) * .5, .35 + Math.random() * .3);
}
function figureAt(u, k, out) {   // where the squad's k-th figure stands
  const [ox, oz] = FORM[u.type][k], c = Math.cos(u.h), s = Math.sin(u.h);
  out.x = u.px + ox * c + oz * s; out.z = u.pz - ox * s + oz * c; return out;
}
const fp = { x: 0, z: 0 };
// bring what is drawn of a unit down to a strength: figures fall, a number floats up
function wound(u, left, quiet) {
  const before = shown(u.hp), after = left > 0 ? shown(left) : 0;
  if (INF[u.type]) {
    const n = figuresFor(u.type, left);
    for (let k = u.n - 1; k >= n; k--) { figureAt(u, k, fp); gore(fp.x, fp.z, u.team); }
    if (u.n > n && !quiet) sample(Math.random() < .5 ? 'flesh' : 'gore', .5, { x: u.px, y: 1, z: u.pz }, .012);
    u.n = n;
  } else if (left < u.hp) { for (let k = 0; k < 10; k++) fx(u.px + (Math.random() - .5), 1.2, u.pz + (Math.random() - .5), (Math.random() - .5) * 5, 2 + Math.random() * 4, (Math.random() - .5) * 5, .3, .25, 1, 0); voxBurst(u.model.g, 2, 5, .1); }
  if (before > after) pop(`−${before - after}`, u.px, groundAt(u.px, u.pz) + 3.2, u.pz, '#ff8a6a');
  u.hp = Math.max(0, left); if (left > 0) badge(u);
}
function wreck(u) {   // a unit is gone
  if (INF[u.type]) { for (let k = u.n - 1; k >= 0; k--) { figureAt(u, k, fp); gore(fp.x, fp.z, u.team); } }
  else {
    const y = groundAt(u.px, u.pz); voxBurst(u.model.g, 45, 10, .16); burst(u.px, y + .8, u.pz, 1.3); puff(u.px, y + 1, u.pz, 10, 2, 4);
    fires.push([u.px, y + .4, u.pz, 6, .9]); scorch(u.px, u.pz, 3.2); shake(.5);
    if (!sample('blast', .8, { x: u.px, y: 1, z: u.pz }, .012)) boom(.7, 900, 1.4, { x: u.px, y: 1, z: u.pz }, .012);
  }
  drop(u);
}
// a shell, rocket or bullet lands. size: 0 a bullet, up to 1.6 a howitzer shell. wall: it hit a building (power 0..1)
function land(x, y, z, size, wall) {
  if (size <= 0) { if (wall != null) board.chip(x, y, z, 0); else puff(x, y + .1, z, 1, .2, .4); return; }
  if (wall != null) board.chip(x, y, z, wall);
  else if (!dig(x, z, .55 * size, .24 * size)) scorch(x, z, 1.2 * size + .3);
  burst(x, y + .3, z, .5 * size); puff(x, y + .3, z, 3 + (size * 4 | 0), size, 2 + size);
  for (let k = 0; k < 5 + size * 7; k++) { const a = Math.random() * 6.28, v = 2 + Math.random() * 4 * size; emit(x, y + .2, z, Math.cos(a) * v * .5, 3 + Math.random() * 5 * size, Math.sin(a) * v * .5, .32, .27, .18, .09 + Math.random() * .1, false); }
  const pos = { x, y, z }, big = size > 1.2;
  if (!sample(big ? 'blast' : Math.random() < .5 ? 'boom1' : 'boom2', big ? .9 : .6, pos, .012)) boom(big ? .8 : .5, big ? 900 : 1400, big ? 1.5 : .8, pos, .012);
  shake(Math.max(0, .35 * size * (1 - Math.hypot(x - cam.tx, z - cam.tz) / 70)));
}
// kind: 'bullet' | 'heavy' (a tank round) | 'slug' (rocket or shell, which arcs). Resolves when it arrives.
function shoot(kind, team, from, to, dur, arc = 0, smoke = false) {
  return new Promise(r => shots.push({ kind, team, from, to, dur, arc, smoke, t: 0, r }));
}

// ───────────────────────── playing events
async function turnTo(u, h, d = .16) { const h0 = u.h, dh = wrap(h - h0); if (Math.abs(dh) > .02) await tween(d, k => { u.h = h0 + dh * ease(k); }); }
async function aimTo(u, h, d = .2) { const a0 = u.aim, da = wrap(h - a0); if (Math.abs(da) > .02) await tween(d, k => { u.aim = a0 + da * ease(k); }); }

async function walk(u, path) {
  const per = u.type === 'tank' ? .17 : u.type === 'arty' ? .3 : .24;
  u.moving = 1;
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = [u.px, u.pz], [bx, bz] = board.standOn(kinds[I(path[i][0], path[i][1])], path[i][0], path[i][1]);
    const h = Math.atan2(bx - ax, bz - az), h0 = u.h, dh = wrap(h - h0);
    await tween(per, k => { u.px = ax + (bx - ax) * k; u.pz = az + (bz - az) * k; u.h = h0 + dh * Math.min(1, k * 3); u.aim = u.h; });
    u.x = path[i][0]; u.y = path[i][1];
  }
  u.moving = 0;
  await turnTo(u, REST[u.team]); u.aim = u.h;
}

async function fire(e, shelled) {
  const a = U.get(e.id), d = e.target != null ? U.get(e.target) : null; if (!a) return;
  const kind = kinds[I(e.tx, e.ty)], heavy = a.type === 'tank' || a.type === 'rocket' || a.type === 'arty';
  // where it lands: on the unit, or for anything that bursts and a building in the way, on the wall facing the gun
  const built = isBuilding(kind), wall = built ? (shelled ? 1 : heavy ? .22 : 0) : null;
  let tx, ty, tz;
  if (built && (heavy || !d)) [tx, ty, tz] = board.faceToward(kind, e.tx, e.ty, a.px, a.pz);
  else { tx = d ? d.px : board.centre(e.tx, e.ty)[0]; tz = d ? d.pz : board.centre(e.tx, e.ty)[1]; ty = groundAt(tx, tz) + (d && !INF[d.type] ? 1 : .6); }
  const face = Math.atan2(tx - a.px, tz - a.pz), dist = Math.hypot(tx - a.px, tz - a.pz), ay = groundAt(a.px, a.pz);
  const jig = s => (Math.random() - .5) * s, all = [];
  if (a.type === 'tank') {
    await aimTo(a, face);
    const mx = a.px + Math.sin(face) * 2.6, mz = a.pz + Math.cos(face) * 2.6;
    a.recoil = 1; fx(mx, ay + 1.35, mz, Math.sin(face) * 3, .5, Math.cos(face) * 3, 1.6, .16, 1, 0); puff(mx, ay + 1.3, mz, 3, .5, 1.6);
    if (!sample('boom2', .7, { x: a.px, y: 1, z: a.pz }, .012)) boom(.6, 1200, .5, { x: a.px, y: 1, z: a.pz }, .012);
    all.push(shoot('heavy', a.team, [mx, ay + 1.35, mz], [tx, ty, tz], Math.max(.1, dist / 70)).then(() => land(tx, ty, tz, 1, wall)));
  } else if (a.type === 'arty') {
    await turnTo(a, face, .25);
    await tween(.2, k => { a.pitch = .5 * ease(k); });
    a.recoil = 1; const mx = a.px + Math.sin(face) * 1.8, mz = a.pz + Math.cos(face) * 1.8;
    fx(mx, ay + 1.7, mz, Math.sin(face) * 3, 2, Math.cos(face) * 3, 2, .2, 1, 0); puff(mx, ay + 1.5, mz, 5, .8, 2.2);
    if (!sample('boom1', .9, { x: a.px, y: 1, z: a.pz }, .012)) boom(.8, 800, .8, { x: a.px, y: 1, z: a.pz }, .012);
    tone('sine', 1500, 380, 1.0, .04, { x: tx, y: 0, z: tz }, .01);
    all.push(shoot('slug', a.team, [mx, ay + 1.7, mz], [tx, ty, tz], 1.05, dist * .4).then(() => land(tx, ty, tz, 1.6, wall)));
  } else {
    await turnTo(a, face);
    for (let k = 0; k < a.n; k++) {
      figureAt(a, k, fp); const from = [fp.x + Math.sin(face) * .6, ay + 1.3, fp.z + Math.cos(face) * .6];
      if (a.type === 'rocket') {
        const each = wall == null ? null : wall * .5;   // up to three rockets land: between them they do a tank round's work on a wall, not three times it
        all.push(wait(k * .14).then(() => { sample('rocket', .55, { x: from[0], y: 1, z: from[2] }, .012, 1, 60); a.recoil = 1; return shoot('slug', a.team, from, [tx + jig(1.4), ty, tz + jig(1.4)], Math.min(.9, Math.max(.3, dist / 24)), .5, true); })
          .then(() => land(tx + jig(1.2), ty, tz + jig(1.2), .75, each)));
      } else {
        const n = a.type === 'sniper' ? 1 : 2;
        for (let j = 0; j < n; j++) all.push(wait(k * .06 + j * .2 + Math.random() * .05).then(() => {
          sample('rifle', a.type === 'sniper' ? .7 : .4, { x: from[0], y: 1, z: from[2] }, .012, a.type === 'sniper' ? .75 : 1, 35);
          fx(from[0], from[1], from[2], 0, 0, 0, .35, .06, 1, 0);
          const to = [tx + jig(1.8), ty + jig(.6), tz + jig(1.2)];
          return shoot(a.type === 'sniper' ? 'heavy' : 'bullet', a.team, from, to, Math.max(.07, dist / (a.type === 'sniper' ? 140 : 90))).then(() => land(to[0], to[1], to[2], 0, Math.random() < .3 ? wall : null));
        }));
      }
    }
  }
  await Promise.all(all);
  if (d) wound(d, e.left);
  await wait(e.back ? .2 : .35);
  if (a.type === 'arty') { await tween(.15, k => { a.pitch = .5 * (1 - k); }); }
  if (U.has(a.id)) { await turnTo(a, REST[a.team]); a.aim = a.h; }
}

async function collapse(e) {
  const k = I(e.x, e.y); board.bringDown(e.x, e.y); kinds[k] = 'rubble'; unflag(k);
  await wait(2.2);
  const d = e.target != null ? U.get(e.target) : null;
  if (d && e.extra) wound(d, e.left);
  await wait(.3);
}

async function capture(e) {
  const f = F.get(I(e.x, e.y)), u = U.get(e.id); if (!f) return;
  if (e.cap === 0) {   // it changes hands: the flag comes down and goes up in the new colour
    const y0 = f.cloth.position.y;
    await tween(.3, k => { f.cloth.position.y = y0 - 1.4 * ease(k); });
    dress(f, e.owner, CAPTURE); tone('triangle', 520, 1040, .28, .08);
    await tween(.3, k => { f.cloth.position.y = y0 - 1.4 * (1 - ease(k)); });
    if (u) pop('Taken', u.px, groundAt(u.px, u.pz) + 3.4, u.pz, '#ffc04a');
  } else { dress(f, f.owner, e.cap); tone('triangle', 330, 440, .12, .05); await wait(.3); }
}

// The chosen unit walks to where it would go, before anything is decided; sync() puts it back.
export async function walkPreview(id, path) { const u = U.get(id); if (!u) return; playing++; try { await walk(u, path); } finally { playing--; } }

// Play what the rules returned from apply(), then set the board from the game. opts.follow: move the camera to
// each event that happens out of view (the computer's turn). opts.skipMove: the unit already stands where it goes.
export async function play(events, state, opts = {}) {
  playing++;
  try {
    for (let i = 0; i < events.length; i++) {
      const e = events[i], u = e.id != null ? U.get(e.id) : null;
      if (opts.follow) {
        const at = e.e === 'move' ? board.centre(...e.path.at(-1)) : e.e === 'fire' ? board.centre(e.tx, e.ty) : e.x != null ? board.centre(e.x, e.y) : null;
        if (at && Math.hypot(at[0] - cam.gx, at[1] - cam.gz) > cam.gdist * .22) { lookAt(at[0], at[1]); await wait(.45); }
      }
      if (e.e === 'move' && u) { if (!opts.skipMove) await walk(u, e.path); else { u.x = e.path.at(-1)[0]; u.y = e.path.at(-1)[1]; } }
      else if (e.e === 'fire') await fire(e, events[i + 1]?.e === 'shell');
      else if (e.e === 'collapse') await collapse(e);
      else if (e.e === 'die' && u) { wreck(u); await wait(.35); }
      else if (e.e === 'capture') await capture(e);
      else if (e.e === 'build') { const su = state.units.find(q => q.id === e.id); if (su) { const n = make(su); n.scale = .01; tone('square', 220, 440, .12, .04); await tween(.28, k => { n.scale = Math.max(.01, ease(k)); }); } }
      else if (e.e === 'turn') { for (const r of e.repaired) { const q = U.get(r.id); if (q) { const up = shown(r.hp) - shown(q.hp); if (up > 0) pop(`+${up}`, q.px, groundAt(q.px, q.pz) + 3.2, q.pz, '#8fe08a'); } } }
    }
  } finally { playing--; sync(opts.current ? opts.current() : state); }
}

// ───────────────────────── every frame
function drawTints() {
  let n = 0;
  const lay = (list, r, g, b) => { for (const k of list) { const [cx, cz] = board.centre(k % N, (k / N) | 0); tintIM.setMatrixAt(n, M1.makeTranslation(cx, .05, cz)); tintIM.setColorAt(n++, C1.setRGB(r, g, b)); } };
  lay(tints.blue, .32, .62, 1.25); lay(tints.red, 1.4, .3, .22);
  tintIM.count = n; tintIM.instanceMatrix.needsUpdate = true; if (n) tintIM.instanceColor.needsUpdate = true;
  cursor.visible = tints.cursor >= 0;
  if (cursor.visible) { const [cx, cz] = board.centre(tints.cursor % N, (tints.cursor / N) | 0); cursor.position.set(cx, .06, cz); }
  tintDirty = false;
}

// Move everything on by dt seconds and write it to the meshes. True while anything is still playing.
export function step(dt) {
  dt *= speed; clock += dt;
  for (let i = waits.length - 1; i >= 0; i--) if ((waits[i].t -= dt) <= 0) waits.splice(i, 1)[0].r();
  for (let i = tweens.length - 1; i >= 0; i--) { const w = tweens[i]; w.t += dt; const k = Math.min(1, w.t / w.d); w.f(k); if (k >= 1) { tweens.splice(i, 1); w.r(); } }

  // shots in flight
  let nt = 0, ns = 0;
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i]; s.t += dt; const k = Math.min(1, s.t / s.dur);
    const at = q => V2.set(s.from[0] + (s.to[0] - s.from[0]) * q, s.from[1] + (s.to[1] - s.from[1]) * q + s.arc * 4 * q * (1 - q), s.from[2] + (s.to[2] - s.from[2]) * q);
    at(Math.max(0, k - .02)); V1.copy(V2); at(k); const dir = V1.subVectors(V2, V1); const len = dir.length() || 1; Q.setFromUnitVectors(ZAX, dir.divideScalar(len));
    if (s.kind === 'slug') {
      if (ns < 40) slugIM.setMatrixAt(ns++, M1.compose(V2, Q, S1.set(1, 1, 1)));
      if (s.smoke) fx(V2.x, V2.y, V2.z, (Math.random() - .5) * .4, .3, (Math.random() - .5) * .4, .5, 1.1, .18, .5);
    } else if (nt < MAXT) {
      const big = s.kind === 'heavy', total = Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1], s.to[2] - s.from[2]);
      tracerIM.setMatrixAt(nt, M1.compose(V2, Q, S1.set(big ? 2.2 : 1, big ? 2.2 : 1, Math.min(big ? 4 : 2.4, total * k))));
      const c = big ? [3.5, 2.6, 1.4] : PCOL[s.team]; tracerIM.setColorAt(nt++, C1.setRGB(c[0], c[1], c[2]));
    }
    if (k >= 1) { shots.splice(i, 1); s.r(); }
  }
  tracerIM.count = nt; slugIM.count = ns; tracerIM.instanceMatrix.needsUpdate = slugIM.instanceMatrix.needsUpdate = true; if (nt) tracerIM.instanceColor.needsUpdate = true;

  // units
  const cnt = {}, lc = [0, 0]; for (const k in bodyIM) cnt[k] = 0;
  const px = 2 * Math.tan(camera.fov * Math.PI / 360) / innerHeight;   // world units a screen pixel spans at distance 1
  let nr = 0;
  for (const u of U.values()) {
    if (u.moving) u.walkT += dt * 5.2; u.recoil = Math.max(0, u.recoil - dt * 3.5);
    const gy = groundAt(u.px, u.pz);
    if (INF[u.type]) {
      const im = bodyIM[u.team + u.type];
      for (let k = 0; k < u.n; k++) {
        figureAt(u, k, fp); const y = groundAt(fp.x, fp.z), ph = u.walkT + k * 1.7, bob = Math.abs(Math.sin(ph)) * .05 * u.moving;
        M1.makeRotationY(u.h).setPosition(fp.x, y + bob, fp.z); if (u.scale !== 1) M1.scale(S1.setScalar(u.scale));
        if (u.type === 'rocket' && u.recoil > 0) { M2.makeRotationX(-u.recoil * .12); M1.multiply(M2); }
        im.setMatrixAt(cnt[u.team + u.type]++, M1);
        const sw = Math.sin(ph) * .7 * u.moving;
        for (let s = 0; s < 2; s++) { M2.makeRotationX(s ? sw : -sw).setPosition(s ? .105 : -.105, 10 * SS, 0); M3.multiplyMatrices(M1, M2); legIM[u.team].setMatrixAt(lc[u.team]++, M3); }
      }
    } else {
      const m = u.model; m.g.position.set(u.px, gy, u.pz); m.g.rotation.y = u.h; m.g.scale.setScalar(u.scale);
      if (u.type === 'tank') { m.turret.rotation.y = u.aim - u.h; m.barrel.position.z = .9 - u.recoil * .35; }
      else { m.pivot.rotation.x = -u.pitch; m.barrel.position.z = -u.recoil * .35; }
    }
    const r = 2.35 * u.scale; ringIM.setMatrixAt(nr, M1.compose(V1.set(u.px, gy + .07, u.pz), Q.identity(), S1.set(r, 1, r)));
    C1.set(TEAMS[u.team].ring); if (u.done) C1.multiplyScalar(.38); ringIM.setColorAt(nr++, C1);
    u.badge.position.set(u.px, gy + (INF[u.type] ? 2.5 : 2.9), u.pz); sizeCard(u.badge, px); u.badge.visible = u.scale > .5;
  }
  for (const k in bodyIM) { bodyIM[k].count = cnt[k]; bodyIM[k].instanceMatrix.needsUpdate = true; }
  for (let t = 0; t < 2; t++) { legIM[t].count = lc[t]; legIM[t].instanceMatrix.needsUpdate = true; }
  ringIM.count = nr; ringIM.instanceMatrix.needsUpdate = true; if (nr) ringIM.instanceColor.needsUpdate = true;

  for (const f of F.values()) { f.cloth.rotation.y = Math.sin(clock * 2.2 + f.k) * .12; if (f.num) { f.num.position.set(f.g.position.x, f.g.position.y + 3.6 * f.g.scale.y, f.g.position.z); sizeCard(f.num, px); } }
  for (let i = pops.length - 1; i >= 0; i--) {
    const p = pops[i]; p.t += dt; p.s.position.y = p.y + 1.6 * Math.min(1, p.t / .9); p.s.material.opacity = p.t < .8 ? 1 : Math.max(0, 1 - (p.t - .8) / .35); sizeCard(p.s, px);
    if (p.t > 1.15) { uncard(p.s); pops.splice(i, 1); }
  }
  if (tintDirty) drawTints();
  return busy();
}

// ───────────────────────── portraits for the build sheet, drawn once by the game's own renderer
const thumbs = {};
export function portrait(type, team) {
  const key = team + type; if (thumbs[key]) return thumbs[key];
  const sc = new THREE.Scene(), cm = new THREE.PerspectiveCamera(26, 1, .1, 50);
  sc.background = new THREE.Color(0x1d242c);
  sc.add(new THREE.HemisphereLight(0xdfe8ff, 0x4a4036, 1.6));
  const dl = new THREE.DirectionalLight(0xffeedd, 3.2); dl.position.set(3, 5, 4); sc.add(dl);
  const S = 128, dpr = renderer.getPixelRatio(), cv = renderer.domElement, sz = new THREE.Vector2(); renderer.getSize(sz);
  const g = new THREE.Group();
  if (INF[type]) {
    const n = type === 'rocket' ? 1 : 2;
    for (let k = 0; k < n; k++) { const m = new THREE.Group(); m.add(new THREE.Mesh(soldierGeo(team, type), VOXM)); for (const s of [-1, 1]) { const l = new THREE.Mesh(legGeo(team), VOXM); l.position.set(s * .105, 10 * SS, 0); l.rotation.x = s * .25; m.add(l); } m.position.set(n > 1 ? (k ? .45 : -.4) : 0, 0, k ? -.6 : 0); g.add(m); }
    g.rotation.y = .7; cm.position.set(0, 1.5, 4.4); cm.lookAt(0, .85, 0);
  } else if (type === 'tank') { const T = makeTank(team); T.turret.rotation.y = .35; g.add(T.g); g.rotation.y = 2.4; cm.position.set(0, 4.2, 8.4); cm.lookAt(0, .7, 0); }
  else { const G = makeGun(team); G.pivot.rotation.x = -.35; g.add(G.g); g.rotation.y = 2.5; cm.position.set(0, 3.6, 7.4); cm.lookAt(0, .5, -.6); }
  sc.add(g);
  renderer.setScissorTest(true); renderer.setViewport(0, 0, S / dpr, S / dpr); renderer.setScissor(0, 0, S / dpr, S / dpr);
  renderer.clear(); renderer.render(sc, cm);
  const c = document.createElement('canvas'); c.width = c.height = S; c.getContext('2d').drawImage(cv, 0, cv.height - S, S, S, 0, 0, S, S);
  renderer.setScissorTest(false); renderer.setViewport(0, 0, sz.x, sz.y);
  return thumbs[key] = c.toDataURL();
}
