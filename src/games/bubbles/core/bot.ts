import { Rng } from '../../../shared/rng';
import { AIM_MAX, spots, trace } from './aim';
import { COLS } from './board';
import { BubblesGame } from './game';
import { DUCK, EMPTY, isColour, Shot } from './types';

/** The bot tries every fifth aim: about as finely as a finger can. */
const STEP = 5;

/** How good it looks to land this bubble on this cell. It never looks past the next bubble. */
export function valueOf(g: BubblesGame, cell: number, ball: number): number {
  const b = g.board.clone();
  const { popped, dropped } = b.land(cell, ball);
  if (popped.length) {
    const ducks = [...popped, ...dropped].filter((k) => k.kind === DUCK).length;
    // Ducklings hang from what is above them, so pops higher up are worth more.
    const lift = g.level?.goal === 'ducks' ? 12 - Math.floor(cell / COLS) : 0;
    return 40 + popped.length * 10 + dropped.length * 20 + ducks * 150 + lift * 3;
  }
  // Nothing pops: better beside its own colour, and high up.
  const same = isColour(ball) ? b.group(cell, ball).size - 1 : 0;
  const open = b.neighbours(cell).filter((i) => b.cells[i] === EMPTY).length;
  return same * 18 + open - 2 * Math.floor(cell / COLS);
}

/** The shot that looks best, with up to `noise` of random preference mixed in. */
export function bestShot(g: BubblesGame, rng?: Rng, noise = 0): Shot {
  // The middle of the run of aims that reach each cell, so a hint has room for error.
  const runs = new Map<number, { from: number; to: number }>();
  const taken = spots(g.board);
  let last = -1;
  let from = 0;
  for (let aim = -AIM_MAX; aim <= AIM_MAX; aim += STEP) {
    const { cell } = trace(g.board, aim, taken);
    if (cell !== last) from = aim;
    last = cell;
    const old = runs.get(cell);
    if (!old || aim - from > old.to - old.from) runs.set(cell, { from, to: aim });
  }
  let best: Shot = { swap: false, aim: 0 };
  let top = -Infinity;
  for (const swap of g.canSwap && g.next !== g.current ? [false, true] : [false]) {
    for (const [cell, run] of runs) {
      const v = valueOf(g, cell, swap ? g.next : g.current) + (rng ? rng.next() * noise : 0);
      if (v <= top) continue;
      top = v;
      best = { swap, aim: run.from + STEP * Math.floor((run.to - run.from) / STEP / 2) };
    }
  }
  return best;
}

/** Play until won or lost. Returns the shots made, or null if it did not win. */
export function botRun(g: BubblesGame, seed: number): Shot[] | null {
  const rng = new Rng(seed);
  const shots: Shot[] = [];
  while (!g.over) {
    const s = bestShot(g, rng, 80);
    if (s.swap) g.swap();
    g.shoot(s.aim);
    shots.push(s);
  }
  return g.won ? shots : null;
}
