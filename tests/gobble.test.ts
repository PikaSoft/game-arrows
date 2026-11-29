import { beforeEach, describe, expect, test } from 'vitest';
import { HELP } from '../src/games/help';
import { Rng } from '../src/shared/rng';
import {
  buildBoard,
  CELLS,
  evalLabel,
  explainMiss,
  factorsOf,
  isPrime,
  matches,
  MAX_SHARE,
  MIN_MATCHES,
  Rule,
  RuleKind,
  specFor,
} from '../src/games/gobble/core/rules';
import {
  BOARD_POINTS,
  COLS,
  EAT_POINTS,
  FIRST_SPAWN_MS,
  GobbleSim,
  LIFE_EVERY,
  MAX_LIVES,
  paceFor,
  Prowler,
  ROWS,
  SAFE_MS,
  START_LIVES,
  START_X,
  START_Y,
  WARN_MS,
} from '../src/games/gobble/core/sim';
import { GOBBLE_KEY, loadGobble, recordGame, resetGobble } from '../src/games/gobble/game/storage';
import { FIRST_TIP } from '../src/games/gobble/ui';

const rule = (kind: RuleKind, a = 0, b = 0): Rule => ({ kind, a, b, ops: '+', text: '' });

/** A game whose board is all one value except the given matching squares. */
function rigged(fits: number[] = [0]): GobbleSim {
  const s = new GobbleSim(1);
  s.spec = { ...s.spec, rule: rule('even') };
  s.cells = s.cells.map((_, i) => (fits.includes(i) ? { label: '4', value: 4 } : { label: '7', value: 7 }));
  s.spawnT = 1e9;
  return s;
}

function prowler(s: GobbleSim, x: number, y: number, dir: 0 | 1 | 2 | 3 = 1, kind: Prowler['kind'] = 'roamer'): Prowler {
  const p: Prowler = { id: 99, kind, x, y, px: x, py: y, movedAt: 0, dir, t: s.pace.stepMs, steps: 0, leaving: false };
  s.prowlers.push(p);
  return p;
}

describe('maths', () => {
  test('primes and factors', () => {
    expect([1, 2, 3, 4, 9, 17, 49, 97].map(isPrime)).toEqual([false, true, true, false, false, true, false, true]);
    expect(factorsOf(36)).toEqual([1, 2, 3, 4, 6, 9, 12, 18, 36]);
  });

  test('each rule kind', () => {
    expect(matches(rule('even'), 8)).toBe(true);
    expect(matches(rule('odd'), 8)).toBe(false);
    expect(matches(rule('multiple', 4), 28)).toBe(true);
    expect(matches(rule('multiple', 4), 30)).toBe(false);
    expect(matches(rule('factor', 36), 9)).toBe(true);
    expect(matches(rule('factor', 36), 8)).toBe(false);
    expect(matches(rule('greater', 40), 40)).toBe(false);
    expect(matches(rule('less', 40), 39)).toBe(true);
    expect(matches(rule('between', 20, 30), 20)).toBe(false);
    expect(matches(rule('between', 20, 30), 25)).toBe(true);
    expect(matches(rule('equals', 12), evalLabel('7+5'))).toBe(true);
    expect(evalLabel('15-3')).toBe(12);
    expect(evalLabel('42')).toBe(42);
  });

  test('misses are explained', () => {
    expect(explainMiss(rule('multiple', 4), { label: '21', value: 21 })).toContain('21 is not a multiple of 4');
    expect(explainMiss(rule('prime'), { label: '21', value: 21 })).toContain('3 x 7 = 21');
    expect(explainMiss(rule('equals', 12), { label: '7+6', value: 13 })).toBe('7+6 makes 13, not 12.');
  });
});

