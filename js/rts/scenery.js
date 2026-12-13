// Frontlines weather and contact shading. The simulation never reads this data.
import * as THREE from 'three';
import { scene } from '../render.js';
import { hash3 } from '../constants.js';
import { MAP_M, NC } from './config.js';
import { terrainMesh } from './terrain.js';
import { nav, walk, doorOpen } from './nav.js';
import { cond } from './conditions.js';

const clock = {value:0}, sunlight = {value:1}, drift = {value:0};
let weather, shade, board, revision = -1, nextSurvey = 0;

function field(n) {
  const texture = new THREE.DataTexture(new Uint8Array(n*n),n,n,THREE.RedFormat);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function lightGround() {
  // Two small, single-channel textures. The clouds drift over the actual
  // crater mesh, so there's no second plane to clip through the hills.
  const clouds = field(16);
  clouds.wrapS = clouds.wrapT = THREE.RepeatWrapping;
  for (let i=0;i<256;i++) clouds.image.data[i] = hash3(i,91,4)*255;
  shade = field(NC);
  const material = terrainMesh().material;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      vfCloud:{value:clouds}, vfShade:{value:shade}, vfTime:clock, vfLight:sunlight, vfWind:drift
    });
    shader.vertexShader = 'varying vec2 vfGround;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvfGround=position.xz;');
    shader.fragmentShader = `
      varying vec2 vfGround;
      uniform sampler2D vfCloud, vfShade;
      uniform float vfTime, vfLight, vfWind;
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 wind = vec2(.86,.39)*vfTime;
      vec2 uvField = (vfGround-wind)/450.0+vec2(vfWind);
      float bank = texture2D(vfCloud,uvField).r*.7 +
                   texture2D(vfCloud,uvField*2.87).r*.3;
      float dim = vfLight*smoothstep(.36,.79,bank);
      float ao = texture2D(vfShade,vfGround/${MAP_M.toFixed(1)}).r;
      diffuseColor.rgb *= (1.0-ao*.52)*(vec3(1.04,1.025,1.)-dim*vec3(.29,.23,.13));
    `);
  };
  material.needsUpdate = true;
}

// Blur obstacles into a soft grounding shadow, including freshly collapsed walls.
function contacts() {
  const pixels = shade.image.data;
  for (let z=0,k=0;z<NC;z++) for (let x=0;x<NC;x++,k++) {
    const l=x ? -1:0, r=x<NC-1 ? 1:0, a=z ? -NC:0, b=z<NC-1 ? NC:0;
    const open=4*walk[k]+2*(walk[k+l]+walk[k+r]+walk[k+a]+walk[k+b])+
      walk[k+l+a]+walk[k+r+a]+walk[k+l+b]+walk[k+r+b];
    pixels[k]=Math.min(255,(16-open)*(doorOpen[k]?9:24));
  }
  shade.needsUpdate=true;
  revision=nav.ver;
}

function makeMotes() {
  const g=new THREE.BufferGeometry(), seeds=new Float32Array(1536*3);
  for (let i=0;i<seeds.length;i++) seeds[i]=hash3(i,8,451);
  g.setAttribute('position',new THREE.BufferAttribute(seeds,3));
  const material=new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    uniforms:{vfTime:clock,vfLight:sunlight},
    vertexShader:`
      uniform float vfTime;
      varying float glow;
      void main(){
        float phase = position.y*57.0+vfTime*.75;
        vec2 field = fract(position.xz+vec2(.86,.39)*vfTime/${MAP_M.toFixed(1)});
        vec3 p=vec3(field.x*${MAP_M.toFixed(1)}, .9+position.y*6.+.65*sin(phase), field.y*${MAP_M.toFixed(1)});
        vec4 view=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp(90./max(1.,-view.z),1.,4.);
        glow=(.55+.45*cos(phase*1.7))*(1.-smoothstep(23.,86.,-view.z));
      }`,
    fragmentShader:`
      uniform float vfLight;
      varying float glow;
      void main(){
        float halo=1.-smoothstep(.1,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(1.,.85,.48,glow*halo*(.6-.28*vfLight));
      }`
  });
  const motes=new THREE.Points(g,material);
  motes.name='Frontlines drifting pollen';
  motes.frustumCulled=false;
  scene.add(motes);
  return motes;
}

export function drawScenery(timeSeconds,mapIndex) {
  if (!weather) { lightGround(); weather=makeMotes(); }
  const restart=mapIndex!==board || timeSeconds<clock.value;
  board=mapIndex;
  clock.value=timeSeconds;
  drift.value=mapIndex*.21;
  sunlight.value=cond.i===0 ? 1 : cond.i===1 ? .7 : .14;
  if (restart || (revision!==nav.ver && timeSeconds>=nextSurvey)) {
    contacts();
    nextSurvey=timeSeconds+.4;
  }
}
