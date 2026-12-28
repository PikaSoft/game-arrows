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
  /** Share of careful random playthroughs that should get stuck. */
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
  const t = Math.min(1, (n - TUTORIAL_COUNT - 1) / 36);
  // From 27 spools and 5 colours up to 120 and 8 over the first 40 levels, then varied.
  const g = t >= 1 ? 0.45 + rng.next() * 0.55 : t;
  const spools = Math.round(27 + g * 85 + rng.next() * 8);
  const kinds = Math.min(8, 5 + Math.round(g * 2.6 + rng.next() * 0.8));
  let target = t >= 1 ? 0.2 + rng.next() * 0.7 : 0.08 + t * 0.6 + rng.next() * 0.15;
  // The odd breather.
  if (rng.next() < 0.1) target = 0.08;
  return { spools, kinds, parking: 0.2 + target * 0.5, slots: target < 0.3 ? 4 : 5, target };
}

/** Labels from the share of careful random playthroughs that get stuck. */
export const YARN_THRESHOLDS = [0.2, 0.45, 0.7];

export function rateYarn(score: number): Difficulty {
  if (score < YARN_THRESHOLDS[0]) return 'Easy';
  if (score < YARN_THRESHOLDS[1]) return 'Medium';
  if (score < YARN_THRESHOLDS[2]) return 'Hard';
  return 'Super Hard';
}
