module.exports = async (page,t) => {
  const cases = await page.evaluate(async () => {
    const A = RTS.actions, S = await import('./js/rts/sites.js'), N = await import('./js/rts/nav.js');
    return [10,14,24,30,34,40,44,58,64,70,74,86,'house'].map(z => {
      if (A.phase() !== 'setup') A.edit();
      const house = z === 'house';
      A.setMode(0); A.setMap(house ? 0 : 2); A.clearSide(0); A.clearSide(1);
      if (!RTS.place('rifle',0,12,house ? 30 : z) || !RTS.place('rifle',1,88,86)) throw Error('placement ' + z);
      const [p,r] = RTS.G.placements;
      if (house) p.occ = S.sites.findIndex(s => Math.abs(s.x0-30.4)<.01 && Math.abs(s.z0-28)<.01);
      else if (A.addPoint(p.grp,32,z) !== 'ok') throw Error('unreachable ' + z);
      r.route = [[88,86]];
      A.fight(); RTS.cam.director = false;
      const men = RTS.units.filter(u=>!u.team);
      let stalls = 0;
      for (let i=0;i<25;i++) {
        const at = men.map(u=>[u.x,u.z]);
        RTS.tick(1/30,30);
        men.forEach((u,j)=>{ if(u.moving>.5 && Math.hypot(u.x-at[j][0],u.z-at[j][1])<.18) stalls++; });
      }
      const arrived = men.filter(u=>house ? u.slot && S.sites[p.occ].cells.includes(N.cellOf(u.x,u.z)) : u.x>30.5 && N.canWalk(u.x,u.z)).length;
      return {z,arrived,stalls,at:men.map(u=>[+u.x.toFixed(1),+u.z.toFixed(1)])};
    });
  });
  for(const c of cases) t.ok(c.arrived===6 && c.stalls<=1, JSON.stringify(c));
};

