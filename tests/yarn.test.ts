import { describe, expect, it } from 'vitest';
import { Rng } from '../src/shared/rng';
import { castRay, coversOf, meshesOf, thickness } from '../src/games/yarn/core/mesh';
import { rateYarn, yarnSpecFor } from '../src/games/yarn/core/difficulty';
import { buildYarnLevel, modelFor } from '../src/games/yarn/core/levels';
import { COLOURS, MODELS } from '../src/games/yarn/core/models';
import { isWon, moves, openExtra, pull, Puzzle, refusal, start } from '../src/games/yarn/core/rules';
import { add, V3 } from '../src/games/yarn/core/surface';
import { YarnLevel } from '../src/games/yarn/core/types';
import { Session } from '../src/games/yarn/game/session';

const puzzle = (layers: number[][], queue: number[], under: number[][] = layers.map(() => [])): Puzzle => ({ layers, queue, under });
const levelOf = (p: Puzzle): YarnLevel => ({ ...p, number: 1, model: 'cat', solution: [], difficulty: 'Easy' });
const levels = Array.from({ length: 60 }, (_, i) => buildYarnLevel(i + 1));

describe('yarn rules', () => {
  it('fills a basket, ships it and brings the next', () => {
    const p = puzzle([[0], [0], [0], [3]], [0, 1, 2, 3]);
    const s = start(p);
    pull(p, s, 0);
    pull(p, s, 1);
    expect(s.baskets[0]).toEqual({ colour: 0, n: 2 });
    expect(pull(p, s, 2).map((e) => e.kind)).toEqual(['wind', 'ship', 'arrive']);
    expect(s.baskets[0]).toEqual({ colour: 3, n: 0 });
  });

  it('hops waiting spools into a new basket, and on into the one after it', () => {
    // Three of colour 3 and two of colour 4 wait; finishing colour 0 lets them all go.
    const p = puzzle([[3], [3], [3], [4], [4], [0], [0], [0]], [0, 1, 2, 3, 4]);
    const s = start(p);
    for (let i = 0; i < 5; i++) pull(p, s, i);
    expect(s.held).toEqual([3, 3, 3, 4, 4]);
    pull(p, s, 5);
    pull(p, s, 6);
    const kinds = pull(p, s, 7).map((e) => e.kind);
    expect(kinds).toEqual(['wind', 'ship', 'arrive', 'jump', 'jump', 'jump', 'ship', 'arrive', 'jump', 'jump']);
    expect(s.baskets[0]).toEqual({ colour: 4, n: 2 });
    expect(s.held).toEqual([null, null, null, null, null]);
  });

  it('uses the fuller of two baskets of one colour', () => {
    const p = puzzle([[0]], [0, 0, 1]);
    const s = start(p);
    s.baskets[1]!.n = 2;
    expect(pull(p, s, 0)[0]).toMatchObject({ kind: 'wind', slot: 1, spot: 2 });
  });

  it('refuses covered patches, empty ones and spools with nowhere to go', () => {
    const p = puzzle([[0], [0], [5], [5], [5], [5], [5], [5]], [0, 1, 2, 5, 5], [[1], [], [], [], [], [], [], []]);
    const s = start(p);
    expect(refusal(p, s, 0)).toBe('covered');
    pull(p, s, 1);
    expect(refusal(p, s, 1)).toBe('gone');
    expect(refusal(p, s, 0)).toBeNull();
    for (let i = 2; i < 7; i++) pull(p, s, i);
    expect(refusal(p, s, 7)).toBe('full');
    expect(refusal(p, s, 0)).toBeNull();
  });

  it('opens the extra basket with the next colour, filled from the slots', () => {
    const p = puzzle([[3], [3]], [0, 1, 2, 3]);
    const s = start(p);
    pull(p, s, 0);
    openExtra(p, s);
    expect(s.baskets[3]).toEqual({ colour: 3, n: 1 });
    expect(s.held[0]).toBeNull();
  });
});

