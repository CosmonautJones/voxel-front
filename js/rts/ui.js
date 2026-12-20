// ───────────────────────── the war table's interface: army panel, placement, battle bar, feed and the result card
import * as THREE from 'three';
import { renderer, camera } from '../render.js';
import { raycast } from '../world.js';
import { VOXM } from '../fx.js';
import { TEAMS, TYPES, ORDER, BUDGETS, MAP_M, ZONES, ZZ } from './config.js';
import { soldierGeo, legGeo, makeTank, makeGun, SS } from './models.js';
import { MASS } from '../constants.js';
import { siteAt, sites, capacity } from './sites.js';
import { MAPS } from './map.js';
import { cam, groundPick } from './camera.js';
import { TS } from './post.js';
import { COND } from './conditions.js';
import { boxSelect, figureAt, simplify } from './select.js';
import { units, ghost, canPlace, removeGroupAt, armyCost, stats, alive, strength } from './units.js';
import { SK, income, START, HOLD_HQ } from './skirmish.js';
import { MISSIONS, camp, RANKS, TOP_UP, unlockedTypes, missionOpen } from './campaign.js';
import { briefLines } from './objectives.js';
import { makesOf } from './bases.js';

import { plans as activePlans } from './routes.js';
import { pin, unpin } from './worldui.js';
import { front } from './frontline.js';

const $ = id => document.getElementById(id);
// team: the side Auto-fill and Clear act on; group: the selected squads (one, from a click, or several, from a dragged
// box); sel: the selected squad when there is exactly one; aim: the shared destination
// under the pointer ({ team, x, z }, see actions.preview)
export const ui = {
  form: 'line', team: 0, tool: 'rifle', card: null, budget: 1, hover: null, msgT: 0, group: [], aim: null, draft: null, build: null, bsel: null,   // bsel: the player's building selected, to buy from   // build: the building being placed, by the selected engineers
  get sel() { return this.group.length === 1 ? this.group[0] : null; }, set sel(g) { this.group = g == null ? [] : [g]; },
};
export const sideAt = x => x < MAP_M / 2 ? 0 : 1;   // a unit dropped in the west is blue's, in the east red's
const shown = () => ui.hover ? sideAt(ui.hover[0]) : ui.team;   // the side the cards show: the zone under the pointer
let A = null;   // the actions main.js hands over

// ───────────────────────── unit portraits, drawn once by the game's own renderer
const thumbs = {};
export function makeThumbs() {
  const sc = new THREE.Scene(), cm = new THREE.PerspectiveCamera(26, 1, .1, 50);
  sc.background = new THREE.Color(0x1d242c);
  sc.add(new THREE.HemisphereLight(0xdfe8ff, 0x4a4036, 1.6));
  const dl = new THREE.DirectionalLight(0xffeedd, 3.2); dl.position.set(3, 5, 4); sc.add(dl);
  const S = 96, dpr = renderer.getPixelRatio(), cv = renderer.domElement, sz = new THREE.Vector2(); renderer.getSize(sz);
  for (let t = 0; t < 2; t++) for (const type of ORDER) {
    const g = new THREE.Group();
    if (TYPES[type].kind === 'inf') {
      const n = TYPES[type].squad > 1 && type !== 'rocket' ? 2 : 1;
      for (let k = 0; k < n; k++) { const m = new THREE.Group(); m.add(new THREE.Mesh(soldierGeo(t, type), VOXM)); for (const s of [-1, 1]) { const l = new THREE.Mesh(legGeo(t), VOXM); l.position.set(s * .105, 10 * SS, 0); l.rotation.x = s * .25; m.add(l); } m.position.set(n > 1 ? (k ? .45 : -.4) : 0, 0, k ? -.6 : 0); g.add(m); }
      g.rotation.y = .7; cm.position.set(0, 1.5, 4.4); cm.lookAt(0, .85, 0);
    } else if (type === 'tank') { const T = makeTank(t); T.turret.rotation.y = .35; g.add(T.g); g.rotation.y = 2.4; cm.position.set(0, 4.2, 8.4); cm.lookAt(0, .7, 0); }
    else { const G = makeGun(t); G.pivot.rotation.x = -.35; g.add(G.g); g.rotation.y = 2.5; cm.position.set(0, 3.6, 7.4); cm.lookAt(0, .5, -.6); }
    sc.add(g);
    renderer.setScissorTest(true); renderer.setViewport(0, 0, S / dpr, S / dpr); renderer.setScissor(0, 0, S / dpr, S / dpr);
    renderer.clear(); renderer.render(sc, cm);
    const c = document.createElement('canvas'); c.width = c.height = S; c.getContext('2d').drawImage(cv, 0, cv.height - S, S, S, 0, 0, S, S);
    thumbs[t + type] = c.toDataURL();
    sc.remove(g);   // each portrait is its model alone
  }
  renderer.setScissorTest(false); renderer.setViewport(0, 0, sz.x, sz.y);
}

// the six unit types to set out (Battle); Deploy fills the same row with the company's squads
const palette = () => ORDER.map((k, i) => `<button class="card${ORDER.length % 2 && i === ORDER.length - 1 ? ' wide' : ''}" data-tool="${k}"><img alt=""><span class="nm">${TYPES[k].name}</span><span class="ct">${TYPES[k].cost}</span><span class="bl">${TYPES[k].blurb}</span><kbd>${i + 1}</kbd></button>`).join('');

