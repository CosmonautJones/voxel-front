// ───────────────────────── audio (synthesised Web Audio)
import { CONC, BRICK, WOOD, GLASS, RUB, STEEL, clampv } from './constants.js';
import { S, settings } from './state.js';
import { camera } from './render.js';

let AC = null, OUT = null, masterG = null, noiseBuf = null, lastBoom = 0, engG = null, humG = null, groanG = null;

// Read-only telemetry & per-material-family cooldowns
let lastPan = 0, lastDist = 0, lastMat = null, groanCount = 0;
const matEvents = { glass: 0, steel: 0, wood: 0, masonry: 0 };
const matCool = { glass: 0, steel: 0, wood: 0, masonry: 0 };
const MAT_CD = { glass: 55, steel: 65, wood: 65, masonry: 75 };

export function applyVolume() {
  if (!AC || !masterG) return;
  const v = settings.mute ? 0 : clampv(settings.vol, 0, 1);
  masterG.gain.cancelScheduledValues(AC.currentTime);
  masterG.gain.setValueAtTime(v, AC.currentTime);
  masterG.gain.value = v;
}

export function audioInit() {
  if (AC) { if (AC.state === 'suspended') AC.resume().catch(() => {}); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    OUT = AC.createDynamicsCompressor();
    masterG = AC.createGain();
    applyVolume();
    OUT.connect(masterG); masterG.connect(AC.destination);
    groanG = AC.createGain(); groanG.gain.value = 1; groanG.connect(OUT);
    engG = noiseLoop(240, .6); humG = noiseLoop(1500, 8);
    loadSamples();
    if (AC.state === 'suspended') AC.resume().catch(() => {});
  } catch (e) { AC = OUT = masterG = engG = humG = groanG = null; }
}

// Listen from the viewed patch of ground. Keep some camera height for zoom and
// perspective without moving the listener hundreds of metres from the action.
let view = null;
const voices = new Set(), gates = new Map();
let reportCount = 0, strikeCount = 0, passCount = 0, lastCutoff = 0, nextMix = 0;
let seed = 1137;
const jitter = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
export function spatialParams(pos, rolloff = .06) {
  if (!pos || ![pos.x,pos.y,pos.z].every(Number.isFinite)) return {pan:0,gain:1,dist:0,cutoff:19000};
  const cp = camera.position, q = camera.quaternion;
  const dx = pos.x-cp.x, dy = pos.y-cp.y, dz = pos.z-cp.z;
  const right = dx*(1-2*(q.y*q.y+q.z*q.z)) + dy*2*(q.x*q.y+q.z*q.w) + dz*2*(q.x*q.z-q.y*q.w);
  const depth = -dx*2*(q.x*q.z+q.y*q.w) - dy*2*(q.y*q.z-q.x*q.w) - dz*(1-2*(q.x*q.x+q.y*q.y));
  const halfWidth = Math.max(5, depth * camera.aspect * Math.tan(camera.fov*Math.PI/360));
  const pan = .94*Math.tanh(right/halfWidth);
  const dist = view ? Math.hypot(dx+.84*(cp.x-view.tx), dy+.84*(cp.y-view.ty), dz+.84*(cp.z-view.tz)) : Math.hypot(dx,dy,dz);
  const outside = Math.max(0,Math.abs(right)/halfWidth-1);
  const focus = (depth < 0 ? .25 : 1) / (1+.38*outside);
  const gain = rolloff > 0 ? focus/(1+dist*rolloff*1.5) : 1;
  const cutoff = 900 + 17800*focus/(1+(dist/32)**1.7);
  lastPan = pan; lastDist = dist;
  return {pan,gain,dist,cutoff};
}

