import { beforeEach, describe, expect, test } from 'vitest';
import { Board } from '../src/games/sweets/core/board';
import { bestSwap } from '../src/games/sweets/core/bot';
import { ENDLESS_JOINS, endlessColours, SweetsGame } from '../src/games/sweets/core/game';
import { clear, settlePlan, swapPlan } from '../src/games/sweets/core/specials';
import { ARMED, BOMB, COL, Goals, PLAIN, ROW, SweetsLevel, WRAP } from '../src/games/sweets/core/types';
import { loadSweets, recordEndless, recordSweetsClear, resetSweets, SWEETS_KEY } from '../src/games/sweets/game/storage';
import { Rng } from '../src/shared/rng';

/**
 * A board from rows of text: a to g are candies, # a missing square, * and % one and two
 * layers of frosting, . empty.
 */
function board(rows: string[], jelly: Record<number, number> = {}): Board {
  const s = rows.join('');
  const b = new Board(
    rows[0].length,
    rows.length,
    [...s].map((ch) => ch === '#'),
    [...s].map((_, i) => jelly[i] ?? 0),
    [...s].map((ch) => (ch === '*' ? 1 : ch === '%' ? 2 : 0)),
    [...s].map((ch) => 'abcdefg'.indexOf(ch)),
  );
  return b;
}
const text = (b: Board) => {
  const s = b.cells.map((k, i) => (b.holes[i] ? '#' : b.frost[i] ? '*%'[b.frost[i] - 1] : !k ? '.' : k.c < 0 ? '@' : 'abcdefg'[k.c]));
  return Array.from({ length: b.rows }, (_, y) => s.slice(y * b.cols, (y + 1) * b.cols).join(''));
};
const power = (b: Board, i: number, s: number) => (b.cells[i] = { ...b.cells[i]!, s, c: s === BOMB ? -1 : b.cells[i]!.c });
/** Swap a and t, clear once, and say which squares lost their candy. */
function swapOnce(b: Board, a: number, t: number) {
  const ids = new Map<number, number>();
  b.exchange(a, t);
  b.cells.forEach((k, i) => k && ids.set(k.id, i));
  const r = clear(b, swapPlan(b, a, t)!);
  return { ...r, gone: r.candies.map((k) => ids.get(k.id)!).sort((x, y) => x - y) };
}
/** No two neighbours alike in lines: a filler that never matches. */
const filler = (cols: number, rows: number) => Array.from({ length: rows }, (_, y) => Array.from({ length: cols }, (_, x) => 'abcdefg'[(x + y * 3) % 7]).join(''));
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

const level = (rows: string[], goals: Goals, extra: Partial<SweetsLevel> = {}): SweetsLevel => {
  const b = board(rows);
  return {
    number: 1, cols: b.cols, rows: b.rows, holes: b.holes, jelly: b.jelly, frost: b.frost,
    start: b.cells.map((k) => k?.c ?? -1), colours: [0, 1, 2, 3, 4], goals, seed: 7, par: 4, limit: 8, winning: [], difficulty: 'Easy', ...extra,
  };
};

describe('matching', () => {
  test('a swap is legal only if it lines something up, between neighbours', () => {
    const b = board(['abac', 'babd', 'cdcd']);
    expect(b.legal(1, 5)).toBe(true); // a a a in row 1, b b b in row 2
    expect(b.legal(0, 1)).toBe(false);
    expect(b.legal(0, 2)).toBe(false);
    expect(b.legal(3, 4)).toBe(false); // the end of one row and the start of the next
    expect(text(b)).toEqual(['abac', 'babd', 'cdcd']);
  });

  test('missing squares and frosting break a line', () => {
    expect(board(['aa#a']).groups()).toHaveLength(0);
    expect(board(['aa*a']).groups()).toHaveLength(0);
    expect(board(['aaab']).groups()).toHaveLength(1);
  });

  test('the shape of a line decides what it makes, and where', () => {
    const make = (rows: string[], prefer: number[] = []) => board(rows).groups(prefer).map((g) => [g.make, g.at]);
    expect(make(['aaab'])).toEqual([[PLAIN, 1]]);
    expect(make(['aaaab'], [1])).toEqual([[COL, 1]]);
    expect(make(['a', 'a', 'a', 'a'], [2])).toEqual([[ROW, 2]]);
    expect(make(['aaaaa'], [2])).toEqual([[BOMB, 2]]);
    expect(make(['aaa', 'abc', 'acb'])).toEqual([[WRAP, 0]]); // L
    expect(make(['aaa', 'bac', 'cab'])).toEqual([[WRAP, 1]]); // T
  });
});

