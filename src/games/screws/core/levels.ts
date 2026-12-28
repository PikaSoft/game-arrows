import { Rng } from '../../../shared/rng';
import { COLOURS } from '../../yarn/core/models';
import { makeQueue } from '../../yarn/core/levels';
import { isCovered, layersLeft, pull, Puzzle, start } from '../../yarn/core/rules';
import { stuckShare } from '../../yarn/core/solver';
import { FILL } from '../../yarn/core/types';
import { rateScrews, screwSpecFor, ScrewSpec, TUTORIAL_COUNT } from './difficulty';
import { Fit, fitOf, hangingOff } from './fit';
import { MODELS, ScrewModel } from './models';
import { ScrewLevel } from './types';

/** Pick spots for about `wanted` screws: at least one for every part that can have any. */
function pickSpots(fit: Fit, wanted: number, rng: Rng): number[] {
  const parts = fit.byPart.filter((b) => b.length);
  const least = Math.ceil((parts.length * 1.25) / FILL) * FILL;
  const total = Math.min(Math.floor(fit.spots.length / FILL) * FILL, Math.max(least, Math.round(wanted / FILL) * FILL));
  const count = parts.map(() => 1);
  for (let left = total - parts.length; left > 0; left--) {
    // The emptiest parts fill up first, so nothing big hangs by a single screw.
    const open = parts.map((_, i) => i).filter((i) => count[i] < parts[i].length);
    const fewest = Math.min(...open.map((i) => count[i] / parts[i].length));
    count[rng.pick(open.filter((i) => count[i] / parts[i].length < fewest + 0.25))]++;
  }
  return parts.flatMap((b, i) => b.slice(0, count[i]));
}

/** For each screw, the screws that have to come out before what covers it is gone. */
export function coversOf(fit: Fit, spots: number[]): number[][] {
  const held = fit.byPart.map((_, part) => {
    const hung = hangingOff(fit.carries, part);
    return spots.flatMap((s, i) => (hung.has(fit.spots[s].part) ? [i] : []));
  });
  return spots.map((s) => [...new Set(fit.spots[s].behind.flatMap((q) => held[q]))].sort((a, b) => a - b));
}

/**
 * Colour the screws by playing the level forwards. Each step chooses a colour an open box
 * wants, or one that is due later and has to wait in a hole, then gives it to a screw that
 * could come out at that moment. The game played this way is the proof that it can be won.
 * `dig` is how strongly that game goes for screws it has just uncovered: the more it does,
 * the more of the screws in plain sight at the start are ones to leave alone.
 */
function deal(under: number[][], spec: ScrewSpec, dig: number, rng: Rng): Puzzle & { solution: number[] } {
  const total = under.length;
  const boxes = total / FILL;
  const colours = rng.shuffle([...COLOURS.keys()]).slice(0, Math.min(spec.kinds, boxes));
  const queue = makeQueue(boxes, colours, rng);
  const p: Puzzle = { layers: under.map(() => [-1]), under, queue };
  const s = start(p);
  /** Screws of each colour still to be given out. */
  const need = new Map<number, number>();
  for (const c of queue) need.set(c, (need.get(c) ?? 0) + FILL);
  const seen = under.map(() => -1);
  const solution: number[] = [];
  for (let k = 0; k < total; k++) {
    const open = s.baskets.flatMap((b) => (b ? [b.colour] : []));
    const later = queue.slice(s.next, s.next + 5).filter((c) => !open.includes(c) && need.get(c)! > 0);
    const waiting = s.held.filter((h) => h !== null).length;
    const park = later.length > 0 && waiting < spec.holes && rng.next() < spec.parking;
    const colour = rng.pick(park ? later : open);
    const free = under.map((_, i) => i).filter((i) => layersLeft(p, s, i) > 0 && !isCovered(p, s, i));
    for (const i of free) if (seen[i] < 0) seen[i] = k;
    const weight = free.map((i) => 1 + dig * seen[i]);
    let r = rng.next() * weight.reduce((a, b) => a + b, 0);
    let at = weight.findIndex((w) => (r -= w) < 0);
    if (at < 0) at = free.length - 1;
    const i = free[at];
    p.layers[i][0] = colour;
    need.set(colour, need.get(colour)! - 1);
    pull(p, s, i);
    solution.push(i);
  }
  return { ...p, solution };
}

/** Every model once in each run of as many levels, in a new order each time. */
export function modelFor(n: number): ScrewModel {
  const order = (run: number) => new Rng(run * 733 + 3).shuffle(MODELS.slice());
  const run = Math.floor(n / MODELS.length);
  const now = order(run);
  // Don't open with the model the last run ended on.
  if (run > 0 && now[0] === order(run - 1)[MODELS.length - 1]) [now[0], now[1]] = [now[1], now[0]];
  return now[n % MODELS.length];
}

export function buildScrewLevel(n: number): ScrewLevel {
  const spec = screwSpecFor(n);
  const rng = new Rng(n * 6421 + 19);
  const model = MODELS.find((m) => m.id === spec.model) ?? modelFor(n);
  const fit = fitOf(model);
  const spots = pickSpots(fit, spec.screws, rng);
  const under = coversOf(fit, spots);
  let best: { d: ReturnType<typeof deal>; score: number } | null = null;
  for (let k = 0; k < 40; k++) {
    const d = deal(under, spec, rng.next() * spec.target, rng);
    // Look at a few playthroughs first, and drop deals that are plainly further off.
    if (best && Math.abs(stuckShare(d, start(d), rng, 8) - spec.target) > Math.abs(best.score - spec.target) + 0.2) continue;
    const score = stuckShare(d, start(d), rng);
    if (!best || Math.abs(score - spec.target) < Math.abs(best.score - spec.target)) best = { d, score };
    if (Math.abs(score - spec.target) < 0.04) break;
  }
  const { d, score } = best!;
  return {
    number: n,
    model: model.id,
    spots,
    ...d,
    difficulty: n <= TUTORIAL_COUNT ? 'Tutorial' : rateScrews(score),
    score,
    tip: spec.tip,
  };
}
