import { Rng } from '../../../shared/rng';
import { ARMED, BOMB, Candy, COL, PLAIN, ROW, WRAP } from './types';

/** The squares and what is on them. Rules for reading and moving candies; no goals, no score. */
export class Board {
  cells: (Candy | null)[];
  nextId = 1;

  constructor(
    readonly cols: number,
    readonly rows: number,
    readonly holes: boolean[],
    public jelly: number[],
    public frost: number[],
    start: number[],
  ) {
    this.cells = start.map((c) => (c < 0 ? null : this.make(c)));
  }

  make(c: number, s = PLAIN): Candy {
    return { id: this.nextId++, c, s };
  }

  clone(): Board {
    const b = new Board(this.cols, this.rows, this.holes, this.jelly.slice(), this.frost.slice(), []);
    b.cells = this.cells.slice();
    b.nextId = this.nextId;
    return b;
  }

  /** The square dx, dy away, or -1 off the board. */
  step(i: number, dx: number, dy: number): number {
    const x = (i % this.cols) + dx;
    const y = Math.floor(i / this.cols) + dy;
    return x < 0 || y < 0 || x >= this.cols || y >= this.rows ? -1 : y * this.cols + x;
  }

  neighbours(i: number): number[] {
    return [this.step(i, 1, 0), this.step(i, -1, 0), this.step(i, 0, 1), this.step(i, 0, -1)].filter((j) => j >= 0);
  }

  /** The colour that can match on a square, or -1. */
  colour(i: number): number {
    const k = i < 0 ? null : this.cells[i];
    return !k || k.s === ARMED ? -1 : k.c;
  }

  exchange(a: number, b: number): void {
    [this.cells[a], this.cells[b]] = [this.cells[b], this.cells[a]];
  }

  /** Is this square part of a line of three or more? */
  inLine(i: number): boolean {
    const c = this.colour(i);
    if (c < 0) return false;
    const count = (dx: number, dy: number) => {
      let n = 0;
      for (let j = this.step(i, dx, dy); j >= 0 && this.colour(j) === c; j = this.step(j, dx, dy)) n++;
      return n;
    };
    return count(1, 0) + count(-1, 0) >= 2 || count(0, 1) + count(0, -1) >= 2;
  }

  /** Would swapping these two neighbours do something? */
  legal(a: number, b: number): boolean {
    const p = this.cells[a];
    const q = this.cells[b];
    if (!p || !q || !this.neighbours(a).includes(b)) return false;
    if (p.s === BOMB || q.s === BOMB || (p.s !== PLAIN && q.s !== PLAIN)) return true;
    if (p.c === q.c) return false;
    this.exchange(a, b);
    const ok = this.inLine(a) || this.inLine(b);
    this.exchange(a, b);
    return ok;
  }

  legalMoves(): [number, number][] {
    const out: [number, number][] = [];
    for (let i = 0; i < this.cells.length; i++) {
      for (const j of [this.step(i, 1, 0), this.step(i, 0, 1)]) if (j >= 0 && this.legal(i, j)) out.push([i, j]);
    }
    return out;
  }

  /**
   * Let candies fall and fill up from above. Candies drop straight past missing squares,
   * but frosting holds up everything above it, so squares under frosting stay empty.
   * Returns the row each new candy starts from.
   */
  fall(draw: (col: number) => number): Map<number, number> {
    const from = new Map<number, number>();
    for (let x = 0; x < this.cols; x++) {
      let slots: number[] = [];
      let stack: Candy[] = [];
      const settle = () => slots.forEach((i, k) => (this.cells[i] = stack[k] ?? null));
      for (let y = this.rows - 1; y >= 0; y--) {
        const i = y * this.cols + x;
        if (this.holes[i]) continue;
        if (this.frost[i]) {
          settle();
          slots = [];
          stack = [];
          continue;
        }
        slots.push(i);
        if (this.cells[i]) stack.push(this.cells[i]!);
      }
      for (let row = -1; stack.length < slots.length; row--) {
        const k = this.make(draw(x));
        from.set(k.id, row);
        stack.push(k);
      }
      settle();
    }
    return from;
  }

  /**
   * Deal the candies out again so nothing matches yet and something can. If the candies
   * there can't manage it, plain ones change colour. False if even that fails.
   */
  shuffle(rng: Rng, colours: number[]): boolean {
    const at = this.cells.map((_, i) => i).filter((i) => this.cells[i]);
    const before = this.cells.slice();
    for (let t = 0; t < 120; t++) {
      let pool = at.map((i) => before[i]!);
      if (t >= 40) pool = pool.map((k) => (k.s === PLAIN ? { ...k, c: rng.pick(colours) } : k));
      rng.shuffle(pool);
      at.forEach((i, n) => (this.cells[i] = pool[n]));
      // Break up any lines by trading a candy in the line for one elsewhere.
      for (let fix = 0; fix < 60; fix++) {
        const bad = at.find((i) => this.inLine(i));
        if (bad === undefined) break;
        this.exchange(bad, rng.pick(at));
      }
      if (!at.some((i) => this.inLine(i)) && this.legalMoves().length) return true;
    }
    this.cells = before;
    return false;
  }

  /** Lines of three or more, with lines that cross or touch end to end joined into one group. */
  groups(prefer: number[] = []): Group[] {
    const runs: { cells: number[]; across: boolean }[] = [];
    const scan = (starts: number[], dx: number, dy: number) => {
      for (const s of starts) {
        let run: number[] = [];
        for (let i = s; ; i = this.step(i, dx, dy)) {
          if (run.length && (i < 0 || this.colour(i) !== this.colour(run[0]))) {
            if (run.length >= 3 && this.colour(run[0]) >= 0) runs.push({ cells: run, across: dx > 0 });
            run = [];
          }
          if (i < 0) break;
          run.push(i);
        }
      }
    };
    scan(Array.from({ length: this.rows }, (_, y) => y * this.cols), 1, 0);
    scan(Array.from({ length: this.cols }, (_, x) => x), 0, 1);

    const joined: { cells: Set<number>; runs: typeof runs }[] = [];
    for (const r of runs) {
      const touching = joined.filter((g) => r.cells.some((i) => g.cells.has(i)));
      const g = { cells: new Set(r.cells), runs: [r] };
      for (const t of touching) {
        for (const i of t.cells) g.cells.add(i);
        g.runs.push(...t.runs);
        joined.splice(joined.indexOf(t), 1);
      }
      joined.push(g);
    }

    return joined.map(({ cells, runs: rs }) => {
      const longest = rs.reduce((a, b) => (b.cells.length > a.cells.length ? b : a));
      const n = longest.cells.length;
      const across = rs.filter((r) => r.across);
      const crossing = rs.filter((r) => !r.across).flatMap((r) => r.cells.filter((i) => across.some((a) => a.cells.includes(i))));
      const make = n >= 5 ? BOMB : crossing.length ? WRAP : n === 4 ? (longest.across ? COL : ROW) : PLAIN;
      // A special appears where the player moved a candy to, or in the middle of the line.
      const spots = n >= 5 || !crossing.length ? longest.cells : [...cells];
      const at = prefer.find((i) => spots.includes(i)) ?? (n < 5 && crossing.length ? crossing[0] : longest.cells[n >> 1]);
      return { cells: [...cells], make, at, c: this.colour(longest.cells[0]) };
    });
  }
}

export interface Group {
  cells: number[];
  /** The special this group leaves behind, or PLAIN for none. */
  make: number;
  at: number;
  c: number;
}
