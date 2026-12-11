// Round seven's review: leaving the campaign gives Battle back its palette; a mission's light is fixed; rockets sent
// at a mission's depot bring it down; a mission can be given up (a defeat)
module.exports = async (page, t) => {
  const deployed = async (i, extra) => page.evaluate(async ({ i, extra }) => {
    const C = await import('./js/rts/campaign.js'), A = RTS.actions; localStorage.removeItem(C.SAVE_KEY);
    A.campaign(); for (const [type, men] of extra) C.camp.company.push(C.newSquad(type, men, 0));
    for (let k = 0; k < i; k++) C.camp.done[k] = true;
    A.brief(i); A.deploy();
    const at = [[14, 40], [14, 50], [20, 45], [10, 34], [10, 58], [22, 30], [18, 60]]; let k = 0;
    for (const c of A.campCards()) { while (k < at.length && A.placeCard(c.key, ...at[k]) !== 'ok') k++; k++; }
    return A.campCards().map(c => c.type);
  }, { i, extra });

  // leaveAfterDeploy: Deploy fills the cards with the company; switching to Battle puts the six unit types back and
  // refresh() runs clean; back in the campaign, Deploy shows the company again
  await deployed(0, []);
  const L = await page.evaluate(() => {
    const A = RTS.actions; let err = null;
    try { A.setMode(0); RTS.ui.team = 1; A.setMap(1); } catch (e) { err = String(e); }
    const tools = document.querySelectorAll('#cards [data-tool]').length, names = document.querySelector('#cards .nm')?.textContent;
    A.setMode(2); A.brief(0); A.deploy();
    return { err, tools, names, back: document.querySelectorAll('#cards [data-card]').length };
  });
  t.ok(!L.err && L.tools === 6 && L.names === 'Riflemen' && L.back > 0, `leaveAfterDeploy: ${JSON.stringify(L)}`);

  // lightFixed: Lights Out is fought at night whatever is pressed in Deploy
  await deployed(3, []);
  const F = await page.evaluate(() => { const A = RTS.actions, r = A.setCond(0); A.cycleTod(); return { r, cond: A.cond() }; });
  t.ok(F.r === false && F.cond === 2, `lightFixed: setCond answered ${F.r}, the light is ${F.cond} (2 is night)`);

  // depotFalls: with red gone, a rocket team sent near the depot fires on it until it is down and the mission is won
  const types = await deployed(3, [['rocket', 3]]);
  const D = await page.evaluate(async () => {
    const A = RTS.actions, U = await import('./js/rts/units.js'), O = await import('./js/rts/objectives.js');
    A.fight(); U.clearUnits(1);
    const g = RTS.G.placements.find(p => p.type === 'rocket' && p.team === 0)?.grp; if (g == null) return { g };
    A.order([g], 46, 73);
    let ticks = 0; while (A.phase() === 'battle' && !RTS.G.endT && ticks < 150 * 30) { RTS.tick(1 / 30, 30); ticks += 30; }
    const S = await import('./js/rts/sites.js'), si = RTS.G.mission.objectives[0].sites[0]; const men = RTS.units.filter(u => u.grp === g && u.alive); return { hits: (S.sites[si].hits || 0).toFixed(1), dead: !!S.sites[si].dead, left: S.siteLeft(si).toFixed(2), box: [S.sites[si].x0, S.sites[si].x1, S.sites[si].z0, S.sites[si].z1], g, t: Math.round(ticks / 30), win: RTS.G.win, endT: RTS.G.endT, shots: RTS.stats.shots, men: men.map(u => [Math.round(u.x), Math.round(u.z), u.tgt?.kind]) };
  });
  await page.evaluate(() => { for (let i = 0; i < 10 && RTS.actions.phase() === 'battle'; i++) RTS.tick(1 / 30, 30); if (RTS.actions.phase() === 'over') RTS.actions.cont(); });
  t.ok(D.endT > 0 && D.win === 0, `depotFalls: rockets ${types.includes('rocket') ? 'brought' : 'missing'}; ${JSON.stringify(D)}`);

  // pitsFall: in The Guns, with red's men gone, a tank sent between the pits shells them until both are down
  await deployed(5, [['tank', 1]]);
  const P = await page.evaluate(async () => {
    const A = RTS.actions, U = await import('./js/rts/units.js'), B = await import('./js/rts/bases.js');
    A.fight(); U.clearUnits(1);
    const g = RTS.G.placements.find(p => p.type === 'tank' && p.team === 0)?.grp; if (g == null) return { g };
    A.order([g], 66, 48);
    let ticks = 0; while (A.phase() === 'battle' && !RTS.G.endT && ticks < 200 * 30) { RTS.tick(1 / 30, 30); ticks += 30; }
    return { t: Math.round(ticks / 30), win: RTS.G.win, endT: RTS.G.endT, pits: B.buildings.filter(b => b.kind === 'pit').map(b => b.dead) };
  });
  t.ok(P.endT > 0 && P.win === 0, `pitsFall: ${JSON.stringify(P)}`);
  await page.evaluate(() => { for (let i = 0; i < 10 && RTS.actions.phase() === 'battle'; i++) RTS.tick(1 / 30, 30); if (RTS.actions.phase() === 'over') RTS.actions.cont(); });

  // withdraw: in a mission, Withdraw ends it as a defeat and the company goes back as it went in
  await deployed(0, []);
  const W = await page.evaluate(async () => {
    const A = RTS.actions, C = await import('./js/rts/campaign.js'); const before = JSON.stringify(C.camp.company);
    A.fight(); RTS.tick(1 / 30, 30); const r = A.withdraw?.();
    for (let i = 0; i < 6 && A.phase() !== 'over'; i++) RTS.tick(1 / 30, 30);
    return { r, phase: A.phase(), win: RTS.G.win, same: JSON.stringify(C.camp.company) === before, title: document.getElementById('endT').textContent };
  });
  t.ok(W.r === true && W.phase === 'over' && W.win === 1 && W.same && W.title === 'Defeat', `withdraw: ${JSON.stringify(W)}`);
  await page.evaluate(async () => { const C = await import('./js/rts/campaign.js'); localStorage.removeItem(C.SAVE_KEY); });
};
