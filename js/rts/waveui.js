import { pin } from './worldui.js';
import { groundAt } from './nav.js';
import { cam } from './camera.js';
let current, beacon, relayPin, relief;
// Frontlines uses the existing battle controls. Only the draft takes focus.
let hud, draft, choose, deploy, shown, last, committed;
const style = `
#waveBeacon{position:fixed;top:0;left:0;pointer-events:none;background:#101d29df;color:var(--gold);border-radius:4px;padding:4px 8px;font-size:11px;letter-spacing:1.2px;text-transform:uppercase;font-weight:bold}
#waveBeacon::after{content:'';position:absolute;left:calc(50% - 5px);bottom:-5px;border-top:5px solid var(--gold);border-inline:5px solid transparent}
#waveHUD .centerWave{pointer-events:auto;color:#ffdd8b;background:none;border:0;padding:4px 0 3px;font-size:13px}
#waveHUD[data-setup] .centerWave{display:none}
#waveHUD{pointer-events:none;position:fixed;z-index:3;left:var(--edge);bottom:calc(var(--floor) + 12px);width:min(255px,65vw);padding:12px 14px;border:1px solid #ecf6ff29;border-radius:10px;background:linear-gradient(125deg,#0c1723f5,#16202de6);box-shadow:0 4px 18px #0003;color:var(--chalk);box-sizing:border-box;overflow:hidden}
#waveHUD header{display:flex;align-items:center;gap:8px;text-transform:uppercase;font-size:14px;font-weight:800;letter-spacing:.09em;color:var(--gold)}
#waveHUD time{margin-left:auto;font-weight:700;color:white;letter-spacing:.04em}
#waveHUD time.urgent{color:#ff896d}
#waveHUD p{margin:4px 0;font-size:16px;font-weight:600}
#waveHUD i{display:block;position:absolute;bottom:0;left:0;height:4px;width:100%;background:linear-gradient(90deg,#5b9cff,#a7daff);transform-origin:left}
body[data-menu] #waveHUD,body:has(#view:not([hidden]),#keys:not([hidden])) #waveHUD,body[data-phase=over] #waveHUD{display:none}
#waveHUD[data-setup]{bottom:calc(var(--floor) + 90px);width:min(360px,100vw - 2 * var(--edge));pointer-events:auto}
#waveHUD:not([data-setup]) nav,#waveHUD:not([data-setup]) h3,#waveHUD[data-setup] i{display:none}
#waveHUD h3{margin:6px 0 0;font-size:21px}
#waveHUD nav{display:flex;gap:5px;margin-top:9px}
#waveHUD nav button{flex:1;background:#ffffff10;border:1px solid #ffffff20;border-radius:6px;min-height:44px;padding:4px;color:#eff5ff;font-size:15px;font-weight:700}
#waveHUD nav button[aria-pressed=true]{color:#171f27;background:var(--gold)}
#waveHUD nav button:hover,#waveHUD nav button:focus-visible{border-color:var(--gold)}
#waveDraft{inset:0;background:none;border:none;padding:0;width:100%;height:100%;max-height:none;max-width:none;color:var(--chalk);overscroll-behavior:contain}
#waveDraft::backdrop{background:radial-gradient(ellipse at 50% 38%,#0c1925a8,#070e17f7)}
#waveDraft section{width:min(960px,100%);box-sizing:border-box;min-height:100%;margin:auto;padding:var(--top) var(--edge) var(--floor);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
#waveDraft header{color:var(--gold);font-size:clamp(13px,1.5vw,18px);text-transform:uppercase;letter-spacing:.16em;font-weight:700}
#waveDraft h2{font-size:clamp(28px,5vw,52px);margin:5px 0;line-height:1.06;text-shadow:0 2px 8px #0007}
#waveDraft small{font-size:16px;color:#e0e7ef}
#waveDraft .choices{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(10px,2vw,24px);margin-top:clamp(16px,4vh,36px);width:100%}
#waveDraft button{--tint:#bcd7d3;position:relative;display:flex;align-items:center;flex-direction:column;padding:20px 16px 16px;gap:12px;border:1px solid var(--tint);border-top-width:4px;border-radius:12px;background:#131f2b;box-shadow:0 8px 30px #0005;transition:transform .16s,box-shadow .16s;touch-action:manipulation;overflow:hidden;isolation:isolate}
#waveDraft button::before{content:"";position:absolute;inset:0;z-index:-1;background:radial-gradient(ellipse at top,var(--tint),transparent 73%);opacity:.25}
#waveDraft [data-rarity=Rare]{--tint:#79c4ff}
#waveDraft [data-rarity=Epic]{--tint:#d3a0ff}
#waveDraft [data-rarity=Legendary]{--tint:#ffc04a}
#waveDraft button:focus-visible{outline:3px solid white;outline-offset:3px}
#waveDraft button:active{transform:scale(.98)}
#waveDraft b{color:var(--tint);font-size:14px;letter-spacing:.12em;text-transform:uppercase}
#waveDraft svg{width:100%;height:clamp(70px,17vh,155px);color:var(--tint);filter:drop-shadow(0 7px 4px #0004)}
#waveDraft strong{font-size:clamp(20px,2.7vw,30px);font-weight:800;line-height:1.06}
#waveDraft span{font-size:clamp(15px,1.6vw,18px);color:#dee7f1;margin-bottom:10px;line-height:1.25}
#waveDraft em{margin-top:auto;display:flex;align-items:center;justify-content:center;gap:8px;align-self:stretch;border-radius:6px;font-style:normal;color:#111e2c;font-weight:800;background:var(--tint);height:40px;font-size:16px}
#waveDraft kbd{background:#1019211a;color:inherit;border-color:#10192133}
@media(hover:hover){#waveDraft button:hover{transform:translateY(-4px);box-shadow:0 0 0 2px var(--tint),0 12px 34px #0007}}
@media(pointer:coarse){#waveDraft kbd{display:none}}
@media(max-width:760px),(max-height:520px){
  #waveHUD{padding:7px 10px;width:min(225px,64vw);bottom:var(--floor)}
  #waveHUD header{font-size:12px} #waveHUD p{font-size:14px;margin:2px 0}
  #waveHUD[data-setup]{bottom:calc(var(--floor) + 74px)}
  #waveHUD h3{font-size:18px;margin-top:3px}
  #waveHUD nav button{font-size:14px}
  #waveDraft button{padding:10px;gap:7px}
  #waveDraft b{font-size:12px;letter-spacing:.07em}
  #waveDraft em{height:30px}
  #waveDraft span{margin:0;font-size:14px}
}
@media(max-height:480px) and (orientation:landscape){
  #waveDraft h2{font-size:22px;margin:2px 0}
  #waveDraft small{font-size:13px}
  #waveDraft .choices{margin-top:8px}
  #waveDraft button{padding:8px;gap:5px}
  #waveDraft svg{height:clamp(34px,14vh,64px)}
  #waveDraft strong{font-size:17px} #waveDraft span{font-size:13px}
  #waveDraft em{display:none}
}
@media(max-width:560px) and (orientation:portrait),(max-width:470px){
  #waveDraft .choices{grid-template-columns:1fr}
  #waveDraft button{display:grid;text-align:left;grid-template-columns:23% 1fr;gap:4px 12px;border-width:1px 1px 1px 4px;padding:14px 12px}
  #waveDraft svg{grid-area:1/1/4/2;height:auto}
  #waveDraft em{display:none}
  #waveDraft small{font-size:14px}
}
@media(prefers-reduced-motion:reduce){#waveDraft button{transition:none}}
`;

