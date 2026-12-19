// ───────────────────────── navigation: a metre grid read from the voxels, and one flow field per side
// A cell can be walked when most of its columns have at most a knee-high step of rubble and headroom above it.
// The grid is re-read a few rows a frame, and at once around a blast, so units follow the battlefield as it changes.
import { VS } from '../constants.js';
import { fortressActive, deckHeight, spanHeight } from './fortress.js';
import { W } from '../world.js';
import { CELL, NC } from './config.js';
import { heightAt, craterDepth, reliefTop, roughAt, fillAt, dug, grade } from './terrain.js';

export const walk = new Uint8Array(NC * NC);        // 1: a man can stand here
export const hgt = new Float32Array(NC * NC);       // the height he stands at (metres)
export const field = [new Float32Array(NC * NC), new Float32Array(NC * NC)];   // field[t]: distance to the nearest enemy of side t
export const door = new Uint8Array(NC * NC);        // 1: a doorway, walkable only for squads sent into the building (written by sites.js)
export const doorOpen = new Uint8Array(NC * NC);    // 1: a doorway that is open now (re-read with the cell: rubble or a wreck closes it)
export const rough = new Float32Array(NC * NC);      // how churned by shells a cell is, 0 to 1 (slower going, dearer in fields)
export const nav = { ver: 0, deckVer: 0 };                      // ver: bumped whenever a cell turns walkable or not
const STEP = 5, HEAD = 9;                           // climbable step and headroom, in voxels

// Only authored walkways get an elevated floor. The actual voxels decide whether
// a tread still exists after debris settles or the wall is breached.
const MAX_RISE = 3 * VS + .001;
const deck = new Uint8Array(NC * NC);
function supported(cx,cz,level) {
  const {mat,NX,NXZ,yUse} = W;
  if (level>yUse) return false;
  let n=0;
  for (let b=0;b<CELL;b++) for (let a=0;a<CELL;a++) {
    const col=(cz*CELL+b)*NX+cx*CELL+a;
    if (!mat[(level-1)*NXZ+col]) continue;
    let clear=true;
    for (let y=level,end=Math.min(yUse,level+HEAD);y<end;y++) {
      if (mat[y*NXZ+col]) { clear=false; break; }
    }
    if (clear && ++n>=15) return true;
  }
  return false;
}

// Sparse second floor. Cell indices still describe the road. Extra nodes
// only exist at overlaps. Each cached flow field owns its own upper costs.
const plane=NC*NC, upper=new Uint8Array(plane), index=new Uint16Array(plane);
const columns=[], overhead=new WeakMap();
function updateSpan(k,cx,cz){
  const level=spanHeight(cx,cz);
  const next=level && supported(cx,cz,level)?level:0;
  if(next===upper[k]) return;
  if(next && !index[k]) index[k]=columns.push(k);
  upper[k]=next;
  nav.ver++; nav.deckVer++;
}
function onSpan(k,y){return upper[k] && y>upper[k]*VS/2;}
export function costAt(F,k,y){
  return fortressActive && onSpan(k,y) ? overhead.get(F)?.[index[k]] ?? 1e9 : F[k];
}
// A span only joins a neighbour at the same elevation. No edges between
// vertically stacked nodes, even when their horizontal distance is zero.
function spanEdge(k,j,dx,dz){
  const h=upper[k] || deck[k];
  return h && (upper[j] || deck[j])===h && (!dx || !dz ||
    (upper[k+dx] || deck[k+dx])===h && (upper[k+dz*NC] || deck[k+dz*NC])===h);
}

