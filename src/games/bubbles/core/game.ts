import { Rng } from '../../../shared/rng';
import { trace } from './aim';
import { Board, COLS } from './board';
import { BOMB, BubblesLevel, DUCK, EMPTY, isColour, ShotResult, Specials, WILD } from './types';

export const HINTS = 3;
export const POP_POINTS = 10;
export const DROP_POINTS = 20;
/** Endless: points for emptying the board. */
export const EMPTY_BONUS = 500;

/** Endless starts with four colours; one more joins at each of these scores. */
export const ENDLESS_START = 4;
export const ENDLESS_JOINS = [3000, 10000, 25000];
export const endlessColours = (score: number) => ENDLESS_START + ENDLESS_JOINS.filter((s) => score >= s).length;
/** Shots that may pop nothing before a new row comes: five, and one fewer at each of these scores. */
const ROW_STEPS = [2000, 6000, 15000, 30000];
export const endlessMisses = (score: number) => 5 - ROW_STEPS.filter((s) => score >= s).length;
const ENDLESS_ROWS = 6;
/** New rows keep coming while there are fewer than this. */
const ENDLESS_LEAST = 3;
const ENDLESS_SPECIALS: Specials = { bomb: 19, wild: 13 };

/** An endless game in progress, as kept in storage. */
export interface EndlessSave {
  cells: number[];
  parity: number;
  current: number;
  next: number;
  score: number;
  shots: number;
  misses: number;
  dealt: number;
  pushed: number;
  seed: number;
}

/** One play of a level or of endless. Knows the rules, not the clock or the screen. */
export class BubblesGame {
  score = 0;
  shots = 0;
  hints = HINTS;
  /** The bubble in the launcher, and the one after it. */
  current = EMPTY;
  next = EMPTY;
  /** Endless: shots that popped nothing since the last new row. */
  misses = 0;
  private dealt = 0;
  private pushed = 0;

  private constructor(
    readonly level: BubblesLevel | null,
    readonly board: Board,
    private seed: number,
  ) {}

  static level(l: BubblesLevel): BubblesGame {
    const g = new BubblesGame(l, new Board(l.start.slice()), l.seed);
    g.current = g.deal();
    g.next = g.deal();
    return g;
  }

  static endless(seed: number, saved?: EndlessSave | null): BubblesGame {
    if (saved) {
      const g = new BubblesGame(null, new Board(saved.cells.slice(), saved.parity), saved.seed);
      const { current, next, score, shots, misses, dealt, pushed } = saved;
      return Object.assign(g, { current, next, score, shots, misses, dealt, pushed });
    }
    const g = new BubblesGame(null, new Board([]), seed);
    for (let r = 0; r < ENDLESS_ROWS; r++) g.pushRow();
    g.current = g.deal();
    g.next = g.deal();
    return g;
  }

  save(): EndlessSave {
    const { current, next, score, shots, misses, dealt, pushed, seed } = this;
    return { cells: this.board.cells.slice(), parity: this.board.parity, current, next, score, shots, misses, dealt, pushed, seed };
  }

  get colours(): number[] {
    return this.level?.colours ?? Array.from({ length: endlessColours(this.score) }, (_, c) => c);
  }
  /** What is still to do: bubbles, ducklings or points. */
  get left(): number {
    const l = this.level;
    if (!l) return Infinity;
    if (l.goal === 'score') return Math.max(0, l.target - this.score);
    return l.goal === 'ducks' ? this.board.count(DUCK) : this.board.cells.filter((k) => k !== EMPTY).length;
  }
  get won(): boolean {
    return this.left === 0;
  }
  get shotsLeft(): number {
    return this.level ? this.level.limit - this.shots : Infinity;
  }
  get over(): boolean {
    return this.won || this.board.crossed || this.shotsLeft <= 0;
  }
  /** The last bubble has nothing to swap with. */
  get canSwap(): boolean {
    return !this.over && this.shotsLeft > 1;
  }

  /** Three stars within par, two within par + 25%, otherwise one. Each hint costs one, never below one. */
  stars(): number {
    const par = this.level?.par ?? 0;
    const base = this.shots <= par ? 3 : this.shots <= Math.ceil(par * 1.25) ? 2 : 1;
    return Math.max(1, base - (HINTS - this.hints));
  }

  /** A colour that is still on the board, the same for the same shots. */
  private colour(salt: number): number {
    const on = this.board.colours();
    return new Rng(this.seed + this.dealt * 977 + salt * 7919).pick(on.length ? on : this.colours);
  }
  private deal(): number {
    const n = ++this.dealt;
    const { bomb, wild } = this.level?.specials ?? ENDLESS_SPECIALS;
    // The first of each comes half way through its count.
    if (bomb && n % bomb === bomb >> 1) return BOMB;
    if (wild && n % wild === (wild >> 1) + 1) return WILD;
    return this.colour(0);
  }

  private pushRow(): void {
    const rng = new Rng(Math.imul(this.seed, 31) + ++this.pushed * 6007);
    const colours = this.colours;
    const row: number[] = [];
    for (let c = 0; c < COLS; c++) row.push(c && rng.next() < 0.4 ? row[c - 1] : rng.pick(colours));
    this.board.push(row);
  }

  swap(): boolean {
    if (!this.canSwap) return false;
    [this.current, this.next] = [this.next, this.current];
    return true;
  }

  /** Shoot the current bubble and play out everything that follows. */
  shoot(aim: number): ShotResult | null {
    if (this.over) return null;
    const b = this.board;
    const ball = this.current;
    const { path, cell } = trace(b, aim);
    const { popped, dropped } = b.land(cell, ball);
    this.shots++;
    let points = popped.length * POP_POINTS + dropped.length * DROP_POINTS;
    if (!this.level && b.empty) points += EMPTY_BONUS;
    this.score += points;
    const after = b.cells.slice();
    let rows = 0;
    if (!this.level && !b.crossed) {
      this.misses = popped.length ? this.misses : this.misses + 1;
      if (this.misses >= endlessMisses(this.score)) {
        this.misses = 0;
        this.pushRow();
        rows++;
      }
      for (; b.depth < ENDLESS_LEAST; rows++) this.pushRow();
    }
    this.current = this.next;
    this.next = this.deal();
    // Never hand out a colour that has just left the board.
    const on = b.colours();
    if (on.length) {
      if (isColour(this.current) && !on.includes(this.current)) this.current = this.colour(1);
      if (isColour(this.next) && !on.includes(this.next)) this.next = this.colour(2);
    }
    return { ball, path, cell, popped, dropped, points, after, rows };
  }
}
