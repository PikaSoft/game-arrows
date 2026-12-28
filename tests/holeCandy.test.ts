import { beforeEach, describe, expect, test, vi } from 'vitest';
import { budgetFor, buildPlate, MAX_HEIGHT, MAX_PIECES, Piece, START, STRUCTURES, WORLDS, worldFor } from '../src/games/hole/candy/build';
import { CandySim, State, STEP_HZ } from '../src/games/hole/candy/sim';
import { cube, overlap, plateOf, playOut, run } from './holeCandyKit';
import { CANDY_KEY, loadCandy, resetCandy, saveCandy } from '../src/games/hole/game/storage';

/** Plates before a world comes round to a centrepiece it has had. */
const PLATES = WORLDS.length * 4;

describe('candy plates', () => {
  test('every plate stands up by itself, within its limits', () => {
    for (let n = 1; n <= PLATES; n++) {
      const s = new CandySim(n);
      const bad = s.bodies.filter((b) => !s.held(b));
      expect(bad.map((b) => [b.shape, b.x, b.y, b.z]), `plate ${n}: ${s.plate.name}`).toEqual([]);
      expect(overlap(s.bodies), `plate ${n}`).toBeLessThan(0.06);
      expect(s.bodies.length).toBeLessThanOrEqual(MAX_PIECES);
      expect(s.plate.height).toBeLessThanOrEqual(MAX_HEIGHT);
      for (const b of s.bodies) expect(Math.hypot(b.x, b.y)).toBeLessThan(s.plate.radius - 1);
    }
  });

  test('plates get bigger, and each world has its own look and centrepieces', () => {
    const count = (n: number) => buildPlate(n).pieces.length;
    expect(count(5)).toBeGreaterThan(count(1) * 1.5);
    expect(count(15)).toBeGreaterThan(count(5) * 1.5);
    expect(budgetFor(500)).toBe(MAX_PIECES);
    WORLDS.forEach((w, i) => {
      expect(buildPlate(i + 1).world).toBe(w);
      expect(buildPlate(i + 1).name).toBe(w.structures[0]);
      expect(buildPlate(i + 1 + WORLDS.length).name).toBe(w.structures[1]);
    });
    expect(buildPlate(7)).toEqual(buildPlate(7));
  });

  test('no two plates share a world and a centrepiece until every world has shown all of its own', () => {
    expect(WORLDS.length).toBe(21);
    expect(new Set(WORLDS.map((w) => w.name)).size).toBe(WORLDS.length);
    for (const w of WORLDS) expect(new Set(w.structures).size, w.name).toBe(4);
    const seen = new Set(Array.from({ length: PLATES }, (_, i) => `${worldFor(i + 1).name}: ${buildPlate(i + 1).name}`));
    expect(seen.size).toBe(PLATES);
    // Nothing is built that is never shown, nor named and never built.
    expect(new Set(WORLDS.flatMap((w) => w.structures))).toEqual(new Set(STRUCTURES.map((s) => s.name)));
  });

  test('nothing moves until the hole gets there', () => {
    const s = new CandySim(9);
    run(s, 2);
    expect(s.bodies.every((b) => b.state === State.Standing)).toBe(true);
  });
});