// A shared graph per event keeps the attack, body and short reflection together.
// Reposition sustained sounds while the user orbits or zooms.
export function trackMix(cam) {
  view = cam;
  if (!AC || AC.currentTime < nextMix) return;
  const now = AC.currentTime; nextMix = now + .04;
  for (const v of voices) {
    const s = spatialParams(v.pos,v.rolloff);
    v.pan.pan?.setTargetAtTime(s.pan,now,.035);
    v.filter.frequency.setTargetAtTime(s.cutoff,now,.035);
    v.gain.gain.setTargetAtTime(s.gain,now,.035);
  }
}
function voiceAt(pos, rolloff, sp, life) {
  if (voices.size >= 32) return;
  const filter = AC.createBiquadFilter(), gain = AC.createGain(), pan = destFor(pos,sp.pan);
  filter.type = 'lowpass'; filter.frequency.value = sp.cutoff; filter.Q.value = -.5;
  gain.gain.value = sp.gain;
  filter.connect(gain); gain.connect(pan);
  const v = {pos:{x:pos.x,y:pos.y,z:pos.z}, rolloff, filter,gain,pan};
  voices.add(v);
  const end = AC.currentTime + life;
  let pending = 0;
  return (m,level,rate,delay=0) => {
    if (!m) return;
    const src = AC.createBufferSource(), amp = AC.createGain();
    src.buffer = m.b; src.playbackRate.value = rate;
    const start = AC.currentTime + delay;
    amp.gain.setValueAtTime(level*m.k,start);
    amp.gain.setValueAtTime(level*m.k,Math.max(start,end-.13));
    amp.gain.exponentialRampToValueAtTime(.0001,end);
    src.connect(amp); amp.connect(filter); pending++;
    src.onended = () => { if (--pending === 0) voices.delete(v); };
    src.start(start,m.t0); src.stop(end);
  };
}
function allowEvent(sp,kind) {
  const band = sp.dist < 28 ? 0 : sp.dist < 70 ? 1 : 2;
  const key = kind*9 + band*3 + (sp.pan < -.24 ? 0 : sp.pan > .24 ? 2 : 1);
  const now = AC.currentTime;
  if (sp.gain < .035 || now < (gates.get(key) || 0) || voices.size >= [32,24,14][band]) return false;
  gates.set(key,now+(kind ? .095 : .043)*(1+band));
  return true;
}
export function gunReport(pos,kind) {
  if (!AC || settings.mute || !settings.vol) return;
  const sp = spatialParams(pos,.022);
  if (!allowEvent(sp,0)) return;
  const close = sp.dist < 45, mg = kind === 'mg', long = kind === 'long';
  if (!smp.rifle && !smp.shotgun) { boom(.24,3000,.18,pos,.022); return; }
  const play = voiceAt(pos,.022,sp,mg ? .43 : .85);
  const rate = (mg ? 1.01 : long ? .8 : .9) + jitter()*.09;
  const level = mg ? .34 : long ? .62 : .47;
  play(smp.rifle || smp.shotgun,level,rate);
  if (smp.rifle && smp.shotgun) play(smp.shotgun,level*(close ? .58 : .74),.84+jitter()*.12,.004);
  if (close && !mg) play(smp.rifle,.068,.72,.083+jitter()*.047);
  lastCutoff = sp.cutoff; reportCount++;
}
// A brief crossing sound at close zoom. Only consider the segment actually
// flown this frame, including the clipped endpoint of a stopped projectile.
let passReady = 0;
export function passBy(x,y,z,dx,dy,dz,end) {
  if (!AC || !view || view.dist > 52 || !smp.rifle || settings.mute || !settings.vol || AC.currentTime < passReady) return;
  const rx = view.tx-x, ry = view.ty+1-y, rz = view.tz-z;
  const len2 = dx*dx+dy*dy+dz*dz;
  const t = (rx*dx+ry*dy+rz*dz)/len2;
  if (!(t > 0 && t <= end) || (dx*t-rx)**2 + (dy*t-ry)**2 + (dz*t-rz)**2 > 16) return;
  const a = spatialParams({x,y,z}), b = spatialParams({x:x+dx*end,y:y+dy*end,z:z+dz*end});
  const time = AC.currentTime;
  passReady = time + .16; passCount++;
  const src = AC.createBufferSource(), band = AC.createBiquadFilter(), amp = AC.createGain();
  const dest = destFor(true,a.pan);
  dest.pan?.linearRampToValueAtTime(b.pan,time+.075);
  src.buffer = smp.rifle.b; src.playbackRate.value = 1.18;
  band.type = 'highpass'; band.frequency.value = 1450;
  amp.gain.setValueAtTime(.24*smp.rifle.k*b.gain,time);
  amp.gain.exponentialRampToValueAtTime(.0001,time+.095);
  src.connect(band); band.connect(amp); amp.connect(dest);
  src.start(time,smp.rifle.t0); src.stop(time+.1);
}
export function groundStrike(pos) {
  if (!AC || settings.mute || !settings.vol || !smp.hit_conc) return;
  const sp = spatialParams(pos,.058);
  if (sp.dist > 42 || !allowEvent(sp,1)) return;
  voiceAt(pos,.058,sp,.24)(smp.hit_conc,.17,.67+.16*jitter());
  strikeCount++;
}
function destFor(pos, pan, bus = OUT) {
  if (!pos || typeof AC.createStereoPanner !== 'function') return bus;
  const p = AC.createStereoPanner();
  p.pan.setValueAtTime(Number.isFinite(pan) ? clampv(pan, -1, 1) : 0, AC.currentTime);
  p.connect(bus);
  return p;
}

