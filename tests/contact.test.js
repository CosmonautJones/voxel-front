module.exports = async (page,t) => {
  const result = await page.evaluate(async()=>{
    const A=RTS.actions, R=await import('./js/rts/routes.js');
    A.setMap(2);
    for (const team of [0,1]) {
      A.place('rifle',team,team ? 43 : 14,49);
      RTS.G.placements.at(-1).route=[[team ? 43 : 14,49]];
    }
    A.fight();
    const report=[];
    for (let k=0; k<600 && !RTS.stats.shots; k++) {
      RTS.tick(1/30);
      if(k%90===0) report.push([...R.plans.values()].map(p=>p.mode));
    }
    return {time:RTS.G.time,shots:RTS.stats.shots,report};
  });
  t.log(result);
  t.ok(result.shots>0 && result.time<9,'two equal squads outside range break the deadlock');
};
