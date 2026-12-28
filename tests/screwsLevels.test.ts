import { describe, expect, test } from 'vitest';
import { screwsSpecFor, TUTORIAL_COUNT } from '../src/games/screws/core/difficulty';
import { buildScrewsLevel } from '../src/games/screws/core/levels';
import { ScrewsSim } from '../src/games/screws/core/sim';
import { playScrews } from '../src/games/screws/core/solver';

// Each level takes about a second to build, so this covers the tutorials and a spread
// of later levels.
const LEVELS = [1, 2, 3, 4, 5, 8, 12, 17, 23, 30, 36, 44, 71, 250];

describe('levels', () => {
  test.each(LEVELS)('level %i is cleared by its solution in par moves', (n) => {
    const l = buildScrewsLevel(n);
    expect(l.number).toBe(n);
    expect(l.solution.length).toBe(l.par);
    expect(playScrews(l, l.solution).won).toBe(true);
    const start = new ScrewsSim(l);
    expect(start.asleep).toBe(true);
    expect(start.plates.every((p) => p.pins.length >= 2)).toBe(true);
    expect(l.difficulty === 'Tutorial').toBe(n <= TUTORIAL_COUNT);
    expect(l.tip).toBe(screwsSpecFor(n).tip);
  }, 30000);

  test('the same number always builds the same level', () => {
    for (const n of [3, 9, 33]) expect(buildScrewsLevel(n)).toEqual(buildScrewsLevel(n));
  }, 30000);
});
