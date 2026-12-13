module.exports = async(page,t)=>{
  const r=await page.evaluate(async()=>{
    const P=await import('./js/physics.js'), V=await import('./js/world.js'), F=await import('./js/fx.js');
    const {hooks}=await import('./js/state.js'), THREE=await import('three');
    const v=V.idx(12,0,12);
    V.addVox(v,2,60,.5,.5,.5); P.bearV[0]=v;
    const loads=[60,30,10].map(h=>{V.W.hp[v]=h;return P.sectionStress(0,1,500,12.5,12.5);});
    V.delVox(v);
    let hits=0;
    const original=hooks.collapseImpact;
    hooks.collapseImpact=(...args)=>{hits++;original(...args);};
    const n=196,L=new Float32Array(n*3);
    for(let i=0;i<n;i++){L[i*3]=i%14*.2;L[i*3+2]=Math.floor(i/14)*.2;}
    F.resetDust();
    const c=P.spawnChunk(new THREE.Vector3(6,4,6),new THREE.Quaternion(),L,new Uint8Array(n).fill(2),new Uint8Array(n).fill(60),new Float32Array(n*3),n,0);
    for(let k=0;k<200&&!hits;k++)P.stepChunks(1/120);
    F.stepDust(.1);
    const cloud=F.dustGeo.attributes.aAlpha.array.filter(a=>a>0).length;
    for(let k=0;k<60;k++)P.stepChunks(1/120);
    hooks.collapseImpact=original;
    return {loads,cloud,hits};
  });
  t.log(r);
  t.ok(r.loads[0]<r.loads[1] && r.loads[1]<1 && r.loads[2]>1,'load redistributes as masonry weakens');
  t.ok(r.cloud>=14 && r.hits===1,'heavy impact creates one rolling cloud without repeated bounce events');
};