describe('solid candy', () => {
  test('a mixed heap piles up without its pieces sharing space', () => {
    const shapes = ['box', 'can', 'ball', 'gum', 'ring'] as const;
    const heap = Array.from({ length: 80 }, (_, i) => ({ ...cube((i % 4) * 0.7 - 1, (Math.floor(i / 4) % 4) * 0.7 - 1, 0.5 + Math.floor(i / 16) + (i % 3) * 0.1), shape: shapes[i % 5] }));
    const s = new CandySim(1, plateOf(heap));
    const pile = s.bodies.slice(0, 80);
    pile.forEach((b) => s.loosen(b));
    run(s, 2);
    for (let k = 0; k < 6; k++) {
      run(s, 1);
      expect(overlap(pile.filter((b) => b.state !== State.Gone))).toBeLessThan(0.1);
    }
    // All but the odd ball that rolls off into the hole.
    const left = pile.filter((b) => b.state !== State.Gone);
    expect(left.length).toBeGreaterThan(75);
    expect(left.every((b) => b.state === State.Resting && b.z > 0.3)).toBe(true);
    // A heap, not a puddle.
    expect(Math.max(...left.map((b) => b.z))).toBeGreaterThan(1.5);
  });

  test('a loose stack of ten stays up', () => {
    const s = new CandySim(1, plateOf(Array.from({ length: 10 }, (_, i) => cube(0, 0, 0.4 + i * 0.8))));
    s.loosen(s.bodies[0]);
    run(s, 5);
    expect(s.bodies[9].z).toBeGreaterThan(7.4);
  });

  test('one domino brings down the row', () => {
    const row = Array.from({ length: 10 }, (_, i) => ({ ...cube(-4 + i, 0, 1), hx: 0.13, hy: 0.5, hz: 1 }));
    const s = new CandySim(1, plateOf(row));
    s.loosen(s.bodies[0]);
    s.bodies[0].wy = 3;
    run(s, 5);
    for (const b of s.bodies.slice(0, 10)) expect(b.z).toBeLessThan(0.9);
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

  test('a snowman comes down when its bottom ball goes', () => {
    // At this spot rounding puts the balls a hair further apart than their radii.
    const plate = buildPlate(12);
    const s = new CandySim(12, plate);
    const stacked = s.bodies.filter((b) => b.shape === 'ball' && b.under.some((i) => s.bodies[i].shape === 'ball'));
    expect(stacked.length).toBeGreaterThan(5);
    for (const b of stacked) expect(b.near).toEqual(expect.arrayContaining(b.under));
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

  test('the same moves give the same result', () => {
    const go = () => {
      const s = new CandySim(2);
      playOut(s, 6);
      return JSON.stringify(s.bodies.map((b) => [b.x, b.y, b.z, b.state]));
    };
    expect(go()).toBe(go());
  });
});

describe('falling', () => {
  test('a piece at rest falls when what it lies on goes', () => {
    const s = new CandySim(1, plateOf([cube(0, 0, 0.4), cube(0, 0, 1.2), cube(0, 0, 2)]));
    s.loosen(s.bodies[0]);
    run(s, 2);
    expect(s.bodies[2].state).toBe(State.Resting);
    s.bodies[1].state = State.Gone;
    run(s, 2);
    expect(s.bodies[2].z).toBeCloseTo(1.2, 1);
  });

  test('a piece over the hole drops out of sight within half a second, even in low gravity', () => {
    for (const world of WORLDS) {
      const s = new CandySim(1, { ...plateOf([cube(0, 0, 0.4)]), world });
      s.x = s.y = 0;
      run(s, 0.5);
      expect(s.bodies[0].state, world.name).toBe(State.Gone);
    }
  });
});

describe('balance', () => {
  /** Nine columns of ten cubes, and a hole at size 4 with its middle this far to the right. */
  const tower = (x: number) => {
    const cubes = Array.from({ length: 90 }, (_, i) => cube(((i % 3) - 1) * 0.8, ((Math.floor(i / 3) % 3) - 1) * 0.8, 0.4 + Math.floor(i / 9) * 0.8));
    const s = new CandySim(1, plateOf([...cubes, { ...cube(11, 0, 1.4, 1.4) }]));
    s.size = 4;
    s.r = s.radiusAt(4);
    s.x = x;
    s.y = 0;
    return s;
  };

  test('an undercut tower stands while its weight is over what is left of its foot', () => {
    const s = tower(1.5);
    run(s, 3);
    expect(s.eatenCount).toBeGreaterThan(2);
    expect(s.bodies.slice(9, 90).every((b) => b.state === State.Standing)).toBe(true);
  });

  test('past that it goes over whole, towards the hole, and quickly', () => {
    const s = tower(0.9);
    run(s, 0.3);
    const top = s.bodies.slice(81, 90);
    expect(top.every((b) => b.state === State.Tipping)).toBe(true);
    // Still one body: the corners of the top layer are as far apart as they were.
    expect(Math.hypot(top[8].x - top[0].x, top[8].y - top[0].y, top[8].z - top[0].z)).toBeCloseTo(1.6 * Math.SQRT2, 3);
    run(s, 0.7);
    for (const b of top) {
      expect(b.x).toBeGreaterThan(5);
      expect(b.z).toBeLessThan(3.5);
    }
  });

  test('every plate is in balance to begin with', () => {
    for (let n = 1; n <= PLATES; n++) {
      const s = new CandySim(n);
      s.x = 1000;
      const parts = new Set(s.bodies.map((b) => b.part));
      for (const p of parts) expect(s.weigh(p), `plate ${n}`).toBe(false);
    }
  });
});

describe('growing', () => {
  for (const n of [1, 2, 3, 4, 5, 6, 7, 11, 17]) {
    test(`plate ${n} can be eaten whole by a hole that starts small`, () => {
      const s = new CandySim(n);
      expect(s.r).toBe(START);
      // Something is too big at the start, and the last size takes everything.
      expect(s.bodies.some((b) => !s.fits(b))).toBe(true);
      expect(s.bodies.every((b) => b.need <= s.radiusAt(s.sizes))).toBe(true);
      expect(s.radiusAt(s.sizes)).toBeGreaterThan(START * 3);
      expect(playOut(s, 400)).toBeLessThan(400);
      expect(s.size).toBe(s.sizes);
      expect(s.eatenCount).toBe(s.bodies.length);
      expect(s.eaten).toBe(1);
      expect(s.bodies.every((b) => Number.isFinite(b.x + b.y + b.z))).toBe(true);
    }, 120_000);
  }

  test('something too big stays put until the hole has grown', () => {
    const s = new CandySim(1, plateOf([cube(0, 0, 1, 1)]));
    s.x = s.y = 0;
    run(s, 1);
    expect(s.bodies[0].state).toBe(State.Standing);
    s.giant = 5;
    s.size = 4;
    run(s, 2);
    expect(s.bodies[0].state).toBe(State.Gone);
  });

  test('treats blow things away and widen the hole', () => {
    const treat = (power: 'boom' | 'giant') => {
      const s = new CandySim(1, plateOf([{ ...cube(0, 0, 0.5, 0.5), shape: 'ball', power }, cube(2.5, 0, 0.4)]));
      s.x = s.y = 0;
      const start = s.r;
      const said: string[] = [];
      for (let k = 0; k < STEP_HZ * 2; k++) said.push(...s.step().powers);
      expect(said).toEqual([power]);
      return { s, start, b: s.bodies[1] };
    };
    expect(treat('boom').b.x).toBeGreaterThan(3);
    const g = treat('giant');
    expect(g.s.r).toBeGreaterThan(g.start * 1.5);
  });
});

describe('finishing by hand', () => {
  for (const n of [1, 2, 3, 4, 5, 6, 7, 11, 17]) {
    test(`plate ${n} can be cleared to the last piece without the hole swelling up`, () => {
      const s = new CandySim(n);
      s.autoFinish = false;
      expect(playOut(s, 600)).toBeLessThan(600);
      expect(s.finishing).toBe(false);
      expect(s.over).toBe(true);
      expect(s.eatenCount).toBe(s.bodies.length);
    }, 120_000);
  }

  test('turning it back on late in a plate finishes it off', () => {
    const s = new CandySim(1, plateOf([cube(0, 0, 0.4)]));
    s.autoFinish = false;
    for (const b of s.bodies.slice(3)) {
      b.state = State.Gone;
      s.eatenCount++;
    }
    s.x = 8;
    s.y = 8;
    run(s, 5);
    expect(s.over).toBe(false);
    s.autoFinish = true;
    run(s, 5);
    expect(s.over).toBe(true);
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
    expect(p).toEqual({ stage: 1, eaten: 0, autoFinish: true });
    Object.assign(p, { stage: 4, eaten: 321, autoFinish: false });
    saveCandy(p);
    expect(loadCandy()).toEqual({ stage: 4, eaten: 321, autoFinish: false });
    resetCandy(p);
    expect(loadCandy()).toEqual({ stage: 1, eaten: 0, autoFinish: false });
    for (const bad of ['{bad', '{"stage":"x"}', '{"stage":-3}', '{"autoFinish":"no"}', 'null']) {
      localStorage.setItem(CANDY_KEY, bad);
      expect(loadCandy()).toEqual({ stage: 1, eaten: 0, autoFinish: true });
    }
  });
});
