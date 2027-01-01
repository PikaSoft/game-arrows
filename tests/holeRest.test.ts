import { beforeEach, describe, expect, test, vi } from 'vitest';
import { BREAK_MS, loadSitting, notePlate, notePlay, PLATES_PER_SITTING, REST_KEY, restLeft } from '../src/games/hole/game/rest';

const T = 1_800_000_000_000;
const MIN = 60_000;

describe('Hungry Hole breaks', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  });

  /** Play on from `from` for `ms`, a frame every half second. Returns the time at the end. */
  const play = (s: ReturnType<typeof loadSitting>, from: number, ms: number) => {
    for (let t = 0; t <= ms; t += 500) notePlay(s, from + t);
    return from + ms;
  };

  test('five minutes after the third plate, then a fresh count', () => {
    expect([PLATES_PER_SITTING, BREAK_MS]).toEqual([3, 5 * MIN]);
    const s = loadSitting();
    let t = T;
    for (let i = 0; i < 3; i++) {
      expect(restLeft(s, t)).toBe(0);
      // Long plates: playing for more than five minutes is not a break.
      t = play(s, t, 7 * MIN);
      notePlate(s, t);
    }
    expect(restLeft(s, t)).toBe(BREAK_MS);
    expect(restLeft(s, t + 2 * MIN)).toBe(3 * MIN);
    expect(restLeft(s, t + BREAK_MS)).toBe(0);
    t = play(s, t + BREAK_MS, MIN);
    notePlate(s, t);
    expect(s.plates).toBe(1);
  });

  test('any break of five minutes clears the count, a shorter one does not', () => {
    const s = loadSitting();
    notePlate(s, T);
    notePlate(s, T + MIN);
    notePlay(s, T + 5 * MIN);
    expect(s.plates).toBe(2);
    notePlay(s, T + 10 * MIN);
    expect(s.plates).toBe(0);
  });

  test('a break carries on through a reload', () => {
    const s = loadSitting();
    for (let i = 0; i < 3; i++) notePlate(s, T + i);
    expect(restLeft(loadSitting(), T + 2 + MIN)).toBe(4 * MIN);
  });

  test('a clock put back never locks the game for longer than one break', () => {
    const s = loadSitting();
    for (let i = 0; i < 3; i++) notePlate(s, T);
    expect(restLeft(s, T - 600 * MIN)).toBe(BREAK_MS);
    expect(restLeft(s, T - 595 * MIN)).toBe(0);
  });

  test('survives bad data', () => {
    for (const bad of ['{bad', 'null', '{"plates":"x","last":null}', '{"plates":-3}']) {
      localStorage.setItem(REST_KEY, bad);
      expect(restLeft(loadSitting(), T)).toBe(0);
    }
  });
});