// ───────────────────────── panel
export function initUI(actions) {
  A = actions;
  $('modes').innerHTML = (MAP_M > 96 ? ['Battle', 'Skirmish'] : ['Battle', 'Skirmish', 'Campaign']).map((m, i) => `<button data-mode="${i}">${m}</button>`).join('');
  $('modes').onclick = e => { const b = e.target.closest('button'); if (b) A.setMode(+b.dataset.mode); };
  $('maps').innerHTML = MAPS.map((m, i) => `<button data-map="${i}" title="${m.blurb}">${m.name}</button>`).join('');
  $('budgets').innerHTML = BUDGETS.map((b, i) => `<button data-bud="${i}">${b.n}</button>`).join('');
  $('cards').innerHTML = palette();
  const scale = $('scale');
  scale.textContent = MAP_M > 96 ? 'Classic maps · 96 × 96' : 'Large maps · 160 × 160';
  if (MAP_M > 160) $('grand').textContent = 'Large maps · 160 × 160';
  $('grand').onclick = () => {
    const url = new URL(location.href);
    url.searchParams.delete('start'); url.searchParams.delete('map');
    url.searchParams.set('front',MAP_M > 160 ? 'large' : 'grand');
    location.assign(url);
  };
  $('clash').hidden=MAP_M<=160;
  const clash=new URL(location.href).searchParams.get('start')==='clash';
  $('clash').textContent=clash?'Full deployment':'Street clash';
  $('clash').onclick=()=>{
    const url=new URL(location.href);
    url.searchParams.delete('map');
    if (clash) url.searchParams.delete('start'); else url.searchParams.set('start','clash');
    location.assign(url);
  };
  $('mass').hidden = MAP_M === 96;
  $('mass').textContent = MASS ? 'Load 546 units' : 'Load 910 units';
  $('mass').onclick = () => {
    const url = new URL(location.href);
    if(MAP_M>160) { if(A.map()===1) url.searchParams.set('map','valley'); else url.searchParams.delete('map'); }
    if (MASS) url.searchParams.delete('army'); else url.searchParams.set('army', 'mass');
    location.assign(url);
  };
  scale.onclick = () => {
    const url = new URL(location.href);
    url.searchParams.delete('army'); url.searchParams.delete('start'); url.searchParams.delete('map');
    if (MAP_M > 96) { url.searchParams.delete('front'); url.searchParams.set('play', A.mode()); } else url.searchParams.set('front', 'large');
    location.assign(url);
  };
  $('maps').onclick = e => { const b = e.target.closest('button'); if (b) A.setMap(+b.dataset.map); };
  $('conds').innerHTML = COND.map((c, i) => `<button data-cond="${i}">${c}</button>`).join('');
  $('conds').onclick = e => { const b = e.target.closest('button'); if (b) A.setCond(+b.dataset.cond); };
  $('diffs').innerHTML = ['Recruit', 'Regular', 'Veteran'].map((d, i) => `<button data-diff="${i}">${d}</button>`).join('');
  $('diffs').onclick = e => { const b = e.target.closest('button'); if (b) A.setDiff(+b.dataset.diff); };
  $('budgets').onclick = e => { const b = e.target.closest('button'); if (b) { ui.budget = +b.dataset.bud; refresh(); } };
  $('cards').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.card) { ui.card = b.dataset.card; ui.sel = null; refresh(); } else pickTool(b.dataset.tool); };
  // the campaign: the missions (click to pick, double-click to brief), the company, the briefing, the debrief
  $('missions').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (!A.pickMission(+b.dataset.mis)) say('Locked: win the mission before it first', 1.6); };
  $('missions').ondblclick = e => { const b = e.target.closest('button'); if (b) A.brief(+b.dataset.mis); };
  $('cBrief').onclick = () => A.brief(A.campSel());
  let resetAsk = 0;
  $('cReset').onclick = () => { if (performance.now() - resetAsk < 4000) { A.resetCampaign(); resetAsk = 0; $('cReset').textContent = 'Reset campaign'; say('The campaign starts again from Monday', 2); } else { resetAsk = performance.now(); $('cReset').textContent = 'Click again to reset'; } };
  $('company').onclick = e => { const b = e.target.closest('button[data-top]'); if (!b) return; const r = A.topUp(+b.dataset.top); say(r === 'ok' ? 'Topped up to full strength' : r === 'funds' ? 'Not enough requisition' : 'Already at full strength', 1.6); };
  $('shop').onclick = e => { const b = e.target.closest('button[data-buy]'); if (!b) return; const r = A.buy(b.dataset.buy); say(r === 'ok' ? `${camp.company.at(-1).name} join the company` : r === 'funds' ? 'Not enough requisition' : 'Not unlocked yet', 1.8); };
  $('bBack').onclick = () => A.cont();
  $('bDeploy').onclick = () => A.deploy();
  $('dBack').onclick = () => { const i = A.campSel(); A.brief(i); };
  $('cont').onclick = () => A.cont();
  $('retry').onclick = () => A.retry();
  $('undo').onclick = () => { undo(); refresh(); };
  $('plans').onclick = () => A.togglePlans();
  let wdAsk = 0;   // Withdraw asks once: a second click within four seconds gives the mission up
  $('withdraw').onclick = () => { const w = $('withdraw'); if (performance.now() - wdAsk < 4000) { wdAsk = 0; w.classList.remove('ask'); w.textContent = 'Withdraw'; A.withdraw(); } else { wdAsk = performance.now(); w.classList.add('ask'); w.textContent = 'Click again to withdraw'; setTimeout(() => { w.classList.remove('ask'); w.textContent = 'Withdraw'; }, 4000); } };
  const K = A.buildingKinds(), what = { barracks: 'Rockets · snipers', motor: 'Tanks', pit: 'A howitzer' };
  $('bkinds').innerHTML = ['barracks', 'motor', 'pit'].map(k => `<button data-k="${k}"><b>${K[k].name}</b><small>${K[k].cost} · ${K[k].time} s</small><em>${what[k]}</em></button>`).join('');
  $('pkinds').onclick = e => {   // buy one
    const c = e.target.closest('button'); if (!c || !ui.bsel) return;
    if (c.dataset.cancel != null) {   // a building going up, given up: what is not yet built comes back
      const n = A.buildingKinds()[ui.bsel.kind].name, back = A.cancelBuilding(ui.bsel);
      if (back) { say(`${n} cancelled: ${back} supply back`, 2); ui.bsel = null; refresh(); }
      return;
    }
    const r = A.queue(ui.bsel, c.dataset.t);
    if (r !== 'ok') say(r === 'poor' ? 'Not enough supply' : r === 'full' ? (ui.bsel.kind === 'pit' ? 'A gun pit serves one howitzer at a time' : 'Five at most in the queue') : 'Not built yet', 1.6);
  };
  $('pkinds').addEventListener('contextmenu', e => { e.preventDefault(); if (ui.bsel && A.unqueue(ui.bsel)) say('Taken off the queue: supply back', 1.2); });
  $('bkinds').onclick = e => { const b = e.target.closest('button'); if (b) pickBuild(b.dataset.k); };
  $('sides').onclick = e => { const b = e.target.closest('button'); if (b) { ui.team = +b.dataset.team; ui.sel = null; refresh(); } };
  $('auto').onclick = () => { A.autofill(ui.team); refresh(); };
  $('clear').onclick = () => { A.clearSide(ui.team); refresh(); };
  $('fight').onclick = () => A.fight();
  $('speed').onclick = e => { const b = e.target.closest('button'); if (b) A.setSpeed(+b.dataset.s); };
  $('again').onclick = () => A.rematch();
  $('rand').onclick = () => A.randomBattle();
  $('edit').onclick = () => A.edit();
  $('quality').value = A.quality();
  $('quality').onchange = e => { A.setQuality(e.target.value); e.target.blur(); };
  $('tilt').oninput = e => { TS.amount = +e.target.value; };
  $('tod').onclick = () => A.cycleTod();
  $('dir').onclick = () => { cam.director = !cam.director; refresh(); };
  $('frontLine').onclick = () => { front.on = !front.on; refresh(); };
  $('hub').onclick = () => showHub(!document.body.hasAttribute('data-menu'));
  $('closeHub').onclick = () => showHub(false);
  $('closeSettings').onclick = () => settings(false);
  $('screenShade').onclick = () => { showHub(false); settings(false); };
  $('openSettings').onclick = () => settings(true);
  $('touchGroup').onclick = () => {
    ui.multi = !ui.multi;
    refresh();
  };
  const closeKeys = () => { $('keys').hidden = true; refresh(); };
  $('help').onclick = () => {
    settings(false);
    $('keys').hidden = false; refresh(); $('closeKeys').focus();
  };
  $('closeKeys').onclick = closeKeys;
  addEventListener('pointerdown', e => {
    if ($('keys').hidden || $('keys').contains(e.target)) return;
    e.stopPropagation(); closeKeys();
  }, true);
  pin($('sqLabel'), () => {
    if (ui.sel == null || A.phase() === 'over') return null;
    const men = units.filter(u => u.alive && u.grp === ui.sel);
    if (!men.length) return null;
    const u = men[0], label = u.T.name + ' · ' + men.length + '/' + u.T.squad + (u.kind==='inf' && !u.slot && u.y>=3?' / High ground':'') + (activePlans.get(ui.sel)?.explicitHold ? ' / Holding' : '');
    if ($('sqLabel').textContent !== label) $('sqLabel').textContent = label;
    return [u.x, u.y + 2.6, u.z];
  });
  $('stance').onclick = () => {
    if ($('stance').dataset.held==='true' && A.mode()!=='skirmish' && !A.inCamp()) {
      A.advance(ui.group);
      say('Advancing',1.2);
    } else holdSelection();
    $('stance').blur();
    updateStance();
  };
  $('formation').onclick = cycleFormation;
  $('gear').onclick = () => settings($('view').hidden);
  for (const el of document.querySelectorAll('.panel, #bar, #view, #gear, #stance, #formation, #endc')) for (const ev of ['pointerdown', 'wheel', 'contextmenu']) el.addEventListener(ev, e => e.stopPropagation(), { passive: ev !== 'contextmenu' });
  refresh();
}

export function budgetLeft(t) { return BUDGETS[ui.budget].v - armyCost(t); }

