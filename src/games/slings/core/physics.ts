/**
 * A small 2D rigid-body engine for boxes and circles that stack, slide and tumble.
 *
 * Steps are short enough that nothing in the game can pass through a plank in one step.
 * Contacts start from the push they needed last step, which lets tall stacks stand still, and
 * groups of touching bodies go to sleep together. There is no trigonometry (a turn is kept as
 * a cosine and sine that are nudged and rescaled), so results match between browsers.
 */
export const STEP_HZ = 120;
export const DT = 1 / STEP_HZ;
export const GRAVITY = 20;
const ITERATIONS = 8;
const RELAX = 3;
/** Contacts are made this much before things touch. */
const MARGIN = 0.04;
/** Overlap left alone, so resting contacts don't come and go. */
const SLOP = 0.01;
const MAX_PUSH = 4;
const MAX_SPIN = 20;
/** Slower than this for SLEEP_STEPS and a group goes to sleep. */
const CALM = 0.18;
const CALM_SPIN = 0.18;
const SLEEP_STEPS = 45;

export interface Body {
  id: number;
  circle: boolean;
  /** Half sizes. For a circle both are its radius. */
  hx: number;
  hy: number;
  x: number;
  y: number;
  /** Cosine and sine of its turn. */
  c: number;
  s: number;
  vx: number;
  vy: number;
  spin: number;
  /** One over mass and over inertia. 0 means it never moves. */
  im: number;
  ii: number;
  friction: number;
  bounce: number;
  still: number;
  asleep: boolean;
  /** Bodies of the same group (above 0) pass through each other. */
  group: number;
  /** Largest push from another body this step. */
  hit: number;
}

interface Point {
  key: number;
  /** From each body's middle to the contact. */
  ax: number;
  ay: number;
  bx: number;
  by: number;
  sep: number;
  /** Pushes along the normal and along the surface. */
  jn: number;
  jt: number;
  mn: number;
  mt: number;
  vn: number;
}

/** Two touching bodies. The normal points from a to b. */
interface Pair {
  a: Body;
  b: Body;
  key: number;
  stamp: number;
  nx: number;
  ny: number;
  friction: number;
  bounce: number;
  pts: Point[];
}

export function makeBody(p: { circle: boolean; hx: number; hy: number; x: number; y: number; density: number; friction: number; bounce: number }): Body {
  const mass = (p.circle ? 3.14159 * p.hx * p.hx : 4 * p.hx * p.hy) * p.density;
  const inertia = p.circle ? 0.5 * mass * p.hx * p.hx : (mass * (p.hx * p.hx + p.hy * p.hy)) / 3;
  return {
    id: 0, circle: p.circle, hx: p.hx, hy: p.hy, x: p.x, y: p.y, c: 1, s: 0, vx: 0, vy: 0, spin: 0,
    im: mass ? 1 / mass : 0, ii: mass ? 1 / inertia : 0,
    friction: p.friction, bounce: p.bounce, still: 0, asleep: false, group: 0, hit: 0,
  };
}

const reachOf = (b: Body) => (b.circle ? b.hx : b.hx + b.hy);

// ---------- Finding contacts ----------

/** The last touch found: normal from a to b and up to two points in the world. */
const T = { nx: 0, ny: 0, n: 0, x: [0, 0], y: [0, 0], sep: [0, 0], key: [0, 0] };

function circles(a: Body, b: Body): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const r = a.hx + b.hx;
  const d2 = dx * dx + dy * dy;
  if (d2 > (r + MARGIN) * (r + MARGIN)) return false;
  const d = Math.sqrt(d2);
  T.nx = d > 1e-6 ? dx / d : 0;
  T.ny = d > 1e-6 ? dy / d : 1;
  T.n = 1;
  T.sep[0] = d - r;
  T.x[0] = a.x + T.nx * a.hx;
  T.y[0] = a.y + T.ny * a.hx;
  T.key[0] = 0;
  return true;
}

/** Box a, circle b. */
function boxCircle(a: Body, b: Body): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const u = dx * a.c + dy * a.s;
  const v = -dx * a.s + dy * a.c;
  const cu = Math.max(-a.hx, Math.min(a.hx, u));
  const cv = Math.max(-a.hy, Math.min(a.hy, v));
  let nu = u - cu;
  let nv = v - cv;
  const d2 = nu * nu + nv * nv;
  const r = b.hx;
  if (d2 > (r + MARGIN) * (r + MARGIN)) return false;
  let sep: number;
  if (d2 > 1e-10) {
    const d = Math.sqrt(d2);
    nu /= d;
    nv /= d;
    sep = d - r;
  } else {
    // The middle of the circle is inside the box: leave by the nearest side.
    const pu = a.hx - Math.abs(u);
    const pv = a.hy - Math.abs(v);
    if (pu < pv) [nu, nv, sep] = [u < 0 ? -1 : 1, 0, -pu - r];
    else [nu, nv, sep] = [0, v < 0 ? -1 : 1, -pv - r];
  }
  T.nx = nu * a.c - nv * a.s;
  T.ny = nu * a.s + nv * a.c;
  T.n = 1;
  T.sep[0] = sep;
  T.x[0] = b.x - T.nx * r;
  T.y[0] = b.y - T.ny * r;
  T.key[0] = 0;
  return true;
}