describe('boards', () => {
  test('boards 1 to 60 have enough to eat, labels that add up, and build the same from a seed', () => {
    for (let b = 1; b <= 60; b++) {
      for (const seed of [1, 2, 3]) {
        const rng = new Rng(seed * 1000 + b);
        const spec = specFor(b, rng);
        const cells = buildBoard(spec, rng);
        expect(cells).toHaveLength(CELLS);
        const fit = cells.filter((c) => matches(spec.rule, c.value)).length;
        expect(fit, `board ${b} ${spec.rule.text}`).toBeGreaterThanOrEqual(MIN_MATCHES);
        expect(fit).toBeLessThanOrEqual(Math.floor(CELLS * MAX_SHARE));
        for (const c of cells) {
          expect(evalLabel(c.label)).toBe(c.value);
          expect(c.value).toBeGreaterThan(0);
          if (spec.rule.kind !== 'equals') expect(c.label).toMatch(/^\d+$/);
        }
        const again = new Rng(seed * 1000 + b);
        const spec2 = specFor(b, again);
        expect(spec2).toEqual(spec);
        expect(buildBoard(spec2, again)).toEqual(cells);
      }
    }
  });

  test('rules arrive one at a time on the first boards', () => {
    const kinds = Array.from({ length: 9 }, (_, i) => specFor(i + 1, new Rng(i)).rule.kind);
    expect(kinds[0]).toBe('even');
    expect(kinds[1]).toBe('multiple');
    expect(kinds[2]).toBe('equals');
    expect(['greater', 'less']).toContain(kinds[3]);
    expect(kinds[5]).toBe('factor');
    expect(kinds[6]).toBe('prime');
    expect(kinds[8]).toBe('between');
    expect(specFor(3, new Rng(5)).rule.ops).toBe('+');
  });

  test('Prowlers get busier with the board, then stop', () => {
    expect(paceFor(1).kinds).toEqual(['roamer']);
    expect(paceFor(4).kinds).toContain('tracker');
    expect(paceFor(7).kinds).toContain('sower');
    expect(paceFor(20).stepMs).toBeLessThan(paceFor(1).stepMs);
    expect(paceFor(40)).toEqual(paceFor(25));
  });
});