// the selected engineer squad of the player's that would build (in a skirmish's battle), or null
const engSel = () => A.phase() === 'battle' && A.mode() === 'skirmish' ? ui.group.find(g => { const p = A.placementOf(g); return p && p.type === 'engineer' && p.team === 0; }) ?? null : null;
// the selected building's cards: what it makes, the cost, how many are queued and how far the first one is along
let prodOf = null;
let prodUp = false;
function prodCards(b) {
  const up = b.done < 1; if (prodOf === b && prodUp === up) return; prodOf = b; prodUp = up;
  const K = A.buildingKinds()[b.kind];
  $('prodT').textContent = up ? `${K.name}: going up` : K.name;
  if (up) { $('pkinds').innerHTML = `<button data-cancel><b>Cancel</b><small class="back"></small></button>`; return; }
  $('pkinds').innerHTML = makesOf(b).map(t => `<button data-t="${t}"><img src="${thumbs['0' + t] || ''}" alt=""><b>${TYPES[t].short}</b><small>${TYPES[t].cost} · ${A.buildTime(t)} s</small><i class="pb"><i></i></i><span class="qn"></span></button>`).join('');
}
function pickBuild(k) {
  if (engSel() == null) { say('Select an engineer squad to build'); return; }
  ui.build = ui.build === k ? null : k; ui.aim = null;
  if (ui.build) say(`${A.buildingKinds()[k].name}: right-click open ground near your base or flag. Esc cancels`, 2.4);
  refresh();
}
function showHub(on) {
  if (on) settings(false);
  document.body.toggleAttribute('data-menu', on);
  $('hub').setAttribute('aria-expanded', String(on));
  $('screenShade').hidden = !on && $('view').hidden;
}
function settings(on) {
  if (on) showHub(false);
  $('view').hidden = !on;
  $('screenShade').hidden = !on && !document.body.hasAttribute('data-menu');
  $('gear').classList.toggle('on', on);
  $('gear').setAttribute('aria-expanded', String(on));
}
const forms = ['line', 'wedge', 'box', 'file'];
function cycleFormation() {
  if (ui.group.length < 2) return;
  ui.form = forms[(forms.indexOf(ui.form) + 1) % forms.length];
  $('formation').textContent = ui.form[0].toUpperCase() + ui.form.slice(1) + ' · F';
  say('Next move in ' + ui.form + ' formation', 1.5);
}
export function refresh() {
  const ph = A.phase();
  if (engSel() == null) ui.build = null;
  if (ui.bsel && (ui.bsel.dead || ph !== 'battle')) ui.bsel = null;
  const b = ui.bsel;
  $('prod').hidden = !b || !$('keys').hidden;
  if (b) {
    prodCards(b);
    pin($('prod'), [(b.x0 + b.x1) / 2, 2, (b.z0 + b.z1) / 2]);
  } else unpin($('prod'));
  if (ph !== 'battle') clearMarks();
  $('buildbar').hidden = engSel() == null || !$('keys').hidden;
  document.querySelectorAll('#bkinds button').forEach(b => b.classList.toggle('on', b.dataset.k === ui.build));
  document.body.dataset.phase = ph; const sk = A.mode() === 'skirmish'; document.body.dataset.mode = A.mode();
  const cs = A.campScreen(); if (cs) document.body.dataset.camp = cs; else delete document.body.dataset.camp;
  document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('on', +b.dataset.mode === (cs ? 2 : sk ? 1 : 0)));
  if (ph !== 'setup' || cs) showHub(false);
  $('currentField').textContent = (sk ? 'Skirmish' : 'Battle') + ' · ' + MAPS[A.map()].name;
  if (cs === 'camp' && !$('rules').dataset.initialized) { $('rules').open = innerHeight > 680; $('rules').dataset.initialized = '1'; }
  if (cs) campPanels(cs);
  document.querySelectorAll('#maps button').forEach(b => b.classList.toggle('on', +b.dataset.map === A.map()));
  document.querySelectorAll('#conds button').forEach(b => b.classList.toggle('on', +b.dataset.cond === A.cond()));
  document.querySelectorAll('#diffs button').forEach(b => b.classList.toggle('on', +b.dataset.diff === A.diff()));
  document.querySelectorAll('#budgets button').forEach(b => b.classList.toggle('on', +b.dataset.bud === ui.budget));
  cards();
  $('sides').innerHTML = TEAMS.map((T, t) => {
    const B = BUDGETS[ui.budget].v, c = armyCost(t), n = units.filter(u => u.team === t).length;
    if (sk) return `<button data-team="${t}" class="side ${t ? 'red' : 'blue'} ${ui.team === t ? 'on' : ''}"><b>${T.name}</b><span>${n} unit${n === 1 ? '' : 's'}</span><i><s style="width:0"></s></i><em>HQ · ${START} supply to start</em></button>`;
    return `<button data-team="${t}" class="side ${t ? 'red' : 'blue'} ${ui.team === t ? 'on' : ''}"><b>${T.name}</b><span>${n} unit${n === 1 ? '' : 's'}</span><i><s style="width:${B > 1e8 ? 0 : Math.min(100, c / B * 100)}%"></s></i><em>${c.toLocaleString()}${B > 1e8 ? '' : ' / ' + B.toLocaleString()}</em></button>`;
  }).join('');
  document.body.classList.toggle('red', ui.team === 1);
  if (ui.group.some(g => !A.placementOf(g))) ui.group = ui.group.filter(g => A.placementOf(g));
  if (!ui.group.length || ph === 'over') ui.multi = false;
  cam.fingerBox = !!ui.multi;
  $('touchGroup').hidden = !ui.group.length || ph === 'over';
  $('touchGroup').setAttribute('aria-pressed',String(!!ui.multi));
  $('touchGroup').textContent = ui.multi ? 'Done · ' + ui.group.length : 'Add squad';
  updateStance();
  $('formation').hidden = ph === 'over' || ui.group.length < 2;
  document.body.toggleAttribute('data-sel', ui.group.length > 0);
  $('plans').classList.toggle('on', A.plansOn());
  $('dir').classList.toggle('on', cam.director);
  $('frontLine').classList.toggle('on', front.on); $('frontLine').setAttribute('aria-pressed', String(front.on));
  $('fight').disabled = !(alive(0) && alive(1)); $('fight').textContent = A.frontlines()?'DEPLOY':sk ? 'START' : A.breakwater() ? 'LAND' : 'FIGHT';
  if (cs === 'deploy') { const n = A.campCards().filter(c => A.placedCard(c.key)).length; $('fightHint').textContent = n ? `${n} of up to ${A.mission().cap} squads on the table` : 'Set your squads down in the blue zone'; }
  else $('fightHint').textContent = A.frontlines()?'Choose your starting position':A.breakwater() && alive(0) ? 'Hold two crossings for 40s' : sk ? 'Each side starts with an HQ, two rifle squads and engineers' : alive(0) && alive(1) ? 'Both armies are ready' : !alive(0) && !alive(1) ? 'Place both armies, or press Auto-fill for each side' : `${TEAMS[alive(0) ? 1 : 0].name} has no army yet`;
}

