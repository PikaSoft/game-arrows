import { Look, Piece, Plate, Shape, buildPlate } from './build';

/**
 * Candy mode: one hole, no clock and no rivals. Structures stand still until something under
 * them goes; then their pieces become loose bodies that tumble, pile up and fall in.
 *
 * Standing pieces cost nothing: each knows which pieces it stands on, and is let go when what
 * is left no longer holds its middle up. Loose pieces are boxes, cylinders and balls that touch
 * the plate and each other at their corners, which is enough for a convincing heap.
 */
export const STEP_HZ = 60;
const DT = 1 / STEP_HZ;
/** The hole's radius at the start and the end of every plate. */
export const R_START = 1;
export const R_END = 1.7;
/** How wide the hole is on plate 1, in metres, before it has eaten anything. */
const FIRST_WIDTH = 0.1;

const GRAVITY = 20;
const MAX_FALL = 18;
const FRICTION = 0.45;
/** Loose pieces this close to the rim are drawn in. */
const PULL_REACH = 1.1;
const PULL = 7;
/** Once this much is eaten, the hole pulls in whatever is left. */
export const FINISH_AT = 0.93;
const FINISH_PULL = 26;
/** ...and after this many seconds nothing is left waiting. */
const FINISH_TIME = 9;
/** Pieces are gone once they are this deep. */
export const DEPTH = 5;
/** Steps a loose piece can lie across the hole before it gives way. */
const SNAG_STEPS = 24;
const CELL = 1.3;

export const enum State {
  /** Part of a structure, never moved. */
  Standing,
  Loose,
  /** Was loose, now lying still. */
  Resting,
  /** In the hole, on its way down. */
  Falling,
  Gone,
}

export interface Body {
  id: number;
  shape: Shape;
  hx: number;
  hy: number;
  hz: number;
  look: Look;
  color: string;
  state: State;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Turn, as a quaternion and as a matrix (rows), and spin. */
  q: [number, number, number, number];
  m: Float64Array;
  wx: number;
  wy: number;
  wz: number;
  mass: number;
  invI: number;
  /** Radius of a ball that holds all of it. */
  reach: number;
  /** Corners in its own frame, and the radius of each (balls have one fat corner). */
  pts: number[];
  ptR: number;
  under: number[];
  over: number[];
  /** Steps until its footing is checked, or -1. */
  check: number;
  still: number;
  age: number;
  /** Steps spent lying across the hole. */
  snag: number;
}

export interface CandyEvents {
  /** Pieces that went into the hole. */
  eaten: Body[];
  /** Standing pieces that came loose. */
  broke: number;
  /** The last few pieces started to slide in. */
  finishing: boolean;
  cleared: boolean;
}

function pointsFor(p: Piece): number[] {
  const out: number[] = [];
  if (p.shape === 'ball') return [0, 0, 0];
  if (p.shape === 'box') {
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) out.push(a * p.hx, b * p.hy, c * p.hz);
    return out;
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const top = p.shape === 'gum' ? 0.5 : 1;
    out.push(Math.cos(a) * p.hx, Math.sin(a) * p.hy, -p.hz, Math.cos(a) * p.hx * top, Math.sin(a) * p.hy * top, p.hz);
  }
  return out;
}

