import { Shape } from './build';

/**
 * A small rigid-body solver for candy: boxes, cylinders and balls that push each other apart,
 * stack, slide and tumble.
 *
 * Each step finds every touching pair once, as up to four contact points, then solves them
 * together over a few short substeps. Contacts start from the push they needed last step, which
 * is what lets tall stacks stand still.
 */
export const DT = 1 / 60;
const SUBSTEPS = 4;
const H = DT / SUBSTEPS;
/** Contacts are made this much before things touch, so nothing gets a run-up into its neighbour. */
const MARGIN = 0.04;
/** Overlap left alone, so resting contacts don't come and go. */
const SLOP = 0.008;
/** Fastest that overlapping things are pushed apart. */
const MAX_PUSH = 5;
/** Fastest fall on to the plate, and down the hole, where there is nothing to land on. */
const MAX_FALL = 22;
const MAX_DROP = 45;
const MAX_RISE = 10;
const MAX_SLIDE = 16;
const MAX_SPIN = 14;

export interface Solid {
  id: number;
  shape: Shape;
  hx: number;
  hy: number;
  hz: number;
  /** Radius used for contacts, for round shapes. */
  round: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  wx: number;
  wy: number;
  wz: number;
  /** Turn, as a quaternion and as a matrix (rows). */
  q: [number, number, number, number];
  m: Float64Array;
  mass: number;
  /** One over the moment of inertia about each of its own axes. */
  inv: [number, number, number];
  /** Radius of a ball that holds all of it. */
  reach: number;
  bounce: number;
  /** Its place among the moving bodies this step. 0 means it does not move. */
  slot: number;
}

/** Slots that are never bodies: things that don't move, and the wall of the hole. */
export const STILL = 0;
export const WALL = 1;
/** Ids for contacts with things that are not bodies. */
export const GROUND_ID = 4000;
export const WALL_ID = 4001;
export const RIM_ID = 4002;
export const EDGE_ID = 4003;

export function setMatrix(b: Solid): void {
  const [x, y, z, w] = b.q;
  const m = b.m;
  m[0] = 1 - 2 * (y * y + z * z);
  m[1] = 2 * (x * y - z * w);
  m[2] = 2 * (x * z + y * w);
  m[3] = 2 * (x * y + z * w);
  m[4] = 1 - 2 * (x * x + z * z);
  m[5] = 2 * (y * z - x * w);
  m[6] = 2 * (x * z - y * w);
  m[7] = 2 * (y * z + x * w);
  m[8] = 1 - 2 * (x * x + y * y);
}

// ---------- Finding contacts between two bodies ----------

/** Contacts found by the last call to `touch`: the normal points from b to a. */
export const hit = { n: 0, nx: 0, ny: 0, nz: 0, x: new Float64Array(32), y: new Float64Array(32), z: new Float64Array(32), sep: new Float64Array(32) };

/** Half the length of a body's shadow along a direction. */
function shadow(b: Solid, x: number, y: number, z: number): number {
  const m = b.m;
  const c = m[2] * x + m[5] * y + m[8] * z;
  if (b.shape === 'box') return Math.abs(m[0] * x + m[3] * y + m[6] * z) * b.hx + Math.abs(m[1] * x + m[4] * y + m[7] * z) * b.hy + Math.abs(c) * b.hz;
  return Math.abs(c) * b.hz + b.round * Math.sqrt(Math.max(0, 1 - c * c));
}

/** A flat face or an edge of a body: its corners in order, and which way it faces. */
interface Face {
  n: number;
  p: Float64Array;
  nx: number;
  ny: number;
  nz: number;
}
const face = (): Face => ({ n: 0, p: new Float64Array(96), nx: 0, ny: 0, nz: 0 });
const fa = face();
const fb = face();
let clipA = new Float64Array(96);
let clipB = new Float64Array(96);
const CAP = 8;
const CAP_X = Array.from({ length: CAP }, (_, i) => Math.cos((i / CAP) * Math.PI * 2));
const CAP_Y = Array.from({ length: CAP }, (_, i) => Math.sin((i / CAP) * Math.PI * 2));

