// The war table HUD: what is about a place is said at that place; the rest sits on the screen's edges without boxes
const placed = async (page, t) => {
  await page.evaluate(() => { const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0);
    Object.assign(RTS.cam, { tx: 48, gx: 48, tz: 48, gz: 48, dist: 60, gdist: 60, yaw: 0, gyaw: 0, pitch: .9, gpitch: .9 }); RTS.cam.director = false; });
  await page.waitForTimeout(400);

  // placedMessage: a message with a place floats above it and follows it; without one, or with a place behind the
  // camera, it is a caption low in the middle of the screen
  const r = await page.evaluate(async () => {
    const W = await import('./js/rts/worldui.js'), U = await import('./js/rts/ui.js');
    const box = () => { const b = document.getElementById('msg').getBoundingClientRect(); return { cx: b.left + b.width / 2, bottom: b.bottom, top: b.top }; };
    const wait = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    U.say('here', 2, [48, 48]); await wait();
    const [px, py, on] = W.toScreen(48, 2, 48), placed = box();
    U.say('nowhere', 2); await wait(); const cap = box();
    const c = RTS.camera.position, f = RTS.camera.getWorldDirection(new (RTS.camera.position.constructor)());
    U.say('behind', 2, [c.x - f.x * 10, c.y - f.y * 10, c.z - f.z * 10]); await wait(); const back = box();
    return { px, py, on, placed, cap, back, H: innerHeight, Wd: innerWidth, behind: W.toScreen(c.x - f.x * 10, c.y - f.y * 10, c.z - f.z * 10)[2] };
  });
  t.ok(r.on && Math.abs(r.placed.cx - r.px) < 40 && Math.abs(r.placed.bottom - r.py) < 40,
    `placedMessage: at the point (${Math.round(r.px)}, ${Math.round(r.py)}), the message sits at (${Math.round(r.placed.cx)}, ${Math.round(r.placed.bottom)})`);
  const capOk = b => Math.abs(b.cx - r.Wd / 2) < 30 && b.top > r.H * .6;
  t.ok(capOk(r.cap), `placedMessage: without a place it is a caption low in the middle (${Math.round(r.cap.cx)}, ${Math.round(r.cap.top)} of ${r.H})`);
  t.ok(!r.behind && capOk(r.back), `placedMessage: a place behind the camera falls back to the caption (${Math.round(r.back.cx)}, ${Math.round(r.back.top)})`);
};

const battle = async (page, t) => {
  // noGlassInBattle: once the fight starts nothing is frosted glass, and nothing that stays on screen sits in the middle
  // third of the view (the message and labels pinned to the world aside)
  const r = await page.evaluate(() => {
    const A = RTS.actions; if (A.phase() !== 'setup') A.edit(); A.setMode(0); A.clearSide(0); A.clearSide(1); RTS.autofill(0); RTS.autofill(1); A.fight(); RTS.tick(1 / 30, 30);
    const W = innerWidth, H = innerHeight, glass = [], mid = [];
    for (const el of document.querySelectorAll('body *')) {
      if (el.tagName === 'CANVAS' || el.closest('#msg, .pinned')) continue;
      const cs = getComputedStyle(el), b = el.getBoundingClientRect();
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || b.width < 2 || b.height < 2) continue;
      if ((cs.backdropFilter && cs.backdropFilter !== 'none') || (cs.webkitBackdropFilter && cs.webkitBackdropFilter !== 'none')) glass.push(el.id || el.className || el.tagName);
      if (b.right > W / 3 && b.left < W * 2 / 3 && b.bottom > H / 4 && b.top < H * 3 / 4 && cs.pointerEvents !== 'none' || (b.right > W / 3 && b.left < W * 2 / 3 && b.bottom > H / 4 && b.top < H * 3 / 4 && el.textContent.trim())) mid.push((el.id || el.className || el.tagName) + '@' + (el.closest('[id]')?.id || ''));
    }
    return { glass: [...new Set(glass)].slice(0, 8), mid: [...new Set(mid)].slice(0, 8) };
  });
  t.ok(!r.glass.length, `noGlassInBattle: frosted: ${r.glass.join(', ') || 'none'}`);
  t.ok(!r.mid.length, `noGlassInBattle: in the middle third: ${r.mid.join(', ') || 'nothing'}`);

  // settingsPopover: the view settings are one small button; it opens them and closes them again
  const s = await page.evaluate(() => {
    const vis = id => { const e = document.getElementById(id); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; };
    const shut = ['tilt', 'tod', 'dir', 'help'].map(vis), g = document.getElementById('gear'); if (!g) return { gear: false };
    g.click(); const open = ['tilt', 'tod', 'dir', 'help'].map(vis); g.click(); const again = ['tilt', 'tod', 'dir', 'help'].map(vis);
    const b = g.getBoundingClientRect();
    return { gear: true, shut, open, again, size: [Math.round(b.width), Math.round(b.height)] };
  });
  t.ok(s.gear && s.shut.every(v => !v) && s.open.every(Boolean) && s.again.every(v => !v) && s.size[0] <= 48,
    `settingsPopover: ${JSON.stringify(s)}`);
};

module.exports = async (page, t) => { await placed(page, t); await battle(page, t); };