// Small cut-paper insignia on a common field, recolored by the draw's rarity.
const marks = {
  rifle: 'M23 27h34l-17-13z M21 32l19-8 19 8v8l-19-8-19 8z M21 44l19-8 19 8v8l-19-8-19 8z M21 56l19-8 19 8v8l-19-8-19 8z',
  rocket: 'M39 40l-9-9 16-16 19-3-3 19-16 16z M29 34l-13 1 9-9 10-1z M44 49l-1 13 10-10v-11z M27 38l12 12-6 2-9-9z M24 46l7 7-18 12z',
  medic: 'M32 16h16v16h16v16H48v16H32V48H16V32h16z',
  tank: 'M12 44h56v7l-6 7H18l-6-7z M20 48v5h7v-5z M36 48v5h8v-5z M53 48v5h7v-5z M13 41l7-10h5l4-9h15l6 5h21v5H51l10 9z',
  air: 'M40 10l4 8 1 13 24 13v6l-24-6-1 13 8 6v4l-12-3-12 3v-4l8-6-1-13-24 6v-6l24-13 1-13z',
  engineer: 'M17 15l11 11 7-7-5-5c11-2 19 8 15 18l19 19-9 9-19-19C25 45 13 34 17 15z M54 14l10 10-13 9-5-5z M15 54l13-13 8 8-13 13z',
  shield: 'M40 12l24 9v18c0 12-12 22-24 28-12-6-24-16-24-28V21z M40 20l-16 6v13c0 8 8 15 16 20z',
};

