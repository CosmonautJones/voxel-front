module.exports = async (page, t) => {
  const info = () => page.evaluate(() => RTS.info());
  const start = await info();
  t.ok(start.phase === 'battle' && start.blue + start.red >= 200, 'opens with two large armies');
  const yaw = await page.evaluate(() => RTS.cam.yaw);
  // the battle runs by itself; then 4 s more are stepped directly, as frames can take a second each in software WebGL
  await page.waitForFunction(() => RTS.G.time > .2);
  await page.evaluate(() => RTS.tick(1 / 30, 130));
  const scene = await info();
  t.ok(scene.blocks < start.blocks && scene.shots > 0, 'live battle damages the village');
  t.ok(await page.evaluate(y => RTS.cam.yaw !== y, yaw), 'camera orbits');
  await page.click('#pauseScene');
  const paused = await info();
  for (const [width, height] of [[390,844],[320,568],[640,360],[1280,720]]) {
    await page.setViewportSize({width, height});
    t.ok(await page.evaluate(() => {
      const panel = document.querySelector('#titleScreen');
      const last = document.querySelector('#titleNav h1 span').getBoundingClientRect();
      return panel.scrollWidth <= innerWidth && panel.scrollHeight <= innerHeight && last.right <= innerWidth;
    }), 'menu fits ' + width + 'x' + height);
  }
  await page.click('#openWaves');
  await page.click('#waveNav [data-army=mass]');
  t.ok(await page.evaluate(()=>[...document.querySelectorAll('#waveNav a')].filter(a=>a.search.includes('army=mass')).length===7),'all operations accept large armies');
  await page.click('#waveNav [data-army=regular]');
  for (const [width,height] of [[320,568],[390,844],[568,320],[640,360],[1280,720]]) {
    await page.setViewportSize({width,height});
    t.ok(await page.evaluate(()=>{
      const links=[...document.querySelectorAll('#waveNav a')];
      const ops=links.map(a=>new URL(a.href).searchParams.get('op'));
      return ['spire','lastlight','siege','castle','advance','defend','surround'].every(op=>ops.includes(op)) &&
        links.every(a=>{
          const r=a.getBoundingClientRect();
          return !a.search.includes('army=mass') && r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight &&
            a.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        });
    }), 'both theaters fit '+width+'x'+height);
  }
  await page.keyboard.press('Escape');
  await page.click('#openGrand');
  t.ok(await page.isVisible('#largeNav') && !(await page.isVisible('#playNav')), 'large battle picker');
  await page.keyboard.press('Escape');
  await page.click('#titleSettings');
  t.ok(await page.isVisible('#view'), 'settings open');
  await page.keyboard.press('Escape');
  t.eq((await info()).time, paused.time, 'pause holds across settings and rotation');
  await page.click('#titleNav a[href*=battle]');
  await page.waitForFunction(() => window.RTS && RTS.G.phase === 'setup');
  const setup = await info();
  t.ok(!setup.time && !setup.shots && !setup.blue && !setup.red, 'fresh sandbox');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('#gear');
  await page.click('#home');
  await page.waitForFunction(() => window.RTS && document.body.classList.contains('intro'));
  t.eq(await page.getAttribute('#pauseScene','aria-label'), 'Play scene', 'reduced motion starts paused');
  await page.click('#pauseScene');
  await page.waitForFunction(() => RTS.G.time > .1);
};
