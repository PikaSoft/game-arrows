import { Rng } from '../../../shared/rng';

/** Simulation steps per second. Small steps keep shots from skipping through rocks. */
export const STEP_HZ = 120;
const DT = 1 / STEP_HZ;

/** The field, in units. Everything that leaves one edge comes back on the other. */
export const W = 16;
export const H = 22;

export const START_LIVES = 3;
export const MAX_LIVES = 5;
/** One more life each time the score passes a multiple of this. */
export const EXTRA_LIFE_EVERY = 10000;

/** The ship: a dart this long (nose to tail) and this wide, hit as a circle. */
export const SHIP_LEN = 1.0;
export const SHIP_R = 0.4;
/** Turning speed (radians per second), push while thrusting, and the top speed. */
export const TURN_RATE = 5.2;
export const THRUST = 14;
export const MAX_SPEED = 9;
/** Speed kept after one second of drifting: the ship slows down by itself. */
export const DRAG_PER_SEC = 0.45;

/** The ship fires by itself this often (seconds), with at most MAX_SHOTS in flight. */
export const FIRE_EVERY = 0.22;
export const MAX_SHOTS = 4;
export const SHOT_SPEED = 15;
/** Seconds a shot flies before it fades. */
export const SHOT_LIFE = 0.95;

/** Seconds the ship is gone after a hit, and then blinks (and can't be hit). */
export const RESPAWN_TIME = 1.5;
export const SAFE_TIME = 2.5;
/** A respawn waits (up to RESPAWN_WAIT_MAX seconds) until no rock is this close to the middle. */
export const RESPAWN_CLEAR = 3.2;
const RESPAWN_WAIT_MAX = 4;

/** Warp: jump to a random clear spot. It needs this long to charge again. */
export const WARP_COOLDOWN = 4;
/** Warp never lands this close to a rock or saucer. */
export const WARP_CLEAR = 2.2;

/** Rock sizes 3 (big), 2 (middle) and 1 (small): radius and points. */
export const ROCK_R = [0, 0.45, 0.85, 1.5];
export const ROCK_POINTS = [0, 100, 50, 20];
/** Corners on a rock's outline. */
export const ROCK_SIDES = 10;

/** Saucers: a big one fires anywhere, a small one (wave 4 on) aims at the ship. */
export const SAUCER_R = [0, 0.45, 0.7];
export const SAUCER_POINTS = [0, 1000, 200];
const SAUCER_SPEED = 3;
const SAUCER_FIRE_EVERY = 1.1;
const SAUCER_SHOT_SPEED = 9;
const SAUCER_SHOT_LIFE = 1.4;

/** Seconds between the last rock going and the next wave. */
export const WAVE_GAP = 2;
/** Bonus for clearing a wave, times the wave number. */
export const WAVE_BONUS = 100;
/** New rocks never start this close to the ship. */
export const SPAWN_CLEAR = 5.5;

export interface Rock {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: 1 | 2 | 3;
  /** Spin, and its angle now. */
  spin: number;
  angle: number;
  /** Outline: radius of each corner as a share of the rock's radius. */
  shape: number[];
}

export interface Shot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  /** Fired by a saucer (hurts the ship) rather than by the ship. */
  enemy: boolean;
}

export interface Saucer {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 1 small (aims), 2 big. */
  size: 1 | 2;
  fireLeft: number;
  turnLeft: number;
  /** Seconds left before it flies off. */
  life: number;
}

/** What happened during a step, for sound and effects. */
export interface Events {
  fired: boolean;
  rocksHit: { x: number; y: number; size: number; points: number }[];
  saucerHit: { x: number; y: number; points: number } | null;
  saucerCame: boolean;
  saucerFired: boolean;
  playerHit: { x: number; y: number } | null;
  respawned: boolean;
  warped: { fromX: number; fromY: number } | null;
  extraLife: boolean;
  waveCleared: boolean;
  waveStarted: boolean;
  gameOver: boolean;
}

export const noEvents = (): Events => ({
  fired: false,
  rocksHit: [],
  saucerHit: null,
  saucerCame: false,
  saucerFired: false,
  playerHit: null,
  respawned: false,
  warped: null,
  extraLife: false,
  waveCleared: false,
  waveStarted: false,
  gameOver: false,
});

/** Wrap a coordinate into [0, size). */
export function wrap(v: number, size: number): number {
  return ((v % size) + size) % size;
}

