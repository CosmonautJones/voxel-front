// The title runs an isolated exhibition. Starting a match loads a fresh world
// so no debris, contacts, timers or game orders can leak into the player's setup.
import { cam } from './camera.js';
import { sites, siteAt } from './sites.js';
import { canStand, blast, setRings } from './units.js';
import { WPN } from './config.js';

const byId = id => document.getElementById(id);
const beats = [
  [0, 47, 49], [1.7, 57, 48], [3.8, 55, 40, true], [6, 38, 47],
  [9, 42, 54], [12, 59, 56, true], [15, 48, 58], [18, 42, 45],
  [21, 34, 42, true], [24, 54, 45], [27, 47, 36], [30, 33, 56, true],
  [34, 58, 47], [37, 46, 52], [40, 63, 40, true], [43, 46, 43],
];

export function startTitle(actions, demolish) {
  document.body.classList.add('intro');
  const root = byId('titleScreen'), toggle = byId('pauseScene');
  root.hidden = false;
  let first = true, time = 0, next = 0, paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const update = () => {
    toggle.textContent = paused ? '▶' : 'Ⅱ';
    toggle.setAttribute('aria-label', paused ? 'Play scene' : 'Pause scene');
  };
  update();
  toggle.onclick = () => { paused = !paused; update(); };
  const large = show => {
    byId('playNav').hidden = show;
    byId('largeNav').hidden = !show;
    (show ? byId('largeNav').firstElementChild : byId('openGrand')).focus();
  };
  byId('openGrand').onclick = () => large(true);
  byId('backGrand').onclick = () => large(false);
  byId('titleSettings').onclick = () => { byId('gear').click(); byId('quality').focus(); };
  addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!byId('largeNav').hidden) return large(false);
    if (!byId('keys').hidden) byId('closeKeys').click();
    else if (!byId('view').hidden) byId('closeSettings').click();
    byId('titleSettings').focus();
  });

  // Two formations already meeting at the crossroads, with more units arriving.
  for (const side of [0, 1]) {
    const x = n => side ? 96 - n : n;
    for (const [a,z] of [[38,49],[29,49],[20,48],[18,27],[19,67]]) {
      if (canStand('tank',side,x(a),z)) actions.place('tank',side,x(a),z);
    }
    for (const a of [41,38,30,23,16]) for (const z of [25,33,40,45,53,60,68,75]) {
      if (canStand('rifle',side,x(a),z)) actions.place('rifle',side,x(a),z);
    }
  }
  actions.fight(); setRings(0);
  function advance(dt) {
    time += dt;
    if (time >= 46) {
      actions.rematch(); setRings(0);
      first = false; time = next = 0;
    }
    while (next < beats.length && beats[next][0] <= time) {
      const [, x, z, collapse] = beats[next++];
      const i = siteAt(x, z);
      if (collapse && sites[i] && !sites[i].dead) demolish(i);
      else blast(x, .3, z, WPN.arty, -1, null);
    }
    root.style.setProperty('--fade', Math.max(0, 1 - Math.min(first ? Infinity : time, 46 - time) * 1.45));
    const angle = -.52 + time * Math.PI / 23;
    const portrait = innerWidth < innerHeight;
    const dist = (portrait ? 64 : 49) + 8 * Math.cos(time * Math.PI / 11.5);
    const offset = portrait ? 0 : Math.min(13, innerWidth / innerHeight * dist * .089);
    const back = portrait ? 11 : 0;
    cam.gx = cam.tx = 48 - Math.cos(angle) * offset + Math.sin(angle) * back;
    cam.gz = cam.tz = 48 + Math.sin(angle) * offset + Math.cos(angle) * back;
    cam.gyaw = cam.yaw = angle;
    cam.gpitch = cam.pitch = .49 + .09 * Math.sin(time * Math.PI / 11.5);
    cam.gdist = cam.dist = dist;
  }
  advance(0);
  addEventListener('resize', () => advance(0));
  return dt => {
    if (paused || !byId('view').hidden || !byId('keys').hidden) return 0;
    advance(dt);
    return dt;
  };
}
