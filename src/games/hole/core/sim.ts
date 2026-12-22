import { Rng } from '../../../shared/rng';
import { BLOCKS, buildTown, Item, KINDS, makeItem, placePerson, placeVehicle, roadMiddle, SIZE, Town } from './town';

export const STEP_HZ = 60;
const DT = 1 / STEP_HZ;

/** A round lasts this many seconds. */
export const ROUND_TIME = 120;
/** You and five rivals. You are always hole 0. */
export const HOLES = 6;
export const NAMES = ['You', 'Gulp', 'Pip', 'Nibbles', 'Dunk', 'Mo'];

/** Radius of a hole at each size, and the score that reaches it. Sizes count from 1. */
export const RADII = [0.7, 0.95, 1.2, 1.5, 1.85, 2.25, 2.7, 3.2, 3.7, 4.2];
export const SIZE_AT = [0, 12, 32, 70, 130, 220, 350, 520, 740, 1020];
export const MAX_SIZE = RADII.length;

/** Speed in units per second: big holes are a little faster. */
export const speedFor = (r: number): number => 5 + r * 0.45;
/** Holes swell to a new radius at this rate (units per second). */
const GROW_RATE = 1.2;

/** Points for swallowing a hole, times its size. */
export const HOLE_POINTS = 12;
/** Seconds a swallowed hole is gone, then how long it can't be swallowed (or swallow a hole). */
export const OUT_TIME = 3;
export const SAFE_TIME = 3;

/** Seconds something takes to drop out of sight. */
export const FALL_TIME = 0.7;
/** People and vehicles come back this long after they are swallowed. */
export const RETURN_TIME = 12;

const DRIVE_SPEED = 3;
const WALK_SPEED = 0.8;

export interface Hole {
  x: number;
  y: number;
  /** Radius now; it swells towards RADII[size - 1]. */
  r: number;
  size: number;
  score: number;
  /** Which way it is moving, length 0 to 1. */
  mx: number;
  my: number;
  /** Seconds until it comes back after being swallowed (0 while in play). */
  outLeft: number;
  safeLeft: number;
  /** Rivals only: how fast they go for their size, where they head and when they think again. */
  skill: number;
  tx: number;
  ty: number;
  thinkLeft: number;
}

/** What happened during a step, for sound and effects. Only your own swallowing is listed. */
export interface Events {
  swallowed: { kind: Item['kind']; x: number; y: number; points: number }[];
  grew: boolean;
  /** One hole swallowed another. */
  holes: { by: number; who: number; x: number; y: number; points: number }[];
  back: boolean;
  over: boolean;
}

export const noEvents = (): Events => ({ swallowed: [], grew: false, holes: [], back: false, over: false });

export const sizeFor = (score: number): number => {
  let s = 1;
  while (s < MAX_SIZE && score >= SIZE_AT[s]) s++;
  return s;
};

export class HoleSim {
  readonly town: Town;
  readonly holes: Hole[] = [];
  timeLeft = ROUND_TIME;
  over = false;
  private rng: Rng;

  constructor(seed: number) {
    this.rng = new Rng(seed);
    this.town = buildTown(this.rng);
    // Everyone starts on a crossing, spread round the town.
    const starts = this.rng.shuffle([[1, 0], [4, 0], [0, 3], [5, 2], [1, 5], [4, 5]].map(([a, b]) => [roadMiddle(a), roadMiddle(b)]));
    for (let i = 0; i < HOLES; i++) {
      const [x, y] = starts[i];
      this.holes.push({
        x, y, r: RADII[0], size: 1, score: 0, mx: 0, my: 0, outLeft: 0, safeLeft: 0,
        skill: i === 0 ? 1 : 0.6 + 0.06 * i, tx: x, ty: y, thinkLeft: 0,
      });
    }
  }

  get player(): Hole {
    return this.holes[0];
  }

  /** Steer your hole. Anything longer than 1 counts as 1. */
  setMove(dx: number, dy: number): void {
    const len = Math.max(1, Math.hypot(dx, dy));
    this.player.mx = dx / len;
    this.player.my = dy / len;
  }

  /** Hole numbers, best score first. */
  standings(): number[] {
    return this.holes.map((_, i) => i).sort((a, b) => this.holes[b].score - this.holes[a].score || a - b);
  }

  /** Your place: 1 is first. */
  get place(): number {
    return this.standings().indexOf(0) + 1;
  }

