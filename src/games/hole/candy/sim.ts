import { Look, Piece, Plate, Power, START, buildPlate, needOf } from './build';
import { DT, EDGE_ID, GROUND_ID, RIM_ID, STILL, Solid, Solver, WALL, WALL_ID, gapTo, hit, out, setMatrix, touch } from './physics';

/**
 * Candy mode: one hole, no clock and no rivals. The hole starts small on every plate and grows
 * a size at a time, while the candy stays the size it is: what was a wall at the start goes
 * down whole by the end.
 *
 * Standing pieces cost nothing: each knows which pieces it stands on, and is let go, with
 * everything above it, when what is left no longer holds its middle up or something hits it
 * hard enough. From then on it is a body in physics.ts until it lies still.
 */
export const STEP_HZ = 60;
/** Each size is this much wider than the last. */
export const SIZE_STEP = 1.28;
/** A piece needs this much room to spare in the hole. */
const ROOM = 0.96;
/** Share of the candy within reach that has to be eaten to reach the next size. */
const TO_GROW = 0.55;
/** The hole grows at least this many times on every plate... */
const MIN_GROWTHS = 5;
/** ...the first time after about eight small sweets. */
const FIRST_GOAL = 1.8;
/** Loose pieces this close to the rim are drawn in. */
const PULL_REACH = 0.8;
const PULL = 6;
/** Seconds that the hole stays a giant. */
export const GIANT_TIME = 8;
/** Once this much is eaten, the hole swells up and takes the rest, plate and all. */
export const FINISH_AT = 0.9;
/** Longest that takes, in seconds. */
const FINISH_TIME = 3.2;
/** Pull on pieces over the hole, whatever the world's gravity: they drop like stones. */
const DROP = 70;
/** Steps a loose piece can lie across the hole before it is tipped in. */
const SNAG_STEPS = 8;
/** The hole gets wider further down, so nothing jams in it. */
export const FLARE = 0.25;
/** Steps on its way down before a piece stops touching the others, in case it is stuck. */
const STUCK_STEPS = 30;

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

export interface Body extends Solid {
  look: Look;
  color: string;
  power?: Power;
  state: State;
  /** Radius of the smallest hole it goes through. */
  need: number;
  /** What eating it is worth. */
  worth: number;
  under: number[];
  over: number[];
  /** Steps it has been still, loose, lying across the hole, and falling down it. */
  still: number;
  age: number;
  snag: number;
  fall: number;
  /** Lying on the plate, and the pieces it is lying on. */
  grounded: boolean;
  on: number[];
}

export interface CandyEvents {
  /** Pieces that went into the hole. */
  eaten: Body[];
  /** Standing pieces that came loose. */
  broke: number;
  /** The hole reached a new size. */
  grew: boolean;
  powers: Power[];
  /** The hole began to swell over the whole plate. */
  finishing: boolean;
  cleared: boolean;
}
const quiet = (): CandyEvents => ({ eaten: [], broke: 0, grew: false, powers: [], finishing: false, cleared: false });

function bodyFrom(p: Piece, id: number, bounce: number): Body {
  const { hx, hy, hz, shape } = p;
  const box = shape === 'box';
  // Big candy is lighter than it looks: a block a hundred times heavier than its neighbours
  // would just crush them.
  const mass = (8 * hx * hy * hz * (box ? 1 : shape === 'ball' ? 0.52 : 0.78)) ** 0.75;
  const about = (a: number, b: number) => (box ? (a * a + b * b) / 3 : 0);
  const across = shape === 'ball' ? 0.4 * hx * hx : hx * hx / 4 + (hz * hz) / 3;
  const round = shape === 'ball' ? 0.4 * hx * hx : (hx * hx) / 2;
  const b: Body = {
    id, shape, hx, hy, hz, round: shape === 'gum' ? hx * 0.94 : hx, look: p.look, color: p.color, power: p.power, state: State.Standing,
    x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, q: [0, 0, Math.sin(p.yaw / 2), Math.cos(p.yaw / 2)], m: new Float64Array(9),
    wx: 0, wy: 0, wz: 0, mass, inv: [1 / (mass * (box ? about(hy, hz) : across)), 1 / (mass * (box ? about(hx, hz) : across)), 1 / (mass * (box ? about(hx, hy) : round))],
    reach: shape === 'ball' ? hx : box ? Math.hypot(hx, hy, hz) : Math.hypot(hx, hz), bounce: p.look === Look.Jelly ? Math.max(bounce, 0.6) : bounce, slot: STILL,
    need: needOf(p), worth: Math.pow(needOf(p), 1.5), under: [], over: [], still: 0, age: 0, snag: 0, fall: 0, grounded: false, on: [],
  };
  setMatrix(b);
  return b;
}

