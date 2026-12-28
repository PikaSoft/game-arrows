import { describe, expect, test } from 'vitest';
import { AIM_MAX, aimAt, direction, LAUNCH_X, trace } from '../src/games/bubbles/core/aim';
import { Board, CELLS, COLS, FIELD_W, ROWS } from '../src/games/bubbles/core/board';
import { BubblesGame, EMPTY_BONUS, EndlessSave } from '../src/games/bubbles/core/game';
import { BOMB, BubblesLevel, DUCK, EMPTY, STONE, WILD } from '../src/games/bubbles/core/types';
import { validSave } from '../src/games/bubbles/game/storage';

const at = (r: number, c: number) => r * COLS + c;
const level = (rows: string[], over: Partial<BubblesLevel> = {}): BubblesLevel => ({
  number: 99,
  start: Board.parse(rows).cells,
  colours: [0, 1, 2],
  goal: 'clear',
  target: 0,
  specials: { bomb: 0, wild: 0 },
  seed: 5,
  par: 4,
  limit: 8,
  winning: [],
  difficulty: 'Easy',
  ...over,
});
/** A play with chosen bubbles in the launcher. */
const play = (l: BubblesLevel, current: number, next = current) => Object.assign(BubblesGame.level(l), { current, next });
/** An aim that lands on this cell. */
const aimFor = (g: BubblesGame, cell: number) => {
  for (let a = -AIM_MAX; a <= AIM_MAX; a++) if (trace(g.board, a).cell === cell) return a;
  throw new Error(`nothing lands on ${cell}`);
};

describe('board', () => {
  test('neighbours are exactly the cells one bubble away, whichever rows are shifted', () => {
    for (const parity of [0, 1]) {
      const b = new Board([], parity);
      for (let i = 0; i < CELLS; i++) {
        const near = b.cells.flatMap((_, j) => (j !== i && Math.abs(Math.hypot(b.x(i) - b.x(j), b.y(i) - b.y(j)) - 1) < 1e-6 ? [j] : []));
        expect(b.neighbours(i).sort((x, y) => x - y)).toEqual(near);
      }
    }
  });

  test('two stay, three pop', () => {
    const two = Board.parse(['a.b']);
    expect(two.land(at(0, 1), 0).popped).toHaveLength(0);
    expect(two.cells[at(0, 1)]).toBe(0);
    const three = Board.parse(['aa.b']);
    expect(three.land(at(0, 2), 0).popped.map((g) => g.cell).sort()).toEqual([0, 1, 2]);
    expect(three.cells[at(0, 3)]).toBe(1);
  });

  test('what loses its hold drops, stones and ducklings included', () => {
    const b = Board.parse(['aa.....b', 'c......b', '#', 'D']);
    const r = b.land(at(0, 2), 0);
    expect(r.popped).toHaveLength(3);
    expect(r.dropped.map((g) => g.kind)).toEqual([2, STONE, DUCK]);
    expect(b.count(1)).toBe(2);
  });

  test('a bomb clears what is within two, but not stones', () => {
    const b = Board.parse(['abcab.cabc', '....#D']);
    const r = b.land(at(0, 5), BOMB);
    expect(r.popped.map((g) => g.cell).sort((x, y) => x - y)).toEqual([3, 4, 5, 6, 7, at(1, 5)]);
    // The stone hung from what the bomb cleared.
    expect(r.dropped).toEqual([{ cell: at(1, 4), kind: STONE }]);
    expect(b.count(BOMB)).toBe(0);
    const held = Board.parse(['a.....b..b', '......#.b.', '.......bb.']);
    held.land(at(0, 5), BOMB);
    expect(held.count(STONE)).toBe(1);
  });

  test('a rainbow pops every colour it touches, or stays and matches any', () => {
    const b = Board.parse(['aab.cc', '......']);
    expect(b.land(at(0, 3), WILD).popped).toHaveLength(4);
    expect(b.count(0)).toBe(2);
    const alone = Board.parse(['a....b']);
    expect(alone.land(at(0, 3), WILD).popped).toHaveLength(0);
    expect(alone.land(at(0, 4), 1).popped).toHaveLength(3);
  });

  test('a new row moves everything down one and keeps neighbours together', () => {
    const b = Board.parse(['ab', 'c']);
    const before = b.neighbours(at(1, 0)).includes(at(0, 1));
    b.push(Array.from({ length: COLS }, () => 2));
    expect(b.cells.slice(at(1, 0), at(1, 2))).toEqual([0, 1]);
    expect(b.neighbours(at(2, 0)).includes(at(1, 1))).toBe(before);
  });
});

