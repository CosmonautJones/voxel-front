// ───────────────────────── skirmish: each side's supply, its HQ and (later) its points and buildings
import { sites, siteAt, siteAlive } from './sites.js';
import { VS } from '../constants.js';

export const START = 600, HQ_INCOME = 4;
// supply and earned: per side; hq: each side's HQ site index; hqBox: its box in voxels (to find it again after a rescan)
export const SK = { supply: [0, 0], earned: [0, 0], hq: [-1, -1], hqBox: [null, null], checkT: 0 };

// the HQ sites, found again after the sites are scanned
export function findHQs() {
  for (let t = 0; t < 2; t++) { const b = SK.hqBox[t]; SK.hq[t] = b ? siteAt((b[0] + b[2]) / 2 * VS, (b[1] + b[3]) / 2 * VS) : -1; }
}
export function startSkirmish() { SK.supply = [START, START]; SK.earned = [0, 0]; SK.checkT = 0; }

export const hqAlive = t => SK.hq[t] >= 0 && !sites[SK.hq[t]].dead && siteAlive(SK.hq[t]);
export const income = t => (hqAlive(t) ? HQ_INCOME : 0);

export function stepSkirmish(dt) {
  for (let t = 0; t < 2; t++) { const v = income(t) * dt; SK.supply[t] += v; SK.earned[t] += v; }
}

// the winner once a side has lost its HQ (-1: both at once), else null; checked twice a second. A side with its HQ
// standing still has a building, and can buy more men, so it is not out while the HQ stands
export function skirmishWinner(dt) {
  if ((SK.checkT -= dt) > 0) return null; SK.checkT = .5;
  const lost = [0, 1].map(t => !hqAlive(t));
  return lost[0] && lost[1] ? -1 : lost[0] ? 1 : lost[1] ? 0 : null;
}
