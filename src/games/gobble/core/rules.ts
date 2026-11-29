import { Rng } from '../../../shared/rng';

/**
 * The maths behind each board: what the rule is, which numbers fit it, and how to say why
 * a number doesn't. No drawing or timing here.
 */

export type RuleKind = 'even' | 'odd' | 'multiple' | 'factor' | 'prime' | 'greater' | 'less' | 'between' | 'equals';

export interface Rule {
  kind: RuleKind;
  /** The number the rule is about: "multiples of a", "factors of a", "greater than a", "equals a". */
  a: number;
  /** Upper end for "between a and b". */
  b: number;
  /** For "equals": which signs the cells use. */
  ops: '+' | '-' | '+-';
  /** Shown above the board. */
  text: string;
}

/** One square on the board: what it shows and what it's worth. */
export interface Cell {
  label: string;
  value: number;
}

/** A board's rule and the range its plain numbers are drawn from. */
export interface BoardSpec {
  board: number;
  rule: Rule;
  lo: number;
  hi: number;
}

export const COLS = 6;
export const ROWS = 5;
export const CELLS = COLS * ROWS;
/** Every board has at least this many numbers to eat. */
export const MIN_MATCHES = 6;
/** Share of the board that fits the rule. */
export const MIN_SHARE = 0.35;
export const MAX_SHARE = 0.55;

export function isPrime(n: number): boolean {
  if (n < 2 || !Number.isInteger(n)) return false;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
  return true;
}

export function factorsOf(n: number): number[] {
  const out: number[] = [];
  for (let d = 1; d <= n; d++) if (n % d === 0) out.push(d);
  return out;
}

/** Smallest factor above 1, for saying why a number isn't prime. */
function smallestFactor(n: number): number {
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return d;
  return n;
}

export function matches(rule: Rule, value: number): boolean {
  switch (rule.kind) {
    case 'even':
      return value % 2 === 0;
    case 'odd':
      return Math.abs(value % 2) === 1;
    case 'multiple':
      return value > 0 && value % rule.a === 0;
    case 'factor':
      return value > 0 && rule.a % value === 0;
    case 'prime':
      return isPrime(value);
    case 'greater':
      return value > rule.a;
    case 'less':
      return value < rule.a;
    case 'between':
      return value > rule.a && value < rule.b;
    case 'equals':
      return value === rule.a;
  }
}

/** One sentence on why eating this cell was a mistake. */
export function explainMiss(rule: Rule, cell: Cell): string {
  const n = cell.value;
  switch (rule.kind) {
    case 'even':
      return `${n} is odd, not even.`;
    case 'odd':
      return `${n} is even, not odd.`;
    case 'multiple':
      return `${n} is not a multiple of ${rule.a}: ${rule.a} doesn't go into it evenly.`;
    case 'factor':
      return `${n} is not a factor of ${rule.a}: it doesn't go into ${rule.a} evenly.`;
    case 'prime':
      if (n < 2) return `${n} is not a prime number. Primes start at 2.`;
      return `${n} is not prime: ${smallestFactor(n)} x ${n / smallestFactor(n)} = ${n}.`;
    case 'greater':
      return `${n} is not greater than ${rule.a}.`;
    case 'less':
      return `${n} is not less than ${rule.a}.`;
    case 'between':
      return `${n} is not between ${rule.a} and ${rule.b}.`;
    case 'equals':
      return `${cell.label} makes ${n}, not ${rule.a}.`;
  }
}

/** Value of an expression label like "7+5" or "15-3" (or a plain number). */
export function evalLabel(label: string): number {
  const m = /^(\d+)([+-])(\d+)$/.exec(label);
  if (!m) return Number(label);
  return m[2] === '+' ? Number(m[1]) + Number(m[3]) : Number(m[1]) - Number(m[3]);
}

/** Rule kinds in the order they first appear, one new one per board for boards 1 to 9. */
const INTRO: RuleKind[] = ['even', 'multiple', 'equals', 'greater', 'multiple', 'factor', 'prime', 'equals', 'between'];

/** How far the ramp has got: 0 on board 1, 1 by board 25 and after. */
const ramp = (board: number) => Math.min(1, (board - 1) / 24);

const FACTOR_TARGETS = [12, 16, 18, 20, 24, 30, 36, 40, 42, 48, 54, 56, 60, 64, 72, 80, 84, 90, 96, 100];

