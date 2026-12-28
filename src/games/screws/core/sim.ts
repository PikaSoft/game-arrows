import { LINE_UP, PLATE_R, Pt, ScrewsLayout, SCREW_R } from './types';

/**
 * Unscrewed rules and physics. No drawing and no clock: the UI calls step() at a fixed
 * rate. Once everything is at rest the sim sleeps, so waiting between moves changes
 * nothing, and the same moves from rest always give the same result. Only + - * / and
 * sqrt are used, which every browser rounds the same way; that is why each plate keeps
 * its rotation as a unit vector instead of an angle.
 */

export const STEP_HZ = 120;
const DT = 1 / STEP_HZ;
const GRAVITY = 22;
const MAX_SPEED = 12;
const MAX_SPIN = 7;
const ITERATIONS = 8;
const BOUNCE = 0.18;
/** Below this closing speed a contact does not bounce. */
const BOUNCE_MIN = 1.5;
const FRICTION = 0.2;
const SLOP = 0.004;
const PUSH = 0.35;
/** Share of its speed a plate keeps each step, falling free and turning on a screw. */
const DRAG = 0.998;
const HINGE_DRAG = 0.965;
/** Leans a plate balanced exactly above its screw to one side, so it always swings down. */
const NUDGE = 0.25;
/** Everything must stay within REST_MOVE for this many steps to count as at rest. */
const REST_STEPS = 24;
const REST_MOVE = 0.02;
/** Put to sleep this long after a move even if something still creeps. */
const MAX_STEPS = STEP_HZ * 6;
/** A plate whose every corner is this far below the last row has left the board. */
const EXIT = 1.6;
/** A plate edge may overlap a hole by this much before it blocks it. */
const GRAZE = 0.05;

interface Pin {
  /** Board hole the screw is in. */
  hole: number;
  /** Point of the plate under the screw, in the plate's own coordinates. */
  lx: number;
  ly: number;
}

export interface Plate {
  /** Index in the layout. */
  id: number;
  layer: number;
  /** Shape about the centre of mass. Shared between clones; never changed. */
  parts: Pt[][];
  holes: Pt[];
  mass: number;
  inertia: number;
  /** Distance from the centre to the farthest point of the core. */
  reach: number;
  /** Centre of mass, and rotation as (cos, sin). */
  x: number;
  y: number;
  c: number;
  s: number;
  vx: number;
  vy: number;
  spin: number;
  pins: Pin[];
  /** Kept while the plate is held still by two screws, so it is not worked out every step. */
  body: Body | null;
}

/** A plate as the solver of contacts sees it: what it turns about and how easily. */
interface Body {
  p: Plate;
  /** Centre of rotation: the screw it hangs on, or its centre of mass. */
  ox: number;
  oy: number;
  im: number;
  ii: number;
  parts: Pt[][];
}

interface Contact {
  a: Body;
  b: Body | null;
  x: number;
  y: number;
  nx: number;
  ny: number;
  depth: number;
  jn: number;
  jt: number;
  bounce: number;
}

export interface StepEvents {
  /** Plates that left the board on this step. */
  dropped: Plate[];
  /** Closing speed of the hardest knock. */
  knock: number;
  settled: boolean;
}

export class ScrewsSim {
  plates: Plate[];
  /** Whether each board hole has a screw in it. */
  screwed: boolean[];
  asleep = false;
  /** Steps taken since the last move. */
  awake = 0;

  private restFor = 0;
  private rest: number[] = [];

  constructor(readonly layout: ScrewsLayout) {
    this.screwed = layout.holes.map((_, i) => layout.screws.includes(i));
    this.plates = layout.plates.map((spec, id) => makePlate(spec.parts, spec.holes, spec.layer, id));
    for (const p of this.plates) {
      for (const h of layout.screws) {
        if (this.fit(p, h) === 'hole') this.pin(p, h);
      }
    }
    this.asleep = this.plates.every((p) => p.pins.length > 1);
  }

  clone(): ScrewsSim {
    const s = Object.create(ScrewsSim.prototype) as ScrewsSim;
    Object.assign(s, this);
    s.plates = this.plates.map((p) => ({ ...p, pins: p.pins.slice(), body: null }));
    s.screwed = this.screwed.slice();
    s.rest = this.rest.slice();
    return s;
  }

