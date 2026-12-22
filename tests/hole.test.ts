import { beforeEach, describe, expect, test } from 'vitest';
import {
  FALL_TIME, HOLE_POINTS, HoleSim, HOLES, MAX_SIZE, OUT_TIME, RADII, RETURN_TIME, ROUND_TIME, SAFE_TIME, SIZE_AT, sizeFor, STEP_HZ,
} from '../src/games/hole/core/sim';
import { BLOCK, BLOCKS, blockStart, buildTown, Item, KindId, KINDS, makeItem, SIZE } from '../src/games/hole/core/town';
import { HOLE_KEY, loadHole, recordHoleGame, resetHole } from '../src/games/hole/game/storage';
import { Rng } from '../src/shared/rng';

/** A sim with an empty town and the rivals held out of play. */
function empty(): HoleSim {
  const s = new HoleSim(1);
  s.town.items.length = 0;
  for (const h of s.holes.slice(1)) h.outLeft = 1e9;
  s.player.x = s.player.y = 20;
  return s;
}
const put = (s: HoleSim, kind: KindId, dx: number, dy = 0): Item => {
  const it = makeItem(kind, s.player.x + dx, s.player.y + dy, new Rng(1));
  s.town.items.push(it);
  return it;
};
const grow = (s: HoleSim, i: number, size: number) => {
  Object.assign(s.holes[i], { size, r: RADII[size - 1], score: SIZE_AT[size - 1] });
};
const steps = (s: HoleSim, seconds: number) => {
  for (let k = 0; k < Math.round(seconds * STEP_HZ); k++) s.step();
};
/** Bring rival 1 into play on top of the player, standing still. */
const rivalOnTop = (s: HoleSim, size: number) => {
  grow(s, 1, size);
  Object.assign(s.holes[1], { outLeft: 0, x: s.player.x, y: s.player.y, tx: s.player.x, ty: s.player.y, thinkLeft: 1e9, skill: 0 });
};

describe('town', () => {
  test('buildings stay on their blocks and nothing solid overlaps a building', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { items } = buildTown(new Rng(seed));
      const still = items.filter((i) => !['car', 'van', 'person'].includes(i.kind));
      for (const it of still) {
        const k = KINDS[it.kind];
        const inside = (v: number, half: number) =>
          Array.from({ length: BLOCKS }, (_, b) => blockStart(b)).some((a) => v - half >= a - 0.01 && v + half <= a + BLOCK + 0.01);
        expect(inside(it.x, k.w / 2) && inside(it.y, k.d / 2), `seed ${seed} ${it.kind}`).toBe(true);
      }
      const big = still.filter((i) => KINDS[i.kind].r >= 1);
      for (const a of big) {
        for (const b of still) {
          if (a === b) continue;
          const ka = KINDS[a.kind];
          const kb = KINDS[b.kind];
          const apart = Math.abs(a.x - b.x) >= (ka.w + kb.w) / 2 - 0.15 || Math.abs(a.y - b.y) >= (ka.d + kb.d) / 2 - 0.15;
          if (!apart) expect.fail(`seed ${seed}: ${a.kind} overlaps ${b.kind}`);
        }
      }
    }
  });

  test('something fits the smallest hole and everything fits the biggest', () => {
    const r = Object.values(KINDS).map((k) => k.r);
    expect(Math.min(...r)).toBeLessThan(RADII[0]);
    expect(Math.max(...r)).toBeLessThan(RADII[MAX_SIZE - 1]);
  });
});

describe('swallowing', () => {
  test('a cone under the hole drops, scores and goes for good', () => {
    const s = empty();
    const cone = put(s, 'cone', 0.2);
    expect(s.step().swallowed).toHaveLength(1);
    expect(s.player.score).toBe(1);
    steps(s, FALL_TIME + 0.1);
    expect(cone.gone).toBe(true);
    steps(s, RETURN_TIME + 1);
    expect(cone.gone).toBe(true);
    expect(s.player.score).toBe(1);
  });

  test('a thing too big for the hole stays put until the hole has grown', () => {
    const s = empty();
    const house = put(s, 'house', 0);
    steps(s, 0.5);
    expect(house.fall).toBe(-1);
    grow(s, 0, 5);
    s.step();
    expect(house.fall).toBeGreaterThanOrEqual(0);
  });

  test('a tight fit must be near the middle', () => {
    const s = empty();
    grow(s, 0, 5);
    const house = put(s, 'house', 1.2);
    s.step();
    expect(house.fall).toBe(-1);
    s.player.x += 0.4;
    s.step();
    expect(house.fall).toBeGreaterThanOrEqual(0);
  });

  test('cars come back', () => {
    const s = empty();
    const car = put(s, 'car', 0);
    grow(s, 0, 4);
    steps(s, FALL_TIME + 0.1);
    expect(car.gone).toBe(true);
    s.player.x = s.player.y = 20;
    steps(s, RETURN_TIME);
    expect(car.gone).toBe(false);
  });

  test('sizes follow the score and the hole swells to match', () => {
    SIZE_AT.forEach((at, k) => {
      expect(sizeFor(at)).toBe(k + 1);
      if (k) expect(sizeFor(at - 1)).toBe(k);
    });
    const s = empty();
    s.player.score = SIZE_AT[1] - 1;
    put(s, 'cone', 0);
    expect(s.step().grew).toBe(true);
    steps(s, 0.5);
    expect(s.player.r).toBeCloseTo(RADII[1]);
  });
});

