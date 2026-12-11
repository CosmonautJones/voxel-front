// The war table HUD: what is about a place is said at that place; the rest sits on the screen's edges without boxes
module.exports = async (page, t) => {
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