  get won(): boolean {
    return this.plates.length === 0;
  }

  /** How plate `p` sits over a board hole. */
  private fit(p: Plate, hole: number): 'clear' | 'hole' | 'covered' {
    const [hx, hy] = this.layout.holes[hole];
    const dx = hx - p.x;
    const dy = hy - p.y;
    const far = p.reach + PLATE_R + SCREW_R;
    if (dx * dx + dy * dy > far * far) return 'clear';
    const lx = dx * p.c + dy * p.s;
    const ly = dy * p.c - dx * p.s;
    for (const [x, y] of p.holes) {
      if ((x - lx) * (x - lx) + (y - ly) * (y - ly) < LINE_UP * LINE_UP) return 'hole';
    }
    const near = PLATE_R + SCREW_R - GRAZE;
    return p.parts.some((q) => inside(q, lx, ly) || dist2(q, lx, ly) < near * near) ? 'covered' : 'clear';
  }

  /** Can a screw go into this board hole right now? */
  open(hole: number): boolean {
    return this.screwed[hole] === false && this.plates.every((p) => this.fit(p, hole) !== 'covered');
  }

  /** Would a screw in this hole go through no plate at all? */
  holdsNothing(hole: number): boolean {
    return this.plates.every((p) => this.fit(p, hole) === 'clear');
  }

  openHoles(): number[] {
    return this.screwed.flatMap((_, i) => (this.open(i) ? [i] : []));
  }

  canMove(from: number, to: number): boolean {
    return this.screwed[from] === true && this.open(to);
  }

  /** At rest, plates left, and no hole for any screw to go to. */
  get stuck(): boolean {
    return this.asleep && !this.won && this.openHoles().length === 0;
  }

  move(from: number, to: number): boolean {
    if (!this.canMove(from, to)) return false;
    // A sleeping board only wakes if the move takes away or adds something that matters.
    let wake = !this.asleep;
    for (const p of this.plates) {
      const held = p.pins.length;
      if (held < 2 && (this.near(p, from) || this.near(p, to))) wake = true;
      if (held === 2 && p.pins.some((q) => q.hole === from)) wake = true;
      if (this.fit(p, to) === 'hole') this.pin(p, to);
      p.pins = p.pins.filter((q) => q.hole !== from);
      p.body = null;
      if (p.pins.length > 1) p.vx = p.vy = p.spin = 0;
      else if (p.pins.length === 1) p.vx = p.vy = 0;
      // A little spin keeps a level plate from balancing on a single screw.
      else if (held > 0) p.spin += p.id % 2 ? 0.25 : -0.25;
    }
    this.screwed[from] = false;
    this.screwed[to] = true;
    if (!wake) return true;
    this.awake = 0;
    this.asleep = false;
    this.markRest();
    return true;
  }

  /** Is this hole close enough to a plate for a screw there to touch or hold it? */
  private near(p: Plate, hole: number): boolean {
    const [hx, hy] = this.layout.holes[hole];
    const dx = hx - p.x;
    const dy = hy - p.y;
    const lx = dx * p.c + dy * p.s;
    const ly = dy * p.c - dx * p.s;
    const reach = PLATE_R + SCREW_R + 0.05;
    return p.parts.some((q) => inside(q, lx, ly) || dist2(q, lx, ly) < reach * reach);
  }

  private pin(p: Plate, hole: number): void {
    const [hx, hy] = this.layout.holes[hole];
    const dx = hx - p.x;
    const dy = hy - p.y;
    p.pins.push({ hole, lx: dx * p.c + dy * p.s, ly: dy * p.c - dx * p.s });
  }

  private body(p: Plate): Body {
    if (p.body) return p.body;
    const parts = p.parts.map((q) => q.map(([x, y]): Pt => [p.x + x * p.c - y * p.s, p.y + x * p.s + y * p.c]));
    if (p.pins.length > 1) return (p.body = { p, ox: p.x, oy: p.y, im: 0, ii: 0, parts });
    if (p.pins.length === 0) return { p, ox: p.x, oy: p.y, im: 1 / p.mass, ii: 1 / p.inertia, parts };
    const [ox, oy] = this.layout.holes[p.pins[0].hole];
    return { p, ox, oy, im: 0, ii: 1 / hingeInertia(p), parts };
  }

