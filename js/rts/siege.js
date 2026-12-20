// Crownfall's director chooses goals. The live navigation graph handles the trip.
import { canWalk, cellOf, groundAt, fillField, nav } from './nav.js';
import { NC } from './config.js';
const lanes=[
  {gate:[86,112],entry:[45,112],posts:[[86,96],[86,128]],label:'West'},
  {gate:[112,82],entry:[112,41],posts:[[104,82],[120,82]],label:'North'},
  {gate:[138,112],entry:[179,112],posts:[[138,96],[138,128]],label:'East'},
  {gate:[112,142],entry:[112,183],posts:[[104,142],[120,142]],label:'South'}
];
const approaches=[
  {name:'Main wall',gate:[151,112],entry:[99,112],posts:[[146,102],[146,122]]},
  {name:'Orchard',gate:[184,71],entry:[184,21],posts:[[176,66],[192,66]]},
  {name:'Quarry',gate:[184,153],entry:[184,201],posts:[[176,158],[192,158]]}
];
export function siegeDirector(attack,s,flag,east=false) {
  const query=new URLSearchParams(location.search);
  const seed=query.has('seed')?Number(query.get('seed'))>>>0:crypto.getRandomValues(new Uint32Array(1))[0];
  s.seed=seed;
  const random=i=>{
    let n=(seed+Math.imul(i,0x9e3779b9))>>>0;
    n=Math.imul(n^(n>>>16),0x21f0aaad); n=Math.imul(n^(n>>>15),0x735a2d97);
    return ((n^(n>>>15))>>>0)/4294967296;
  };
  const distance=new Float32Array(NC*NC);
  let version=-1, waves=[], seats=[], cursor=0;
  function refresh(){
    if(version===nav.ver) return;
    fillField(distance,[flag.x,flag.z],false); version=nav.ver;
  }
  function sunSchedule(){
    const flank=random(9)<.5?1:2;
    // The wall takes the opening wave. One flank joins at a time, then
    // both side roads take over before the final three-gate wave.
    const active=attack?[s.start]:[[0],[flank,0],[3-flank,0],[flank,3-flank],[0,flank,3-flank]][s.wave-1];
    const phase=attack?Math.floor((s.wave-1)/2):s.line;
    const approach=approaches[active[0]];
    const target=[attack?approach.gate:approaches[0].gate,[176,112],[202,112]][phase];
    [flag.x,flag.z]=target;
    s.sector=[attack?approach.name:'Main wall','Sun court','Beacon'][phase];
    s.approach=active.map(i=>approaches[i].name).join(' + ');
    seats=phase?[]:active.flatMap(i=>approaches[i].posts);
    cursor=0; version=-1; refresh();
    if(attack) return [[[176,112]],[[176,112],[195,112]],[[201,112]],[[202,112],[184,86]],[[204,101],[204,123]]][s.wave-1];
    return active.map(i=>approaches[i].entry);
  }
  function schedule(){
    if(east) return sunSchedule();
    const first=attack?s.start:Math.floor(random(1)*4);
    const turn=random(2)>.5?1:3;
    const index=attack ? (first+(s.wave>=4?2:0))%4 : (first+(s.wave-1)*turn)%4;
    const n=attack?1:s.wave===1?1:s.wave<4?2:3;
    waves=Array.from({length:n},(_,k)=>lanes[(index+k*turn)%4]);
    const target=attack && s.wave!==3 && s.wave!==4 ? waves[0].gate : [112,112];
    flag.x=target[0];flag.z=target[1];version=-1;refresh();
    s.sector=target[0]===112 && target[1]===112?'Courtyard':waves[0].label+' gate';
    s.approach=waves.map(w=>w.label).join(' + ');
    seats=waves.flatMap(w=>w.posts);cursor=0;
    // Vary the approach on every wave, while keeping it fixed during preview.
    return waves.map((w,i)=>{
      if(attack && s.wave===1) return [112,112];
      if(attack && s.wave===2) return lanes[(first+turn)%4].entry;
      if(attack && s.wave===3) return lanes[(first+2)%4].gate;
      const [x,z]=w.entry, offset=Math.round(22*random(10*s.wave+i)-11);
      return [x+(x===112?offset:0),z+(z===112?offset:0)];
    });
  }
  function seat(){
    // A position is only useful if still connected to the courtyard.
    while(cursor<seats.length){
      const q=seats[cursor++];
      if(groundAt(...q)>5 && canWalk(...q) && distance[cellOf(...q)]<1e8) return q;
    }
    return null;
  }
  function opening(i){
    if(i!==2 && i!==3) return null;
    const [x,z]=seats[i-2];
    return [x,z];
  }
  function role(p,i){
    if(p.type==='arty') return 'support';
    if(p.type!=='rifle' || !!p.team!==attack || p.ally) return 'runner';
    if(i>=2 && i<2+seats.length) return 'guard';
    return 'runner';
  }
  function composition(i){
    const r=random(i+200*s.wave);
    return r<.11?'rocket':r<.19?'engineer':r<.24?'sniper':'rifle';
  }
  function mark(q){
    return canWalk(...q) && groundAt(...q)>4 && distance[cellOf(...q)]<1e8;
  }
  return {schedule,seat,role,composition,mark,refresh,opening};
}
