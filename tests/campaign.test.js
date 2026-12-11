// The campaign's company, requisition, unlocks and save: The Long Week's state, kept in the browser
module.exports = async (page, t) => {
  const r = await page.evaluate(async () => {
    const C = await import('./js/rts/campaign.js'), out = {};
    const KEY = 'voxel-front.campaign.v1';

    // startCompany: a fresh campaign has three rifle squads and engineers, 400 requisition, nothing won
    C.resetCamp();
    out.start = { names: C.camp.company.map(s => s.name), men: C.camp.company.map(s => s.men), req: C.camp.req, done: C.camp.done.filter(Boolean).length, missions: C.MISSIONS.length };

    // buyAndFunds: a rifle squad for 240 from 400; a tank is locked; then rifles until the money runs out
    const b1 = C.buySquad('rifle'), afterRifle = C.camp.req, b2 = C.buySquad('tank');
    C.camp.req = 300; const b3 = C.buySquad('rifle'), b4 = C.buySquad('rifle');
    out.buy = { b1, afterRifle, b2, b3, b4, last: C.camp.company.at(-1).name, n: C.camp.company.length };

    // saveRoundTrip: what is saved comes back the same
    C.saveCamp(); const saved = JSON.stringify(C.camp);
    C.camp.company = []; C.camp.req = 0; C.loadCamp();
    out.trip = JSON.stringify(C.camp) === saved;

    // badSaveFresh: a broken save starts afresh (or drops what is broken), and never throws
    const bad = {};
    for (const [k, v] of [['brace', '{'], ['null', 'null'], ['company', JSON.stringify({ v: 1, company: 'x' })],
      ['laser', JSON.stringify({ ...JSON.parse(saved), company: [...JSON.parse(saved).company, { id: 99, type: 'laser', name: 'X', men: 3, rank: 0, xp: 0 }] })]]) {
      localStorage.setItem(KEY, v);
      try { C.loadCamp(); bad[k] = { n: C.camp.company.length, laser: C.camp.company.some(s => s.type === 'laser'), req: C.camp.req }; } catch (e) { bad[k] = 'threw ' + e.message; }
    }
    out.bad = bad;

    // resetEmpties: reset starts the week again
    C.camp.done[0] = true; C.camp.stars[0] = 3; C.resetCamp();
    out.reset = { done: C.camp.done.filter(Boolean).length, stars: C.camp.stars.reduce((a, b) => a + b, 0), n: C.camp.company.length, saved: JSON.parse(localStorage.getItem(KEY)).company.length };

    // unlocksFollow: rockets after mission 2, tanks after 3, snipers after 4, howitzers after 6
    const un = [];
    for (let i = 0; i < 8; i++) { C.camp.done[i] = true; un.push(C.unlockedTypes().sort().join(',')); }
    out.unlocks = un;
    C.resetCamp();
    out.open = [0, 1, 2].map(C.missionOpen);

    // commitVictory: survivors keep their men and xp, the dead squads fall, promotions, requisition, stars, recruits join
    const [a, b, c] = C.camp.company;
    const before = C.snapshot();
    const d = C.commitVictory(0, { stars: 2, kills: 7, squads: [{ id: a.id, men: 4, xp: 5 }, { id: b.id, men: 0, xp: 1 }, { id: c.id, men: 6, xp: 0 }], recruits: [{ type: 'rocket', men: 2, xp: 1 }] });
    out.win = { d, req: C.camp.req, stars: C.camp.stars[0], done: C.camp.done[0], a: C.camp.company.find(s => s.id === a.id), b: !!C.camp.company.find(s => s.id === b.id), recruit: C.camp.company.find(s => s.type === 'rocket') };
    const again = C.commitVictory(0, { stars: 1, kills: 0, squads: [] });
    out.keepBest = C.camp.stars[0];
    C.restore(before);
    out.restored = JSON.stringify(C.camp) === JSON.stringify(before);

    // topUp: 60 a man back to full strength
    C.resetCamp(); C.camp.company[0].men = 4; const tu = C.topUp(C.camp.company[0].id);
    out.top = { tu, men: C.camp.company[0].men, req: C.camp.req, full: C.topUp(C.camp.company[0].id) };
    // wonAt: the difficulty each mission's best stars were won at, kept in the save and shown on the Campaign screen
    C.resetCamp(); C.camp.diff = 2; C.commitVictory(0, { stars: 2, kills: 0, squads: [], recruits: [] }); C.camp.diff = 0;
    C.commitVictory(0, { stars: 1, kills: 0, squads: [], recruits: [] });   // fewer stars on Recruit: the record stays
    C.loadCamp(); out.wonAt = { at: C.camp.wonAt?.[0], none: C.camp.wonAt?.[1] };
    RTS.actions.campaign(); out.wonAt.tip = document.querySelector('#missions .mis[data-mis="0"]')?.title;
    C.resetCamp();
    return out;
  });

  t.ok(r.start.names.join() === '1st Rifles,2nd Rifles,3rd Rifles,1st Engineers' && r.start.men.join() === '6,6,6,3' && r.start.req === 400 && r.start.done === 0 && r.start.missions === 8,
    `startCompany: ${JSON.stringify(r.start)}`);
  t.ok(r.buy.b1 === 'ok' && r.buy.afterRifle === 160 && r.buy.b2 === 'locked' && r.buy.b3 === 'ok' && r.buy.b4 === 'funds' && r.buy.last === '5th Rifles' && r.buy.n === 6,
    `buyAndFunds: ${JSON.stringify(r.buy)}`);
  t.ok(r.trip, 'saveRoundTrip: the campaign comes back as it was saved');
  t.ok(Object.values(r.bad).every(v => typeof v === 'object' && !v.laser && v.n >= 4) && r.bad.laser.n === 6,
    `badSaveFresh: ${JSON.stringify(r.bad)}`);
  t.ok(r.reset.done === 0 && r.reset.stars === 0 && r.reset.n === 4 && r.reset.saved === 4, `resetEmpties: ${JSON.stringify(r.reset)}`);
  t.ok(r.unlocks[0] === 'engineer,rifle' && r.unlocks[1] === 'engineer,rifle,rocket' && r.unlocks[2] === 'engineer,rifle,rocket,tank' &&
    r.unlocks[3] === 'engineer,rifle,rocket,sniper,tank' && r.unlocks[5] === 'arty,engineer,rifle,rocket,sniper,tank', `unlocksFollow: ${JSON.stringify(r.unlocks)}`);
  t.ok(r.open.join() === 'true,false,false', `missionOpen: ${r.open}`);
  t.ok(r.win.req === 400 + 300 + 35 && r.win.d.req === 335 && r.win.stars === 2 && r.win.done && r.win.a.men === 4 && r.win.a.xp === 5 && r.win.a.rank === 1 && !r.win.b &&
    r.win.d.fallen.join() === '2nd Rifles' && r.win.d.promotions.some(p => p.name === '1st Rifles' && p.from === 'Private' && p.to === 'Corporal') &&
    r.win.recruit && r.win.recruit.men === 2 && r.win.recruit.name === '1st Rockets' && r.keepBest === 2 && r.restored,
    `commitVictory: ${JSON.stringify(r.win)}; best stars ${r.keepBest}; restored ${r.restored}`);
  t.ok(r.wonAt.at === 2 && r.wonAt.none === null && /Veteran/.test(r.wonAt.tip || ''), `wonAt: ${JSON.stringify(r.wonAt)}`);
  t.ok(r.top.tu === 'ok' && r.top.men === 6 && r.top.req === 280 && r.top.full === 'full', `topUp: ${JSON.stringify(r.top)}`);
};
