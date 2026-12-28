import { Rng } from '../../../shared/rng';
import { GOAL_SHARE } from './difficulty';
import { PinsSim } from './sim';
import { PinsLayout } from './types';

export interface PinsSolution {
  /** Pins to pull, waiting for everything to settle in between. */
  order: number[];
  /** Balls saved by that order. */
  best: number;
  goal: number;
  /** Share of random orders that reach the goal. */
  luck: number;
  /** Simply pulling the pins from the top down passes. */
  topDown: boolean;
  /** Physics steps spent. */
  steps: number;
}

interface Node {
  sim: PinsSim;
  next: (Node | null)[];
}

/** Random orders tried when measuring how much luck a level allows. */
export const SAMPLES = 40;
/** With the budget spent, this many are enough. */
const MIN_SAMPLES = 16;

/**
 * Play pull orders on the real physics. Every pull starts from rest, and each state is
 * kept, so orders that begin the same way share the work. A branch stops as soon as a
 * grey ball or a bomb reaches the cup, or so much is lost that it cannot be a good result.
 *
 * A few sensible orders are tried first, then a full search, for one that saves nearly
 * everything. Random orders then measure how likely a player is to pass by chance. `budget` counts physics steps, not
 * time, so every device gives up at the same point.
 */
export function solvePins(layout: PinsLayout, total: number, budget: number, seed = 1): PinsSolution | null {
  const n = layout.pins.length;
  let steps = 0;
  const root: Node = { sim: new PinsSim(layout), next: new Array(n).fill(undefined) };
  steps += root.sim.settle();

  const child = (node: Node, i: number): Node | null => {
    if (node.next[i] !== undefined) return node.next[i];
    const sim = node.sim.clone();
    sim.pull(i);
    steps += sim.settle();
    return (node.next[i] = sim.failed ? null : { sim, next: new Array(n).fill(undefined) });
  };
  const possible = (s: PinsSim) => s.saved + s.loose;

  // Sensible orders to try before searching: set off the bombs first (lowest first, then
  // highest first), or simply work from the top down.
  const bombs = layout.items.filter((i) => i.kind === 'bomb');
  const under = layout.pins.map((p) => bombs.some((b) => Math.min(p.x1, p.x2) < b.x && Math.max(p.x1, p.x2) > b.x && p.y1 > b.y && p.y1 < b.y + 1));
  const down = [...Array(n).keys()];
  const first = down.filter((i) => under[i]);
  const rest = down.filter((i) => !under[i]);
  const guesses = [[...first].reverse().concat(rest), [...first, ...rest], down];
  const ranked = guesses[1];

  let order: number[] = [];
  let best = 0;
  const wanted = total * 0.85;
  const search = (node: Node, path: number[]): boolean => {
    if (node.sim.saved > best) {
      best = node.sim.saved;
      order = path.slice();
    }
    if (node.sim.finished) return node.sim.saved >= wanted;
    if (possible(node.sim) < wanted) return false;
    for (const i of ranked) {
      if (node.sim.pulled[i]) continue;
      if (steps > budget) return true;
      const c = child(node, i);
      if (!c) continue;
      path.push(i);
      const done = search(c, path);
      path.pop();
      if (done) return true;
    }
    return false;
  };
  for (const g of guesses) {
    if (best >= wanted) break;
    let node: Node | null = root;
    for (let k = 0; k < n && node && !node.sim.finished; k++) node = child(node, g[k]);
    if (node && node.sim.saved > best) {
      best = node.sim.saved;
      order = down.filter((i) => node!.sim.pulled[i]).sort((a, b) => g.indexOf(a) - g.indexOf(b));
    }
  }
  if (best < wanted) search(root, []);
  if (best < wanted) return null;

  const rng = new Rng(seed);
  const results: number[] = [];
  for (let k = 0; k < SAMPLES; k++) {
    if (steps > budget * 3 && k >= MIN_SAMPLES) break;
    let node: Node | null = root;
    const path: number[] = [];
    for (const i of rng.shuffle([...Array(n).keys()])) {
      node = child(node, i);
      if (!node) break;
      path.push(i);
      if (node.sim.saved > best) {
        best = node.sim.saved;
        order = path.slice();
      }
      if (node.sim.finished) break;
    }
    results.push(node ? node.sim.saved : 0);
  }
  const goal = Math.ceil(best * GOAL_SHARE);
  let node: Node | null = root;
  for (let i = 0; i < n && node && !node.sim.finished; i++) node = child(node, i);
  const topDown = node !== null && node.sim.saved >= goal;
  return { order, best, goal, topDown, luck: results.filter((r) => r >= goal).length / results.length, steps };
}

/** Pull `order` from the start, settling in between. */
export function playPins(layout: PinsLayout, order: number[], goal = 0): PinsSim {
  const sim = new PinsSim(layout, goal);
  sim.settle();
  for (const i of order) {
    sim.pull(i);
    sim.settle();
  }
  return sim;
}
