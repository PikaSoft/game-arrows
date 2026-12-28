import { Body, DT, GRAVITY, makeBody, STEP_HZ, World } from './physics';
import { Chick, Fort, Mat, Shot, SLING_X, SLING_Y, WORLD_W } from './types';

/**
 * Chick Flick rules. No drawing and no clock: the UI calls step() STEP_HZ times a second, and
 * the solver calls it as fast as it can.
 */

/** A full pull, in aiming steps, and the speed it gives. */
export const PULL_MAX = 96;
export const LAUNCH_SPEED = 30;
/** Shorter pulls than this put the chick back. */
export const PULL_MIN = 14;
export const CHICK_R = 0.5;
export const FOX_R = 0.7;
export const BLAST_R = 5;
/** A bomb chick goes off this long after it first touches something. */
export const FUSE = STEP_HZ;
/** A throw is over once all is still, or after this long at the most. */
const TURN_MAX = 8 * STEP_HZ;
const DASH_SPEED = 42;
const EDGE_L = -4;
const EDGE_R = WORLD_W + 8;

/** How hard a knock must be to hurt, and how much hurt a block takes. */
export const MATS: Record<Mat, { density: number; tough: number; hp: number; friction: number }> = {
  straw: { density: 0.5, tough: 6, hp: 9, friction: 0.7 },
  wood: { density: 1, tough: 11, hp: 26, friction: 0.6 },
  stone: { density: 2.2, tough: 24, hp: 70, friction: 0.65 },
};
const FOX_TOUGH = 8;
const FOX_HP = 14;

export interface Item {
  kind: 'block' | 'fox' | 'chick' | 'mound';
  body: Body;
  mat: Mat;
  chick: Chick;
  hp: number;
  max: number;
  /** Chicks: whether it has touched anything, when, and whether its power is spent. */
  landed: number;
  used: boolean;
}

export interface StepEvents {
  hits: { x: number; y: number; power: number; kind: Item['kind'] }[];
  breaks: Item[];
  foxes: { x: number; y: number }[];
  blasts: { x: number; y: number }[];
  powers: { x: number; y: number; chick: Chick }[];
  /** Chicks taken away at the end of a throw. */
  gone: { x: number; y: number }[];
  turnOver: boolean;
}

export type Phase = 'aim' | 'fly' | 'won' | 'lost';

/** Where a throw goes with nothing in the way: `n` points, `every` steps apart. */
export function flightPath(px: number, py: number, n: number, every: number): { x: number; y: number }[] {
  const k = LAUNCH_SPEED / PULL_MAX;
  let [x, y, vy] = [SLING_X, SLING_Y, py * k];
  const pts: { x: number; y: number }[] = [];
  for (let i = 1; i <= n * every; i++) {
    vy -= GRAVITY * DT;
    x += px * k * DT;
    y += vy * DT;
    if (i % every === 0) pts.push({ x, y });
  }
  return pts;
}

export class SlingsSim {
  world = new World();
  items: Item[] = [];
  phase: Phase = 'aim';
  /** Chicks thrown so far. */
  thrown = 0;
  /** Steps since the last throw. */
  age = 0;
  steps = 0;
  /** Whether the fort stood still by itself. Checked while a level is made. */
  steady = true;

  constructor(
    fort: Fort,
    readonly chicks: Chick[],
    settle = true,
  ) {
    // The ground is a mound that is wider than anything can reach.
    this.put('mound', makeBody({ circle: false, hx: 200, hy: 10, x: 0, y: -10, density: 0, friction: 0.8, bounce: 0 }));
    for (const m of fort.mounds) this.put('mound', makeBody({ circle: false, hx: m.w / 2, hy: m.h / 2, x: m.x, y: m.y, density: 0, friction: 0.8, bounce: 0 }));
    for (const b of fort.blocks) {
      const m = MATS[b.mat];
      const it = this.put('block', makeBody({ circle: false, hx: b.w / 2, hy: b.h / 2, x: b.x, y: b.y, density: m.density, friction: m.friction, bounce: 0 }));
      it.mat = b.mat;
      it.hp = it.max = m.hp;
    }
    for (const f of fort.foxes) {
      const it = this.put('fox', makeBody({ circle: true, hx: FOX_R, hy: FOX_R, x: f.x, y: f.y, density: 1, friction: 0.7, bounce: 0.1 }));
      it.hp = it.max = FOX_HP;
    }
    if (settle) this.settle();
  }

