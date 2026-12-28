import { describe, expect, test } from 'vitest';
import { CandySim } from '../src/games/hole/candy/sim';
import { playOut } from './holeCandyKit';

// Slow, so shared with holeCandyWorlds1.test.ts: test files run side by side.
describe('playing through the later worlds', () => {
  for (const n of [16, 18, 19, 20, 21, 33, 82]) {
    test(`plate ${n} can be cleared to the last piece`, () => {
      const s = new CandySim(n);
      s.autoFinish = false;
      expect(playOut(s, 600), s.plate.name).toBeLessThan(600);
      expect(s.size).toBe(s.sizes);
      expect(s.eatenCount).toBe(s.bodies.length);
    }, 120_000);
  }
});