/** The face of b that looks most along a direction. The side of a cylinder is a line. */
function faceOf(b: Solid, dx: number, dy: number, dz: number, out: Face): void {
  const m = b.m;
  const p = out.p;
  const c = m[2] * dx + m[5] * dy + m[8] * dz;
  if (b.shape !== 'box') {
    if (Math.abs(c) > 0.7) {
      const s = Math.sign(c);
      [out.nx, out.ny, out.nz] = [m[2] * s, m[5] * s, m[8] * s];
      for (let i = 0; i < CAP; i++) {
        const u = CAP_X[i] * b.round;
        const v = CAP_Y[i] * b.round;
        p[i * 3] = b.x + m[0] * u + m[1] * v + m[2] * s * b.hz;
        p[i * 3 + 1] = b.y + m[3] * u + m[4] * v + m[5] * s * b.hz;
        p[i * 3 + 2] = b.z + m[6] * u + m[7] * v + m[8] * s * b.hz;
      }
      out.n = CAP;
      return;
    }
    const k = 1 / Math.sqrt(1 - c * c);
    out.nx = (dx - m[2] * c) * k;
    out.ny = (dy - m[5] * c) * k;
    out.nz = (dz - m[8] * c) * k;
    line(b, 2, b.x + out.nx * b.round, b.y + out.ny * b.round, b.z + out.nz * b.round, b.hz, out);
    return;
  }
  const u = m[0] * dx + m[3] * dy + m[6] * dz;
  const v = m[1] * dx + m[4] * dy + m[7] * dz;
  const [au, av, aw] = [Math.abs(u), Math.abs(v), Math.abs(c)];
  const i = au >= av && au >= aw ? 0 : av >= aw ? 1 : 2;
  const s = (i === 0 ? u : i === 1 ? v : c) < 0 ? -1 : 1;
  const j = (i + 1) % 3;
  const k = (i + 2) % 3;
  const h = i === 0 ? b.hx : i === 1 ? b.hy : b.hz;
  const hj = j === 0 ? b.hx : j === 1 ? b.hy : b.hz;
  const hk = k === 0 ? b.hx : k === 1 ? b.hy : b.hz;
  [out.nx, out.ny, out.nz] = [m[i] * s, m[3 + i] * s, m[6 + i] * s];
  for (let t = 0; t < 4; t++) {
    const a = (t === 0 || t === 3 ? -1 : 1) * hj;
    const e = (t < 2 ? -1 : 1) * hk;
    p[t * 3] = b.x + out.nx * h + m[j] * a + m[k] * e;
    p[t * 3 + 1] = b.y + out.ny * h + m[3 + j] * a + m[3 + k] * e;
    p[t * 3 + 2] = b.z + out.nz * h + m[6 + j] * a + m[6 + k] * e;
  }
  out.n = 4;
}

function line(b: Solid, axis: number, x: number, y: number, z: number, h: number, out: Face): void {
  const m = b.m;
  for (let t = 0; t < 2; t++) {
    const s = t ? h : -h;
    out.p[t * 3] = x + m[axis] * s;
    out.p[t * 3 + 1] = y + m[3 + axis] * s;
    out.p[t * 3 + 2] = z + m[6 + axis] * s;
  }
  out.n = 2;
}

/** The edge of b furthest along a direction that runs most nearly along (ax, ay, az). */
function edgeOf(b: Solid, dx: number, dy: number, dz: number, ax: number, ay: number, az: number, out: Face): void {
  if (b.shape !== 'box') return faceOfSide(b, dx, dy, dz, out);
  const m = b.m;
  let axis = 0;
  let most = -1;
  for (let i = 0; i < 3; i++) {
    const c = Math.abs(m[i] * ax + m[3 + i] * ay + m[6 + i] * az);
    if (c > most) [most, axis] = [c, i];
  }
  let [x, y, z] = [b.x, b.y, b.z];
  for (let i = 0; i < 3; i++) {
    if (i === axis) continue;
    const s = (m[i] * dx + m[3 + i] * dy + m[6 + i] * dz < 0 ? -1 : 1) * (i === 0 ? b.hx : i === 1 ? b.hy : b.hz);
    x += m[i] * s;
    y += m[3 + i] * s;
    z += m[6 + i] * s;
  }
  line(b, axis, x, y, z, axis === 0 ? b.hx : axis === 1 ? b.hy : b.hz, out);
}

function faceOfSide(b: Solid, dx: number, dy: number, dz: number, out: Face): void {
  const m = b.m;
  const c = m[2] * dx + m[5] * dy + m[8] * dz;
  const k = b.round / Math.sqrt(Math.max(1e-9, 1 - c * c));
  line(b, 2, b.x + (dx - m[2] * c) * k, b.y + (dy - m[5] * c) * k, b.z + (dz - m[8] * c) * k, b.hz, out);
}

function put(x: number, y: number, z: number, sep: number): void {
  const n = hit.n++;
  hit.x[n] = x;
  hit.y[n] = y;
  hit.z[n] = z;
  hit.sep[n] = sep;
}