  /** Advance by 1 / STEP_HZ seconds. */
  step(): StepEvents {
    const ev: StepEvents = { dropped: [], knock: 0, settled: false };
    if (this.asleep) return ev;
    this.awake++;

    for (const p of this.plates) {
      if (p.pins.length > 1) continue;
      if (p.pins.length === 1) {
        const [ox, oy] = this.layout.holes[p.pins[0].hole];
        let arm = p.x - ox;
        if (p.y < oy && arm < NUDGE && arm > -NUDGE) arm = arm < 0 ? -NUDGE : NUDGE;
        p.spin = (p.spin + ((arm * GRAVITY * p.mass) / hingeInertia(p)) * DT) * HINGE_DRAG;
      } else {
        p.vy += GRAVITY * DT;
        p.vx *= DRAG;
        p.spin *= DRAG;
        const v2 = p.vx * p.vx + p.vy * p.vy;
        if (v2 > MAX_SPEED * MAX_SPEED) {
          const k = MAX_SPEED / Math.sqrt(v2);
          p.vx *= k;
          p.vy *= k;
        }
      }
      p.spin = p.spin > MAX_SPIN ? MAX_SPIN : p.spin < -MAX_SPIN ? -MAX_SPIN : p.spin;
    }

    const contacts = this.contacts();
    for (const k of contacts) {
      const vn = closing(k);
      if (vn > ev.knock) ev.knock = vn;
      k.bounce = vn > BOUNCE_MIN ? vn * BOUNCE : 0;
    }
    for (let pass = 0; pass < ITERATIONS; pass++) for (const k of contacts) solve(k);
    for (const k of contacts) separate(k);

    for (const p of this.plates) {
      if (p.pins.length > 1) continue;
      p.x += p.vx * DT;
      p.y += p.vy * DT;
      turn(p, p.spin * DT);
      this.hold(p);
    }

    const floor = this.layout.rows - 1 + EXIT;
    this.plates = this.plates.filter((p) => {
      if (p.pins.length || p.y < floor) return true;
      if (p.parts.some((q) => q.some(([x, y]) => p.y + x * p.s + y * p.c < floor))) return true;
      ev.dropped.push(p);
      return false;
    });
    if (ev.dropped.length) this.markRest();
    this.checkRest(ev);
    return ev;
  }

  /** Step until everything is at rest. Returns the steps taken. */
  settle(): number {
    let n = 0;
    while (!this.asleep) {
      this.step();
      n++;
    }
    return n;
  }

  /** Keep a hanging plate exactly on its screw. */
  private hold(p: Plate): void {
    if (p.pins.length !== 1) return;
    const { hole, lx, ly } = p.pins[0];
    const [ox, oy] = this.layout.holes[hole];
    p.x = ox - (lx * p.c - ly * p.s);
    p.y = oy - (lx * p.s + ly * p.c);
  }

  private markRest(): void {
    this.restFor = 0;
    this.rest = this.plates.flatMap((p) => [p.x, p.y, p.c, p.s]);
  }

  private checkRest(ev: StepEvents): void {
    let still = true;
    for (let i = 0; i < this.plates.length && still; i++) {
      const p = this.plates[i];
      const dx = p.x - this.rest[i * 4];
      const dy = p.y - this.rest[i * 4 + 1];
      const dc = (p.c - this.rest[i * 4 + 2]) * p.reach;
      const ds = (p.s - this.rest[i * 4 + 3]) * p.reach;
      still = dx * dx + dy * dy + dc * dc + ds * ds < REST_MOVE * REST_MOVE;
    }
    if (still) this.restFor++;
    else this.markRest();
    if (this.plates.some((p) => p.pins.length < 2) && this.restFor < REST_STEPS && this.awake < MAX_STEPS) return;
    this.asleep = true;
    for (const p of this.plates) p.vx = p.vy = p.spin = 0;
    ev.settled = true;
  }

