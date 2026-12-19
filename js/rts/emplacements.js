// Fixed roof units share the battle's ordinary targeting, audio and damage systems.
// Geometry is cached across rematches. Each placement owns only its animation nodes.
import * as THREE from 'three';
import { VS, CONC, BRICK, STEEL } from '../constants.js';
import { VOXM, voxGeo } from '../fx.js';
import { idx, W } from '../world.js';
import { TEAMS, TYPES } from './config.js';
import { soldierGeo, legGeo } from './models.js';

export const DECK = 3.2;
export const GARRISON = { ...TYPES.tank, name: 'Bunker turret', short: 'Turret', hp: 760,
  r: 1.38, speed: 0, range: 34, sight: 37, blurb: 'Fixed to the bunker roof.' };

const geometry = [];
function parts(team) {
  const p = TEAMS[team].pal;
  const palette = [0x252d35, 0x6a7477, 0x414c53, p.body, p.accent, 0x161b22, 0xb3aa8d, p.uni];
  const model = rows => voxGeo(.1, palette, rows, 0, 0, 0);
  return {
    dais: model([
      [-13,0,-8,26,2,16,3], [-9,0,-12,18,2,24,3], [-11,0,-10,22,2,20,3],
      [-10,2,-7,20,1,14,1], [-7,2,-10,14,1,20,1], [-5,3,-5,10,4,10,2],
      [-11,2,-7,1,1,2,7,1], [-11,2,5,1,1,2,7,1],
    ]),
    canopy: model([
      [-9,7,-5,18,4,12,4], [-8,11,-4,16,3,10,4],
      [-6,14,-3,12,2,8,8], [-5,16,-2,10,1,6,3],
      [-10,8,1,2,5,7,1,1], [-9,12,2,2,2,6,4,1],
      [-10,9,3,2,1,4,5,1], [-8,8,-7,16,3,2,3],
      [-4,9,5,8,6,3,3], [-3,10,8,6,4,1,1],
      [-6,13,6,2,1,1,5,1], [5,13,-4,1,10,1,1], [5,21,-3,1,2,4,8],
      [-3,10,-7,6,1,1,5],
    ]),
    beam: model([
      [-2,-2,0,4,4,7,2], [-1,-1,7,2,2,11,1], [-2,-2,16,4,4,3,3],
      [-1,-1,19,2,2,1,6], [-2,-2,5,4,4,1,5],
    ]),
  };
}

export function makeEmplacement(team) {
  const geo = geometry[team] ??= parts(team);
  const g = new THREE.Group(), turret = new THREE.Group(), pivot = new THREE.Group();
  const barrel = new THREE.Mesh(geo.beam, VOXM);
  g.name = 'Bunker turret';
  g.add(new THREE.Mesh(geo.dais, VOXM), turret);
  turret.add(new THREE.Mesh(geo.canopy, VOXM), pivot);
  pivot.position.set(0,1.2,.8); pivot.add(barrel);
  const crew = [-1,1].map(side=>{
    const c = new THREE.Group();
    c.add(new THREE.Mesh(soldierGeo(team,'rifle',false), VOXM));
    for (const foot of [-1,1]) {
      const leg = new THREE.Mesh(legGeo(team), VOXM);
      leg.position.set(foot*.1,.7,0); c.add(leg);
    }
    c.position.set(side*.88,.18,-.73);
    c.rotation.y = -side*.56;
    turret.add(c);
    return c;
  });
  g.traverse(m=>{ if (m.isMesh) m.castShadow = m.receiveShadow = true; });
  return {g,turret,pivot,barrel,crew};
}

export function poseEmplacement(u,clock) {
  const {g,turret,pivot,barrel,crew} = u.model;
  g.position.set(u.x,u.y,u.z);
  g.rotation.y = u.h;
  turret.rotation.y = u.aim-u.h;
  pivot.rotation.x = -u.pitch;
  barrel.position.z = -.17*u.recoil;
  for (let i=0;i<crew.length;i++) {
    const c = crew[i], bob = .025*Math.sin(clock*4+i*2);
    c.position.y = .18+bob-.15*u.recoil;
    c.rotation.x = .13+bob-.2*u.recoil;
  }
}

// Sample actual roof voxels so a torn-off deck cannot leave its unit in midair.
export function deckIntact(u) {
  const ix = Math.round(u.x/VS), iz = Math.round(u.z/VS), iy = Math.round(DECK/VS)-1;
  let n = 0;
  for (const x of [-4,0,4]) for (const z of [-4,0,4]) {
    const m = W.mat[idx(ix+x,iy,iz+z)];
    if (m === CONC || m === STEEL || m === BRICK) n++;
  }
  return n >= 4;
}
