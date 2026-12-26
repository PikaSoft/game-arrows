import { Rng } from '../../../shared/rng';
import { Board } from './board';
import { botRun } from './bot';
import { GoalKind, rateSweets, sweetsSpecFor, SweetsSpec, TUTORIAL_COUNT } from './difficulty';
import { SweetsGame } from './game';
import { COLOURS, Goals, SweetsLevel } from './types';

/** Times the bot plays each level, and the most moves it gets each time. */
export const RUNS = 25;
const BOT_CAP = 60;
/** Par should land in this range; goals grow or shrink until it does. */
const PAR_RANGE = [12, 32];
const TRIES = 10;

/** Start boards for the first levels, so the first swap can show what the tip says. */
const OPENINGS: Record<number, string[]> = {
  // Three in a row: swap down in column 3.
  1: ['abcdab', 'cdabcd', 'aabcda', 'cdadbc', 'abcbad', 'dcbacb'],
  // Four in a row: swap down in column 3.
  2: ['abcdab', 'cdbacd', 'bcacba', 'aadabc', 'cbdcdb', 'dabdac'],
  // Five in a row: swap down in column 3. Swapping sideways there makes a T instead.
  3: ['ddbadc', 'acadca', 'cdabda', 'aadaac', 'bbdaba', 'cbcdad'],
};

/** Ways to cut squares out of a board. All are the same left and right. */
const SHAPES: ((x: number, y: number, w: number, h: number) => boolean)[] = [
  // Corners, small and large.
  (x, y, w, h) => Math.min(x, w - 1 - x) + Math.min(y, h - 1 - y) < 1,
  (x, y, w, h) => Math.min(x, w - 1 - x) + Math.min(y, h - 1 - y) < 2,
  // A hole in the middle.
  (x, y, w, h) => Math.abs(x - (w - 1) / 2) <= 0.5 && Math.abs(y - (h - 1) / 2) <= 0.5,
  // A waist: notches half way down each side.
  (x, y, w, h) => Math.min(x, w - 1 - x) === 0 && Math.abs(y - (h - 1) / 2) <= 1,
  // Four small holes.
  (x, y, w, h) => Math.min(x, w - 1 - x) === 2 && Math.min(y, h - 1 - y) === 2,
  // Only the bottom corners: a bowl.
  (x, y, w, h) => Math.min(x, w - 1 - x) + (h - 1 - y) < 2,
];

/** Every square must be in some straight run of three, or nothing could ever clear it. */
export function shapeOk(cols: number, rows: number, holes: boolean[]): boolean {
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < cols && y < rows && !holes[y * cols + x];
  const run = (x: number, y: number, dx: number, dy: number) => {
    let n = 1;
    for (const d of [1, -1]) for (let k = d; open(x + dx * k, y + dy * k); k += d) n++;
    return n;
  };
  return holes.every((h, i) => h || run(i % cols, Math.floor(i / cols), 1, 0) >= 3 || run(i % cols, Math.floor(i / cols), 0, 1) >= 3);
}

/** Put jelly or frosting on `want` squares, in pairs mirrored left and right. */
function scatter(rng: Rng, cols: number, free: number[], want: number, twos: number): Map<number, number> {
  const out = new Map<number, number>();
  const order = rng.shuffle(free.slice());
  for (const i of order) {
    if (out.size >= want) break;
    const x = i % cols;
    const v = rng.next() < twos ? 2 : 1;
    for (const j of [i, i - x + (cols - 1 - x)]) if (free.includes(j) && !out.has(j)) out.set(j, v);
  }
  return out;
}

