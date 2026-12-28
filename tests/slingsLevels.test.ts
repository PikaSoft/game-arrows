import { describe, expect, test } from 'vitest';
import { BOOM_INTRO, DASH_INTRO, SPARE, slingsSpecFor, slingsStars, SPLIT_INTRO, TUTORIAL_COUNT } from '../src/games/slings/core/difficulty';
import { buildSlingsLevel } from '../src/games/slings/core/levels';
import { SlingsSim } from '../src/games/slings/core/sim';
import { playSlings } from '../src/games/slings/core/solver';

// Levels take a second or two to build, so this covers the tutorials, each new chick and a
// spread of generated levels.
const LEVELS = [1, 2, 3, 4, SPLIT_INTRO, DASH_INTRO, BOOM_INTRO, 17, 26, 45, 151];

describe('levels', () => {
  test.each(LEVELS)('level %i stands still and can be won with three stars', (n) => {
    const l = buildSlingsLevel(n);
    expect(l.number).toBe(n);
    expect(l.tip).toBe(slingsSpecFor(n).tip);
    expect(l.difficulty === 'Tutorial').toBe(n <= TUTORIAL_COUNT);
    expect(l.chicks).toHaveLength(l.solution.length + SPARE);
    expect(new SlingsSim(l, l.chicks).steady).toBe(true);
    const end = playSlings(l, l.chicks, l.solution);
    expect(end.phase).toBe('won');
    expect(slingsStars(end.thrown, l.solution.length)).toBe(3);
  }, 30000);

  test('the same number always builds the same level', () => {
    for (const n of [3, 9, 20]) expect(buildSlingsLevel(n)).toEqual(buildSlingsLevel(n));
  }, 30000);
});