describe('specials', () => {
  test('a matched striped candy clears its row or column and sets others off', () => {
    const b = board(filler(5, 5));
    power(b, 12, ROW);
    power(b, 14, COL);
    const r = clear(b, { groups: [], hits: [12], spent: [], arm: [], blasts: [], at: 12 });
    expect(r.hits.sort((x, y) => x - y)).toEqual([4, 9, 10, 11, 12, 13, 14, 19, 24]);
    expect(r.blasts.map((k) => k.kind)).toEqual(['row', 'col']);
  });

  test('a wrapped candy goes off twice', () => {
    const b = board(filler(5, 5));
    power(b, 12, WRAP);
    const r = clear(b, { groups: [], hits: [12], spent: [], arm: [], blasts: [], at: 12 });
    expect(r.hits).toHaveLength(9);
    expect(r.candies).toHaveLength(8);
    expect(b.cells[12]!.s).toBe(ARMED);
    b.fall(() => 6);
    const plan = settlePlan(b)!;
    const at = b.cells.findIndex((k) => k?.s === ARMED);
    expect(plan.hits).toEqual([at]);
    expect(at).toBe(17); // it dropped one square, into the gap below
    clear(b, plan);
    expect(b.cells.some((k) => k?.s === ARMED)).toBe(false);
  });

  test('a colour bomb clears the colour it is swapped with', () => {
    const b = board(filler(5, 5));
    power(b, 12, BOMB);
    const c = b.cells[13]!.c;
    const all = b.cells.filter((k) => k!.c === c).length;
    const r = swapOnce(b, 12, 13);
    expect(r.candies).toHaveLength(all + 1);
    expect(b.cells.some((k) => k?.c === c)).toBe(false);
  });

  test('a bomb caught in a blast clears the commonest colour', () => {
    const b = board(['abcab', 'cddcd', 'baddb']);
    power(b, 0, BOMB);
    clear(b, { groups: [], hits: [0], spent: [], arm: [], blasts: [], at: 0 });
    expect(b.cells.some((k) => k?.c === 3)).toBe(false);
  });

  test('two striped clear a row and a column', () => {
    const b = board(filler(5, 5));
    power(b, 11, ROW);
    power(b, 12, ROW);
    expect(swapOnce(b, 11, 12).gone).toEqual([2, 7, 10, 11, 12, 13, 14, 17, 22]);
  });

  test('striped with wrapped clears three rows and three columns', () => {
    const b = board(filler(5, 5));
    power(b, 11, ROW);
    power(b, 12, WRAP);
    expect(swapOnce(b, 11, 12).gone).toEqual(range(25).filter((i) => ![0, 4, 20, 24].includes(i)));
  });

  test('two wrapped clear 5x5, then each goes off again', () => {
    const b = board(filler(7, 7));
    power(b, 23, WRAP);
    power(b, 24, WRAP);
    const r = swapOnce(b, 23, 24);
    expect(r.gone).toHaveLength(23);
    expect(b.cells.filter((k) => k?.s === ARMED)).toHaveLength(2);
  });

  test('a bomb with a striped or wrapped candy turns the whole colour into it', () => {
    for (const s of [ROW, WRAP]) {
      const b = board(filler(7, 7));
      power(b, 24, BOMB);
      power(b, 25, s);
      const n = b.cells.filter((k) => k!.c === b.cells[25]!.c).length;
      const r = swapOnce(b, 24, 25);
      expect(r.blasts).toHaveLength(n + 1);
    }
  });

  test('two bombs clear the board', () => {
    const b = board(filler(5, 5));
    power(b, 11, BOMB);
    power(b, 12, BOMB);
    expect(swapOnce(b, 11, 12).gone).toEqual(range(25));
  });
});

describe('jelly, frosting and falling', () => {
  test('jelly loses one coat a step, frosting breaks beside a line or in a blast', () => {
    const b = board(['aaab', '%bc*', 'cd*d'], { 0: 2, 1: 1, 3: 1 });
    const r = clear(b, settlePlan(b)!);
    expect(b.jelly.slice(0, 4)).toEqual([1, 0, 0, 1]);
    expect(r.jelly).toBe(2);
    expect([b.frost[4], b.frost[7], b.frost[10]]).toEqual([1, 1, 1]); // only the one touching the line
    const c = board(['ab*b', 'cdcd']);
    power(c, 0, ROW);
    clear(c, { groups: [], hits: [0], spent: [], arm: [], blasts: [], at: 0 });
    expect(c.frost[2]).toBe(0);
  });

  test('candies drop past missing squares but not past frosting', () => {
    const b = board(['ab', '#.', '.*', 'c.']);
    const from = b.fall(() => 6);
    expect(text(b)).toEqual(['gg', '#b', 'a*', 'c.']);
    expect([...from.values()]).toEqual([-1, -1]);
    b.frost[5] = 0;
    b.fall(() => 5);
    expect(text(b)).toEqual(['gf', '#f', 'ag', 'cb']);
  });

  test('shuffling keeps powers, leaves no line and always leaves a swap', () => {
    for (let s = 1; s <= 40; s++) {
      const b = board(['abcab', 'cabca', 'bcabc', 'abcab', 'cab*a']);
      power(b, 7, WRAP);
      expect(b.shuffle(new Rng(s), [0, 1, 2])).toBe(true);
      expect(b.groups()).toHaveLength(0);
      expect(b.legalMoves().length).toBeGreaterThan(0);
      expect(b.cells.filter((k) => k?.s === WRAP)).toHaveLength(1);
      expect(b.cells[22 + 1]).toBeNull();
    }
    // Two candies can never line up: it says so and leaves them alone.
    const tiny = board(['ab']);
    expect(tiny.shuffle(new Rng(1), [0, 1])).toBe(false);
    expect(text(tiny)).toEqual(['ab']);
  });
});