  step(): Events {
    const ev = noEvents();
    if (this.over) return ev;
    this.moveTown();
    this.holes.forEach((h, i) => {
      if (h.outLeft > 0) {
        h.outLeft -= DT;
        if (h.outLeft <= 0) {
          this.comeBack(h);
          if (i === 0) ev.back = true;
        }
        return;
      }
      h.safeLeft = Math.max(0, h.safeLeft - DT);
      if (i > 0) this.think(i);
      const v = speedFor(h.r) * h.skill * DT;
      h.x = Math.min(SIZE, Math.max(0, h.x + h.mx * v));
      h.y = Math.min(SIZE, Math.max(0, h.y + h.my * v));
      h.r = Math.min(RADII[h.size - 1], h.r + GROW_RATE * DT);
      this.swallowItems(i, ev);
    });
    this.swallowHoles(ev);
    this.timeLeft = Math.max(0, this.timeLeft - DT);
    // Rounding must not leave a sliver of time behind.
    if (this.timeLeft < DT / 2) {
      this.timeLeft = 0;
      this.over = true;
      ev.over = true;
    }
    return ev;
  }

  private score(i: number, points: number, ev: Events): void {
    const h = this.holes[i];
    h.score += points;
    const size = sizeFor(h.score);
    if (size > h.size) {
      h.size = size;
      if (i === 0) ev.grew = true;
    }
  }

  /** Something drops in when it fits and enough of it is over the hole. */
  private swallowItems(i: number, ev: Events): void {
    const h = this.holes[i];
    for (const it of this.town.items) {
      if (it.gone || it.fall >= 0) continue;
      const k = KINDS[it.kind];
      if (k.r > h.r) continue;
      const dx = it.x - h.x;
      const dy = it.y - h.y;
      const reach = h.r - k.r * 0.5;
      if (dx * dx + dy * dy > reach * reach) continue;
      it.fall = 0;
      it.into = i;
      it.dx = dx;
      it.dy = dy;
      if (i === 0) ev.swallowed.push({ kind: it.kind, x: it.x, y: it.y, points: k.points });
      this.score(i, k.points, ev);
    }
  }

  /** A hole swallows any smaller-sized hole whose middle is well inside it. */
  private swallowHoles(ev: Events): void {
    const inPlay = (h: Hole) => h.outLeft <= 0 && h.safeLeft <= 0;
    this.holes.forEach((a, by) => {
      this.holes.forEach((b, who) => {
        if (a.size <= b.size || !inPlay(a) || !inPlay(b)) return;
        if (Math.hypot(a.x - b.x, a.y - b.y) > a.r - b.r * 0.4) return;
        const points = HOLE_POINTS * b.size;
        ev.holes.push({ by, who, x: b.x, y: b.y, points });
        b.outLeft = OUT_TIME;
        for (const it of this.town.items) if (it.fall >= 0 && it.into === who) this.remove(it);
        this.score(by, points, ev);
      });
    });
  }

  /** Come back on the crossing furthest from any bigger hole, at the same size and score. */
  private comeBack(h: Hole): void {
    let best = -1;
    for (let a = 0; a <= BLOCKS; a++) {
      for (let b = 0; b <= BLOCKS; b++) {
        const x = roadMiddle(a);
        const y = roadMiddle(b);
        let d = SIZE;
        for (const o of this.holes) if (o !== h && o.outLeft <= 0 && o.size >= h.size) d = Math.min(d, Math.hypot(o.x - x, o.y - y));
        d += this.rng.next() * 4;
        if (d > best) {
          best = d;
          h.x = x;
          h.y = y;
        }
      }
    }
    h.outLeft = 0;
    h.safeLeft = SAFE_TIME;
    h.thinkLeft = 0;
  }