/** Places on the underside where a standing piece can be held up, as shares of its half-size. */
const FEET = [-0.9, -0.45, 0, 0.45, 0.9];
const TAU = Math.PI * 2;
/** Points on each end of a cylinder, and round the rim of the hole, tested for contact. */
const CAP = 8;
const RIM = 24;

export class CandySim {
  readonly plate: Plate;
  readonly bodies: Body[];
  x = 0;
  y: number;
  r = START;
  /** Which way the hole is going, length 0 to 1. */
  mx = 0;
  my = 0;
  /** The hole's size, from 1, and the most it can reach here. */
  size = 1;
  readonly sizes: number;
  eatenCount = 0;
  finishing = false;
  over = false;
  /** Seconds left as a giant. */
  giant = 0;
  /** What must be eaten to get past each size. */
  readonly goals: number[] = [];
  private vx = 0;
  private vy = 0;
  private points = 0;
  private total = 0;
  private finishFor = 0;
  private events: CandyEvents = quiet();
  private solver: Solver;

  constructor(readonly stage: number, plate: Plate = buildPlate(stage)) {
    this.plate = plate;
    this.bodies = plate.pieces.map((p, i) => bodyFrom(p, i, plate.world.bounce));
    this.y = plate.radius - 1.3;
    this.solver = new Solver(this.bodies.length);
    this.solver.gravity = plate.world.gravity;
    for (const b of this.bodies) this.total += b.worth;
    for (const a of this.bodies) {
      if (a.z - a.hz < 0.02) continue;
      for (const b of this.bodies) {
        if (Math.abs(a.z - a.hz - b.z - b.hz) > 0.02 || Math.hypot(a.x - b.x, a.y - b.y) > a.reach + b.reach) continue;
        a.under.push(b.id);
        b.over.push(a.id);
      }
    }
    // Every goal counts only candy that a hole of that size can surely get at, so no plate can
    // get stuck: pieces that fit, standing on nothing but pieces that fit.
    const byHeight = [...this.bodies].sort((a, b) => a.z - b.z);
    for (let size = 1; ; size++) {
      const room = this.radiusAt(size) * ROOM;
      const ok = new Uint8Array(this.bodies.length);
      let sum = 0;
      for (const b of byHeight) {
        if (b.need > room || b.under.some((i) => !ok[i])) continue;
        ok[b.id] = 1;
        sum += b.worth;
      }
      this.goals.push(sum * TO_GROW);
      if (size >= MIN_GROWTHS && this.bodies.every((b) => b.need <= room)) break;
    }
    this.sizes = this.goals.length + 1;
    // Each goal is the same number of times the last, so growth comes early and keeps coming.
    const last = this.goals.length - 1;
    const most = Math.max(FIRST_GOAL, this.total * 0.5);
    this.goals.forEach((g, i) => (this.goals[i] = Math.min(g, FIRST_GOAL * (most / FIRST_GOAL) ** (i / last))));
  }

  radiusAt(size: number): number {
    return START * SIZE_STEP ** (size - 1);
  }

  /** Share of the plate eaten, 0 to 1. */
  get eaten(): number {
    return this.eatenCount === this.bodies.length ? 1 : this.points / this.total;
  }

  /** How far it is to the next size, 0 to 1. At the last size, to the end of the plate. */
  get progress(): number {
    const from = this.goals[this.size - 2] ?? 0;
    const to = this.goals[this.size - 1] ?? this.total * FINISH_AT;
    return Math.max(0, Math.min(1, (this.points - from) / Math.max(1e-6, to - from)));
  }

