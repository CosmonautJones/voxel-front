// Local-space hit volumes for the voxel infantry model.
export const BODY_R = .21;
// the heights a shooter tries, best first: chest, head, belly, legs
export const AIM_YS = [1.2, 1.5, .85, .45];

// the shortest distance between segments p0-p1 and q0-q1, and where along p it is (0..1)
export function segSeg(p0x, p0y, p0z, p1x, p1y, p1z, q0x, q0y, q0z, q1x, q1y, q1z) {
  const ux = p1x - p0x, uy = p1y - p0y, uz = p1z - p0z, vx = q1x - q0x, vy = q1y - q0y, vz = q1z - q0z, wx = p0x - q0x, wy = p0y - q0y, wz = p0z - q0z;
  const a = ux * ux + uy * uy + uz * uz, b = ux * vx + uy * vy + uz * vz, c = vx * vx + vy * vy + vz * vz, d = ux * wx + uy * wy + uz * wz, e = vx * wx + vy * wy + vz * wz;
  const D = a * c - b * b; let s, t;
  if (D < 1e-9) { s = 0; t = c > 1e-9 ? e / c : 0; }
  else { s = (b * e - c * d) / D; t = (a * e - b * d) / D; }
  s = s < 0 ? 0 : s > 1 ? 1 : s;
  t = c > 1e-9 ? (b * s + e) / c : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  s = a > 1e-9 ? (b * t - d) / a : 0; s = s < 0 ? 0 : s > 1 ? 1 : s;
  const dx = wx + ux * s - vx * t, dy = wy + uy * s - vy * t, dz = wz + uz * s - vz * t;
  return [Math.hypot(dx, dy, dz), s, t];
}

// Clip the finite segment against a box, returning entry rather than closest approach.
export function entry(x, y, z, dx, dy, dz, w, h, d) {
  let lo = 0, hi = 1;
  if (!dx) { if (Math.abs(x) > w) return 2; }
  else { const a = (-w-x)/dx, b = (w-x)/dx; lo = Math.max(lo, Math.min(a,b)); hi = Math.min(hi, Math.max(a,b)); }
  if (!dy) { if (Math.abs(y) > h) return 2; }
  else { const a = (-h-y)/dy, b = (h-y)/dy; lo = Math.max(lo, Math.min(a,b)); hi = Math.min(hi, Math.max(a,b)); }
  if (!dz) { if (Math.abs(z) > d) return 2; }
  else { const a = (-d-z)/dz, b = (d-z)/dz; lo = Math.max(lo, Math.min(a,b)); hi = Math.min(hi, Math.max(a,b)); }
  return lo <= hi ? lo : 2;
}

// Endpoints in the same coordinates used by soldierGeo. Equipment is scenery.
export function hitsBody(a, b) {
  const x = a.x, y = a.y, z = a.z, dx = b.x-x, dy = b.y-y, dz = b.z-z;
  const t = Math.min(
    entry(x,y-1.645,z,dx,dy,dz,.14,.035,.14),
    entry(x,y-1.54,z,dx,dy,dz,.21,.07,.21),
    entry(x,y-1.4,z,dx,dy,dz,.14,.07,.14),
    entry(x,y-1.015,z,dx,dy,dz,.21,.315,.14),
    entry(x,y-1.19,z-.035,dx,dy,dz,.35,.14,.105),
    entry(x,y-.35,z+.035,dx,dy,dz,.175,.35,.105));
  return t <= 1 ? [t, y+dy*t] : null;
}

// would a round from (x0, y0, z0) to (x1, y1, z1) pass within 0.5 m of a friend in the first 90% of its way?
export function friendInLine(list, self, x0, y0, z0, x1, y1, z1) {
  const sx = x1 - x0, sz = z1 - z0, L2 = sx * sx + sz * sz || 1e-6;
  for (const o of list) {
    if (o === self || !o.alive || o.team !== self.team) continue;
    const ex = o.x - x0, ez = o.z - z0; let t = (ex * sx + ez * sz) / L2; if (t <= 0 || t >= .9) continue;
    const px = ex - sx * t, pz = ez - sz * t, r = o.kind === 'inf' ? .5 : o.T.r + .3;
    if (px * px + pz * pz < r * r) return true;
  }
  return false;
}

