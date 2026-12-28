import { Rng } from '../../../shared/rng';
import { Chick, Difficulty, Mat } from './types';

export const TUTORIAL_COUNT = 4;
export const SPLIT_INTRO = 5;
export const DASH_INTRO = 8;
export const BOOM_INTRO = 13;
/** Every tenth level is a fort built by hand. */
export const LANDMARK_EVERY = 10;
/** Chicks given on top of par. */
export const SPARE = 2;
/** The most throws the solver may need. */
export const MAX_PAR = 4;

export interface SlingsSpec {
  /** Number of the hand-built fort, or -1. */
  landmark: number;
  foxes: number;
  /** Structures side by side, and the most floors in one. */
  pieces: number;
  floors: number;
  /** Materials to draw from. Repeats make one more likely. */
  mats: Mat[];
  /** Chance that a structure stands on raised ground. */
  mounds: number;
  /** Wanted range for slingsScore(). */
  minScore: number;
  maxScore: number;
  chicks: Chick[];
  tip?: string;
}

const TIPS: Record<number, string> = {
  1: 'Drag back anywhere, aim along the dots and let go. Knock out every fox to win.',
  2: 'A longer pull throws further. Drag back to where you started to put the chick back.',
  3: 'Straw breaks easily, wood takes a few knocks and stone hardly minds.',
  4: 'You do not have to hit a fox. Knock away what holds up the roof and let it fall on them.',
  [SPLIT_INTRO]: 'Blue chicks split into three. Tap the screen while one is in the air.',
  [DASH_INTRO]: 'Red chicks dash. Tap in the air to shoot straight ahead, fast enough to smash wood.',
  [LANDMARK_EVERY]: 'Every tenth level is a landmark: a special fort built by hand.',
  [BOOM_INTRO]: 'Black chicks explode. Tap to set one off, or let it go off by itself just after it lands.',
};

export const isLandmark = (n: number): boolean => n % LANDMARK_EVERY === 0;

/** The order chicks are thrown in, longer than any level needs. */
function lineUp(n: number, rng: Rng): Chick[] {
  const count = MAX_PAR + SPARE;
  if (n < SPLIT_INTRO) return Array<Chick>(count).fill('plain');
  const known: Chick[] = ['plain', 'split'];
  if (n >= DASH_INTRO) known.push('dash');
  if (n >= BOOM_INTRO) known.push('boom');
  const out: Chick[] = [];
  while (out.length < count) out.push(...rng.shuffle([...known]));
  const fresh = ({ [SPLIT_INTRO]: 'split', [DASH_INTRO]: 'dash', [BOOM_INTRO]: 'boom' } as Record<number, Chick>)[n];
  if (fresh) {
    out[0] = fresh;
    out[2] = fresh;
  }
  // Opening with a bomb makes most forts too easy.
  else if (out[0] === 'boom') [out[0], out[1]] = [out[1], out[0]];
  return out.slice(0, count);
}

/** What level n should look like. Same n, same spec, on every device. */
export function slingsSpecFor(n: number): SlingsSpec {
  const rng = new Rng(n * 9176 + 41);
  // 0 at the first generated level, 1 from about level 35 on.
  const t = Math.max(0, Math.min(1, (n - TUTORIAL_COUNT - 1) / 30));
  const at = (a: number, b: number) => a + (b - a) * t;
  // Past the ramp, levels vary instead of only getting harder.
  const wave = t < 1 ? 0 : rng.next() - 0.5;
  const mats: Mat[] = n < 12 ? ['straw', 'wood', 'wood'] : n < 22 ? ['straw', 'wood', 'wood', 'stone'] : ['straw', 'wood', 'wood', 'stone', 'stone'];
  const want = at(1.9, 4.6) + wave * 3;
  return {
    landmark: isLandmark(n) ? n / LANDMARK_EVERY - 1 : -1,
    foxes: Math.round(at(1.6, 3.6) + rng.next() + wave),
    pieces: Math.round(at(1.3, 2.6) + rng.next() * 0.6),
    floors: Math.round(at(1.6, 3.4) + rng.next() * 0.8),
    mats,
    mounds: at(0.15, 0.45),
    minScore: want * 0.75,
    maxScore: want * 1.5,
    chicks: lineUp(n, rng),
    tip: TIPS[n],
  };
}

/**
 * About how many throws it takes to get through: halfway between par and what aiming
 * straight at things would need, going by what a first throw does.
 */
export const slingsScore = (par: number, ease: number): number => (par + 1 / Math.max(ease, 0.08)) / 2;

export function rateSlings(score: number): Difficulty {
  return score < 3.2 ? 'Easy' : score < 5 ? 'Medium' : score < 6.5 ? 'Hard' : 'Super Hard';
}

/** Par earns three stars, one more two. */
export const slingsStars = (used: number, par: number): number => (used <= par ? 3 : used === par + 1 ? 2 : 1);