/** Trim face q to what lies over face p, and keep the points that reach it. */
function clip(p: Face, q: Face): void {
  let [cx, cy, cz] = [0, 0, 0];
  for (let i = 0; i < p.n; i++) {
    cx += p.p[i * 3] / p.n;
    cy += p.p[i * 3 + 1] / p.n;
    cz += p.p[i * 3 + 2] / p.n;
  }
  let n = q.n;
  for (let i = 0; i < n * 3; i++) clipA[i] = q.p[i];
  for (let e = 0; e < p.n && n; e++) {
    const i = e * 3;
    const j = ((e + 1) % p.n) * 3;
    const [ex, ey, ez] = [p.p[j] - p.p[i], p.p[j + 1] - p.p[i + 1], p.p[j + 2] - p.p[i + 2]];
    let sx = ey * p.nz - ez * p.ny;
    let sy = ez * p.nx - ex * p.nz;
    let sz = ex * p.ny - ey * p.nx;
    let off = sx * p.p[i] + sy * p.p[i + 1] + sz * p.p[i + 2];
    if (sx * cx + sy * cy + sz * cz > off) [sx, sy, sz, off] = [-sx, -sy, -sz, -off];
    let out = 0;
    // A line is trimmed once along its length; a face goes all the way round.
    for (let a = 0; a < n; a++) {
      const b = (a + 1) % n;
      const [a3, b3] = [a * 3, b * 3];
      const da = sx * clipA[a3] + sy * clipA[a3 + 1] + sz * clipA[a3 + 2] - off;
      const db = sx * clipA[b3] + sy * clipA[b3 + 1] + sz * clipA[b3 + 2] - off;
      if (da <= 0) {
        for (let c = 0; c < 3; c++) clipB[out * 3 + c] = clipA[a3 + c];
        out++;
      }
      if (da > 0 !== db > 0 && !(n === 2 && a === 1)) {
        const t = da / (da - db);
        for (let c = 0; c < 3; c++) clipB[out * 3 + c] = clipA[a3 + c] + (clipA[b3 + c] - clipA[a3 + c]) * t;
        out++;
      }
    }
    [clipA, clipB, n] = [clipB, clipA, out];
  }
  for (let a = 0; a < n; a++) {
    const [x, y, z] = [clipA[a * 3], clipA[a * 3 + 1], clipA[a * 3 + 2]];
    const sep = (x - p.p[0]) * p.nx + (y - p.p[1]) * p.ny + (z - p.p[2]) * p.nz;
    if (sep < MARGIN) put(x, y, z, sep);
  }
}

/** Where two edges cross, or both ends of their overlap when they run side by side. */
function cross(p: Face, q: Face, sep: number): void {
  const a = p.p;
  const b = q.p;
  const [ux, uy, uz] = [a[3] - a[0], a[4] - a[1], a[5] - a[2]];
  const [vx, vy, vz] = [b[3] - b[0], b[4] - b[1], b[5] - b[2]];
  const [wx, wy, wz] = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const uu = ux * ux + uy * uy + uz * uz;
  const uv = ux * vx + uy * vy + uz * vz;
  const vv = vx * vx + vy * vy + vz * vz;
  const uw = ux * wx + uy * wy + uz * wz;
  const vw = vx * wx + vy * wy + vz * wz;
  const den = uu * vv - uv * uv;
  if (den < 0.002 * uu * vv) {
    const t0 = -uw / uu;
    const t1 = t0 + uv / uu;
    const lo = Math.max(0, Math.min(t0, t1));
    const hi = Math.min(1, Math.max(t0, t1));
    if (hi >= lo) {
      put(a[0] + ux * lo, a[1] + uy * lo, a[2] + uz * lo, sep);
      if (hi - lo > 0.05) put(a[0] + ux * hi, a[1] + uy * hi, a[2] + uz * hi, sep);
      return;
    }
  }
  const s = den > 1e-9 ? Math.min(1, Math.max(0, (uv * vw - vv * uw) / den)) : 0.5;
  const t = Math.min(1, Math.max(0, (vw + s * uv) / vv));
  put((a[0] + ux * s + b[0] + vx * t) / 2, (a[1] + uy * s + b[1] + vy * t) / 2, (a[2] + uz * s + b[2] + vz * t) / 2, sep);
}

/** Keep the four points that spread widest, which hold a face just as well as a dozen. */
function thin(): void {
  if (hit.n <= 4) return;
  const { nx, ny, nz } = hit;
  const flat = Math.abs(nz) > 0.6;
  let [tx, ty, tz] = flat ? [1, 0, -nx / nz] : [-ny, nx, 0];
  const l = Math.hypot(tx, ty, tz);
  [tx, ty, tz] = [tx / l, ty / l, tz / l];
  const [ux, uy, uz] = [ny * tz - nz * ty, nz * tx - nx * tz, nx * ty - ny * tx];
  const keep: number[] = [];
  for (let k = 0; k < 4; k++) {
    // Slanted a little, so that square faces have one clear winner per corner.
    const [c, s] = [Math.cos(k * (Math.PI / 2) + 0.6), Math.sin(k * (Math.PI / 2) + 0.6)];
    let best = -Infinity;
    let at = 0;
    for (let i = 0; i < hit.n; i++) {
      const v = hit.x[i] * (tx * c + ux * s) + hit.y[i] * (ty * c + uy * s) + hit.z[i] * (tz * c + uz * s);
      if (v > best) [best, at] = [v, i];
    }
    if (!keep.includes(at)) keep.push(at);
  }
  keep.sort((a, b) => a - b);
  keep.forEach((from, to) => {
    hit.x[to] = hit.x[from];
    hit.y[to] = hit.y[from];
    hit.z[to] = hit.z[from];
    hit.sep[to] = hit.sep[from];
  });
  hit.n = keep.length;
}

