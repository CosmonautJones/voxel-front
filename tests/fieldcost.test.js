// Compare bucketed flow fields against a deliberately simple reference Dijkstra.
module.exports = async (page,t) => {
  const result = await page.evaluate(async()=>{
    const {walk,doorOpen,rough,hgt,fillField}=await import('./js/rts/nav.js');
    const {NC}=await import('./js/rts/config.js');
    const size=19, total=NC*NC;
    let compared=0;
    for (const doors of [true,false]) {
      walk.fill(0); doorOpen.fill(0);
      const todo=new Set(), expected=new Float32Array(total).fill(1e9);
      for(let z=0;z<size;z++) for(let x=0;x<size;x++) {
        const k=x+z*NC;
        todo.add(k);
        walk[k]=x!==9 && k%17!==13;
        doorOpen[k]=x===9 && z%6===2;
        rough[k]=(k*37%13)/13; hgt[k]=(k*97%7)/9;
      }
      const actual=new Float32Array(total);
      fillField(actual,[0,0,0,0,2,17],doors);
      expected[0]=expected[2+17*NC]=0;
      const pass=k=>walk[k] || doors && doorOpen[k];
      while(todo.size) {
        let k=-1;
        for(const i of todo) if(k<0 || expected[i]<expected[k]) k=i;
        todo.delete(k);
        if(expected[k]===1e9) break;
        for(const dx of [-1,0,1]) for(const dz of [-1,0,1]) {
          const j=k+dx+NC*dz;
          if(!todo.has(j) || !pass(j) || (dx && dz && (!pass(k+dx) || !pass(k+NC*dz)))) continue;
          expected[j]=Math.min(expected[j],expected[k]+(dx&&dz?1.414:1)+2*Math.abs(hgt[j]-hgt[k])+2*rough[j]);
        }
      }
      for(let i=0;i<total;i++) {
        if(actual[i]!==expected[i]) return {i,actual:actual[i],expected:expected[i]};
        compared++;
      }
    }
    return {compared};
  });
  t.ok(result.compared===18432,'reference distances with doors open and shut '+JSON.stringify(result));
};