export function noiseLoop(freq, q) {   // a filtered noise bed whose gain the game drives (jet engine, beam)
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
  s.connect(f); f.connect(g); g.connect(OUT); s.start(); return g.gain;
}

function ensureRunning() {
  if (AC && AC.state === 'suspended') AC.resume().catch(() => {});
}

export function tone(type, f0, f1, dur, vol, pos = null, rolloff = 0.05) {
  if (!AC) return;
  ensureRunning();
  const sp = spatialParams(pos, rolloff), v = vol * sp.gain;
  if (!Number.isFinite(v) || v < 0.002 || !Number.isFinite(dur) || dur <= 0 || !Number.isFinite(f0) || f0 <= 0 || !Number.isFinite(f1) || f1 <= 0) return;
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(Math.max(1, f0), t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g); g.connect(destFor(pos, sp.pan)); o.start(t); o.stop(t + dur);
}

export function boom(vol, cutoff, dur, pos = null, rolloff = 0.06) {
  if (!AC) return;
  ensureRunning();
  const sp = spatialParams(pos, rolloff), v = vol * sp.gain;
  if (!Number.isFinite(v) || v < 0.002 || !Number.isFinite(dur) || dur <= 0 || !Number.isFinite(cutoff) || cutoff <= 0) return;
  const t = AC.currentTime, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  const cf = pos && Number.isFinite(rolloff) && rolloff > 0 ? Math.max(80, cutoff * (0.45 + 0.55 * sp.gain)) : cutoff;
  s.buffer = noiseBuf; s.loop = true; f.type = 'lowpass';
  f.frequency.setValueAtTime(cf, t); f.frequency.exponentialRampToValueAtTime(Math.max(50, cf * .15), t + dur);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  s.connect(f); f.connect(g); g.connect(destFor(pos, sp.pan)); s.start(t, Math.random(), dur);
}

export function boomThrottled(vol, cutoff, dur, ms = 70, pos = null, rolloff = 0.06) {
  const now = performance.now();
  if (now - lastBoom > ms) { lastBoom = now; boom(vol, cutoff, dur, pos, rolloff); }
}

// ───────────────────────── recorded sounds
// Made with ElevenLabs sound effects and kept in snd/. They load once the audio starts. Until one has arrived, and if it
// never does, the synthesis in this file plays in its place: sample() says whether it took the sound.
const SND = ['rifle', 'shotgun', 'boom1', 'boom2', 'blast', 'rocket', 'hit_conc', 'hit_steel', 'hit_wood', 'glass', 'rubble', 'collapse', 'creak', 'zom1', 'zom2', 'zom3', 'zom_bite', 'flesh', 'gore'];
const smp = {}, smpAt = {};
function loadSamples() {
  for (const n of SND) fetch(new URL(`../snd/${n}.mp3`, import.meta.url)).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)).then(b => AC.decodeAudioData(b)).then(b => {
    const d = b.getChannelData(0); let pk = 0, i0 = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > pk) pk = a; }
    while (i0 < d.length && Math.abs(d[i0]) < pk * .03) i0++;   // the silence in front is skipped, and every clip is brought to the same peak
    smp[n] = { b, t0: Math.max(0, i0 / b.sampleRate - .004), k: pk > .01 ? .9 / pk : 1 };
  }).catch(() => {});
}
export const sampled = n => !!smp[n];
export function sample(n, vol = 1, pos = null, rolloff = 0.05, rate = 1, gap = 0) {   // gap: milliseconds before the same clip may start again
  const m = smp[n]; if (!AC || !m) return false;
  const now = performance.now(); if (now - (smpAt[n] || 0) < gap) return true;
  ensureRunning();
  const sp = spatialParams(pos, rolloff), v = vol * sp.gain; if (!Number.isFinite(v) || v < .004) return true;
  smpAt[n] = now;
  const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = m.b; s.playbackRate.value = rate * (.93 + jitter() * .14); g.gain.value = Math.min(1.4, v * m.k);
  s.connect(g);
  const dest = destFor(pos, sp.pan);
  if (pos && sp.cutoff < 14500) {
    const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = sp.cutoff;
    g.connect(f); f.connect(dest);
  } else g.connect(dest);
  s.start(0, m.t0); return true;
}

