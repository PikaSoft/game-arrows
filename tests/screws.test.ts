import { describe, expect, it } from 'vitest';
import { Rng } from '../src/shared/rng';
import { screwSpecFor } from '../src/games/screws/core/difficulty';
import { CLEAR, fitOf, hangingOff } from '../src/games/screws/core/fit';
import { modelFor } from '../src/games/screws/core/levels';
import { MODELS } from '../src/games/screws/core/models';
import { box, cast, cyl, HEAD, place, targetOf } from '../src/games/screws/core/solids';
import { buildScrewLevel } from '../src/games/screws/core/levels';
import { Session } from '../src/games/screws/game/session';
import { moves } from '../src/games/yarn/core/rules';
import { add, norm, sub, V3 } from '../src/games/yarn/core/surface';

const sample = [1, 2, 3, 6, 17, 29, 38].map(buildScrewLevel);

describe('screw solids', () => {
  it('casts rays at a placed box from both sides', () => {
    const t = targetOf(place(box(2, 1, 1), [0, 3, 0], [0, 90, 0]));
    // Turned a quarter, its long side runs along z.
    expect(cast(t, [5, 3, 0], [-1, 0, 0])).toBeCloseTo(4.5);
    expect(cast(t, [0, 3, 5], [0, 0, -1])).toBeCloseTo(4);
    expect(cast(t, [0, 3, 0], [0, 1, 0])).toBeCloseTo(0.5);
    expect(cast(t, [5, 5, 0], [-1, 0, 0])).toBe(Infinity);
  });

  it('seats screws on the surface, clear of the edges', () => {
    for (const s of [box(1, 0.5, 0.4), cyl(0.5, 0.6)]) {
      const t = targetOf(s);
      expect(s.seats.length).toBeGreaterThan(3);
      for (const seat of s.seats) expect(cast(t, add(seat.at, seat.out, 0.5), [-seat.out[0], -seat.out[1], -seat.out[2]])).toBeCloseTo(0.5, 1);
    }
  });
});

describe('screw models', () => {
  it.each(MODELS.map((m) => [m.id, m] as const))('%s: comes apart completely, with every screw in reach', (_, model) => {
    const fit = fitOf(model);
    model.parts.forEach((p, i) => {
      // A part with no screws at all would drop off at the start.
      const held = [...hangingOff(fit.carries, fit.falls[i])].some((q) => fit.byPart[q].length);
      expect(held, p.name).toBe(true);
      if (p.most) expect(fit.byPart[i].length, p.name).toBeGreaterThan(0);
    });

    const gone = new Set<number>();
    const left = new Set(fit.spots.keys());
    const eyes: V3[] = [];
    for (let a = 0; a < 16; a++) for (const y of [-0.5, -0.15, 0.2, 0.55, 0.95]) {
      const r = Math.sqrt(1 - y * y) * 12;
      eyes.push([Math.sin((a / 16) * 6.283) * r, y * 12, Math.cos((a / 16) * 6.283) * r]);
    }
    while (left.size) {
      const free = [...left].filter((i) => fit.spots[i].behind.every((q) => gone.has(q)));
      expect(free.length).toBeGreaterThan(0);
      for (const i of free) {
        // Someone looking from the right side can see it.
        const s = fit.spots[i];
        const head = add(s.at, s.out, 0.09);
        const seen = eyes.some((eye) => {
          const d = sub(head, eye);
          const far = Math.hypot(...d);
          return fit.targets.every((t, q) => gone.has(q) || cast(t, eye, norm(d)) > far - 0.02);
        });
        expect(seen, `${model.parts[s.part].name} screw ${i}`).toBe(true);
      }
      free.forEach((i) => left.delete(i));
      model.parts.forEach((_, q) => {
        const hung = hangingOff(fit.carries, fit.falls[q]);
        if (![...left].some((i) => hung.has(fit.spots[i].part))) gone.add(q);
      });
    }
    expect(gone.size).toBe(model.parts.length);
  });

  it('keeps heads on one part from touching', () => {
    for (const m of MODELS) {
      const { spots, byPart } = fitOf(m);
      for (const own of byPart) for (const i of own) for (const j of own) {
        if (i < j) expect(Math.hypot(...sub(spots[i].at, spots[j].at))).toBeGreaterThan(HEAD * 2.4);
      }
    }
    expect(CLEAR).toBeGreaterThan(0.4);
  });
});

describe('screw levels', () => {
  it('builds the same level twice', () => {
    expect(buildScrewLevel(17)).toEqual(sample[4]);
  });

  it('has a solution that takes everything apart, a part only after its screws', () => {
    for (const l of sample) {
      const s = new Session(l);
      const parts = s.model.parts.map((_, i) => i);
      expect(parts.some((i) => s.hasFallen(i))).toBe(false);
      const { spots } = fitOf(s.model);
      for (const i of l.solution) {
        expect(spots[l.spots[i]].behind.every((p) => s.hasFallen(p))).toBe(true);
        expect(s.tap(i)).toBeInstanceOf(Array);
      }
      expect(s.won).toBe(true);
      expect(parts.every((i) => s.hasFallen(i))).toBe(true);
    }
  });

  it('has screws for exactly its boxes', () => {
    for (const l of sample) {
      const count = new Map<number, number>();
      for (const c of l.layers.flat()) count.set(c, (count.get(c) ?? 0) + 1);
      for (const c of l.queue) count.set(c, count.get(c)! - 3);
      expect([...count.values()].every((c) => c === 0)).toBe(true);
      expect(new Set(l.spots).size).toBe(l.spots.length);
    }
  });

  it('gets harder, near its targets', () => {
    for (const l of sample) expect(Math.abs(l.score! - screwSpecFor(l.number).target)).toBeLessThan(0.25);
    expect(sample[5].score!).toBeGreaterThan(sample[3].score! + 0.3);
  });

  it('shows every model before repeating one', () => {
    const count = MODELS.length;
    for (let run = 1; run < 8; run++) {
      expect(new Set(Array.from({ length: count }, (_, i) => modelFor(run * count + i).id)).size).toBe(count);
      expect(modelFor(run * count).id).not.toBe(modelFor(run * count - 1).id);
    }
  });
});

describe('screw session', () => {
  it('charges a star for the extra hole and the extra box, and undo gives them back', () => {
    const s = new Session(sample[4]);
    const before = JSON.stringify(s.state);
    expect(s.openHole()).toBe(true);
    expect(s.openHole()).toBe(false);
    expect(s.state.held.length).toBe(6);
    expect(s.stars()).toBe(2);
    s.openExtra();
    expect(s.stars()).toBe(1);
    s.undo();
    s.undo();
    expect(s.stars()).toBe(3);
    expect(JSON.stringify(s.state)).toBe(before);
  });

  it('uses the sixth hole', () => {
    // Fill the holes with whatever goes into them until nothing more fits.
    const s = new Session(sample[6]);
    const rng = new Rng(3);
    while (!s.stuck && !s.won) s.tap(rng.pick(moves(s.level, s.state)));
    expect(s.stuck).toBe(true);
    s.openHole();
    expect(s.stuck).toBe(false);
  });

  it('says what blocks a screw', () => {
    const l = sample[3];
    const s = new Session(l);
    const covered = l.under.findIndex((u) => u.length > 0);
    expect(s.tap(covered)).toBe('covered');
  });
});