const colBlk = new Uint8Array(25);
function readCell(cx, cz) {
  const mat = W.mat, NX = W.NX, NXZ = W.NXZ, yUse = W.yUse;
  const k = cz * NC + cx;
  if (fortressActive || upper[k]) updateSpan(k,cx,cz);
  const level = fortressActive ? deckHeight(cx,cz) : 0;
  const floor = level && supported(cx,cz,level) ? level : 0;
  if (deck[k] !== floor) { deck[k]=floor; nav.ver++; nav.deckVer++; }
  if (floor) {
    walk[k]=1; doorOpen[k]=0; hgt[k]=floor*VS; rough[k]=0;
    return;
  }
  let pass = 0, hs = 0;
  for (let b = 0; b < CELL; b++) for (let a = 0; a < CELL; a++) {   // every column of the cell: floor within a step, headroom above
    const c = (cz * CELL + b) * NX + cx * CELL + a;
    let f = 0; while (f <= STEP && f < yUse && mat[f * NXZ + c]) f++;
    if (f && dug.n) fillAt(cx * CELL + a, cz * CELL + b);   // blocks come to rest in a crater fill it
    let clear = f <= STEP;
    if (clear) for (let y = f, e = Math.min(yUse, f + HEAD); y < e; y++) if (mat[y * NXZ + c]) { clear = false; break; }
    colBlk[b * CELL + a] = clear && f < STEP ? 0 : 1;   // for the wall test, a metre of blocks is a wall even where it could be climbed
    if (clear && (a === 1 || a === 2 || a === 4) && (b === 1 || b === 2 || b === 4)) { pass++; hs += f; }   // the nine samples that judge rubble
  }
  let wall = false;   // a wall or hedge right across the cell: one blocked column in every row, or every column, in a line
  for (let i = 0; i < CELL && !wall; i++) {
    let r = true, q = true;
    for (let j = 0; j < CELL; j++) { if (!colBlk[i * CELL + j]) r = false; if (!colBlk[j * CELL + i]) q = false; }
    wall = r || q;
  }
  const raw = pass >= 5 && !wall, w = raw && !door[k] ? 1 : 0, o = raw && door[k] ? 1 : 0;   // a doorway is walked only by squads sent into the building
  if (w !== walk[k]) { walk[k] = w; nav.ver++; if (upper[k]) nav.deckVer++; }
  if (o !== doorOpen[k]) { doorOpen[k] = o; nav.ver++; }
  hgt[k] = pass ? hs / pass * VS : 0;
  const slope = grade ? grade[k] : 0;
  const cost = dug.n ? Math.max(slope, roughAt(cx, cz)) : slope;
  if (Math.abs(cost - rough[k]) > .05 || (!dug.n && cost !== rough[k])) { rough[k] = cost; nav.ver++; }
}

let row = 0;
export function navAll() { for (let z = 0; z < NC; z++) for (let x = 0; x < NC; x++) readCell(x, z); }
export function navRows(n) {   // a slow sweep that keeps the whole grid honest
  for (let k = 0; k < n; k++) { for (let x = 0; x < NC; x++) readCell(x, row); row = (row + 1) % NC; }
}
export function navAround(x, z, r) {   // re-read every cell within r metres of a point (world metres = cells)
  const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(NC - 1, Math.floor(x + r)), z0 = Math.max(0, Math.floor(z - r)), z1 = Math.min(NC - 1, Math.floor(z + r));
  for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) readCell(cx, cz);
}

export const cellOf = (x, z) => { const cx = Math.min(NC - 1, Math.max(0, x | 0)), cz = Math.min(NC - 1, Math.max(0, z | 0)); return cz * NC + cx; };
export const canWalk = (x, z) => x >= 0 && z >= 0 && x < NC && z < NC && walk[cellOf(x, z)] === 1;
// The field solver, local steering and final movement share one edge rule.
// A diagonal must also pass both intervening cells, even at a missing step.
function heightEdge(k,j,a,b) {
  const u=hgt[k], v=hgt[j];
  if (Math.abs(u-v)>MAX_RISE) return false;
  if (a===k || b===k) return true;
  return Math.abs(hgt[a]-u)<=MAX_RISE && Math.abs(hgt[a]-v)<=MAX_RISE &&
         Math.abs(hgt[b]-u)<=MAX_RISE && Math.abs(hgt[b]-v)<=MAX_RISE;
}
export function canStep(x,z,nx,nz,y=0) {
  if (!fortressActive) return true;
  const k=cellOf(x,z), j=cellOf(nx,nz);
  if (k===j) return true;
  if (onSpan(k,y) || deck[k] && upper[j]) return !!spanEdge(k,j,(nx|0)-(x|0),(nz|0)-(z|0));
  const a=cellOf(nx,z), b=cellOf(x,nz);
  if (a!==k && b!==k && (!(walk[a]||doorOpen[a]) || !(walk[b]||doorOpen[b]))) return false;
  return heightEdge(k,j,a,b);
}
export function groundAt(x, z, y=0) {   // standing height, blended between cells so units climb rubble smoothly, and down into craters
  const fx = x - .5, fz = z - .5, x0 = Math.max(0, Math.min(NC - 2, Math.floor(fx))), z0 = Math.max(0, Math.min(NC - 2, Math.floor(fz)));
  const tx = Math.min(1, Math.max(0, fx - x0)), tz = Math.min(1, Math.max(0, fz - z0)), k = z0 * NC + x0;
  let a = hgt[k], b = hgt[k + 1], c = hgt[k + NC], d = hgt[k + NC + 1];
  if (fortressActive) {
    // Blend adjacent stair treads but never pull a foot over a cliff.
    const home=cellOf(x,z);
    if(onSpan(home,y)) return upper[home]*VS+heightAt(x,z);
    const floor=hgt[home];
    if(Math.abs(a-floor)>MAX_RISE) a=floor;
    if(Math.abs(b-floor)>MAX_RISE) b=floor;
    if(Math.abs(c-floor)>MAX_RISE) c=floor;
    if(Math.abs(d-floor)>MAX_RISE) d=floor;
  }
  return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz + heightAt(x, z);
}

