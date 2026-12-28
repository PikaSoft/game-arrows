import { Rng } from '../../../shared/rng';
import { Board, COLS } from './board';
import { botRun } from './bot';
import { BubblesSpec, bubblesSpecFor, rateBubbles, TUTORIAL_COUNT } from './difficulty';
import { BubblesGame } from './game';
import { BubblesLevel, COLOURS, DUCK, EMPTY, isColour, STONE } from './types';

/** Times the bot plays each level, and the most shots it gets each time. */
export const RUNS = 25;
const BOT_CAP = 60;
/** Par should land in this range; the board grows or shrinks until it does. */
const PAR_RANGE = [8, 28];
const TRIES = 8;

/** Boards for the first levels, so each can show what its tip says. */
const OPENINGS: string[][] = [
  ['aaabbbbccc', 'aabbbbccc.', '...aaaa...'],
  ['aaabbbbccc', 'ab.cccc.ac', '...aabb...', '...cbbc...', '....aa....'],
  ['cc.abba.cc', '...cbbc...', '..ccaacc..', '..aaccaa..', '..bbaabb..'],
  ['aabbccaabb', 'ab.cc.aab.', '.aD.b.Dcc.', '..aabbcc..'],
  ['aabbccbbaa', 'bbaaccaabb', 'ccbbaabbcc', '.aaccbbaa.'],
  ['aabbccbbaa', 'ab#ccbb#a.', '..aa##bb..', '...bccb...'],
];

/** Ways to cut a board, all the same left and right. `x` counts from the nearer side, 0 to 4. */
const SHAPES: ((x: number, y: number, rows: number) => boolean)[] = [
  // A wedge pointing down, and its opposite.
  (x, y, rows) => x < y - rows + 5,
  (x, y, rows) => x > 4 - (y - rows + 4),
  // Two gaps running up from the bottom.
  (x, y) => x === 2 && y > 1,
  // One gap up the middle.
  (x, y) => x === 4 && y > 1,
  // Holes in the middle.
  (x, y, rows) => x >= 3 && y === rows >> 1,
  // Hanging bunches.
  (x, y) => y > 0 && y % 3 === 0 && x % 2 === 0,
];

type Draft = Omit<BubblesLevel, 'par' | 'limit' | 'winning' | 'difficulty'>;

function draft(n: number, spec: BubblesSpec, seed: number, scale: number): Draft {
  const rng = new Rng(seed);
  const base = { number: n, goal: spec.goal, specials: spec.specials, seed: seed ^ 0x2345678, tip: spec.tip };
  if (n <= TUTORIAL_COUNT) {
    return { ...base, start: Board.parse(OPENINGS[n - 1]).cells, colours: [0, 1, 2], target: spec.goal === 'score' ? 400 : 0 };
  }
  const colours = rng.shuffle(Array.from({ length: COLOURS }, (_, c) => c)).slice(0, spec.colours);
  const rows = Math.max(3, Math.min(10, Math.round(spec.rows * scale)));
  const cut = spec.shaped ? rng.pick(SHAPES) : () => false;
  const b = new Board([]);
  for (let i = 0; i < rows * COLS; i++) {
    const c = i % COLS;
    if (cut(Math.min(c, COLS - 1 - c), Math.floor(i / COLS), rows)) continue;
    // Copy a neighbour that is already there, or pick afresh.
    const near = b.neighbours(i).filter((j) => j < i && b.cells[j] !== EMPTY);
    b.cells[i] = near.length && rng.next() < spec.clump ? b.cells[rng.pick(near)] : rng.pick(colours);
  }
  for (const i of b.loose()) b.cells[i] = EMPTY;
  // Neither stones nor ducklings go in the top row: nothing could ever drop them.
  const put = (kind: number, count: number, fromRow: number) => {
    const free = rng.shuffle(b.cells.flatMap((k, i) => (isColour(k) && i >= fromRow * COLS ? [i] : [])));
    for (const i of free.slice(0, count)) b.cells[i] = kind;
  };
  put(DUCK, spec.ducks, Math.min(3, rows - 1));
  put(STONE, spec.stones, 1);
  const size = b.cells.filter((k) => k !== EMPTY).length;
  return { ...base, start: b.cells, colours, target: spec.goal === 'score' ? Math.round(size * 1.15) * 10 : 0 };
}

/**
 * Level n, the same for everyone. The bot plays it a set number of times: its median is
 * par, and the limit is par plus the level's slack. A level that comes out too short, too
 * long or too hard to win is drawn again with more or fewer rows.
 */
export function buildBubblesLevel(n: number): BubblesLevel {
  const spec = bubblesSpecFor(n);
  const tutorial = n <= TUTORIAL_COUNT;
  const [low, high] = tutorial ? [1, BOT_CAP] : PAR_RANGE;
  let scale = 1;
  let nearest: BubblesLevel | null = null;
  let nearestGap = Infinity;
  for (let attempt = 0; attempt < TRIES || !nearest; attempt++) {
    const level: BubblesLevel = { ...draft(n, spec, n * 100019 + attempt * 7727, scale), par: 0, limit: BOT_CAP, winning: [], difficulty: 'Tutorial' };
    const runs = [];
    for (let k = 0; k < RUNS; k++) {
      const r = botRun(BubblesGame.level(level), n * 31 + k);
      if (r) runs.push(r);
      // Too few can win now for there to be a median.
      else if (k + 1 - runs.length > RUNS >> 1) break;
    }
    runs.sort((a, b) => a.length - b.length);
    const mid = runs[RUNS >> 1];
    if (!mid) {
      scale *= 0.85;
      continue;
    }
    level.winning = runs[0];
    level.par = mid.length;
    level.limit = Math.max(level.par + 2, Math.round(level.par * spec.slack));
    if (!tutorial) {
      const missed = RUNS - runs.filter((r) => r.length <= level.limit).length;
      level.score = Math.round((100 * missed) / RUNS);
      level.difficulty = rateBubbles(level.score);
    }
    const gap = level.par < low ? low - level.par : Math.max(0, level.par - high);
    if (gap < nearestGap) {
      nearest = level;
      nearestGap = gap;
    }
    if (!gap) break;
    scale *= level.par < low ? 1.2 : 0.87;
  }
  return nearest!;
}

