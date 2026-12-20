// Five rounds on a persistent board. A draft freezes the clock and the world.
import { siegeDirector } from './siege.js';
import { MASS } from '../constants.js';
import { WPN, TYPES, MAP_M } from './config.js';
import { units, canStand, clearUnits, alive, blast } from './units.js';
import { plans, reorder } from './routes.js';
import { canWalk, groundAt } from './nav.js';
import { siteAt } from './sites.js';
import { cam, hotspot } from './camera.js';

const ops = {
  spire:{name:'Take Sunspire',map:3,starts:['Main wall','Orchard','Quarry'],bases:[[99,112],[184,21],[184,201]]},
  lastlight:{name:'Last Light',map:3,starts:['Main wall','North wing','South wing'],bases:[[156,112],[164,94],[164,130]]},
  siege:{name:'Storm the Keep',map:2,starts:['West gate','North gate','East gate'],bases:[[45,112],[112,41],[179,112]]},
  castle:{name:'Hold the Keep',map:2,starts:['Courtyard','West ward','East ward'],bases:[[112,112],[99,111],[125,112]]},
  advance: {name:'Iron Run', map:0, starts:['North road','Main road','South road'], bases:[[44,82],[39,112],[44,142]]},
  defend: {name:'Valley Guard', map:1, starts:['Village green','West fields','North lane'], bases:[[112,112],[94,112],[112,94]]},
  surround: {name:'Last Junction', map:0, starts:['Market','North blocks','South blocks'], bases:[[112,112],[112,91],[112,133]]}
};
const deck = [
  ['rifle','Fresh boots','Common','Two full rifle squads join the line.',36],
  ['rocket','Rocket team','Common','Bring in a three-person rocket team.',30],
  ['engineer','Field crew','Common','Two engineer squads join your force.',24],
  ['medic','Second wind','Rare','Restore every surviving soldier to full health.',17],
  ['revive','Roll call','Rare','Return up to two lost infantry squads at full strength.',23,'medic'],
  ['shield','Reinforced','Rare','Give all current infantry 30 bonus health.',15],
  ['ally','Green company','Epic','Three allied squads arrive to guard your flag independently.',10,'rifle'],
  ['air','Air strike','Epic','Three blasts mark the incoming wave after five seconds.',9],
  ['tank','Heavy armor','Legendary','A tank joins your army for the rest of the run.',4]
].map(([id,title,rarity,desc,weight,icon=id])=>({id,title,rarity,desc,weight,icon}));

export function deal(lost, wounded, random=Math.random) {
  const pool=deck.filter(c=>(c.id!=='revive'||lost) && (c.id!=='medic'||wounded));
  return Array.from({length:3},()=>{
    let roll=random()*pool.reduce((sum,c)=>sum+c.weight,0);
    const index=pool.findIndex(c=>(roll-=c.weight)<0);
    return pool.splice(index,1)[0];
  });
}

