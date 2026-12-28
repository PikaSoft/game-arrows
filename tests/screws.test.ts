import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screwsStars } from '../src/games/screws/core/difficulty';
import { ScrewsSim } from '../src/games/screws/core/sim';
import { playScrews, solveScrews } from '../src/games/screws/core/solver';
import { PlateSpec, Pt, ScrewsLayout, ScrewsLevel } from '../src/games/screws/core/types';
import { ScrewsSession } from '../src/games/screws/game/session';
import { loadScrews, recordScrewsClear, resetScrews } from '../src/games/screws/game/storage';

const bar = (a: Pt, b: Pt, layer = 0, ...more: Pt[]): PlateSpec => ({ layer, colour: 0, parts: [[a, b]], holes: [a, b, ...more] });
const board = (holes: Pt[], screws: number[], plates: PlateSpec[]): ScrewsLayout => ({ cols: 6, rows: 7, holes, screws, plates });

/** One bar across the board with two free holes above it. */
const ONE = board([[0, 0], [5, 0], [1, 2], [4, 2]], [2, 3], [bar([1, 2], [4, 2])]);

describe('plates', () => {
  it('stay put on two screws', () => {
    const s = new ScrewsSim(ONE);
    expect(s.asleep).toBe(true);
    expect(s.plates[0].pins.length).toBe(2);
    expect(s.stuck).toBe(false);
  });

  it('swing down and settle on one', () => {
    const s = new ScrewsSim(ONE);
    expect(s.move(2, 0)).toBe(true);
    s.settle();
    const [p] = s.plates;
    expect(p.x).toBeCloseTo(4, 0);
    expect(p.y).toBeCloseTo(3.5, 1);
    expect(p.c * p.c + p.s * p.s).toBeCloseTo(1, 9);
  });

  it('never balance upright on a screw', () => {
    const s = new ScrewsSim(board([[2, 1], [2, 3], [5, 0]], [0, 1], [bar([2, 1], [2, 3])]));
    s.move(0, 2);
    s.settle();
    expect(s.plates[0].y).toBeGreaterThan(3.5);
  });

  it('fall off with none', () => {
    expect(playScrews(ONE, [{ from: 2, to: 0 }, { from: 3, to: 1 }]).won).toBe(true);
  });

  it('get caught on screws that do not go through them', () => {
    const l = board([[0, 1], [5, 1], [1, 4], [4, 4], [0, 0], [5, 0]], [0, 1, 2, 3], [bar([0, 1], [5, 1]), bar([1, 4], [4, 4], 1)]);
    const s = new ScrewsSim(l);
    // Both screws go at nearly the same time, so the bar drops level.
    s.move(0, 4);
    s.move(1, 5);
    s.settle();
    const top = s.plates.find((p) => p.id === 0)!;
    expect(top.pins.length).toBe(0);
    expect(top.y).toBeCloseTo(4 - 0.62, 1);
    s.move(2, 0);
    s.settle();
    s.move(3, 1);
    s.settle();
    expect(s.plates.some((p) => p.id === 0)).toBe(false);
  });

  it('bump into plates on their own layer only', () => {
    const at = (layer: number) => {
      const s = new ScrewsSim(board([[1, 1], [4, 1], [1, 4], [4, 4], [0, 0], [5, 0]], [0, 1, 2, 3], [bar([1, 1], [4, 1]), { ...bar([1, 4], [4, 4], layer), holes: [[1, 4], [4, 4]] }]));
      s.move(0, 4);
      for (let i = 0; i < 20; i++) s.step();
      s.settle();
      return s.plates[0].y;
    };
    // Hanging from (4, 1) the bar reaches down to row 4, where the other bar is.
    expect(at(1)).toBeGreaterThan(at(0) + 0.02);
  });
});

describe('holes', () => {
  it('refuse a screw while a plate covers them', () => {
    const s = new ScrewsSim(board([[0, 0], [1, 2], [2, 2], [4, 2]], [1, 3], [bar([1, 2], [4, 2])]));
    expect(s.open(2)).toBe(false);
    expect(s.move(1, 2)).toBe(false);
    expect(s.open(0)).toBe(true);
    s.move(1, 0);
    s.settle();
    expect(s.open(2)).toBe(true);
  });

  it('pin a plate whose own hole lines up', () => {
    const s = new ScrewsSim(board([[0, 0], [1, 2], [2, 2], [4, 2]], [1, 3], [bar([1, 2], [4, 2], 0, [2, 2])]));
    expect(s.holdsNothing(2)).toBe(false);
    expect(s.move(1, 2)).toBe(true);
    s.settle();
    expect(s.plates[0].pins.map((p) => p.hole).sort()).toEqual([2, 3]);
    expect(s.plates[0].y).toBe(2);
  });

  it('leave the board stuck when all are covered', () => {
    const s = new ScrewsSim(board([[1, 2], [2, 2], [4, 2]], [0, 2], [bar([1, 2], [4, 2])]));
    expect(s.stuck).toBe(true);
  });

  it('take only a move from a screw to an empty hole', () => {
    const s = new ScrewsSim(ONE);
    expect(s.move(0, 1)).toBe(false);
    expect(s.move(2, 3)).toBe(false);
    expect(s.move(2, 9)).toBe(false);
  });
});

