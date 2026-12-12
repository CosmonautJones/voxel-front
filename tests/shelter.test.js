// Watch a real advance through Village. Nobody is ordered into a building.
module.exports = async (page, t) => {
  const result = await page.evaluate(async () => {
    const A = RTS.actions, R = await import('./js/rts/routes.js'), S = await import('./js/rts/sites.js');
    A.setMode(0); A.setMap(0); A.clearSide(0); A.clearSide(1);
    RTS.place('rifle', 0, 7, 82);
    for (const z of [29, 40, 52, 65]) RTS.place('rifle', 1, 76, z);
    RTS.G.placements[0].route = [[7, 82]];
    A.fight(); RTS.cam.director = false;
    let first, site, max = 0, entered = false, left = false, others = false;
    for (let i = 0; i < 30; i++) {
      RTS.tick(1/30, 30);
      const stops = [...R.plans.values()].filter(p => p.shelter);
      max = Math.max(max, stops.length);
      if (!first && stops.length) { first = stops[0]; site = S.sites[first.occ]; }
      if (!first) continue;
      entered ||= !!first.leader.slot;
      others ||= RTS.units.some(u => u.team && u.grp !== first.grp && u.x < 55 && u.alive);
      left ||= entered && first.mode === 'hunt' && !site.holder.includes(first.grp) && first.leader.x < site.x0 - 1;
    }
    return { max, entered, left, others };
  });
  t.eq(result.max, 1, 'only one autonomous shelter stop at a time');
  t.ok(result.entered && result.left, 'a squad uses a window, frees it and moves on ' + JSON.stringify(result));
  t.ok(result.others, 'other squads keep advancing');
};