function setMatrix(b: Body): void {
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

function bodyFrom(p: Piece, id: number): Body {
  const mass = 8 * p.hx * p.hy * p.hz * (p.shape === 'box' ? 1 : p.shape === 'ball' ? 0.55 : 0.75);
  const b: Body = {
    id, shape: p.shape, hx: p.hx, hy: p.hy, hz: p.hz, look: p.look, color: p.color, state: State.Standing,
    x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, q: [0, 0, Math.sin(p.yaw / 2), Math.cos(p.yaw / 2)], m: new Float64Array(9),
    wx: 0, wy: 0, wz: 0, mass, invI: 1 / (mass * (2 / 9) * (p.hx ** 2 + p.hy ** 2 + p.hz ** 2)),
    reach: p.shape === 'ball' ? p.hx : p.shape === 'box' ? Math.hypot(p.hx, p.hy, p.hz) : Math.hypot(p.hx, p.hz),
    pts: pointsFor(p), ptR: p.shape === 'ball' ? p.hx : 0, under: [], over: [], check: -1, still: 0, age: 0, snag: 0,
  };
  setMatrix(b);
  return b;
}

/** Places on the underside where a standing piece can be held up, as shares of its half-size. */
const FEET = [-0.9, -0.45, 0, 0.45, 0.9];

export class CandySim {
  readonly plate: Plate;
  readonly bodies: Body[];
  x = 0;
  y: number;
  r = R_START;
  /** Which way the hole is going, length 0 to 1. */
  mx = 0;
  my = 0;
  eatenCount = 0;
  finishing = false;
  over = false;
  private vx = 0;
  private vy = 0;
  private eatenMass = 0;
  private totalMass = 0;
  private finishLeft = FINISH_TIME;
  private events: CandyEvents = { eaten: [], broke: 0, finishing: false, cleared: false };
  // Which bodies are in each cell of a 3D grid, as linked lists.
  private nx: number;
  private nz: number;
  private head: Int32Array;
  private next: number[] = [];
  private who: number[] = [];
  private seen: Int32Array;
  private stamp = 0;

  constructor(readonly stage: number, plate: Plate = buildPlate(stage)) {
    this.plate = plate;
    this.bodies = plate.pieces.map(bodyFrom);
    this.y = plate.radius - 1.3;
    this.nx = Math.ceil((plate.radius * 2 + 2) / CELL) + 1;
    this.nz = Math.ceil((plate.height + 2) / CELL) + 1;
    this.head = new Int32Array(this.nx * this.nx * this.nz);
    this.seen = new Int32Array(this.bodies.length).fill(-1);
    for (const b of this.bodies) this.totalMass += b.mass;
    for (const a of this.bodies) {
      if (a.z - a.hz < 0.02) continue;
      for (const b of this.bodies) {
        if (Math.abs(a.z - a.hz - b.z - b.hz) > 0.02 || Math.hypot(a.x - b.x, a.y - b.y) > a.reach + b.reach) continue;
        a.under.push(b.id);
        b.over.push(a.id);
      }
    }
  }

  /** Share of the plate eaten, 0 to 1. */
  get eaten(): number {
    return this.eatenCount === this.bodies.length ? 1 : this.eatenMass / this.totalMass;
  }

  setMove(dx: number, dy: number): void {
    const len = Math.max(1, Math.hypot(dx, dy));
    this.mx = dx / len;
    this.my = dy / len;
  }

  /** True when what is under a standing piece still holds up its middle. */
  held(a: Body): boolean {
    let [u0, u1, v0, v1] = [9, -9, 9, -9];
    const ground = a.z - a.hz < 0.02;
    for (const fu of FEET) {
      for (const fv of FEET) {
        if (a.shape !== 'box' && fu * fu + fv * fv > 1) continue;
        const lx = fu * a.hx;
        const ly = fv * a.hy;
        const px = a.x + a.m[0] * lx + a.m[1] * ly;
        const py = a.y + a.m[3] * lx + a.m[4] * ly;
        let ok = false;
        if (ground) ok = (px - this.x) ** 2 + (py - this.y) ** 2 > this.r * this.r;
        else {
          for (const i of a.under) {
            const b = this.bodies[i];
            if (b.state !== State.Standing) continue;
            const dx = px - b.x;
            const dy = py - b.y;
            const u = b.m[0] * dx + b.m[3] * dy;
            const v = b.m[1] * dx + b.m[4] * dy;
            if (b.shape === 'box' ? Math.abs(u) <= b.hx + 0.03 && Math.abs(v) <= b.hy + 0.03 : u * u + v * v <= (b.hx + 0.03) ** 2) {
              ok = true;
              break;
            }
          }
        }
        if (!ok) continue;
        u0 = Math.min(u0, fu);
        u1 = Math.max(u1, fu);
        v0 = Math.min(v0, fv);
        v1 = Math.max(v1, fv);
      }
    }
    return u0 <= 0 && u1 >= 0 && v0 <= 0 && v1 >= 0;
  }

  /** Let a piece go, along with anything lying on it. What stands on it is checked shortly after. */
  private loosen(b: Body): void {
    if (b.state !== State.Standing && b.state !== State.Resting) return;
    if (b.state === State.Standing) {
      this.events.broke++;
      for (const i of b.over) {
        const o = this.bodies[i];
        if (o.state === State.Standing && o.check < 0) o.check = 2;
      }
    }
    b.state = State.Loose;
    b.still = 0;
    b.age = 0;
    for (const o of this.bodies) {
      if (o.state !== State.Resting || o.z < b.z) continue;
      const gap = o.reach + b.reach;
      if ((o.x - b.x) ** 2 + (o.y - b.y) ** 2 + (o.z - b.z) ** 2 < gap * gap) this.loosen(o);
    }
  }

  step(): CandyEvents {
    const ev: CandyEvents = (this.events = { eaten: [], broke: 0, finishing: false, cleared: false });
    if (this.over) return ev;

    // The hole eases into its speed and swells as it eats.
    const speed = 6 + this.r;
    this.vx += (this.mx * speed - this.vx) * 0.2;
    this.vy += (this.my * speed - this.vy) * 0.2;
    const [ox, oy] = [this.x, this.y];
    this.x += this.vx * DT;
    this.y += this.vy * DT;
    const out = Math.hypot(this.x, this.y);
    const lim = this.plate.radius - 0.6;
    if (out > lim) {
      this.x *= lim / out;
      this.y *= lim / out;
    }
    const [hx, hy] = [this.x - ox, this.y - oy];
    this.r = Math.min(R_START + (R_END - R_START) * Math.min(1, this.eaten / FINISH_AT), this.r + 0.5 * DT);

    for (const b of this.bodies) {
      if (b.state === State.Standing) {
        const near = b.z - b.hz < 0.02 && (b.x - this.x) ** 2 + (b.y - this.y) ** 2 < (this.r + 0.1) ** 2;
        if ((near || (b.check >= 0 && b.check-- === 0)) && !this.held(b)) this.loosen(b);
      } else if (b.state === State.Resting) {
        if ((b.x - this.x) ** 2 + (b.y - this.y) ** 2 < (this.r + b.reach * 0.8) ** 2) this.loosen(b);
      }
    }

    this.fillGrid();
    for (const b of this.bodies) {
      if (b.state === State.Loose) this.moveLoose(b);
      else if (b.state === State.Falling) this.moveFalling(b, hx, hy);
    }

    if (!this.finishing && (this.eaten >= FINISH_AT || this.bodies.length - this.eatenCount <= 3)) {
      this.finishing = true;
      ev.finishing = true;
      for (const b of this.bodies) this.loosen(b);
    }
    if (this.finishing) {
      this.finishLeft -= DT;
      if (this.finishLeft < 0) for (const b of this.bodies) if (b.state < State.Falling) this.swallow(b);
      if (this.bodies.every((b) => b.state === State.Gone)) {
        this.over = true;
        ev.cleared = true;
      }
    }
    return ev;
  }

  private swallow(b: Body): void {
    b.state = State.Falling;
    this.eatenCount++;
    this.eatenMass += b.mass;
    this.events.eaten.push(b);
  }

  // ---------- Loose pieces ----------
  private moveLoose(b: Body): void {
    b.age++;
    b.vz = Math.max(-MAX_FALL, b.vz - GRAVITY * DT);
    const dx = this.x - b.x;
    const dy = this.y - b.y;
    const d = Math.hypot(dx, dy) || 1e-6;
    if (this.finishing || (d < this.r + PULL_REACH && b.z < 2)) {
      const a = (this.finishing ? FINISH_PULL : PULL) * DT;
      b.vx += (dx / d) * a;
      b.vy += (dy / d) * a;
      if (this.finishing) {
        const v = Math.hypot(b.vx, b.vy);
        if (v > 14) {
          b.vx *= 14 / v;
          b.vy *= 14 / v;
        }
      }
    }
    b.vx *= 0.995;
    b.vy *= 0.995;
    b.wx *= 0.98;
    b.wy *= 0.98;
    b.wz *= 0.98;
    this.touchPlate(b);
    this.touchOthers(b);
    this.drift(b);

    if (b.z < -0.12 && Math.hypot(b.x - this.x, b.y - this.y) < this.r) return this.swallow(b);
    // Something a little too wide that lies right across the hole tips up and slips in.
    b.snag = d < this.r * 0.6 && b.z < b.reach ? b.snag + 1 : 0;
    if (b.snag > SNAG_STEPS) {
      const flat = b.hx > b.hy;
      b.wx += b.m[flat ? 1 : 0] * 6;
      b.wy += b.m[flat ? 4 : 3] * 6;
      return this.swallow(b);
    }
    // Lie still once it has all but stopped. Something that jitters for a while is stopped too.
    const slow = b.vx ** 2 + b.vy ** 2 + b.vz ** 2 + (b.wx ** 2 + b.wy ** 2 + b.wz ** 2) * 0.1;
    if (slow < 0.12 || (b.age > 240 && slow < 0.8)) b.still++;
    else b.still = 0;
    if (b.still > 14 && !this.finishing && d > this.r + b.reach * 0.8) {
      b.state = State.Resting;
      b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0;
    }
  }

  /** In the hole: carried along with it, kept inside its wall, and gone at the bottom. */
  private moveFalling(b: Body, hx: number, hy: number): void {
    b.vz = Math.max(-MAX_FALL, b.vz - GRAVITY * DT);
    b.x += hx;
    b.y += hy;
    const dx = b.x - this.x;
    const dy = b.y - this.y;
    const d = Math.hypot(dx, dy);
    const room = Math.max(0, this.r - Math.min(b.hx, b.hy, b.hz) - 0.1);
    if (d > room) {
      b.x += (this.x + (dx / d) * room - b.x) * 0.25;
      b.y += (this.y + (dy / d) * room - b.y) * 0.25;
      b.vx *= 0.8;
      b.vy *= 0.8;
    }
    this.drift(b);
    if (b.z < -DEPTH) b.state = State.Gone;
  }

  private drift(b: Body): void {
    b.x += b.vx * DT;
    b.y += b.vy * DT;
    b.z += b.vz * DT;
    const spin = Math.hypot(b.wx, b.wy, b.wz);
    if (spin > 14) {
      b.wx *= 14 / spin;
      b.wy *= 14 / spin;
      b.wz *= 14 / spin;
    }
    const [x, y, z, w] = b.q;
    const h = DT / 2;
    const nx = x + h * (b.wx * w + b.wy * z - b.wz * y);
    const ny = y + h * (b.wy * w + b.wz * x - b.wx * z);
    const nz = z + h * (b.wz * w + b.wx * y - b.wy * x);
    const nw = w - h * (b.wx * x + b.wy * y + b.wz * z);
    const l = Math.hypot(nx, ny, nz, nw);
    b.q[0] = nx / l;
    b.q[1] = ny / l;
    b.q[2] = nz / l;
    b.q[3] = nw / l;
    setMatrix(b);
  }

  /** Corners against the plate, the rim of the hole and the edge of the plate. */
  private touchPlate(b: Body): void {
    const out = Math.hypot(b.x, b.y);
    const lim = this.plate.radius - 0.3 - b.reach * 0.5;
    if (out > lim) {
      const [nx, ny] = [-b.x / out, -b.y / out];
      b.x += nx * (out - lim);
      b.y += ny * (out - lim);
      const v = b.vx * nx + b.vy * ny;
      if (v < 0) {
        b.vx -= nx * v * 1.2;
        b.vy -= ny * v * 1.2;
      }
    }
    if (b.z > b.reach) return;
    const m = b.m;
    let push = 0;
    for (let i = 0; i < b.pts.length; i += 3) {
      const rx = m[0] * b.pts[i] + m[1] * b.pts[i + 1] + m[2] * b.pts[i + 2];
      const ry = m[3] * b.pts[i] + m[4] * b.pts[i + 1] + m[5] * b.pts[i + 2];
      const rz = m[6] * b.pts[i] + m[7] * b.pts[i + 1] + m[8] * b.pts[i + 2] - b.ptR;
      const deep = -(b.z + rz);
      if (deep <= 0) continue;
      const dx = this.x - (b.x + rx);
      const dy = this.y - (b.y + ry);
      const d = Math.hypot(dx, dy) || 1e-6;
      const side = d - this.r;
      if (side <= 0) continue;
      if (side < deep) {
        // Hanging into the hole: the wall pushes it back over the opening.
        this.bounce(b, null, rx, ry, rz, dx / d, dy / d, 0);
        b.x += (dx / d) * side * 0.4;
        b.y += (dy / d) * side * 0.4;
      } else {
        this.bounce(b, null, rx, ry, rz, 0, 0, 1);
        push = Math.max(push, deep);
      }
    }
    b.z += Math.max(0, push - 0.005) * 0.6;
  }

  /**
   * Stop two bodies closing at a point (relative to a's middle), with friction. The normal
   * points towards a. With no b, or one that isn't loose, a takes the whole change.
   */
  private bounce(a: Body, b: Body | null, rx: number, ry: number, rz: number, nx: number, ny: number, nz: number): number {
    let vx = a.vx + a.wy * rz - a.wz * ry;
    let vy = a.vy + a.wz * rx - a.wx * rz;
    let vz = a.vz + a.wx * ry - a.wy * rx;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    const both = b !== null && b.state === State.Loose;
    if (both) {
      sx = a.x + rx - b.x;
      sy = a.y + ry - b.y;
      sz = a.z + rz - b.z;
      vx -= b.vx + b.wy * sz - b.wz * sy;
      vy -= b.vy + b.wz * sx - b.wx * sz;
      vz -= b.vz + b.wx * sy - b.wy * sx;
    }
    const vn = vx * nx + vy * ny + vz * nz;
    if (vn >= 0) return 0;
    const heft = (ux: number, uy: number, uz: number): number => {
      let k = 1 / a.mass + ((ry * uz - rz * uy) ** 2 + (rz * ux - rx * uz) ** 2 + (rx * uy - ry * ux) ** 2) * a.invI;
      if (both) k += 1 / b.mass + ((sy * uz - sz * uy) ** 2 + (sz * ux - sx * uz) ** 2 + (sx * uy - sy * ux) ** 2) * b.invI;
      return k;
    };
    const jn = ((vn < -2 ? 1.15 : 1) * -vn) / heft(nx, ny, nz);
    let [jx, jy, jz] = [nx * jn, ny * jn, nz * jn];
    const tx = vx - nx * vn;
    const ty = vy - ny * vn;
    const tz = vz - nz * vn;
    const t = Math.hypot(tx, ty, tz);
    if (t > 1e-4) {
      const mu = this.finishing ? 0.05 : FRICTION;
      const jt = Math.min(mu * jn, t / heft(tx / t, ty / t, tz / t)) / t;
      jx -= tx * jt;
      jy -= ty * jt;
      jz -= tz * jt;
    }
    a.vx += jx / a.mass;
    a.vy += jy / a.mass;
    a.vz += jz / a.mass;
    a.wx += (ry * jz - rz * jy) * a.invI;
    a.wy += (rz * jx - rx * jz) * a.invI;
    a.wz += (rx * jy - ry * jx) * a.invI;
    if (both) {
      b.vx -= jx / b.mass;
      b.vy -= jy / b.mass;
      b.vz -= jz / b.mass;
      b.wx -= (sy * jz - sz * jy) * b.invI;
      b.wy -= (sz * jx - sx * jz) * b.invI;
      b.wz -= (sx * jy - sy * jx) * b.invI;
    }
    return jn;
  }

  // ---------- Touching each other ----------
  private cell(v: number, n: number, from: number): number {
    return Math.max(0, Math.min(n - 1, Math.floor((v - from) / CELL)));
  }

  private eachCell(b: Body, fn: (c: number) => void): void {
    const from = -this.plate.radius - 1;
    const m = b.m;
    const ball = b.shape === 'ball';
    const ex = ball ? b.hx : Math.abs(m[0]) * b.hx + Math.abs(m[1]) * b.hy + Math.abs(m[2]) * b.hz;
    const ey = ball ? b.hx : Math.abs(m[3]) * b.hx + Math.abs(m[4]) * b.hy + Math.abs(m[5]) * b.hz;
    const ez = ball ? b.hx : Math.abs(m[6]) * b.hx + Math.abs(m[7]) * b.hy + Math.abs(m[8]) * b.hz;
    const x1 = this.cell(b.x + ex, this.nx, from);
    const y1 = this.cell(b.y + ey, this.nx, from);
    const z1 = this.cell(b.z + ez, this.nz, -1);
    for (let z = this.cell(b.z - ez, this.nz, -1); z <= z1; z++) {
      for (let y = this.cell(b.y - ey, this.nx, from); y <= y1; y++) {
        for (let x = this.cell(b.x - ex, this.nx, from); x <= x1; x++) fn((z * this.nx + y) * this.nx + x);
      }
    }
  }

  private fillGrid(): void {
    this.head.fill(-1);
    this.next.length = this.who.length = 0;
    for (const b of this.bodies) {
      if (b.state >= State.Falling) continue;
      this.eachCell(b, (c) => {
        this.next.push(this.head[c]);
        this.who.push(b.id);
        this.head[c] = this.who.length - 1;
      });
    }
  }

  private touchOthers(a: Body): void {
    const mark = ++this.stamp;
    this.seen[a.id] = mark;
    this.eachCell(a, (c) => {
      for (let e = this.head[c]; e >= 0; e = this.next[e]) {
        const b = this.bodies[this.who[e]];
        if (this.seen[b.id] === mark) continue;
        this.seen[b.id] = mark;
        if (b.state >= State.Falling) continue;
        const gap = a.reach + b.reach;
        if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2 > gap * gap) continue;
        // Each loose pair is met twice, once from each side, so a's corners are enough. Still
        // things never look for themselves, so their corners are tried here too.
        this.corners(a, b, a);
        if (b.state !== State.Loose) this.corners(b, a, a);
      }
    });
  }

  /** The corners of p against the solid of s. `a` is the loose one that must give way. */
  private corners(p: Body, s: Body, a: Body): void {
    const pm = p.m;
    const sm = s.m;
    let most = 0;
    let [ux, uy, uz] = [0, 0, 0];
    for (let i = 0; i < p.pts.length; i += 3) {
      const wx = p.x + pm[0] * p.pts[i] + pm[1] * p.pts[i + 1] + pm[2] * p.pts[i + 2];
      const wy = p.y + pm[3] * p.pts[i] + pm[4] * p.pts[i + 1] + pm[5] * p.pts[i + 2];
      const wz = p.z + pm[6] * p.pts[i] + pm[7] * p.pts[i + 1] + pm[8] * p.pts[i + 2];
      const dx = wx - s.x;
      const dy = wy - s.y;
      const dz = wz - s.z;
      let deep = 0;
      let [nx, ny, nz] = [0, 0, 0];
      if (s.shape === 'ball') {
        const d = Math.hypot(dx, dy, dz) || 1e-6;
        deep = s.hx + p.ptR - d;
        if (deep <= 0) continue;
        [nx, ny, nz] = [dx / d, dy / d, dz / d];
      } else {
        const lx = sm[0] * dx + sm[3] * dy + sm[6] * dz;
        const ly = sm[1] * dx + sm[4] * dy + sm[7] * dz;
        const lz = sm[2] * dx + sm[5] * dy + sm[8] * dz;
        const gz = s.hz + p.ptR - Math.abs(lz);
        if (gz <= 0) continue;
        let [ax, ay, az] = [0, 0, 0];
        if (s.shape === 'box') {
          const gx = s.hx + p.ptR - Math.abs(lx);
          const gy = s.hy + p.ptR - Math.abs(ly);
          if (gx <= 0 || gy <= 0) continue;
          if (gz <= gx && gz <= gy) [deep, az] = [gz, Math.sign(lz) || 1];
          else if (gx <= gy) [deep, ax] = [gx, Math.sign(lx) || 1];
          else [deep, ay] = [gy, Math.sign(ly) || 1];
        } else {
          const d = Math.hypot(lx, ly) || 1e-6;
          const gr = s.hx + p.ptR - d;
          if (gr <= 0) continue;
          if (gz <= gr) [deep, az] = [gz, Math.sign(lz) || 1];
          else [deep, ax, ay] = [gr, lx / d, ly / d];
        }
        nx = sm[0] * ax + sm[1] * ay + sm[2] * az;
        ny = sm[3] * ax + sm[4] * ay + sm[5] * az;
        nz = sm[6] * ax + sm[7] * ay + sm[8] * az;
      }
      const other = a === p ? s : p;
      if (a !== p) [nx, ny, nz] = [-nx, -ny, -nz];
      const hit = this.bounce(a, other, wx - a.x, wy - a.y, wz - a.z, nx, ny, nz);
      // A hard enough knock breaks a structure, or stirs something lying about.
      if (other.state === State.Standing ? hit > other.mass * 2.6 : other.state === State.Resting && hit > other.mass * 0.9) {
        this.loosen(other);
        const k = (0.5 * hit) / other.mass;
        other.vx -= nx * k;
        other.vy -= ny * k;
        other.vz -= nz * k;
      }
      if (deep > most) [most, ux, uy, uz] = [deep, nx, ny, nz];
    }
    if (most > 0.01) {
      const k = Math.min(0.12, (most - 0.01) * 0.4) * (s.state === State.Loose && p.state === State.Loose ? 0.6 : 1);
      a.x += ux * k;
      a.y += uy * k;
      a.z += uz * k;
    }
  }
}

/** How wide the hole really is, in metres: each plate starts where the last one left off. */
export const widthOf = (stage: number, r: number): number => FIRST_WIDTH * Math.pow(R_END / R_START, stage - 1) * (r / R_START);

/** A width in words, from centimetres to light years. */
export function widthText(m: number): string {
  const n = (v: number) => (v >= 100 ? Math.round(v).toLocaleString('en-CA') : v >= 10 ? v.toFixed(0) : v.toFixed(1));
  if (m < 1) return `${n(m * 100)} cm`;
  if (m < 1000) return `${n(m)} m`;
  if (m < 1e9) return `${n(m / 1000)} km`;
  if (m < 9.46e15) return `${n(m / 1e9)} million km`;
  const ly = m / 9.46e15;
  return ly < 1e6 ? `${n(ly)} light years` : ly < 1e12 ? `${n(ly / 1e6)} million light years` : 'Bigger than everything';
}