  private put(kind: Item['kind'], body: Body): Item {
    const it: Item = { kind, body: this.world.add(body), mat: 'wood', chick: 'plain', hp: 1, max: 1, landed: -1, used: false };
    this.items.push(it);
    return it;
  }

  /** Let the fort find its footing. Knocks don't hurt meanwhile. */
  private settle(): void {
    const at = this.items.map((i) => [i.body.x, i.body.y]);
    let n = 0;
    for (; n < 6 * STEP_HZ && !this.world.resting; n++) {
      this.world.step();
      for (const i of this.items) if (n > 5 && i.kind !== 'mound' && i.body.hit > this.toughness(i)) this.steady = false;
    }
    if (n === 6 * STEP_HZ) this.steady = false;
    this.items.forEach((i, k) => {
      const [dx, dy] = [i.body.x - at[k][0], i.body.y - at[k][1]];
      if (dx * dx + dy * dy > 0.04) this.steady = false;
    });
  }

  clone(): SlingsSim {
    const s = Object.create(SlingsSim.prototype) as SlingsSim;
    Object.assign(s, this);
    const by = new Map<Body, Body>();
    s.world = this.world.clone((from, to) => by.set(from, to));
    s.items = this.items.map((i) => ({ ...i, body: by.get(i.body)! }));
    return s;
  }

  get foxesLeft(): number {
    return this.items.reduce((n, i) => n + (i.kind === 'fox' ? 1 : 0), 0);
  }
  get chicksLeft(): number {
    return this.chicks.length - this.thrown;
  }

  /** The chick whose power a tap would use now. */
  get ready(): Item | null {
    if (this.phase !== 'fly') return null;
    return this.items.find((i) => i.kind === 'chick' && !i.used && i.chick !== 'plain' && (i.landed < 0 || i.chick === 'boom')) ?? null;
  }

  launch(px: number, py: number): boolean {
    if (this.phase !== 'aim' || this.chicksLeft < 1) return false;
    const k = LAUNCH_SPEED / PULL_MAX;
    const it = this.chick(this.chicks[this.thrown], SLING_X, SLING_Y, px * k, py * k, CHICK_R);
    it.body.group = this.thrown + 1;
    this.thrown++;
    this.age = 0;
    this.phase = 'fly';
    return true;
  }

  private chick(type: Chick, x: number, y: number, vx: number, vy: number, r: number): Item {
    const it = this.put('chick', makeBody({ circle: true, hx: r, hy: r, x, y, density: type === 'boom' ? 3.2 : 2.6, friction: 0.6, bounce: 0.25 }));
    it.chick = type;
    it.body.vx = vx;
    it.body.vy = vy;
    return it;
  }

  /** Use the power of the chick in the air. */
  tap(ev: StepEvents = this.events()): boolean {
    const it = this.ready;
    if (!it) return false;
    it.used = true;
    const b = it.body;
    if (it.chick === 'boom') {
      this.blast(it, ev);
      return true;
    }
    ev.powers.push({ x: b.x, y: b.y, chick: it.chick });
    if (it.chick === 'dash') {
      const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
      const k = Math.max(1, DASH_SPEED / v);
      b.vx *= k;
      b.vy *= k;
    } else {
      // Two more chicks, one turned a little up and one a little down.
      for (const t of [0.17, -0.17]) {
        const n = this.chick('split', b.x, b.y, b.vx - b.vy * t, b.vy + b.vx * t, CHICK_R * 0.9);
        n.used = true;
        n.body.group = b.group;
      }
    }
    return true;
  }

