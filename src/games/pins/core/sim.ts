import { BIG_R, BOMB_R, BURST, Kind, MID, PIN_R, PinsLayout, Seg, SMALL_R, WALL_R } from './types';

/**
 * Pin Drop rules and physics. No drawing and no clock: the UI calls step() at a fixed
 * rate. Once everything has come to rest the sim sleeps, so how long a player waits
 * between pulls changes nothing, and pulling the same pins from rest always gives the
 * same result. Only + - * / and sqrt are used, which every browser rounds the same way.
 */

export const STEP_HZ = 120;
const DT = 1 / STEP_HZ;
const GRAVITY = 26;
const MAX_SPEED = 13;
const ITERATIONS = 4;
const BOUNCE = 0.2;
/** Below this closing speed a contact does not bounce. */
const BOUNCE_MIN = 1.6;
const FRICTION = 0.12;
const SLOP = 0.004;
const PUSH = 0.6;
const DRAG = 0.995;
/** How far apart two balls can be and still count as touching. */
const TOUCH = 0.03;
/** Steps before a freshly coloured ball passes its colour on, so the colour visibly spreads. */
const SPREAD_STEPS = 4;
/** Speed at which a pin slides out, in units per second. */
export const PULL_SPEED = 34;
/** Reach of a bomb, from its centre to the centre of whatever it destroys. */
export const BLAST_R = 2.3;
/** Everything must stay within REST_MOVE for this many steps to count as at rest. */
const REST_STEPS = 24;
const REST_MOVE = 0.035;
/** The tank is put to sleep this long after a pull even if something still creeps. */
const MAX_STEPS = STEP_HZ * 6;
/** Cup mouth: half its width. */
export const CUP_HALF = 1.75;

export const RADIUS: Record<Kind, number> = { ball: SMALL_R, big: BIG_R, bomb: BOMB_R };

export interface Body {
  id: number;
  kind: Kind;
  colour: number;
  r: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  angle: number;
  /** Position at the start of the step, and at the start of the current rest check. */
  px: number;
  py: number;
  rx: number;
  ry: number;
  /** Steps until this ball can pass its colour on. */
  wet: number;
}

export type FailReason = 'grey' | 'bomb' | 'lost';

export interface StepEvents {
  coloured: number;
  /** Colours of balls that reached the cup on this step. */
  saved: number[];
  bursts: { x: number; y: number; colour: number }[];
  blasts: { x: number; y: number }[];
  destroyed: { x: number; y: number; r: number; colour: number }[];
  /** The tank came to rest on this step. */
  settled: boolean;
}

const none = (): StepEvents => ({ coloured: 0, saved: [], bursts: [], blasts: [], destroyed: [], settled: false });

/** Where the small balls sit inside a big one: a ring of nine round a cluster of three. */
const INSIDE: [number, number][] = [
  [0, -0.3], [0.26, 0.15], [-0.26, 0.15],
  [0.8, 0], [0.613, 0.514], [0.139, 0.788], [-0.4, 0.693], [-0.752, 0.274], [-0.752, -0.274], [-0.4, -0.693], [0.139, -0.788], [0.613, -0.514],
];

export class PinsSim {
  bodies: Body[] = [];
  pulled: boolean[];
  /** How far each pin has slid out, in units. */
  slid: number[];
  /** Colours in the cup, in the order they arrived. */
  cup: number[] = [];
  failed: FailReason | null = null;
  asleep = false;
  /** Steps taken since the last pull. */
  awake = 0;

  private restFor = 0;
  private nextId = 0;
  private segs: (Seg & { r: number })[] = [];
  private lengths: number[];

  /** `goal` is how many balls must reach the cup; with 0 the sim never gives up early. */
  constructor(
    readonly layout: PinsLayout,
    readonly goal = 0,
  ) {
    this.pulled = layout.pins.map(() => false);
    this.slid = layout.pins.map(() => 0);
    this.lengths = layout.pins.map((p) => dist(p.x2 - p.x1, p.y2 - p.y1));
    for (const it of layout.items) this.add(it.kind, it.x, it.y, it.colour);
    this.collectSegs();
  }

  clone(): PinsSim {
    const s = Object.create(PinsSim.prototype) as PinsSim;
    Object.assign(s, this);
    s.bodies = this.bodies.map((b) => ({ ...b }));
    s.pulled = this.pulled.slice();
    s.slid = this.slid.slice();
    s.cup = this.cup.slice();
    return s;
  }

  get saved(): number {
    return this.cup.length;
  }

