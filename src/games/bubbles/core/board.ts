import { BOMB, DUCK, EMPTY, Gone, isColour, STONE, WILD } from './types';

/** Bubbles are 1 across. Every other row is shifted half a bubble to the right. */
export const COLS = 10;
/** Rows a bubble may rest in. One in the row after these has crossed the line. */
export const ROWS = 13;
export const CELLS = COLS * (ROWS + 1);
export const FIELD_W = COLS + 0.5;
/** Height from one row to the next: half the square root of 3. */
export const ROW_H = 0.8660254037844386;

export class Board {
  constructor(
    public cells: number[],
    /** 1 if the top row is a shifted one. Flips each time a row is pushed in. */
    public parity = 0,
  ) {
    while (cells.length < CELLS) cells.push(EMPTY);
  }

  clone(): Board {
    return new Board(this.cells.slice(), this.parity);
  }

  shifted(row: number): boolean {
    return (row + this.parity) % 2 === 1;
  }
  x(cell: number): number {
    return (cell % COLS) + (this.shifted(Math.floor(cell / COLS)) ? 1 : 0.5);
  }
  y(cell: number): number {
    return Math.floor(cell / COLS) * ROW_H + 0.5;
  }

  neighbours(cell: number): number[] {
    const r = Math.floor(cell / COLS);
    const c = cell % COLS;
    const left = this.shifted(r) ? c : c - 1;
    const out: number[] = [];
    const add = (row: number, col: number) => {
      if (row >= 0 && row <= ROWS && col >= 0 && col < COLS) out.push(row * COLS + col);
    };
    add(r, c - 1);
    add(r, c + 1);
    for (const row of [r - 1, r + 1]) {
      add(row, left);
      add(row, left + 1);
    }
    return out;
  }

  /** Everything reached from `from` through neighbours that `ok` accepts. */
  private flood(from: number[], ok: (kind: number) => boolean): Set<number> {
    const seen = new Set(from);
    for (const i of seen) for (const j of this.neighbours(i)) if (!seen.has(j) && ok(this.cells[j])) seen.add(j);
    return seen;
  }

  /** The bubbles of one colour joined to this one, itself included. Rainbows count as any colour. */
  group(cell: number, colour: number): Set<number> {
    return this.flood([cell], (k) => k === colour || k === WILD);
  }

  /** Bubbles no longer joined to the top. */
  loose(): number[] {
    const top: number[] = [];
    for (let c = 0; c < COLS; c++) if (this.cells[c] !== EMPTY) top.push(c);
    const held = this.flood(top, (k) => k !== EMPTY);
    return this.cells.flatMap((k, i) => (k !== EMPTY && !held.has(i) ? [i] : []));
  }

  /** What a bubble landing on an empty cell would pop, itself included. Empty if it just stays. */
  private hits(cell: number, ball: number): number[] {
    if (ball === BOMB) {
      const x = this.x(cell);
      const y = this.y(cell);
      const near = (i: number) => (this.x(i) - x) ** 2 + (this.y(i) - y) ** 2 < 4.1;
      return this.cells.flatMap((k, i) => (i === cell || (k !== EMPTY && k !== STONE && near(i)) ? [i] : []));
    }
    if (ball === WILD) {
      const out = new Set<number>();
      for (const j of this.neighbours(cell)) {
        const k = this.cells[j];
        if (isColour(k)) for (const i of this.group(j, k)) out.add(i);
      }
      if (out.size) out.add(cell);
      return [...out];
    }
    if (!isColour(ball)) return [];
    const g = this.group(cell, ball);
    return g.size >= 3 ? [...g] : [];
  }

  /** Put a bubble on an empty cell and work out what pops and what drops. */
  land(cell: number, ball: number): { popped: Gone[]; dropped: Gone[] } {
    this.cells[cell] = ball;
    const take = (list: number[]) =>
      list.map((i) => {
        const g = { cell: i, kind: this.cells[i] };
        this.cells[i] = EMPTY;
        return g;
      });
    const popped = take(this.hits(cell, ball));
    return { popped, dropped: popped.length ? take(this.loose()) : [] };
  }

  /** Push a row in at the top. The bottom row must be empty. */
  push(row: number[]): void {
    this.cells = [...row, ...this.cells.slice(0, CELLS - COLS)];
    this.parity ^= 1;
  }

  count(kind: number): number {
    return this.cells.filter((k) => k === kind).length;
  }
  get empty(): boolean {
    return this.cells.every((k) => k === EMPTY);
  }
  /** Rows from the top down to the lowest bubble. */
  get depth(): number {
    for (let i = CELLS - 1; i >= 0; i--) if (this.cells[i] !== EMPTY) return Math.floor(i / COLS) + 1;
    return 0;
  }
  get crossed(): boolean {
    return this.depth > ROWS;
  }
  /** The colours still on the board, in order. */
  colours(): number[] {
    return [...new Set(this.cells.filter(isColour))].sort((a, b) => a - b);
  }

  /** Read a board from rows of text: letters are colours, # a stone, D a duckling, * a rainbow, . a gap. */
  static parse(rows: string[]): Board {
    const kind = (ch: string) => (ch === '.' ? EMPTY : ch === '#' ? STONE : ch === 'D' ? DUCK : ch === '*' ? WILD : ch.charCodeAt(0) - 97);
    return new Board(rows.flatMap((r) => r.padEnd(COLS, '.').split('').map(kind)));
  }
}
