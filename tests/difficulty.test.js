// Difficulty: the red commander as a Recruit, a Regular (today's) or a Veteran — how often it thinks, how strong it
// waits to be before it attacks, what it keeps back, and its income; offered in Skirmish (and the campaign)
module.exports = async (page, t) => {
  const r = await page.evaluate(async () => {
    const A = RTS.actions, C = await import('./js/rts/commander.js'), K = await import('./js/rts/skirmish.js'), out = {};
    if (RTS.G.phase !== 'setup') A.edit(); A.setMode(1); A.setMap(0); A.setCond(0);
    const k = () => ({ think: C.knobs.think, ratio: C.knobs.ratio, squads: C.knobs.squads, reserve: C.knobs.reserve, inc: [K.income(0), K.income(1)] });
    out.def = A.diff();
    A.fight(); out.regular = k(); A.edit();
    A.setDiff(0); A.fight(); out.recruit = k(); A.edit();
    A.setDiff(2); A.fight(); out.veteran = k();
    A.edit(); A.setDiff(1);
    out.rowSkirmish = getComputedStyle(document.getElementById('diffs')).display !== 'none';
    A.setMode(0); out.rowBattle = getComputedStyle(document.getElementById('diffs')).display !== 'none';
    A.setMode(1); out.btn = document.querySelectorAll('#diffs button').length;
    document.querySelector('#diffs button[data-diff="0"]').click(); out.clicked = A.diff(); A.setDiff(1);
    return out;
  });
  t.ok(r.def === 1 && r.regular.think === 1 && r.regular.ratio === 1.5 && r.regular.squads === 5 && r.regular.reserve === 150 && r.regular.inc.join() === '4,4',
    `regularIsToday: ${JSON.stringify(r.regular)} (default ${r.def})`);
  t.ok(r.recruit.think === 2 && r.recruit.ratio === 2 && r.recruit.squads === 6 && r.recruit.reserve === 250 && r.recruit.inc.join() === '4,3', `recruitKnobs: ${JSON.stringify(r.recruit)}`);
  t.ok(r.veteran.think === .7 && r.veteran.ratio === 1.25 && r.veteran.squads === 4 && r.veteran.reserve === 100 && r.veteran.inc.join() === '4,5', `veteranKnobs: ${JSON.stringify(r.veteran)}`);
  t.ok(r.rowSkirmish && !r.rowBattle && r.btn === 3 && r.clicked === 0, `rowShows: skirmish ${r.rowSkirmish}, battle ${r.rowBattle}, ${r.btn} buttons, a click picks ${r.clicked}`);
};