  /** Balls still in the tank, counting the ones inside big balls. */
  get loose(): number {
    let n = 0;
    for (const b of this.bodies) n += b.kind === 'ball' ? 1 : b.kind === 'big' ? BURST : 0;
    return n;
  }

  /** Nothing more can happen: at rest with no pins or no balls left. */
  get finished(): boolean {
    return this.failed !== null || (this.asleep && (this.loose === 0 || this.pulled.every(Boolean)));
  }

  /** The tank is quiet, so the player could stop here and keep what is in the cup. */
  get canStop(): boolean {
    return !this.failed && this.asleep && this.goal > 0 && this.saved >= this.goal;
  }

  pull(i: number): boolean {
    if (this.failed || this.pulled[i] !== false) return false;
    this.pulled[i] = true;
    this.asleep = false;
    this.awake = 0;
    this.markRest();
    return true;
  }

  private add(kind: Kind, x: number, y: number, colour: number): Body {
    const b: Body = { id: this.nextId++, kind, colour, r: RADIUS[kind], x, y, vx: 0, vy: 0, spin: 0, angle: 0, px: x, py: y, rx: x, ry: y, wet: 0 };
    this.bodies.push(b);
    return b;
  }

  /** The part of each pin still in the way, plus the walls. */
  private collectSegs(): void {
    const segs = this.layout.walls.map((w) => ({ ...w, r: WALL_R }));
    this.layout.pins.forEach((p, i) => {
      const left = 1 - this.slid[i] / this.lengths[i];
      if (left > 0) segs.push({ x1: p.x1, y1: p.y1, x2: p.x1 + (p.x2 - p.x1) * left, y2: p.y1 + (p.y2 - p.y1) * left, r: PIN_R });
    });
    this.segs = segs;
  }

  private markRest(): void {
    this.restFor = 0;
    for (const b of this.bodies) {
      b.rx = b.x;
      b.ry = b.y;
    }
  }

  /** Advance by 1 / STEP_HZ seconds. */
  step(): StepEvents {
    const ev = none();
    if (this.asleep || this.failed) return ev;
    this.awake++;
    let sliding = false;
    for (let i = 0; i < this.slid.length; i++) {
      if (this.pulled[i] && this.slid[i] < this.lengths[i]) {
        this.slid[i] = Math.min(this.lengths[i], this.slid[i] + PULL_SPEED * DT);
        sliding = true;
      }
    }
    if (sliding) this.collectSegs();

    const bodies = this.bodies;
    for (const b of bodies) {
      b.px = b.x;
      b.py = b.y;
      if (b.wet > 0) b.wet--;
      b.vy += GRAVITY * DT;
      b.vx *= DRAG;
      b.spin *= DRAG;
      const v2 = b.vx * b.vx + b.vy * b.vy;
      if (v2 > MAX_SPEED * MAX_SPEED) {
        const k = MAX_SPEED / Math.sqrt(v2);
        b.vx *= k;
        b.vy *= k;
      }
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      b.angle += b.spin * DT;
    }

    const pairs = this.pairs();
    const walls = this.wallPairs();
    for (let pass = 0; pass < ITERATIONS; pass++) {
      for (let k = 0; k < pairs.length; k += 2) {
        const a = pairs[k];
        const b = pairs[k + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const reach = a.r + b.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= reach * reach) continue;
        const d = Math.sqrt(d2);
        if (d > 1e-9) collide(a, b, dx / d, dy / d, reach - d);
        else collide(a, b, 1, 0, reach);
      }
      for (const [b, s] of walls) {
        const t = along(s, b.x, b.y);
        const dx = s.x1 + (s.x2 - s.x1) * t - b.x;
        const dy = s.y1 + (s.y2 - s.y1) * t - b.y;
        const reach = b.r + s.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= reach * reach || d2 < 1e-18) continue;
        const d = Math.sqrt(d2);
        collide(b, null, dx / d, dy / d, reach - d);
      }
    }
    // Being squeezed must never push anything through a pin or a wall.
    for (const [b, s] of walls) {
      if (crosses(b.px, b.py, b.x, b.y, s)) {
        b.x = b.px;
        b.y = b.py;
        b.vx = b.vy = 0;
      }
    }

    this.spread(pairs, ev);
    this.spikes(ev);
    this.bombs(pairs, ev);
    this.outlet(ev);

