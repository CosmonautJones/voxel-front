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
      const a=sample(i,zone,1.19), b=sample(i,zone,3.1);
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
    // throes: some chest and leg deaths kick after landing, then lie still; head shots never do
    let kick={chest:0,legs:0,head:0}, still=true, clear=true;
    for(const zone of ['legs','chest','head']) for(let i=0;i<300;i++){
      const rest=sample(i,zone,1.19).at(-1); let most=0;
      for(let j=0;j<=60;j++){ const sw=sample(i,zone,1.2+j*.03).at(-1); most=Math.max(most,Math.abs(sw-rest)); clear &&= .7*Math.sin(Math.abs(sw))<=.2301; }   // a leg 0.7 m long, the body 0.23 m up
      if(most>.08) kick[zone]++;
      still &&= Math.abs(sample(i,zone,3.05).at(-1)-rest)<1e-6 && Math.abs(sample(i,zone,9).at(-1)-rest)<1e-6;
    }
    const knees=sample(4,'legs',.3), chest=sample(4,'chest',.8), head=sample(4,'head',.8);
    return {kick, still, clear, variants:variants.size, settled, grounded, finite, smooth, repeatable,
      distinct:knees[13]<2.7 && knees[5]>.9 && chest[6]<-.99 && head[6]>.99};
  });
  t.ok(result.variants>=6,'varied left and right falls');
  t.ok(result.distinct,'kneeling, back and forward silhouettes');
  t.ok(result.settled && result.grounded,'settles at the same position on raised ground');
  t.ok(result.finite && result.smooth && result.repeatable,'continuous, deterministic animation at 60 Hz');
  t.ok(result.kick.chest>=70 && result.kick.chest<=130 && result.kick.legs>=70 && result.kick.legs<=130 && result.kick.head===0 && result.still && result.clear,`kicksThenStill: ${JSON.stringify(result.kick)} still ${result.still}, legs above the ground ${result.clear}`);
};