// ───────────────────────── the campaign's panels: the Campaign screen (missions, company, requisition), the briefing and
// Deploy's cards (the company's squads and the mission's recruits)
const clockOf = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const chev = r => r ? `<i class="chev" title="${RANKS[r]}">${r >= 3 ? '★' : '<span></span>'.repeat(r)}</i>` : '';
let campHtml = '';
function campPanels(cs) {
  let h = '';
  if (cs === 'camp') {
    const sel = A.campSel();
    h = MISSIONS.map((m, i) => { const open = missionOpen(i), st = camp.stars[i];
      return `<button class="mis${open ? '' : ' locked'}${i === sel ? ' next' : ''}${camp.done[i] ? ' won' : ''}" data-mis="${i}" title="${open ? (camp.wonAt[i] != null ? `Best: ${st} star${st === 1 ? '' : 's'}, won on ${['Recruit', 'Regular', 'Veteran'][camp.wonAt[i]]} · ` : '') + 'click to pick · double-click to brief' : 'Locked'}"><small>${m.day}</small><b>${m.title}</b><span class="st">${open ? '★'.repeat(st) + '<s>' + '★'.repeat(3 - st) + '</s>' : '🔒'}</span></button>`; }).join('')
      + '|' + camp.company.map(q => { const T = TYPES[q.type], lack = T.squad - q.men;
        return `<div class="sq"><img src="${thumbs['0' + q.type] || ''}" alt=""><b>${q.name}${chev(q.rank)}</b><small>${RANKS[q.rank]} · ${q.men}/${T.squad} ${T.squad > 1 ? 'men' : 'crew'}</small>${lack > 0 ? `<button data-top="${q.id}" class="${camp.req < lack * TOP_UP ? 'poor' : ''}">Top up ${lack * TOP_UP}</button>` : ''}</div>`; }).join('')
      + (camp.company.length ? '' : '<div class="tip">Nobody left: buy a squad, and the next mission brings recruits</div>')
      + '|' + unlockedTypes().map(t => `<button data-buy="${t}" class="${camp.req < TYPES[t].cost ? 'poor' : ''}" title="${TYPES[t].blurb}"><b>${TYPES[t].short}</b><small>${TYPES[t].cost}</small></button>`).join('')
      + '|' + camp.req.toLocaleString();
  } else if (cs === 'brief') {
    const m = A.mission(), i = A.campSel();
    h = `<small>Day ${i + 1} · ${m.day}</small>|${m.title}|${m.text.map(l => `<p>${l}</p>`).join('')}|`
      + briefLines(m).map(l => `<div class="${l.bonus ? 'bonus' : ''}">${l.bonus ? '★ ' : '▸ '}${l.text}</div>`).join('')
      + `<div class="meta">${['Village', 'Old Town', 'Farmland'][m.map]} · ${['day', 'dusk', 'night', 'fog'][m.cond]} · up to ${m.cap} squads${m.recruits.length ? ' · recruits: ' + m.recruits.map(t => TYPES[t].short).join(', ') : ''}${m.waves.length ? ' · they will send more' : ''}</div>`;
  } else {
    h = A.campCards().map(c => { const T = TYPES[c.type], on = A.placedCard(c.key);
      return `<button class="card wide${on ? ' placed' : ''}${ui.card === c.key ? ' on' : ''}" data-card="${c.key}"><img src="${thumbs['0' + c.type] || ''}" alt=""><span class="nm">${c.name}${chev(c.rank)}</span><span class="ct">${c.men}/${T.squad}</span><span class="bl">${c.recruit ? 'Recruits, for this mission' : RANKS[c.rank]}${on ? ' · on the table' : ''}</span></button>`; }).join('');
  }
  if (h === campHtml) return; campHtml = h;
  if (cs === 'camp') { const [mi, co, sh, rq] = h.split('|'); $('missions').innerHTML = mi; $('company').innerHTML = co; $('shop').innerHTML = sh; $('req').textContent = rq; }
  else if (cs === 'brief') { const [d, t, x, o] = h.split('|'); $('bDay').innerHTML = d; $('bTitle').textContent = t; $('bText').innerHTML = x; $('bObjs').innerHTML = o; }
  else $('cards').innerHTML = h;
}

function cards() {   // the unit cards, in the colours of the side the next drop would go to
  if (A.inCamp()) return;
  if (!document.querySelector('#cards [data-tool]')) { $('cards').innerHTML = palette(); campHtml = ''; }   // back from the campaign's Deploy
  const sd = shown();
  document.querySelectorAll('#cards .card').forEach(b => {
    const k = b.dataset.tool, src = thumbs[sd + k] || ''; b.classList.toggle('on', k === ui.tool);
    const im = b.querySelector('img'); if (im.getAttribute('src') !== src) im.src = src;
    b.classList.toggle('poor', TYPES[k].cost > budgetLeft(sd));
  });
}

// a message for the player: with a place ([x, z] on the ground, or [x, y, z]) it floats above that place; without one,
// or once its place is off screen, it is a caption low in the middle
export function say(s, t = 2.2, at = null) {
  const m = $('msg'); m.textContent = s; m.style.opacity = 1; ui.msgT = t;
  if (at) pin(m, at.length === 2 ? [at[0], 2, at[1]] : at, unpin); else unpin(m);
}