/** The shortest way from a to b across the wrapping edges. */
export function delta(a: number, b: number, size: number): number {
  let d = b - a;
  if (d > size / 2) d -= size;
  else if (d < -size / 2) d += size;
  return d;
}

/** Distance squared between two points on the wrapping field. */
export function dist2(ax: number, ay: number, bx: number, by: number): number {
  const dx = delta(ax, bx, W);
  const dy = delta(ay, by, H);
  return dx * dx + dy * dy;
}

/** Turn an angle difference into the range (-PI, PI]. */
function angleDiff(a: number): number {
  a = wrap(a + Math.PI, Math.PI * 2) - Math.PI;
  return a;
}

/**
 * The rules of the game with no drawing or timing: one `step()` advances 1/STEP_HZ of a
 * second. Everything is deterministic for a given seed and sequence of controls, so the
 * tests can play whole games.
 *
 * The ship points up at angle 0; angles turn clockwise on screen (y grows downwards).
 */
export class RocksSim {
  wave = 0;
  score = 0;
  lives = START_LIVES;
  over = false;
  time = 0;

  shipX = W / 2;
  shipY = H / 2;
  shipVx = 0;
  shipVy = 0;
  angle = 0;
  /** True while the ship is pushing (for the flame). */
  thrusting = false;
  /** Seconds until the ship comes back after a hit; 0 while it is in play. */
  deadLeft = 0;
  /** Seconds the ship still blinks and can't be hit. */
  safeLeft = 0;
  /** Seconds until warp is ready. */
  warpLeft = 0;

  rocks: Rock[] = [];
  shots: Shot[] = [];
  saucer: Saucer | null = null;
  /** Seconds until the next wave starts (only while between waves). */
  gapLeft = 0;

  /** Controls: turn (-1 left, 0, 1 right) and thrust (0 to 1), or a target heading. */
  private turn = 0;
  private push = 0;
  private aim: number | null = null;

  private fireLeft = 0;
  private saucerLeft = 0;
  private waitLeft = 0;
  private nextLifeAt = EXTRA_LIFE_EVERY;
  private rng: Rng;

  constructor(readonly seed: number) {
    this.rng = new Rng(seed);
    this.startWave();
  }

  // ---------- Queries ----------

  get shipAlive(): boolean {
    return !this.over && this.deadLeft <= 0;
  }

  /** Big rocks at the start of a wave. */
  static rocksFor(wave: number): number {
    return Math.min(9, 3 + wave);
  }

  /** Rock speed range for the wave: [slowest, fastest] for a big rock. */
  rockSpeed(): [number, number] {
    const k = Math.min(1, (this.wave - 1) / 10);
    return [0.8 + 0.6 * k, 1.8 + 1.4 * k];
  }

  /** Seconds between saucers, wave by wave. */
  saucerInterval(): number {
    return Math.max(9, 22 - this.wave * 1.5);
  }

  // ---------- Controls ----------

  /** Keys: turn left (-1) or right (1), and thrust on or off. */
  setKeys(turn: number, thrust: boolean): void {
    this.aim = null;
    this.turn = Math.sign(turn);
    this.push = thrust ? 1 : 0;
  }

  /**
   * Touch stick: turn towards a heading and push with a power from 0 to 1, or let go
   * with null. The push only counts once the ship faces roughly the right way, so a hard
   * turn doesn't send it off sideways.
   */
  setStick(heading: number | null, power = 0): void {
    this.turn = 0;
    this.aim = heading;
    this.push = heading === null ? 0 : Math.max(0, Math.min(1, power));
  }

  /** Jump to a random clear spot. False when warp isn't ready or the ship is gone. */
  warp(ev: Events = noEvents()): boolean {
    if (!this.shipAlive || this.warpLeft > 0 || this.gapLeft > 0) return false;
    const fromX = this.shipX;
    const fromY = this.shipY;
    let best = { x: this.shipX, y: this.shipY, d: -1 };
    for (let k = 0; k < 40; k++) {
      const x = 1 + this.rng.next() * (W - 2);
      const y = 1 + this.rng.next() * (H - 2);
      const d = this.nearestThreat(x, y);
      if (d > best.d) best = { x, y, d };
      if (d >= WARP_CLEAR) break;
    }
    this.shipX = best.x;
    this.shipY = best.y;
    this.shipVx = 0;
    this.shipVy = 0;
    this.warpLeft = WARP_COOLDOWN;
    ev.warped = { fromX, fromY };
    return true;
  }