  private blast(it: Item, ev: StepEvents): void {
    const { x, y } = it.body;
    ev.blasts.push({ x, y });
    this.drop(it);
    for (const o of [...this.items]) {
      const b = o.body;
      if (!b.im) continue;
      const dx = b.x - x;
      const dy = b.y - y;
      // Measured to the nearest part of a block.
      let d2 = dx * dx + dy * dy;
      if (!b.circle) {
        const u = -dx * b.c - dy * b.s;
        const v = dx * b.s - dy * b.c;
        const pu = u - Math.max(-b.hx, Math.min(b.hx, u));
        const pv = v - Math.max(-b.hy, Math.min(b.hy, v));
        d2 = pu * pu + pv * pv;
      }
      if (d2 > BLAST_R * BLAST_R) continue;
      const near = 1 - Math.sqrt(d2) / BLAST_R;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      this.world.wake(b);
      const v = near * Math.min(22, 26 * Math.sqrt(b.im));
      b.vx += (dx / d) * v;
      b.vy += (dy / d) * v + near * 3;
      if (o.kind !== 'chick') this.hurt(o, near * 60, ev);
    }
  }

  private toughness(i: Item): number {
    return i.kind === 'fox' ? FOX_TOUGH : i.kind === 'block' ? MATS[i.mat].tough : 1e9;
  }

  private drop(it: Item): void {
    this.items.splice(this.items.indexOf(it), 1);
    this.world.remove(it.body);
  }

  private hurt(it: Item, by: number, ev: StepEvents): void {
    it.hp -= by;
    if (it.hp > 0) return;
    if (it.kind === 'fox') ev.foxes.push({ x: it.body.x, y: it.body.y });
    else ev.breaks.push(it);
    this.drop(it);
  }

  private events(): StepEvents {
    return { hits: [], breaks: [], foxes: [], blasts: [], powers: [], gone: [], turnOver: false };
  }

  step(): StepEvents {
    const ev = this.events();
    this.steps++;
    // How fast chicks were going, so that breaking a weak block does not stop them dead.
    const flying = this.items.filter((i) => i.kind === 'chick').map((i) => ({ i, vx: i.body.vx, vy: i.body.vy }));
    this.world.step();
    if (this.phase === 'fly') this.age++;
    let broke = 0;
    for (const it of [...this.items]) {
      const b = it.body;
      if (!b.im) continue;
      if (b.hit > 4) ev.hits.push({ x: b.x, y: b.y, power: b.hit, kind: it.kind });
      if (it.kind === 'chick') {
        if (it.landed < 0 && b.hit > 0) it.landed = this.age;
      } else {
        const over = b.hit - this.toughness(it);
        const n = ev.breaks.length;
        if (over > 0) this.hurt(it, over, ev);
        if (ev.breaks.length > n) broke = Math.max(broke, it.mat === 'straw' ? 0.75 : it.mat === 'wood' ? 0.4 : 0.1);
      }
      if ((b.x < EDGE_L || b.x > EDGE_R) && this.items.includes(it)) {
        if (it.kind === 'fox') ev.foxes.push({ x: b.x, y: b.y });
        this.drop(it);
      }
    }
    if (broke) {
      for (const f of flying) {
        if (f.i.body.hit <= 4) continue;
        f.i.body.vx += (f.vx - f.i.body.vx) * broke;
        f.i.body.vy += (f.vy - f.i.body.vy) * broke;
      }
    }
    for (const it of [...this.items]) {
      if (it.kind === 'chick' && it.chick === 'boom' && !it.used && it.landed >= 0 && this.age - it.landed >= FUSE) {
        it.used = true;
        this.blast(it, ev);
      }
    }
    if ((this.phase === 'fly' || this.phase === 'aim') && !this.foxesLeft) this.phase = 'won';
    else if (this.phase === 'fly' && (this.world.resting || this.age >= TURN_MAX) && !this.waiting) this.endTurn(ev);
    return ev;
  }

  /** A bomb that has yet to go off keeps the throw going. */
  private get waiting(): boolean {
    return this.items.some((i) => i.kind === 'chick' && i.chick === 'boom' && !i.used);
  }

  private endTurn(ev: StepEvents): void {
    for (const it of this.items.filter((i) => i.kind === 'chick')) {
      ev.gone.push({ x: it.body.x, y: it.body.y });
      this.drop(it);
    }
    ev.turnOver = true;
    this.phase = this.chicksLeft ? 'aim' : 'lost';
  }

  /** Make one throw and run it to its end. Returns the steps it took. */
  play(shot: Shot): number {
    if (!this.launch(shot.px, shot.py)) return 0;
    let n = 0;
    while (this.phase === 'fly') {
      if (shot.tap === this.age) this.tap();
      this.step();
      n++;
    }
    return n;
  }
}
