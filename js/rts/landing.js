// Breakwater is attached to the editable coastal preset, not to every game on the map.
import * as THREE from 'three';
import { scene } from '../render.js';
import { cam } from './camera.js';
import { heightAt } from './terrain.js';
import { sites } from './sites.js';

const names = ['Quarry','Causeway','Orchard'];
const LIMIT = 240, HOLD = 40;
export const landing = { points:[], hold:0, remaining:LIMIT, secured:0, disabled:0, focus:-1 };
const panel = document.getElementById('landing');
const sectors = [...panel.querySelectorAll('button[data-sector]')];
const brief = document.getElementById('landBrief'), clock = document.getElementById('landTime');
let arrows, lastDraw = -1;
function focus(i) {
  const p = landing.points[i];
  if (!p) return;
  cam.director = false;
  if (landing.focus === i) {
    landing.focus = -1;
    Object.assign(cam,{gx:68,gz:80,gdist:innerWidth<innerHeight?296:222,gpitch:.83,gyaw:innerWidth<innerHeight?-Math.PI/2:-.22});
  } else {
    landing.focus = i;
    Object.assign(cam,{gx:48,gz:p.z,gdist:innerWidth<innerHeight?64:51,gpitch:.68,gyaw:-1.09});
  }
  sectors.forEach((b,k)=>b.setAttribute('aria-pressed',String(landing.focus===k)));
}
sectors.forEach((b,i)=>b.onclick=()=>{focus(i);b.blur();});
function guide() {
  // Raised chevrons through each pass, in a single draw call.
  if (!arrows) {
    const shape = new THREE.Shape();
    shape.moveTo(-.9,-1.35); shape.lineTo(.25,0); shape.lineTo(-.9,1.35);
    shape.lineTo(-.36,1.35); shape.lineTo(.81,0); shape.lineTo(-.36,-1.35);
    const geo = new THREE.ShapeGeometry(shape); geo.rotateX(-Math.PI/2);
    arrows = new THREE.InstancedMesh(geo,new THREE.MeshBasicMaterial({color:0xffedaf,side:THREE.DoubleSide,transparent:true,depthWrite:false}),18);
    arrows.frustumCulled=false; scene.add(arrows);
  }
  const m = new THREE.Matrix4();
  let n = 0;
  for (const p of landing.points) for (let x=34;x<=54;x+=4)
    arrows.setMatrixAt(n++,m.makeTranslation(x,heightAt(x,p.z)+.09,p.z));
  arrows.instanceMatrix.needsUpdate = true;
}
export function resetLanding(placements=[]) {
  landing.points.length=0;
  landing.hold=0; landing.remaining=LIMIT; landing.secured=landing.disabled=0;
  landing.focus=-1; lastDraw=-1;
  if (arrows) arrows.visible=false;
  panel.hidden=true;
  const mounts=placements.filter(p=>p.mount!=null && sites[p.mount]?.kind==='bunker').sort((a,b)=>a.z-b.z);
  if (mounts.length!==3) return;
  for (const [i,m] of mounts.entries()) {
    landing.points.push({x:59,z:40*(i+1),holder:1,side:0,prog:0,gun:m.grp,down:false,contested:false});
    sectors[i].setAttribute('aria-pressed','false');
  }
  guide();
  panel.hidden=false;
  drawLanding('setup',0,false);
}

// Local infantry advantage moves a sector meter. Empty sectors retain their progress.
// A destroyed turret speeds capture but isn't required to win.
export function stepLanding(dt, units) {
  if (!landing.points.length || dt<=0) return null;
  landing.remaining=Math.max(0,landing.remaining-dt);
  let secured=0, disabled=0;
  for (const p of landing.points) {
    let blue=0, red=0, live=false;
    for (const u of units) if (u.alive) {
      if (u.grp===p.gun) live=true;
      if (u.kind==='inf' && (u.x-p.x)**2+(u.z-p.z)**2 < 36) u.team ? red++ : blue++;
    }
    p.down=!live;
    if (p.down) disabled++;
    p.contested=!!(blue && red);
    const edge=blue-red;
    if (edge) {
      const speed=Math.min(2,1+(Math.abs(edge)-1)*.2);
      p.prog=THREE.MathUtils.clamp(p.prog + Math.sign(edge)*dt*speed/(edge>0 && p.down ? 5 : 10),0,1);
      if (p.prog>=1-1e-6) p.holder=0;
      if (p.prog<=1e-6) p.holder=1;
    }
    if (p.holder===0) secured++;
  }
  landing.secured=secured; landing.disabled=disabled;
  landing.hold=secured>=2 ? landing.hold+dt : 0;
  return landing.hold>=HOLD-1e-6 ? 0 : landing.remaining<=0 ? 1 : null;
}
export function drawLanding(phase,time,plans) {
  if (!landing.points.length) return;
  panel.hidden=phase==='over';
  arrows.visible=phase==='setup'||phase==='battle'&&(time<9||plans);
  if (arrows.visible) arrows.material.opacity=.68+.19*Math.cos(time*3);
  if (time>=lastDraw && time-lastDraw<.1) return;
  lastDraw=time;
  const left=Math.ceil(landing.remaining);
  clock.textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
  brief.textContent=landing.hold ? 'Hold for '+Math.max(0,Math.ceil(HOLD-landing.hold))+'s' : landing.secured+' / 2 crossings';
  sectors.forEach((b,i)=>{
    const p=landing.points[i], state=p.contested?'Contested':p.holder===0?(p.prog<.999?'Losing':'Secured'):p.prog>0?Math.round(100*p.prog)+'%':p.down?'Open':'Guarded';
    b.style.setProperty('--taken',100*p.prog+'%');
    b.dataset.owner=p.holder;
    b.dataset.down=p.down;
    b.querySelector('small').textContent=state;
    b.title='View '+names[i]+' · '+(p.down?'Turret down':'Turret active')+' · Select again for overview';
  });
}
export function reportLanding(win,wipeout) {
  document.getElementById('endT').textContent=wipeout && win>=0 ? (win===0?'Red eliminated':'Blue eliminated') : win===0?'Beachhead secured':win===1?'The ridge holds':'Both sides lost';
  document.getElementById('endP').textContent='Breakwater · '+landing.secured+' crossings secured · '+landing.disabled+' turrets down';
}