function matFamily(m) {
  if (m === GLASS) return 'glass';
  if (m === STEEL) return 'steel';
  if (m === WOOD) return 'wood';
  if (m === CONC || m === BRICK || m === RUB) return 'masonry';
  return null;
}

export function playMatImpact(matId, count = 1, pos = null, intensity = 1) {
  if (!AC || !Number.isFinite(count) || count <= 0 || !Number.isFinite(intensity)) return;
  ensureRunning();
  const fam = matFamily(matId);
  if (!fam) return;
  const now = performance.now();
  if (now - matCool[fam] < MAT_CD[fam]) return;
  const sp = spatialParams(pos, 0.055);
  const scale = clampv(intensity * (0.45 + Math.min(1, Math.log10(count + 1) * 0.55)), 0.15, 1.2) * sp.gain;
  if (!Number.isFinite(scale) || scale < 0.015) return;
  matCool[fam] = now;
  lastMat = fam;
  matEvents[fam]++;
  if (sample(fam === 'glass' ? 'glass' : fam === 'steel' ? 'hit_steel' : fam === 'wood' ? 'hit_wood' : 'hit_conc', scale * .55, pos, 0, 1, 120)) return;

  const t = AC.currentTime, dest = destFor(pos, sp.pan);
  if (fam === 'glass') {
    const dur = 0.16 + Math.min(0.16, count * 0.004);
    const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = 'highpass';
    f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(1800, t + dur);
    g.gain.setValueAtTime(0.22 * scale, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random(), dur);
    const pings = count > 6 ? 3 : 2;
    for (let k = 0; k < pings; k++) {
      const st = t + k * (0.022 + Math.random() * 0.018), pd = 0.07 + Math.random() * 0.07;
      const o = AC.createOscillator(), og = AC.createGain();
      const f0 = 2300 + Math.random() * 3200;
      o.type = k & 1 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(f0, st); o.frequency.exponentialRampToValueAtTime(f0 * 0.88, st + pd);
      og.gain.setValueAtTime(0.06 * scale, st); og.gain.exponentialRampToValueAtTime(0.001, st + pd);
      o.connect(og); og.connect(dest); o.start(st); o.stop(st + pd);
    }
  } else if (fam === 'steel') {
    const jitter = 0.9 + Math.random() * 0.2;
    const freqs = [420 * jitter, 1180 * jitter, 2310 * jitter];
    const amps = [0.09, 0.07, 0.045];
    const durs = [0.34, 0.26, 0.19];
    for (let k = 0; k < 3; k++) {
      const o = AC.createOscillator(), og = AC.createGain();
      o.type = k === 1 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(freqs[k], t); o.frequency.exponentialRampToValueAtTime(freqs[k] * 0.96, t + durs[k]);
      og.gain.setValueAtTime(amps[k] * scale, t); og.gain.exponentialRampToValueAtTime(0.001, t + durs[k]);
      o.connect(og); og.connect(dest); o.start(t); o.stop(t + durs[k]);
    }
    const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.value = 1600 * jitter; f.Q.value = 3;
    g.gain.setValueAtTime(0.16 * scale, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random(), 0.065);
  } else if (fam === 'wood') {
    const o = AC.createOscillator(), og = AC.createGain(), wd = 0.09 + Math.random() * 0.05;
    const f0 = 240 + Math.random() * 60;
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(105 + Math.random() * 25, t + wd);
    og.gain.setValueAtTime(0.18 * scale, t); og.gain.exponentialRampToValueAtTime(0.001, t + wd);
    o.connect(og); og.connect(dest); o.start(t); o.stop(t + wd);
    const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(), nd = 0.11 + Math.random() * 0.07;
    s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.value = 600 + Math.random() * 140; f.Q.value = 2.2;
    g.gain.setValueAtTime(0.18 * scale, t); g.gain.exponentialRampToValueAtTime(0.001, t + nd);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random(), nd);
  } else {
    const nd = 0.14 + Math.min(0.14, count * 0.004);
    const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = 'lowpass';
    f.frequency.setValueAtTime(920, t); f.frequency.exponentialRampToValueAtTime(180, t + nd);
    g.gain.setValueAtTime(0.22 * scale, t); g.gain.exponentialRampToValueAtTime(0.001, t + nd);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random(), nd);
    const o = AC.createOscillator(), og = AC.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(122 + Math.random() * 20, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.11);
    og.gain.setValueAtTime(0.14 * scale, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    o.connect(og); og.connect(dest); o.start(t); o.stop(t + 0.11);
  }
}