// ───────────────────────── placing and removing on the board
const undo = () => { if (ui.group.length && !ui.group.map(g => A.undoPoint(g)).some(Boolean)) ui.group = []; };   // each selected squad's last point; with none left, let go
// Native SVG cursors keep the hotspot in sync with the board even at low frame rates.
const cursors = {};
for (const [action,color,path] of [
  ['move','#74ffab','M4 15L16 4L28 15M4 25L16 14L28 25'],
  ['attack','#ff6356','M16 2V10M16 22V30M2 16H10M22 16H30M16 6A10 10 0 1 0 16.01 6M15 16H17'],
  ['select','#f9f7dc','M4 12V4H12M20 4H28V12M28 20V28H20M12 28H4V20M13 16H19M16 13V19'],
  ['enter','#7cddff','M4 14L16 4L28 14M8 14V27H24V14M16 15V24M12 20L16 24L20 20'],
  ['breach','#ffd265','M18 2L6 18H15L13 30L27 12H18Z'],
  ['rally','#ffe497','M10 29V4L27 10L10 16M5 28H16'],
  ['build','#7cddff','M6 6H26V26H6ZM16 10V22M10 16H22'],
  ['blocked','#ff806d','M16 4A12 12 0 1 0 16.01 4M8 8L24 24'],
]) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" fill="none" stroke-linejoin="round" stroke-linecap="round"><path stroke="#0c1420" stroke-width="5" d="${path}"/><path stroke="${color}" stroke-width="2.5" d="${path}"/></svg>`;
  cursors[action] = 'url("data:image/svg+xml,'+encodeURIComponent(svg)+'") 16 16, crosshair';
}
function cursorFor(p,q,g) {
  if (!p) return '';
  const war = A.phase()==='battle';
  if (ui.build) return 'build';
  if (g!=null) {
    if (war && ui.group.length && A.placementOf(g)?.team !== A.placementOf(ui.group[0])?.team)
      return A.placementOf(g)?.type==='tank' && ui.group.every(id=>A.placementOf(id)?.type==='sniper') ? 'blocked' : 'attack';
    return A.commandable(g) ? 'select' : 'blocked';
  }
  if (war && A.mode()==='skirmish' && A.buildingAt(q.x,q.z)?.team===0) return 'select';
  if (war && ui.bsel) return 'rally';
  if (!ui.group.length) return '';
  const s=sites[siteAt(q.x,q.z)];
  if (s && !s.dead) {
    const group=ui.group.map(A.placementOf).filter(Boolean);
    if(group.some(p=>p.type==='engineer')) return 'breach';
    if(!group.some(p=>TYPES[p.type].kind==='inf')) return 'blocked';
    if(war && s.holder[group[0].team]!=null && (capacity(s)<2 || s.upperHolder[group[0].team]!=null)) return 'blocked';
    return 'enter';
  }
  return ui.aim ? 'move' : 'blocked';
}
let pollHover = () => {};
export function bindBoard(el) {
  let mouse, nextHover = 0;
  const cursor = action => {
    if(el.dataset.action===action) return;
    el.dataset.action=action; el.style.cursor=cursors[action] || (action === 'pan' ? 'grabbing' : action === 'turn' ? 'ew-resize' : '');
  };
  const updateCursor = () => {
    if(!mouse || A.phase()==='over') return cursor('');
    if (down) return;
    nextHover = performance.now() + 90;
    const was = shown(), p=groundPick(...mouse), q = p && (pickWorld(...mouse)||p);
    ui.hover = p ? [p.x,p.z] : null;
    ui.aim = q && !ui.build && ui.group.length ? A.preview(ui.group,q.x,q.z) : null;
    const action = cursorFor(p,q,figureAt(...mouse)?.grp);
    if (action !== 'move') ui.aim = null;
    cursor(action);
    if (shown() !== was) cards();
  };
  // Camera motion and moving squads can change the command beneath a stationary pointer.
  pollHover = () => { if (mouse && !down && performance.now() >= nextHover) updateCursor(); };
  el.addEventListener('pointerleave',()=>{ mouse=null; cursor(''); });
  el.addEventListener('pointerup',()=>queueMicrotask(updateCursor));
  addEventListener('keyup',updateCursor);
  let down = null, path = null; const box = $('box');
  const cancel = () => { down = null; path = null; ui.draft = null; box.hidden = true; };
  el.addEventListener('pointercancel', cancel);
  el.addEventListener('lostpointercapture', cancel);
  addEventListener('blur', () => { cancel(); mouse = null; ui.aim = null; cursor(''); });
  const boxOn = e => down && down[2] === 0 && !down[4] && !path && (e.pointerType !== 'touch' || ui.multi) && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6;
  const drawBox = e => { const [x0, y0] = down; Object.assign(box.style, { left: Math.min(x0, e.clientX) + 'px', top: Math.min(y0, e.clientY) + 'px', width: Math.abs(e.clientX - x0) + 'px', height: Math.abs(e.clientY - y0) + 'px' }); box.hidden = false; };
  el.addEventListener('pointermove', e => {
    mouse=e.pointerType==='touch' ? null : [e.clientX,e.clientY];
    if (A.phase() === 'over' || e.pointerType === 'touch') { cursor(''); if (A.phase() !== 'over' && boxOn(e)) drawBox(e); else box.hidden = true; return; }   // a finger draws a box only while Add squad is on
    if (!e.buttons) { cancel(); updateCursor(); return; }
    if (cam.drag) { ui.aim = null; cursor(cam.drag.mode); return; }
    else if (path) {   // drawing a path: the line follows the pointer over the ground
      const g = groundPick(e.clientX, e.clientY), l = path.at(-1);
      if (g && Math.hypot(g.x - l[0], g.z - l[1]) > .5) path.push([g.x, g.z]);
    }
    else if (boxOn(e)) drawBox(e);   // a left drag draws the selection box
    const was = shown(), p = groundPick(e.clientX, e.clientY); ui.hover = p ? [p.x, p.z] : null;
    ui.aim = path?.length > 1 ? A.preview(ui.group, 0, 0, simplify(path)) : null;
    cursor('');
    if (shown() !== was) cards();
  });
  el.addEventListener('pointerleave', () => { const was = shown(); ui.hover = null; ui.aim = null; if (shown() !== was) cards(); });
  el.addEventListener('pointerdown', e => {
    if(A.frontlines() && A.phase()==='setup') return;
    if (e.pointerType === 'touch' && !e.isPrimary) { cancel(); return; }
    const add = e.ctrlKey || e.metaKey;
    down = [e.clientX, e.clientY, e.button, performance.now(), e.shiftKey, add]; path = null; ui.draft = null;
    if (e.pointerType !== 'touch' && (e.button===0 || e.button===2)) el.setPointerCapture(e.pointerId);
    if (A.phase() === 'over' || e.button !== 2 || e.shiftKey || !add || e.pointerType === 'touch' || !ui.group.length || ui.build) return;
    const p = groundPick(e.clientX, e.clientY);
    if (p) { path = [[p.x, p.z]]; ui.draft = { team: A.placementOf(ui.group[0])?.team ?? ui.team, pts: path }; ui.aim = null; }
  });
  el.addEventListener('pointerup', e => {
    const war = A.phase() === 'battle';   // in battle: select squads (in a skirmish, your own) and give them orders
    if (!down || A.phase() === 'over' || cam.drag?.moved) { cancel(); return; }
    const drag = boxOn(e), [x0, y0, btn, t0, sh, add] = down, line = path; cancel();
    const moved = Math.hypot(e.clientX - x0, e.clientY - y0) > 6;
    if (line && moved) {   // a drawn path: into waypoints (a short one is a click)
      let L = 0; for (let i = 1; i < line.length; i++) L += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
      if (L < 3) { routeClick(e.clientX, e.clientY); return; }
      const w = pickWorld(e.clientX, e.clientY); if (w) line[line.length - 1] = [w.x, w.z];   // let go over a roof: that building, as a click
      sayRoute(war ? A.order(ui.group, 0, 0, simplify(line)) : A.addPath(ui.group, simplify(line)), true, line.at(-1)); refresh(); return;
    }
    if (drag) {   // the squads in the box, of the side with more there (with Add squad on, a finger's box adds to the group)
      const touch = e.pointerType === 'touch', plus = add || touch, team = plus && ui.group.length ? A.placementOf(ui.group[0])?.team : null;
      const hits = boxSelect(x0, y0, e.clientX, e.clientY, g => A.commandable(g) && (team == null || A.placementOf(g)?.team === team));
      ui.group = plus ? [...new Set([...ui.group, ...hits])] : hits;
      if (ui.group.length) ui.bsel = null;
      if (ui.group.length) { ui.team = A.placementOf(ui.group[0])?.team ?? ui.team; say(touch ? `${ui.group.length} squad${ui.group.length > 1 ? 's' : ''}: press Done, then tap the ground to order` : ui.group.length > 1 ? `${ui.group.length} squads: right-click to order, Ctrl-right drag to draw a path` : 'Squad selected: right-click to order, Ctrl-right drag to draw a path', 2.2); }
      refresh(); return;
    }
    if (moved || sh) return;
    const p = groundPick(e.clientX, e.clientY), long = performance.now() - t0 > 600;
    const picked = figureAt(e.clientX, e.clientY, e.pointerType === 'touch'), g = picked?.grp;
    const remove = () => {
      if (!picked || !A.commandable(g)) return;
      if (A.inCamp() && A.campScreen() !== 'deploy') return;
      if (!A.inCamp() && A.mode() === 'skirmish') { say('In a skirmish your squads stay. Buy more from your buildings once it starts.', 2); return; }
      if (removeGroupAt(picked.x, picked.z, picked.team)) { A.removed(); refresh(); }
    };
    if (long && e.pointerType === 'touch') {
      if (!war) remove();
      else if (!ui.build && ui.group.includes(g)) holdSelection();
      return;
    }   // on a touch screen, a long press takes a squad back
    const touch=e.pointerType==='touch';
    if (war && ui.build && (touch || btn===2)) {
      if(!p) return;
      const k=ui.build,r=A.build(engSel(),k,p.x,p.z),n=A.buildingKinds()[k].name;
      say(r==='ok'?n+' begun':BUILD_NO[r] || "Can't build there",1.8,[p.x,p.z]);
      if(r==='ok') ui.build=null;
      refresh();return;
    }
    if (btn===2) {
      if(!war && add) {
        if(ui.group.length) undo(); else remove();
        refresh(); return;
      }
      if(!p) return;
      if (war && ui.bsel) { A.setRally(ui.bsel,p.x,p.z); say('Rally point set',1.2,[p.x,p.z]); }
      else if(ui.group.length) {
        if(war && add){
          const q=pickWorld(e.clientX,e.clientY)||p;
          const result=A.queueMove(ui.group,q.x,q.z);
          say(result==='ok'?'Waypoint queued':'Choose open ground',1.2,[q.x,q.z]);
          refresh();
        } else if(war && g!=null && A.placementOf(g)?.team!==A.placementOf(ui.group[0])?.team) sendAttack(g,p);
        else routeClick(e.clientX,e.clientY);
      } else if(!war) tryPlace(p.x,p.z);
      return;
    }
    if (btn!==0) return;
    if (!touch) ui.build=null;
    if (add) {
      if (g!=null && A.commandable(g) && (!ui.group.length || A.placementOf(ui.group[0])?.team===A.placementOf(g)?.team)) {
        ui.group = ui.group.includes(g) ? ui.group.filter(id=>id!==g) : [...ui.group,g];
        ui.bsel=null; ui.team=A.placementOf(g).team; refresh();
      }
      return;
    }
    if (ui.multi && e.pointerType === 'touch') {
      if (g != null && A.commandable(g) && A.placementOf(g)?.team === A.placementOf(ui.group[0])?.team) {
        ui.group = ui.group.includes(g) ? ui.group.filter(k => k !== g) : [...ui.group, g];
        refresh(); return;
      }
      ui.multi = false; refresh();
    }
    if (touch && war && g != null && ui.group.length && A.placementOf(ui.group[0])?.team !== A.placementOf(g)?.team) {
      sendAttack(g,p);
      return;
    }
    if (g != null && A.commandable(g)) ui.bsel = null;
    const w = war && A.mode() === 'skirmish' && g == null && (pickWorld(e.clientX, e.clientY) || p), bb = w && A.buildingAt(w.x, w.z);
    if (bb && bb.team === 0 && !ui.build) {   // one of your buildings: buy from it (going up: cancel it)
      ui.bsel = bb; ui.group = []; say(bb.done < 1 ? `${A.buildingKinds()[bb.kind].name} going up: cancel it for the unbuilt share back · right-click to set its rally point` : `${A.buildingKinds()[bb.kind].name}: click a card to buy · right-click to set the rally point`, 2.4); refresh(); return;
    }
    if (touch && war && ui.bsel && p && !ui.group.length) { A.setRally(ui.bsel, p.x, p.z); say('Rally point set', 1.2, [p.x, p.z]); return; }
    if (g != null && A.commandable(g)) { ui.sel = ui.sel === g ? null : g; if (ui.sel != null) ui.team = A.placementOf(g)?.team ?? ui.team; refresh(); return; }
    if(!touch) {ui.group=[]; ui.bsel=null;refresh();return;}
    if (ui.group.length) { routeClick(e.clientX, e.clientY); return; }
    if (p && !war) tryPlace(p.x, p.z);
  });
  el.addEventListener('dblclick', e => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || ui.build || e.sourceCapabilities?.firesTouchEvents || A.phase() === 'over') return;
    const u = figureAt(e.clientX,e.clientY);
    if (!u || !A.commandable(u.grp) || (ui.group.length && A.placementOf(ui.group[0])?.team !== u.team)) return;
    ui.group = boxSelect(0,0,innerWidth,innerHeight,g => {
      const p = A.placementOf(g);
      return p?.team === u.team && p.type === u.type && A.commandable(g);
    });
    ui.bsel = null; ui.team = u.team; refresh(); updateCursor();
  });
}
// with squads selected, a click on the map adds a waypoint (for a group, one each, fanned out across the march); a building
// sends infantry in (of a group, the nearest infantry squad; the rest wait outside)
function updateStance() {
  const button=$('stance');
  button.hidden=A.phase()!=='battle' || !ui.group.length;
  if (button.hidden) return;
  const held=ui.group.every(g=>activePlans.get(g)?.explicitHold);
  const canResume=A.mode()!=='skirmish' && !A.inCamp();
  if (button.dataset.held!==String(held)) button.dataset.held=String(held);
  const label=held ? (canResume?'Advance':'Holding') : 'Hold';
  if (button.textContent!==label) button.textContent=label;
}
function holdSelection() {
  const held=A.hold(ui.group);
  say(held ? (held===ui.group.length?'Hold position':'Holding '+held+' of '+ui.group.length+' squads') : 'Squad unavailable',1.2);
  refresh();
}
function sendAttack(g,p) {
  const sent = A.attack(ui.group, g);
  say(sent === 'ok' ? 'Attack' : sent === 'incompatible' ? 'Snipers cannot attack tanks' : 'Squad unavailable', 1.2, [p.x, p.z]);
}
function routeClick(cx, cy) {
  ui.aim = null;   // shown again from the new end of the route when the pointer next moves
  const p = pickWorld(cx, cy) || groundPick(cx, cy); if (!p) return;
  if (A.phase() === 'battle') { sayRoute(A.order(ui.group, p.x, p.z), false, [p.x, p.z]); refresh(); return; }   // an order: off they go
  if (ui.group.length === 1) {   // on one of its own numbered rings: mark smoke there (or take the mark off)
    const g0 = groundPick(cx, cy), route = A.placementOf(ui.sel)?.route || [];
    const i = g0 ? route.findIndex(q => Math.hypot(q[0] - g0.x, q[1] - g0.z) < 1.2) : -1;
    if (i >= 0) {
      const r = A.toggleSmoke(ui.sel, i);
      say(r === 'on' ? `Smoke grenade at point ${i + 1}` : r === 'off' ? 'Smoke mark taken off' : r === 'none left' ? 'No more smoke grenades: two a squad' : 'Only infantry carry smoke', 1.6);
      refresh(); return;
    }
  }
  sayRoute(ui.group.length > 1 ? A.addGroupPoint(ui.group, p.x, p.z) : A.addPoint(ui.sel, p.x, p.z), false, [p.x, p.z]);
  refresh();
}
const BUILD_NO = { busy: 'They are setting a charge: build once it has blown', supply: 'Not enough supply', zone: 'Build in your zone, or within 10 m of a flag you hold', road: 'Not on a road', building: 'Too close to another building: keep 2 m clear', blocked: 'Not there: it needs open, level ground', refused: 'Only your engineers can build' };
// what a click or a drawn path did, said to the player; a squad sent into a building is let go of
function sayRoute(r, drawn, at = null) {   // at: where they were sent, for the message to float over
  if (r === 'occupy') { say(ui.group.filter(g => A.placementOf(g)?.occ >= 0).length > 1 ? 'Occupy both floors' : 'Occupy building', 1.8, at); ui.group = []; }
  else if (r === 'assault') { say('Engineers open a way in for the infantry', 2.2, at); ui.group = []; }
  else if (r === 'breach') say(ui.group.length > 1 ? 'Engineers will blow a doorway there; the rest wait outside' : 'They will blow a doorway there', 1.8, at);
  else if (r === 'taken') say('One breach per engineer squad', 1.6, at);
  else if (r === 'refused') say("Can't send them there", 1.6, at);
  else if (r === 'busy') say('They are setting a charge: they go once it has blown', 1.8, at);
  else if (r==='ok' && !drawn && A.phase()==='battle') say('Move',.8,at);
  else if (drawn) say(ui.group.length > 1 ? 'Path drawn: they follow it in file and fan out at the end' : 'Path drawn', 1.4, at);
}
// what is under the pointer: the first block the view ray meets (a roof, a wall), else the ground
const rc = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pickWorld(cx, cy) {
  ndc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1); rc.setFromCamera(ndc, camera);
  const o = rc.ray.origin, d = rc.ray.direction, t = raycast(o.x, o.y, o.z, d.x, d.y, d.z, 600, 4000);
  return t >= 0 ? { x: o.x + d.x * (t + .05), z: o.z + d.z * (t + .05) } : null;
}
function pickTool(k) { ui.tool = k; ui.sel = null; refresh(); }

