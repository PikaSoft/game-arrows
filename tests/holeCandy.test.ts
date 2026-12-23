import { beforeEach, describe, expect, test, vi } from 'vitest';
import { budgetFor, buildPlate, MAX_HEIGHT, MAX_PIECES, Piece, Plate, STRUCTURES } from '../src/games/hole/candy/build';
import { CandySim, R_END, R_START, State, STEP_HZ, widthOf, widthText } from '../src/games/hole/candy/sim';
import { CANDY_KEY, loadCandy, resetCandy, saveCandy } from '../src/games/hole/game/storage';

const cube = (x: number, y: number, z: number, h = 0.4): Piece => ({ shape: 'box', x, y, z, hx: h, hy: h, hz: h, yaw: 0, look: 0, color: '#ffffff' });
/** Far away, so the plate isn't finished off while a test looks at something else. */
const ballast = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => cube(-8 + i, -8, 0.9, 0.9 / 2)).map((p) => ({ ...p, z: p.hz }));
const plateOf = (pieces: Piece[]): Plate => ({ pieces: [...pieces, ...ballast], radius: 14, height: 8, name: 'Test' });
const run = (s: CandySim, seconds: number) => {
  for (let k = 0; k < seconds * STEP_HZ; k++) s.step();
};

/** Head for the nearest piece on or near the ground until the plate is clear. Returns seconds. */
function playOut(s: CandySim, limit: number): number {
  for (let k = 0; k < limit * STEP_HZ; k++) {
    let best = Infinity;
    for (const b of s.bodies) {
      if (b.state >= State.Falling || b.z > 1.2) continue;
      const d = Math.hypot(b.x - s.x, b.y - s.y);
      if (d < best) {
        best = d;
        s.setMove((b.x - s.x) * 2, (b.y - s.y) * 2);
      }
    }
    if (s.step().cleared) return k / STEP_HZ;
  }
  return Infinity;
}

describe('candy plates', () => {
  test('every plate stands up by itself, within its limits', () => {
    for (let n = 1; n <= 60; n++) {
      const s = new CandySim(n);
      const bad = s.bodies.filter((b) => !s.held(b));
      expect(bad.map((b) => [b.shape, b.x, b.y, b.z]), `plate ${n}: ${s.plate.name}`).toEqual([]);
      expect(s.bodies.length).toBeLessThanOrEqual(MAX_PIECES);
      expect(s.plate.height).toBeLessThanOrEqual(MAX_HEIGHT);
      for (const b of s.bodies) {
        expect(Math.hypot(b.x, b.y)).toBeLessThan(s.plate.radius - 1);
        // Everything on the bottom row fits the hole as it starts, so no plate can get stuck.
        if (b.z - b.hz < 0.02) expect(Math.hypot(b.hx, b.shape === 'box' ? b.hy : 0)).toBeLessThan(R_START);
      }
    }
  });

  test('plates get bigger, and each structure turns up on its plate', () => {
    const count = (n: number) => buildPlate(n).pieces.length;
    expect(count(5)).toBeGreaterThan(count(1) * 1.8);
    expect(count(12)).toBeGreaterThan(count(5) * 1.5);
    expect(budgetFor(500)).toBe(MAX_PIECES);
    for (const s of STRUCTURES) if (s.from > 1) expect(buildPlate(s.from).name).toBe(s.name);
    expect(buildPlate(7)).toEqual(buildPlate(7));
  });

  test('nothing moves until the hole gets there', () => {
    const s = new CandySim(9);
    run(s, 2);
    expect(s.bodies.every((b) => b.state === State.Standing)).toBe(true);
  });
});

describe('collapsing', () => {
  test('taking the bottom of a column brings the whole column down the hole', () => {
    const s = new CandySim(1, plateOf([0, 1, 2, 3, 4].map((i) => cube(0, 0, 0.4 + i * 0.8))));
    s.x = s.y = 0;
    run(s, 4);
    expect(s.bodies.slice(0, 5).every((b) => b.state === State.Gone)).toBe(true);
    expect(s.eatenCount).toBe(5);
  });

  test('a beam stays on two pillars and drops when one is eaten', () => {
    const beam: Piece = { ...cube(0, 0, 1), hx: 2.6, hz: 0.2 };
    const s = new CandySim(1, plateOf([cube(-2.4, 0, 0.4), cube(2.4, 0, 0.4), beam]));
    expect(s.held(s.bodies[2])).toBe(true);
    s.x = 2.4;
    s.y = 0;
    run(s, 1);
    expect(s.bodies[2].state).not.toBe(State.Standing);
    expect(s.bodies[0].z).toBeCloseTo(0.4, 1);
  });

  test('a block wider than the hole does not go in', () => {
    const s = new CandySim(1, plateOf([cube(0, 0, 1.5, 1.5)]));
    s.x = s.y = 0;
    run(s, 2);
    expect(s.bodies[0].state).toBe(State.Standing);
  });

  test('loose pieces come to rest on the plate, not in it', () => {
    const s = new CandySim(1, plateOf([0, 1, 2, 3, 4, 5].map((i) => cube(i * 0.3, 0, 0.4 + i * 0.8))));
    run(s, 0.1);
    for (const b of s.bodies.slice(0, 6)) (s as unknown as { loosen(b: unknown): void }).loosen(b);
    run(s, 8);
    for (const b of s.bodies.slice(0, 6)) {
      expect(b.state).toBe(State.Resting);
      expect(b.z).toBeGreaterThan(0.3);
      expect(b.z).toBeLessThan(5);
    }
  });

  test('whole plates can be eaten, and the hole ends at full width', () => {
    for (const n of [1, 3, 4, 6, 8, 15]) {
      const s = new CandySim(n);
      const t = playOut(s, 400);
      expect(t, `plate ${n}`).toBeLessThan(400);
      expect(s.eatenCount).toBe(s.bodies.length);
      expect(s.eaten).toBe(1);
      expect(s.r).toBeCloseTo(R_END, 1);
      expect(s.bodies.every((b) => Number.isFinite(b.x + b.y + b.z))).toBe(true);
    }
  }, 120_000);

  test('the same moves give the same result', () => {
    const go = () => {
      const s = new CandySim(2);
      playOut(s, 6);
      return JSON.stringify(s.bodies.map((b) => [b.x, b.y, b.z, b.state]));
    };
    expect(go()).toBe(go());
  });
});

describe('size', () => {
  test('each plate starts at the width the last one ended on', () => {
    expect(widthOf(4, R_START)).toBeCloseTo(widthOf(3, R_END));
    expect(widthText(widthOf(1, R_START))).toBe('10 cm');
    expect(widthText(2.34)).toBe('2.3 m');
    expect(widthText(4200)).toBe('4.2 km');
    expect(widthText(widthOf(5000, 1))).toBe('Bigger than everything');
  });
});

describe('candy progress', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  });
  test('keeps the plate and the count, and survives bad data', () => {
    const p = loadCandy();
    expect(p).toEqual({ stage: 1, eaten: 0 });
    Object.assign(p, { stage: 4, eaten: 321 });
    saveCandy(p);
    expect(loadCandy()).toEqual({ stage: 4, eaten: 321 });
    resetCandy(p);
    expect(loadCandy().stage).toBe(1);
    for (const bad of ['{bad', '{"stage":"x"}', '{"stage":-3}', 'null']) {
      localStorage.setItem(CANDY_KEY, bad);
      expect(loadCandy()).toEqual({ stage: 1, eaten: 0 });
    }
  });
});