export function playMatBatch(counts, pos = null, intensity = 1) {
  if (!AC || !counts) return;
  const g = counts[GLASS], st = counts[STEEL], w = counts[WOOD], ma = counts[CONC] + counts[BRICK] + counts[RUB];
  if (g > 0) playMatImpact(GLASS, g, pos, intensity);
  if (st > 0) playMatImpact(STEEL, st, pos, intensity);
  if (w > 0) playMatImpact(WOOD, w, pos, intensity);
  if (ma > 0) playMatImpact(CONC, ma, pos, intensity);
}

export function playGroan(load, pos = null) {
  if (!AC || !groanG || !Number.isFinite(load)) return;
  ensureRunning();
  const sp = spatialParams(pos, 0.04);
  if (sp.gain < 0.03) return;
  const stress = clampv((load - 0.65) / 0.35, 0.15, 1);
  const amp = stress * 0.22 * sp.gain;
  if (!Number.isFinite(amp) || amp < 0.004) return;
  const t = AC.currentTime, dur = 0.95 + Math.random() * 0.55;
  groanG.gain.cancelScheduledValues(t);
  groanG.gain.setValueAtTime(1, t);
  groanCount++;

  if (sample('creak', stress * .5, pos, 0.04, .75 + Math.random() * .4, 1200)) return;
  const dest = destFor(pos, sp.pan, groanG);
  const o = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain();
  const f0 = 62 + Math.random() * 32;
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f0 * (0.72 + Math.random() * 0.1), t + dur);
  f.type = 'bandpass'; f.frequency.setValueAtTime(145 + stress * 105, t); f.Q.value = 4.2;
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(amp, t + 0.09);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(f); f.connect(g); g.connect(dest); o.start(t); o.stop(t + dur);

  const s = AC.createBufferSource(), nf = AC.createBiquadFilter(), ng = AC.createGain();
  s.buffer = noiseBuf; s.loop = true;
  nf.type = 'bandpass'; nf.frequency.value = 210 + stress * 120; nf.Q.value = 3.5;
  ng.gain.setValueAtTime(0.001, t);
  ng.gain.linearRampToValueAtTime(amp * 0.35, t + 0.12);
  ng.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(nf); nf.connect(ng); ng.connect(dest); s.start(t, Math.random(), dur);
}

export function silenceLoops() {
  if (!AC) return;
  const t = AC.currentTime;
  engG.setTargetAtTime(0, t, .05);
  humG.setTargetAtTime(0, t, .05);
  if (groanG) {
    groanG.gain.cancelScheduledValues(t);
    groanG.gain.setTargetAtTime(0, t, .04);
  }
}

export function setEngGain(v, tc = .15) {
  if (AC && engG) engG.setTargetAtTime(v, AC.currentTime, tc);
}

export function setHumGain(v, tc = .05) {
  if (AC && humG) humG.setTargetAtTime(v, AC.currentTime, tc);
}

export function getAudioInfo() {
  return {
    ready: !!AC,
    state: AC ? AC.state : null,
    gain: masterG ? masterG.gain.value : null,
    voices: voices.size, reportCount, strikeCount, passCount, lastCutoff,
    lastPan,
    lastDist,
    lastMat,
    samples: Object.fromEntries(Object.entries(smp).map(([n, m]) => [n, [+m.b.duration.toFixed(2), +m.t0.toFixed(3), +m.k.toFixed(2)]])),
    matEvents: { ...matEvents },
    groanCount,
    groanPos: { load: S.peakLoad, x: S.groanX, y: S.groanY, z: S.groanZ },
  };
}