/** The gap from a ball of no size at (x, y, z) to b (negative inside), with the way out of b. */
export const out = { x: 0, y: 0, z: 0 };
export function gapTo(b: Solid, px: number, py: number, pz: number): number {
  const [dx, dy, dz] = [px - b.x, py - b.y, pz - b.z];
  if (b.shape === 'ball') {
    const d = Math.hypot(dx, dy, dz) || 1e-9;
    [out.x, out.y, out.z] = [dx / d, dy / d, dz / d];
    return d - b.hx;
  }
  const m = b.m;
  const lx = m[0] * dx + m[3] * dy + m[6] * dz;
  const ly = m[1] * dx + m[4] * dy + m[7] * dz;
  const lz = m[2] * dx + m[5] * dy + m[8] * dz;
  let [nx, ny, nz] = [0, 0, 0];
  let gap = 0;
  const gz = Math.abs(lz) - b.hz;
  if (b.shape === 'box') {
    const gx = Math.abs(lx) - b.hx;
    const gy = Math.abs(ly) - b.hy;
    if (gx <= 0 && gy <= 0 && gz <= 0) {
      gap = Math.max(gx, gy, gz);
      if (gap === gz) nz = Math.sign(lz) || 1;
      else if (gap === gx) nx = Math.sign(lx) || 1;
      else ny = Math.sign(ly) || 1;
    } else {
      [nx, ny, nz] = [Math.max(0, gx) * Math.sign(lx), Math.max(0, gy) * Math.sign(ly), Math.max(0, gz) * Math.sign(lz)];
      gap = Math.hypot(nx, ny, nz) || 1e-9;
      [nx, ny, nz] = [nx / gap, ny / gap, nz / gap];
    }
  } else {
    const d = Math.hypot(lx, ly) || 1e-9;
    const gr = d - b.round;
    if (gr <= 0 && gz <= 0) {
      gap = Math.max(gr, gz);
      if (gap === gz) nz = Math.sign(lz) || 1;
      else [nx, ny] = [lx / d, ly / d];
    } else {
      const r = Math.max(0, gr);
      [nx, ny, nz] = [(lx / d) * r, (ly / d) * r, Math.max(0, gz) * Math.sign(lz)];
      gap = Math.hypot(r, nz) || 1e-9;
      [nx, ny, nz] = [nx / gap, ny / gap, nz / gap];
    }
  }
  out.x = m[0] * nx + m[1] * ny + m[2] * nz;
  out.y = m[3] * nx + m[4] * ny + m[5] * nz;
  out.z = m[6] * nx + m[7] * ny + m[8] * nz;
  return gap;
}

// The best direction so far while looking for the way apart with the least overlap.
const best = { over: 0, score: 0, kind: 0, x: 0, y: 0, z: 0, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0 };
const enum Kind {
  FaceA,
  FaceB,
  Side,
  Edges,
  Middle,
}

/** Try one direction. False when it shows a gap, so the two can't be touching. */
function along(a: Solid, b: Solid, x: number, y: number, z: number, kind: Kind, worse: number): boolean {
  const d = (a.x - b.x) * x + (a.y - b.y) * y + (a.z - b.z) * z;
  const over = shadow(a, x, y, z) + shadow(b, x, y, z) - Math.abs(d);
  if (over < -MARGIN) return false;
  if (over + worse < best.score) {
    const s = d < 0 ? -1 : 1;
    [best.over, best.score, best.kind, best.x, best.y, best.z] = [over, over + worse, kind, x * s, y * s, z * s];
  }
  return true;
}

/** Straight out from the side of cylinder c, towards the nearest part of o. */
function side(a: Solid, b: Solid, c: Solid, o: Solid): boolean {
  let [x, y, z] = [o.x - c.x, o.y - c.y, o.z - c.z];
  if (o.shape === 'box') {
    const m = o.m;
    const u = Math.max(-o.hx, Math.min(o.hx, -(m[0] * x + m[3] * y + m[6] * z)));
    const v = Math.max(-o.hy, Math.min(o.hy, -(m[1] * x + m[4] * y + m[7] * z)));
    const w = Math.max(-o.hz, Math.min(o.hz, -(m[2] * x + m[5] * y + m[8] * z)));
    x += m[0] * u + m[1] * v + m[2] * w;
    y += m[3] * u + m[4] * v + m[5] * w;
    z += m[6] * u + m[7] * v + m[8] * w;
  }
  const [ax, ay, az] = [c.m[2], c.m[5], c.m[8]];
  const k = x * ax + y * ay + z * az;
  [x, y, z] = [x - ax * k, y - ay * k, z - az * k];
  const l = Math.hypot(x, y, z);
  if (l < 1e-6) return true;
  return along(a, b, x / l, y / l, z / l, Kind.Side, 0.004);
}