describe('repeatability', () => {
  it('the same moves from rest always end the same, however long the wait', () => {
    const a = new ScrewsSim(ONE);
    const b = a.clone();
    for (let i = 0; i < 500; i++) b.step();
    for (const s of [a, b]) {
      s.move(2, 0);
      s.settle();
    }
    expect(b.plates[0].x).toBe(a.plates[0].x);
    expect(b.plates[0].c).toBe(a.plates[0].c);
  });

  it('a clone does not disturb the original', () => {
    const a = new ScrewsSim(ONE);
    const b = a.clone();
    b.move(2, 0);
    b.settle();
    expect(a.plates[0].pins.length).toBe(2);
    expect(a.plates[0].y).toBe(2);
    expect(a.screwed).toEqual([false, false, true, true]);
  });
});

const levelOf = (l: ScrewsLayout): ScrewsLevel => {
  const { moves } = solveScrews(l, 1e6)!;
  return { ...l, number: 9, difficulty: 'Easy', par: moves.length, solution: moves, luck: 1 };
};

describe('solver', () => {
  it('finds the fewest moves', () => {
    expect(solveScrews(ONE, 1e6)!.moves.length).toBe(2);
  });
  it('says so when there is no way', () => {
    expect(solveScrews(board([[1, 2], [2, 2], [4, 2]], [0, 2], [bar([1, 2], [4, 2])]), 1e6)).toBeNull();
  });
  it('gives up when the budget is spent', () => {
    expect(solveScrews(ONE, 10)).toBeNull();
  });
});

describe('session', () => {
  it('counts moves, and undo takes them back', () => {
    const s = new ScrewsSession(levelOf(ONE));
    expect(s.undo()).toBe(false);
    s.move(2, 0);
    s.sim.settle();
    expect(s.moves).toBe(1);
    expect(s.undo()).toBe(true);
    expect(s.moves).toBe(0);
    expect(s.sim.plates[0].pins.length).toBe(2);
  });

  it('hints win from anywhere, rewinding first when off the route', () => {
    const s = new ScrewsSession(levelOf(ONE));
    const first = s.level.solution[0];
    // Same screw, other hole: not the solution's move.
    s.move(first.from, first.to === 0 ? 1 : 0);
    expect(s.hint()).toBeNull();
    expect(s.hintsUsed).toBe(0);
    s.sim.settle();
    const h = s.hint()!;
    expect(h).toMatchObject({ ...first, rewound: 1 });
    s.move(h.from, h.to);
    s.sim.settle();
    const g = s.hint()!;
    expect(g.rewound).toBe(0);
    s.move(g.from, g.to);
    s.sim.settle();
    expect(s.sim.won).toBe(true);
    expect(s.stars).toBe(1);
  });

  it('restart keeps used hints', () => {
    const s = new ScrewsSession(levelOf(ONE));
    s.hint();
    s.move(2, 0);
    s.restart();
    expect([s.moves, s.hintsUsed, s.sim.plates[0].pins.length]).toEqual([0, 1, 2]);
  });

  it('gives stars by moves and hints', () => {
    expect(screwsStars(8, 8, 0)).toBe(3);
    expect(screwsStars(10, 8, 0)).toBe(2);
    expect(screwsStars(11, 8, 0)).toBe(1);
    expect(screwsStars(8, 8, 1)).toBe(2);
    expect(screwsStars(8, 8, 3)).toBe(1);
  });
});

describe('storage', () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v) });
  });

  it('keeps the best of each, and survives a reload', () => {
    const p = loadScrews();
    recordScrewsClear(p, 1, 2, 9, 5000);
    recordScrewsClear(p, 1, 3, 7, 8000);
    const q = loadScrews();
    expect(q.levels[1]).toEqual({ stars: 3, bestMoves: 7, bestMs: 5000 });
    expect([q.unlocked, q.current]).toEqual([2, 2]);
    resetScrews(q);
    expect(loadScrews()).toEqual({ unlocked: 1, current: 1, levels: {} });
  });
});
