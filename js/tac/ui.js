// ───────────────────────── Voxel Front: Tactics. The interface: taps on the board, the bar of actions, the cards
// and sheets. It only ever asks the rules what is possible and hands finished actions to main.js (A.act).
// Nothing here needs a keyboard, a right click or a pointer that hovers.
import * as THREE from 'three';
import { camera } from '../render.js';
import { raycast } from '../world.js';
import { settings } from '../state.js';
import { applyVolume, tone } from '../audio.js';
import { MAP_M } from '../rts/config.js';
import { cam, groundPick } from '../rts/camera.js';
import { TS } from '../rts/post.js';
import { N, TERRAIN, isBuilding, UNITS, ORDER, CAPTURE, STRUCTURE, INCOME } from './data.js';
import { shown, tileAt, unitAt, unitById, reach, pathTo, targets, preview, canCapture, canBuild } from './rules.js';
import * as board from './board.js';
import * as view from './view.js';

const I = (x, y) => y * N + x;
const $ = id => document.getElementById(id);
const SIDE = ['Blue', 'Red'], money = n => n.toLocaleString('en-US');

// mode: 'idle' | 'look' (reading a square) | 'unit' (one of ours is picked up) | 'moved' (it stands where it would
// go, choosing what to do) | 'aim' (a target is chosen, the preview is up). locked: something is playing.
export const ui = { mode: 'idle', sel: null, at: null, reach: null, targets: [], aim: null, look: null, factory: null, locked: false, sayT: 0, bannerT: 0, tints: () => shownTints };
let A = null, shownTints = { blue: [], red: [], cursor: -1 };
const S = () => A.state(), mine = () => S().turn;
const myTurn = () => S().winner == null && !ui.locked && (A.mode() === '2p' || S().turn === 0);
const selUnit = () => ui.sel != null ? unitById(S(), ui.sel) : null;

export function say(text, t = 2.2) { const m = $('say'); m.textContent = text; m.style.opacity = 1; ui.sayT = t; A.wake(t + .6); }
export function banner(big, small, team, t = 1.5) { const b = $('banner'); b.className = team == null ? '' : team ? 'red' : 'blue'; b.firstElementChild.textContent = big; b.lastElementChild.textContent = small || ''; b.style.opacity = 1; ui.bannerT = t; A.wake(t + .6); }
export function stepUI(dt) {
  if (ui.sayT > 0 && (ui.sayT -= dt) <= 0) $('say').style.opacity = 0;
  if (ui.bannerT > 0 && (ui.bannerT -= dt) <= 0) $('banner').style.opacity = 0;
  return ui.sayT > 0 || ui.bannerT > 0;
}
const idle = () => Object.assign(ui, { mode: 'idle', sel: null, at: null, reach: null, targets: [], aim: null, look: null });