function edges(a: Solid, b: Solid, i: number, j: number): boolean {
  const [ax, ay, az] = [a.m[i], a.m[3 + i], a.m[6 + i]];
  const [bx, by, bz] = [b.m[j], b.m[3 + j], b.m[6 + j]];
  const x = ay * bz - az * by;
  const y = az * bx - ax * bz;
  const z = ax * by - ay * bx;
  const l = Math.hypot(x, y, z);
  if (l < 0.05) return true;
  const was = best.score;
  if (!along(a, b, x / l, y / l, z / l, Kind.Edges, 0.012)) return false;
  if (best.score < was) [best.ax, best.ay, best.az, best.bx, best.by, best.bz] = [ax, ay, az, bx, by, bz];
  return true;
}

/** Fill `hit` with where two bodies touch. False when they don't. */
export function touch(a: Solid, b: Solid): boolean {
  hit.n = 0;
  if (a.shape === 'ball' || b.shape === 'ball') {
    const [ball, o] = a.shape === 'ball' ? [a, b] : [b, a];
    const gap = gapTo(o, ball.x, ball.y, ball.z) - ball.hx;
    if (gap >= MARGIN) return false;
    const s = ball === a ? 1 : -1;
    [hit.nx, hit.ny, hit.nz] = [out.x * s, out.y * s, out.z * s];
    put(ball.x - out.x * ball.hx, ball.y - out.y * ball.hx, ball.z - out.z * ball.hx, gap);
    return true;
  }
  best.score = Infinity;
  best.kind = Kind.Middle;
  for (let i = a.shape === 'box' ? 0 : 2; i < 3; i++) if (!along(a, b, a.m[i], a.m[3 + i], a.m[6 + i], Kind.FaceA, 0)) return false;
  for (let i = b.shape === 'box' ? 0 : 2; i < 3; i++) if (!along(a, b, b.m[i], b.m[3 + i], b.m[6 + i], Kind.FaceB, 0.002)) return false;
  if (a.shape !== 'box' && !side(a, b, a, b)) return false;
  if (b.shape !== 'box' && !side(a, b, b, a)) return false;
  for (let i = a.shape === 'box' ? 0 : 2; i < 3; i++) for (let j = b.shape === 'box' ? 0 : 2; j < 3; j++) if (!edges(a, b, i, j)) return false;
  if (a.shape !== 'box' || b.shape !== 'box') {
    const [x, y, z] = [a.x - b.x, a.y - b.y, a.z - b.z];
    const l = Math.hypot(x, y, z);
    if (l > 1e-6 && !along(a, b, x / l, y / l, z / l, Kind.Middle, 0.01)) return false;
  }

  const { x: nx, y: ny, z: nz, over } = best;
  [hit.nx, hit.ny, hit.nz] = [nx, ny, nz];
  if (best.kind === Kind.Edges) {
    edgeOf(a, -nx, -ny, -nz, best.ax, best.ay, best.az, fa);
    edgeOf(b, nx, ny, nz, best.bx, best.by, best.bz, fb);
    cross(fa, fb, -over);
    return true;
  }
  faceOf(a, -nx, -ny, -nz, fa);
  faceOf(b, nx, ny, nz, fb);
  const ta = fa.n > 2 ? -(fa.nx * nx + fa.ny * ny + fa.nz * nz) : 0;
  const tb = fb.n > 2 ? fb.nx * nx + fb.ny * ny + fb.nz * nz : 0;
  if (Math.max(ta, tb) > 0.97) {
    if (ta > tb) {
      clip(fa, fb);
      if (hit.n) [hit.nx, hit.ny, hit.nz] = [-fa.nx, -fa.ny, -fa.nz];
    } else {
      clip(fb, fa);
      if (hit.n) [hit.nx, hit.ny, hit.nz] = [fb.nx, fb.ny, fb.nz];
    }
  } else if (best.kind === Kind.Side) {
    const c = a.shape !== 'box' ? a : b;
    edgeOf(a, -nx, -ny, -nz, c.m[2], c.m[5], c.m[8], fa);
    edgeOf(b, nx, ny, nz, c.m[2], c.m[5], c.m[8], fb);
    cross(fa, fb, -over);
  }
  if (!hit.n) {
    // Corner to corner: halfway between the nearest corners.
    let [x, y, z] = [0, 0, 0];
    for (const [f, s] of [[fa, -1], [fb, 1]] as const) {
      let most = -Infinity;
      let at = 0;
      for (let i = 0; i < f.n; i++) {
        const v = (f.p[i * 3] * nx + f.p[i * 3 + 1] * ny + f.p[i * 3 + 2] * nz) * s;
        if (v > most) [most, at] = [v, i * 3];
      }
      x += f.p[at] / 2;
      y += f.p[at + 1] / 2;
      z += f.p[at + 2] / 2;
    }
    put(x, y, z, -over);
  }
  thin();
  return true;
}