function tryPlace(x, z) {   // the zone the unit is dropped in decides its side
  if (A.inCamp()) {   // the campaign: the picked card, into blue's zone
    if (A.campScreen() !== 'deploy') return;
    if (!ui.card) { say('Pick one of your squads first'); return; }
    const r = A.placeCard(ui.card, x, z);
    if (r === 'ok') { const next = A.campCards().find(c => !A.placedCard(c.key)); ui.card = next ? next.key : null; refresh(); }
    else say(r === 'placed' ? 'That squad is on the table already: Ctrl-right-click it to take it back' : r === 'cap' ? `This mission takes up to ${A.mission().cap} squads` : 'Not there: your squads go on open ground in the blue zone (west)', 2);
    return;
  }
  if (A.mode() === 'skirmish') { say('In a skirmish, units are bought from your buildings once it starts'); return; }
  const T = TYPES[ui.tool], t = sideAt(x), [a, b] = ZONES[t];
  if (x < a || x > b || z < ZZ[0] || z > ZZ[1]) { say(`Drop units in the blue zone (west) or the red zone (east)`); return; }
  if (T.cost > budgetLeft(t)) { say(`Not enough left in ${TEAMS[t].name}'s budget`); return; }
  if (!canPlace(ui.tool, t, x, z)) { say(`Not there: ${TEAMS[t].name}'s units go on open ground inside the zone`); return; }
  A.place(ui.tool, t, x, z); ui.team = t; refresh();
}
export function stepGhost() {
  if(A.frontlines()) return;
  pollHover();
  if (A.inCamp()) {
    const c = A.campScreen() === 'deploy' && ui.hover && !ui.group.length && ui.card && !A.placedCard(ui.card) && A.campCards().find(c => c.key === ui.card);
    if (!c) { ghost(null); return; } const [x, z] = ui.hover; ghost(c.type, 0, x, z, canPlace(c.type, 0, x, z)); return;
  }
  if (A.phase() !== 'setup' || A.mode() === 'skirmish' || !ui.hover || !ui.tool || ui.group.length) { ghost(null); return; }
  const [x, z] = ui.hover, t = sideAt(x); ghost(ui.tool, t, x, z, canPlace(ui.tool, t, x, z) && TYPES[ui.tool].cost <= budgetLeft(t));
}