export function operation(key,G,A) {
  const op=Object.hasOwn(ops,key)?ops[key]:ops.advance;
  const attack=op===ops.spire || op===ops.advance || op===ops.siege, surrounded=op===ops.surround;
  const flag={x:112,z:112,holder:0,side:1,prog:0};
  const s={name:op.name,role:attack?'Attack':'Defend',wave:1,total:5,starts:op.starts,start:0,
    cards:null,setup:true,progress:0,flags:[flag],history:[],alive:0,enemy:0};
  const east=op.map===3;
  if(east) s.line=0;
  const fort=op.map>=2?siegeDirector(attack,s,flag,east):null;
  function briefing(){
    if(capture) return 'Capture '+s.sector+' for 6s';
    if(!east) return 'Defend / '+s.approach;
    return attack?'Hold '+s.sector:'Hold '+s.sector+(s.line===2?' · Last stand':' · '+(3-s.line)+' lines left');
  }
  const scale=MASS?4:1;
  let base, sources, duration, capture, pressure, strike, lost, rallyAt, alliedAt;
  const spent=new Set(), automated=new Map();
  const group=()=>G.placements.at(-1);
  function point(x,z) {
    for(let r=0;r<=6;r++) for(let a=-r;a<=r;a++) for(let b=-r;b<=r;b++) {
      if(Math.max(Math.abs(a),Math.abs(b))===r && canWalk(x+a,z+b) && siteAt(x+a,z+b)<0) return [x+a,z+b];
    }
    return [flag.x,flag.z];
  }
  // Search outwards, keeping every member of a new squad off walls and other squads.
  function add(team,type,[x,z]) {
    for(let i=0;i<680;i++){
      const r=1.55*Math.sqrt(i), a=i*2.39996;
      const px=x+r*Math.cos(a), pz=z+r*Math.sin(a);
      if(fort && TYPES[type].kind!=='inf' && groundAt(px,pz)>1) continue;
      if(Math.min(px,pz,MAP_M-px,MAP_M-pz)<4 || siteAt(px,pz)>=0 || !canStand(type,team,px,pz)) continue;
      A.place(type,team,px,pz);
      group().arrival=s.wave;
      return group();
    }
    return null;
  }
  function schedule(){
    capture=attack && s.wave%2===1;
    const x=attack?72+40*Math.floor((s.wave-1)/2):112;
    Object.assign(flag,{x,z:112,holder:capture?1:0,side:capture?0:1,prog:0});
    s.task=capture?'Capture':'Defend';
    s.objective=capture?'Capture the flag for 6s':'Keep Red from holding the flag for 10s';
    duration=capture?85:42;
    rallyAt=7; alliedAt=surrounded?12:Infinity;
    s.remaining=duration; s.progress=pressure=0;
    if(fort){
      sources=fort.schedule();
      duration=s.remaining=capture?100:58;
      if(east){
        s.relay={x:172,z:(s.wave+s.seed)%2?94:130,time:0,used:false};
        if(attack && s.wave>1) base=s.wave<4?[[138,112],[184,60],[184,164]][s.start]:[166,112];
        if(!attack && s.line) base=[flag.x+5,112];
        s.task=(capture?'Take ':'Hold ')+s.sector;
      } else if(attack && s.wave>1) base=s.wave<4?op.bases[s.start].map(v=>(v+112)/2):[112,112];
      s.objective=briefing();
      return;
    }
    if(attack && s.wave>1) base=[x-(capture?46:18),112];
    const angle=surrounded?(s.wave-1)*Math.PI/2:0;
    const n=surrounded?Math.min(4,1+s.wave):attack?1:2;
    sources=Array.from({length:n},(_,i)=>{
      const a=angle+(surrounded?i*Math.PI/2:n===1?0:i?.42:-.42);
      const d=capture?21:44;
      return [x+d*Math.cos(a),112+d*Math.sin(a)];
    });
  }
  function enemies(){
    const count=(capture?4+s.wave:5+s.wave)*scale;
    for(let i=0;i<count;i++){
      const post=fort && attack && s.wave===1 && fort.opening(i);
      if(post && canStand('rifle',1,...post)){add(1,'rifle',post);continue;}
      const type=i===count-1 && s.wave===5?'tank':fort?fort.composition(i):i%7===5?'rocket':i%9===6?'engineer':'rifle';
      add(1,type,sources[i%sources.length]);
    }
  }
  function deploy(i){
    if(!s.setup || !op.bases[i]) return;
    if(east) s.line=0;
    clearUnits(); G.placements=[]; s.start=i; base=op.bases[i];
    schedule();
    for(let j=0;j<10*scale;j++){
      const post=fort && !attack && fort.opening(j);
      add(0,j%10===8?'rocket':j%10===9?'engineer':'rifle',post||base);
    }
    if(fort){
      add(0,'arty',attack?base:east?[176,117]:[112,116]);
      add(1,'arty',attack?(east?[193,112]:[121,112]):sources[0]);
    }
    enemies(); counts();
    if(east){
      Object.assign(cam,{gx:attack?(base[0]+flag.x)/2:157,gz:attack?(base[1]+flag.z)/2:112,
        gyaw:-1.35,gpitch:.93,gdist:innerWidth<innerHeight?235:177});
      return;
    }
    Object.assign(cam,{gx:fort?(attack?(base[0]+112)/2:112):attack?67:112,gz:fort && attack?(base[1]+112)/2:112,gdist:innerWidth<innerHeight?204:146});
  }
  function allies(n,from){
    const origin=from || (east?base:[flag.x-23,flag.z+(s.wave%2?20:-20)]);
    for(let j=0;j<n;j++){
      const p=add(0,'rifle',origin);
      if(!p) continue;
      p.ally=true;
      for(const u of units) if(u.grp===p.grp) u.ally=true;
      direct(p,j);
    }
  }
  function direct(p,i){
    const a=i*2.39996;
    p.route=[point(flag.x+Math.round(3*Math.cos(a)),flag.z+Math.round(3*Math.sin(a)))];
    if(reorder(p,units)==='ok'){
      const plan=plans.get(p.grp);
      plan.keep=true; automated.set(p.grp,plan);
    }
  }
  // Reassign a small reserve if nobody is reaching a flag. Never take over a user order.
  function rally(team){
    const choices=[];
    for(const p of G.placements){
      const plan=plans.get(p.grp);
      if(p.type==='arty' || p.guard || p.team!==team || !plan || plan!==automated.get(p.grp) || plan.occ>=0 ||
         plan.breach || plan.explicitHold || p.pending || !plan.leader?.alive) continue;
      const u=plan.leader, d=Math.hypot(u.x-flag.x,u.z-flag.z);
      if(d>7 && !u.slot && !u.slotQ && !u.pinned && plan.mode!=='move') choices.push({p,d});
    }
    choices.sort((a,b)=>a.d-b.d);
    choices.slice(0,2).forEach(({p},i)=>direct(p,i+s.wave));
  }
  function orders(){
    let rank=[0,0];
    const leaders=new Map();
    for(const u of units) if(u.alive && !leaders.has(u.grp)) leaders.set(u.grp,u);
    for(const p of G.placements){
      const old=plans.get(p.grp);
      if(old?.explicitHold || old?.attack!=null || old?.occ>=0 || old?.breach || p.pending) continue;
      const u=leaders.get(p.grp);
      if(!u || u.slot || u.slotQ) continue;
      // Preserve player destinations still in progress. Spread arrivals in staggered rings.
      if(!p.team && old?.forced && old.mode==='move' && old!==automated.get(p.grp)) continue;
      if(fort && p.type==='arty'){
        if(!old){
          p.route=[[u.x,u.z]];
          if(reorder(p,units)==='ok') plans.get(p.grp).keep=true;
        }
        continue;
      }
      const i=rank[p.team]++, a=2.39996*i, r=Math.min(17,1.75*Math.sqrt(i));
      p.x=u.x; p.z=u.z;
      p.guard=fort?.role(p,i)==='guard'?fort.seat():null;
      p.route=[p.guard || point(flag.x+Math.round(Math.cos(a)*r),flag.z+Math.round(Math.sin(a)*r))];
      p.occ=-1; p.smoke=[]; delete p.gid; delete p.rank;
      if(reorder(p,units)==='ok'){
        const plan=plans.get(p.grp); automated.set(p.grp,plan);
        plan.keep=!!p.guard || i<4 || !!p.ally; plan.forced=!!p.guard || i<5 || !!p.team && i%3!==2;
        plan.regroup=2+(i%4)*.35;
      }
    }
    hotspot(flag.x,flag.z,4);
  }
  function counts(){
    s.alive=alive(0);s.enemy=alive(1);
    s.allies=units.reduce((n,u)=>n+(u.ally && u.alive?1:0),0);
  }
  function pick(id){
    if(!s.cards?.some(c=>c.id===id)) return false;
    s.cards=null; s.history.push(id); s.wave++; schedule();
    // Survivors and all damage to the board carry over.
    const reserves=Math.max(3*scale,Math.min(7*scale,Math.ceil((70*scale-s.alive)/6)));
    for(let i=0;i<reserves;i++) add(0,i%6===5?'rocket':'rifle',base);
    if(id==='ally') allies(3);
    else if(id==='revive') {
      for(const p of lost.slice(-2)) if(add(0,p.type,base)) spent.add(p.grp);
    } else if(id==='medic'||id==='shield'){
      for(const u of units) if(!u.team && u.alive && u.kind==='inf')
        u.hp=id==='shield'?u.hp+30:Math.max(u.hp,u.T.hp);
    } else if(id==='air') strike={delay:5,index:0};
    else for(let i=0;i<(['engineer','rifle'].includes(id)?2:1);i++) add(0,id,base);
    if(fort && s.wave===4){
      add(1,'arty',sources[0]);
      add(0,'arty',base);
    }
    enemies(); orders(); counts();
    if(attack && capture && !cam.director) Object.assign(cam,{gx:flag.x-(fort?0:10),gz:flag.z});
    return true;
  }
  function step(dt){
    if(s.cards || dt<=0) return null;
    s.remaining=Math.max(0,s.remaining-dt);
    if(strike && (strike.delay-=dt)<=0){
      const line=units.filter(u=>u.alive && u.team && G.placements.find(p=>p.grp===u.grp)?.arrival===s.wave);
      const target=line[Math.floor(line.length*(strike.index+1)/4)];
      if(target) blast(target.x,groundAt(target.x,target.z)+.35,target.z,WPN.arty,0,null);
      if(++strike.index===3) strike=null; else strike.delay=.38;
    }
    counts();
    if(!s.alive) return 1;
    if((alliedAt-=dt)<=0){ allies(scale); alliedAt=Infinity; }
    if((rallyAt-=dt)<=0){
      if(fort){
        const guards=G.placements.filter(p=>p.guard && plans.get(p.grp)===automated.get(p.grp) && plans.has(p.grp));
        if(guards.length) fort.refresh();
        for(const p of guards){
          const plan=plans.get(p.grp);
          if(plan.explicitHold || plan.attack!=null || !plan.leader?.alive) continue;
          if(pressure>2 || !fort.mark(p.guard)){
            p.guard=null; direct(p,p.grp%5);
          }
        }
      }
      if(capture || pressure>0) rally(0);
      if(!capture || pressure>0) rally(1);
      rallyAt=6;
    }
    // One relief column per wave. Allies cannot summon their own replacements.
    const relay=s.relay;
    if(relay && !relay.used){
      let friendly=false, contested=false;
      for(const u of units){
        if(!u.alive || u.ally || (u.x-relay.x)**2+(u.z-relay.z)**2>25) continue;
        if(u.team) contested=true; else friendly=true;
      }
      relay.time=friendly && !contested?relay.time+dt:0;
      if(relay.time>=5){
        relay.used=true;
        allies(2*scale,[relay.x,relay.z]);
      }
    }
    let edge=0;
    for(const u of units) if(u.alive && (u.x-flag.x)**2+(u.z-flag.z)**2<36) edge+=u.team?-1:1;
    const gaining=capture?edge>0:edge<0;
    pressure=Math.max(0,pressure+dt*(gaining?1:-.65));
    flag.prog=Math.min(1,pressure/(capture?6:10));
    if(pressure>0) flag.holder=-1; else flag.holder=capture?1:0;
    s.progress=capture?flag.prog:1-s.remaining/duration;
    s.objective=strike?'Air strike in '+Math.ceil(strike.delay)+'s':capture?(pressure>0?'Capturing in '+Math.ceil(6-pressure)+'s':'Capture the flag for 6s'):pressure>0?'Losing flag in '+Math.ceil(10-pressure)+'s':'Defend the flag';
    if(fort && !strike && !pressure) s.objective=briefing();
    if(!capture && pressure>=10){
      if(!east || attack || s.line>=2) return 1;
      // The same wave continues. Survivors, player orders, damage and the
      // remaining clock carry across. No free draft for conceding a line.
      s.line++; pressure=0;
      fort.schedule();
      base=[flag.x+5,112];
      flag.prog=0; flag.holder=0;
      s.task='Hold '+s.sector;
      s.objective=briefing();
      orders();
      if(!cam.director) Object.assign(cam,{gx:flag.x,gz:flag.z});
    }
    if(capture && !s.remaining && pressure<6 && s.enemy) return 1;
    if(s.enemy && (capture?pressure<6:s.remaining>0)) return null;
    if(s.wave===s.total){flag.holder=0;return 0;}
    strike=null;
    const living=new Set(units.filter(u=>u.alive).map(u=>u.grp));
    lost=G.placements.filter(p=>!p.team && !p.ally && TYPES[p.type].kind==='inf' && !living.has(p.grp) && !spent.has(p.grp));
    flag.holder=0; flag.prog=1;
    s.cards=deal(lost.length,units.some(u=>!u.team && u.alive && u.kind==='inf' && u.hp<u.T.hp));
    return null;
  }
  return {map:op.map,state:s,deploy,pick,step,start(){s.setup=false;orders();}};
}