  /** Distance from a point to the nearest rock's edge or saucer. */
  private nearestThreat(x: number, y: number): number {
    let best = Infinity;
    for (const r of this.rocks) best = Math.min(best, Math.sqrt(dist2(x, y, r.x, r.y)) - ROCK_R[r.size]);
    const s = this.saucer;
    if (s) best = Math.min(best, Math.sqrt(dist2(x, y, s.x, s.y)) - SAUCER_R[s.size]);
    return best;
  }

  // ---------- Waves ----------

  private makeRock(x: number, y: number, size: 1 | 2 | 3, heading?: number): Rock {
    const [lo, hi] = this.rockSpeed();
    // Smaller rocks fly faster.
    const speed = (lo + this.rng.next() * (hi - lo)) * (size === 3 ? 1 : size === 2 ? 1.35 : 1.7);
    const a = heading ?? this.rng.next() * Math.PI * 2;
    const shape = Array.from({ length: ROCK_SIDES }, () => 0.72 + this.rng.next() * 0.32);
    return {
      x: wrap(x, W),
      y: wrap(y, H),
      vx: Math.sin(a) * speed,
      vy: -Math.cos(a) * speed,
      size,
      spin: (this.rng.next() - 0.5) * 2,
      angle: this.rng.next() * Math.PI * 2,
      shape,
    };
  }

  private startWave(): void {
    this.wave++;
    this.rocks = [];
    this.shots = this.shots.filter((s) => !s.enemy);
    const n = RocksSim.rocksFor(this.wave);
    for (let k = 0; k < n; k++) {
      // Rocks start around the edges, never close to the ship.
      let x = 0;
      let y = 0;
      for (let t = 0; t < 30; t++) {
        if (this.rng.next() < 0.5) {
          x = this.rng.next() * W;
          y = this.rng.next() < 0.5 ? this.rng.next() * 2 : H - this.rng.next() * 2;
        } else {
          x = this.rng.next() < 0.5 ? this.rng.next() * 2 : W - this.rng.next() * 2;
          y = this.rng.next() * H;
        }
        if (dist2(x, y, this.shipX, this.shipY) >= SPAWN_CLEAR * SPAWN_CLEAR) break;
      }
      this.rocks.push(this.makeRock(x, y, 3));
    }
    this.saucer = null;
    this.saucerLeft = this.saucerInterval() * (0.8 + this.rng.next() * 0.4);
    this.gapLeft = 0;
  }

  private addScore(n: number, ev: Events): void {
    this.score += n;
    while (this.score >= this.nextLifeAt) {
      this.nextLifeAt += EXTRA_LIFE_EVERY;
      if (this.lives < MAX_LIVES) {
        this.lives++;
        ev.extraLife = true;
      }
    }
  }

  // ---------- Step ----------

  step(): Events {
    const ev = noEvents();
    if (this.over) return ev;
    this.time += DT;
    if (this.safeLeft > 0) this.safeLeft = Math.max(0, this.safeLeft - DT);
    if (this.warpLeft > 0) this.warpLeft = Math.max(0, this.warpLeft - DT);

    this.moveShip(ev);
    this.moveRocks();
    this.moveSaucer(ev);
    this.moveShots(ev);
    if (this.shipAlive) this.shipHits(ev);
    if (this.over) return ev;

    if (this.gapLeft > 0) {
      this.gapLeft -= DT;
      if (this.gapLeft <= 0) {
        this.startWave();
        ev.waveStarted = true;
      }
    } else if (this.rocks.length === 0 && !this.saucer) {
      ev.waveCleared = true;
      this.addScore(WAVE_BONUS * this.wave, ev);
      this.gapLeft = WAVE_GAP;
    }
    return ev;
  }

