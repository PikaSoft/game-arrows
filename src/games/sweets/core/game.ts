import { Rng } from '../../../shared/rng';
import { Board } from './board';
import { clear, Cleared, settlePlan, swapPlan } from './specials';
import { Candy, Goals, Snapshot, Step, SweetsLevel } from './types';

export const HINTS = 3;

/** Endless: 8x8, and the score at which each colour beyond the first five joins. */
export const ENDLESS_SIZE = 8;
export const ENDLESS_START = 5;
export const ENDLESS_JOINS = [10000, 30000];
export const endlessColours = (score: number) => ENDLESS_START + ENDLESS_JOINS.filter((s) => score >= s).length;

/** Points for what goes in one step. Each further step of a cascade multiplies it. */
export function pointsFor(r: Cleared, chain: number): number {
  return (r.candies.length * 20 + r.made.length * 40 + r.jelly * 40 + r.frost * 40) * chain;
}

/** An endless game in progress, as kept in storage. */
export interface EndlessSave {
  cells: Candy[];
  score: number;
  moves: number;
  seed: number;
}

/** What is still to do for each goal. */
export interface Left {
  score: number;
  collect: { c: number; n: number }[];
  jelly: number;
  frost: number;
}

/** One play of a level or of the endless board. Knows the rules, not the clock or the screen. */
export class SweetsGame {
  board: Board;
  score = 0;
  moves = 0;
  hints = HINTS;
  /** No swap is left and shuffling could not make one. */
  stuck = false;
  private collected = new Map<number, number>();
  private drops: Rng[] = [];
  private mix: Rng;

  private constructor(
    readonly level: SweetsLevel | null,
    board: Board,
    private seed: number,
  ) {
    this.board = board;
    this.mix = new Rng(seed ^ 0x5eed);
    this.reseed();
  }

  /** Each column has its own stream of candies, so what falls in one never depends on the others. */
  private reseed(): void {
    this.drops = Array.from({ length: this.board.cols }, (_, x) => new Rng(Math.imul(this.seed + this.moves * 977, 31) + x * 7919 + 1));
  }

  static level(l: SweetsLevel): SweetsGame {
    return new SweetsGame(l, new Board(l.cols, l.rows, l.holes, l.jelly.slice(), l.frost.slice(), l.start), l.seed);
  }

  static endless(seed: number, saved?: EndlessSave | null): SweetsGame {
    const n = ENDLESS_SIZE * ENDLESS_SIZE;
    const flat = <T>(v: T) => Array.from({ length: n }, () => v);
    const board = new Board(ENDLESS_SIZE, ENDLESS_SIZE, flat(false), flat(0), flat(0), flat(-1));
    const g = new SweetsGame(null, board, saved?.seed ?? seed);
    if (saved) {
      board.cells = saved.cells.slice();
      board.nextId = Math.max(...saved.cells.map((k) => k.id)) + 1;
      g.score = saved.score;
      g.moves = saved.moves;
      g.reseed();
      g.stuck = !board.legalMoves().length;
    } else {
      board.fall((x) => g.drops[x].int(0, ENDLESS_START - 1));
      board.shuffle(g.mix, g.colours);
    }
    return g;
  }

  save(): EndlessSave {
    return { cells: this.board.cells.map((k) => k!), score: this.score, moves: this.moves, seed: this.seed };
  }

  get goals(): Goals {
    return this.level?.goals ?? {};
  }
  get colours(): number[] {
    return this.level?.colours ?? Array.from({ length: endlessColours(this.score) }, (_, c) => c);
  }
  get left(): Left {
    const g = this.goals;
    const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
    return {
      score: Math.max(0, (g.score ?? 0) - this.score),
      collect: (g.collect ?? []).map(({ c, n }) => ({ c, n: Math.max(0, n - (this.collected.get(c) ?? 0)) })),
      jelly: g.jelly ? sum(this.board.jelly) : 0,
      frost: g.frost ? sum(this.board.frost) : 0,
    };
  }
  get won(): boolean {
    if (!this.level) return false;
    const l = this.left;
    return !l.score && !l.jelly && !l.frost && l.collect.every((k) => !k.n);
  }
  get movesLeft(): number {
    return this.level ? this.level.limit - this.moves : Infinity;
  }
  get over(): boolean {
    return this.won || this.stuck || this.movesLeft <= 0;
  }

  /** Three stars within par, two within par + 25%, otherwise one. Each hint costs one, never below one. */
  stars(): number {
    const par = this.level?.par ?? 0;
    const base = this.moves <= par ? 3 : this.moves <= Math.ceil(par * 1.25) ? 2 : 1;
    return Math.max(1, base - (HINTS - this.hints));
  }

  private snap(): Snapshot {
    return { cells: this.board.cells.slice(), jelly: this.board.jelly.slice(), frost: this.board.frost.slice() };
  }

  /**
   * Swap the candy on `a` with its neighbour on `t` and play out everything that follows.
   * Returns what happened in order, or null (and no move used) if the swap does nothing.
   */
  swap(a: number, t: number): Step[] | null {
    const b = this.board;
    if (this.over || !b.legal(a, t)) return null;
    this.moves++;
    b.exchange(a, t);
    const steps: Step[] = [{ kind: 'swap', after: this.snap() }];
    let plan = swapPlan(b, a, t);
    for (let chain = 1; plan; chain++) {
      const r = clear(b, plan);
      const points = pointsFor(r, chain);
      this.score += points;
      for (const k of r.candies) this.collected.set(k.c, (this.collected.get(k.c) ?? 0) + 1);
      steps.push({ kind: 'clear', blasts: r.blasts, hits: r.hits, made: r.made, points, chain, at: plan.at, after: this.snap() });
      const colours = this.colours;
      steps.push({ kind: 'fall', from: b.fall((x) => this.drops[x].pick(colours)), after: this.snap() });
      plan = settlePlan(b);
    }
    // Endless reseeds every move so a saved game carries on exactly as it would have.
    if (!this.level) this.reseed();
    if (!this.over && !b.legalMoves().length) {
      // A level deals the board again. Endless ends here.
      if (this.level && b.shuffle(this.mix, this.colours)) steps.push({ kind: 'shuffle', after: this.snap() });
      else this.stuck = true;
    }
    return steps;
  }
}