// ───────────────────────── what is on screen follows from ui and the game
const terrainLine = q => `${TERRAIN[q.t].name} · cover ${TERRAIN[q.t].cover}`;
function tileLines(q) {
  const out = [terrainLine(q)];
  if (isBuilding(q.t)) {
    out.push(`${q.owner < 0 ? 'Nobody\'s' : SIDE[q.owner] + '\'s'} · pays ${money(INCOME)} a turn`);
    if (q.cap < CAPTURE) out.push(`<em>Being taken: ${q.cap} of ${CAPTURE} left</em>`);
    out.push(q.t === 'town' ? `Structure ${'●'.repeat(q.st)}${'○'.repeat(STRUCTURE - q.st)} · can be shelled down` : 'Reinforced: cannot be brought down');
  }
  if (q.t === 'rubble') out.push('A town stood here');
  return out;
}
function showCard(img, name, lines) {
  $('card').hidden = false; const i = $('cardImg'); i.hidden = !img; if (img) i.src = img;
  $('cardName').textContent = name; $('cardLine').innerHTML = lines.join('<br>');
}
function unitCard(u, extra = []) {
  const U = UNITS[u.type], q = tileAt(S(), u.x, u.y);
  showCard(view.portrait(u.type, u.team), `${U.name} · ${shown(u.hp)}`, [...extra, `${SIDE[u.team]} · moves ${U.move} · range ${U.range[0] === U.range[1] ? U.range[0] : U.range.join('–')}`, `On ${terrainLine(q).toLowerCase()}`]);
}
function previewCard(u, t) {
  const s = S(), p = preview(s, u, ui.at[0], ui.at[1], t.x, t.y), d = t.id != null ? unitById(s, t.id) : null, lines = [];
  if (d) {
    const a0 = shown(d.hp), a1 = p.left > 0 ? shown(p.left) : 0;
    lines.push(a1 === 0 ? '<em class="good">Destroys them</em>' : `<em>They go ${a0} → ${a1}</em>${p.extra ? ' with the town on them' : ''}`);
    const m0 = shown(u.hp), m1 = p.mine > 0 ? shown(p.mine) : 0;
    lines.push(p.back === 0 ? 'No fire comes back' : m1 === 0 ? '<em class="bad">Return fire destroys you</em>' : m1 === m0 ? 'Return fire: a scratch' : `<em class="bad">You go ${m0} → ${m1}</em>`);
  }
  if (p.shell) lines.push(p.collapse ? '<em class="bad">The town comes down</em>' : `Town structure ${p.st + p.shell} → ${p.st}`);
  showCard(view.portrait(d ? d.type : u.type, d ? d.team : u.team), d ? `${UNITS[u.type].short} on ${UNITS[d.type].name}` : `${UNITS[u.type].short} on the town`, lines);
}

export function refresh() {
  const s = S(), me = A.mode() === '2p' ? s.turn : 0, on = myTurn(), u = selUnit();
  document.body.classList.toggle('red', s.turn === 1);
  $('day').textContent = `Day ${s.day}`;
  $('turn').textContent = A.mode() === 'ai' ? (s.turn === 0 ? 'Your turn' : 'Red moves') : `${SIDE[s.turn]}'s turn`;
  $('funds').innerHTML = `${money(s.funds[me])}<small>${SIDE[1 - me]} ${money(s.funds[1 - me])}</small>`;
  const m = ui.mode, show = (id, v) => { $(id).hidden = !v; };
  show('bBack', on && m !== 'idle'); show('bCentre', m === 'idle' || m === 'look');
  show('bFire', on && m === 'moved' && ui.targets.length > 0);
  show('bCapture', on && m === 'moved' && u && canCapture(s, u, ui.at[0], ui.at[1]));
  show('bWait', on && m === 'moved'); show('bConfirm', on && m === 'aim');
  show('bEnd', on && (m === 'idle' || m === 'look' || m === 'unit'));   // not while an action is being chosen: the bar is full
  // tints and the card
  let blue = [], red = [], cur = -1;
  if (m === 'unit' && u) { for (const [k, c] of ui.reach) if (c.stop) blue.push(k); red = ui.targets.map(t => I(t.x, t.y)); cur = I(u.x, u.y); unitCard(u, ['<em>Tap a blue square to move</em>']); }
  else if (m === 'moved' && u) { red = ui.targets.map(t => I(t.x, t.y)); cur = I(ui.at[0], ui.at[1]); unitCard({ ...u, x: ui.at[0], y: ui.at[1] }, [ui.targets.length ? '<em>Tap a red square to fire, or choose below</em>' : '<em>Choose below</em>']); }
  else if (m === 'aim' && u) { red = [I(ui.aim.x, ui.aim.y)]; cur = I(ui.at[0], ui.at[1]); previewCard(u, ui.aim); }
  else if (m === 'look' && ui.look) {
    const [x, y] = ui.look, o = unitAt(s, x, y), q = tileAt(s, x, y); cur = I(x, y);
    if (o) {   // one of theirs: where it could get to next turn, in red
      if (o.team !== me) for (const [k, c] of reach(s, o)) if (c.stop) red.push(k);
      unitCard(o, o.team !== me ? ['<em>Red squares: where it can go</em>'] : o.done ? ['<em>Has acted this turn</em>'] : []);
    }
    else showCard(null, TERRAIN[q.t].name, tileLines(q));
  } else $('card').hidden = true;
  shownTints = { blue, red, cursor: cur }; view.tint(blue, red, cur); A.wake();
}