  private contacts(): Contact[] {
    const out: Contact[] = [];
    const bodies = this.plates.map((p) => this.body(p));
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      if (a.ii > 0) {
        for (let h = 0; h < this.screwed.length; h++) {
          if (!this.screwed[h] || a.p.pins.some((q) => q.hole === h)) continue;
          const [x, y] = this.layout.holes[h];
          const far = a.p.reach + PLATE_R + SCREW_R;
          if ((x - a.p.x) * (x - a.p.x) + (y - a.p.y) * (y - a.p.y) > far * far) continue;
          for (const q of a.parts) touch(out, a, null, q, x, y, PLATE_R, SCREW_R, false);
        }
      }
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j];
        if (a.p.layer !== b.p.layer || (a.ii === 0 && b.ii === 0)) continue;
        const far = a.p.reach + b.p.reach + PLATE_R * 2;
        const dx = b.p.x - a.p.x;
        const dy = b.p.y - a.p.y;
        if (dx * dx + dy * dy > far * far) continue;
        for (const q of a.parts) {
          for (const r of b.parts) {
            for (const [x, y] of r) touch(out, a, b, q, x, y, PLATE_R, PLATE_R, false);
            for (const [x, y] of q) touch(out, a, b, r, x, y, PLATE_R, PLATE_R, true);
          }
        }
      }
    }
    return out;
  }
}

function makePlate(parts: Pt[][], holes: Pt[], layer: number, id: number): Plate {
  // Weigh each part by its area and sit its mass at the middle of its corners.
  let mass = 0;
  let mx = 0;
  let my = 0;
  const lumps = parts.map((q) => {
    let area = 0;
    let round = 0;
    let x = 0;
    let y = 0;
    q.forEach(([ax, ay], i) => {
      const [bx, by] = q[(i + 1) % q.length];
      area += (ax * by - bx * ay) / 2;
      round += Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
      x += ax / q.length;
      y += ay / q.length;
    });
    const m = (area < 0 ? -area : area) + round * PLATE_R + 3.14 * PLATE_R * PLATE_R;
    mass += m;
    mx += m * x;
    my += m * y;
    return { m, q };
  });
  mx /= mass;
  my /= mass;
  let inertia = 0;
  let far = 0;
  for (const { m, q } of lumps) {
    for (const [x, y] of q) {
      const d2 = (x - mx) * (x - mx) + (y - my) * (y - my);
      inertia += (m / q.length) * (d2 / 2 + PLATE_R * PLATE_R * 0.5);
      if (d2 > far) far = d2;
    }
  }
  const local = ([x, y]: Pt): Pt => [x - mx, y - my];
  return {
    id, layer, mass, inertia,
    parts: parts.map((q) => q.map(local)),
    holes: holes.map(local),
    reach: Math.sqrt(far),
    x: mx, y: my, c: 1, s: 0, vx: 0, vy: 0, spin: 0,
    pins: [],
    body: null,
  };
}

const hingeInertia = (p: Plate) => p.inertia + p.mass * (p.pins[0].lx * p.pins[0].lx + p.pins[0].ly * p.pins[0].ly);

function turn(p: Plate, by: number): void {
  const c = p.c - p.s * by;
  const s = p.s + p.c * by;
  const k = 1 / Math.sqrt(c * c + s * s);
  p.c = c * k;
  p.s = s * k;
}

/** Nearest point to (x, y) on the outline of a core. */
function nearest(q: Pt[], x: number, y: number): [number, number, number] {
  let best = Infinity;
  let nx = 0;
  let ny = 0;
  const edges = q.length === 2 ? 1 : q.length;
  for (let i = 0; i < edges; i++) {
    const [ax, ay] = q[i];
    const [bx, by] = q[(i + 1) % q.length];
    const dx = bx - ax;
    const dy = by - ay;
    let t = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = ax + dx * t;
    const py = ay + dy * t;
    const d2 = (px - x) * (px - x) + (py - y) * (py - y);
    if (d2 < best) {
      best = d2;
      nx = px;
      ny = py;
    }
  }
  return [nx, ny, best];
}

export const dist2 = (q: Pt[], x: number, y: number): number => nearest(q, x, y)[2];

