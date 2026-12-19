// The battle report tells the battle's story: the longest killing shot (bullets only, so the guns do not win it every
// time), the squad that killed most, and the deadliest single blast. Only enemies count.
module.exports = async (page, t) => {
  const r = await page.evaluate(async () => {
    const A = RTS.actions, U = await import('./js/rts/units.js'), { WPN } = await import('./js/rts/config.js');
    if (RTS.G.phase !== 'setup') A.edit(); A.setMode(0); A.setMap(2); A.setCond(0); A.clearSide(0); A.clearSide(1);
    RTS.place('rifle', 0, 14, 50); RTS.place('sniper', 0, 14, 60); RTS.place('rifle', 1, 88, 86);
    for (const p of RTS.G.placements) p.route = [[p.x, p.z]];
    A.fight(); RTS.cam.director = false;
    const [g0, g1, g2] = RTS.G.placements.map(p => p.grp);
    const blue = RTS.units.filter(u => u.grp === g0), snip = RTS.units.filter(u => u.grp === g1)[0], red = RTS.units.filter(u => u.grp === g2);
    const park = () => { blue.forEach((u, i) => { u.x = 10; u.z = 20 + i * 3; }); red.forEach((u, i) => { if (u.alive) { u.x = 80; u.z = 20 + i * 3; } }); snip.x = 10; snip.z = 10; for (const u of RTS.units) if (u.alive) u.cd = 99; };
    const flies = () => { for (let k = 0; k < 90 && U.shots.length; k++) U.__test.stepShots(1 / 60); };
    // shooter s at (x, 50) kills red man v at (40, 50): one round at chest height
    const shoot = (s, v, x) => { park(); s.x = x; s.z = 50; v.x = 40; v.z = 50; v.hp = 1; U.__test.fire('bullet', 0, s.x + .7, s.y + 1.32, s.z, v.x, v.y + 1.1, v.z, 0, s); flies(); return !v.alive; };
    const k1 = shoot(blue[0], red[0], 28);            // 12 m
    const far1 = U.stats.best.far && { ...U.stats.best.far };
    const k2 = shoot(snip, red[1], 10);               // 30 m
    const k3 = shoot(blue[1], red[2], 33);            // 7 m: not the longest
    const far2 = U.stats.best.far && { ...U.stats.best.far };
    // a shell from blue's first man among three red men 1 m apart: all three at once
    park(); const three = red.filter(u => u.alive).slice(0, 3); three.forEach((u, i) => { u.x = 60 + i; u.z = 60; u.hp = 1; });
    U.blast(61, three[0].y + .2, 60, WPN.shell, 0, blue[0]);
    const boom = U.stats.best.blast && { ...U.stats.best.blast }, killed3 = three.filter(u => !u.alive).length;
    const top = U.stats.best.squads.get(g0);
    // the rest of red falls: the battle ends and the report shows the three
    for (const u of red) if (u.alive) U.__test.kill(u);
    for (let k = 0; k < 6 * 30 && RTS.G.phase === 'battle'; k++) RTS.tick(1 / 30, 1);
    return { k1, k2, k3, far1, far2, boom, killed3, top, report: document.getElementById('endS').innerText.replace(/\s+/g, ' ') };
  });
  t.ok(r.k1 && r.far1 && Math.abs(r.far1.d - 12) < 1 && r.far1.team === 0 && r.far1.type === 'rifle', `longestShot: ${JSON.stringify(r.far1)}`);
  t.ok(r.k2 && r.k3 && Math.abs(r.far2.d - 30) < 1 && r.far2.type === 'sniper', `longerShotWins: ${JSON.stringify(r.far2)}`);
  t.ok(r.killed3 === 3 && r.boom && r.boom.n === 3 && r.boom.team === 0, `deadliestBlast: ${JSON.stringify(r.boom)} killed ${r.killed3}`);
  t.ok(r.top && r.top.n === 5 && r.top.team === 0, `squadTally: ${JSON.stringify(r.top)}`);
  t.ok(/Longest shot Blue Sniper team 30 m/.test(r.report) && /Deadliest squad Blue Riflemen 5 kills/.test(r.report) && /Deadliest blast Blue Riflemen 3 at once/.test(r.report), `inTheReport: ${r.report}`);
};
