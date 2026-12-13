module.exports = async (page,t) => {
  const r = await page.evaluate(async () => {
    const U = await import('./js/rts/units.js'), T = U.__test;
    const { Vector3 } = await import('three');
    const out = [];
    RTS.place('rifle',0,12,50); RTS.place('rifle',1,88,86);
    const a = RTS.units[0], b = RTS.units.at(-1);
    for (const dt of [1/30,1/60,1/144]) {
      Object.assign(a,{x:30,y:0,z:50.5,h:0,duck:.15});
      Object.assign(b,{x:32,y:0,z:50.5,h:-Math.PI/2,alive:true,hp:1,flinch:0});
      T.launchRound(a,'bullet',32,1.2,50.5,0);
      const s = U.shots.at(-1), pose = T.pose(a);
      const tip = new Vector3(.035,1.26,.7).applyMatrix4(pose);
      const dir = new Vector3(0,0,1).transformDirection(pose);
      const offset = tip.distanceTo(new Vector3(s.x,s.y,s.z));
      const angle = dir.angleTo(new Vector3(s.vx,s.vy,s.vz));
      for (let n=0; n<3 && U.shots.length; n++) T.stepShots(dt);
      out.push({offset,angle,dead:!b.alive,stop:T.ends().at(-1)?.x,removed:!U.shots.length});
    }
    Object.assign(b,{alive:true,hp:100,flinch:0,duck:0});
    T.fire('bullet',0,30,1.4,50.72,35,1.4,50.72,0,a);
    T.stepShots(1/30);
    const pastFace = b.hp;
    b.duck = .36;
    T.fire('bullet',0,30,1.5,50.5,35,1.5,50.5,0,a);
    T.stepShots(1/30);
    return {out,pastFace,above:b.hp};
  });
  for (const [i,q] of r.out.entries()) {
    const fps = [30,60,144][i];
    t.ok(q.offset < .00001 && q.angle < .00001, fps + ' fps trace begins at the rendered muzzle and follows its axis');
    t.ok(q.dead && q.removed && Math.abs(q.stop-31.86)<.001, fps + ' fps impact, damage and trace stop coincide ' + JSON.stringify(q));
  }
  t.eq(r.pastFace,100,'outside the face misses');
  t.eq(r.above,100,'above a lowered helmet misses');
};