  fits(b: Body): boolean {
    return b.need <= this.r * ROOM;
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
    // The hole passes under anything too big for it.
    if (ground && !this.fits(a)) return true;
    // Something long can't bridge the hole once the hole is under its middle.
    if (ground && (a.x - this.x) ** 2 + (a.y - this.y) ** 2 < (this.r * 0.6) ** 2) return false;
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

  /** Let a piece go, with everything that stands or lies on it. */
  loosen(first: Body): void {
    const todo = [first];
    while (todo.length) {
      const b = todo.pop()!;
      if (b.state !== State.Standing && b.state !== State.Resting) continue;
      if (b.state === State.Standing) this.events.broke++;
      b.state = State.Loose;
      b.still = b.age = b.snag = 0;
      for (const i of b.over) if (this.bodies[i].state === State.Standing) todo.push(this.bodies[i]);
      for (const o of this.bodies) {
        if (o.state !== State.Resting || o.z < b.z) continue;
        const gap = o.reach + b.reach;
        if ((o.x - b.x) ** 2 + (o.y - b.y) ** 2 + (o.z - b.z) ** 2 < gap * gap) todo.push(o);
      }
    }
  }

  step(): CandyEvents {
    const ev = (this.events = quiet());
    if (this.over) return ev;
    this.moveHole();

    for (const b of this.bodies) {
      if (b.state === State.Standing) {
        const near = b.z - b.hz < 0.02 && (b.x - this.x) ** 2 + (b.y - this.y) ** 2 < (this.r + b.reach) ** 2;
        if (near && !this.held(b)) this.loosen(b);
      } else if (b.state === State.Resting) {
        // Never left hanging: it goes as soon as anything it was lying on has gone.
        if (!b.grounded && b.on.some((i) => !this.atRest(this.bodies[i]))) this.loosen(b);
        else if (b.z < b.reach + 0.1 && this.fits(b) && (b.x - this.x) ** 2 + (b.y - this.y) ** 2 < (this.r + b.reach * 0.8) ** 2) this.loosen(b);
      }
    }

    const { solver } = this;
    solver.begin(this.vx, this.vy);
    for (const b of this.bodies) {
      if (b.state !== State.Loose && b.state !== State.Falling) continue;
      this.pull(b);
      this.admit(b);
    }
    // Knocking a standing piece loose adds it to the end of the list, so it is met here too.
    for (let i = 2; i < solver.moving.length; i++) {
      const b = solver.moving[i] as Body;
      if (b.fall > STUCK_STEPS) continue;
      this.touchPlate(b);
      this.touchOthers(b);
    }
    solver.finish();
    for (const b of solver.moving as (Body | null)[]) if (b) this.settle(b);

    if (!this.finishing && (this.eaten >= FINISH_AT || this.bodies.length - this.eatenCount <= 3)) {
      this.finishing = true;
      ev.finishing = true;
    }
    if (this.finishing) {
      if (this.finishFor > FINISH_TIME) for (const b of this.bodies) if (b.state !== State.Gone) {
        if (b.state !== State.Falling) this.swallow(b);
        b.state = State.Gone;
      }
      if (this.bodies.every((b) => b.state === State.Gone)) {
        this.over = true;
        ev.cleared = true;
      }
    }
    return ev;
  }

  private atRest(b: Body): boolean {
    return b.state === State.Standing || b.state === State.Resting;
  }

  /** Let the solver move a body this step. Over the hole it is in free fall. */
  private admit(b: Body): void {
    b.grounded = false;
    b.on.length = 0;
    const over = b.state === State.Falling || (this.fits(b) && Math.hypot(b.x - this.x, b.y - this.y) < this.r * 0.8);
    this.solver.add(b, over ? DROP : undefined);
  }

  private moveHole(): void {
    const speed = 6.5 + this.r * 1.2;
    const [ox, oy] = [this.x, this.y];
    this.vx += (this.mx * speed - this.vx) * 0.2;
    this.vy += (this.my * speed - this.vy) * 0.2;
    this.x += this.vx * DT;
    this.y += this.vy * DT;
    const far = Math.hypot(this.x, this.y);
    const lim = this.plate.radius - 0.6;
    if (far > lim) {
      this.x *= lim / far;
      this.y *= lim / far;
    }
    this.vx = (this.x - ox) / DT;
    this.vy = (this.y - oy) / DT;

    while (this.size < this.sizes && this.points >= this.goals[this.size - 1]) {
      this.size++;
      this.events.grew = true;
    }
    this.giant = Math.max(0, this.giant - DT);
    if (this.finishing) {
      // The grand finale: faster and faster, until the plate is all hole.
      this.finishFor += DT;
      this.r += (1.5 + this.r * 2.2) * DT;
      this.r = Math.min(this.r, this.plate.radius * 2.1);
      return;
    }
    // It swells a little with every bite, and jumps when it reaches a size.
    const aim = this.radiusAt(this.size) * (1 + 0.1 * this.progress) * (this.giant > 0 ? 1.6 : 1);
    this.r += (aim - this.r) * 0.1;
  }

  private swallow(b: Body): void {
    b.state = State.Falling;
    b.fall = 0;
    this.eatenCount++;
    this.points += b.worth;
    this.events.eaten.push(b);
    if (!b.power) return;
    this.events.powers.push(b.power);
    if (b.power === 'giant') this.giant = GIANT_TIME;
    else this.blast(this.x, this.y, this.r + 5);
  }

  /** Throw everything within reach outwards and up. */
  private blast(x: number, y: number, reach: number): void {
    const near = this.bodies.filter((b) => b.state < State.Falling && Math.hypot(b.x - x, b.y - y, b.z) < reach + b.reach);
    for (const b of near) {
      this.loosen(b);
      const [dx, dy] = [b.x - x, b.y - y];
      const d = Math.hypot(dx, dy) || 1e-6;
      const k = Math.max(0, 1 - Math.hypot(d, b.z) / (reach + b.reach)) / Math.sqrt(Math.max(1, b.mass));
      b.vx += (dx / d) * 15 * k;
      b.vy += (dy / d) * 15 * k;
      b.vz += 9 * k;
      // Top over first, the way it is thrown.
      b.wx += (-dy / d) * 7 * k;
      b.wy += (dx / d) * 7 * k;
    }
  }

  /** The hole draws in loose pieces near its rim. */
  private pull(b: Body): void {
    if (b.state !== State.Loose || !this.fits(b)) return;
    const dx = this.x - b.x;
    const dy = this.y - b.y;
    const d = Math.hypot(dx, dy) || 1e-6;
    if (d > this.r + PULL_REACH || b.z > b.reach + 1) return;
    const a = PULL * DT;
    b.vx += (dx / d) * a;
    b.vy += (dy / d) * a;
  }

  /** What becomes of a body once it has moved: swallowed, gone, or lying still. */
  private settle(b: Body): void {
    const d = Math.hypot(b.x - this.x, b.y - this.y);
    if (b.state === State.Falling) {
      b.fall++;
      if (b.fall > STUCK_STEPS) b.vz = Math.min(b.vz, -10);
      if (b.z < -this.depth) b.state = State.Gone;
      return;
    }
    b.age++;
    if (b.z < -0.12 && d < this.r) return this.swallow(b);
    // Something long that lies right across the hole tips up and slips in.
    b.snag = this.fits(b) && d < this.r * 0.6 && b.z < b.reach ? b.snag + (b.vz > -1 ? 1 : 0) : 0;
    if (b.snag > SNAG_STEPS) {
      const flat = b.hx > b.hy;
      b.wx += b.m[flat ? 1 : 0] * 5;
      b.wy += b.m[flat ? 4 : 3] * 5;
      if (b.snag > SNAG_STEPS * 3) {
        this.swallow(b);
        b.fall = STUCK_STEPS;
        return;
      }
    }
    const slow = b.vx ** 2 + b.vy ** 2 + b.vz ** 2 + (b.wx ** 2 + b.wy ** 2 + b.wz ** 2) * 0.1;
    // Something that jitters for a long while is stopped too.
    if (slow < 0.05 || (b.age > 360 && slow < 0.4)) b.still++;
    else b.still = 0;
    // Only on something that is itself at rest, so heaps settle from the bottom up.
    const footed = b.grounded || (b.on.length > 0 && b.on.every((i) => this.atRest(this.bodies[i])));
    if (b.still > 20 && footed && !(this.fits(b) && d < this.r + b.reach * 0.8) && !this.finishing) {
      b.state = State.Resting;
      b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0;
    }
  }

  /** How deep the hole is. */
  get depth(): number {
    return Math.min(16, 4 + this.r * 2);
  }

  // ---------- Contacts ----------
  private touchOthers(a: Body): void {
    const { solver, bodies } = this;
    const { friction } = this.plate.world;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const gap = a.reach + b.reach + 0.04;
      const [dx, dy, dz] = [a.x - b.x, a.y - b.y, a.z - b.z];
      if (dx * dx + dy * dy + dz * dz > gap * gap || b === a || b.state === State.Gone || b.fall > STUCK_STEPS) continue;
      // Two moving bodies are met once, from the one that comes first.
      if (b.slot && b.slot < a.slot) continue;
      if (!touch(a, b)) continue;
      if (!b.slot) {
        // Something wedged into a piece at rest needs it to give way.
        const wedged = b.state === State.Resting && a.state === State.Loose && hit.sep.subarray(0, hit.n).some((v) => v < -0.1);
        if (wedged || this.knocks(a, b)) {
          this.loosen(b);
          for (const o of bodies) if (o.state === State.Loose && !o.slot) {
            this.admit(o);
          }
        }
      }
      if (hit.nz > 0.2) a.on.push(b.id);
      else if (hit.nz < -0.2 && b.slot) b.on.push(a.id);
      const slick = a.state === State.Falling || b.state === State.Falling ? 0.05 : friction;
      for (let k = 0; k < hit.n; k++) {
        solver.contact(a, b.slot, b.slot ? b : null, b.id, hit.x[k], hit.y[k], hit.z[k], hit.nx, hit.ny, hit.nz, hit.sep[k], slick, Math.max(a.bounce, b.bounce));
      }
    }
  }

