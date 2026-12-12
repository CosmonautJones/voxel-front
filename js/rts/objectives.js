// ───────────────────────── a mission's objectives: what wins it, what loses it, the bonus objectives that earn stars,
// and the lines the player reads. ctx (from main): aliveSquads(team) -> squads with a man alive, lostSquads() -> blue
// squads wiped out, heldBy(team) -> flags held, wavesLeft() -> red waves still to come, skirmish -> bool
import { SK, hqAlive } from './skirmish.js';
import { sites, siteAlive } from './sites.js';
import { buildings } from './bases.js';

export const obj = { list: [], bonus: [], t: 0, result: null, ctx: null, on: false };
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function startObjectives(m, ctx) {
  obj.ctx = ctx; obj.t = 0; obj.result = null; obj.on = !!m;
  obj.list = (m?.objectives || []).map(o => ({ ...o, done: false, held: 0, sites: o.sites ? [...o.sites] : null, downN: 0 }));
  obj.bonus = (m?.bonus || []).map(o => ({ ...o }));
}
export function stopObjectives() { obj.on = false; obj.list = []; obj.bonus = []; obj.result = null; }

// a destroy objective's targets: marked sites (houses), or red's buildings of a kind (n of them)
function targetsDown(o) {
  if (o.sites) return o.sites.filter(i => !sites[i] || sites[i].dead || !siteAlive(i)).length;
  if (o.kind) return Math.max(0, (o.n || 1) - buildings.filter(b => b.team === 1 && b.kind === o.kind && !b.dead).length);
  return 0;
}
const targetsN = o => o.sites ? o.sites.length : o.n || 1;

export function stepObjectives(dt) {
  if (!obj.on || obj.result) return obj.result;
  const c = obj.ctx; obj.t += dt;
  for (const o of obj.list) {
    if (o.done) continue;   // met once, met for good
    if (o.k === 'clear') o.done = c.aliveSquads(1) === 0 && c.wavesLeft() === 0;
    else if (o.k === 'hold') { if (c.heldBy(0) >= o.n) o.held += dt; o.done = o.held >= o.t - 1e-6; }
    else if (o.k === 'survive') o.done = obj.t >= o.t && c.aliveSquads(0) > 0;
    else if (o.k === 'destroy') { o.downN = Math.min(targetsN(o), targetsDown(o)); o.done = o.downN >= targetsN(o); }
    else if (o.k === 'hq') o.done = !hqAlive(1);
  }
  const lost = c.skirmish ? !hqAlive(0) : c.aliveSquads(0) === 0;
  if (obj.list.length && obj.list.every(o => o.done)) obj.result = { win: true, t: obj.t };
  else if (lost) obj.result = { win: false, t: obj.t };
  return obj.result;
}

function bonusMet(b) {
  if (b.k === 'losses') return obj.ctx.lostSquads() <= b.n;
  if (b.k === 'time') return !!obj.result?.win && obj.result.t <= b.t;
  if (b.k === 'intact') return b.site == null || (!sites[b.site]?.dead && siteAlive(b.site));
  return false;
}
// 1 for the win, and one a bonus met; a mission with a single bonus gives two for it
export function starsFor() {
  if (!obj.result?.win) return 0;
  const met = obj.bonus.filter(bonusMet).length;
  return Math.min(3, 1 + (obj.bonus.length === 1 ? 2 * met : met));
}

// a mission's objectives as the briefing reads them, before the fight
export function briefLines(m) {
  const main = (m.objectives || []).map(o => o.k === 'clear' ? 'Clear the enemy from the field' : o.k === 'hold' ? `Hold ${o.n} flags at once for ${clock(o.t)} in all`
    : o.k === 'survive' ? `Hold out for ${clock(o.t)}` : o.k === 'destroy' ? `Destroy ${o.label}` : 'Destroy the enemy HQ');
  const bonus = (m.bonus || []).map(b => b.k === 'losses' ? `Lose no more than ${b.n} squad${b.n === 1 ? '' : 's'}` : b.k === 'time' ? `Win within ${clock(b.t)}` : `Keep ${b.label} standing`);
  return [...main.map(text => ({ text, bonus: false })), ...bonus.map(text => ({ text, bonus: true }))];
}
export function objLines() {
  if (!obj.on) return [];
  const c = obj.ctx, out = [];
  for (const o of obj.list) {
    let text = '';
    if (o.k === 'clear') { const n = c.aliveSquads(1), w = c.wavesLeft(); text = `Clear the enemy: ${n} squad${n === 1 ? '' : 's'} left${w ? `, ${w} more coming` : ''}`; }
    else if (o.k === 'hold') text = `Hold ${o.n} flags: ${clock(o.done ? o.t : Math.min(o.held, o.t))} / ${clock(o.t)} (${c.heldBy(0)} held)`;
    else if (o.k === 'survive') text = `Hold out: ${clock(Math.max(0, o.t - obj.t))} left`;
    else if (o.k === 'destroy') text = `Destroy ${o.label}: ${o.downN}/${targetsN(o)}`;
    else if (o.k === 'hq') text = 'Destroy the enemy HQ';
    out.push({ text, done: o.done, bonus: false });
  }
  for (const b of obj.bonus) {
    const text = b.k === 'losses' ? `Lose no more than ${b.n} squad${b.n === 1 ? '' : 's'} (${c.lostSquads()} lost)` : b.k === 'time' ? `Win within ${clock(b.t)}` : `Keep ${b.label} standing`;
    out.push({ text, done: bonusMet(b) && (b.k !== 'time' || !!obj.result?.win), failed: b.k === 'time' ? obj.t > b.t : b.k === 'losses' ? !bonusMet(b) : !bonusMet(b), bonus: true });
  }
  return out;
}
