/** A finger that stays this close (in pixels) for this long (in ms) has paused, and the aim locks. */
const STILL_PX = 4;
const STILL_MS = 250;
/** How far a paused finger has to go before the aim moves again. */
const UNLOCK_PX = 10;
/** Pixels closed on the finger for each pixel it travels, once the aim moves again. */
const CATCH_UP = 0.25;
/** A finger shifts as it lifts. If the aim moved less than this, this soon before letting go, it doesn't count. */
const LIFT_PX = 10;
const LIFT_MS = 80;

type Point = [number, number];
const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/**
 * Steadies a finger while it aims, from its positions and their times. The point follows the
 * finger, holds still once it pauses, and leaves out the small shift as it lifts.
 */
export class SteadyPoint {
  private finger: Point;
  /** Where the finger last came to a stop, or is slowing down now. */
  private rest: { at: Point; t: number };
  private locked = false;
  /** From the finger to the steadied point: left over from a lock, and shrinking. */
  private gap: Point = [0, 0];
  private out: Point;
  private trail: { out: Point; t: number }[];

  constructor(x: number, y: number, t: number) {
    this.finger = [x, y];
    this.out = [x, y];
    this.rest = { at: [x, y], t };
    this.trail = [{ out: [x, y], t }];
  }

  move(x: number, y: number, t: number): Point {
    const to: Point = [x, y];
    // A finger held still sends nothing, so a pause only shows once it moves again.
    if (t - this.rest.t >= STILL_MS) this.locked = true;
    let from = this.finger;
    const d = dist(to, this.rest.at);
    if (this.locked && d > UNLOCK_PX) {
      // Carry on from where the finger left the held area, so the aim doesn't jump.
      const f = UNLOCK_PX / d;
      const [rx, ry] = this.rest.at;
      from = [rx + (x - rx) * f, ry + (y - ry) * f];
      this.gap = [this.out[0] - from[0], this.out[1] - from[1]];
      this.locked = false;
    }
    if (!this.locked) {
      const size = Math.hypot(...this.gap);
      const keep = size ? Math.max(0, 1 - (dist(from, to) * CATCH_UP) / size) : 0;
      this.gap = [this.gap[0] * keep, this.gap[1] * keep];
      this.out = [x + this.gap[0], y + this.gap[1]];
      if (d > STILL_PX) this.rest = { at: to, t };
    }
    this.finger = to;
    this.trail.push({ out: this.out, t });
    // Keep one point from before the lift, and everything since.
    while (this.trail.length > 1 && this.trail[1].t <= t - LIFT_MS) this.trail.shift();
    return this.out;
  }

  /** The point to use when the finger lifts at time t. */
  release(t: number): Point {
    const before = this.trail.filter((p) => p.t <= t - LIFT_MS).pop() ?? this.trail[0];
    return dist(before.out, this.out) < LIFT_PX ? before.out : this.out;
  }
}