  /** Whether a moving body hits one at rest hard enough to set it going. */
  private knocks(a: Body, b: Body): boolean {
    if (a.state === State.Falling) return false;
    const { nx, ny, nz } = hit;
    let most = 0;
    for (let k = 0; k < hit.n; k++) {
      const [x, y, z] = [hit.x[k] - a.x, hit.y[k] - a.y, hit.z[k] - a.z];
      const v = (a.vx + a.wy * z - a.wz * y) * nx + (a.vy + a.wz * x - a.wx * z) * ny + (a.vz + a.wx * y - a.wy * x) * nz;
      most = Math.max(most, -v);
    }
    // Straight down is the way things are built to take a load.
    const push = (most * a.mass) / b.mass / (nz > 0.8 ? 4 : 1);
    return most > 0.7 && push > (b.state === State.Standing ? 0.9 : 0.6);
  }

  /** The plate, the rim and wall of the hole, and the edge of the plate. */
  private touchPlate(b: Body): void {
    const { solver } = this;
    const { friction } = this.plate.world;
    const far = Math.hypot(b.x, b.y);
    const lim = this.plate.radius - 0.3;
    if (far + b.reach * 0.7 > lim && b.state === State.Loose) {
      const [nx, ny] = [-b.x / far, -b.y / far];
      solver.contact(b, STILL, null, EDGE_ID, b.x - nx * b.reach * 0.7, b.y - ny * b.reach * 0.7, b.z, nx, ny, 0, lim - far - b.reach * 0.7, 0.1, 0.3);
    }
    if (b.z > b.reach + 0.05 + Math.max(0, -b.vz * DT * 1.3)) return;
    const m = b.m;
    const dHole = Math.hypot(b.x - this.x, b.y - this.y);
    const open = (b.state === State.Falling || this.fits(b)) && dHole < this.r * (1 + FLARE) + b.reach + 1;
    if (b.shape === 'ball') {
      this.corner(b, b.x, b.y, b.z - b.hz, open, friction, 0);
      if (open && b.z < b.hz) this.wallBall(b, dHole);
    } else if (b.shape === 'box') {
      for (let i = 0; i < 8; i++) {
        const u = i & 1 ? b.hx : -b.hx;
        const v = i & 2 ? b.hy : -b.hy;
        const w = i & 4 ? b.hz : -b.hz;
        this.corner(b, b.x + m[0] * u + m[1] * v + m[2] * w, b.y + m[3] * u + m[4] * v + m[5] * w, b.z + m[6] * u + m[7] * v + m[8] * w, open, friction, 1);
      }
    } else if (!open && Math.abs(m[8]) < 0.98) {
      // Lying down or leaning: the lowest line along its side, so that it rolls smoothly.
      const k = b.round / Math.sqrt(1 - m[8] * m[8]);
      const [x, y, z] = [m[2] * m[8] * k, m[5] * m[8] * k, (m[8] * m[8] - 1) * k];
      for (const s of [-b.hz, b.hz]) this.corner(b, b.x + x + m[2] * s, b.y + y + m[5] * s, b.z + z + m[8] * s, false, friction, 1);
    } else {
      for (let i = 0; i < CAP; i++) {
        const u = Math.cos((i / CAP) * TAU) * b.round;
        const v = Math.sin((i / CAP) * TAU) * b.round;
        for (const w of [-b.hz, b.hz]) this.corner(b, b.x + m[0] * u + m[1] * v + m[2] * w, b.y + m[3] * u + m[4] * v + m[5] * w, b.z + m[6] * u + m[7] * v + m[8] * w, open, friction, 1);
      }
    }
    if (open && Math.abs(dHole - this.r) < b.reach + 0.1 && b.z > -b.reach) this.rim(b);
    else if (open && dHole + this.r < b.reach) this.rim(b);
  }