// ───────────────────────── the moves
function pick(u) {
  const s = S(); idle();
  Object.assign(ui, { mode: 'unit', sel: u.id, reach: reach(s, u), targets: targets(s, u, u.x, u.y) });
  tone('square', 660, 880, .05, .03); refresh();
}
async function moveTo(x, y) {
  const s = S(), u = selUnit(), path = pathTo(ui.reach, I(x, y));
  Object.assign(ui, { mode: 'moved', at: [x, y], targets: targets(s, u, x, y), aim: null, locked: true }); refresh();
  try { if (path.length > 1) await view.walkPreview(u.id, path); } finally { ui.locked = false; }
  refresh();
}
function back() {
  if (!myTurn()) return;
  if (ui.mode === 'aim') { ui.mode = 'moved'; ui.aim = null; }
  else if (ui.mode === 'moved') { const u = selUnit(); view.sync(S()); if (u) return pick(u); idle(); }
  else idle();
  refresh();
}
async function commit(then, extra = {}) {
  const u = selUnit(); if (!u || !myTurn()) return;
  const act = { a: 'move', id: u.id, x: ui.at[0], y: ui.at[1], then, ...extra };
  idle();
  try { await A.act(act, { skipMove: true }); }
  catch (e) { view.sync(S()); refresh(); say('That cannot be done'); console.warn(e); }   // the rules refused: put the board back as the game has it
}
function aimAt(t) { ui.mode = 'aim'; ui.aim = t; refresh(); }

export function openBuild(x, y) {
  const s = S(); ui.factory = [x, y];
  $('cards').innerHTML = ORDER.map(k => { const U = UNITS[k]; return `<button class="unit" data-type="${k}" ${canBuild(s, x, y, k) ? '' : 'disabled'}><img src="${view.portrait(k, s.turn)}" alt=""><b>${U.name}</b><i>${U.blurb}</i><u>${money(U.cost)}</u></button>`; }).join('');
  $('buildV').hidden = false;
}
const closeBuild = () => { $('buildV').hidden = true; ui.factory = null; };

// A tap on square (x, y).
function tapSquare(x, y) {
  if (ui.locked || S().winner != null) return;
  const s = S(), o = unitAt(s, x, y), q = tileAt(s, x, y), on = myTurn(), u = selUnit(), k = I(x, y);
  if (on && ui.mode === 'aim') { if (ui.aim.x === x && ui.aim.y === y) return void commit('fire', { tx: x, ty: y }); ui.mode = 'moved'; ui.aim = null; }
  if (on && ui.mode === 'moved') {
    const t = ui.targets.find(t => t.x === x && t.y === y);
    if (t) return aimAt(t);
    if (ui.at[0] === x && ui.at[1] === y) return void refresh();   // its own square: the buttons are the choice (and a preview that was up comes down)
    return back();
  }
  if (on && ui.mode === 'unit') {
    const c = ui.reach.get(k), t = ui.targets.find(t => t.x === x && t.y === y);
    if (c && c.stop) return void moveTo(x, y);
    if (t) { ui.mode = 'moved'; ui.at = [u.x, u.y]; return aimAt(t); }   // fire from where it stands
    if (c && !c.stop && !(o && o.team === mine() && !o.done)) say('Someone is standing there');
  }
  if (on && o && o.team === mine() && !o.done) return pick(o);
  if (on && !o && q.t === 'factory' && q.owner === mine()) {
    if (s.built.includes(k)) say('This factory has built its unit for the turn'); else { idle(); refresh(); return openBuild(x, y); }
  }
  idle(); ui.mode = 'look'; ui.look = [x, y]; refresh();
}