export function initWaveUI(pick, onDeploy) {
  choose = pick;
  deploy = onDeploy;
  if (hud) return;
  const sheet = document.createElement('style');
  sheet.textContent = style;
  document.head.append(sheet);
  hud = document.createElement('aside');
  hud.id = 'waveHUD';
  hud.hidden = true;
  hud.innerHTML = '<header><strong></strong><time></time></header><h3></h3><p></p><nav aria-label="Starting location"></nav><i></i>';
  draft = document.createElement('dialog');
  draft.id = 'waveDraft';
  draft.setAttribute('aria-labelledby','waveHeading');
  draft.innerHTML = '<section><header></header><h2 id="waveHeading">Choose a power-up</h2><small></small><div class="choices"></div></section>';
  const center=document.createElement('button');
  center.className='centerWave';
  center.textContent='View objective';
  center.onclick=()=>{
    const p=current?.flags[0];
    if(p) Object.assign(cam,{gx:p.x,gz:p.z,gdist:innerWidth<innerHeight?110:85,director:false});
    center.blur();
  };
  relief=document.createElement('button');
  relief.className='centerWave';
  relief.style.cssText='margin-left:10px;color:#98edc3';
  relief.textContent='Find allies';
  relief.hidden=true;
  relief.onclick=()=>{
    const r=current?.relay;
    if(r && !r.used) Object.assign(cam,{gx:r.x,gz:r.z,gdist:innerWidth<innerHeight?110:85,director:false});
    relief.blur();
  };
  hud.append(center,relief);
  beacon=document.createElement('div');
  beacon.id='waveBeacon';
  document.body.append(hud,draft,beacon);
  pin(beacon,()=>{
    const p=current?.flags[0];
    return p && !current.cards?[p.x,groundAt(p.x,p.z)+6,p.z]:null;
  });
  relayPin=document.createElement('div');
  relayPin.style.cssText='position:fixed;top:0;left:0;pointer-events:none;background:#12302ee6;color:#b0ffd8;padding:4px 7px;border:1px solid #72cd9c88;border-radius:4px;font-size:11px;font-weight:700';
  document.body.append(relayPin);
  pin(relayPin,()=>{
    const r=current?.relay;
    return r && !r.used && !current.cards?[r.x,3,r.z]:null;
  });
  draft.oncancel = e => e.preventDefault();
  window.addEventListener('keydown',e => {
    if (!draft.open) return;
    e.stopImmediatePropagation();
    if (e.repeat) { e.preventDefault(); return; }
    if (/^[123]$/.test(e.key)) { e.preventDefault(); draft.querySelectorAll('button')[Number(e.key)-1]?.click(); }
  },true);
}

