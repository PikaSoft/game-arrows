import { beforeEach, describe, expect, test } from 'vitest';
import { slingsSpecFor, slingsStars, SPLIT_INTRO, DASH_INTRO, BOOM_INTRO } from '../src/games/slings/core/difficulty';
import { Builder } from '../src/games/slings/core/builder';
import { flightPath, PULL_MAX, SlingsSim } from '../src/games/slings/core/sim';
import { Chick, Fort, Mat } from '../src/games/slings/core/types';
import { loadSlings, recordSlingsClear, resetSlings, SLINGS_KEY } from '../src/games/slings/game/storage';

const fort = (f: (b: Builder) => void): Fort => {
  const b = new Builder();
  f(b);
  return b;
};
/** A fox far away, so that a level does not end at once. */
const far = (b: Builder) => b.fox(38, 0);
const blocks = (s: SlingsSim) => s.items.filter((i) => i.kind === 'block');
const chicks = (s: SlingsSim) => s.items.filter((i) => i.kind === 'chick');
const FLAT = { px: 95, py: 10 };

describe('standing still', () => {
  test.each(['straw', 'wood', 'stone'] as Mat[])('a five-storey %s tower does not move', (mat) => {
    const s = new SlingsSim(
      fort((b) => {
        let y = 0;
        for (let i = 0; i < 5; i++) y = b.storey([26, 29], y, 2, mat, mat);
        far(b);
      }),
      ['plain'],
    );
    expect(s.steady).toBe(true);
    expect(s.world.resting).toBe(true);
    for (const i of s.items) expect(Math.abs(i.body.s)).toBeLessThan(0.01);
  });

  test('a fort that cannot stand is noticed', () => {
    const s = new SlingsSim(fort((b) => { b.beam(27, b.post(26, 0, 3, 'wood'), 5, 'wood'); far(b); }), []);
    expect(s.steady).toBe(false);
  });
});

describe('flight', () => {
  test('follows the dotted line', () => {
    const s = new SlingsSim(fort(far), ['plain']);
    s.launch(70, 50);
    const path = flightPath(70, 50, 5, 10);
    for (const p of path) {
      for (let i = 0; i < 10; i++) s.step();
      expect(chicks(s)[0].body.x).toBeCloseTo(p.x, 6);
      expect(chicks(s)[0].body.y).toBeCloseTo(p.y, 6);
    }
  });

  test('nothing passes through a thin wall that cannot break, even a dash', () => {
    for (let py = 0; py <= 24; py += 2) {
      const s = new SlingsSim({ blocks: [], mounds: [{ x: 20, y: 10, w: 0.5, h: 20 }], foxes: [{ x: 30, y: 0.7 }] }, ['dash']);
      s.launch(93, py);
      for (let i = 0; i < 30; i++) s.step();
      s.tap();
      while (s.phase === 'fly') {
        for (const c of chicks(s)) expect(c.body.x).toBeLessThan(20);
        s.step();
      }
    }
  });
});

describe('powers', () => {
  const inAir = (chick: Chick) => {
    const s = new SlingsSim(fort(far), [chick, 'plain']);
    s.launch(80, 50);
    for (let i = 0; i < 20; i++) s.step();
    return s;
  };

  test('plain chicks have none', () => {
    expect(inAir('plain').tap()).toBe(false);
  });
  test('blue splits into three, once', () => {
    const s = inAir('split');
    expect(s.tap()).toBe(true);
    expect(chicks(s)).toHaveLength(3);
    expect(s.tap()).toBe(false);
  });
  test('red speeds up without turning', () => {
    const s = inAir('dash');
    const b = chicks(s)[0].body;
    const [vx, vy] = [b.vx, b.vy];
    s.tap();
    expect(b.vx).toBeGreaterThan(vx * 1.3);
    expect(b.vy / b.vx).toBeCloseTo(vy / vx, 6);
  });
  test('powers other than the bomb are gone after landing', () => {
    const s = new SlingsSim(fort(far), ['split', 'plain']);
    s.launch(60, -40);
    for (let i = 0; i < 60; i++) s.step();
    expect(chicks(s)[0].landed).toBeGreaterThan(0);
    expect(s.tap()).toBe(false);
  });
  test('black goes off by itself after landing, and knocks out foxes', () => {
    const s = new SlingsSim(fort((b) => { b.crates(20, 0, 2, 2, 'stone'); b.fox(17.6, 0); }), ['boom']);
    s.launch(FLAT.px, FLAT.py);
    let blast = false;
    while (s.phase === 'fly') blast = s.step().blasts.length > 0 || blast;
    expect(blast).toBe(true);
    expect(s.phase).toBe('won');
  });
});

