// ───────────────────────── the campaign: The Long Week — eight missions, the company that fights them, requisition,
// unlocks and the save. Plain data and rules; main and ui put them on the table
import { TYPES } from './config.js';

export const SAVE_KEY = 'voxel-front.campaign.v1';
export const RANKS = ['Private', 'Corporal', 'Sergeant', 'Veteran'];
export const rankOf = xp => xp >= 20 ? 3 : xp >= 10 ? 2 : xp >= 4 ? 1 : 0;
export const REQ_STAR = 150, REQ_KILL = 5, TOP_UP = 60;
const BASE = ['rifle', 'engineer'];

// a mission: map (0 Village, 1 Old Town, 2 Farmland), cond (0 day, 1 dusk, 2 night, 3 fog), kind 'battle' (both sides
// set out, red by Auto-fill on redBudget with redSeed) or 'skirmish' (the commander, one notch harder with harder);
// cap: most squads you may bring; recruits: free squads for this mission; objectives (all to win) and bonus (a star
// each, or two for a lone bonus); waves (red reinforcements); unlocks (types you may buy once it is won); text: the dispatch.
// A destroy objective or an intact bonus may name its building by a point on it (at: [x, z]); pits: red gun pits the
// mission starts with, a howitzer in each
export const MISSIONS = [
  { id: 'first-light', day: 'Monday, dawn', title: 'First Light', map: 0, cond: 1, kind: 'battle', cap: 4, recruits: [], redBudget: 900, redSeed: 11,
    objectives: [{ k: 'clear' }], bonus: [{ k: 'losses', n: 1 }], waves: [], unlocks: [],
    text: ['The lamps are still lit in the village when we come over the hedges.', 'A few of theirs are dug in among the houses. Clear them out before the light comes up.'] },
  { id: 'crossroads', day: 'Monday, evening', title: 'The Crossroads', map: 0, cond: 1, kind: 'battle', cap: 5, recruits: ['rifle'], redBudget: 1000, redSeed: 23,
    objectives: [{ k: 'hold', n: 3, t: 60 }], bonus: [{ k: 'time', t: 360 }],
    waves: [{ t: 70, lane: 'mid', units: ['rifle', 'rifle'], to: 'hunt', say: 'Red riflemen coming in on the main road' },
      { t: 160, lane: 'n', units: ['rifle', 'rocket'], to: 'hunt', say: 'More of them on the north lane' }],
    unlocks: ['rocket'],
    text: ['The roads meet here, and whoever holds the flags holds the valley.', 'Take three of them and keep them a full minute. They will send men to take them back.'] },
  { id: 'long-field', day: 'Tuesday', title: 'The Long Field', map: 2, cond: 0, kind: 'battle', cap: 6, recruits: ['rocket', 'rocket'], redBudget: 700, redSeed: 37,
    objectives: [{ k: 'survive', t: 240 }], bonus: [{ k: 'losses', n: 2 }],
    waves: [{ t: 30, lane: 'mid', units: ['rifle', 'rifle'], to: { zone: 0 }, say: 'Riflemen across the wheat' },
      { t: 80, lane: 's', units: ['tank', 'rifle'], to: { zone: 0 }, say: 'A tank on the south track' },
      { t: 140, lane: 'n', units: ['tank', 'rifle', 'rifle'], to: { zone: 0 }, say: 'Tanks in the north field' },
      { t: 200, lane: 'mid', units: ['tank', 'tank', 'rocket'], to: { zone: 0 }, say: 'Their last push: armour down the middle' }],
    unlocks: ['tank'],
    text: ['Open fields, and their armour has come up in the night.', 'Two rocket teams have joined us. Hold the farm for four minutes, until our own tanks are across the river.'] },
  { id: 'lights-out', day: 'Wednesday night', title: 'Lights Out', map: 1, cond: 2, kind: 'battle', cap: 6, recruits: ['engineer'], redBudget: 1300, redSeed: 41,
    objectives: [{ k: 'destroy', label: 'the depot', at: [55.5, 78.6] }], bonus: [{ k: 'losses', n: 1 }, { k: 'time', t: 420 }], waves: [],
    unlocks: ['sniper'],
    text: ['Their supply depot is in the old town, behind a lot of stone.', 'Go in the dark. Engineers can blow a way through; the depot has to come down.'] },
  { id: 'fog-fields', day: 'Thursday', title: 'Fog on the Fields', map: 2, cond: 3, kind: 'skirmish', cap: 3, recruits: [], redBudget: 0, redSeed: 53,
    objectives: [{ k: 'hq' }], bonus: [{ k: 'time', t: 900 }], waves: [], unlocks: [],
    text: ['We have a command post of our own now, and so do they, somewhere in the fog.', 'Build, hold the flags, and break their headquarters.'] },
  { id: 'the-guns', day: 'Friday', title: 'The Guns', map: 1, cond: 0, kind: 'battle', cap: 7, recruits: ['tank'], redBudget: 1400, redSeed: 67, pits: [[84, 34], [84, 62]],
    objectives: [{ k: 'destroy', label: 'the gun pits', kind: 'pit', n: 2 }], bonus: [{ k: 'intact', label: 'the clock tower', at: [48, 48.8] }],
    waves: [{ t: 90, lane: 's', units: ['rifle', 'rocket'], to: 'hunt', say: 'Red infantry coming to cover the guns' },
      { t: 180, lane: 'n', units: ['tank', 'rifle'], to: 'hunt', say: 'A tank by the north gate' }],
    unlocks: ['arty'],
    text: ['Two of their guns have been shelling the town all week. A tank has come up to help.', 'Find the pits and silence them, and try to leave the clock tower standing: the town has lost enough.'] },
  { id: 'counterstroke', day: 'Saturday night', title: 'Counterstroke', map: 0, cond: 2, kind: 'battle', cap: 8, recruits: ['rocket', 'sniper'], redBudget: 900, redSeed: 79,
    objectives: [{ k: 'survive', t: 300 }, { k: 'hold', n: 2, t: 90 }], bonus: [{ k: 'losses', n: 2 }],
    waves: [{ t: 40, lane: 'n', units: ['rifle', 'rifle'], to: 'hunt', say: 'Movement in the north gardens' },
      { t: 110, lane: 'mid', units: ['tank', 'rifle', 'rocket'], to: 'hunt', say: 'Armour on the main road' },
      { t: 190, lane: 's', units: ['rifle', 'rifle', 'sniper'], to: 'hunt', say: 'Riflemen along the south hedges' },
      { t: 250, lane: 'mid', units: ['tank', 'tank', 'rifle'], to: 'hunt', say: 'Everything they have left, down the middle' }],
    unlocks: [],
    text: ['They want the village back, and they are coming tonight.', 'Hold out five minutes, and keep two flags for a minute and a half of it.'] },
  { id: 'last-table', day: 'Sunday', title: 'The Last Table', map: 1, cond: 1, kind: 'skirmish', harder: true, cap: 6, recruits: ['tank'], redBudget: 0, redSeed: 97,
    objectives: [{ k: 'hq' }], bonus: [{ k: 'time', t: 1200 }, { k: 'losses', n: 3 }], waves: [], unlocks: [],
    text: ['The last of them are dug in around their headquarters in the old town.', 'Whatever we have left goes in. Bring it down, and the week is ours.'] },
];

