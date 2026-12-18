// fieldsForEveryWaypoint: in a 900-man Beachhead battle every squad on a route keeps its flow field. Route fields are
// cached by waypoint and rebuilt two a step; a cache smaller than the battle's ~200 waypoints evicted fields faster
// than they were used, and a squad whose field was evicted walked straight at its waypoint until its turn came again.
module.exports = async (page, t) => {
  await page.goto(new URL('?front=large&army=mass', page.url()).href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.RTS, null, { timeout: 120000 });
  const r = await page.evaluate(async () => {
    const R = await import('./js/rts/routes.js'), S = R.fieldStats;
    RTS.actions.fight(); RTS.tick(1 / 30, 30 * 8);   // eight seconds: every first route field has had its turn
    S.calls = S.blind = S.lost = 0; RTS.tick(1 / 30, 30 * 4);
    return { calls: S.calls, blind: S.blind, lost: S.lost, men: RTS.info().blue + RTS.info().red };
  });
  // lost: a lookup found no field because its field had been evicted while still wanted. The other blind lookups are
  // new waypoints waiting their turn. With the old 48-field cache, 22-36% of lookups went blind; now it is 1-3%,
  // varying with the unseeded battle.
  t.ok(r.calls > 1000 && r.lost <= r.calls * .002 && r.blind <= r.calls * .1, `fieldsForEveryWaypoint: ${r.lost} lookups lost an evicted field; ${r.blind} of ${r.calls} found no field (${r.men} men)`);
};