  private moveShip(ev: Events): void {
    if (this.deadLeft > 0) {
      this.thrusting = false;
      this.deadLeft -= DT;
      if (this.deadLeft > 0) return;
      // Come back in the middle once it's clear (or after a while regardless).
      this.waitLeft -= DT;
      const clear = this.nearestThreat(W / 2, H / 2) >= RESPAWN_CLEAR;
      if (!clear && this.waitLeft > 0) {
        this.deadLeft = DT / 2;
        return;
      }
      this.deadLeft = 0;
      this.shipX = W / 2;
      this.shipY = H / 2;
      this.shipVx = 0;
      this.shipVy = 0;
      this.angle = 0;
      this.safeLeft = SAFE_TIME;
      this.fireLeft = 0.3;
      ev.respawned = true;
      return;
    }

    // Turning.
    if (this.aim !== null) {
      const d = angleDiff(this.aim - this.angle);
      const most = TURN_RATE * DT;
      this.angle += Math.max(-most, Math.min(most, d));
    } else this.angle += this.turn * TURN_RATE * DT;
    this.angle = wrap(this.angle, Math.PI * 2);

    // Pushing.
    let push = this.push;
    if (this.aim !== null) push *= Math.max(0, Math.cos(angleDiff(this.aim - this.angle)));
    this.thrusting = push > 0.05;
    if (push > 0) {
      this.shipVx += Math.sin(this.angle) * THRUST * push * DT;
      this.shipVy -= Math.cos(this.angle) * THRUST * push * DT;
    }
    const drag = Math.pow(DRAG_PER_SEC, DT);
    this.shipVx *= drag;
    this.shipVy *= drag;
    const sp = Math.hypot(this.shipVx, this.shipVy);
    if (sp > MAX_SPEED) {
      this.shipVx *= MAX_SPEED / sp;
      this.shipVy *= MAX_SPEED / sp;
    }
    this.shipX = wrap(this.shipX + this.shipVx * DT, W);
    this.shipY = wrap(this.shipY + this.shipVy * DT, H);

    // Firing, by itself.
    this.fireLeft -= DT;
    if (this.fireLeft <= 0 && this.shots.filter((s) => !s.enemy).length < MAX_SHOTS) {
      const sx = Math.sin(this.angle);
      const sy = -Math.cos(this.angle);
      this.shots.push({
        x: wrap(this.shipX + sx * SHIP_LEN * 0.55, W),
        y: wrap(this.shipY + sy * SHIP_LEN * 0.55, H),
        vx: sx * SHOT_SPEED + this.shipVx * 0.5,
        vy: sy * SHOT_SPEED + this.shipVy * 0.5,
        life: SHOT_LIFE,
        enemy: false,
      });
      this.fireLeft = FIRE_EVERY;
      ev.fired = true;
    }
  }

  private moveRocks(): void {
    for (const r of this.rocks) {
      r.x = wrap(r.x + r.vx * DT, W);
      r.y = wrap(r.y + r.vy * DT, H);
      r.angle += r.spin * DT;
    }
  }

  private moveSaucer(ev: Events): void {
    const s = this.saucer;
    if (!s) {
      if (this.gapLeft > 0 || this.rocks.length === 0) return;
      this.saucerLeft -= DT;
      if (this.saucerLeft > 0) return;
      this.saucerLeft = this.saucerInterval() * (0.8 + this.rng.next() * 0.4);
      // Small saucers from wave 4, more often as waves go on.
      const small = this.wave >= 4 && this.rng.next() < Math.min(0.75, 0.25 + 0.06 * this.wave);
      const dir = this.rng.next() < 0.5 ? 1 : -1;
      this.saucer = {
        x: dir === 1 ? 0 : W - 0.001,
        y: 2 + this.rng.next() * (H - 4),
        vx: dir * SAUCER_SPEED * (small ? 1.3 : 1),
        vy: 0,
        size: small ? 1 : 2,
        fireLeft: 0.8,
        turnLeft: 1 + this.rng.next(),
        // Long enough to cross the field once.
        life: W / (SAUCER_SPEED * (small ? 1.3 : 1)),
      };
      ev.saucerCame = true;
      return;
    }
    s.life -= DT;
    if (s.life <= 0) {
      this.saucer = null;
      return;
    }
    s.turnLeft -= DT;
    if (s.turnLeft <= 0) {
      s.turnLeft = 0.9 + this.rng.next() * 1.2;
      s.vy = this.rng.pick([-1, 0, 1]) * Math.abs(s.vx) * 0.6;
    }
    s.x = wrap(s.x + s.vx * DT, W);
    s.y = wrap(s.y + s.vy * DT, H);
    s.fireLeft -= DT;
    if (s.fireLeft <= 0) {
      s.fireLeft = SAUCER_FIRE_EVERY * (0.7 + this.rng.next() * 0.6);
      let a = this.rng.next() * Math.PI * 2;
      if (s.size === 1 && this.shipAlive) {
        // Aim at the ship, less wildly as waves go on.
        const dx = delta(s.x, this.shipX, W);
        const dy = delta(s.y, this.shipY, H);
        const miss = Math.max(0.06, 0.4 - 0.03 * this.wave);
        a = Math.atan2(dx, -dy) + (this.rng.next() - 0.5) * 2 * miss;
      }
      this.shots.push({
        x: s.x,
        y: s.y,
        vx: Math.sin(a) * SAUCER_SHOT_SPEED,
        vy: -Math.cos(a) * SAUCER_SHOT_SPEED,
        life: SAUCER_SHOT_LIFE,
        enemy: true,
      });
      ev.saucerFired = true;
    }
    // A saucer that flies into a rock breaks it and is gone.
    const hit = this.rocks.findIndex((r) => dist2(s.x, s.y, r.x, r.y) < (ROCK_R[r.size] + SAUCER_R[s.size]) ** 2);
    if (hit >= 0) {
      this.breakRock(hit, ev, false);
      this.saucer = null;
    }
  }