  private corner(b: Body, x: number, y: number, z: number, open: boolean, friction: number, wall: number): void {
    // Look one step ahead, so that fast pieces land on the plate and not in it.
    if (z > 0.04 + Math.max(0, -b.vz * DT * 1.3)) return;
    if (open) {
      const dx = this.x - x;
      const dy = this.y - y;
      const d = Math.hypot(dx, dy) || 1e-6;
      const deep = Math.max(0, -z);
      const into = d - (this.r + deep * FLARE);
      if (z < -0.02 && wall && into > -0.04 && into < deep) {
        this.solver.contact(b, WALL, null, WALL_ID, x, y, z, dx / d, dy / d, 0, -into, 0.02, 0);
        return;
      }
      if (d < this.r) return;
      // Under the lip, where the hole is wider than its mouth.
      if (z < -0.02 && into <= -0.04) return;
      if (b.state === State.Falling) return;
    }
    if (z < 0.05) b.grounded = true;
    this.solver.contact(b, STILL, null, GROUND_ID, x, y, z, 0, 0, 1, z, friction, b.bounce);
  }

  private wallBall(b: Body, d: number): void {
    const into = d + b.hx - (this.r + Math.max(0, -b.z) * FLARE);
    if (into < -0.04 || b.z > 0 || d < 1e-6) return;
    const [nx, ny] = [(this.x - b.x) / d, (this.y - b.y) / d];
    this.solver.contact(b, WALL, null, WALL_ID, b.x - nx * b.hx, b.y - ny * b.hx, b.z, nx, ny, 0, -into, 0.02, 0);
  }

