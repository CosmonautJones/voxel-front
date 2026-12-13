module.exports=async(page,t)=>{
  const result=await page.evaluate(async()=>{
    const {fallPose}=await import('./js/rts/body.js');
    const {Matrix4}=await import('three');
    const M=new Matrix4(), scratch=new Matrix4();
    const sample=(id,zone,deadT)=>{
      const u=Object.freeze({id,zone,deadT,h:.3,x:5,y:3,z:9,fdir:zone==='chest'?-1:1});
      const swing=fallPose(u,M,scratch);
      return [...M.elements,swing];
    };
    const variants=new Set();
    let settled=true, grounded=true, finite=true, smooth=true, repeatable=true;
    for(const zone of ['legs','chest','head']) for(let i=0;i<24;i++){
      const a=sample(i,zone,1.19), b=sample(i,zone,2);
      variants.add(b[0].toFixed(3));
      settled &&= b.every((v,k)=>Math.abs(v-a[k])<1e-6);
      grounded &&= b[12]===5 && b[14]===9 && Math.abs(b[13]-3.23)<1e-6;
      let prev=sample(i,zone,0);
      for(let j=1;j<=75;j++){
        const p=sample(i,zone,j/60);
        finite &&= p.every(Number.isFinite);
        smooth &&= p.every((v,k)=>Math.abs(v-prev[k])<.35);
        repeatable &&= sample(i,zone,j/60).every((v,k)=>v===p[k]);
        prev=p;
      }
    }
    const knees=sample(4,'legs',.3), chest=sample(4,'chest',.8), head=sample(4,'head',.8);
    return {variants:variants.size, settled, grounded, finite, smooth, repeatable,
      distinct:knees[13]<2.7 && knees[5]>.9 && chest[6]<-.99 && head[6]>.99};
  });
  t.ok(result.variants>=6,'varied left and right falls');
  t.ok(result.distinct,'kneeling, back and forward silhouettes');
  t.ok(result.settled && result.grounded,'settles at the same position on raised ground');
  t.ok(result.finite && result.smooth && result.repeatable,'continuous, deterministic animation at 60 Hz');
};
