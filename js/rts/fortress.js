// Crownfall uses the same elevation grid for the voxel builder and the navigation reader.
// The grid describes the original deck. Navigation verifies the remaining support after damage.
import { CONC, BRICK, STEEL, WOOD, hash3 } from '../constants.js';

export let fortressActive = false;
let sunspire=false;
export function setFortress(active, east=false) { fortressActive=active; sunspire=east; }
const eastDeck=new Uint8Array(80*96), eastSpan=new Uint8Array(80*96);
const eastIndex=(x,z)=>x>=144 && x<224 && z>=64 && z<160?(z-64)*80+x-144:-1;
const deck = new Uint8Array(56*64);
export function deckHeight(cx,cz) {
  if(sunspire) return eastDeck[eastIndex(cx,cz)] || 0;
  if (!fortressActive || cx<84 || cx>=140 || cz<80 || cz>=144) return 0;
  return deck[(cz-80)*56+cx-84];
}

// Four sides, each with a clear gate and one stair flight on each side.
// Coordinates in each side's own frame are distance inwards and distance along.
const sides = [
  {x:420,z:400,a:1,b:0,end:64,stair:14},
  {x:699,z:400,a:-1,b:0,end:64,stair:14},
  {x:420,z:400,a:0,b:1,end:56,stair:20},
  {x:420,z:719,a:0,b:-1,end:56,stair:20},
];
const eastSides=[
  {x:720,z:320,a:1,b:0,end:96,stair:22},
  {x:720,z:320,a:0,b:1,end:80,stair:23},
  {x:720,z:799,a:0,b:-1,end:80,stair:23}
];
// Leave a three-metre landing between intersecting stair flights.
function tread(d,a){
  return d<4?30:28-2*(d-4)-(a && d>=9?1:0)-(a && d>=13?1:0);
}
function wings({end,stair},fn) {
  fn(6,end/2-4,stair);
  fn(end/2+4,end-6,end-stair-4);
}
for (const side of [...sides,...eastSides]) {
  const {x,z,a,b}=side;
  const east=eastSides.includes(side);
  if(east) for(let u=side.end/2-4;u<side.end/2+4;u++) for(let d=0;d<4;d++){
    const cx=x/5+a*d+Math.abs(b)*u, cz=Math.floor(z/5)+b*d+Math.abs(a)*u;
    eastSpan[eastIndex(cx,cz)]=30;
  }
  wings(side,(lo,hi,s)=>{
    for(let u=lo;u<hi;u++) {
      const stairs=u>=s && u<s+4;
      for(let d=0;d<(stairs?(a?17:18):4);d++){
        const cx=Math.floor(x/5)+a*d+Math.abs(b)*u, cz=Math.floor(z/5)+b*d+Math.abs(a)*u;
        if(east) eastDeck[eastIndex(cx,cz)]=tread(d,a);
        else deck[(cz-80)*56+cx-84]=tread(d,a);
      }
    }
  });
}

// The gate road continues under a destructible span between the two wings.
export function spanHeight(cx,cz) {
  if (!fortressActive) return 0;
  if(sunspire) return eastSpan[eastIndex(cx,cz)] || 0;
  const westEast=cz>=108 && cz<116 && (cx>=84 && cx<88 || cx>=136 && cx<140);
  const northSouth=cx>=108 && cx<116 && (cz>=80 && cz<84 || cz>=140 && cz<144);
  return westEast || northSouth ? 30 : 0;
}

const stones=[0x848895,0x9c9ca3,0x99958e,0x80838b,0xa7a6a2];
const slate=0x444955, ivory=0xe0ceac, gold=0xffb53e, cloth=0x8a1939;
function masonry(u,y,seed){
  if(y<3 || y===23) return slate;
  if(y===3 || y===24 || y===29) return ivory;
  return stones[Math.floor(hash3((u+(y&2))>>2,y>>1,seed)*stones.length)];
}

function curtain(pv,side) {
  const {x,z,a,b,end}=side;
  const put=(d,y,u,m,c)=>pv(x+a*d+Math.abs(b)*u,y,z+b*d+Math.abs(a)*u,m,c);
  // Recessed arch ribs, pale voussoirs and a gold keystone over each road.
  for(let i=0;i<40;i++){
    const u=end*2.5-20+i, r=Math.abs(i-19.5)/20;
    const arch=25-Math.round(10*(1-Math.sqrt(1-r*r)));
    for(let d=0;d<20;d++){
      const rim=d<2 || d>=18;
      for(let y=rim?arch:27;y<30;y++){
        const trim=rim && y<=arch+1;
        put(d,y,u,CONC,trim?(r<.12?gold:ivory):y===29?((u%5 && d%6)?0xa88965:0x70665b):masonry(u,y,x+z));
      }
      if(d<2){
        const top=u%10<5?36:32;
        for(let y=30;y<top;y++) put(d,y,u,BRICK,y===top-1?ivory:masonry(u,y,z));
      }
    }
  }
  wings(side,(lo,hi,s)=>{
    for(let u=lo*5;u<hi*5;u++){
      const edge=Math.min(u-lo*5,hi*5-1-u);
      for(let d=0;d<20;d++){
        // Hollow bays leave every exposed surface and transverse support destructible.
        const pier=d<2 || d>=18 || edge<2 || u%12===0;
        for(let y=0;y<30;y++) {
          if(!pier && y>0 && y<28) continue;
          const c=y===29 && d>1 && d<18 ? ((u%5===0 || d%6===0)?0x70665b:0xa88965) : masonry(u,y,x+z);
          put(d,y,u,y<4 || y>=28 || edge<2?CONC:BRICK,c);
        }
        if(d<2){
          const h=edge<3 ? 39 : (u%10<5 ? 36 : 32);
          for(let y=30;y<h;y++) put(d,y,u,BRICK,y===h-1?ivory:masonry(u,y,z));
        }
      }
      if(u>=s*5 && u<(s+4)*5){
        for(let d=20;d<(a?85:90);d++){
          const h=tread(Math.floor(d/5),a);
          for(let y=0;y<h;y++){
            const lip=y===h-1 && d%5===4, border=(u===s*5 || u===s*5+19);
            put(d,y,u,BRICK,lip?ivory:border?slate:y===h-1?0xac957c:masonry(u,y,x));
          }
        }
      }
      // Fluted gateposts and the hanging colors over each entrance.
      const offset=Math.abs(u+.5-end*2.5)-20;
      if(offset<10){
        for(let d=-3;d<0;d++) for(let y=0;y<38;y++) put(d,y,u,CONC,y>35||y===28?ivory:masonry(u,y,z));
        if(offset>1 && offset<9) for(let y=10+Math.abs(offset-5);y<30;y++){
          const trim=offset<2 || offset>8 || y>27 || Math.abs(offset-5)+Math.abs(y-21)<3;
          put(-4,Math.floor(y),u,WOOD,trim?gold:cloth);
        }
      }
    }
  });
}

