module.exports = async (page,t) => {
  const result = await page.evaluate(async () => {
    const { formation } = await import('./js/rts/select.js');
    const from = [[10,2.5],[5,-2.5],[10,-2.5],[5,2.5]];
    const box = formation(from, 30, 0, 'box');
    const forward = box.every(p => p.z === from[p.i][1] && p.x-from[p.i][0] === 22.5);
    const stable = ['box','file','line','wedge'].every(form => {
      const f = src => formation(src,30,0,form).map(p => [src[p.i],p.x,p.z]);
      return JSON.stringify(f(from)) === JSON.stringify(f([...from].reverse()));
    });
    const file = formation([[20,0],[23,0],[29,0]],25,0,'file');
    const tri = formation(from.slice(0,3),31,9,'box');
    const centered = Math.hypot(tri.reduce((s,p)=>s+p.x,0)-93,tri.reduce((s,p)=>s+p.z,0)-27) < 1e-6;
    const column = formation([[4,0],[14,0],[8,0]],20,0,'column');
    return {forward,stable,centered, file:file.map(p=>p.i), column:column.map(p=>[p.i,p.rank])};
  });
  t.ok(result.forward,'an existing box advances without crossing lanes');
  t.ok(result.stable,'group selection order does not shuffle formation slots');
  t.ok(result.centered,'partial rows stay centered on the click');
  t.eq(result.file.join(','),'2,1,0','short move keeps file order even when the lead is past the click');
  t.eq(JSON.stringify(result.column),'[[1,0],[2,1],[0,2]]','shared turns retain nearest-first ranks');
};
