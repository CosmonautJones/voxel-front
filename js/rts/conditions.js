// ───────────────────────── battle conditions: Day, Dusk, Night, Fog
// Chosen in setup like the map. Day and Dusk play alike (Dusk is a look). At Night a man sees 15 m, except toward a lit
// target: under a burning flare (30 m round it on the ground) or within 6 m of a fire. In Fog every sight is 18 m.
// Flares: rifle and engineer squads carry two; at night a squad fired on by an enemy none of its men can see sends one
// up toward the enemy. A fixed pool of 4 lights follows them (lights are never added or removed: that recompiles).
import * as THREE from 'three';
import { scene, hemi, sun, R, setTod } from '../render.js';
import { hooks } from '../state.js';
import { fires, fx, VOXM } from '../fx.js';
import { sample, tone } from '../audio.js';
import { fogU, nightU } from './post.js';
import { smokeTint } from './smoke.js';

export const COND = ['Day', 'Dusk', 'Night', 'Fog'];
export const cond = { i: 0 };
const TODOF = [0, 1, 2, 0];
const NIGHT_HEMI = 3.5, NIGHT_MOON = 1.8;   // the player's view at night: a bright moon, so the board reads (sight rules do not read light)

export function setCond(i) {
  cond.i = ((i % COND.length) + COND.length) % COND.length;
  setTod(TODOF[cond.i]);   // the night light is set in afterTod, which also holds when a map change resets the look
  fogU.value = cond.i === 3 ? 1 : 0; nightU.value = cond.i === 2 ? 1 : 0;
  smokeTint.value.setRGB(...[[.86, .86, .84], [.8, .7, .66], [.34, .37, .45], [.9, .91, .92]][cond.i]);
  if (cond.i !== 2) clearFlares();
}
export const night = () => cond.i === 2;
hooks.afterTod = () => {
  if (cond.i === 2) { hemi.intensity = R.HEMI = NIGHT_HEMI; sun.intensity = NIGHT_MOON; }
  if (cond.i === 3) { sun.intensity *= .35; hemi.intensity = R.HEMI = R.HEMI * 1.45; }   // fog: the light comes from everywhere, the shadows go soft
  VOXM.emissive.setRGB(...(cond.i === 2 ? [.06, .07, .1] : [0, 0, 0]));   // at night the men and machines catch the moon
};

// how far u can see e
export function sightOf(u, e) {
  const bonus=u.kind==='inf' && !u.slot && u.y>1 ? Math.min(8,(u.y-1)*1.6,Math.max(0,u.y-e.y)*1.6) : 0;
  const s = u.T.sight+bonus;
  if (cond.i === 3) return Math.min(s, 18);
  if (cond.i === 2) return lit(e) ? s : Math.min(s, 15);
  return s;
}
export function lit(e) {
  for (const f of flares) if (f.burn > 0 && Math.hypot(e.x - f.x, e.z - f.z) <= 30) return true;
  for (const f of fires) if (Math.hypot(e.x - f[0], e.z - f[2]) <= 6) return true;
  return false;
}

// ── flares
export const flares = [];   // { x, y, z, vx, vz, vy, up, burn, team, grp, light }
export const flareN = new Map();   // squad -> flares left
const lights = [];
for (let k = 0; k < 4; k++) { const L = new THREE.PointLight(0xffe2b8, 0, 60, 2); L.castShadow = false; L.position.set(0, -50, 0); scene.add(L); lights.push(L); }
const RISE = 1.4, BURN = 15, FALL = 1.6, PEAK = 630;   // PEAK: at most 700 with its flicker

export function armFlares(units) {   // at Fight: two a rifle or engineer squad
  flareN.clear(); for (const u of units) if (u.type === 'rifle' || u.type === 'engineer') flareN.set(u.grp, 2);
}
export function clearFlares() { flares.length = 0; glows.length = 0; for (const L of lights) { L.intensity = 0; L.position.y = -50; } }
export const flareLights = lights;   // read by the tests