// ---------- Solving ----------

/** Numbers kept per contact, and where each one is. */
const N = 30;
const A = 0, B = 1, NX = 2, RA = 5, RB = 8, SEP = 11, MN = 12, T1 = 13, T2 = 16, M1 = 19, M2 = 20, JN = 21, J1 = 22, J2 = 23, FRIC = 24, REST = 25, VN = 26, MOST = 27;

export class Solver {
  gravity = 28;
  /** Contacts this step and last, and where each pair's run of contacts starts. */
  private c = new Float64Array(N * 4096);
  private old = new Float64Array(N * 4096);
  private at = new Map<number, number>();
  private oldAt = new Map<number, number>();
  count = 0;
  private oldCount = 0;
  /** Velocity and spin; movement and turn so far this step; one over mass, then inertia. */
  private v: Float64Array;
  private d: Float64Array;
  private im: Float64Array;
  private ii: Float64Array;
  private down: Float64Array;
  readonly moving: (Solid | null)[] = [null, null];

  constructor(most: number) {
    this.v = new Float64Array((most + 2) * 6);
    this.d = new Float64Array((most + 2) * 6);
    this.im = new Float64Array(most + 2);
    this.ii = new Float64Array((most + 2) * 6);
    this.down = new Float64Array(most + 2);
  }

  /** Start a step. The hole's wall moves at (wx, wy). */
  begin(wx: number, wy: number): void {
    for (const b of this.moving) if (b) b.slot = STILL;
    this.moving.length = 2;
    [this.c, this.old] = [this.old, this.c];
    [this.at, this.oldAt] = [this.oldAt, this.at];
    this.at.clear();
    this.oldCount = this.count;
    this.count = 0;
    this.v.fill(0, 0, 12);
    this.v[6] = wx;
    this.v[7] = wy;
  }

  /** Let a body move this step, falling with the usual gravity or its own. */
  add(b: Solid, gravity = this.gravity): void {
    const s = this.moving.length;
    this.down[s] = gravity;
    b.slot = s;
    this.moving.push(b);
    this.im[s] = 1 / b.mass;
    const m = b.m;
    const [i, j, k] = b.inv;
    const o = s * 6;
    this.ii[o] = m[0] * m[0] * i + m[1] * m[1] * j + m[2] * m[2] * k;
    this.ii[o + 1] = m[3] * m[3] * i + m[4] * m[4] * j + m[5] * m[5] * k;
    this.ii[o + 2] = m[6] * m[6] * i + m[7] * m[7] * j + m[8] * m[8] * k;
    this.ii[o + 3] = m[0] * m[3] * i + m[1] * m[4] * j + m[2] * m[5] * k;
    this.ii[o + 4] = m[0] * m[6] * i + m[1] * m[7] * j + m[2] * m[8] * k;
    this.ii[o + 5] = m[3] * m[6] * i + m[4] * m[7] * j + m[5] * m[8] * k;
    this.v[o] = b.vx;
    this.v[o + 1] = b.vy;
    this.v[o + 2] = b.vz;
    this.v[o + 3] = b.wx;
    this.v[o + 4] = b.wy;
    this.v[o + 5] = b.wz;
  }

  /** Mass felt at a point pushed along a direction. */
  private heft(s: number, rx: number, ry: number, rz: number, x: number, y: number, z: number): number {
    if (s < 2) return 0;
    const o = s * 6;
    const I = this.ii;
    const cx = ry * z - rz * y;
    const cy = rz * x - rx * z;
    const cz = rx * y - ry * x;
    return this.im[s] + cx * (I[o] * cx + I[o + 3] * cy + I[o + 4] * cz) + cy * (I[o + 3] * cx + I[o + 1] * cy + I[o + 5] * cz) + cz * (I[o + 4] * cx + I[o + 5] * cy + I[o + 2] * cz);
  }