function makeCard(card, index) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.card = card.id;
  button.dataset.rarity = card.rarity;
  button.innerHTML = `<b></b><svg viewBox="0 0 80 80" aria-hidden="true" fill="currentColor">
    <circle cx="40" cy="40" r="37" fill-opacity=".08" stroke="currentColor" stroke-opacity=".32" stroke-dasharray="2 3"/>
    <path fill-rule="evenodd" d="${marks[card.icon] || marks.shield}"/></svg>
    <strong></strong><span></span><em><kbd>${index+1}</kbd> Choose</em>`;
  button.querySelector('b').textContent = card.rarity;
  button.querySelector('strong').textContent = card.title;
  button.querySelector('span').textContent = card.desc;
  button.onclick = () => {
    if (committed || !draft.open) return;
    committed = true;
    choose(card.id);
  };
  return button;
}

export function drawWaveUI(state) {
  if (!hud) return;
  current=state;
  if(state && beacon.textContent!==state.task) beacon.textContent=state.task;
  relief.hidden=!state?.relay || state.relay.used;
  if(!relief.hidden){
    const text='Hold '+Math.ceil(5-state.relay.time)+'s · Allies';
    if(relayPin.textContent!==text) relayPin.textContent=text;
  }
  if (state?.cards?.length) {
    if (draft.open && shown === state.wave) return;
    hud.hidden = true;
    shown = state.wave;
    committed = false;
    draft.querySelector('header').textContent = state.name + ' · Wave ' + state.wave + ' cleared';
    draft.querySelector('small').textContent = state.alive + ' units standing · Pick one to start wave ' + (state.wave+1);
    draft.querySelector('.choices').replaceChildren(...state.cards.map(makeCard));
    if (!draft.open) draft.showModal();
    return;
  }
  if (draft.open) draft.close();
  if (!state) {
    if (!hud.hidden) hud.hidden = true;
    return;
  }
  if (hud.hidden) hud.hidden = false;
  const setup = !!state.setup;
  if (last?.setup !== setup) hud.toggleAttribute('data-setup',setup);
  const starts = setup && state.starts ? state.starts.join('|') : '';
  if (setup && (last?.name !== state.name || !last?.setup)) hud.querySelector('h3').textContent = state.name;
  if (last?.starts !== starts) {
    hud.querySelector('nav').replaceChildren(...(setup ? state.starts || [] : []).map((label,i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.start = i;
      b.textContent = label;
      b.onclick = () => { b.blur(); deploy(i); };
      return b;
    }));
  }
  if (starts && (last?.starts !== starts || last?.start !== state.start)) {
    hud.querySelectorAll('button').forEach((b,i) => b.setAttribute('aria-pressed',String(i === state.start)));
  }
  const time = Math.max(0, Math.ceil(state.remaining));
  const progress = Math.round(Math.min(1,Math.max(0,state.progress))*100);
  const label = (state.allies ? 'Green +'+state.allies : state.role) + ' · Wave ' + state.wave + '/' + state.total;
  if (last?.label !== label) hud.querySelector('strong').textContent = label;
  if (last?.time !== time) {
    const timer = hud.querySelector('time');
    timer.textContent = Math.floor(time/60) + ':' + String(time%60).padStart(2,'0');
    timer.classList.toggle('urgent',time <= 10);
  }
  const detail=state.line!=null && state.role==='Defend'?'Incoming · '+state.approach:'';
  if(detail!==last?.detail){
    const hint=hud.querySelector('.incoming') || document.createElement('div');
    hint.className='incoming'; hint.textContent=detail; hint.hidden=!detail;
    hint.style.cssText='color:#ffd18a;font-size:13px;line-height:1.2';
    hud.querySelector('p').after(hint);
  }
  if (last?.objective !== state.objective) hud.querySelector('p').textContent = state.objective;
  if (last?.progress !== progress) hud.querySelector('i').style.transform = 'scaleX(' + progress/100 + ')';
  last = {label,time,detail,objective:state.objective,progress,setup,name:state.name,starts,start:state.start};
}