// ───────────────────────── keys
export function bindKeys() {
  addEventListener('keydown', e => {
    if(A.frontlines()?.cards) return;
    if(A.frontlines() && A.phase()==='setup' && !['Space','Escape','KeyL','KeyT','KeyV'].includes(e.code)) return;
    // The camera listens first. Reserve F for groups, including held-key repeats.
    if (e.code === 'KeyF' && ui.group.length > 1) cam.keys.KeyF = false;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.repeat) return;
    if (!$('view').hidden || document.body.hasAttribute('data-menu')) {
      if (e.code === 'Escape') { settings(false); showHub(false); }
      return;
    }
    if (!$('keys').hidden) {
      if (e.code === 'Escape') $('closeKeys').click();
      return;
    }
    const ph = A.phase();
    if (ph === 'setup' && A.inCamp() && /^Digit[1-9]$/.test(e.code)) { const c = A.campCards()[+e.code.slice(5) - 1]; if (c && A.campScreen() === 'deploy') { ui.card = c.key; refresh(); } }
    else if (ph === 'setup' && e.code >= 'Digit1' && e.code <= 'Digit' + ORDER.length) pickTool(ORDER[+e.code.slice(5) - 1]);
    else if (ph === 'setup' && A.inCamp() && e.code === 'Tab') e.preventDefault();
    else if (ph === 'setup' && e.code === 'Tab') { e.preventDefault(); ui.team ^= 1; ui.sel = null; refresh(); }
    else if (e.code === 'Escape' && ui.build) { ui.build = null; refresh(); }
    else if (e.code === 'Escape' && ui.bsel) { ui.bsel = null; refresh(); }
    else if (e.code === 'Escape' && ui.group.length) { ui.group = []; refresh(); }
    else if (e.code === 'KeyB' && ph === 'battle' && A.mode() === 'skirmish') { const o = ['barracks', 'motor', 'pit'], k = ui.build == null ? o[0] : o[o.indexOf(ui.build) + 1]; if (k) pickBuild(k); else { ui.build = null; refresh(); } }   // through the three, then off
    else if (ph !== 'setup' && e.code === 'KeyP') A.togglePlans();
    else if (e.code === 'Space') { e.preventDefault(); if (ph === 'setup' && A.campScreen() === 'brief') A.deploy(); else if (ph === 'setup' && A.campScreen() !== 'camp') A.fight(); else if (ph === 'battle') A.setSpeed(A.speed() ? 0 : 1); }
    else if (e.code === 'KeyF' && !e.ctrlKey && !e.metaKey) cycleFormation();
    else if (e.code === 'KeyC') { cam.director = !cam.director; refresh(); }
    else if (e.code === 'KeyL') A.cycleTod();
    else if (e.code === 'KeyV') A.toggleCut();
    else if (e.code === 'KeyT') { TS.on = !TS.on; say(TS.on ? 'Tilt-shift on' : 'Tilt-shift off', 1.2); }
    else if (e.code === 'KeyG' && !e.ctrlKey && !e.metaKey) { front.on = !front.on; say(front.on ? 'Front line on' : 'Front line off', 1.2); refresh(); }
    else if (e.code === 'Escape') { if (ph === 'over') { if (A.inCamp()) A.cont(); else A.edit(); } }
    else if (ph==='battle' && e.code==='KeyH' && ui.group.length) {
      holdSelection();
    }
    else if (ph === 'battle' && e.code === 'Digit1') A.setSpeed(.5);
    else if (ph === 'battle' && e.code === 'Digit2') A.setSpeed(1);
    else if (ph === 'battle' && e.code === 'Digit3') A.setSpeed(2);
    else if (ph === 'battle' && e.code === 'Digit4') A.setSpeed(4);
  });
}

