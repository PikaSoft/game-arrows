import { describe, expect, test } from 'vitest';
import { Board, COLS } from '../src/games/bubbles/core/board';
import { bubblesSpecFor, rateBubbles, TUTORIAL_COUNT } from '../src/games/bubbles/core/difficulty';
import { BubblesGame } from '../src/games/bubbles/core/game';
import { buildBubblesLevel } from '../src/games/bubbles/core/levels';
import { DUCK, STONE } from '../src/games/bubbles/core/types';

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

describe('levels', () => {
  // Shared by the tests below: building is the slow part.
  const built = range(60).map((i) => buildBubblesLevel(i + 1));

  test('levels 1 to 60 start with nothing loose and nothing that can never leave', () => {
    for (const l of built) {
      const b = new Board(l.start.slice());
      expect(b.loose(), `level ${l.number}`).toHaveLength(0);
      expect(l.start.slice(0, COLS).some((k) => k === STONE || k === DUCK)).toBe(false);
      expect(b.count(DUCK) > 0, `level ${l.number}`).toBe(l.goal === 'ducks');
      expect(l.target > 0).toBe(l.goal === 'score');
      expect(l.par).toBeLessThan(l.limit);
      expect(l.difficulty).toBe(l.number <= TUTORIAL_COUNT ? 'Tutorial' : rateBubbles(l.score!));
    }
  });

  test('the recorded run wins every level within its limit', () => {
    for (const l of built) {
      const g = BubblesGame.level(l);
      for (const s of l.winning) {
        if (s.swap) expect(g.swap()).toBe(true);
        expect(g.shoot(s.aim), `level ${l.number}`).not.toBeNull();
      }
      expect(g.won, `level ${l.number}`).toBe(true);
      expect(g.shots).toBeLessThanOrEqual(l.limit);
    }
  });

  test('the same level comes out every time', () => {
    for (const n of [1, 4, 8, 19, 37, 60]) expect(buildBubblesLevel(n)).toEqual(built[n - 1]);
  });

  test('later levels bring in every goal, stones, bombs and rainbows', () => {
    const specs = range(60).map((i) => bubblesSpecFor(i + 7));
    for (const k of ['clear', 'ducks', 'score'] as const) expect(specs.some((s) => s.goal === k)).toBe(true);
    for (const f of ['bomb', 'wild'] as const) expect(specs.some((s) => s.specials[f])).toBe(true);
    expect(built.slice(TUTORIAL_COUNT).some((l) => l.start.includes(STONE))).toBe(true);
  });
});
