import { Rng } from '../../../shared/rng';
import { SweetsGame } from './game';
import { clear, swapPlan } from './specials';
import { BOMB, COL, ROW, WRAP } from './types';

/**
 * How good a swap looks: what its first clear does for the goals, plus any special it
 * makes. It never looks at what will drop in, so it knows no more than a player does.
 */
export function valueOf(g: SweetsGame, a: number, t: number): number {
  const b = g.board.clone();
  const left = g.left;
  b.exchange(a, t);
  const plan = swapPlan(b, a, t);
  if (!plan) return 0;
  const r = clear(b, plan);
  let v = r.candies.length * 6;
  for (const { c, n } of left.collect) v += Math.min(n, r.candies.filter((k) => k.c === c).length) * 30;
  if (left.jelly) v += r.jelly * 45;
  if (left.frost) v += r.frost * 45;
  else v += r.frost * 10;
  if (left.score) v += r.candies.length * 6;
  for (const i of r.made) {
    const s = b.cells[i]?.s;
    v += s === BOMB ? 140 : s === WRAP ? 80 : s === ROW || s === COL ? 60 : 0;
  }
  return v;
}

/** The swap that looks best, with up to `noise` of random preference mixed in. */
export function bestSwap(g: SweetsGame, rng?: Rng, noise = 0): [number, number] | null {
  let best: [number, number] | null = null;
  let top = -1;
  for (const m of g.board.legalMoves()) {
    const v = valueOf(g, m[0], m[1]) + (rng ? rng.next() * noise : 0);
    if (v > top) {
      top = v;
      best = m;
    }
  }
  return best;
}

/** Play until won or `cap` moves. Returns the swaps made, or null if it never won. */
export function botRun(g: SweetsGame, seed: number, cap: number): [number, number][] | null {
  const rng = new Rng(seed);
  const moves: [number, number][] = [];
  while (!g.won) {
    const m = g.over || moves.length >= cap ? null : bestSwap(g, rng, 40);
    if (!m) return null;
    g.swap(m[0], m[1]);
    moves.push(m);
  }
  return moves;
}
