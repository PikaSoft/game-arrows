import { Rng } from '../../../shared/rng';
import { Difficulty } from './types';

export const TUTORIAL_COUNT = 4;

export interface ScrewsSpec {
  cols: number;
  rows: number;
  plates: number;
  layers: number;
  /** Free holes that no plate covers at the start. */
  spares: number;
  /** Share of careless playouts the level should let through. */
  luck: number;
  tip?: string;
}

const TIPS: Record<number, string> = {
  1: 'Tap a screw to lift it, then tap an empty hole to move it there. Take the screws out of the plate to drop it.',
  2: 'A plate on one screw swings. It can uncover a hole, or cover one. A covered hole takes no screw.',
  3: 'Where a hole in a plate lines up with a hole in the board, a screw goes through both and holds the plate.',
  4: 'Plates bump into any screw that does not go through them. If a falling plate gets caught, move the screw that caught it.',
};

/** What level n should look like. Same n, same spec, on every device. */
export function screwsSpecFor(n: number): ScrewsSpec {
  if (n <= TUTORIAL_COUNT) return { cols: 5, rows: 6, plates: n === 1 ? 1 : 2, layers: 2, spares: 2, luck: 1, tip: TIPS[n] };
  const rng = new Rng(n * 7019 + 23);
  const t = Math.min(1, (n - TUTORIAL_COUNT - 1) / 30);
  // One level in eight is a breather.
  const easy = n > 10 && rng.next() < 0.125;
  const most = Math.min(7, 3 + Math.floor(t * 3.3 + rng.next() * 1.6));
  const plates = easy ? Math.max(3, most - 3) : most;
  return {
    cols: plates > 4 ? 6 : 5,
    rows: plates > 6 ? 8 : plates > 4 ? 7 : 6,
    plates,
    layers: plates > 5 ? 3 : 2,
    spares: easy ? 3 : rng.next() < 0.25 + t * 0.45 ? 1 : 2,
    luck: easy ? 0.8 : Math.max(0.05, 0.75 - t * 0.55 - rng.next() * 0.25),
  };
}

/** Luck below which a level gets the next harder label. */
export const SCREWS_THRESHOLDS = [0.6, 0.35, 0.15];

export function rateScrews(luck: number): Difficulty {
  if (luck >= SCREWS_THRESHOLDS[0]) return 'Easy';
  if (luck >= SCREWS_THRESHOLDS[1]) return 'Medium';
  if (luck >= SCREWS_THRESHOLDS[2]) return 'Hard';
  return 'Super Hard';
}

/** Three stars within par, two within par + 25%, less one for each hint. Never below one. */
export function screwsStars(moves: number, par: number, hints: number): number {
  const earned = moves <= par ? 3 : moves <= Math.ceil(par * 1.25) ? 2 : 1;
  return Math.max(1, earned - hints);
}