    if (!this.failed && this.goal > 0 && this.saved + this.loose < this.goal) this.failed = 'lost';
    if (!this.failed) this.checkRest(ev, sliding);
    return ev;
  }

  /** Step until everything is at rest or the level is lost. Returns the steps taken. */
  settle(): number {
    let n = 0;
    while (!this.asleep && !this.failed) {
      this.step();
      n++;
    }
    return n;
  }

  private checkRest(ev: StepEvents, sliding: boolean): void {
    let still = !sliding && ev.coloured === 0;
    if (still) {
      for (const b of this.bodies) {
        const dx = b.x - b.rx;
        const dy = b.y - b.ry;
        if (dx * dx + dy * dy > REST_MOVE * REST_MOVE) {
          still = false;
          break;
        }
      }
    }
    if (still) this.restFor++;
    else this.markRest();
    if (this.restFor < REST_STEPS && this.awake < MAX_STEPS) return;
    this.asleep = true;
    for (const b of this.bodies) {
      b.vx = b.vy = b.spin = 0;
      b.wet = 0;
    }
    ev.settled = true;
    if (this.goal > 0 && this.saved < this.goal && this.pulled.every(Boolean)) this.failed = 'lost';
  }

  /** Pairs close enough to touch this step, found by sweeping along x. */
  private pairs(): Body[] {
    // Kept sorted by left edge. Little changes between steps, so an insertion sort is quick.
    const sorted = this.bodies;
    for (let i = 1; i < sorted.length; i++) {
      const b = sorted[i];
      const left = b.x - b.r;
      let j = i - 1;
      while (j >= 0 && sorted[j].x - sorted[j].r > left) {
        sorted[j + 1] = sorted[j];
        j--;
      }
      sorted[j + 1] = b;
    }
    const out: Body[] = [];
    const pad = 0.1;
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i];
      const right = a.x + a.r + pad;
      for (let j = i + 1; j < sorted.length; j++) {
        const b = sorted[j];
        if (b.x - b.r > right) break;
        const dy = b.y - a.y;
        const reach = a.r + b.r + pad;
        if (dy >= reach || dy <= -reach) continue;
        const dx = b.x - a.x;
        if (dx * dx + dy * dy < reach * reach) out.push(a, b);
      }
    }
    return out;
  }

  private wallPairs(): [Body, Seg & { r: number }][] {
    const out: [Body, Seg & { r: number }][] = [];
    for (const s of this.segs) {
      const lx = Math.min(s.x1, s.x2) - s.r - 0.25;
      const hx = Math.max(s.x1, s.x2) + s.r + 0.25;
      const ly = Math.min(s.y1, s.y2) - s.r - 0.25;
      const hy = Math.max(s.y1, s.y2) + s.r + 0.25;
      for (const b of this.bodies) {
        if (b.x + b.r > lx && b.x - b.r < hx && b.y + b.r > ly && b.y - b.r < hy) out.push([b, s]);
      }
    }
    return out;
  }

  /** Coloured balls pass their colour to any grey ball they touch. */
  private spread(pairs: Body[], ev: StepEvents): void {
    for (let k = 0; k < pairs.length; k += 2) {
      let a = pairs[k];
      let b = pairs[k + 1];
      if (a.kind === 'bomb' || b.kind === 'bomb' || !a.colour === !b.colour) continue;
      if (!a.colour) [a, b] = [b, a];
      if (a.wet > 0) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const reach = a.r + b.r + TOUCH;
      if (dx * dx + dy * dy > reach * reach) continue;
      b.colour = a.colour;
      b.wet = SPREAD_STEPS;
      ev.coloured++;
    }
  }

  private onSpike(b: Body): boolean {
    for (const s of this.layout.spikes) {
      if (s.pin >= 0 && this.pulled[s.pin]) continue;
      const t = along(s, b.x, b.y);
      const dx = s.x1 + (s.x2 - s.x1) * t - b.x;
      const dy = s.y1 + (s.y2 - s.y1) * t - b.y;
      if (dx * dx + dy * dy < b.r * b.r) return true;
    }
    return false;
  }

  private spikes(ev: StepEvents): void {
    const burst = this.bodies.filter((b) => b.kind === 'big' && this.onSpike(b));
    if (!burst.length) return;
    this.bodies = this.bodies.filter((b) => !burst.includes(b));
    for (const g of burst) {
      ev.bursts.push({ x: g.x, y: g.y, colour: g.colour });
      for (const [ix, iy] of INSIDE) {
        const b = this.add('ball', g.x + ix, g.y + iy, g.colour);
        b.vx = g.vx * 0.5 + ix * 2;
        b.vy = g.vy * 0.5 + iy * 2;
      }
    }
  }

  private bombs(pairs: Body[], ev: StepEvents): void {
    const lit = new Set<Body>();
    for (const b of this.bodies) if (b.kind === 'bomb' && this.onSpike(b)) lit.add(b);
    for (let k = 0; k < pairs.length; k += 2) {
      const a = pairs[k];
      const b = pairs[k + 1];
      if ((a.kind === 'bomb') === (b.kind === 'bomb')) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const reach = a.r + b.r + TOUCH;
      if (dx * dx + dy * dy < reach * reach) lit.add(a.kind === 'bomb' ? a : b);
    }
    if (!lit.size) return;
    // Bombs caught in a blast go off too, so the set grows while it is walked.
    const gone = new Set<Body>();
    for (const bomb of lit) {
      gone.add(bomb);
      ev.blasts.push({ x: bomb.x, y: bomb.y });
      for (const b of this.bodies) {
        if (gone.has(b)) continue;
        const dx = b.x - bomb.x;
        const dy = b.y - bomb.y;
        const reach = BLAST_R + (b.kind === 'big' ? b.r * 0.5 : 0);
        if (dx * dx + dy * dy > reach * reach) continue;
        if (this.segs.some((s) => crosses(bomb.x, bomb.y, b.x, b.y, s))) continue;
        if (b.kind === 'bomb') lit.add(b);
        else {
          gone.add(b);
          ev.destroyed.push({ x: b.x, y: b.y, r: b.r, colour: b.colour });
        }
      }
    }
    this.bodies = this.bodies.filter((b) => !gone.has(b));
  }

  private outlet(ev: StepEvents): void {
    const { cupY } = this.layout;
    let left = false;
    for (const b of this.bodies) {
      if (b.y < cupY) continue;
      left = true;
      if (b.x < MID - CUP_HALF || b.x > MID + CUP_HALF) continue;
      if (b.kind === 'bomb') this.failed = 'bomb';
      else if (!b.colour) this.failed ??= 'grey';
      else {
        this.cup.push(b.colour);
        ev.saved.push(b.colour);
      }
    }
    if (left) this.bodies = this.bodies.filter((b) => b.y < cupY);
  }
}

