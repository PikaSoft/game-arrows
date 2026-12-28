import { beforeEach, describe, expect, test, vi } from 'vitest';
import { pinsScore, pinsStars, ratePins } from '../src/games/pins/core/difficulty';
import { crosses, PinsSim, StepEvents } from '../src/games/pins/core/sim';
import { BURST, Item, Pin, PinsLayout, Seg, Spike } from '../src/games/pins/core/types';
import { loadPins, PINS_KEY, recordPinsClear, resetPins } from '../src/games/pins/game/storage';

/** A plain tank: straight sides, a funnel from y = 6 and a neck down to y = 9. */
const WALLS: Seg[] = [
  { x1: -0.12, y1: 0, x2: -0.12, y2: 6 },
  { x1: 8.12, y1: 0, x2: 8.12, y2: 6 },
  { x1: -0.12, y1: 6, x2: 2.83, y2: 7.7 },
  { x1: 8.12, y1: 6, x2: 5.17, y2: 7.7 },
  { x1: 2.83, y1: 7.7, x2: 2.83, y2: 9 },
  { x1: 5.17, y1: 7.7, x2: 5.17, y2: 9 },
];
const NECK: Pin = { x1: 2, y1: 7.85, x2: 5.5, y2: 7.85 };
const floor = (y: number): Pin => ({ x1: -1, y1: y, x2: 8.3, y2: y });
const tank = (items: Item[], pins: Pin[] = [NECK], spikes: Spike[] = []): PinsLayout => ({ walls: WALLS, pins, spikes, items, neckY: 9, cupY: 10 });
const row = (n: number, y: number, colour: number, x = 0.5): Item[] => Array.from({ length: n }, (_, i) => ({ kind: 'ball', x: x + i * 0.5, y, colour }));
const spike = (x: number, y: number, pin: number): Spike => ({ pin, x1: x, y1: y, x2: x, y2: y - 0.95 });

/** Run to rest, gathering what happened. */
function run(sim: PinsSim, each?: () => void): StepEvents {
  const all: StepEvents = { coloured: 0, saved: [], bursts: [], blasts: [], destroyed: [], settled: false };
  while (!sim.asleep && !sim.failed) {
    const ev = sim.step();
    all.coloured += ev.coloured;
    all.saved.push(...ev.saved);
    all.bursts.push(...ev.bursts);
    all.blasts.push(...ev.blasts);
    all.destroyed.push(...ev.destroyed);
    each?.();
  }
  return all;
}

describe('physics', () => {
  test('a heavy pile rests on a pin and nothing gets through pins or walls', () => {
    const items = [...Array(9)].flatMap((_, r) => row(14, 0.4 + r * 0.5, 1, 0.4 + (r % 2) * 0.2));
    const sim = new PinsSim(tank(items, [floor(5), NECK]));
    run(sim, () => {
      for (const b of sim.bodies) {
        expect(b.y).toBeLessThan(5);
        expect(b.x).toBeGreaterThan(-0.12);
        expect(b.x).toBeLessThan(8.12);
      }
    });
    expect(sim.asleep).toBe(true);
    expect(sim.bodies.length).toBe(items.length);
    sim.pull(0);
    run(sim, () => sim.bodies.forEach((b) => expect(b.y).toBeLessThan(7.85)));
    expect(sim.bodies.length).toBe(items.length);
    sim.pull(1);
    run(sim);
    expect(sim.saved).toBe(items.length);
    expect(sim.finished).toBe(true);
  });

  test('waiting changes nothing once the tank is at rest', () => {
    const play = (wait: number) => {
      const sim = new PinsSim(tank([...row(14, 2, 0), ...row(12, 6, 2, 1)], [floor(3), NECK]));
      for (const i of [0, 1]) {
        run(sim);
        for (let k = 0; k < wait; k++) sim.step();
        sim.pull(i);
      }
      for (let k = 0; k < 60; k++) sim.step();
      return sim.bodies.map((b) => [b.id, b.x, b.y, b.colour]);
    };
    expect(play(500)).toEqual(play(0));
  });

  test('a copy plays on by itself', () => {
    const sim = new PinsSim(tank(row(10, 6, 1, 1.5)));
    run(sim);
    const copy = sim.clone();
    copy.pull(0);
    run(copy);
    expect(copy.saved).toBe(10);
    expect(sim.saved).toBe(0);
    expect(sim.pulled).toEqual([false]);
  });

  test('a pin can only be pulled once', () => {
    const sim = new PinsSim(tank(row(3, 6, 1, 3)));
    expect(sim.pull(0)).toBe(true);
    expect(sim.pull(0)).toBe(false);
    expect(sim.pull(7)).toBe(false);
  });

  test('crossing lines', () => {
    const s = { x1: 0, y1: 0, x2: 4, y2: 0 };
    expect(crosses(2, -1, 2, 1, s)).toBe(true);
    expect(crosses(5, -1, 5, 1, s)).toBe(false);
    expect(crosses(1, 1, 3, 2, s)).toBe(false);
  });
});