describe('aiming', () => {
  test('directions are one long and always go up', () => {
    for (let a = -AIM_MAX; a <= AIM_MAX; a += 50) {
      const [x, y] = direction(a);
      expect(Math.hypot(x, y)).toBeCloseTo(1, 10);
      expect(y).toBeLessThan(-0.1);
      expect(Math.sign(x)).toBe(Math.sign(a));
    }
  });

  test('a pointer above the launcher aims at itself, and one below calls it off', () => {
    expect(aimAt(LAUNCH_X, 3)).toBe(0);
    expect(aimAt(LAUNCH_X, 13.4)).toBeNull();
    const [x, y] = direction(aimAt(LAUNCH_X + 4, 5)!);
    const up = trace(new Board([]), 0).path[0][1] - 5;
    expect(x / -y).toBeCloseTo(4 / up, 1);
  });

  test('shots bounce off the walls, stay inside, and always settle on an empty held cell', () => {
    const b = Board.parse(['abcabcabca', 'ab.cc.abc.', '.a..b..c..', '.b.....a..']);
    let bounced = 0;
    for (let a = -AIM_MAX; a <= AIM_MAX; a += 7) {
      const { path, cell } = trace(b, a);
      if (path.length > 2) bounced++;
      for (const [x] of path) {
        expect(x).toBeGreaterThanOrEqual(0.5 - 1e-9);
        expect(x).toBeLessThanOrEqual(FIELD_W - 0.5 + 1e-9);
      }
      expect(b.cells[cell]).toBe(EMPTY);
      expect(cell < COLS || b.neighbours(cell).some((i) => b.cells[i] !== EMPTY)).toBe(true);
    }
    expect(bounced).toBeGreaterThan(10);
  });

  test('an empty board catches shots in the top row', () => {
    for (let a = -AIM_MAX; a <= AIM_MAX; a += 60) expect(trace(new Board([]), a).cell).toBeLessThan(COLS);
  });
});

describe('levels', () => {
  test('clearing the board wins, and dropped bubbles score double', () => {
    const g = play(level(['....aa....', '....b.....']), 0);
    const r = g.shoot(aimFor(g, at(0, 6)))!;
    expect([r.popped.length, r.dropped.length, r.points]).toEqual([3, 1, 50]);
    expect([g.won, g.over, g.shots, g.stars()]).toEqual([true, true, 1, 3]);
    expect(g.shoot(0)).toBeNull();
  });

  test('freeing every duckling wins with bubbles left over', () => {
    const g = play(level(['b...aa....', '....D.....'], { goal: 'ducks' }), 0);
    expect(g.left).toBe(1);
    g.shoot(aimFor(g, at(0, 6)));
    expect(g.won).toBe(true);
    expect(g.board.empty).toBe(false);
  });

  test('a score goal is met by points', () => {
    const g = play(level(['b...aa....'], { goal: 'score', target: 30 }), 0);
    g.shoot(0);
    expect(g.won).toBe(true);
  });

  test('running out of bubbles loses, and the last one can not be swapped', () => {
    const g = play(level(['aabbccaabb'], { limit: 2 }), WILD, STONE);
    expect(g.swap()).toBe(true);
    expect([g.current, g.next]).toEqual([STONE, WILD]);
    g.shoot(0);
    expect(g.canSwap).toBe(false);
    expect(g.swap()).toBe(false);
    g.current = STONE;
    g.shoot(0);
    expect([g.over, g.won]).toEqual([true, false]);
  });

  test('a bubble below the line loses', () => {
    const column = Array.from({ length: ROWS }, (_, r) => (r % 2 ? '....b.....' : '.....a....'));
    const g = play(level(column), 2);
    const r = g.shoot(0)!;
    expect(r.cell).toBeGreaterThanOrEqual(ROWS * COLS);
    expect([g.over, g.won]).toEqual([true, false]);
  });

  test('the launcher never deals a colour that is gone', () => {
    const g = play(level(['b...aa...b']), 0, 0);
    g.shoot(0);
    expect([g.current, g.next]).toEqual([1, 1]);
  });

  test('hints and shots over par cost stars', () => {
    const g = BubblesGame.level(level(['a']));
    g.shots = 5;
    expect(g.stars()).toBe(2);
    g.hints = 0;
    expect(g.stars()).toBe(1);
  });
});

describe('endless', () => {
  test('misses bring in rows until the line is crossed', () => {
    const g = BubblesGame.endless(3);
    expect(g.board.depth).toBe(6);
    let rows = 0;
    while (!g.over) {
      g.current = STONE;
      rows += g.shoot(g.shots % 2 ? 300 : -300)!.rows;
      if (g.shots === 4) expect(rows).toBe(0);
      if (g.shots === 5) expect(rows).toBe(1);
      expect(g.shots).toBeLessThan(100);
    }
    expect(g.board.crossed).toBe(true);
  });

  test('emptying the board earns a bonus and brings rows straight back', () => {
    const g = BubblesGame.endless(3);
    g.board.cells = Board.parse(['....aa....']).cells;
    g.current = 0;
    const r = g.shoot(0)!;
    expect(r.points).toBe(30 + EMPTY_BONUS);
    expect(r.rows).toBe(3);
    expect(g.board.depth).toBe(3);
  });

  test('a saved game carries on exactly as it would have', () => {
    const a = BubblesGame.endless(11);
    for (let k = 0; k < 9; k++) a.shoot(k * 97 - 400);
    const saved = validSave(JSON.parse(JSON.stringify(a.save())) as EndlessSave)!;
    const b = BubblesGame.endless(0, saved);
    for (let k = 0; k < 12; k++) expect(b.shoot(k * 83 - 450)).toEqual(a.shoot(k * 83 - 450));
    expect(b.save()).toEqual(a.save());
  });

  test('a broken save is ignored', () => {
    const s = BubblesGame.endless(1).save();
    expect(validSave(s)).toBe(s);
    expect(validSave({ ...s, cells: s.cells.slice(1) })).toBeNull();
    expect(validSave({ ...s, current: 42 })).toBeNull();
    expect(validSave(null)).toBeNull();
  });
});