  /** Add one contact at a point in the world. The normal points towards a. */
  contact(a: Solid, slot: number, b: Solid | null, id: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, sep: number, friction: number, bounce: number): void {
    const n = this.count++;
    if ((n + 1) * N > this.c.length) {
      const bigger = new Float64Array(this.c.length * 2);
      bigger.set(this.c);
      this.c = bigger;
    }
    const c = this.c;
    const o = n * N;
    const key = a.id * 4096 + id;
    if (!this.at.has(key)) this.at.set(key, n);
    const [rx, ry, rz] = [x - a.x, y - a.y, z - a.z];
    const [sx, sy, sz] = b ? [x - b.x, y - b.y, z - b.z] : [0, 0, 0];
    c[o + A] = a.slot;
    c[o + B] = slot;
    c[o + NX] = nx;
    c[o + NX + 1] = ny;
    c[o + NX + 2] = nz;
    c[o + RA] = rx;
    c[o + RA + 1] = ry;
    c[o + RA + 2] = rz;
    c[o + RB] = sx;
    c[o + RB + 1] = sy;
    c[o + RB + 2] = sz;
    c[o + SEP] = sep;
    // Two directions across the surface, for friction.
    let [tx, ty, tz] = Math.abs(nz) > 0.6 ? [nz, 0, -nx] : [-ny, nx, 0];
    const l = Math.hypot(tx, ty, tz);
    [tx, ty, tz] = [tx / l, ty / l, tz / l];
    const [ux, uy, uz] = [ny * tz - nz * ty, nz * tx - nx * tz, nx * ty - ny * tx];
    c[o + T1] = tx;
    c[o + T1 + 1] = ty;
    c[o + T1 + 2] = tz;
    c[o + T2] = ux;
    c[o + T2 + 1] = uy;
    c[o + T2 + 2] = uz;
    c[o + MN] = 1 / (this.heft(a.slot, rx, ry, rz, nx, ny, nz) + this.heft(slot, sx, sy, sz, nx, ny, nz));
    c[o + M1] = 1 / (this.heft(a.slot, rx, ry, rz, tx, ty, tz) + this.heft(slot, sx, sy, sz, tx, ty, tz));
    c[o + M2] = 1 / (this.heft(a.slot, rx, ry, rz, ux, uy, uz) + this.heft(slot, sx, sy, sz, ux, uy, uz));
    c[o + FRIC] = friction;
    c[o + REST] = bounce;
    c[o + VN] = this.speed(o, NX);
    c[o + JN] = c[o + J1] = c[o + J2] = c[o + MOST] = 0;
    // Begin from the push the same spot needed last step.
    const from = this.oldAt.get(key);
    if (from === undefined) return;
    const p = this.old;
    for (let i = from; i < this.oldCount && i < from + 16; i++) {
      const q = i * N;
      if (Math.abs(p[q + RA] - rx) + Math.abs(p[q + RA + 1] - ry) + Math.abs(p[q + RA + 2] - rz) > 0.12) continue;
      if (p[q + NX] * nx + p[q + NX + 1] * ny + p[q + NX + 2] * nz < 0.95) continue;
      c[o + JN] = p[q + JN];
      const [fx, fy, fz] = [0, 1, 2].map((k) => p[q + T1 + k] * p[q + J1] + p[q + T2 + k] * p[q + J2]);
      c[o + J1] = fx * tx + fy * ty + fz * tz;
      c[o + J2] = fx * ux + fy * uy + fz * uz;
      p[q + RA] = 1e9;
      break;
    }
  }

  /** How fast the two sides move apart along one of the contact's directions. */
  private speed(o: number, dir: number): number {
    const c = this.c;
    const v = this.v;
    const a = c[o] * 6;
    const b = c[o + 1] * 6;
    const x = v[a] + v[a + 4] * c[o + 7] - v[a + 5] * c[o + 6] - v[b] - v[b + 4] * c[o + 10] + v[b + 5] * c[o + 9];
    const y = v[a + 1] + v[a + 5] * c[o + 5] - v[a + 3] * c[o + 7] - v[b + 1] - v[b + 5] * c[o + 8] + v[b + 3] * c[o + 10];
    const z = v[a + 2] + v[a + 3] * c[o + 6] - v[a + 4] * c[o + 5] - v[b + 2] - v[b + 3] * c[o + 9] + v[b + 4] * c[o + 8];
    return x * c[o + dir] + y * c[o + dir + 1] + z * c[o + dir + 2];
  }

  private push(s: number, rx: number, ry: number, rz: number, x: number, y: number, z: number): void {
    if (s < 2) return;
    const v = this.v;
    const I = this.ii;
    const o = s * 6;
    const k = this.im[s];
    v[o] += x * k;
    v[o + 1] += y * k;
    v[o + 2] += z * k;
    const cx = ry * z - rz * y;
    const cy = rz * x - rx * z;
    const cz = rx * y - ry * x;
    v[o + 3] += I[o] * cx + I[o + 3] * cy + I[o + 4] * cz;
    v[o + 4] += I[o + 3] * cx + I[o + 1] * cy + I[o + 5] * cz;
    v[o + 5] += I[o + 4] * cx + I[o + 5] * cy + I[o + 2] * cz;
  }

  private both(o: number, x: number, y: number, z: number): void {
    const c = this.c;
    this.push(c[o], c[o + 5], c[o + 6], c[o + 7], x, y, z);
    this.push(c[o + 1], c[o + 8], c[o + 9], c[o + 10], -x, -y, -z);
  }

