import { Rng } from '../../../shared/rng';
import { Difficulty } from './types';

export const TUTORIAL_COUNT = 3;

export interface YarnSpec {
  /** A fixed model for tutorials; otherwise the generator picks one that suits the size. */
  model?: string;
  /** Layers of yarn in all, before rounding to whole baskets. */
  spools: number;
  /** Different colours. */
  kinds: number;
  /** How often the built-in solution parks a spool in a holding slot, and how many it may use. */
  parking: number;
  slots: number;
  /** Share of thinking playthroughs (see solver.ts) that should get stuck. */
  target: number;
  tip?: string;
}

const TUTORIALS: YarnSpec[] = [
  { model: 'cactus', spools: 15, kinds: 3, parking: 0, slots: 0, target: 0, tip: 'Tap a knitted patch to unravel it. The yarn winds into the basket of its colour. Drag to turn the model round.' },
  { model: 'duck', spools: 24, kinds: 4, parking: 0.3, slots: 2, target: 0, tip: 'Yarn that no basket wants waits in one of the five slots. It hops into a basket of its colour as soon as one arrives.' },
  { model: 'mushroom', spools: 33, kinds: 5, parking: 0.4, slots: 3, target: 0.1, tip: 'A patch under another can\'t be pulled until the one on top is gone. Hold a patch to see every layer of yarn in it.' },
];

/** What level n should look like. Same n, same spec, on every device. */
export function yarnSpecFor(n: number): YarnSpec {
  if (n <= TUTORIAL_COUNT) return TUTORIALS[n - 1];
  const rng = new Rng(n * 6151 + 77);
  const t = Math.min(1, (n - TUTORIAL_COUNT - 1) / 26);
  // From 36 spools and 5 colours up to about 130 and 10 over the first 30 levels, then varied.
  const g = t >= 1 ? 0.5 + rng.next() * 0.5 : t;
  const spools = Math.round(36 + g * 86 + rng.next() * 8);
  const kinds = Math.min(10, 5 + Math.round(g * 4.6 + rng.next() * 0.8));
  let target = t >= 1 ? 0.4 + rng.next() * 0.5 : 0.04 + t * 0.64 + rng.next() * 0.12;
  // The odd breather.
  if (n > 10 && rng.next() < 0.08) target = 0.15;
  return { spools, kinds, parking: 0.35 + target * 0.55, slots: 5, target };
}

/** Labels from the share of thinking playthroughs that get stuck. */
export const YARN_THRESHOLDS = [0.12, 0.35, 0.65];

export function rateYarn(score: number): Difficulty {
  if (score < YARN_THRESHOLDS[0]) return 'Easy';
  if (score < YARN_THRESHOLDS[1]) return 'Medium';
  if (score < YARN_THRESHOLDS[2]) return 'Hard';
  return 'Super Hard';
}