/** Gap between two boxes along the sides of a. Sets the best side: 0 +x, 1 +y, 2 -x, 3 -y. */
let side = 0;
function gapAlong(a: Body, b: Body): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const u = dx * a.c + dy * a.s;
  const v = -dx * a.s + dy * a.c;
  const c = Math.abs(a.c * b.c + a.s * b.s);
  const s = Math.abs(a.c * b.s - a.s * b.c);
  const gu = Math.abs(u) - a.hx - b.hx * c - b.hy * s;
  const gv = Math.abs(v) - a.hy - b.hx * s - b.hy * c;
  if (gu > gv) {
    side = u > 0 ? 0 : 2;
    return gu;
  }
  side = v > 0 ? 1 : 3;
  return gv;
}

function boxes(a: Body, b: Body): boolean {
  const ga = gapAlong(a, b);
  if (ga > MARGIN) return false;
  const sa = side;
  const gb = gapAlong(b, a);
  if (gb > MARGIN) return false;
  // Prefer a's side unless b's is clearly better, so the choice does not flicker.
  const flip = gb > ga + 0.02;
  const r = flip ? b : a;
  const o = flip ? a : b;
  const sr = flip ? side : sa;
  // Reference side: its normal and half length.
  const sign = sr < 2 ? 1 : -1;
  const alongX = sr % 2 === 0;
  const nx = (alongX ? r.c : -r.s) * sign;
  const ny = (alongX ? r.s : r.c) * sign;
  const dist = alongX ? r.hx : r.hy;
  const half = alongX ? r.hy : r.hx;
  const tx = -ny;
  const ty = nx;
  // The side of the other box that faces it most.
  const du = nx * o.c + ny * o.s;
  const dv = -nx * o.s + ny * o.c;
  let mx: number, my: number, ex: number, ey: number, so: number;
  if (Math.abs(du) > Math.abs(dv)) {
    const k = du > 0 ? -1 : 1;
    so = du > 0 ? 2 : 0;
    [mx, my] = [o.c * o.hx * k, o.s * o.hx * k];
    [ex, ey] = [-o.s * o.hy, o.c * o.hy];
  } else {
    const k = dv > 0 ? -1 : 1;
    so = dv > 0 ? 3 : 1;
    [mx, my] = [-o.s * o.hy * k, o.c * o.hy * k];
    [ex, ey] = [o.c * o.hx, o.s * o.hx];
  }
  // Its two ends, measured from the middle of the reference box, cut to the reference side.
  const ox = o.x - r.x + mx;
  const oy = o.y - r.y + my;
  let p0 = (ox - ex) * tx + (oy - ey) * ty;
  let q0 = (ox - ex) * nx + (oy - ey) * ny - dist;
  let p1 = (ox + ex) * tx + (oy + ey) * ty;
  let q1 = (ox + ex) * nx + (oy + ey) * ny - dist;
  const lo = Math.min(p0, p1);
  const hi = Math.max(p0, p1);
  if (lo > half || hi < -half) return false;
  const slope = p1 !== p0 ? (q1 - q0) / (p1 - p0) : 0;
  const cut = (p: number) => Math.max(-half, Math.min(half, p));
  const c0 = cut(p0);
  const c1 = cut(p1);
  q0 += (c0 - p0) * slope;
  q1 += (c1 - p1) * slope;
  p0 = c0;
  p1 = c1;
  T.n = 0;
  const base = (flip ? 64 : 0) + sr * 16 + so * 4;
  for (let i = 0; i < 2; i++) {
    const p = i ? p1 : p0;
    const q = i ? q1 : q0;
    if (q > MARGIN) continue;
    // Halfway between the two surfaces.
    T.x[T.n] = r.x + nx * (dist + q / 2) + tx * p;
    T.y[T.n] = r.y + ny * (dist + q / 2) + ty * p;
    T.sep[T.n] = q;
    T.key[T.n] = base + i;
    T.n++;
  }
  T.nx = flip ? -nx : nx;
  T.ny = flip ? -ny : ny;
  return T.n > 0;
}

function touch(a: Body, b: Body): boolean {
  if (a.circle) {
    if (b.circle) return circles(a, b);
    if (!boxCircle(b, a)) return false;
    T.nx = -T.nx;
    T.ny = -T.ny;
    return true;
  }
  return b.circle ? boxCircle(a, b) : boxes(a, b);
}

