import { Rng } from '../../../shared/rng';
import { Difficulty } from '../../yarn/core/types';

export const TUTORIAL_COUNT = 3;

export interface ScrewSpec {
  /** A fixed model for tutorials. */
  model?: string;
  /** Screws in all, before fitting them to the model. */
  screws: number;
  /** Different colours. */
  kinds: number;
  /** How often the built-in solution parks a screw in a spare hole, and how many it may use. */
  parking: number;
  holes: number;
  /** Share of thinking playthroughs (see yarn/core/solver.ts) that should get stuck. */
  target: number;
  tip?: string;
}

const TUTORIALS: ScrewSpec[] = [
  { model: 'gift', screws: 21, kinds: 3, parking: 0, holes: 0, target: 0, tip: 'Tap a screw to take it out. It goes into the box of its colour. Drag to turn the model round.' },
  { model: 'pig', screws: 27, kinds: 4, parking: 0.3, holes: 2, target: 0, tip: 'A screw that no box wants waits in one of the five spare holes. It moves to a box of its colour as soon as one arrives.' },
  { model: 'house', screws: 36, kinds: 5, parking: 0.4, holes: 3, target: 0.1, tip: 'A part falls off once nothing holds it, and uncovers the screws behind it.' },
];

/** What level n should look like. Same n, same spec, on every device. */
export function screwSpecFor(n: number): ScrewSpec {
  if (n <= TUTORIAL_COUNT) return TUTORIALS[n - 1];
  const rng = new Rng(n * 7349 + 31);
  const t = Math.min(1, (n - TUTORIAL_COUNT - 1) / 26);
  // From about 36 screws and 5 colours up to about 85 and 10 over the first 30 levels, then varied.
  const g = t >= 1 ? 0.5 + rng.next() * 0.5 : t;
  const screws = Math.round(36 + g * 46 + rng.next() * 6);
  const kinds = Math.min(10, 5 + Math.round(g * 4.6 + rng.next() * 0.8));
  let target = t >= 1 ? 0.35 + rng.next() * 0.5 : 0.04 + t * 0.6 + rng.next() * 0.1;
  // The odd breather.
  if (n > 10 && rng.next() < 0.08) target = 0.15;
  return { screws, kinds, parking: 0.35 + target * 0.55, holes: 5, target };
}

/** Labels from the share of thinking playthroughs that get stuck. */
export const SCREW_THRESHOLDS = [0.12, 0.35, 0.65];

export function rateScrews(score: number): Difficulty {
  if (score < SCREW_THRESHOLDS[0]) return 'Easy';
  if (score < SCREW_THRESHOLDS[1]) return 'Medium';
  if (score < SCREW_THRESHOLDS[2]) return 'Hard';
  return 'Super Hard';
}