  // ---------- Rivals ----------
  private think(i: number): void {
    const h = this.holes[i];
    h.thinkLeft -= DT;
    if (h.thinkLeft <= 0) this.choose(h);
    const dx = h.tx - h.x;
    const dy = h.ty - h.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.15) {
      h.mx = h.my = 0;
      h.thinkLeft = Math.min(h.thinkLeft, 0.1);
    } else {
      // Ease off close to the target rather than shaking about on top of it.
      const k = Math.min(1, d / 0.6) / d;
      h.mx = dx * k;
      h.my = dy * k;
    }
  }

  private choose(h: Hole): void {
    const rng = this.rng;
    h.thinkLeft = 0.5 + rng.next() * 0.5;
    // Run from the nearest bigger hole that is close.
    let threat: Hole | null = null;
    let near = Infinity;
    for (const o of this.holes) {
      if (o === h || o.outLeft > 0 || o.size <= h.size || h.safeLeft > 0) continue;
      const d = Math.hypot(o.x - h.x, o.y - h.y) - o.r;
      if (d < 3.5 && d < near) {
        near = d;
        threat = o;
      }
    }
    if (threat) {
      // Try points all round and take the one furthest from the threat, so a wall is no trap.
      let best = -1;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const x = Math.min(SIZE, Math.max(0, h.x + Math.cos(a) * 5));
        const y = Math.min(SIZE, Math.max(0, h.y + Math.sin(a) * 5));
        const d = Math.hypot(x - threat.x, y - threat.y);
        if (d > best) {
          best = d;
          h.tx = x;
          h.ty = y;
        }
      }
      h.thinkLeft = 0.25;
      return;
    }
    // Otherwise go for whatever pays best for the trip, with some guesswork.
    const v = speedFor(h.r);
    let best = 0;
    const weigh = (x: number, y: number, points: number) => {
      const value = (points / (Math.hypot(x - h.x, y - h.y) / v + 0.4)) * (0.5 + rng.next() * 0.5);
      if (value > best) {
        best = value;
        h.tx = x;
        h.ty = y;
      }
    };
    for (const it of this.town.items) {
      if (!it.gone && it.fall < 0 && KINDS[it.kind].r <= h.r) weigh(it.x, it.y, KINDS[it.kind].points);
    }
    for (const o of this.holes) {
      if (o === h || o.outLeft > 0 || o.safeLeft > 0 || o.size >= h.size) continue;
      if (Math.hypot(o.x - h.x, o.y - h.y) < h.r + 5) weigh(o.x, o.y, HOLE_POINTS * o.size);
    }
    if (best === 0) {
      h.tx = rng.next() * SIZE;
      h.ty = rng.next() * SIZE;
      h.thinkLeft = 3;
    }
  }

  // ---------- The town ----------
  private remove(it: Item): void {
    it.fall = -1;
    it.gone = true;
    it.backIn = it.kind === 'person' || it.kind === 'car' || it.kind === 'van' ? RETURN_TIME : 0;
  }

  private moveTown(): void {
    const items = this.town.items;
    for (const it of items) {
      if (it.gone) {
        if (it.backIn > 0 && (it.backIn -= DT) <= 0) this.bringBack(it);
        continue;
      }
      if (it.fall >= 0) {
        it.fall += DT;
        // Slide towards the middle, and go wherever the hole goes.
        const h = this.holes[it.into];
        it.dx *= 1 - 4 * DT;
        it.dy *= 1 - 4 * DT;
        it.x = h.x + it.dx;
        it.y = h.y + it.dy;
        if (it.fall >= FALL_TIME) this.remove(it);
        continue;
      }
      if (it.kind === 'person') {
        it.t += it.way * WALK_SPEED * DT;
        placePerson(it);
      } else if (it.kind === 'car' || it.kind === 'van') this.drive(it);
    }
  }

  private bringBack(it: Item): void {
    const rng = this.rng;
    const fresh = makeItem(it.kind, 0, 0, rng);
    if (it.kind === 'person') {
      fresh.block = rng.int(0, BLOCKS * BLOCKS - 1);
      fresh.way = rng.pick([-1, 1]);
      fresh.t = rng.next() * 100;
      placePerson(fresh);
    } else {
      // Vehicles drive in from the edge of town.
      const dir = rng.int(0, 3);
      placeVehicle(fresh, rng.int(0, BLOCKS), dir < 2 ? -1.5 : SIZE + 1.5, dir);
    }
    Object.assign(it, fresh);
  }

  private drive(it: Item): void {
    const ux = it.dir === 0 ? 1 : it.dir === 2 ? -1 : 0;
    const uy = it.dir === 1 ? 1 : it.dir === 3 ? -1 : 0;
    // Wait behind traffic. After a while just go, so a crossing can't jam for good.
    if (it.t < 2) {
      for (const o of this.town.items) {
        if (o === it || o.gone || o.fall >= 0 || (o.kind !== 'car' && o.kind !== 'van')) continue;
        const dx = o.x - it.x;
        const dy = o.y - it.y;
        const ahead = dx * ux + dy * uy;
        const side = Math.abs(dx * uy) + Math.abs(dy * ux);
        if (ahead > 0.5 && ahead < 3 && side < 1.2) {
          it.t += DT;
          return;
        }
      }
      it.t = 0;
    } else {
      it.t += DT;
      if (it.t > 3) it.t = 0;
    }
    it.x += ux * DRIVE_SPEED * DT;
    it.y += uy * DRIVE_SPEED * DT;
    // Out of town: turn round and come back in the other lane.
    const along = ux ? it.x : it.y;
    if (along < -2 || along > SIZE + 2) {
      const across = ux ? it.y : it.x;
      const road = Math.round((across - roadMiddle(0)) / (roadMiddle(1) - roadMiddle(0)));
      placeVehicle(it, road, along < 0 ? -2 : SIZE + 2, (it.dir + 2) % 4);
    }
  }
}