/** The rule for board `board`, drawn with `rng`. */
export function specFor(board: number, rng: Rng): BoardSpec {
  const r = ramp(board);
  let kind: RuleKind;
  if (board <= INTRO.length) kind = INTRO[board - 1];
  else {
    const pool: RuleKind[] = ['even', 'odd', 'multiple', 'multiple', 'multiple', 'factor', 'factor', 'prime', 'greater', 'less', 'between', 'equals', 'equals', 'equals'];
    kind = rng.pick(pool);
  }
  if (kind === 'even' && board > 1 && rng.next() < 0.5) kind = 'odd';
  if (kind === 'greater' && board > 4 && rng.next() < 0.5) kind = 'less';
  // Plain numbers run up to 30 at first and up to 99 by board 25.
  const hi = Math.round(30 + 69 * r);
  const rule: Rule = { kind, a: 0, b: 0, ops: '+', text: '' };
  switch (kind) {
    case 'even':
      rule.text = 'Even numbers';
      break;
    case 'odd':
      rule.text = 'Odd numbers';
      break;
    case 'multiple': {
      const top = board === 2 ? 3 : Math.round(5 + 7 * r);
      rule.a = board === 2 ? rng.pick([2, 3]) : rng.int(2, Math.max(3, top));
      rule.text = `Multiples of ${rule.a}`;
      break;
    }
    case 'factor': {
      const reach = Math.max(3, Math.round(FACTOR_TARGETS.length * (0.3 + 0.7 * r)));
      rule.a = rng.pick(FACTOR_TARGETS.slice(0, reach));
      rule.text = `Factors of ${rule.a}`;
      break;
    }
    case 'prime':
      rule.text = 'Prime numbers';
      break;
    case 'greater':
    case 'less': {
      rule.a = rng.int(Math.round(hi * 0.35), Math.round(hi * 0.65));
      rule.text = `${kind === 'greater' ? 'Greater' : 'Less'} than ${rule.a}`;
      break;
    }
    case 'between': {
      const width = rng.int(Math.max(6, Math.round(hi * 0.2)), Math.max(8, Math.round(hi * 0.4)));
      rule.a = rng.int(1, hi - width - 1);
      rule.b = rule.a + width;
      rule.text = `Between ${rule.a} and ${rule.b}`;
      break;
    }
    case 'equals': {
      rule.a = rng.int(Math.round(6 + 6 * r), Math.round(12 + 18 * r));
      rule.ops = board <= 3 ? '+' : board <= 8 ? '-' : rng.pick(['+', '-', '+-', '+-'] as const);
      if (board === 3) rule.ops = '+';
      rule.text = `Equals ${rule.a}`;
      break;
    }
  }
  return { board, rule, lo: 1, hi };
}

/** An expression for "equals" boards that makes `value`, using one of the rule's signs. */
function expression(value: number, ops: Rule['ops'], rng: Rng): string {
  const op = ops === '+-' ? (rng.next() < 0.5 ? '+' : '-') : ops;
  if (op === '+' && value >= 2) {
    const x = rng.int(1, value - 1);
    return `${x}+${value - x}`;
  }
  const y = rng.int(1, Math.max(2, Math.min(20, value + 5)));
  return `${value + y}-${y}`;
}

/** Numbers in the spec's range that do (or don't) fit its rule. */
export function pool(spec: BoardSpec, fit: boolean): number[] {
  const { rule } = spec;
  const out: number[] = [];
  const lo = spec.lo;
  let hi = spec.hi;
  if (rule.kind === 'factor') hi = Math.max(rule.a + 6, 24);
  for (let n = lo; n <= hi; n++) if (matches(rule, n) === fit) out.push(n);
  return out;
}

/** A new square for this board: one that fits the rule, or one that doesn't. */
export function makeCell(spec: BoardSpec, fit: boolean, rng: Rng): Cell {
  const { rule } = spec;
  if (rule.kind === 'equals') {
    // Misses are close to the target, so they have to be worked out, not guessed.
    let value = rule.a;
    if (!fit) {
      const off = rng.int(1, 3) * (rng.next() < 0.5 ? -1 : 1);
      value = Math.max(1, rule.a + off);
      if (value === rule.a) value = rule.a + 1;
    }
    return { label: expression(value, rule.ops, rng), value };
  }
  const list = pool(spec, fit);
  const value = rng.pick(list);
  return { label: String(value), value };
}

/**
 * A full board: between 35% and 55% of the squares fit the rule (never fewer than
 * MIN_MATCHES). Labels don't repeat while there are enough different ones to go round.
 */
export function buildBoard(spec: BoardSpec, rng: Rng): Cell[] {
  const want = Math.max(MIN_MATCHES, rng.int(Math.ceil(CELLS * MIN_SHARE), Math.floor(CELLS * MAX_SHARE)));
  const fits: boolean[] = Array.from({ length: CELLS }, (_, i) => i < want);
  rng.shuffle(fits);
  const used = new Set<string>();
  return fits.map((fit) => {
    let cell = makeCell(spec, fit, rng);
    for (let tries = 0; tries < 12 && used.has(cell.label); tries++) cell = makeCell(spec, fit, rng);
    used.add(cell.label);
    return cell;
  });
}