// Decorative poses consume no simulation randomness and never change a unit's
// position. The renderer supplies its own matrix scratch space for crowd scenes.
const bearings = [.08,.27,.49,.71];
const ease = x => x * x * (3 - 2 * x);
// One in three men shot in the chest or legs kicks a few times once he is down, fading out over 1.8 s. The legs
// scissor (each leg takes the swing with the opposite sign). Lying flat, a leg swings up and down, so the kick stops at
// the swing where a 0.7 m leg would reach below the body's 0.23 m above the ground. Head shots go still at once.
export const THROE = 1.8;
const CLEAR = Math.asin(.23 / .7);
function throe(u, bits, resting) {
  const t = u.deadT - 1.2;
  if (u.zone === 'head' || (bits >>> 20) % 3 || t >= THROE) return 0;
  const f = 1 - t / THROE;
  return (CLEAR - Math.abs(resting)) * Math.sin(t * Math.PI * 2 * (1.9 + ((bits >>> 24) & 7) * .08)) * f * f;
}
export function fallPose(u, matrix, scratch) {
  if (!u.zone) {
    // Keep the real airborne rotation when the solver has launched a model.
    const lift = u.piv ? 0 : .21 * Math.abs(Math.sin(u.rx));
    matrix.makeRotationY(u.h).setPosition(u.x,u.y+lift,u.z);
    matrix.multiply(scratch.makeRotationX(u.rx));
    if (u.piv) matrix.multiply(scratch.makeTranslation(0,-u.piv,0));
    return u.fall * .23;
  }

  // A repeatable handedness, rhythm and final bearing for each figure.
  const bits = Math.imul(u.id, 0x9e3779b1) >>> 0;
  const side = bits & 1 ? 1 : -1;
  const style = bits >>> 30;
  const twist = side * bearings[style];
  const resting = side * (.10 + ((bits >>> 17) & 7) * .018);
  const dir = u.fdir;
  // Most bodies in long runs have already settled. Lift the flat geometry
  // above the field by the depth of the torso instead of burying its lower half.
  if (u.deadT >= 1.2) {
    matrix.makeRotationY(u.h+twist).setPosition(u.x,u.y+.23,u.z);
    matrix.multiply(scratch.makeRotationX(dir*Math.PI/2));
    return resting + throe(u, bits, resting);
  }

  const legs = u.zone === 'legs', head = u.zone === 'head';
  const rhythm = ((bits >>> 9) & 255) / 255;
  const delay = legs ? .38+.17*rhythm : head ? .08+.045*rhythm : 0;
  const duration = (head ? .24 : .31) + .10*rhythm;
  const t = Math.max(0, Math.min(1,(u.deadT-delay)/duration));
  const progress = ease(t);
  const stagger = Math.sin(Math.PI*t);
  const settle = Math.max(0, Math.min(1,(u.deadT-delay-duration)/.20));
  const bounce = Math.sin(Math.PI*settle) * (1-settle);
  const knee = (legs || head ? ease(Math.min(1,u.deadT/(head ? .10 : .22))) : 0) * (1-progress);
  // Kneeling, leading with the shoulder, a half turn, or a straight drop.
  const lean = side * ((style === 2 ? .48 : .16)*stagger + knee*.13);
  const pitch = dir*(Math.PI/2*progress + .15*knee - .115*bounce);
  const yaw = u.h + twist*progress + side*(style===3 ? -.35 : .08)*stagger;
  const swing = resting*progress + side*(knee*1.2 + stagger*.18);
  // Articulated legs rotate about the hip, 0.70 m above the model origin.
  const sole = .7*(Math.cos(swing)*Math.cos(pitch) + Math.abs(Math.sin(pitch)*Math.sin(swing)) - Math.cos(pitch));
  const y = u.y + Math.max(sole, -.42*knee + .23*progress) + .032*bounce;
  matrix.makeRotationY(yaw).setPosition(u.x,y,u.z);
  matrix.multiply(scratch.makeRotationX(pitch));
  if (lean) matrix.multiply(scratch.makeRotationZ(lean));
  return swing;
}