// Gunfire at Dusk and Night: the lights no flare holds flash where guns fire, each on the newest flash at least 12 m
// from the others lit. A rifle's flash lasts 0.09 s; a cannon's or a rocket's 0.25 s, and brighter.
const glows = [];   // { x, y, z, t: time left, T: its length, s: peak strength }
export function gunGlow(x, y, z, big) {
  if (cond.i !== 1 && cond.i !== 2) return;
  const T = big ? .25 : .09; glows.push({ x, y, z, t: T, T, s: big ? 200 : 60 }); if (glows.length > 32) glows.shift();
}

// a flare from (x, z) toward (tx, tz): it bursts 25 m up, 15-20 m out, and drifts down over 15 s
export function fireFlare(team, x, z, tx, tz, grp = -1) {
  if (!night() || flares.length >= 4) return false;
  const dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz) || 1, out = 15 + Math.random() * 5;
  const f = { x, y: 1.5, z, vx: dx / d * out / RISE, vz: dz / d * out / RISE, vy: (25 - 1.5) / RISE, up: RISE, burn: 0, team, grp, light: null };
  f.light = lights.find(L => !flares.some(o => o.light === L)) || null;
  flares.push(f);
  tone('sine', 900, 1500, .5, .05, { x, y: 1.5, z }, .02);   // the pop and hiss of the launch
  return true;
}

// a squad's men were fired on by someone none of them can see: at night, it sends up a flare (one of its own up at a time)
export function shotUnseen(grp, from, tx, tz) {
  const n = flareN.get(grp) || 0;
  if (!night() || n <= 0 || flares.some(f => f.grp === grp)) return false;
  if (!fireFlare(from.team, from.x, from.z, tx, tz, grp)) return false;
  flareN.set(grp, n - 1); return true;
}

export function stepFlares(dt) {
  for (let i = flares.length - 1; i >= 0; i--) {
    const f = flares[i];
    if (f.up > 0) {   // climbing, trailing sparks
      f.up -= dt; f.x += f.vx * dt; f.z += f.vz * dt; f.y += f.vy * dt;
      fx(f.x, f.y, f.z, 0, -.5, 0, .35, .35, .9, 0);
      if (f.up <= 0) { f.burn = BURN; f.y = 25; if (!sample('rifle', .25, { x: f.x, y: f.y, z: f.z }, .01, .5)) tone('square', 200, 120, .2, .04, { x: f.x, y: f.y, z: f.z }, .01); }
    } else {
      f.burn -= dt; f.y = Math.max(1, f.y - FALL * dt); f.x += .25 * dt;
      if (Math.random() < dt * 20) fx(f.x + (Math.random() - .5) * .3, f.y, f.z + (Math.random() - .5) * .3, 0, -.2, 0, .5 + Math.random() * .3, .5, .7, -.4);   // the burning head
      if (Math.random() < dt * 6) fx(f.x, f.y, f.z, (Math.random() - .5) * .3, .3, (Math.random() - .5) * .3, 1.4, 3, .12, .25);   // its smoke trail
      if (f.burn <= 0) { flares.splice(i, 1); continue; }
    }
  }
  for (let i = glows.length - 1; i >= 0; i--) if ((glows[i].t -= dt) <= 0) glows.splice(i, 1);
  const lit = [];
  for (const L of lights) {
    const f = flares.find(o => o.light === L);
    if (!f) {   // free: the newest gunfire away from the flashes already lit
      let g = null; for (let i = glows.length - 1; i >= 0 && !g; i--) if (lit.every(o => Math.hypot(o.x - glows[i].x, o.z - glows[i].z) >= 12)) g = glows[i];
      if (g) { lit.push(g); L.position.set(g.x, g.y + .6, g.z); L.intensity = g.s * g.t / g.T; } else L.intensity = 0;
      continue;
    }
    if (f.burn <= 0) { L.intensity = 0; continue; }
    const k = Math.min(1, f.burn / 1.5) * Math.min(1, (BURN - f.burn) / .3);   // flares up, gutters out
    // its light on the ground stays as it was at 25 m up while it falls (strength ∝ height²): it lights, it doesn't blind
    L.position.set(f.x, f.y, f.z); L.intensity = PEAK * Math.min(1, (f.y / 25) ** 2) * k * (.9 + Math.random() * .2);
  }
}