  /** The rim holding up whatever hangs over it: the points of the rim that reach into b. */
  private rim(b: Body): void {
    const ball = b.shape === 'ball';
    let [deepest, next, a1, a2] = [0.02, 0.02, -1, -1];
    const from = Math.atan2(b.y - this.y, b.x - this.x);
    // Points crowd together on the side nearest the body when the hole is large beside it.
    const span = this.r > b.reach ? Math.min(Math.PI, 1.3 * Math.asin(Math.min(1, b.reach / this.r))) : Math.PI;
    const at = (i: number) => from + ((i / RIM) * 2 - 1) * span;
    for (let i = 0; i <= RIM; i++) {
      const a = at(i);
      const gap = gapTo(b, this.x + Math.cos(a) * this.r, this.y + Math.sin(a) * this.r, 0);
      if (gap < deepest) {
        if (i - a1 > 3) [next, a2] = [deepest, a1];
        [deepest, a1] = [gap, i];
      } else if (gap < next && i - a1 > 3) [next, a2] = [gap, i];
    }
    for (const i of ball ? [a1] : [a1, a2]) {
      if (i < 0) continue;
      const x = this.x + Math.cos(at(i)) * this.r;
      const y = this.y + Math.sin(at(i)) * this.r;
      const gap = gapTo(b, x, y, 0);
      // Never downwards: the rim can only hold things up or push them off sideways.
      if (out.z > 0.05) continue;
      this.solver.contact(b, WALL, null, RIM_ID, x, y, 0, -out.x, -out.y, -out.z, Math.max(-0.3, gap), 0.08, 0);
    }
  }
}
