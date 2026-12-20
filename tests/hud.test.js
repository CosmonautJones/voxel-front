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

const setup = async (page, t) => {
  // setupEdges: Battle's setup lives on the edges: the menu top left, the two sides at the top, the unit tray along the
  // bottom with FIGHT at its end; nothing is frosted
  const r = await page.evaluate(() => {
    const A = RTS.actions; if (A.phase() !== 'setup') A.edit(); A.setMode(0);
    const R = id => { const b = document.getElementById(id)?.getBoundingClientRect(); return b && { l: b.left, r: b.right, t: b.top, b: b.bottom, cx: (b.left + b.right) / 2 }; };
    const glass = [...document.querySelectorAll('body *')].filter(e => e.checkVisibility() && getComputedStyle(e).backdropFilter !== 'none').map(e => e.id || e.className);
    return { W: innerWidth, H: innerHeight, tray: R('tray'), cards: R('cards'), sides: R('sides'), modes: R('modes'), fight: R('fight'),
      fightInTray: !!document.getElementById('fight')?.closest('#tray'), glass };
  });
  const ok = r.tray && r.cards && r.tray.b > r.H - 40 && r.cards.t > r.H - 170 && Math.abs(r.tray.cx - r.W / 2) < 40
    && r.sides.t < 140 && Math.abs(r.sides.cx - r.W / 2) < 60 && r.fightInTray && r.modes.r < r.W / 2 && r.modes.b < r.H / 2 && !r.glass.length;
  t.ok(ok, `setupEdges: ${JSON.stringify(r)}`);

  // trayBlocksBoard: a click on a tray card picks the unit and sets nothing down on the table under it
  const before = await page.evaluate(() => { RTS.actions.clearSide(0); RTS.actions.clearSide(1); return RTS.units.length; });
  const c = await page.evaluate(() => { const b = document.querySelector('#cards [data-tool="tank"]').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
  await page.mouse.click(c[0], c[1]); await page.waitForTimeout(150);
  const after = await page.evaluate(() => ({ n: RTS.units.length, tool: RTS.ui.tool }));
  t.ok(after.n === before && after.tool === 'tank', `trayBlocksBoard: units ${before} → ${after.n}, tool ${after.tool}`);
};

module.exports = async (page, t) => { await placed(page, t); await battle(page, t); await setup(page, t); await panels(page, t); };

async function panels(page,t) {
  await page.evaluate(async () => {
    const A=RTS.actions, B=await import('./js/rts/bases.js'), UI=await import('./js/rts/ui.js');
    A.setMode(1); A.fight(); A.setSpeed(0);
    Object.assign(RTS.cam,{director:false,tx:40,gx:40,tz:40,gz:40,dist:60,gdist:60,yaw:0,gyaw:0,pitch:.9,gpitch:.9});
    RTS.ui.bsel=B.prebuild('barracks',0,40,40); UI.refresh();
  });
  await page.waitForTimeout(400);
  const distance=await page.evaluate(()=>{
    const b=RTS.ui.bsel, [x,y]=RTS.toScreen((b.x0+b.x1)/2,0,(b.z0+b.z1)/2);
    const r=document.querySelector('#prod').getBoundingClientRect();
    return Math.hypot(r.x+r.width/2-x,r.y+r.height/2-y);
  });
  t.ok(distance<120,'prodOverBuilding: '+distance);
  const open=async()=>{await page.click('#gear');await page.click('#help');};
  await open();
  const sheet=await page.evaluate(()=>{
    const el=document.querySelector('#keys'),r=el.getBoundingClientRect();
    return Math.abs(r.x+r.width/2-innerWidth/2)<innerWidth*.1 && Math.abs(r.y+r.height/2-innerHeight/2)<innerHeight*.1 &&
      el.scrollWidth<=el.clientWidth && [...el.querySelectorAll('.col')].every(c=>c.scrollWidth<=c.clientWidth) &&
      !document.querySelector('#prod:not([hidden]),#view:not([hidden])');
  });
  t.ok(sheet && await page.locator('#keys .col:visible').count()===4 && await page.isHidden('#keys .cp'),'keysSheet skirmish');
  await page.keyboard.press('Escape');
  t.ok(await page.isHidden('#keys') && await page.isVisible('#prod'),'Escape restores production');
  await page.evaluate(()=>{RTS.ui.bsel.dead=true;});
  await page.waitForTimeout(180);
  t.ok(await page.isHidden('#prod'),'lost building closes production');
  await page.evaluate(()=>{
    const u=RTS.units.find(u=>u.type==='rifle' && !u.team);
    Object.assign(RTS.cam,{tx:u.x,gx:u.x,tz:u.z,gz:u.z});
    RTS.actions.selectSquad(u.grp);
  });
  await page.waitForTimeout(350);
  t.ok(await page.isVisible('#sqLabel') && /Riflemen.*6\/6/.test(await page.textContent('#sqLabel')),'squadLabel');
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  t.ok(await page.isHidden('#sqLabel'),'deselect hides squad label');
  await page.evaluate(()=>{RTS.actions.edit(); RTS.actions.campaign();});
  await open();
  t.ok(await page.isHidden('#keys .sk') && await page.isVisible('#keys .cp'),'campaign keys');
  await page.mouse.click(8,8);
  t.ok(await page.isHidden('#keys'),'outside closes keys');
  t.ok(await page.evaluate(()=>{
    const rect=id=>document.getElementById(id).getBoundingClientRect();
    const edge=rect('missions').right<innerWidth*.3 && rect('company').top>innerHeight*.55 && rect('req').top<70 &&
      getComputedStyle(document.querySelector('#missions')).backdropFilter==='none';
    RTS.actions.brief(0);
    return edge && getComputedStyle(document.querySelector('#brief')).backgroundColor==='rgba(0, 0, 0, 0)' &&
      getComputedStyle(document.querySelector('#bDeploy')).backgroundColor===getComputedStyle(document.querySelector('#req')).color;
  }),'campaignEdges');

  // noHealthBars: a hurt soldier carries no bar over his head (the player found them distracting)
  const bars=await page.evaluate(async()=>{
    const A=RTS.actions,R=await import('./js/render.js');
    if(RTS.G.phase!=='setup')A.edit(); A.setMode(0); A.setMap(2); A.clearSide(0); A.clearSide(1);
    RTS.place('rifle',0,14,50); RTS.place('rifle',1,88,86); A.fight(); RTS.tick(1/30,2);
    for(const u of RTS.units){u.cd=99; u.hp=u.T.hp*.4;}
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const shown=[]; R.scene.traverse(o=>{const g=o.geometry?.parameters; if(o.isInstancedMesh&&o.count>0&&g&&g.width===1&&Math.abs(g.height-.14)<1e-6)shown.push(o.count);});
    return {hurt:RTS.units.filter(u=>u.alive&&u.hp<u.T.hp).length,shown};
  });
  t.ok(bars.hurt>0&&!bars.shown.length,`noHealthBars: hurt men, no bars drawn: ${JSON.stringify(bars)}`);
}
