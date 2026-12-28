import { describe, expect, test } from 'vitest';
import { BIG_INTRO, BOMB_INTRO, pinsSpecFor, pinsStars, TUTORIAL_COUNT } from '../src/games/pins/core/difficulty';
import { buildPinsLevel, totalOf } from '../src/games/pins/core/levels';
import { playPins } from '../src/games/pins/core/solver';

// Each level takes about a second to build, so this covers the tutorials, both
// introductions and a spread of later levels.
const LEVELS = [1, 2, 3, 4, 5, BOMB_INTRO, 11, BIG_INTRO, 19, 25, 38, 44, 71, 250];

describe('levels', () => {
  test.each(LEVELS)('level %i can be won with three stars', (n) => {
    const l = buildPinsLevel(n);
    expect(l.number).toBe(n);
    expect(l.total).toBe(totalOf(l));
    const end = playPins(l, l.solution, l.goal);
    expect(end.failed).toBeNull();
    expect(end.finished).toBe(true);
    expect(end.saved).toBe(l.best);
    expect(pinsStars(end.saved, l.best)).toBe(3);
    expect(l.difficulty === 'Tutorial').toBe(n <= TUTORIAL_COUNT);
    if (n > TUTORIAL_COUNT) expect(l.luck).toBeLessThanOrEqual(0.5);
    expect(l.tip).toBe(pinsSpecFor(n).tip);
    if (n === BOMB_INTRO) expect(l.items.some((i) => i.kind === 'bomb')).toBe(true);
    if (n === BIG_INTRO) expect(l.items.some((i) => i.kind === 'big')).toBe(true);
  }, 30000);

  test('the same number always builds the same level', () => {
    for (const n of [3, 9, 33]) expect(buildPinsLevel(n)).toEqual(buildPinsLevel(n));
  }, 30000);
});
