import { Rng } from '../../../shared/rng';
import { BoardSpec, buildBoard, Cell, COLS, explainMiss, makeCell, matches, ROWS, specFor } from './rules';

export { COLS, ROWS } from './rules';

export type Dir = 0 | 1 | 2 | 3; // up, right, down, left
export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];

export type ProwlerKind = 'roamer' | 'tracker' | 'sower';

export const START_LIVES = 3;
export const MAX_LIVES = 5;
/** A life is given back every this many boards cleared. */
export const LIFE_EVERY = 5;
/** After losing a life the Gobbler can't be caught for this long. */
export const SAFE_MS = 1500;
/** A Prowler's marker shows on its edge square for this long before it walks on. */
export const WARN_MS = 1000;
/** The board rests this long between boards. */
export const CLEAR_MS = 1400;
/** No Prowler shows up for this long at the start of each board. */
export const FIRST_SPAWN_MS = 4000;
/** Points: each right number is worth this x the board; a cleared board this x the board. */
export const EAT_POINTS = 5;
export const BOARD_POINTS = 50;
/** Steps before a Tracker or Sower gives up and walks off the board. */
const TRACK_STEPS = 14;
const SOW_STEPS = 12;
/** Chance a Sower drops a number on the empty square it leaves, and that it fits the rule. */
const SOW_CHANCE = 0.55;
const SOW_FIT = 0.4;

export interface Prowler {
  id: number;
  kind: ProwlerKind;
  x: number;
  y: number;
  /** Where it was before its last step, and when it stepped (for drawing). */
  px: number;
  py: number;
  movedAt: number;
  dir: Dir;
  /** Ms until its next step. */
  t: number;
  steps: number;
  leaving: boolean;
}

export interface Warning {
  kind: ProwlerKind;
  x: number;
  y: number;
  dir: Dir;
  t: number;
}

export interface Miss {
  cell: Cell;
  why: string;
}

export interface Events {
  ate: Cell | null;
  missed: Miss | null;
  /** Caught by a Prowler of this kind. */
  caught: ProwlerKind | null;
  spawned: boolean;
  sowed: boolean;
  boardClear: boolean;
  extraLife: boolean;
  over: boolean;
}

const noEvents = (): Events => ({ ate: null, missed: null, caught: null, spawned: false, sowed: false, boardClear: false, extraLife: false, over: false });

/** How the Prowlers behave on a board. */
export interface Pace {
  /** Prowlers (and markers) on the board at once. */
  most: number;
  /** Ms between steps. */
  stepMs: number;
  /** Ms between new Prowlers. */
  every: number;
  kinds: ProwlerKind[];
}

export function paceFor(board: number): Pace {
  const b = Math.min(board, 25);
  const kinds: ProwlerKind[] = ['roamer'];
  if (board >= 4) kinds.push('tracker');
  if (board >= 7) kinds.push('sower');
  return {
    most: Math.min(4, 1 + Math.floor((b - 1) / 4)),
    stepMs: Math.max(420, 1100 - 30 * (b - 1)),
    every: Math.max(2600, 7000 - 200 * (b - 1)),
    kinds,
  };
}

export const START_X = Math.floor((COLS - 1) / 2);
export const START_Y = Math.floor(ROWS / 2);

/** The rules of a game, with no drawing or timing: the UI passes in elapsed ms. */
export class GobbleSim {
  rng: Rng;
  board = 0;
  spec!: BoardSpec;
  cells: (Cell | null)[] = [];
  pace!: Pace;
  x = START_X;
  y = START_Y;
  /** Where the Gobbler was before its last move, and when (for drawing). */
  px = START_X;
  py = START_Y;
  movedAt = -1e9;
  facing: Dir = 1;
  lives = START_LIVES;
  score = 0;
  /** Right numbers eaten and boards cleared in this game. */
  eaten = 0;
  cleared = 0;
  prowlers: Prowler[] = [];
  warnings: Warning[] = [];
  /** Ms since the game began. */
  time = 0;
  /** Ms left of safety after losing a life. */
  safe = 0;
  /** Ms left of the rest between boards. */
  rest = 0;
  /** Ms until the next Prowler marker. */
  spawnT = FIRST_SPAWN_MS;
  /** When the Gobbler last ate, and whether it was right (for drawing). */
  lastEat: { at: number; ok: boolean } | null = null;
  over = false;
  private nextId = 1;

