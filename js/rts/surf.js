// Beachhead only. A single narrow sheet rides above the painted seabed.
// The distant ocean stays inexpensive, and there are no particles or physics bodies.
import * as THREE from 'three';
import { scene } from '../render.js';
import { STEEL, hash3 } from '../constants.js';
import { W, idx } from '../world.js';
import { cond } from './conditions.js';

let surf, nextSurvey;
const light = [1, .74, .32, .82];

function makeSurf() {
  // Mipmapped noise breaks long crests into patches of foam. Avoiding Math.random
  // here keeps the combat simulation identical when the effect is disabled.
  const data = new Uint8Array(128*128);
  for (let i=0; i<data.length; i++) data[i] = 255 * hash3(i, 5, 11);
  const grain = new THREE.DataTexture(data,128,128,THREE.RedFormat);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.magFilter = THREE.LinearFilter;
  grain.generateMipmaps = true;
  grain.minFilter = THREE.LinearMipmapLinearFilter;
  grain.needsUpdate = true;
  const material = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false,
    uniforms:{time:{value:0},grain:{value:grain},light:{value:1},boats:{value:new Float32Array(12)}},
    vertexShader:`
      uniform float time;
      varying vec2 p;
      varying float swell;
      void main(){
        p=position.xz;
        float phi=p.x*1.55+sin(p.y*.24+.7*time)*.68-2.2*time;
        swell=.5+.34*sin(phi)+.16*sin(p.x*2.1-p.y*.76-time*2.9);
        vec3 v=position;
        v.y=.052+(.07+.12*(1.-smoothstep(-9.,1.,p.x)))*swell;
        gl_Position=projectionMatrix*viewMatrix*vec4(v,1.);
      }`,
    fragmentShader:`
      uniform sampler2D grain;
      uniform float time,light,boats[12];
      varying vec2 p;
      varying float swell;
      void main(){
        float x=p.x,z=p.y;
        float n=texture2D(grain,(p-vec2(time,.22*time))*vec2(.024,.009)).r;
        float chop=texture2D(grain,(p+vec2(-time*.38,time*.19))*.008).r;
        float surf=6.+sin(.17*z)+.5*sin(.55*z);
        float reach=surf+.26+.57*sin(1.7*time+sin(z*.31))+.34*(chop-.5);
        float depth=reach-x;
        float aa=clamp(fwidth(depth),.04,.7);
        float alpha=smoothstep(-aa,aa,depth)*smoothstep(-44.,-26.,x);
        alpha*=smoothstep(0.,5.,min(z,160.-z));
        float shoal=1.-smoothstep(.5,15.,depth+1.8*chop);
        vec3 water=mix(vec3(.009,.099,.145),vec3(.058,.382,.355),shoal);
        water*=.69+.44*swell+.24*n;
        float glint=smoothstep(1.37,1.58,n+swell);
        water+=glint*vec3(.24,.37,.34);
        float line=abs(depth-.3-.44*n);
        float wash=1.-smoothstep(.07,.37+aa,line);
        float breakage=smoothstep(.86,1.37,swell+.58*n+.26*chop);
        float foam=max(wash,.76*breakage*(.16+.84*shoal));

        // Wave fronts divide around each grounded hull, leaving a narrow,
        // sparkling seam at the waterline. Surveyed hulls fade as they break up.
        int i=int(clamp(floor((z-8.)/12.),0.,11.));
        float side=abs(z-(14.1+12.*float(i)));
        float hull=length(max(vec2(abs(x-3.8)-3.4,side-1.5),vec2(0.)));
        float spray=(1.-smoothstep(.06,.24+.5*swell,hull))*boats[i];
        foam=max(foam,spray*(.36+.46*n+.18*swell));
        vec3 col=mix(water,vec3(.78,.92,.88),foam)*light;
        gl_FragColor=vec4(col,alpha*(.66+.29*shoal+.05*foam));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const geometry = new THREE.PlaneGeometry(54,160,54,160).rotateX(-Math.PI/2).translate(-17,0,80);
  const mesh = new THREE.Mesh(geometry,material);
  mesh.name='Beachhead surf';
  scene.add(mesh);
  return mesh;
}

export function setSurf(active) {
  if (!active) {
    if (surf) {
      scene.remove(surf);
      surf.geometry.dispose();
      surf.material.uniforms.grain.value.dispose();
      surf.material.dispose();
      surf=null;
    }
    return;
  }
  surf ||= makeSurf();
  nextSurvey=0;
  drawSurf(0);
}

export function drawSurf(seconds) {
  if (!surf) return;
  const u=surf.material.uniforms;
  u.time.value=seconds;
  u.light.value=light[cond.i];
  if (seconds<nextSurvey) return;
  nextSurvey=seconds+.5;
  // Match the twelve craft in map.js. Six samples per craft, twice a second.
  for(let i=0; i<12; i++) {
    const z=70+i*60;
    let steel=0;
    for(let x=3;x<=23;x+=10) {
      if (W.mat[idx(x,1,z-7)]===STEEL) steel++;
      if (W.mat[idx(x,1,z+7)]===STEEL) steel++;
    }
    u.boats.value[i]=steel/6;
  }
}