// Dijkstra with one bucket per whole metre of accumulated cost. Every
// edge costs at least one, so processing an entry can only append to a
// later bucket. Distances retain their fractional component in F.
const buckets = [];
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1], DC = [1, 1, 1, 1, 1.414, 1.414, 1.414, 1.414];   // straight steps, then diagonals
const NODOOR = new Uint8Array(NC * NC), PASS = new Uint8Array(NC * NC);
const OFF = DX.map((dx, e) => dx + DZ[e] * NC);   // a neighbour's cell index, from the cell's
const D8 = DX.map((dx, e) => [dx, DZ[e]]);
export function buildField(t, sources, heights) { fillField(field[t], sources, false, heights); }
export function fillField(F, sources, doors, heights) {   // sources: flat [x, z, x, z, ...] in metres; doors: doorways count as walkable
  F.fill(1e9); const D = doors ? doorOpen : NODOOR;
  const P = PASS; for (let i = 0; i < P.length; i++) P[i] = walk[i] | D[i];   // walkable, or a doorway when doors count
  let high;
  if(fortressActive && columns.length){
    high=overhead.get(F);
    if(!high || high.length<=columns.length) overhead.set(F,high=new Float32Array(columns.length+1));
    high.fill(1e9);
  }
  let end = 0;
  const first = buckets[0] ||= [];
  for (let s=0; s<sources.length; s+=2) {
    const k=cellOf(sources[s],sources[s+1]);
    if(high && heights && onSpan(k,heights[s/2])){
      if(high[index[k]]>0){ high[index[k]]=0; first.push(plane+k); }
      continue;
    }
    if (F[k]>0) { F[k]=0; first.push(k); }
  }
  for (let cost=0; cost<=end; cost++) {
    const queue=buckets[cost];
    if (!queue) continue;
    while (queue.length) {
      const node=queue.pop(), elevated=node>=plane, k=elevated?node-plane:node, d=elevated?high[index[k]]:F[k];
      if (d<cost) continue;
      const x = k % NC, z = (k / NC) | 0, hk = hgt[k];
      if(high && (elevated || deck[k])){
        for(let e=0;e<8;e++){
          const j=k+DX[e]+DZ[e]*NC;
          if(!(elevated || upper[j]) || !spanEdge(k,j,DX[e],DZ[e])) continue;
          const costs=upper[j]?high:F, m=upper[j]?index[j]:j, nd=Math.fround(d+DC[e]);
          if(nd>=costs[m]) continue;
          costs[m]=nd;
          const bucket=Math.floor(nd);
          (buckets[bucket] ||= []).push(upper[j]?plane+j:j);
          if(bucket>end) end=bucket;
        }
        if(elevated) continue;
      }
      const edge = x === 0 || z === 0 || x === NC - 1 || z === NC - 1;   // only border cells need the bounds checks
      for (let e = 0; e < 8; e++) {
        const dx = DX[e], dz = DZ[e];
        if (edge) { const ax = x + dx, az = z + dz; if (ax < 0 || az < 0 || ax >= NC || az >= NC) continue; }
        const j = k + OFF[e]; if (F[j] <= d || !P[j]) continue;
        if (e > 3 && (!P[k + dx] || !P[k + dz * NC])) continue;   // no cutting corners of buildings
        if (fortressActive && !heightEdge(k,j,k+dx,k+dz*NC)) continue;
        const nd = Math.fround(d + DC[e] + Math.abs(hgt[j]-hk)*2 + rough[j]*2);
        if (nd >= F[j]) continue;
        const bucket = Math.floor(nd);
        F[j] = nd;
        (buckets[bucket] ||= []).push(j);
        if (bucket > end) end = bucket;
      }
    }
  }
}

