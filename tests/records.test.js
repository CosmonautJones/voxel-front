// Records: the battle report remembers the best longest shot, deadliest squad and deadliest blast across battles (kept
// in localStorage) and marks a highlight that beats the old best "record". The first battle only sets them.
module.exports = async (page, t) => {
  const r = await page.evaluate(async () => {
    localStorage.removeItem('vf.records');
    const A = RTS.actions, U = await import('./js/rts/units.js'), $ = id => document.getElementById(id);
    // a battle whose highlights are set by hand, then won: the report's text
    const battle = best => {
      if (A.phase() !== 'setup') A.edit(); A.setMode(0); A.setMap(0); A.clearSide(0); A.clearSide(1); RTS.place('rifle', 0, 14, 40); RTS.place('rifle', 1, 82, 50); A.fight();
      Object.assign(U.stats.best, best);
      for (const u of RTS.units) if (u.team === 1) { u.alive = false; u.hp = 0; }
      for (let i = 0; i < 300 && RTS.G.phase !== 'over'; i++) RTS.tick(1 / 30, 10);
      return $('endS').innerText.replace(/\s+/g, ' ');
    };
    const sq = n => new Map([[1, { n, team: 0, type: 'rifle' }]]);
    const first = battle({ far: { d: 30, team: 0, type: 'sniper' }, squads: sq(4), blast: { n: 2, team: 1, type: 'tank' } });
    const second = battle({ far: { d: 12, team: 0, type: 'rifle' }, squads: sq(6), blast: null });
    const third = battle({ far: { d: 41.2, team: 1, type: 'sniper' }, squads: sq(5), blast: { n: 3, team: 0, type: 'arty' } });
    return { first, second, third, saved: JSON.parse(localStorage.getItem('vf.records') || 'null') };
  });
  const U = { 'Longest shot': /\d m record/i, 'Deadliest squad': /kills? record/i, 'Deadliest blast': /at once record/i }, rec = (s, what) => U[what].test(s);   // each row's value ends in its unit
  t.ok(!/record/i.test(r.first), `firstSetsOnly: ${r.first}`);
  t.ok(!rec(r.second, 'Longest shot') && rec(r.second, 'Deadliest squad'), `beatsMarked: ${r.second}`);
  t.ok(rec(r.third, 'Longest shot') && rec(r.third, 'Deadliest blast') && !rec(r.third, 'Deadliest squad'), `thirdMarks: ${r.third}`);
  t.ok(r.saved && Math.round(r.saved.far) === 41 && r.saved.squad === 6 && r.saved.blast === 3 && r.saved.battles === 3, `kept: ${JSON.stringify(r.saved)}`);
};
