import { describe, expect, test } from 'vitest';
import { SteadyPoint } from '../src/games/bubbles/game/steady';

/** Drag from one x to another at an even speed. Returns the points given back. */
function drag(s: SteadyPoint, from: number, to: number, t0: number, ms: number): number[] {
  const steps = Math.round(ms / 10);
  return Array.from({ length: steps }, (_, i) => s.move(from + ((to - from) * (i + 1)) / steps, 100, t0 + (i + 1) * 10)[0]);
}

describe('steady aim', () => {
  test('follows a moving finger exactly', () => {
    const s = new SteadyPoint(0, 100, 0);
    expect(drag(s, 0, 100, 0, 200).pop()).toBe(100);
  });

  test('a shift on lifting after a pause changes nothing', () => {
    const s = new SteadyPoint(0, 100, 0);
    drag(s, 0, 100, 0, 200);
    expect(s.move(106, 107, 900)).toEqual([100, 100]);
    expect(s.release(905)).toEqual([100, 100]);
    // Even one big enough to let go of the lock.
    const b = new SteadyPoint(50, 100, 0);
    b.move(59, 107, 600);
    expect(b.release(605)).toEqual([50, 100]);
  });

  test('a shift on lifting straight after moving is left out', () => {
    const s = new SteadyPoint(0, 100, 0);
    drag(s, 0, 100, 0, 200);
    s.move(105, 104, 295);
    expect(s.release(300)).toEqual([100, 100]);
  });

  test('wobbles while paused are ignored', () => {
    const s = new SteadyPoint(50, 100, 0);
    for (let t = 300; t < 1500; t += 20) expect(s.move(50 + 6 * Math.sin(t), 100 + 6 * Math.cos(t), t)).toEqual([50, 100]);
  });

  test('moving on starts without a jump, never goes back, and catches up', () => {
    const s = new SteadyPoint(0, 100, 0);
    const xs = drag(s, 0, 100, 1000, 500);
    let last = 0;
    for (const x of xs) {
      expect(x).toBeGreaterThanOrEqual(last);
      expect(x - last).toBeLessThan(3);
      last = x;
    }
    expect(last).toBe(100);
    expect(xs[24]).toBeCloseTo(50, 5);
  });

  test('a quick flick and a quick tap go where they point', () => {
    const s = new SteadyPoint(0, 100, 0);
    drag(s, 0, 100, 0, 100);
    expect(s.release(102)).toEqual([100, 100]);
    expect(new SteadyPoint(30, 40, 0).release(50)).toEqual([30, 40]);
  });
});