describe('rules', () => {
  test('colour spreads through touching grey balls, but not through a pin', () => {
    const sim = new PinsSim(tank([...row(15, 2.6, 3), ...row(12, 6, 0, 1.2)], [floor(3), NECK]));
    run(sim);
    expect(sim.bodies.filter((b) => !b.colour).length).toBe(12);
    sim.pull(0);
    expect(run(sim).coloured).toBe(12);
    expect(sim.bodies.every((b) => b.colour === 3)).toBe(true);
  });

  test('a grey ball in the cup fails', () => {
    const sim = new PinsSim(tank(row(5, 6, 0, 3)), 3);
    run(sim);
    sim.pull(0);
    run(sim);
    expect(sim.failed).toBe('grey');
    expect(sim.pull(0)).toBe(false);
  });

  test('a big ball bursts on a spike, and only there', () => {
    const big: Item = { kind: 'big', x: 2, y: 1.8, colour: 4 };
    const plain = new PinsSim(tank([big], [floor(3), floor(5), NECK]));
    run(plain);
    plain.pull(0);
    expect(run(plain).bursts.length).toBe(0);
    const spiked = new PinsSim(tank([big], [floor(3), floor(5), NECK], [spike(2, 5, 1)]));
    run(spiked);
    spiked.pull(0);
    expect(run(spiked).bursts.length).toBe(1);
    expect(spiked.bodies.length).toBe(BURST);
    expect(spiked.bodies.every((b) => b.colour === 4 && b.kind === 'ball')).toBe(true);
    expect(spiked.loose).toBe(plain.loose);
  });

  test('a big ball does not fit through the neck', () => {
    const sim = new PinsSim(tank([{ kind: 'big', x: 4, y: 5, colour: 1 }]), 12);
    run(sim);
    sim.pull(0);
    run(sim);
    expect(sim.saved).toBe(0);
    expect(sim.failed).toBe('lost');
  });

  test('a spike leaves with its pin', () => {
    const sim = new PinsSim(tank([{ kind: 'bomb', x: 2, y: 2.4, colour: 0 }], [floor(3), floor(5), NECK], [spike(2, 5, 1)]));
    run(sim);
    sim.pull(1);
    run(sim);
    sim.pull(0);
    expect(run(sim).blasts.length).toBe(0);
  });

  test('a pin shields balls from a bomb set off on a spike', () => {
    const items: Item[] = [{ kind: 'bomb', x: 4, y: 2.4, colour: 0 }, ...row(14, 5.6, 1)];
    const sim = new PinsSim(tank(items, [floor(3), floor(5), NECK], [spike(4, 5, 1)]));
    run(sim);
    sim.pull(0);
    const ev = run(sim);
    expect(ev.blasts.length).toBe(1);
    expect(ev.destroyed.length).toBe(0);
    expect(sim.loose).toBe(14);
  });

  test('a bomb that lands on balls destroys the ones near it', () => {
    const sim = new PinsSim(tank([{ kind: 'bomb', x: 1, y: 2.4, colour: 0 }, ...row(15, 4.6, 1)], [floor(3), floor(5), NECK]));
    run(sim);
    sim.pull(0);
    const ev = run(sim);
    expect(ev.blasts.length).toBe(1);
    expect(ev.destroyed.length).toBeGreaterThan(2);
    expect(sim.loose).toBe(15 - ev.destroyed.length);
    expect(sim.loose).toBeGreaterThan(3);
  });

  test('losing too many balls fails, and so does a bomb in the cup', () => {
    const sim = new PinsSim(tank([{ kind: 'bomb', x: 4, y: 2.4, colour: 0 }, ...row(5, 4.6, 1, 3)], [floor(3), floor(5), NECK]), 5);
    run(sim);
    sim.pull(0);
    run(sim);
    expect(sim.failed).toBe('lost');
    const loose = new PinsSim(tank([{ kind: 'bomb', x: 4, y: 7, colour: 0 }]));
    run(loose);
    loose.pull(0);
    run(loose);
    expect(loose.failed).toBe('bomb');
  });

  test('the player can stop once the goal is met and everything is at rest', () => {
    const sim = new PinsSim(tank([...row(8, 6, 1, 2), ...row(4, 2.6, 0)], [floor(3), NECK]), 6);
    run(sim);
    expect(sim.canStop).toBe(false);
    sim.pull(1);
    run(sim);
    expect(sim.saved).toBe(8);
    expect(sim.canStop).toBe(true);
    expect(sim.finished).toBe(false);
  });
});

test('stars and labels', () => {
  expect([100, 95, 94, 85, 84, 70].map((n) => pinsStars(n, 100))).toEqual([3, 3, 2, 2, 1, 1]);
  expect([0.5, 0.2, 0.1, 0].map(ratePins)).toEqual(['Easy', 'Medium', 'Hard', 'Super Hard']);
  expect(pinsScore(0.1, true)).toBeGreaterThan(pinsScore(0.1, false));
});

describe('storage', () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) });
  });
  test('keeps the best of each clear, and resets', () => {
    const p = loadPins();
    recordPinsClear(p, 1, 2, 88, 9000);
    const again = recordPinsClear(p, 1, 1, 75, 5000);
    expect(again).toMatchObject({ newBestSaved: false, newBestTime: true });
    expect(loadPins()).toEqual({ unlocked: 2, current: 2, levels: { 1: { stars: 2, bestSaved: 88, bestMs: 5000 } } });
    resetPins(p);
    expect(loadPins()).toEqual({ unlocked: 1, current: 1, levels: {} });
    localStorage.setItem(PINS_KEY, '{oops');
    expect(loadPins().unlocked).toBe(1);
  });
});