// ───────────────────────── the battle bar, the feed, the result
let lastFeed = 0;
// the mission's objectives, top left: each line ticked when met (bonus lines starred, struck through once missed)
let objHtml = '';
export function showObjs(lines) {
  const el = $('objs'); if (!lines) { el.hidden = true; objHtml = ''; return; }
  const h = lines.map(l => `<div class="${l.bonus ? 'bonus' : ''}${l.done ? ' done' : ''}${l.failed && !l.done ? ' failed' : ''}">${l.bonus ? '★ ' : ''}${l.text}</div>`).join('');
  if (h !== objHtml) { el.innerHTML = h; objHtml = h; } el.hidden = false;
}
const marks = new Map(), garrisons = new Map();
function updateGarrisons() {
  const live = new Set();
  for (const p of activePlans.values()) {
    if (p.mode !== 'occupy' || p.occ < 0) continue;
    const s = sites[p.occ];
    if (!s || s.dead || s.upstairs.length < 6) continue;
    let count = 0;
    for (const u of units) if (u.alive && u.grp === p.grp && u.slot && !!u.slot.y === p.upper) count++;
    if (!count) continue;
    live.add(p.grp);
    let el = garrisons.get(p.grp);
    if (!el) {
      el = document.createElement('button');
      el.className = 'garrison' + (p.team ? ' red' : '');
      el.disabled = !A.commandable(p.grp);
      el.onclick = () => {
        if (!A.commandable(p.grp)) return;
        ui.bsel = null; ui.team = p.team; ui.sel = p.grp; refresh();
      };
      document.body.append(el); garrisons.set(p.grp,el);
      el.site = null;
    }
    const floor = p.upper ? '2F' : '1F', label = floor + '  ·  ' + count;
    if (el.textContent !== label) el.textContent = label;
    el.title = (p.upper ? 'Upstairs' : 'Ground floor') + ' · ' + p.leader.T.name;
    el.classList.toggle('upper',p.upper);
    el.classList.toggle('selected',ui.group.includes(p.grp));
    if (el.site !== s) { el.site = s; pin(el, [(s.x0+s.x1)/2, 4, (s.z0+s.z1)/2]); }
  }
  for (const [g,el] of garrisons) if (!live.has(g)) { unpin(el); el.remove(); garrisons.delete(g); }
}
function clearMarks() {
  for (const el of garrisons.values()) { unpin(el); el.remove(); }
  garrisons.clear();
  for (const el of marks.values()) { unpin(el); el.remove(); }
  marks.clear();
}
function updateMarks() {
  const targets = new Set();
  for (const plan of activePlans.values()) {
    const g = plan.attack;
    if (g == null) continue;
    targets.add(g);
    if (marks.has(g)) continue;
    const el = document.createElement('div');
    el.className = 'attackMark'; el.textContent = '▼'; el.setAttribute('aria-label', 'Attack target');
    document.body.append(el); marks.set(g, el);
    pin(el, () => {
      const u = units.find(u => u.alive && u.grp === g);
      return u ? [u.x, u.y + 3, u.z] : null;
    });
  }
  for (const [g, el] of marks) if (!targets.has(g)) { unpin(el); el.remove(); marks.delete(g); }
}
export function drawBattle(time, speed, sk) {
  if (A.phase() === 'battle') { updateMarks(); updateGarrisons(); }
  if (ui.group.length && A.phase()==='battle') {
    const ids=new Set();
    for (const u of units) if (u.alive) ids.add(u.grp);
    if (ui.group.some(g=>!ids.has(g))) {
      ui.group=ui.group.filter(g=>ids.has(g));
      refresh();
    }
    updateStance();
  }
  if (ui.bsel?.dead) refresh();
  if (!sk) $('cap0').hidden = $('cap1').hidden = true;
  if (sk && ui.bsel) {   // the queue on the cards
    const b = ui.bsel;
    if ((b.done < 1) !== prodUp) refresh();   // finished while selected: its cards
    const bk = document.querySelector('#pkinds [data-cancel] .back'); if (bk) bk.textContent = `+${Math.round(A.buildingKinds()[b.kind].cost * (1 - b.done))} back`;
    document.querySelectorAll('#pkinds button[data-t]').forEach(c => {
      const t = c.dataset.t, n = b.q.filter(q => q === t).length, head = b.q[0] === t;
      c.querySelector('.qn').textContent = n ? n : ''; c.querySelector('.pb i').style.width = head ? (b.qt / A.buildTime(t) * 100) + '%' : '0';
      c.classList.toggle('poor', SK.supply[0] < TYPES[t].cost);
    });
  }
  if (sk && !$('buildbar').hidden) { const K = A.buildingKinds(); document.querySelectorAll('#bkinds button').forEach(b => b.classList.toggle('poor', SK.supply[0] < K[b.dataset.k].cost)); }
  if (sk) for (let t = 0; t < 2; t++) {
    $('sup' + t).innerHTML = `${Math.floor(SK.supply[t]).toLocaleString()}<small>+${income(t)}/s</small>`;
    const c = $('cap' + t), f = SK.cap[t] / HOLD_HQ; c.hidden = !f; if (f) c.firstChild.style.width = (Math.min(1, f) * 100).toFixed(1) + '%';   // their HQ being taken
  }
  const s0 = strength(0), s1 = strength(1), tot = s0 + s1 || 1;
  $('sb0').style.width = (s0 / tot * 100) + '%'; $('sb1').style.width = (s1 / tot * 100) + '%';
  $('n0').textContent = alive(0); $('n1').textContent = alive(1);
  const m = Math.floor(time / 60), s = Math.floor(time % 60); $('clock').textContent = `${m}:${String(s).padStart(2, '0')}`;
  document.querySelectorAll('#speed button').forEach(b => b.classList.toggle('on', +b.dataset.s === speed));
  if (stats.feed.length !== lastFeed || stats.feed.length && stats.feed[stats.feed.length - 1].at !== lastFeed) {
    lastFeed = stats.feed.length;
    $('feed').innerHTML = stats.feed.slice(-5).map(f => `<div class="${f.t ? 'red' : 'blue'}">${f.s}</div>`).join('');
  }
}
// the battle's story: its longest killing shot, the squad that killed most, its deadliest blast (stats.best)
function highlights() {
  const B = stats.best, who = q => `<small>${TEAMS[q.team].name} ${TYPES[q.type]?.name || q.type}</small>`;
  let top = null; for (const q of B.squads.values()) if (!top || q.n > top.n) top = q;
  const beat = noteRecords({ far: B.far?.d || 0, squad: top?.n || 0, blast: B.blast?.n || 0 }), tag = k => beat.has(k) ? ' <em class="rec">record</em>' : '';
  return (B.far ? `<div><span>Longest shot ${who(B.far)}</span><b>${Math.round(B.far.d)} m${tag('far')}</b></div>` : '') +
    (top ? `<div><span>Deadliest squad ${who(top)}</span><b>${top.n} kill${top.n === 1 ? '' : 's'}${tag('squad')}</b></div>` : '') +
    (B.blast ? `<div><span>Deadliest blast ${who(B.blast)}</span><b>${B.blast.n} at once${tag('blast')}</b></div>` : '');
}
// the bests across every battle played here (localStorage 'vf.records': far m, squad kills, blast kills, battles).
// Returns the highlights that beat an old best; the first time each is set it is not called a record.
function noteRecords(cur) {
  let R = null; try { R = JSON.parse(localStorage.getItem('vf.records')); } catch { R = null; }
  R = { far: 0, squad: 0, blast: 0, battles: 0, ...(R || {}) };
  const beat = new Set();
  for (const k of ['far', 'squad', 'blast']) if (cur[k] > R[k]) { if (R[k] > 0) beat.add(k); R[k] = cur[k]; }
  R.battles++;
  try { localStorage.setItem('vf.records', JSON.stringify(R)); } catch { /* private mode: no records */ }
  return beat;
}
export function showEnd(win, time, blocks) {
  $('endP').textContent = 'Battle report';
  const T = win < 0 ? null : TEAMS[win];
  $('endT').textContent = T ? `${T.name} holds the field` : win === -2 ? 'Stalemate' : 'Nobody is left standing';
  $('endT').className = T ? (win ? 'red' : 'blue') : '';
  const m = Math.floor(time / 60), s = Math.floor(time % 60);
  $('endS').innerHTML = `
    <div><span>Battle lasted</span><b>${m}:${String(s).padStart(2, '0')}</b></div>
    <div><span>Blue losses</span><b>${stats.lost[0]} <small>(${Math.round(stats.value[0]).toLocaleString()})</small></b></div>
    <div><span>Red losses</span><b>${stats.lost[1]} <small>(${Math.round(stats.value[1]).toLocaleString()})</small></b></div>
    <div><span>Blocks destroyed</span><b>${Math.max(0, blocks).toLocaleString()}</b></div>
    <div><span>Rounds fired</span><b>${stats.shots.toLocaleString()}</b></div>` + highlights() + (A.mode() === 'skirmish' ? `
    <div><span>Units built <small>blue · red</small></span><b>${SK.built[0]} · ${SK.built[1]}</b></div>
    <div><span>Supply earned <small>blue · red</small></span><b>${Math.round(SK.earned[0]).toLocaleString()} · ${Math.round(SK.earned[1]).toLocaleString()}</b></div>` : '');
  $('rand').hidden = !!A.frontlines();   // an operation's report: its own buttons
  $('end').hidden = false;
}
// the campaign's end card: each objective met or not, and for a victory the stars, requisition, promotions, the fallen
// and what the win unlocked
export function showDebrief(win, m, lines, d, time) {
  $('endT').textContent = win ? 'Victory' : 'Defeat'; $('endT').className = win ? 'blue' : 'red';
  $('endP').textContent = `${m.day} · ${m.title}`;
  const row = (a, b) => `<div><span>${a}</span><b>${b}</b></div>`;
  let h = lines.map(l => row(`${l.bonus ? '★ ' : ''}${l.text}`, l.done ? '✓' : '✗')).join('') + row('Time', clockOf(time)) + highlights();
  if (win) {
    h += row('Stars', `<span class="stars">${'★'.repeat(d.stars)}<s>${'★'.repeat(3 - d.stars)}</s></span>`);
    h += row(`Requisition <small>${d.stars} ★ × 150 · ${d.kills} kill${d.kills === 1 ? '' : 's'} × 5</small>`, `+${d.req}`);
    for (const p of d.promotions) h += row(`${p.name}`, `${p.from} → ${p.to}`);
    for (const f of d.fallen) h += row(`<s>${f}</s>`, 'fallen');
    for (const t of d.unlocked) h += row(`${TYPES[t].name} unlocked`, '🔓');
  } else h += row('The company goes back as it went in', '');
  $('endS').innerHTML = h; $('end').hidden = false;
}
export function hideEnd() { $('end').hidden = true; $('feed').innerHTML = ''; lastFeed = 0; }
export function stepMsg(dt) { if (ui.msgT > 0 && (ui.msgT -= dt) <= 0) $('msg').style.opacity = 0; }