function bastion(pv,cx,cz,roofed){
  const r=roofed?13:20, cap=roofed?35:41;
  const put=(x,y,z,m,c)=>pv(cx+x,y,cz+z,m,c);
  for(let x=-r;x<r;x++) for(let z=-r;z<r;z++){
    const a=Math.abs(x+.5), b=Math.abs(z+.5), d=Math.max(a,b), u=Math.min(a,b);
    if(a+b>2*r-5) continue;
    const rim=d>r-2 || a+b>=2*r-7;
    for(let y=0;y<cap;y++){
      if(!rim && y<cap-2 && x!==0 && z!==0) continue;
      const slit=u<1.5 && ((y>=10&&y<17)||(y>=28&&y<34));
      const band=y===cap-1 || y===cap-5 || y===6;
      put(x,y,z,CONC,band?ivory:slit?0x201e24:masonry(x+z,y,cx));
    }
    if(roofed){
      const y=cap+Math.floor((r-d)*1.2);
      for(let k=x===0 || z===0 ? cap : Math.max(cap,y-2);k<=y;k++) put(x,k,z,BRICK,d>r-1 || a===b ? 0x70333a : 0xb44a3c);
    } else if(rim){
      const h=cap+(u%8<4 || d+u>=2*r-7?6:2);
      for(let y=cap;y<h;y++) put(x,y,z,BRICK,y===h-1?ivory:masonry(x+z,y,cz));
    }
  }
  if(roofed) return;
  for(let y=cap;y<=53;y++) put(0,y,0,STEEL,slate);
  for(let k=-8;k<=8;k++){
    const y0=46+Math.floor(Math.abs(k)*.42);
    for(let y=y0;y<=53;y++) put(k,y,0,STEEL,y===y0 || y===53 || Math.abs(k)+Math.abs(y-50)<3 ? gold:cloth);
  }
}

export function buildCitadel(pv){
  for(const side of sides) curtain(pv,side);
  for(const x of [430,690]) for(const z of [410,710]) bastion(pv,x,z,false);
  // Paired red-roofed lodges frame the courtyard without covering the flag.
  for(const z of [515,605]) bastion(pv,625,z,true);
}

// Sunspire's open eastern back runs into the board boundary. Paired lodges
// flank the final standard. Each rib connects to the base.
export function buildSunspire(pv){
  const copper=0x317c78;
  const stone=(x,y,z,m,c)=>pv(x,y,z,m,c===cloth?0x16665e:c===0xa88965?0xb5986d:c);
  for(const side of eastSides) curtain(stone,side);
  for(const x of [730,1109]) for(const z of [330,790]) bastion(stone,x,z,false);
  for(const z of [478,642]){
    bastion(stone,1040,z,true);
    bastion(stone,1080,z,true);
    for(let x=1050;x<=1070;x++) for(let y=0;y<26;y++) for(let d=-4;d<=4;d++)
      if(y>21 || x<1055 || x>1065) stone(x,y,z+d,CONC,y>24?gold:ivory);
  }
  // The beacon has a striped octagonal drum, amber galleries and a stepped cap.
  for(let x=-20;x<=20;x++) for(let z=-20;z<=20;z++){
    const r=Math.max(Math.abs(x),Math.abs(z),Math.floor((Math.abs(x)+Math.abs(z))*.71));
    if(r>20) continue;
    for(let y=0;y<=53;y++){
      const radius=y<6?20:y<30?17:y<34?20:y<43?14:Math.max(2,19-(y-43)*2);
      if(r>radius || r<radius-2 && x && z && ![5,29,33,42,43].includes(y)) continue;
      const band=[5,12,29,33,42,43,52,53].includes(y);
      const c=band?gold:y>43?copper:y>=34?(x%6 && z%6?0xffc455:slate):r===17 && y>14 && y<26 && (Math.abs(x)<2 || Math.abs(z)<2)?0x233342:ivory;
      pv(1080+x,y,560+z,CONC,c);
    }
  }
}
