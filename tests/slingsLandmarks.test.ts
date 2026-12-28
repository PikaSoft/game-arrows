import { describe, expect, test } from 'vitest';
import { SPARE, slingsSpecFor, slingsStars } from '../src/games/slings/core/difficulty';
import { LANDMARKS } from '../src/games/slings/core/forts';
import { buildSlingsLevel } from '../src/games/slings/core/levels';
import { SlingsSim } from '../src/games/slings/core/sim';
import { playSlings } from '../src/games/slings/core/solver';

// Every hand-built fort, and a few on their second and third visits. In a file of its own so
// that it runs beside the other levels.
const VISITS = [...LANDMARKS.keys()].map((i) => (i + 1) * 10).concat([130, 190, 250]);

describe('landmarks', () => {
  test.each(VISITS)('level %i stands still and can be won with three stars', (n) => {
    const l = buildSlingsLevel(n);
    expect(l.number).toBe(n);
    expect(l.tip).toBe(slingsSpecFor(n).tip);
    expect(l.name).toBe(LANDMARKS[(n / 10 - 1) % LANDMARKS.length].name);
    expect(l.chicks).toHaveLength(l.solution.length + SPARE);
    expect(new SlingsSim(l, l.chicks).steady).toBe(true);
    const end = playSlings(l, l.chicks, l.solution);
    expect(end.phase).toBe('won');
    expect(slingsStars(end.thrown, l.solution.length)).toBe(3);
  }, 30000);
});
