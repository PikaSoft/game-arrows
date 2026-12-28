import { add, cross, norm, V3 } from '../../yarn/core/surface';
import { ScrewModel } from './models';
import { cast, HEAD, isInside, Seat, Target, targetOf } from './solids';

/** Room a screw needs straight ahead of it to come out. */
export const CLEAR = 0.75;
/** A spot that faces another part from nearer than this is on the inside, where nobody would look. */
const INSIDE = 1.7;
/** Most screws in any one part. */
const MOST = 9;

/** A place for a screw. */
export interface Spot extends Seat {
  part: number;
  /** Parts in the way, which have to fall before this screw can come out. */
  behind: number[];
}

export interface Fit {
  targets: Target[];
  /** The parts screwed onto each part. It can't fall before they do. */
  carries: number[][];
  /** The part each part falls with: itself, unless it is glued on and has no screws. */
  falls: number[];
  spots: Spot[];
  /** Spots of each part. The first few of any part are always well spread. */
  byPart: number[][];
}

/** Two directions square to `n`. */
export function flatOf(n: V3): [V3, V3] {
  const a = norm(cross(Math.abs(n[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], n));
  return [a, cross(n, a)];
}

const rim = (s: Seat, k: number, count: number): V3[] => {
  const [a, b] = flatOf(s.out);
  return Array.from({ length: count }, (_, i) => {
    const t = (i / count) * Math.PI * 2;
    return add(add(s.at, a, Math.cos(t) * k), b, Math.sin(t) * k);
  });
};

/** Is the surface under the whole head there, and close to flat? */
const isFlat = (t: Target, s: Seat): boolean =>
  rim(s, HEAD * 1.05, 8).every((p) => Math.abs(cast(t, add(p, s.out, 0.2), [-s.out[0], -s.out[1], -s.out[2]]) - 0.2) < 0.05);

/** Does a seat look straight across a gap at a part that may still be there? `off` have fallen by then. */
const facesInward = (targets: Target[], s: Seat, off: Set<number>): boolean =>
  targets.some((t, i) => {
    if (off.has(i)) return false;
    const d = cast(t, add(s.at, s.out, 0.015), s.out);
    return d >= CLEAR && d < INSIDE;
  });

/** Every part standing in front of a seat, or that the seat is sunk into. */
function inFront(targets: Target[], s: Seat): number[] {
  const from = [s.at, ...rim(s, HEAD, 6)].map((p) => add(p, s.out, 0.015));
  return targets.flatMap((t, i) => (from.some((p) => cast(t, p, s.out) < CLEAR || isInside(t, p)) ? [i] : []));
}

/** Everything that hangs off a part, itself included. */
export function hangingOff(carries: number[][], part: number, seen = new Set<number>()): Set<number> {
  if (!seen.has(part)) {
    seen.add(part);
    carries[part].forEach((q) => hangingOff(carries, q, seen));
  }
  return seen;
}

const done = new Map<string, Fit>();

/**
 * Work out where screws can go in a model and what covers each one. Spots that could never be
 * reached, because the part in the way would have to fall after the part they hold, are left out.
 */
export function fitOf(model: ScrewModel): Fit {
  const known = done.get(model.id);
  if (known) return known;
  const targets = model.parts.map((p) => targetOf(p.solid));
  const all = model.parts.map((_, i) => model.parts.flatMap((q, j) => (q.on.includes(i) ? [j] : [])));
  const glued = model.parts.map((_, i) => [...hangingOff(all, i)].every((j) => model.parts[j].most === 0));
  const falls = model.parts.map((_, i) => {
    let at = i;
    while (glued[at]) at = model.parts[at].on[0];
    return at;
  });
  const carries = all.map((c) => c.filter((j) => !glued[j]));
  /** Parts that have to fall before each part does. */
  const before = carries.map((c) => new Set(c));
  const waitsFor = (p: number, q: number, seen = new Set<number>()): boolean => {
    if (p === q) return true;
    if (seen.has(p)) return false;
    seen.add(p);
    return [...before[p]].some((r) => waitsFor(r, q, seen));
  };
  const found = model.parts.map((p, part) => {
    const off = hangingOff(carries, part);
    return p.solid.seats
      // Nobody wants to look for screws underneath.
      .filter((s) => s.out[1] > -0.8 && isFlat(targets[part], s) && !facesInward(targets, s, off))
      .map((s): Spot => ({ ...s, part, behind: [...new Set(inFront(targets, s).map((q) => falls[q]))] }));
  });
  const spots: Spot[] = [];
  const byPart: number[][] = model.parts.map(() => []);
  const gap = (a: Spot, b: Spot) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2]);
  // One screw to each part in turn, always the spot farthest from those the part has.
  for (let round = 0; round < MOST; round++) found.forEach((left, part) => {
    if (round >= model.parts[part].most) return;
    const mine = byPart[part].map((i) => spots[i]);
    const worth = (s: Spot) => (mine.length ? Math.min(...mine.map((m) => gap(m, s))) : 0) - (mine.length ? 0 : s.behind.length);
    const order = left.map((s) => ({ s, w: worth(s) })).sort((a, b) => b.w - a.w);
    for (const { s } of order) {
      left.splice(left.indexOf(s), 1);
      // Two heads can be close only if one's part hides the other.
      if (spots.some((o) => gap(o, s) < HEAD * 2.5 && !o.behind.includes(part) && !s.behind.includes(o.part))) continue;
      if (s.behind.some((q) => waitsFor(q, part))) continue;
      s.behind.forEach((q) => before[part].add(q));
      byPart[part].push(spots.length);
      spots.push(s);
      return;
    }
  });
  const fit = { targets, carries, falls, spots, byPart };
  done.set(model.id, fit);
  return fit;
}
