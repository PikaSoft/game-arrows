import { Rng } from '../../../shared/rng';
import { basketFor, copy, isWon, layersLeft, moves, pull, Puzzle, State, topColour } from './rules';

/**
 * Play on at random but with care: pull something an open basket wants if there is
 * anything, otherwise fill a holding slot. Returns the pulls, and whether they won.
 */
export function playout(p: Puzzle, from: State, rng: Rng): { won: boolean; path: number[] } {
  const s = copy(from);
  const path: number[] = [];
  for (;;) {
    const all = moves(p, s);
    if (!all.length) return { won: isWon(p, s), path };
    const fits = all.filter((i) => basketFor(s, topColour(p, s, i)!) >= 0);
    const i = rng.pick(fits.length ? fits : all);
    pull(p, s, i);
    path.push(i);
  }
}

/**
 * Play on the way a person who thinks one pull ahead would. Yarn a basket wants goes first,
 * fullest basket before the rest. Failing that, park a colour that the next two baskets want.
 * Either way, prefer a pull that uncovers something useful.
 */
export function thinkingPlayout(p: Puzzle, from: State, rng: Rng): { won: boolean; path: number[] } {
  const s = copy(from);
  const path: number[] = [];
  for (;;) {
    const all = moves(p, s);
    if (!all.length) return { won: isWon(p, s), path };
    let best = -1;
    let most = -1;
    for (const i of all) {
      const colour = topColour(p, s, i)!;
      const b = basketFor(s, colour);
      let worth = rng.next() * 0.5;
      if (b >= 0) worth += 10 + s.baskets[b]!.n * 0.5;
      else {
        const due = p.queue.slice(s.next, s.next + 2).indexOf(colour);
        if (due >= 0) worth += 1 - due * 0.4;
      }
      const below = p.layers[i][s.taken[i] + 1];
      const opens = below === undefined ? p.under.some((u, j) => u.includes(i) && layersLeft(p, s, j) > 0) : basketFor(s, below) >= 0;
      if (opens) worth += 0.8;
      if (worth > most) [most, best] = [worth, i];
    }
    pull(p, s, best);
    path.push(best);
  }
}

/** Share of thinking playthroughs that get stuck. */
export function stuckShare(p: Puzzle, from: State, rng: Rng, runs = 40): number {
  let stuck = 0;
  for (let k = 0; k < runs; k++) if (!thinkingPlayout(p, from, rng).won) stuck++;
  return stuck / runs;
}

const keyOf = (s: State): string =>
  `${s.taken.join()}|${s.baskets.map((b) => (b ? `${b.colour}.${b.n}` : '')).sort().join()}|${s.held.filter((h) => h !== null).sort().join()}`;

export interface Search {
  path: number[] | null;
  /** The search gave up before trying everything, so a missing path proves nothing. */
  capped: boolean;
}

/** A way to clear the level from here. Tries quick playthroughs first, then a full search. */
export function findPath(p: Puzzle, from: State, cap = 15000): Search {
  const rng = new Rng(from.taken.reduce((h, t) => h * 7 + t, from.next) >>> 0);
  for (let k = 0; k < 400; k++) {
    const r = (k % 2 ? playout : thinkingPlayout)(p, from, rng);
    if (r.won) return { path: r.path, capped: false };
  }
  const seen = new Set<string>();
  const path: number[] = [];
  let capped = false;
  const visit = (s: State): boolean => {
    if (isWon(p, s)) return true;
    const key = keyOf(s);
    if (seen.has(key)) return false;
    if (seen.size >= cap) {
      capped = true;
      return false;
    }
    seen.add(key);
    // Fullest basket first, then spools whose basket is due soonest.
    const rank = (i: number) => {
      const c = topColour(p, s, i)!;
      const b = basketFor(s, c);
      if (b >= 0) return -s.baskets[b]!.n - 1;
      const due = p.queue.indexOf(c, s.next);
      return due < 0 ? p.queue.length : due;
    };
    const order = moves(p, s).map((i) => ({ i, r: rank(i) })).sort((a, b) => a.r - b.r);
    for (const { i } of order) {
      const t = copy(s);
      pull(p, t, i);
      path.push(i);
      if (visit(t)) return true;
      path.pop();
      if (capped) return false;
    }
    return false;
  };
  return visit(copy(from)) ? { path, capped: false } : { path: null, capped };
}