  private solve(apart: boolean): void {
    const c = this.c;
    const d = this.d;
    for (let o = 0; o < this.count * N; o += N) {
      let bias = 0;
      let soft = 1;
      const [nx, ny, nz] = [c[o + 2], c[o + 3], c[o + 4]];
      const a = c[o] * 6;
      const b = c[o + 1] * 6;
      const mx = d[a] + d[a + 4] * c[o + 7] - d[a + 5] * c[o + 6] - d[b] - d[b + 4] * c[o + 10] + d[b + 5] * c[o + 9];
      const my = d[a + 1] + d[a + 5] * c[o + 5] - d[a + 3] * c[o + 7] - d[b + 1] - d[b + 5] * c[o + 8] + d[b + 3] * c[o + 10];
      const mz = d[a + 2] + d[a + 3] * c[o + 6] - d[a + 4] * c[o + 5] - d[b + 2] - d[b + 3] * c[o + 9] + d[b + 4] * c[o + 8];
      const sep = c[o + SEP] + mx * nx + my * ny + mz * nz;
      if (sep > 0) bias = sep / H;
      else if (apart) {
        bias = Math.max(-MAX_PUSH, Math.min(0, sep + SLOP) * 0.15 / H);
        soft = 0.9;
      }
      const was = c[o + JN];
      const jn = Math.max(0, was - c[o + MN] * soft * (this.speed(o, NX) + bias) - (soft < 1 ? was * 0.03 : 0));
      c[o + JN] = jn;
      if (jn > c[o + MOST]) c[o + MOST] = jn;
      const k = jn - was;
      if (k) this.both(o, nx * k, ny * k, nz * k);
      const lim = jn * c[o + FRIC];
      const [f1, f2] = [c[o + J1], c[o + J2]];
      let g1 = f1 - c[o + M1] * this.speed(o, T1);
      let g2 = f2 - c[o + M2] * this.speed(o, T2);
      const g = Math.hypot(g1, g2);
      if (g > lim) {
        const s = lim / g;
        g1 *= s;
        g2 *= s;
      }
      c[o + J1] = g1;
      c[o + J2] = g2;
      g1 -= f1;
      g2 -= f2;
      this.both(o, c[o + 13] * g1 + c[o + 16] * g2, c[o + 14] * g1 + c[o + 17] * g2, c[o + 15] * g1 + c[o + 18] * g2);
    }
  }

  /** Solve every contact and move every body. */
  finish(): void {
    const { v, d, c } = this;
    const n = this.moving.length;
    d.fill(0, 0, n * 6);
    for (let sub = 0; sub < SUBSTEPS; sub++) {
      for (let s = 2; s < n; s++) v[s * 6 + 2] -= this.down[s] * H;
      for (let o = 0; o < this.count * N; o += N) {
        const [jn, j1, j2] = [c[o + JN], c[o + J1], c[o + J2]];
        if (jn) this.both(o, c[o + 2] * jn + c[o + 13] * j1 + c[o + 16] * j2, c[o + 3] * jn + c[o + 14] * j1 + c[o + 17] * j2, c[o + 4] * jn + c[o + 15] * j1 + c[o + 18] * j2);
      }
      this.solve(true);
      for (let i = 6; i < n * 6; i++) d[i] += v[i] * H;
      this.solve(false);
    }
    for (let o = 0; o < this.count * N; o += N) {
      if (!c[o + REST] || c[o + VN] > -1.5 || !c[o + MOST]) continue;
      const k = Math.max(0, -c[o + MN] * (this.speed(o, NX) + c[o + REST] * c[o + VN]));
      this.both(o, c[o + 2] * k, c[o + 3] * k, c[o + 4] * k);
    }
    for (let s = 2; s < n; s++) {
      const b = this.moving[s]!;
      const o = s * 6;
      const spin = Math.hypot(v[o + 3], v[o + 4], v[o + 5]);
      // Balls would roll for ever without a little drag.
      const ease = (spin > MAX_SPIN ? MAX_SPIN / spin : 1) * (b.shape === 'ball' ? 0.975 : 0.985);
      b.x += d[o];
      b.y += d[o + 1];
      b.z += d[o + 2];
      const fast = Math.hypot(v[o], v[o + 1]);
      const drag = fast > MAX_SLIDE ? MAX_SLIDE / fast : 0.997;
      b.vx = v[o] * drag;
      b.vy = v[o + 1] * drag;
      b.vz = Math.max(b.z < 0 ? -MAX_DROP : -MAX_FALL, Math.min(MAX_RISE, v[o + 2]));
      b.wx = v[o + 3] * ease;
      b.wy = v[o + 4] * ease;
      b.wz = v[o + 5] * ease;
      const [x, y, z, w] = b.q;
      const [tx, ty, tz] = [d[o + 3] / 2, d[o + 4] / 2, d[o + 5] / 2];
      const nx = x + tx * w + ty * z - tz * y;
      const ny = y + ty * w + tz * x - tx * z;
      const nz = z + tz * w + tx * y - ty * x;
      const nw = w - tx * x - ty * y - tz * z;
      const l = Math.hypot(nx, ny, nz, nw);
      b.q[0] = nx / l;
      b.q[1] = ny / l;
      b.q[2] = nz / l;
      b.q[3] = nw / l;
      setMatrix(b);
    }
  }
}
