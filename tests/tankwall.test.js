// A tank that drives into a building smashes a hole the size of its hull, rather than sliding through standing wall.
module.exports = async (page, t) => {
  for (const dz of [2.5, -3]) {
    const r = await page.evaluate(async dz => {
      const A = RTS.actions, S = await import('./js/rts/sites.js'), Wd = await import('./js/world.js'), U = await import('./js/rts/units.js');
      if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0); A.clearSide(0); A.clearSide(1);
      const s = S.sites.find(q => q.kind === 'office' && q.x0 > 50), wallX = s.x0, cz = (s.z0 + s.z1) / 2 + dz;
      const outline = () => { let n = 0; for (let z = cz - 1.1; z <= cz + 1.1; z += .2) for (let y = .3; y <= 1.5; y += .2) for (let x = wallX; x < wallX + .6; x += .2) if (Wd.solidW(x + .1, y, z)) n++; return n; };
      const wall0 = outline();
      RTS.place('tank', 0, 8, 50); const u = RTS.units.find(v => v.kind === 'tank');
      u.x = wallX - 6; u.z = cz; u.h = u.aim = Math.PI / 2;   // heading +x, square on to the west wall
      const inside = () => { let n = 0; const hx = Math.sin(u.h), hz = Math.cos(u.h);   // the hull, less a 0.2 m skin
        for (let p = -1.4; p <= 1.4; p += .35) for (let b = -1; b <= 1; b += .25) for (const y of [.5, 1]) if (Wd.solidW(u.x + hx * p + hz * b, u.y + y, u.z + hz * p - hx * b)) n++; return n; };
      let worst = 0, k = 0;
      for (; k < 30 * 30 && u.x < wallX + 6; k++) {
        u.cv = { x: u.x + Math.sin(u.h) * 20, z: u.z + Math.cos(u.h) * 20 }; u.inCover = false; U.__test.move(u, 1 / 30, null); RTS.tick(1 / 30, 1);
        worst = Math.max(worst, inside());
      }
      return { wall0, wall1: outline(), worst, secs: +(k / 30).toFixed(1), x: +u.x.toFixed(1), wallX };
    }, dz);
    t.ok(r.wall1 <= r.wall0 * .1 && r.worst <= 3 && r.x >= r.wallX + 6,
      `tankSmashesThrough (z offset ${dz}): wall in the hull's outline ${r.wall0} → ${r.wall1} blocks; worst overlap ${r.worst}; ${r.secs} s to reach x ${r.x} (wall at ${r.wallX})`);
  }
};