function draft(n: number, spec: SweetsSpec, seed: number, scale: number): Omit<SweetsLevel, 'par' | 'limit' | 'winning' | 'difficulty'> {
  const rng = new Rng(seed);
  const { cols, rows } = spec;
  const size = cols * rows;
  const holes = Array.from({ length: size }, () => false);
  if (spec.shaped) {
    const cut = rng.pick(SHAPES);
    const h = holes.map((_, i) => cut(i % cols, Math.floor(i / cols), cols, rows));
    if (shapeOk(cols, rows, h)) h.forEach((v, i) => (holes[i] = v));
  }
  const opening = OPENINGS[n];
  const colours = opening
    ? [0, 1, 2, 3]
    : rng.shuffle(Array.from({ length: COLOURS }, (_, c) => c)).slice(0, spec.colours);
  const amount = spec.amount;

  const jelly = Array.from({ length: size }, () => 0);
  const frost = Array.from({ length: size }, () => 0);
  const has = (k: GoalKind) => spec.goals.includes(k);
  const shared = (spec.goals.length > 1 ? 0.65 : 1) * scale;
  if (has('frost')) {
    // The top three rows stay clear, so there is always somewhere to match from.
    const free = holes.map((_, i) => i).filter((i) => !holes[i] && i >= cols * 3);
    for (const [i, v] of scatter(rng, cols, free, (6 + 12 * amount) * shared, amount * 0.5)) frost[i] = v;
  }
  if (has('jelly')) {
    const free = holes.map((_, i) => i).filter((i) => !holes[i] && !frost[i]);
    for (const [i, v] of scatter(rng, cols, free, (10 + 20 * amount) * shared, amount * 0.4)) jelly[i] = v;
  }
  const goals: Goals = {};
  if (has('score')) goals.score = Math.round((n <= 3 ? 1500 + 500 * n : (3500 + 4000 * amount) * scale * (spec.colours === 6 ? 0.8 : 1)) / 100) * 100;
  if (has('collect')) {
    const kinds = n === 4 ? 1 : 2 + (amount > 0.6 ? 1 : 0);
    const each = Math.round(((12 + 16 * amount) * shared * (kinds === 3 ? 0.8 : 1) * (spec.colours === 6 ? 0.85 : 1)));
    goals.collect = colours.slice(0, kinds).map((c) => ({ c, n: each }));
  }
  if (has('jelly')) goals.jelly = true;
  if (has('frost')) goals.frost = true;

  let start: number[];
  if (opening) start = opening.join('').split('').map((ch) => 'abcd'.indexOf(ch));
  else {
    const b = new Board(cols, rows, holes, jelly, frost, holes.map((h, i) => (h || frost[i] ? -1 : rng.pick(colours))));
    b.shuffle(rng, colours);
    start = b.cells.map((k) => k?.c ?? -1);
  }
  return { number: n, cols, rows, holes, jelly, frost, start, colours, goals, seed: seed ^ 0x1234567, tip: spec.tip };
}

/**
 * Level n, the same for everyone. The bot plays it a set number of times: its median is
 * par, and the limit is par plus the level's slack, never below its best run. A level that
 * comes out too short, too long or too hard to win is drawn again asking for more or less.
 */
export function buildSweetsLevel(n: number): SweetsLevel {
  const spec = sweetsSpecFor(n);
  const tutorial = n <= TUTORIAL_COUNT;
  const [low, high] = tutorial ? [5, 16] : PAR_RANGE;
  let scale = 1;
  let nearest: SweetsLevel | null = null;
  let nearestGap = Infinity;
  for (let attempt = 0; attempt < TRIES || !nearest; attempt++) {
    const level: SweetsLevel = { ...draft(n, spec, n * 100003 + attempt * 7717, scale), par: 0, limit: BOT_CAP, winning: [], difficulty: 'Tutorial' };
    const runs: [number, number][][] = [];
    for (let k = 0; k < RUNS; k++) {
      const r = botRun(SweetsGame.level(level), n * 31 + k, BOT_CAP);
      if (r) runs.push(r);
    }
    runs.sort((a, b) => a.length - b.length);
    const mid = runs[RUNS >> 1];
    if (!mid) {
      scale *= 0.75;
      continue;
    }
    level.winning = runs[0];
    level.par = mid.length;
    level.limit = Math.max(level.par + 2, Math.round(level.par * spec.slack));
    if (!tutorial) {
      const missed = RUNS - runs.filter((r) => r.length <= level.limit).length;
      level.score = Math.round((100 * missed) / RUNS);
      level.difficulty = rateSweets(level.score);
    }
    const gap = level.par < low ? low - level.par : Math.max(0, level.par - high);
    if (gap < nearestGap) {
      nearest = level;
      nearestGap = gap;
    }
    if (!gap) break;
    scale *= level.par < low ? 1.3 : 0.82;
  }
  return nearest!;
}
