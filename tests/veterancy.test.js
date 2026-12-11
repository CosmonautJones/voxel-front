// Veterancy: kills give the killer's squad xp; a ranked squad shoots straighter, keeps its nerve and reloads quicker;
// chevrons over a ranked squad's leader show its rank
module.exports = async (page, t) => {
  const r = await page.evaluate(async () => {
    const A = RTS.actions, U = await import('./js/rts/units.js'), V = await import('./js/rts/veteran.js'), out = {};
    if (RTS.G.phase !== 'setup') A.edit(); A.setMode(0); A.setMap(0); A.setCond(0); A.clearSide(0); A.clearSide(1);

    // killGivesXp: a blue rifle squad kills red riflemen: each kill is 1 xp to its squad; a tank or a gun is 2
    if (!RTS.place('rifle', 0, 16, 48) || !RTS.place('rifle', 1, 80, 48)) throw new Error('cannot place');
    const [bg, rg] = RTS.G.placements.map(p => p.grp);
    A.fight(); RTS.units.forEach(u => { if (u.team === 0) u.hp = 1e9; });
    let k = 0; while (RTS.stats.kills[0] < 2 && k++ < 120) RTS.tick(1 / 30, 30);
    out.kills = RTS.stats.kills[0]; out.xp = V.squadXp.get(bg) || 0;
    const src = { team: 0, grp: 777 };
    V.creditKill(src, { team: 1, kind: 'tank' }); V.creditKill(src, { team: 1, kind: 'inf' }); V.creditKill(src, { team: 0, kind: 'inf' });
    out.tankXp = V.squadXp.get(777);
    A.edit();

    // vetSpread / vetSuppression / vetReload: a Veteran against a Private, by the same rules
    const priv = { vet: V.vetOf(0), pinned: false, kind: 'inf', alive: true, sup: 0, supT: 0 }, vet = { ...priv, vet: V.vetOf(3) };
    out.spread = [U.aimSpread(priv, 1), U.aimSpread(vet, 1), U.aimSpread({ ...vet, pinned: true }, 1)];
    U.suppress(priv, .3); U.suppress(vet, .3); out.sup = [priv.sup, vet.sup];
    out.reload = [U.reloadRate(priv), U.reloadRate(vet)];
    out.ranks = [0, 1, 2, 3].map(i => V.vetOf(i).spread);

    // chevronsDrawn: a squad set out as a Sergeant shows two chevrons over its leader; a Private none
    A.clearSide(0); A.clearSide(1);
    A.place('rifle', 0, 20, 40, 2); A.place('rifle', 0, 20, 56, 0); A.place('rifle', 1, 76, 48, 3);
    RTS.tick(1 / 30, 1);
    out.chev = U.chevCount();
    out.unitVet = RTS.units.filter(u => u.alive).map(u => u.vetRank).join('');
    return out;
  });
  t.ok(r.kills >= 2 && r.xp === r.kills && r.tankXp === 3, `killGivesXp: ${r.kills} kills, the squad's xp ${r.xp}; a tank and a man ${r.tankXp} (own side's man nothing)`);
  t.ok(Math.abs(r.spread[1] - .7 * r.spread[0]) < 1e-9 && Math.abs(r.spread[2] - 2 * r.spread[1]) < 1e-9 && r.ranks.join() === '1,0.9,0.8,0.7', `vetSpread: ${r.spread} (ranks ${r.ranks})`);
  t.ok(Math.abs(r.sup[1] - .64 * r.sup[0]) < 1e-9 && r.sup[0] > 0, `vetSuppression: ${r.sup}`);
  t.ok(Math.abs(r.reload[1] - 1 / .85) < 1e-9 && r.reload[0] === 1, `vetReload: ${r.reload}`);
  t.ok(r.chev === 5 && r.unitVet === '222222000000333333', `chevronsDrawn: ${r.chev} chevrons (2 + 3); ranks of the men ${r.unitVet}`);
};