describe('yarn session', () => {
  it('undoes back to exactly the same state, extra basket included', () => {
    const s = new Session(levels[9]);
    const seen: string[] = [];
    const rng = new Rng(4);
    for (let k = 0; k < 12; k++) {
      seen.push(JSON.stringify(s.state));
      if (k === 6) s.openExtra();
      else s.tap(rng.pick(moves(s.level, s.state)));
    }
    expect(s.stars()).toBe(2);
    while (seen.length) {
      expect(s.undo()).toBe(true);
      expect(JSON.stringify(s.state)).toBe(seen.pop());
    }
    expect(s.canUndo).toBe(false);
    expect(s.stars()).toBe(3);
  });

  it('knows when it is stuck, and says so for free', () => {
    const p = puzzle([[5], [5], [5], [6], [6], [6], [0, 0, 0]], [0, 1, 2, 5, 6], [[], [], [], [], [], [], [5]]);
    const s = new Session(levelOf(p));
    for (let i = 0; i < 5; i++) s.tap(i);
    expect(s.stuck).toBe(true);
    expect(s.hint()).toBe('dead');
    expect(s.hintsUsed).toBe(0);
  });

  it('hints all the way to a win', () => {
    for (const n of [5, 20, 40, 55]) {
      const s = new Session(levels[n - 1]);
      while (!s.won) {
        s.hints = 1;
        const h = s.hint();
        expect(typeof h).toBe('number');
        s.tap(h as number);
      }
    }
  });
});

describe('yarn levels', () => {
  it('builds the same level twice', () => {
    for (const n of [1, 17, 48]) expect(buildYarnLevel(n)).toEqual(levels[n - 1]);
  });

  it('has yarn for exactly its baskets, and a solution that works', () => {
    for (const l of levels) {
      const count = Array(COLOURS.length).fill(0);
      for (const c of l.layers.flat()) count[c]++;
      for (const c of l.queue) count[c] -= 3;
      expect(count.every((c) => c === 0)).toBe(true);
      const s = start(l);
      for (const i of l.solution) {
        expect(refusal(l, s, i)).toBeNull();
        pull(l, s, i);
      }
      expect(isWon(l, s)).toBe(true);
      expect(s.baskets.every((b) => b === null)).toBe(true);
    }
  });

  it('gets near its target, and uses every label', () => {
    for (const l of levels) expect(Math.abs(l.score! - yarnSpecFor(l.number).target)).toBeLessThan(0.2);
    expect(new Set(levels.map((l) => l.difficulty)).size).toBe(5);
    expect(rateYarn(0)).toBe('Easy');
  });

  it('gets hard and stays hard', () => {
    const mean = (ls: YarnLevel[]) => ls.reduce((s, l) => s + l.score!, 0) / ls.length;
    expect(mean(levels.slice(3, 10))).toBeLessThan(0.25);
    expect(mean(levels.slice(30))).toBeGreaterThan(0.55);
  });

  it('shows every model before repeating one', () => {
    const count = MODELS.length;
    for (let run = 1; run < 8; run++) {
      expect(new Set(Array.from({ length: count }, (_, i) => modelFor(run * count + i).id)).size).toBe(count);
      expect(modelFor(run * count).id).not.toBe(modelFor(run * count - 1).id);
    }
  });
});

describe('yarn models', () => {
  it.each(MODELS.map((m) => [m.id, m] as const))('%s: covers have no loops, and every patch can be tapped once uncovered', (_, model) => {
    const under = coversOf(model);
    const ms = meshesOf(model);
    model.patches.forEach((p, i) => {
      expect(under[i].every((j) => model.patches[j].tier > p.tier)).toBe(true);
      // Anything on top of something must be found by coversOf.
      if (p.tier > 0) expect(under.some((u) => u.includes(i))).toBe(true);
      expect([...ms[i].verts].every(Number.isFinite)).toBe(true);
      const gone = new Set([...under[i], ...under[i].flatMap((j) => under[j])]);
      const from: V3[] = [];
      for (let a = 0; a < 12; a++) for (const y of [-0.8, 0, 0.8]) from.push([Math.sin((a / 12) * 6.283) * 6, y * 6, Math.cos((a / 12) * 6.283) * 6]);
      const seen = from.some((eye) => [0.3, 0.5, 0.7].some((s) => [0.3, 0.5, 0.7].some((t) => {
        const to = p.at(s, t);
        const d = add(to, eye, -1);
        const l = Math.hypot(...d);
        const dir: V3 = [d[0] / l, d[1] / l, d[2] / l];
        const hits = ms.map((m, j) => (gone.has(j) ? Infinity : castRay(m, thickness(model.patches[j].tier, 5), eye, dir)));
        return hits[i] < Infinity && hits[i] === Math.min(...hits);
      })));
      expect(seen, `${model.id} patch ${i}`).toBe(true);
    });
  });
});
