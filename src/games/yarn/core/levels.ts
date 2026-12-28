import { Rng } from '../../../shared/rng';
import { rateYarn, TUTORIAL_COUNT, YarnSpec, yarnSpecFor } from './difficulty';
import { coversOf } from './mesh';
import { COLOURS, MODELS, YarnModel } from './models';
import { isCovered, layersLeft, pull, Puzzle, start } from './rules';
import { stuckShare } from './solver';
import { FILL, YarnLevel } from './types';

const MAX_LAYERS = 5;

/** Patches each get one layer, then the rest are spread at random. */
function depths(patches: number, spools: number, rng: Rng): number[] {
  const d = Array(patches).fill(1);
  for (let left = spools - patches; left > 0; ) {
    const i = rng.int(0, patches - 1);
    if (d[i] >= MAX_LAYERS) continue;
    d[i]++;
    left--;
  }
  return d;
}

/** The model's own colours first, so it still looks like itself, then others at random. */
function pickColours(model: YarnModel, kinds: number, rng: Rng): number[] {
  const own = [...new Set(model.patches.map((p) => p.colour))];
  const others = rng.shuffle([...Array(COLOURS.length).keys()].filter((c) => !own.includes(c)));
  return [...own, ...others].slice(0, kinds);
}

/** Every colour gets at least one basket, and no more than two in a row are the same. */
export function makeQueue(baskets: number, colours: number[], rng: Rng): number[] {
  const all = Array.from({ length: baskets }, (_, i) => colours[i % colours.length]);
  rng.shuffle(all);
  for (let i = 2; i < all.length; i++) {
    if (all[i] !== all[i - 1] || all[i] !== all[i - 2]) continue;
    const j = all.findIndex((c, k) => c !== all[i] && (k > i || k < i - 3));
    if (j >= 0) [all[i], all[j]] = [all[j], all[i]];
  }
  return all;
}

/**
 * Colour the yarn by playing the level forwards. Each step chooses a colour an open basket
 * wants, or one that is due later and has to wait in a slot, then gives it to a patch that
 * could be pulled at that moment. The game played this way is the proof that it can be won.
 */
export function deal(model: YarnModel, under: number[][], spec: YarnSpec, rng: Rng): Puzzle & { solution: number[] } {
  const n = model.patches.length;
  // Small models get fewer spools, big ones enough for some patches to be more than one deep.
  const wanted = spec.model ? Math.max(n, spec.spools) : Math.min(n * (MAX_LAYERS - 0.4), Math.max(n * 1.3, spec.spools));
  const total = Math.ceil(wanted / FILL) * FILL;
  const queue = makeQueue(total / FILL, pickColours(model, Math.min(spec.kinds, total / FILL), rng), rng);
  const p: Puzzle = { layers: depths(n, total, rng).map((d) => Array(d).fill(-1)), under, queue };
  const s = start(p);
  /** Spools of each colour still to be given to a patch. */
  const need = new Map<number, number>();
  for (const c of queue) need.set(c, (need.get(c) ?? 0) + FILL);
  const solution: number[] = [];
  for (let k = 0; k < total; k++) {
    const open = s.baskets.flatMap((b) => (b ? [b.colour] : []));
    const later = queue.slice(s.next, s.next + 5).filter((c) => !open.includes(c) && need.get(c)! > 0);
    const waiting = s.held.filter((h) => h !== null).length;
    const park = later.length > 0 && waiting < spec.slots && rng.next() < spec.parking;
    const colour = rng.pick(park ? later : open);
    // Outer layers lean strongly towards the model's natural colours.
    const free = p.layers.map((_, i) => i).filter((i) => layersLeft(p, s, i) > 0 && !isCovered(p, s, i));
    const weight = free.map((i) => (s.taken[i] > 0 ? 1 : model.patches[i].colour === colour ? 8 : 0.12));
    let r = rng.next() * weight.reduce((a, b) => a + b, 0);
    let at = weight.findIndex((w) => (r -= w) < 0);
    if (at < 0) at = free.length - 1;
    const i = free[at];
    p.layers[i][s.taken[i]] = colour;
    need.set(colour, need.get(colour)! - 1);
    pull(p, s, i);
    solution.push(i);
  }
  return { ...p, solution };
}

/** Every model once in each run of as many levels, in a new order each time. */
export function modelFor(n: number): YarnModel {
  const order = (run: number) => new Rng(run * 911 + 5).shuffle(MODELS.slice());
  const run = Math.floor(n / MODELS.length);
  const now = order(run);
  // Don't open with the model the last run ended on.
  if (run > 0 && now[0] === order(run - 1)[MODELS.length - 1]) [now[0], now[1]] = [now[1], now[0]];
  return now[n % MODELS.length];
}

export function buildYarnLevel(n: number): YarnLevel {
  const spec = yarnSpecFor(n);
  const rng = new Rng(n * 5281 + 13);
  const model = MODELS.find((m) => m.id === spec.model) ?? modelFor(n);
  const under = coversOf(model);
  let best: { d: ReturnType<typeof deal>; score: number } | null = null;
  for (let k = 0; k < 50; k++) {
    const d = deal(model, under, spec, rng);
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
    ...d,
    difficulty: n <= TUTORIAL_COUNT ? 'Tutorial' : rateYarn(score),
    score,
    tip: spec.tip,
  };
}