describe('damage', () => {
  const wall = (mat: Mat) => {
    const s = new SlingsSim(fort((b) => { b.crates(20, 0, 1.2, 4, mat); far(b); }), ['plain', 'plain']);
    s.play({ ...FLAT, tap: -1 });
    return blocks(s).length;
  };
  test('straw breaks where stone does not', () => {
    expect(wall('straw')).toBeLessThan(4);
    expect(wall('stone')).toBe(4);
  });
  test('a falling roof knocks out a fox', () => {
    const s = new SlingsSim({ blocks: [{ x: 27, y: 6, w: 3, h: 1, mat: 'stone' }], mounds: [], foxes: [{ x: 27, y: 0.7 }] }, ['plain'], false);
    for (let i = 0; i < 240; i++) s.step();
    expect(s.foxesLeft).toBe(0);
    expect(s.phase).toBe('won');
  });
});

describe('a level', () => {
  test('is lost when the chicks run out', () => {
    const s = new SlingsSim(fort(far), ['plain', 'plain']);
    expect(s.play({ px: 20, py: 0, tap: -1 })).toBeGreaterThan(0);
    expect(s.phase).toBe('aim');
    expect(chicks(s)).toHaveLength(0);
    s.play({ px: 20, py: 0, tap: -1 });
    expect(s.phase).toBe('lost');
    expect(s.launch(PULL_MAX, 0)).toBe(false);
  });

  test('plays out the same every time, and in a copy', () => {
    const f = fort((b) => { b.storey([22, 25, 28], b.storey([22, 25, 28], 0, 2, 'wood', 'stone'), 2, 'straw', 'wood'); b.fox(26.5, 0); far(b); });
    const line: Chick[] = ['split', 'boom', 'plain'];
    const run = (s: SlingsSim) => {
      s.play({ px: 90, py: 25, tap: 50 });
      s.play({ px: 92, py: 20, tap: -1 });
      return s.items.map((i) => [i.kind, i.hp, i.body.x, i.body.y]);
    };
    const a = new SlingsSim(f, line);
    const copy = a.clone();
    const first = run(a);
    expect(run(copy)).toEqual(first);
    expect(run(new SlingsSim(f, line))).toEqual(first);
  });

  test('stars follow the number of throws', () => {
    expect([1, 2, 3, 4].map((n) => slingsStars(n, 2))).toEqual([3, 3, 2, 1]);
  });

  test('new chicks come up first where they are introduced, and not before', () => {
    for (const [n, c] of [[SPLIT_INTRO, 'split'], [DASH_INTRO, 'dash'], [BOOM_INTRO, 'boom']] as const) {
      expect(slingsSpecFor(n).chicks[0]).toBe(c);
      for (let k = 1; k < n; k++) expect(slingsSpecFor(k).chicks).not.toContain(c);
    }
  });
});

describe('progress', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    (globalThis as unknown as { localStorage: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    };
  });
  test('keeps the best stars and fewest throws', () => {
    const p = loadSlings();
    recordSlingsClear(p, 1, 2, 3);
    expect(recordSlingsClear(p, 1, 3, 2).newBest).toBe(true);
    expect(recordSlingsClear(p, 1, 1, 4).newBest).toBe(false);
    expect(loadSlings()).toMatchObject({ unlocked: 2, current: 2, levels: { 1: { stars: 3, bestThrows: 2 } } });
    resetSlings(p);
    expect(loadSlings().levels).toEqual({});
  });
  test('survives broken data', () => {
    store.set(SLINGS_KEY, '{');
    expect(loadSlings().current).toBe(1);
  });
});
