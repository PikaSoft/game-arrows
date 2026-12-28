import { FILL, OPEN, SLOTS, YarnLevel } from './types';

export type Puzzle = Pick<YarnLevel, 'layers' | 'under' | 'queue'>;

export interface Basket {
  colour: number;
  n: number;
}

export interface State {
  /** Layers pulled off each patch so far. */
  taken: number[];
  baskets: (Basket | null)[];
  /** Index in the queue of the next basket to arrive. */
  next: number;
  /** Colour waiting in each holding slot. */
  held: (number | null)[];
}

/** What a move did, in order, for the renderer to act out. */
export type YarnEvent =
  /** A spool wound into spot `spot` of a basket, or into a holding slot. */
  | { kind: 'wind'; patch: number; colour: number; slot: number; spot: number }
  | { kind: 'hold'; patch: number; colour: number; held: number }
  | { kind: 'ship'; slot: number }
  | { kind: 'arrive'; slot: number; colour: number }
  | { kind: 'jump'; held: number; slot: number; spot: number };

export function start(p: Puzzle): State {
  return {
    taken: p.layers.map(() => 0),
    baskets: Array.from({ length: OPEN }, (_, i) => (i < p.queue.length ? { colour: p.queue[i], n: 0 } : null)),
    next: Math.min(OPEN, p.queue.length),
    held: Array(SLOTS).fill(null),
  };
}

export const copy = (s: State): State => ({
  taken: s.taken.slice(),
  baskets: s.baskets.map((b) => b && { ...b }),
  next: s.next,
  held: s.held.slice(),
});

export const layersLeft = (p: Puzzle, s: State, i: number): number => p.layers[i].length - s.taken[i];

/** Colour of a patch's top layer, or null once it is gone. */
export const topColour = (p: Puzzle, s: State, i: number): number | null => p.layers[i][s.taken[i]] ?? null;

/** Something still lies on top of this patch. */
export const isCovered = (p: Puzzle, s: State, i: number): boolean => p.under[i].some((q) => layersLeft(p, s, q) > 0);

/** The open basket a spool of this colour goes to: the fullest one that wants it, or -1. */
export function basketFor(s: State, colour: number): number {
  let best = -1;
  s.baskets.forEach((b, i) => {
    if (b && b.colour === colour && (best < 0 || b.n > s.baskets[best]!.n)) best = i;
  });
  return best;
}

export type Refusal = 'gone' | 'covered' | 'full';

/** Why a patch can't be pulled right now, or null if it can. */
export function refusal(p: Puzzle, s: State, i: number): Refusal | null {
  const c = topColour(p, s, i);
  if (c === null) return 'gone';
  if (isCovered(p, s, i)) return 'covered';
  return basketFor(s, c) >= 0 || s.held.includes(null) ? null : 'full';
}

/** Spools waiting in the slots hop into this basket; full baskets leave and the next arrives. */
function settle(p: Puzzle, s: State, slot: number, out: YarnEvent[]): void {
  for (let b = s.baskets[slot]; b; b = s.baskets[slot]) {
    for (let h = 0; h < s.held.length && b.n < FILL; h++) {
      if (s.held[h] !== b.colour) continue;
      s.held[h] = null;
      out.push({ kind: 'jump', held: h, slot, spot: b.n++ });
    }
    if (b.n < FILL) return;
    out.push({ kind: 'ship', slot });
    arrive(p, s, slot, out);
  }
}

function arrive(p: Puzzle, s: State, slot: number, out: YarnEvent[]): void {
  s.baskets[slot] = null;
  if (s.next >= p.queue.length) return;
  const colour = p.queue[s.next++];
  s.baskets[slot] = { colour, n: 0 };
  out.push({ kind: 'arrive', slot, colour });
}

/** Pull the top layer off a patch that refusal() allows. Changes the state. */
export function pull(p: Puzzle, s: State, i: number): YarnEvent[] {
  const colour = topColour(p, s, i)!;
  const out: YarnEvent[] = [];
  s.taken[i]++;
  const slot = basketFor(s, colour);
  if (slot < 0) {
    const held = s.held.indexOf(null);
    s.held[held] = colour;
    out.push({ kind: 'hold', patch: i, colour, held });
  } else {
    out.push({ kind: 'wind', patch: i, colour, slot, spot: s.baskets[slot]!.n++ });
    settle(p, s, slot, out);
  }
  return out;
}

export const canOpenExtra = (p: Puzzle, s: State): boolean => s.baskets.length === OPEN && s.next < p.queue.length;

/** Open the fourth basket: the next one in the queue arrives early. */
export function openExtra(p: Puzzle, s: State): YarnEvent[] {
  const out: YarnEvent[] = [];
  s.baskets.push(null);
  arrive(p, s, OPEN, out);
  settle(p, s, OPEN, out);
  return out;
}

export function moves(p: Puzzle, s: State): number[] {
  return p.layers.map((_, i) => i).filter((i) => refusal(p, s, i) === null);
}

export const spoolsLeft = (p: Puzzle, s: State): number => p.layers.reduce((n, l, i) => n + l.length - s.taken[i], 0);
export const isWon = (p: Puzzle, s: State): boolean => spoolsLeft(p, s) === 0;
export const isStuck = (p: Puzzle, s: State): boolean => !isWon(p, s) && moves(p, s).length === 0;