// which way to go from (x, z) to close on the enemy: toward the neighbouring cell with the smallest distance
export function flowDir(t, x, z, out, y) { return flowDirF(field[t], x, z, out, false, y); }
export function flowDirF(F, x, z, out, doors, y=0) {
  const ok = doors ? j => walk[j] || doorOpen[j] : j => walk[j], cx = Math.min(NC - 1, Math.max(0, x | 0)), cz = Math.min(NC - 1, Math.max(0, z | 0));
  const k=cz*NC+cx, elevated=fortressActive && onSpan(k,y);
  let best = costAt(F,k,y), bx = 0, bz = 0;
  for (const [dx, dz] of D8) {
    const ax = cx + dx, az = cz + dz; if (ax < 0 || az < 0 || ax >= NC || az >= NC) continue;
    const j = az * NC + ax;
    if(fortressActive && (elevated || deck[k] && upper[j])){
      if(spanEdge(k,j,dx,dz)){
        const d=costAt(F,j,(upper[k] || deck[k])*VS);
        if(d<best){best=d;bx=ax+.5;bz=az+.5;}
      }
      continue;
    }
    if (!ok(j)) continue;
    if (dx && dz && (!ok(cz * NC + ax) || !ok(az * NC + cx))) continue;
    if (fortressActive && !heightEdge(cz*NC+cx,j,cz*NC+ax,az*NC+cx)) continue;
    if (F[j] < best) { best = F[j]; bx = ax + .5; bz = az + .5; }
  }
  if (!bx) { out.x = 0; out.z = 0; out.d = best; return out; }
  const ex = bx - x, ez = bz - z, l = Math.hypot(ex, ez) || 1; out.x = ex / l; out.z = ez / l; out.d = best; return out;
}

// what the blocks within arm's reach (1.5 m) of (x, z) toward (tx, tz) hide of a man standing there: a bit for each of
// shins (0.3 m), hips (0.8), chest (1.2) and head (1.6) — bit 4 is his eye line (1.5 m): set, he can't see or fire over.
// A crater's rim hides what is below it.
const BODY_YS = [.3, .8, 1.2, 1.6, 1.5];
export function shieldMask(x, z, tx, tz) {
  const dx = tx - x, dz = tz - z, l = Math.hypot(dx, dz); if (l < .5) return 0;
  const ux = dx / l, uz = dz / l, mat = W.mat, NX = W.NX, NXZ = W.NXZ, yUse = W.yUse;
  const fc = Math.floor(z / VS) * NX + Math.floor(x / VS); let g = deck[cellOf(x,z)]; if (!g) while (g <= STEP && g < yUse && mat[g * NXZ + fc]) g++;   // the floor under his own feet
  let m = 0, rim = 0; const own = heightAt(x, z);
  if (own < -.3 || (reliefTop && dug.n && craterDepth(x,z) > .3)) for (let s = .3; s <= 2.41; s += .3) rim = Math.max(rim, heightAt(x + ux * s, z + uz * s) - own);
  for (let i = 0; i < 5; i++) if (BODY_YS[i] < rim) m |= 1 << i;
  for (let s = .3; s <= 1.51; s += .15) {
    const vx = Math.floor((x + ux * s) / VS), vz = Math.floor((z + uz * s) / VS);
    if (vx < 0 || vz < 0 || vx >= NX || vz >= W.NZ) continue;
    const c = vz * NX + vx;
    for (let i = 0; i < 5; i++) { const y = g + Math.floor(BODY_YS[i] / VS); if (y < yUse && mat[y * NXZ + c]) m |= 1 << i; }
    if (m === 31) break;
  }
  return m;
}

// how much cover a man at (x, z) has toward (tx, tz): the top (m above his ground) of low blocks within arm's reach
// that way, a hedge or a wall he can fire over. 0 when there is none, or when a wall too high to fire over is in the way.
export function coverToward(x, z, tx, tz) {
  const dx = tx - x, dz = tz - z, l = Math.hypot(dx, dz); if (l < .5) return 0;
  const ux = dx / l, uz = dz / l, mat = W.mat, NX = W.NX, NXZ = W.NXZ, yUse = W.yUse;
  const fc = Math.floor(z / VS) * NX + Math.floor(x / VS); let g = deck[cellOf(x,z)]; if (!g) while (g <= STEP && g < yUse && mat[g * NXZ + fc]) g++;   // the floor under his own feet
  let best = 0;
  const own = heightAt(x, z);   // in a crater: its side toward the enemy is cover too
  if (own < -.3 || (reliefTop && dug.n && craterDepth(x,z) > .3)) for (let s = .3; s <= 2.41; s += .3) best = Math.max(best, heightAt(x + ux * s, z + uz * s) - own);
  if (best > 1.1) best = 1.1;
  for (let s = .3; s <= 1.21; s += .15) {
    const vx = Math.floor((x + ux * s) / VS), vz = Math.floor((z + uz * s) / VS);
    if (vx < 0 || vz < 0 || vx >= NX || vz >= W.NZ) continue;
    const c = vz * NX + vx; let h = 0;
    while (h < 9 && g + h < yUse && mat[(g + h) * NXZ + c]) h++;
    if (!h) continue;
    for (let y = g + h; y < g + h + 3 && y < yUse; y++) if (mat[y * NXZ + c]) return 0;   // a wall: no firing over that
    if (h * VS > 1.5) return 0;
    if (h * VS > best) best = h * VS;
  }
  return best >= .5 ? best : 0;
}