// Which square a point on the screen means. A unit stands above the ground, so first ask the square a metre up;
// then the first block the view meets (a roof, a tree); then the ground.
const rc = new THREE.Raycaster(), ndc = new THREE.Vector2();
export function squareUnder(cx, cy) {
  const up = groundPick(cx, cy, 1), a = up && board.squareAt(up.x, up.z);
  if (a && view.units().some(u => Math.hypot(u.px - up.x, u.pz - up.z) < 2.4)) return a;
  ndc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1); rc.setFromCamera(ndc, camera);
  const o = rc.ray.origin, d = rc.ray.direction, t = raycast(o.x, o.y, o.z, d.x, d.y, d.z, 700, 5000);
  if (t >= 0) { const b = board.squareAt(o.x + d.x * (t + .05), o.z + d.z * (t + .05)); if (b) return b; }
  const g = groundPick(cx, cy); return g ? board.squareAt(g.x, g.z) : null;
}

// ───────────────────────── wiring
export function bindBoard(el) {
  // a tap is a press and release in nearly the same place with one finger; anything else is the camera's
  const downs = new Map(); let multi = false;
  el.addEventListener('pointerdown', e => { if (e.button > 0) return; downs.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0, lx: e.clientX, ly: e.clientY }); if (downs.size > 1) multi = true; });
  el.addEventListener('pointermove', e => {
    const d = downs.get(e.pointerId); if (!d) return;
    const dx = e.clientX - d.lx, dy = e.clientY - d.ly; d.lx = e.clientX; d.ly = e.clientY; d.moved += Math.abs(dx) + Math.abs(dy);
    if (e.pointerType !== 'touch' && (e.buttons & 1) && !e.shiftKey && d.moved > 6) {   // a mouse drags the board as one finger does
      const s = cam.dist * .0016, sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw); cam.gx -= (dx * cy + dy * sy) * s; cam.gz -= (-dx * sy + dy * cy) * s;
    }
  });
  const up = e => {
    const d = downs.get(e.pointerId); downs.delete(e.pointerId);
    const was = multi; if (!downs.size) multi = false;
    if (!d || was || e.type === 'pointercancel' || d.moved > (e.pointerType === 'touch' ? 14 : 8) || performance.now() - d.t > 700) return;
    if (ui.locked) return void A.hurry();   // nothing can be chosen while something plays; a tap hurries the computer along
    const q = squareUnder(e.clientX, e.clientY); if (q) tapSquare(q[0], q[1]);
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  // A tap is acted on here, on pointerup. Without this the browser would follow it with a click at the same spot,
  // which would land on whatever the tap has just put under the finger: a card of the build sheet, or Confirm.
  el.addEventListener('touchend', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
}

export function initUI(actions) {
  A = actions;
  const on = (id, f) => $(id).addEventListener('click', e => { e.stopPropagation(); A.wake(); f(e); });
  on('bBack', back);
  on('bWait', () => commit('wait'));
  on('bCapture', () => commit('capture'));
  on('bFire', () => { if (ui.targets.length === 1) aimAt(ui.targets[0]); else say('Tap a red square to choose the target'); });
  on('bConfirm', () => { if (ui.mode === 'aim') commit('fire', { tx: ui.aim.x, ty: ui.aim.y }); });
  on('bCentre', () => Object.assign(cam, { gx: MAP_M / 2, gz: MAP_M / 2, gyaw: -.3, gpitch: 1, gdist: innerWidth < innerHeight ? 150 : 118 }));
  on('bEnd', () => {
    if (!myTurn()) return;
    if (ui.mode !== 'idle') { idle(); refresh(); }
    const s = S(), n = s.units.filter(u => u.team === s.turn && !u.done).length;
    if (!n) return void A.endTurn();
    ask(n === 1 ? 'One unit has not moved. End the turn?' : `${n} units have not moved. End the turn?`, 'End turn', () => { if (myTurn()) { idle(); A.endTurn(); } });
  });
  on('askNo', () => { $('askV').hidden = true; asked = null; });
  on('askYes', () => { $('askV').hidden = true; const f = asked; asked = null; if (f) f(); });
  on('buildX', closeBuild);
  $('cards').addEventListener('click', e => {
    const b = e.target.closest('[data-type]'); if (!b || b.disabled || !ui.factory || !myTurn()) return;
    const [x, y] = ui.factory; closeBuild(); A.act({ a: 'build', x, y, type: b.dataset.type });
  });
  on('menuB', () => openMenu());
  on('mResume', closeMenu);
  const start = mode => {   // a game being played is not thrown away on one tap
    $('menuV').hidden = true;
    if (A.inProgress()) ask('Start a new game? The one being played will be lost.', 'New game', () => A.newGame(mode)); else A.newGame(mode);
  };
  on('mAI', () => start('ai'));
  on('m2P', () => start('2p'));
  on('mSound', () => { settings.mute = !settings.mute; applyVolume(); A.saveSettings(); labels(); });
  on('mTilt', () => { TS.on = !TS.on; A.saveSettings(); labels(); });
  on('endAgain', () => { $('endV').hidden = true; A.newGame(A.mode()); });
  on('endMenu', () => { $('endV').hidden = true; openMenu(); });
  for (const v of ['buildV', 'askV', 'menuV']) $(v).addEventListener('click', e => {   // a tap outside a sheet closes it (the menu only when there is a game to go back to)
    if (e.target !== $(v)) return;
    if (v === 'menuV') { if (!$('mResume').hidden) closeMenu(); } else { $(v).hidden = true; if (v === 'buildV') ui.factory = null; else asked = null; }
  });
  addEventListener('keydown', e => { if (e.code === 'Escape') { if (!$('buildV').hidden) closeBuild(); else if (!$('askV').hidden) { $('askV').hidden = true; asked = null; } else back(); } });
  labels();
}
// a question with one thing to agree to; Keep playing always backs out
let asked = null;
function ask(text, yes, f) { $('askT').textContent = text; $('askYes').textContent = yes; asked = f; $('askV').hidden = false; }
function closeMenu() { $('menuV').hidden = true; A.resume(); }   // resume: a game left on the computer's turn carries on
function labels() { $('mSound').textContent = settings.mute ? 'Sound off' : 'Sound on'; $('mTilt').textContent = TS.on ? 'Miniature on' : 'Miniature off'; A.wake(); }
// the menu; resume: whether there is a game to go back to
export function openMenu(resume = true) { $('mResume').hidden = !resume; $('mResume').textContent = S().winner == null ? 'Continue' : 'Back to the board'; labels(); $('menuV').hidden = false; }

// ───────────────────────── what main.js tells the interface
export function lock(v) { ui.locked = v; if (v) { idle(); view.tint(); shownTints = { blue: [], red: [], cursor: -1 }; } refresh(); }
export function reset() { idle(); asked = null; ui.bannerT = ui.sayT = 0; $('banner').style.opacity = $('say').style.opacity = 0;   // nothing of the last game is left on screen
  for (const v of ['buildV', 'askV', 'endV', 'menuV']) $(v).hidden = true; refresh(); }
// events the rules returned have been played
export function onEvents(events) {
  const s = S();
  for (const e of events) {
    if (e.e === 'turn') {
      const you = A.mode() === 'ai';
      banner(you ? (e.team === 0 ? 'Your turn' : 'Red moves') : `${SIDE[e.team]}'s turn`, `Day ${e.day} · +${money(e.income)}`, e.team, you && e.team === 1 ? 1.1 : 1.7);
    }
    if (e.e === 'win') {
      const you = A.mode() === 'ai', t = $('endT');
      t.className = e.team ? 'red' : 'blue'; t.textContent = you ? (e.team === 0 ? 'Victory' : 'Defeat') : `${SIDE[e.team]} wins`;
      $('endS').textContent = `${e.why === 'hq' ? `${SIDE[e.team]} took the headquarters` : `${SIDE[1 - e.team]} has nothing left to fight with`} on day ${s.day}.`;
      setTimeout(() => { if (S() === s && s.winner != null) $('endV').hidden = false; }, 900);   // unless another game has been started meanwhile
    }
  }
  refresh();
}