describe('a game', () => {
  const rows = ['abacd', 'dadbc', 'cbcda', 'abdab', 'bcacd'];

  test('a bad swap costs nothing; a good one plays out to a full board at rest', () => {
    const g = SweetsGame.level(level(rows, { score: 1e6 }));
    expect(g.swap(3, 4)).toBeNull();
    expect(g.moves).toBe(0);
    const steps = g.swap(1, 6)!;
    expect(steps[0].kind).toBe('swap');
    expect(steps[1].kind).toBe('clear');
    expect(g.moves).toBe(1);
    expect(g.board.cells.every((k) => k)).toBe(true);
    expect(g.board.groups()).toHaveLength(0);
    expect(steps[steps.length - 1].after.cells).toEqual(g.board.cells);
    const points = steps.reduce((s, k) => s + (k.kind === 'clear' ? k.points : 0), 0);
    expect(g.score).toBe(points);
  });

  test('winning and running out of moves both end it', () => {
    const won = SweetsGame.level(level(rows, { collect: [{ c: 0, n: 3 }] }));
    won.swap(1, 6);
    expect(won.won && won.over).toBe(true);
    expect(won.stars()).toBe(3);
    const lost = SweetsGame.level(level(rows, { score: 1e6 }, { limit: 1 }));
    lost.swap(1, 6);
    expect(lost.won).toBe(false);
    expect(lost.over).toBe(true);
    expect(lost.swap(...lost.board.legalMoves()[0])).toBeNull();
  });

  test('stars follow par and hints', () => {
    const g = SweetsGame.level(level(rows, { score: 1 }));
    const at = (moves: number, hints = 3) => ((g.moves = moves), (g.hints = hints), g.stars());
    expect([at(4), at(5), at(6), at(4, 2), at(4, 0)]).toEqual([3, 2, 1, 2, 1]);
  });
});

describe('endless', () => {
  test('colours join as the score climbs', () => {
    expect([0, ENDLESS_JOINS[0], ENDLESS_JOINS[1]].map(endlessColours)).toEqual([5, 6, 7]);
  });

  test('it ends only when no swap is left', () => {
    const g = SweetsGame.endless(3);
    const rng = new Rng(3);
    while (!g.over && g.moves < 3000) {
      expect(g.board.legalMoves().length).toBeGreaterThan(0);
      g.swap(...rng.pick(g.board.legalMoves()));
    }
    expect(g.stuck).toBe(true);
    expect(g.board.legalMoves()).toHaveLength(0);
    expect(g.won).toBe(false);
  });

  test('a saved game carries on exactly as it would have', () => {
    const g = SweetsGame.endless(11);
    for (let k = 0; k < 12; k++) g.swap(...bestSwap(g)!);
    const h = SweetsGame.endless(999, JSON.parse(JSON.stringify(g.save())));
    for (let k = 0; k < 12; k++) {
      const m = bestSwap(g)!;
      g.swap(...m);
      h.swap(...m);
    }
    expect(text(h.board)).toEqual(text(g.board));
    expect(h.score).toBe(g.score);
  });
});

describe('storage', () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
  });

  test('clears keep the best of each and unlock the next level', () => {
    const p = loadSweets();
    recordSweetsClear(p, 1, 2, 9);
    expect(recordSweetsClear(p, 1, 1, 7).newBest).toBe(true);
    expect(loadSweets()).toMatchObject({ unlocked: 2, current: 2, levels: { 1: { stars: 2, bestMoves: 7 } } });
    resetSweets(p);
    expect(loadSweets()).toEqual({ unlocked: 1, current: 1, levels: {}, best: 0, endless: null });
  });

  test('the endless board and best score come back; damaged ones are dropped', () => {
    const p = loadSweets();
    const g = SweetsGame.endless(5);
    g.swap(...bestSwap(g)!);
    expect(recordEndless(p, g.save(), g.score)).toBe(true);
    expect(loadSweets().endless).toEqual(g.save());
    expect(recordEndless(p, null, 0)).toBe(false);
    expect(loadSweets()).toMatchObject({ best: g.score, endless: null });
    localStorage.setItem(SWEETS_KEY, JSON.stringify({ endless: { cells: [null], score: 1, moves: 1, seed: 1 } }));
    expect(loadSweets().endless).toBeNull();
    localStorage.setItem(SWEETS_KEY, 'nonsense');
    expect(loadSweets().unlocked).toBe(1);
  });
});