describe('sim', () => {
  test('gobbling a number that fits scores it and empties the square', () => {
    const s = rigged([START_Y * COLS + START_X, 0]);
    const ev = s.eat();
    expect(ev.ate?.value).toBe(4);
    expect(s.score).toBe(EAT_POINTS);
    expect(s.cellAt(START_X, START_Y)).toBeNull();
    expect(s.remaining()).toBe(1);
    // An empty square does nothing.
    expect(s.eat()).toMatchObject({ ate: null, missed: null });
  });

  test('gobbling a number that does not fit costs a life and says why', () => {
    const s = rigged([0]);
    const ev = s.eat();
    expect(ev.missed?.why).toBe('7 is odd, not even.');
    expect(s.lives).toBe(START_LIVES - 1);
    expect(s.cellAt(START_X, START_Y)?.value).toBe(7);
    expect(s.safe).toBe(SAFE_MS);
  });

  test('the last number clears the board and the next one starts after a rest', () => {
    const s = rigged([START_Y * COLS + START_X]);
    const ev = s.eat();
    expect(ev.boardClear).toBe(true);
    expect(s.board).toBe(2);
    expect(s.score).toBe(EAT_POINTS + BOARD_POINTS);
    expect(s.busy).toBe(true);
    expect(s.move(1).caught).toBeNull();
    expect(s.x).toBe(START_X);
    s.step(5000);
    expect(s.busy).toBe(false);
    expect(s.remaining()).toBeGreaterThanOrEqual(MIN_MATCHES);
  });

  test('a life comes back every few boards, up to the limit', () => {
    const s = rigged([START_Y * COLS + START_X]);
    s.cleared = LIFE_EVERY - 1;
    expect(s.eat().extraLife).toBe(true);
    expect(s.lives).toBe(START_LIVES + 1);
    const t = rigged([START_Y * COLS + START_X]);
    t.cleared = LIFE_EVERY - 1;
    t.lives = MAX_LIVES;
    expect(t.eat().extraLife).toBe(false);
    expect(t.lives).toBe(MAX_LIVES);
  });

  test('walking into a Prowler, or one walking into you, costs a life and sends you to the middle', () => {
    const s = rigged();
    s.x = 0;
    s.y = 0;
    prowler(s, 1, 0, 2);
    expect(s.move(1).caught).toBe('roamer');
    expect(s.lives).toBe(START_LIVES - 1);
    expect([s.x, s.y]).toEqual([START_X, START_Y]);

    const t = rigged();
    t.x = 3;
    t.y = 0;
    prowler(t, 0, 0, 1);
    t.step(t.pace.stepMs * 2);
    expect(t.lives).toBe(START_LIVES);
    const ev = t.step(t.pace.stepMs);
    expect(ev.caught).toBe('roamer');
    expect(t.lives).toBe(START_LIVES - 1);
  });

  test('just after losing a life the Gobbler cannot be caught', () => {
    const s = rigged();
    s.safe = SAFE_MS;
    prowler(s, START_X + 1, START_Y, 3);
    expect(s.move(1).caught).toBeNull();
    expect(s.lives).toBe(START_LIVES);
  });

  test('running out of lives ends the game', () => {
    const s = rigged([5]);
    s.lives = 1;
    const ev = s.eat();
    expect(ev.over).toBe(true);
    expect(s.over).toBe(true);
    expect(s.move(1)).toMatchObject({ caught: null });
  });

  test('every Prowler shows a marker first, on an edge, not beside the Gobbler', () => {
    const s = new GobbleSim(7, 12);
    let markers = 0;
    let caught = 0;
    for (let i = 0; i < 3000; i++) {
      const before = s.warnings.length;
      const ev = s.step(16);
      if (ev.caught) caught++;
      if (s.warnings.length > before) {
        markers++;
        const w = s.warnings[s.warnings.length - 1];
        expect(w.x === 0 || w.y === 0 || w.x === COLS - 1 || w.y === ROWS - 1).toBe(true);
        expect(Math.abs(w.x - s.x) + Math.abs(w.y - s.y)).toBeGreaterThan(1);
        expect(w.t).toBe(WARN_MS);
      }
      for (const p of s.prowlers) expect(p.movedAt).toBeGreaterThanOrEqual(FIRST_SPAWN_MS + WARN_MS - 16);
      if (s.over) break;
    }
    expect(markers).toBeGreaterThan(3);
    expect(caught + markers).toBeGreaterThan(0);
  });

  test('Prowlers leave the board in the end, and Sowers only sow on empty squares', () => {
    const s = rigged();
    s.cells[2] = null;
    s.x = START_X;
    s.y = ROWS - 1;
    const p = prowler(s, 0, 0, 1, 'sower');
    for (let i = 0; i < 40 && s.prowlers.includes(p); i++) s.step(s.pace.stepMs);
    expect(s.prowlers).not.toContain(p);
    for (const c of s.cells) if (c) expect(c.value).toBeGreaterThan(0);
  });

  test('the same seed plays out the same', () => {
    const run = () => {
      const s = new GobbleSim(42, 9);
      const log: string[] = [];
      for (let i = 0; i < 1500; i++) {
        if (i % 40 === 0) s.move((i / 40) % 4 as 0 | 1 | 2 | 3);
        if (i % 55 === 0) s.eat();
        s.step(16);
      }
      log.push(JSON.stringify([s.score, s.lives, s.board, s.prowlers.map((p) => [p.x, p.y, p.kind]), s.cells]));
      return log.join();
    };
    expect(run()).toBe(run());
  });
});

describe('storage', () => {
  beforeEach(() => {
    const mem = new Map<string, string>();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
      clear: () => mem.clear(),
      key: () => null,
      length: 0,
    };
  });

  test('round trip and reset', () => {
    const p = loadGobble();
    expect(recordGame(p, 120, 3, 20)).toBe(0);
    expect(recordGame(p, 80, 5, 12)).toBe(120);
    expect(loadGobble()).toEqual({ best: 120, bestBoard: 5, bestEaten: 20, runs: 2 });
    expect(localStorage.getItem(GOBBLE_KEY)).not.toBeNull();
    resetGobble(p);
    expect(loadGobble()).toEqual({ best: 0, bestBoard: 0, bestEaten: 0, runs: 0 });
  });
});

test('the first tip is in the help card', () => {
  expect(HELP.gobble.tips).toContain(FIRST_TIP);
});