// wonAt: the difficulty each mission's best stars were won at (null: not won)
const fresh = () => ({ v: 1, diff: 1, stars: Array(8).fill(0), done: Array(8).fill(false), wonAt: Array(8).fill(null), company: [], req: 400, nextId: 1, counts: {} });
export const camp = fresh();

const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const PLURAL = { rifle: 'Rifles', rocket: 'Rockets', sniper: 'Snipers', engineer: 'Engineers' };
function nameFor(type) {
  const n = camp.counts[type] = (camp.counts[type] || 0) + 1;
  return type === 'tank' ? `Tank ${n}` : type === 'arty' ? `Gun ${n}` : `${ord(n)} ${PLURAL[type]}`;
}
export function newSquad(type, men = TYPES[type].squad, xp = 0) {
  return { id: camp.nextId++, type, name: nameFor(type), men, rank: rankOf(xp), xp };
}
function startCompany() { for (const t of ['rifle', 'rifle', 'rifle', 'engineer']) camp.company.push(newSquad(t)); }

export function resetCamp() { const d = camp.diff; Object.assign(camp, fresh(), { diff: d }); startCompany(); saveCamp(); }
export function saveCamp() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(camp)); } catch (e) { /* private mode: no save */ } }

// a save is taken as far as it makes sense: anything of the wrong shape starts the campaign afresh; squads of a type
// the game does not know are dropped
export function loadCamp() {
  let s = null; try { s = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { s = null; }
  const num = (v, d) => Number.isFinite(v) ? v : d, arr8 = (a, f) => Array.isArray(a) && a.length === 8 ? a.map(f) : null;
  if (!s || typeof s !== 'object' || s.v !== 1 || !Array.isArray(s.company)) { const d = camp.diff; Object.assign(camp, fresh(), { diff: d }); startCompany(); return false; }
  const stars = arr8(s.stars, v => Math.max(0, Math.min(3, num(v, 0) | 0))), done = arr8(s.done, v => !!v), wonAt = arr8(s.wonAt, v => [0, 1, 2].includes(v) ? v : null);
  const company = s.company.filter(q => q && TYPES[q.type] && typeof q.name === 'string' && Number.isFinite(q.id))
    .map(q => ({ id: q.id, type: q.type, name: q.name, men: Math.max(0, Math.min(TYPES[q.type].squad, num(q.men, TYPES[q.type].squad) | 0)), rank: rankOf(Math.max(0, num(q.xp, 0))), xp: Math.max(0, num(q.xp, 0)) }));
  Object.assign(camp, fresh(), {
    diff: [0, 1, 2].includes(s.diff) ? s.diff : 1, stars: stars || Array(8).fill(0), done: done || Array(8).fill(false), wonAt: wonAt || Array(8).fill(null), company,
    req: Math.max(0, num(s.req, 400)), nextId: Math.max(num(s.nextId, 1), ...company.map(q => q.id + 1), 1),
    counts: s.counts && typeof s.counts === 'object' ? Object.fromEntries(Object.entries(s.counts).filter(([k, v]) => TYPES[k] && Number.isFinite(v))) : {},
  });
  return true;
}

export const unlockedTypes = () => [...BASE, ...MISSIONS.flatMap((m, i) => camp.done[i] ? m.unlocks : [])];
export const missionOpen = i => i === 0 || !!camp.done[i - 1];

export function buySquad(type) {
  if (!unlockedTypes().includes(type)) return 'locked';
  if (camp.req < TYPES[type].cost) return 'funds';
  camp.req -= TYPES[type].cost; camp.company.push(newSquad(type)); saveCamp(); return 'ok';
}
export function topUp(id) {
  const q = camp.company.find(q => q.id === id); if (!q) return 'none';
  const lack = TYPES[q.type].squad - q.men; if (lack <= 0) return 'full';
  if (camp.req < lack * TOP_UP) return 'funds';
  camp.req -= lack * TOP_UP; q.men += lack; saveCamp(); return 'ok';
}

export const snapshot = () => structuredClone(camp);
export function restore(snap) { Object.assign(camp, structuredClone(snap)); }

// a mission won: result = { stars, kills, squads: [{ id, men, xp }] (the company's squads that went in: men left, xp
// earned), recruits: [{ type, men, xp }] (the mission's recruits: those alive join the company) }. Returns the debrief
export function commitVictory(i, result) {
  const promotions = [], fallen = [];
  for (const r of result.squads || []) {
    const q = camp.company.find(q => q.id === r.id); if (!q) continue;
    if (r.men <= 0) { fallen.push(q.name); camp.company.splice(camp.company.indexOf(q), 1); continue; }
    const was = q.rank; q.men = Math.min(TYPES[q.type].squad, r.men); q.xp += r.xp || 0; q.rank = rankOf(q.xp);
    if (q.rank !== was) promotions.push({ name: q.name, from: RANKS[was], to: RANKS[q.rank] });
  }
  for (const r of result.recruits || []) if (r.men > 0) camp.company.push(newSquad(r.type, r.men, r.xp || 0));
  const first = !camp.done[i], earned = REQ_STAR * result.stars + REQ_KILL * (result.kills || 0);
  if (result.stars > camp.stars[i] || camp.wonAt[i] == null) camp.wonAt[i] = camp.diff;
  camp.req += earned; camp.stars[i] = Math.max(camp.stars[i], result.stars); camp.done[i] = true; saveCamp();
  return { stars: result.stars, req: earned, promotions, fallen, unlocked: first ? MISSIONS[i].unlocks : [] };
}