// ---------- The world ----------

export class World {
  bodies: Body[] = [];
  private pairs = new Map<number, Pair>();
  private step_ = 0;
  private nextId = 1;

  add(b: Body): Body {
    b.id = this.nextId++;
    this.bodies.push(b);
    return b;
  }

  remove(b: Body): void {
    this.wake(b);
    this.bodies.splice(this.bodies.indexOf(b), 1);
    for (const [k, p] of this.pairs) if (p.a === b || p.b === b) this.pairs.delete(k);
  }

  /** Copy everything. `each` is told about every body and its copy. */
  clone(each: (from: Body, to: Body) => void): World {
    const w = new World();
    w.step_ = this.step_;
    w.nextId = this.nextId;
    const by = new Map<Body, Body>();
    for (const b of this.bodies) {
      const n = { ...b };
      by.set(b, n);
      w.bodies.push(n);
      each(b, n);
    }
    for (const [k, p] of this.pairs) w.pairs.set(k, { ...p, a: by.get(p.a)!, b: by.get(p.b)!, pts: p.pts.map((q) => ({ ...q })) });
    return w;
  }

  /** Wake a body and all that it touches, directly or through others. */
  wake(b: Body): void {
    b.still = 0;
    if (!b.asleep) {
      // Its sleeping neighbours may be leaning on it.
      for (const p of this.pairs.values()) {
        const o = p.a === b ? p.b : p.b === b ? p.a : null;
        if (o?.asleep) this.wake(o);
      }
      return;
    }
    const list = [b];
    b.asleep = false;
    for (let i = 0; i < list.length; i++) {
      for (const p of this.pairs.values()) {
        const o = p.a === list[i] ? p.b : p.b === list[i] ? p.a : null;
        if (!o || !o.asleep) continue;
        o.asleep = false;
        o.still = 0;
        list.push(o);
      }
    }
  }

  get resting(): boolean {
    return this.bodies.every((b) => b.asleep || !b.im);
  }

  step(): void {
    const stamp = ++this.step_;
    const all = this.bodies;
    const active: Body[] = [];
    for (const b of all) {
      b.hit = 0;
      if (b.im && !b.asleep) active.push(b);
    }
    if (!active.length) return;
    // Contacts. Touching a sleeper wakes its group, whose bodies then join the list.
    const live: Pair[] = [];
    for (let i = 0; i < active.length; i++) {
      const a = active[i];
      const ra = reachOf(a) + MARGIN;
      for (const b of all) {
        if (b === a || (a.group && a.group === b.group)) continue;
        if (b.im) {
          const r = ra + reachOf(b);
          if (Math.abs(b.x - a.x) > r || Math.abs(b.y - a.y) > r) continue;
        } else if (Math.abs(b.x - a.x) > ra + b.hx || Math.abs(b.y - a.y) > ra + b.hy) continue;
        const first = a.id < b.id ? a : b;
        const second = first === a ? b : a;
        const key = first.id * 65536 + second.id;
        let p = this.pairs.get(key);
        if (p && p.stamp === stamp) continue;
        if (!touch(first, second)) continue;
        const old = p?.pts;
        if (!p) {
          p = {
            a: first, b: second, key, stamp, nx: 0, ny: 0, pts: [],
            friction: Math.sqrt(first.friction * second.friction),
            bounce: Math.max(first.bounce, second.bounce),
          };
          this.pairs.set(key, p);
        }
        p.stamp = stamp;
        p.nx = T.nx;
        p.ny = T.ny;
        const pts: Point[] = [];
        for (let k = 0; k < T.n; k++) {
          const was = old?.find((o) => o.key === T.key[k]);
          pts.push({
            key: T.key[k],
            ax: T.x[k] - first.x, ay: T.y[k] - first.y, bx: T.x[k] - second.x, by: T.y[k] - second.y,
            sep: T.sep[k], jn: was ? was.jn : 0, jt: was ? was.jt : 0, mn: 0, mt: 0, vn: 0,
          });
        }
        p.pts = pts;
        live.push(p);
        if (b.asleep) {
          const before = all.filter((o) => o.asleep);
          this.wake(b);
          for (const o of before) if (!o.asleep) active.push(o);
        }
      }
    }
    for (const [k, p] of this.pairs) {
      if (p.stamp !== stamp && !((p.a.asleep || !p.a.im) && (p.b.asleep || !p.b.im))) this.pairs.delete(k);
    }

    for (const b of active) b.vy -= GRAVITY * DT;
    for (const p of live) {
      const { a, b, nx, ny } = p;
      for (const q of p.pts) {
        const an = q.ax * ny - q.ay * nx;
        const bn = q.bx * ny - q.by * nx;
        q.mn = 1 / (a.im + b.im + an * an * a.ii + bn * bn * b.ii);
        const at = q.ax * nx + q.ay * ny;
        const bt = q.bx * nx + q.by * ny;
        q.mt = 1 / (a.im + b.im + at * at * a.ii + bt * bt * b.ii);
        q.vn = (b.vx - b.spin * q.by - a.vx + a.spin * q.ay) * nx + (b.vy + b.spin * q.bx - a.vy - a.spin * q.ax) * ny;
      }
    }
    for (const p of live) for (const q of p.pts) push(p, q, q.jn, q.jt);
    for (let i = 0; i < ITERATIONS; i++) for (const p of live) solve(p, true);
    for (const b of active) {
      if (b.spin > MAX_SPIN) b.spin = MAX_SPIN;
      if (b.spin < -MAX_SPIN) b.spin = -MAX_SPIN;
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      const t = b.spin * DT;
      const c = b.c - t * b.s;
      const s = b.s + t * b.c;
      const l = Math.sqrt(c * c + s * s);
      b.c = c / l;
      b.s = s / l;
    }
    // Take back out the speed that pushing overlaps apart put in.
    for (let i = 0; i < RELAX; i++) for (const p of live) solve(p, false);
    for (const p of live) {
      let j = 0;
      for (const q of p.pts) {
        if (p.bounce && q.vn < -1.5 && q.jn > 0) {
          const { a, b, nx, ny } = p;
          const vn = (b.vx - b.spin * q.by - a.vx + a.spin * q.ay) * nx + (b.vy + b.spin * q.bx - a.vy - a.spin * q.ax) * ny;
          const k = Math.max(0, -q.mn * (vn + p.bounce * q.vn));
          push(p, q, k, 0);
          j += k;
        }
        j += q.jn;
      }
      if (j > p.a.hit) p.a.hit = j;
      if (j > p.b.hit) p.b.hit = j;
      // Round things would roll for ever without some drag.
      if (p.a.circle) p.a.spin *= 0.96;
      if (p.b.circle) p.b.spin *= 0.96;
    }
    this.sleep(active, live);
  }

