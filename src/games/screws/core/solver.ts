import { Rng } from '../../../shared/rng';
import { ScrewsSim } from './sim';
import { Move, ScrewsLayout } from './types';

export interface ScrewsSolution {
  moves: Move[];
  /** Physics steps spent. */
  steps: number;
}

interface Node {
  sim: ScrewsSim;
  parent: Node | null;
  move: Move | null;
  g: number;
}

/** Screws that still hold a plate. Each must come out at least once, so this never overstates the moves left. */
export const holding = (sim: ScrewsSim): number => {
  const held = new Set<number>();
  for (const p of sim.plates) for (const q of p.pins) held.add(q.hole);
  return held.size;
};

/** Two resting positions with the same key count as the same position. */
const keyOf = (sim: ScrewsSim): string => {
  let k = sim.screwed.map((s) => (s ? 1 : 0)).join('');
  for (const p of sim.plates) k += `|${p.id},${Math.round(p.x * 10)},${Math.round(p.y * 10)},${Math.round(p.c * 10)},${Math.round(p.s * 10)}`;
  return k;
};

/** Every legal move. Screws are all alike, so only the holes matter. */
export function movesOf(sim: ScrewsSim): Move[] {
  const to = sim.openHoles();
  return sim.screwed.flatMap((s, from) => (s ? to.map((t) => ({ from, to: t })) : []));
}

/**
 * Fewest moves that clear the board, playing the real physics with every move made from
 * rest (A*). `budget` counts physics steps, not time, so every device gives up at the
 * same point. Each position also costs a few steps, to bound the bookkeeping.
 */
export function solveScrews(layout: ScrewsLayout, budget: number): ScrewsSolution | null {
  const sim = new ScrewsSim(layout);
  let steps = sim.settle();
  const best = new Map<string, number>([[keyOf(sim), 0]]);
  // Open positions by moves made plus fewest left; the newest of a group goes first.
  const open: Node[][] = [];
  const add = (n: Node) => (open[n.g + holding(n.sim)] ??= []).push(n);
  add({ sim, parent: null, move: null, g: 0 });
  for (let f = 0; f < open.length; f++) {
    while (open[f]?.length) {
      const node = open[f].pop()!;
      if (node.sim.won) {
        const moves: Move[] = [];
        for (let n: Node | null = node; n?.move; n = n.parent) moves.unshift(n.move);
        return { moves, steps };
      }
      if (best.get(keyOf(node.sim))! < node.g) continue;
      for (const move of movesOf(node.sim)) {
        const next = node.sim.clone();
        next.move(move.from, move.to);
        steps += next.settle() + 5;
        if (steps > budget) return null;
        const key = keyOf(next);
        const g = node.g + 1;
        if ((best.get(key) ?? Infinity) <= g) continue;
        best.set(key, g);
        add({ sim: next, parent: node, move, g });
      }
    }
  }
  return null;
}

/** Playouts used to measure how forgiving a level is. */
export const SAMPLES = 25;

/**
 * One careless playout of at most `most` moves: whether it clears the board, and the
 * physics steps it took. The careless
 * player takes any screw that holds a plate and drops it in any free hole that holds
 * nothing, without looking ahead, and only makes other moves when there is no such move.
 */
export function carelessClears(start: ScrewsSim, most: number, rng: Rng): { won: boolean; steps: number } {
  const sim = start.clone();
  let steps = 0;
  for (let i = 0; i < most && !sim.won; i++) {
    const to = sim.openHoles();
    if (!to.length) break;
    const free = to.filter((h) => sim.holdsNothing(h));
    const busy = [...new Set(sim.plates.flatMap((p) => p.pins.map((q) => q.hole)))].sort((a, b) => a - b);
    const from = busy.length ? busy : sim.screwed.flatMap((s, h) => (s ? [h] : []));
    sim.move(rng.pick(from), rng.pick(busy.length && free.length ? free : to));
    steps += sim.settle();
  }
  return { won: sim.won, steps };
}

/** Share of careless playouts that clear the board within twice par. */
export function luckOf(layout: ScrewsLayout, par: number, seed: number): number {
  const rng = new Rng(seed);
  const start = new ScrewsSim(layout);
  start.settle();
  let cleared = 0;
  for (let k = 0; k < SAMPLES; k++) if (carelessClears(start, par * 2, rng).won) cleared++;
  return cleared / SAMPLES;
}

/** Make `moves` from the start, letting everything settle in between. */
export function playScrews(layout: ScrewsLayout, moves: Move[]): ScrewsSim {
  const sim = new ScrewsSim(layout);
  sim.settle();
  for (const m of moves) {
    if (!sim.move(m.from, m.to)) throw new Error(`Illegal move ${m.from} to ${m.to}`);
    sim.settle();
  }
  return sim;
}
