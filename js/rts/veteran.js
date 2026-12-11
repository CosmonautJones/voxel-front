// ───────────────────────── veterancy: what a squad's rank does, and the xp its kills earn in a battle
// per rank (Private, Corporal, Sergeant, Veteran): aim spread, suppression taken and reload time, as a share of a Private's
const VET = [
  { spread: 1, sup: 1, reload: 1 },
  { spread: .9, sup: .88, reload: .95 },
  { spread: .8, sup: .76, reload: .9 },
  { spread: .7, sup: .64, reload: .85 },
];
export const vetOf = rank => VET[rank] || VET[0];
// xp earned this battle, by squad (grp): 1 a man, 2 a tank or a gun
export const squadXp = new Map();
export function resetXp() { squadXp.clear(); }
export function creditKill(src, victim) {
  if (!src || src.grp == null || src.team === victim.team) return;
  squadXp.set(src.grp, (squadXp.get(src.grp) || 0) + (victim.kind === 'tank' || victim.kind === 'gun' ? 2 : 1));
}
