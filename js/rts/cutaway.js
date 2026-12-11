// ───────────────────────── the cutaway (V): every building with a living man inside is drawn cut at the sills, so the
// men show from above. A view only: the world, sight and cover are untouched (render.js discards the fragments).
import { cutU } from '../render.js';
import { sites, siteAt } from './sites.js';
import { units } from './units.js';

const M = .2, MAX = 16;   // the footprint and 0.2 m round it, so the wall tops are cut clean
let list = [];
export function stepCut(on) {
  list = [];
  if (on) for (const u of units) {
    if (!u.alive || u.kind !== 'inf') continue;
    const i = siteAt(u.x, u.z); if (i >= 0 && !sites[i].dead && !list.includes(i) && list.length < MAX) list.push(i);
  }
  list.forEach((i, k) => { const s = sites[i]; cutU.boxes.value[k].set(s.x0 - M, s.z0 - M, s.x1 + M, s.z1 + M); });
  cutU.n.value = list.length;
}
export const cutList = () => list.slice();