  private moveShots(ev: Events): void {
    const keep: Shot[] = [];
    for (const sh of this.shots) {
      sh.x = wrap(sh.x + sh.vx * DT, W);
      sh.y = wrap(sh.y + sh.vy * DT, H);
      sh.life -= DT;
      if (sh.life > 0 && !this.shotHits(sh, ev)) keep.push(sh);
    }
    this.shots = keep;
  }

  /** True when the shot hit something (and is spent). */
  private shotHits(sh: Shot, ev: Events): boolean {
    const hit = this.rocks.findIndex((r) => dist2(sh.x, sh.y, r.x, r.y) < ROCK_R[r.size] ** 2);
    if (hit >= 0) {
      this.breakRock(hit, ev, !sh.enemy);
      return true;
    }
    const s = this.saucer;
    if (!sh.enemy && s && dist2(sh.x, sh.y, s.x, s.y) < SAUCER_R[s.size] ** 2) {
      const points = SAUCER_POINTS[s.size];
      this.addScore(points, ev);
      ev.saucerHit = { x: s.x, y: s.y, points };
      this.saucer = null;
      return true;
    }
    return false;
  }

  /** Break a rock into two smaller ones (or dust). Scores when the ship did it. */
  private breakRock(i: number, ev: Events, scores: boolean): void {
    const r = this.rocks[i];
    this.rocks.splice(i, 1);
    const points = scores ? ROCK_POINTS[r.size] : 0;
    if (points) this.addScore(points, ev);
    ev.rocksHit.push({ x: r.x, y: r.y, size: r.size, points });
    if (r.size === 1) return;
    const size = (r.size - 1) as 1 | 2;
    const base = Math.atan2(r.vx, -r.vy);
    for (const side of [-1, 1]) {
      const a = base + side * (0.35 + this.rng.next() * 0.6);
      this.rocks.push(this.makeRock(r.x, r.y, size, a));
    }
  }

  /** The ship against rocks, a saucer and saucer shots. */
  private shipHits(ev: Events): void {
    if (this.safeLeft > 0) return;
    const x = this.shipX;
    const y = this.shipY;
    const ri = this.rocks.findIndex((r) => dist2(x, y, r.x, r.y) < (ROCK_R[r.size] * 0.9 + SHIP_R) ** 2);
    if (ri >= 0) {
      // Crashing still breaks the rock, and still scores it.
      this.breakRock(ri, ev, true);
      return this.loseLife(ev);
    }
    const s = this.saucer;
    if (s && dist2(x, y, s.x, s.y) < (SAUCER_R[s.size] + SHIP_R) ** 2) {
      const points = SAUCER_POINTS[s.size];
      this.addScore(points, ev);
      ev.saucerHit = { x: s.x, y: s.y, points };
      this.saucer = null;
      return this.loseLife(ev);
    }
    const si = this.shots.findIndex((sh) => sh.enemy && dist2(x, y, sh.x, sh.y) < SHIP_R ** 2);
    if (si >= 0) {
      this.shots.splice(si, 1);
      return this.loseLife(ev);
    }
  }

  private loseLife(ev: Events): void {
    this.lives--;
    ev.playerHit = { x: this.shipX, y: this.shipY };
    this.thrusting = false;
    if (this.lives <= 0) {
      this.lives = 0;
      this.over = true;
      ev.gameOver = true;
      return;
    }
    this.deadLeft = RESPAWN_TIME;
    this.waitLeft = RESPAWN_WAIT_MAX;
    this.warpLeft = 0;
    // Saucer shots in flight go, so the comeback is fair.
    this.shots = this.shots.filter((s) => !s.enemy);
  }
}