const dist = (x: number, y: number) => Math.sqrt(x * x + y * y);

/** How far along the segment, from 0 to 1, its nearest point to (x, y) is. */
function along(s: Seg, x: number, y: number): number {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? ((x - s.x1) * dx + (y - s.y1) * dy) / l2 : 0;
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/** Does the straight line from (ax, ay) to (bx, by) cross the segment? */
export function crosses(ax: number, ay: number, bx: number, by: number, s: Seg): boolean {
  const side = (px: number, py: number) => (s.x2 - s.x1) * (py - s.y1) - (s.y2 - s.y1) * (px - s.x1);
  if (side(ax, ay) > 0 === side(bx, by) > 0) return false;
  const across = (px: number, py: number) => (bx - ax) * (py - ay) - (by - ay) * (px - ax);
  return across(s.x1, s.y1) > 0 !== across(s.x2, s.y2) > 0;
}

/**
 * Settle one contact. `n` points from `a` to `b`, or into the wall when `b` is null.
 * The two are pushed apart by weight, bounce a little and rub, which makes them roll.
 */
function collide(a: Body, b: Body | null, nx: number, ny: number, depth: number): void {
  const ia = 1 / (a.r * a.r);
  const ib = b ? 1 / (b.r * b.r) : 0;
  const sum = ia + ib;
  if (depth > SLOP) {
    const push = ((depth - SLOP) * PUSH) / sum;
    a.x -= nx * push * ia;
    a.y -= ny * push * ia;
    if (b) {
      b.x += nx * push * ib;
      b.y += ny * push * ib;
    }
  }
  const tx = -ny;
  const ty = nx;
  const rvx = (b ? b.vx - b.spin * b.r * tx : 0) - (a.vx + a.spin * a.r * tx);
  const rvy = (b ? b.vy - b.spin * b.r * ty : 0) - (a.vy + a.spin * a.r * ty);
  const vn = rvx * nx + rvy * ny;
  if (vn >= 0) return;
  const jn = (-(1 + (vn < -BOUNCE_MIN ? BOUNCE : 0)) * vn) / sum;
  const vt = rvx * tx + rvy * ty;
  const most = FRICTION * jn;
  const want = -vt / (3 * sum);
  const jt = want > most ? most : want < -most ? -most : want;
  const jx = jn * nx + jt * tx;
  const jy = jn * ny + jt * ty;
  a.vx -= jx * ia;
  a.vy -= jy * ia;
  a.spin -= (2 * jt * ia) / a.r;
  if (b) {
    b.vx += jx * ib;
    b.vy += jy * ib;
    b.spin -= (2 * jt * ib) / b.r;
  }
}
