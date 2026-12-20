// The Campaign: its screen, briefings, the company's cards in Deploy, retry after a defeat, and the debrief after a win
module.exports = async (page, t) => {
  const r = await page.evaluate(async () => {
    const A = RTS.actions, C = await import('./js/rts/campaign.js'), U = await import('./js/rts/units.js'), V = await import('./js/rts/veteran.js'), out = {};
    localStorage.removeItem(C.SAVE_KEY);
    const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
    const kill = team => { for (const u of RTS.units) if (u.team === team) { u.alive = false; u.hp = 0; } };
    const spots = [[10, 30], [10, 42], [10, 54], [10, 66], [18, 36], [18, 60]];
    const deployAll = () => $$('#cards .card').map((c, i) => A.placeCard(c.dataset.card, ...spots[i]));
    const over = () => { for (let i = 0; i < 300 && RTS.G.phase !== 'over'; i++) RTS.tick(1 / 30, 10); };

    // campaignScreen
    A.campaign();
    out.screen = { modes: $$('#modes button').map(b => b.textContent).join(), camp: document.body.dataset.camp, missions: $$('#missions .mis').length,
      locked: $$('#missions .mis.locked').length, next: $('#missions .mis.next')?.dataset.mis, squads: $$('#company .sq').length, req: $('#req')?.textContent };

    // briefLoads
    const okBrief = A.brief(0);
    out.brief = { ok: okBrief, locked: A.brief(3), map: RTS.G.map, cond: A.cond(), shown: !$('#brief').hidden, title: $('#bTitle').textContent, text: $('#bText').textContent,
      objs: $('#bObjs').textContent, red: RTS.units.filter(u => u.team === 1 && u.alive).length, blue: RTS.units.filter(u => u.team === 0).length };

    // deployCards: the company's four squads and (mission 2) one recruit; each goes down once
    C.camp.done[0] = true; A.brief(1); A.deploy();
    const keys = $$('#cards .card').map(c => c.dataset.card), placed = deployAll(), again = A.placeCard(keys[0], 20, 48);
    out.deploy = { keys, placed, again, cids: RTS.G.placements.filter(p => p.team === 0).map(p => p.cid ?? (p.recruit ? 'r' : '?')), marked: $$('#cards .card.placed').length };

    // takeBackKeepsSquad
    const p1 = RTS.G.placements.find(p => p.cid === C.camp.company[0].id), L = RTS.units.find(u => u.grp === p1.grp);
    U.removeGroupAt(L.x, L.z, 0); A.removed();
    const gone = RTS.G.placements.filter(p => p.cid === C.camp.company[0].id).length, back = A.placeCard('c' + C.camp.company[0].id, 20, 40);
    out.takeBack = { gone, back, n: RTS.G.placements.filter(p => p.cid === C.camp.company[0].id).length };
    C.camp.done[0] = false;

    // a squad short of men goes in short
    C.camp.company[1].men = 2; A.brief(0); A.deploy(); A.placeCard('c' + C.camp.company[1].id, 10, 40);
    const p2 = RTS.G.placements.find(p => p.cid === C.camp.company[1].id);
    out.short = RTS.units.filter(u => u.grp === p2.grp).length; C.camp.company[1].men = 6;

    // retryRestores: a defeat keeps nothing; Retry puts the same mission and the same deployment back
    A.brief(0); A.deploy(); deployAll();
    const before = JSON.stringify(C.camp.company), nBlue = RTS.G.placements.filter(p => p.team === 0).length;
    A.fight(); RTS.tick(1 / 30, 20);
    const shooter = RTS.units.find(u => u.team === 0 && u.alive), victim = RTS.units.find(u => u.team === 1 && u.alive);
    V.creditKill(shooter, victim); victim.alive = false; victim.hp = 0; RTS.tick(1 / 30, 5);
    kill(0); over();
    out.retry = { phase: RTS.G.phase, endT: $('#endT').textContent, same: JSON.stringify(C.camp.company) === before };
    A.retry();
    out.retry.after = { phase: RTS.G.phase, mission: RTS.G.mission?.id, blue: RTS.G.placements.filter(p => p.team === 0).length, nBlue, camp: document.body.dataset.camp };

    // victoryCommits
    A.brief(0); A.deploy(); deployAll(); const req0 = C.camp.req;
    A.fight(); RTS.tick(1 / 30, 20); U.stats.best.far = { d: 41, team: 0, type: 'rifle' }; kill(1); over();
    out.win = { phase: RTS.G.phase, stars: C.camp.stars[0], req: C.camp.req - req0, open: C.missionOpen(1), endT: $('#endT').textContent, endS: $('#endS').textContent,
      saved: JSON.parse(localStorage.getItem(C.SAVE_KEY) || '{}').done?.[0] };
    A.cont();
    out.cont = { camp: document.body.dataset.camp, next: $('#missions .mis.next')?.dataset.mis, phase: RTS.G.phase };
    // retryAfterWin: Retry is the mission again with the company as it went in, so the win just had is taken back
    A.brief(0); A.deploy(); deployAll(); const req1 = C.camp.req, co1 = JSON.stringify(C.camp.company);
    A.fight(); RTS.tick(1 / 30, 20); kill(1); over(); const won = C.camp.req > req1;
    A.retry();
    out.retryWin = { won, req: C.camp.req === req1, company: JSON.stringify(C.camp.company) === co1, saved: JSON.parse(localStorage.getItem(C.SAVE_KEY)).req === req1, camp: document.body.dataset.camp, phase: RTS.G.phase };
    A.cont();
    // fillScales: red's Auto-fill budget for a battle mission follows the difficulty; the same seed sets red out the same way
    const redSet = () => JSON.stringify(RTS.G.placements.filter(p => p.team === 1).map(p => [p.type, +p.x.toFixed(2), +p.z.toFixed(2)]));
    out.fill = [];
    for (const d of [0, 1, 2]) { A.setDiff(d); A.brief(0); out.fill.push(U.armyCost(1)); }
    const a1 = redSet(); A.brief(0); out.same = a1 === redSet(); A.setDiff(1);
    localStorage.removeItem(C.SAVE_KEY);
    return out;
  });
  const s = r.screen;
  t.ok(/Battle,Skirmish,Campaign/.test(s.modes) && s.camp === 'camp' && s.missions === 8 && s.locked === 7 && s.next === '0' && s.squads === 4 && /400/.test(s.req), `campaignScreen: ${JSON.stringify(s)}`);
  const b = r.brief;
  t.ok(b.ok && b.locked === false && b.map === 0 && b.cond === 1 && b.shown && b.title === 'First Light' && /lamps/.test(b.text) && /Clear/.test(b.objs) && b.red > 0 && b.blue === 0, `briefLoads: ${JSON.stringify(b)}`);
  const d = r.deploy;
  t.ok(d.keys.length === 5 && d.keys.filter(k => k[0] === 'c').length === 4 && d.keys.filter(k => k[0] === 'r').length === 1 && d.placed.every(x => x === 'ok') && d.again === 'placed' && d.cids.length === 5 && d.marked === 5,
    `deployCards: ${JSON.stringify(d)}`);
  t.ok(r.takeBack.gone === 0 && r.takeBack.back === 'ok' && r.takeBack.n === 1, `takeBackKeepsSquad: ${JSON.stringify(r.takeBack)}`);
  t.ok(r.short === 2, `shortSquad: a squad with 2 men left goes in with ${r.short}`);
  const q = r.retry;
  t.ok(q.phase === 'over' && /Defeat/.test(q.endT) && q.same && q.after.phase === 'setup' && q.after.mission === 'first-light' && q.after.blue === q.after.nBlue && q.after.camp === 'deploy', `retryRestores: ${JSON.stringify(q)}`);
  const w = r.win;
  t.ok(w.phase === 'over' && w.stars >= 1 && w.req >= 150 && w.open && /Victory/.test(w.endT) && /Requisition/.test(w.endS) && /Longest shot Blue Riflemen41 m/.test(w.endS) && /Rockets? unlocked|★/.test(w.endS) && w.saved === true, `victoryCommits: ${JSON.stringify(w)}`);
  t.ok(r.retryWin.won && r.retryWin.req && r.retryWin.company && r.retryWin.saved && r.retryWin.camp === 'deploy' && r.retryWin.phase === 'setup', `retryAfterWin: ${JSON.stringify(r.retryWin)}`);
  t.ok(r.fill[0] <= 720 && r.fill[1] <= 900 && r.fill[2] <= 1080 && r.fill[0] < r.fill[2] && r.fill[2] > 900 && r.same, `fillScales: red's cost by difficulty ${r.fill}, same set-out each time ${r.same}`);
  t.ok(r.cont.camp === 'camp' && r.cont.next === '1' && r.cont.phase === 'setup', `continue: ${JSON.stringify(r.cont)}`);
};