describe('rival holes', () => {
  test('a bigger hole swallows a smaller one, which keeps its score and comes back safe', () => {
    const s = empty();
    grow(s, 0, 2);
    const before = s.player.score;
    rivalOnTop(s, 5);
    const rivalBefore = s.holes[1].score;
    expect(s.step().holes).toMatchObject([{ by: 1, who: 0, points: HOLE_POINTS * 2 }]);
    expect(s.holes[1].score).toBe(rivalBefore + HOLE_POINTS * 2);
    steps(s, OUT_TIME + 0.1);
    expect(s.player.outLeft).toBeLessThanOrEqual(0);
    expect(s.player.score).toBe(before);
    Object.assign(s.holes[1], { x: s.player.x, y: s.player.y, tx: s.player.x, ty: s.player.y });
    expect(s.step().holes).toHaveLength(0);
    let eaten = 0;
    for (let k = 0; k < (SAFE_TIME + 0.1) * STEP_HZ; k++) eaten += s.step().holes.length;
    expect(eaten).toBe(1);
  });

  test('holes of the same size leave each other alone', () => {
    const s = empty();
    grow(s, 0, 4);
    rivalOnTop(s, 4);
    expect(s.step().holes).toHaveLength(0);
  });

  test('you can swallow a smaller rival', () => {
    const s = empty();
    grow(s, 0, 4);
    rivalOnTop(s, 2);
    expect(s.step().holes).toMatchObject([{ by: 0, who: 1 }]);
    expect(s.player.score).toBe(SIZE_AT[3] + HOLE_POINTS * 2);
  });
});

describe('a round', () => {
  test('moving is limited to full speed and to the town', () => {
    const s = empty();
    s.setMove(-30, 0);
    expect(s.player.mx).toBe(-1);
    steps(s, 10);
    expect(s.player.x).toBe(0);
    s.setMove(9, 9);
    steps(s, 30);
    expect([s.player.x, s.player.y]).toEqual([SIZE, SIZE]);
  });

  test('ends on time, then nothing more happens', () => {
    const s = new HoleSim(3);
    let n = 0;
    while (!s.over && n < 1e5) {
      s.step();
      n++;
    }
    expect(n).toBe(ROUND_TIME * STEP_HZ);
    const scores = s.holes.map((h) => h.score);
    s.step();
    expect(s.holes.map((h) => h.score)).toEqual(scores);
    expect(s.standings()).toHaveLength(HOLES);
    // Standing still all round comes last; every rival got somewhere.
    expect(s.place).toBe(HOLES);
    for (const h of s.holes.slice(1)) expect(h.size).toBeGreaterThan(2);
  });

  test('the same seed and controls give the same round', () => {
    const play = () => {
      const s = new HoleSim(9);
      for (let k = 0; k < 40 * STEP_HZ; k++) {
        s.setMove(Math.cos(k / 100), Math.sin(k / 170));
        s.step();
      }
      return JSON.stringify([s.holes, s.town.items]);
    };
    expect(play()).toBe(play());
  });

  test('traffic keeps moving and stays on the roads', () => {
    const s = new HoleSim(5);
    for (const h of s.holes) h.outLeft = 1e9;
    const cars = s.town.items.filter((i) => i.kind === 'car' || i.kind === 'van');
    for (let k = 0; k < 6; k++) {
      const was = cars.map((c) => [c.x, c.y]);
      steps(s, 5);
      cars.forEach((c, i) => expect(Math.hypot(c.x - was[i][0], c.y - was[i][1])).toBeGreaterThan(0));
      for (const c of cars) {
        const across = c.dir % 2 ? c.x : c.y;
        expect(across % (BLOCK + 3)).toBeLessThan(3);
      }
    }
  });
});

describe('storage', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    (globalThis as unknown as { localStorage: unknown }).localStorage = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
    };
  });
  test('keeps bests, wins and rounds', () => {
    const p = loadHole();
    expect(recordHoleGame(p, 300, 6, 1)).toBe(true);
    expect(recordHoleGame(p, 200, 5, 3)).toBe(false);
    expect(loadHole()).toEqual({ bestScore: 300, bestSize: 6, wins: 1, games: 2 });
    resetHole(p);
    expect(loadHole().games).toBe(0);
    localStorage.setItem(HOLE_KEY, '{bad');
    expect(loadHole().bestScore).toBe(0);
  });
});