  private sleep(active: Body[], live: Pair[]): void {
    for (const b of active) {
      const calm = b.vx * b.vx + b.vy * b.vy < CALM * CALM && b.spin * b.spin < CALM_SPIN * CALM_SPIN;
      b.still = calm ? b.still + 1 : 0;
    }
    if (!active.some((b) => b.still >= SLEEP_STEPS)) return;
    // A group sleeps when its liveliest member has been calm for long enough.
    const root = new Map<Body, Body>();
    const find = (b: Body): Body => {
      let r = b;
      while (root.get(r) !== undefined && root.get(r) !== r) r = root.get(r)!;
      root.set(b, r);
      return r;
    };
    for (const p of live) if (p.a.im && p.b.im) root.set(find(p.a), find(p.b));
    const least = new Map<Body, number>();
    for (const b of active) {
      const r = find(b);
      least.set(r, Math.min(least.get(r) ?? 1e9, b.still));
    }
    for (const b of active) {
      if (least.get(find(b))! < SLEEP_STEPS) continue;
      b.asleep = true;
      b.vx = b.vy = b.spin = 0;
    }
  }
}

function push(p: Pair, q: Point, jn: number, jt: number): void {
  const { a, b } = p;
  const x = p.nx * jn - p.ny * jt;
  const y = p.ny * jn + p.nx * jt;
  a.vx -= x * a.im;
  a.vy -= y * a.im;
  a.spin -= (q.ax * y - q.ay * x) * a.ii;
  b.vx += x * b.im;
  b.vy += y * b.im;
  b.spin += (q.bx * y - q.by * x) * b.ii;
}

function solve(p: Pair, apart: boolean): void {
  const { a, b, nx, ny } = p;
  for (const q of p.pts) {
    const vx = b.vx - b.spin * q.by - a.vx + a.spin * q.ay;
    const vy = b.vy + b.spin * q.bx - a.vy - a.spin * q.ax;
    // Friction first, held by the push so far.
    const lim = p.friction * q.jn;
    const jt = Math.max(-lim, Math.min(lim, q.jt - q.mt * (vy * nx - vx * ny)));
    push(p, q, 0, jt - q.jt);
    q.jt = jt;
  }
  for (const q of p.pts) {
    const vx = b.vx - b.spin * q.by - a.vx + a.spin * q.ay;
    const vy = b.vy + b.spin * q.bx - a.vy - a.spin * q.ax;
    let bias = 0;
    if (q.sep > 0) bias = q.sep / DT;
    else if (apart) bias = Math.max(-MAX_PUSH, (Math.min(0, q.sep + SLOP) * 0.2) / DT);
    const jn = Math.max(0, q.jn - q.mn * (vx * nx + vy * ny + bias));
    push(p, q, jn - q.jn, 0);
    q.jn = jn;
  }
}