  constructor(seed: number, startBoard = 1) {
    this.rng = new Rng(seed);
    this.loadBoard(startBoard);
  }

  private loadBoard(n: number): void {
    this.board = n;
    this.spec = specFor(n, this.rng);
    this.cells = buildBoard(this.spec, this.rng);
    this.pace = paceFor(n);
    this.prowlers = [];
    this.warnings = [];
    this.spawnT = FIRST_SPAWN_MS;
  }

  /** Numbers on the board that still fit the rule. */
  remaining(): number {
    let n = 0;
    for (const c of this.cells) if (c && matches(this.spec.rule, c.value)) n++;
    return n;
  }

  cellAt(x: number, y: number): Cell | null {
    return this.cells[y * COLS + x] ?? null;
  }

  /** Input is ignored while the game is over or resting between boards. */
  get busy(): boolean {
    return this.over || this.rest > 0;
  }

  move(d: Dir): Events {
    const ev = noEvents();
    if (this.busy) return ev;
    this.facing = d;
    const nx = this.x + DX[d];
    const ny = this.y + DY[d];
    if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) return ev;
    this.px = this.x;
    this.py = this.y;
    this.x = nx;
    this.y = ny;
    this.movedAt = this.time;
    const p = this.prowlers.find((q) => q.x === nx && q.y === ny);
    if (p) this.caught(p.kind, ev);
    return ev;
  }

  /** Eat the number under the Gobbler. An empty square does nothing. */
  eat(): Events {
    const ev = noEvents();
    if (this.busy) return ev;
    const i = this.y * COLS + this.x;
    const cell = this.cells[i];
    if (!cell) return ev;
    if (matches(this.spec.rule, cell.value)) {
      this.cells[i] = null;
      this.score += EAT_POINTS * this.board;
      this.eaten++;
      this.lastEat = { at: this.time, ok: true };
      ev.ate = cell;
      if (this.remaining() === 0) this.clearBoard(ev);
    } else {
      this.lastEat = { at: this.time, ok: false };
      ev.missed = { cell, why: explainMiss(this.spec.rule, cell) };
      this.loseLife(ev, false);
    }
    return ev;
  }

  private clearBoard(ev: Events): void {
    ev.boardClear = true;
    this.score += BOARD_POINTS * this.board;
    this.cleared++;
    if (this.cleared % LIFE_EVERY === 0 && this.lives < MAX_LIVES) {
      this.lives++;
      ev.extraLife = true;
    }
    this.rest = CLEAR_MS;
    this.loadBoard(this.board + 1);
  }

  private caught(kind: ProwlerKind, ev: Events): void {
    if (this.safe > 0 || ev.caught) return;
    ev.caught = kind;
    this.loseLife(ev, true);
  }

  /** Lose a life. Caught: start again in the middle and clear the Prowlers around it. */
  private loseLife(ev: Events, respawn: boolean): void {
    this.lives--;
    if (this.lives <= 0) {
      this.lives = 0;
      this.over = true;
      ev.over = true;
      return;
    }
    this.safe = SAFE_MS;
    if (respawn) {
      this.x = this.px = START_X;
      this.y = this.py = START_Y;
      this.movedAt = -1e9;
      const near = (x: number, y: number) => Math.abs(x - START_X) + Math.abs(y - START_Y) <= 2;
      this.prowlers = this.prowlers.filter((p) => !near(p.x, p.y));
      this.warnings = this.warnings.filter((w) => !near(w.x, w.y));
    }
  }

  step(dt: number): Events {
    const ev = noEvents();
    if (this.over) return ev;
    this.time += dt;
    if (this.rest > 0) {
      this.rest = Math.max(0, this.rest - dt);
      return ev;
    }
    this.safe = Math.max(0, this.safe - dt);

    // Markers turn into Prowlers.
    for (const w of [...this.warnings]) {
      w.t -= dt;
      if (w.t > 0) continue;
      this.warnings.splice(this.warnings.indexOf(w), 1);
      const p: Prowler = { id: this.nextId++, kind: w.kind, x: w.x, y: w.y, px: w.x, py: w.y, movedAt: this.time, dir: w.dir, t: this.pace.stepMs, steps: 0, leaving: false };
      this.prowlers.push(p);
      if (p.x === this.x && p.y === this.y) this.caught(p.kind, ev);
    }

    // Prowlers step.
    for (const p of [...this.prowlers]) {
      p.t -= dt;
      while (p.t <= 0 && this.prowlers.includes(p)) {
        p.t += this.pace.stepMs;
        this.stepProwler(p, ev);
        if (this.over) return ev;
      }
    }

    // New markers.
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT += this.pace.every;
      if (this.prowlers.length + this.warnings.length < this.pace.most && this.addWarning()) ev.spawned = true;
    }
    return ev;
  }

  private stepProwler(p: Prowler, ev: Events): void {
    p.steps++;
    if (p.kind === 'tracker' && !p.leaving) {
      if (p.steps > TRACK_STEPS) p.leaving = true;
      else p.dir = this.towardPlayer(p);
    } else if (p.kind === 'sower' && !p.leaving) {
      if (p.steps > SOW_STEPS) p.leaving = true;
      else p.dir = this.wander(p);
    }
    const leftX = p.x;
    const leftY = p.y;
    p.px = p.x;
    p.py = p.y;
    p.x += DX[p.dir];
    p.y += DY[p.dir];
    p.movedAt = this.time;
    if (p.kind === 'sower') this.sow(leftX, leftY, ev);
    if (p.x < 0 || p.y < 0 || p.x >= COLS || p.y >= ROWS) {
      this.prowlers.splice(this.prowlers.indexOf(p), 1);
      return;
    }
    if (p.x === this.x && p.y === this.y) this.caught(p.kind, ev);
  }

  /** The way that brings a Tracker closest to the Gobbler (the longer gap first). */
  private towardPlayer(p: Prowler): Dir {
    const dx = this.x - p.x;
    const dy = this.y - p.y;
    if (dx === 0 && dy === 0) return p.dir;
    if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 1 : 3;
    return dy > 0 ? 2 : 0;
  }

  /** A Sower mostly keeps going, sometimes turns, never turns back and stays on the board. */
  private wander(p: Prowler): Dir {
    const onBoard = (d: number) => {
      const x = p.x + DX[d];
      const y = p.y + DY[d];
      return x >= 0 && y >= 0 && x < COLS && y < ROWS;
    };
    const back = (p.dir + 2) % 4;
    const ways = [0, 1, 2, 3].filter((d) => d !== back && onBoard(d)) as Dir[];
    if (!ways.length) return back as Dir;
    if (ways.includes(p.dir) && this.rng.next() < 0.6) return p.dir;
    return this.rng.pick(ways);
  }

  /** A Sower may drop a new number on the empty square it just left. */
  private sow(x: number, y: number, ev: Events): void {
    const i = y * COLS + x;
    if (this.cells[i] || this.rng.next() >= SOW_CHANCE) return;
    this.cells[i] = makeCell(this.spec, this.rng.next() < SOW_FIT, this.rng);
    ev.sowed = true;
  }

  /** Put a marker on an edge square, facing in, not right beside the Gobbler. */
  private addWarning(): boolean {
    const kind = this.rng.pick(this.pace.kinds);
    const spots: Warning[] = [];
    for (let x = 0; x < COLS; x++) {
      spots.push({ kind, x, y: 0, dir: 2, t: WARN_MS });
      spots.push({ kind, x, y: ROWS - 1, dir: 0, t: WARN_MS });
    }
    for (let y = 0; y < ROWS; y++) {
      spots.push({ kind, x: 0, y, dir: 1, t: WARN_MS });
      spots.push({ kind, x: COLS - 1, y, dir: 3, t: WARN_MS });
    }
    const free = spots.filter(
      (s) =>
        Math.abs(s.x - this.x) + Math.abs(s.y - this.y) > 1 &&
        !this.prowlers.some((p) => p.x === s.x && p.y === s.y) &&
        !this.warnings.some((w) => w.x === s.x && w.y === s.y),
    );
    if (!free.length) return false;
    this.warnings.push(this.rng.pick(free));
    return true;
  }
}
