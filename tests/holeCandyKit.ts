import { expect } from 'vitest';
import { Piece, Plate, WORLDS } from '../src/games/hole/candy/build';
import { hit, touch } from '../src/games/hole/candy/physics';
import { Body, CandySim, State, STEP_HZ } from '../src/games/hole/candy/sim';

export const cube = (x: number, y: number, z: number, h = 0.4): Piece => ({ shape: 'box', x, y, z, hx: h, hy: h, hz: h, yaw: 0, look: 0, color: '#ffffff' });
/** Far away, so the plate isn't finished off while a test looks at something else. */
export const ballast = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => cube(-8 + i, -8, 0.9, 0.9 / 2)).map((p) => ({ ...p, z: p.hz }));
export const plateOf = (pieces: Piece[]): Plate => ({ pieces: [...pieces, ...ballast], radius: 14, height: 8, name: 'Test', world: WORLDS[0] });
export const run = (s: CandySim, seconds: number) => {
  for (let k = 0; k < seconds * STEP_HZ; k++) s.step();
};

/** How far the worst pair of bodies is inside each other. */
export function overlap(bodies: Body[]): number {
  let worst = 0;
  for (const a of bodies) for (const b of bodies) {
    if (a.id >= b.id || Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > a.reach + b.reach || !touch(a, b)) continue;
    for (let k = 0; k < hit.n; k++) worst = Math.max(worst, -hit.sep[k]);
  }
  return worst;
}

/** Head for the nearest piece that fits until the plate is clear. Returns seconds. */
export function playOut(s: CandySim, limit: number): number {
  const skip = new Map<number, number>();
  let [at, since] = [-1, 0];
  let hung = new Set<number>();
  let [ate, fed] = [0, 0];
  for (let k = 0; k < limit * STEP_HZ; k++) {
    // Nothing eaten for ten seconds, as when it pushes a box ahead of it for ever: go for
    // whatever is furthest away for a while.
    if (s.eatenCount > ate) [ate, fed] = [s.eatenCount, k];
    const away = (k - fed) % 900 > 600 ? -1 : 1;
    let best = Infinity;
    let next = -1;
    for (const b of s.bodies) {
      if (b.state >= State.Falling || b.z - (b.state === State.Standing ? b.hz : b.reach) > 0.6 || !s.fits(b) || (skip.get(b.id) ?? 0) > k) continue;
      const d = away * Math.hypot(b.x - s.x, b.y - s.y);
      if (d >= best) continue;
      [best, next] = [d, b.id];
      s.setMove((b.x - s.x) * 2, (b.y - s.y) * 2);
    }
    if (next < 0) s.setMove(-s.x, -s.y);
    // Crossing a wide plate takes a while; only time spent over the piece counts against it.
    if (next !== at || Math.abs(best) > s.r) [at, since] = [next, k];
    // Out of reach on top of something: try another for a while.
    else if (k - since > 120) skip.set(at, k + 600);
    if (s.step().cleared) return k / STEP_HZ;
    // A step or two may pass between one piece leaving and the next waking.
    if (k % 15 === 0) {
      const now = new Set(floating(s).map((b) => b.id));
      expect([...now].filter((i) => hung.has(i))).toEqual([]);
      hung = now;
    }
  }
  return Infinity;
}

/** Pieces still in mid-air: with nothing at rest under them, nor stuck to a neighbour that has. */
export function floating(s: CandySim): Body[] {
  const still = s.bodies.filter((b) => b.state === State.Standing || b.state === State.Resting);
  const bare = still.filter((b) => {
    const m = b.m;
    const tall = b.shape === 'ball' ? b.hx : b.shape === 'box' ? Math.abs(m[6]) * b.hx + Math.abs(m[7]) * b.hy + Math.abs(m[8]) * b.hz : Math.abs(m[8]) * b.hz + b.round * Math.sqrt(Math.max(0, 1 - m[8] ** 2));
    if (b.z - tall < 0.06) return false;
    return !still.some((o) => o !== b && Math.hypot(o.x - b.x, o.y - b.y, o.z - b.z) < o.reach + b.reach + 0.04 && touch(b, o) && hit.nz > 0.2);
  });
  return bare.filter((b) => b.state === State.Resting || !b.near.some((i) => s.bodies[i].state === State.Standing && !bare.includes(s.bodies[i])));
}