export function inside(q: Pt[], x: number, y: number): boolean {
  if (q.length < 3) return false;
  let pos = false;
  let neg = false;
  for (let i = 0; i < q.length; i++) {
    const [ax, ay] = q[i];
    const [bx, by] = q[(i + 1) % q.length];
    const side = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (side > 0) pos = true;
    if (side < 0) neg = true;
  }
  return !(pos && neg);
}

/** Record a contact if (x, y), a round point, touches core `q`. `flip`: `q` belongs to `b`. */
function touch(out: Contact[], a: Body, b: Body | null, q: Pt[], x: number, y: number, qr: number, r: number, flip: boolean): void {
  const [px, py, d2] = nearest(q, x, y);
  const reach = qr + r;
  if (d2 >= reach * reach || d2 < 1e-12) return;
  const d = Math.sqrt(d2);
  const nx = (x - px) / d;
  const ny = (y - py) / d;
  // Halfway through the overlap.
  const m = (qr + d - r) / 2;
  const sign = flip ? -1 : 1;
  out.push({ a, b, x: px + nx * m, y: py + ny * m, nx: nx * sign, ny: ny * sign, depth: reach - d, jn: 0, jt: 0, bounce: 0 });
}

const velX = (o: Body, y: number) => o.p.vx - o.p.spin * (y - o.oy);
const velY = (o: Body, x: number) => o.p.vy + o.p.spin * (x - o.ox);

/** Speed at which a contact closes. */
function closing(k: Contact): number {
  const rx = velX(k.a, k.y) - (k.b ? velX(k.b, k.y) : 0);
  const ry = velY(k.a, k.x) - (k.b ? velY(k.b, k.x) : 0);
  return rx * k.nx + ry * k.ny;
}

/** How easily a body gives way at a contact, along (nx, ny). */
function give(o: Body | null, k: Contact, nx: number, ny: number): number {
  if (!o) return 0;
  const arm = (k.x - o.ox) * ny - (k.y - o.oy) * nx;
  return o.im + arm * arm * o.ii;
}

function kick(o: Body, k: Contact, jx: number, jy: number): void {
  o.p.vx += jx * o.im;
  o.p.vy += jy * o.im;
  o.p.spin += ((k.x - o.ox) * jy - (k.y - o.oy) * jx) * o.ii;
}

/** One pass over a contact: stop it closing, then rub. */
function solve(k: Contact): void {
  const { a, b, nx, ny } = k;
  const sum = give(a, k, nx, ny) + give(b, k, nx, ny);
  if (sum < 1e-9) return;
  let jn = k.jn + (closing(k) + k.bounce) / sum;
  if (jn < 0) jn = 0;
  const dn = jn - k.jn;
  k.jn = jn;
  kick(a, k, -nx * dn, -ny * dn);
  if (b) kick(b, k, nx * dn, ny * dn);

  const tx = -ny;
  const ty = nx;
  const grip = give(a, k, tx, ty) + give(b, k, tx, ty);
  if (grip < 1e-9) return;
  const slide = (velX(a, k.y) - (b ? velX(b, k.y) : 0)) * tx + (velY(a, k.x) - (b ? velY(b, k.x) : 0)) * ty;
  const most = FRICTION * k.jn;
  let jt = k.jt + slide / grip;
  jt = jt > most ? most : jt < -most ? -most : jt;
  const dt = jt - k.jt;
  k.jt = jt;
  kick(a, k, -tx * dt, -ty * dt);
  if (b) kick(b, k, tx * dt, ty * dt);
}

/** Ease two overlapping things apart. */
function separate(k: Contact): void {
  if (k.depth <= SLOP) return;
  const sum = give(k.a, k, k.nx, k.ny) + give(k.b, k, k.nx, k.ny);
  if (sum < 1e-9) return;
  const push = ((k.depth - SLOP) * PUSH) / sum;
  shift(k.a, k, -push);
  if (k.b) shift(k.b, k, push);
}

function shift(o: Body, k: Contact, push: number): void {
  o.p.x += k.nx * push * o.im;
  o.p.y += k.ny * push * o.im;
  turn(o.p, ((k.x - o.ox) * k.ny - (k.y - o.oy) * k.nx) * push * o.ii);
}
