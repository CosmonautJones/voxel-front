// ───────────────────────── Voxel Front: Tactics. What is kept between visits: the game being played and how
// (against the computer, or two players). Anything that does not read back as exactly that is treated as no game.
import { save, load } from './rules.js';

export const KEY = 'voxtac';
export const pack = (state, mode) => JSON.stringify({ v: 1, mode, state: JSON.parse(save(state)) });
export function unpack(text) {
  let o; try { o = JSON.parse(text); } catch { return null; }
  if (!o || typeof o !== 'object' || o.v !== 1 || !o.state) return null;
  const state = load(JSON.stringify(o.state)); if (!state) return null;
  return { state, mode: o.mode === '2p' ? '2p' : 'ai' };
}
