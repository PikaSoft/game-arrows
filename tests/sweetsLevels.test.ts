import { describe, expect, test } from 'vitest';
import { rateSweets, sweetsSpecFor, TUTORIAL_COUNT } from '../src/games/sweets/core/difficulty';
import { SweetsGame } from '../src/games/sweets/core/game';
import { buildSweetsLevel, shapeOk } from '../src/games/sweets/core/levels';
import { BOMB, COL, ROW, WRAP } from '../src/games/sweets/core/types';

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

describe('levels', () => {
  // Shared by the tests below: building is the slow part.
  const built = range(60).map((i) => buildSweetsLevel(i + 1));

  test('levels 1 to 60 start at rest with a swap ready, on boards with no dead squares', () => {
    for (const l of built) {
      const b = SweetsGame.level(l).board;
      expect(b.groups(), `level ${l.number}`).toHaveLength(0);
      expect(b.legalMoves().length).toBeGreaterThan(0);
      expect(shapeOk(l.cols, l.rows, l.holes)).toBe(true);
      l.holes.forEach((h, i) => {
        if (h) expect(l.start[i] < 0 && !l.frost[i] && !l.jelly[i]).toBe(true);
        if (l.frost[i]) expect(i).toBeGreaterThanOrEqual(l.cols * 3);
      });
      expect(l.difficulty).toBe(l.number <= TUTORIAL_COUNT ? 'Tutorial' : rateSweets(l.score!));
      expect(l.par).toBeLessThan(l.limit);
    }
  });

  test('the recorded run wins every level within its limit', () => {
    for (const l of built) {
      const g = SweetsGame.level(l);
      expect(g.won).toBe(false);
      for (const [a, b] of l.winning) expect(g.swap(a, b), `level ${l.number}`).not.toBeNull();
      expect(g.won, `level ${l.number}`).toBe(true);
      expect(g.moves).toBeLessThanOrEqual(l.limit);
    }
  });

  test('the same level comes out every time', () => {
    for (const n of [1, 3, 8, 19, 33, 47, 60]) expect(buildSweetsLevel(n)).toEqual(built[n - 1]);
  });

  test('the second and third tutorials can make what their tips describe', () => {
    const makes = (n: number) => {
      const b = SweetsGame.level(built[n - 1]).board;
      return b.legalMoves().flatMap(([i, j]) => {
        const c = b.clone();
        c.exchange(i, j);
        return c.groups([j, i]).map((g) => g.make);
      });
    };
    expect(makes(2).some((m) => m === ROW || m === COL)).toBe(true);
    expect(makes(3)).toContain(WRAP);
    expect(makes(3)).toContain(BOMB);
  });

  test('later levels bring in every kind of goal and cut-out boards', () => {
    const specs = range(60).map((i) => sweetsSpecFor(i + 7));
    for (const k of ['score', 'collect', 'jelly', 'frost'] as const) expect(specs.some((s) => s.goals.includes(k))).toBe(true);
    expect(built.some((l) => l.holes.some(Boolean))).toBe(true);
    expect(specs.some((s) => s.goals.length === 2)).toBe(true);
  });
});
