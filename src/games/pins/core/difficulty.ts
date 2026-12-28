import { Rng } from '../../../shared/rng';
import { Difficulty } from './types';

export const TUTORIAL_COUNT = 4;
export const BOMB_INTRO = 8;
export const BIG_INTRO = 14;
/** From here on, bombs and big balls can share a level. */
export const MIX_FROM = 22;

/** Share of the solver's best result needed to pass, and for two and three stars. */
export const GOAL_SHARE = 0.7;
export const TWO_STAR_SHARE = 0.85;
export const THREE_STAR_SHARE = 0.95;

export interface PinsSpec {
  /** Fewest and most pins, counting the one across the neck. */
  minPins: number;
  maxPins: number;
  bombs: boolean;
  bigs: boolean;
  slants: boolean;
  /** Level must have at least one bomb / big ball / slanted pin. */
  needBomb: boolean;
  needBig: boolean;
  needSlant: boolean;
  /** How the top of the tank is split, and whether there must be a crossing pair of pins. */
  top: 'open' | 'wall' | 'pin';
  cross: boolean;
  tip?: string;
}

const TIPS: Record<number, string> = {
  1: 'Tap a pin to pull it out. Get the coloured balls into the cup.',
  2: 'Grey balls take the colour of any coloured ball they touch. Mix them before they reach the cup: a grey ball in the cup ends the try.',
  3: 'Pins never go back in, so think about the order. Wait for the balls to settle before you pull the next one.',
  4: 'Balls roll down slanted pins. Where two cross, pulling one turns the other into a ramp.',
  [BOMB_INTRO]: 'A bomb goes off when it touches a ball or a spike. Drop it on a spike while a pin still shields the balls.',
  [BIG_INTRO]: 'Big balls do not fit through the neck. Drop them on a spike to burst them into small ones.',
};

/** What level n should look like. Same n, same spec, on every device. */
export function pinsSpecFor(n: number): PinsSpec {
  const none = { bombs: false, bigs: false, slants: false, needBomb: false, needBig: false, needSlant: false, top: 'open' as const, cross: false };
  if (n <= TUTORIAL_COUNT) return { ...none, minPins: 1, maxPins: 4, slants: n === 4, needSlant: n === 4, tip: TIPS[n] };
  const rng = new Rng(n * 6007 + 41);
  const t = Math.min(1, (n - TUTORIAL_COUNT - 1) / 30);
  const maxPins = Math.min(7, 4 + Math.floor(t * 3 + rng.next() * 0.9));
  // One level in eight is a breather.
  const easy = n > 10 && rng.next() < 0.125;
  let bombs = n >= BOMB_INTRO && rng.next() < (n > BIG_INTRO ? 0.85 : 0.75);
  let bigs = n >= BIG_INTRO && rng.next() < 0.7;
  if (n < MIX_FROM && bombs && bigs) {
    if (rng.next() < 0.5) bombs = false;
    else bigs = false;
  }
  if (n === BOMB_INTRO) bombs = true;
  if (n === BIG_INTRO) {
    bigs = true;
    bombs = false;
  }
  // Without bombs or big balls every chamber is full of balls, so fewer of them fit.
  const most = bombs || bigs ? maxPins : Math.min(5, maxPins);
  const shape = rng.next();
  const top = shape < 0.45 ? 'open' : shape < 0.8 ? 'wall' : 'pin';
  const cross = most >= 5 && !easy ? rng.next() < 0.4 : top === 'open' && rng.next() < 0.35;
  return {
    top,
    cross,
    minPins: Math.max(3, most - (easy ? 3 : t > 0.4 ? 1 : 2)),
    maxPins: easy ? Math.max(4, most - 2) : most,
    bombs,
    bigs,
    slants: true,
    needBomb: bombs,
    needBig: bigs,
    needSlant: !cross && !bombs && !bigs && rng.next() < 0.6,
    tip: TIPS[n],
  };
}

/** Stars for saving this many balls, against the most the solver saved. */
export function pinsStars(saved: number, best: number): number {
  if (saved >= best * THREE_STAR_SHARE) return 3;
  if (saved >= best * TWO_STAR_SHARE) return 2;
  return 1;
}

/**
 * How forgiving a level is: the share of random pull orders that pass, plus a bit when
 * simply working from the top down passes, since that is what most people try first.
 */
export const pinsScore = (luck: number, topDown: boolean): number => luck + (topDown ? 0.15 : 0);

/** Scores below which a level gets the next harder label. */
export const PINS_THRESHOLDS = [0.32, 0.17, 0.06];

export function ratePins(score: number): Difficulty {
  if (score >= PINS_THRESHOLDS[0]) return 'Easy';
  if (score >= PINS_THRESHOLDS[1]) return 'Medium';
  if (score >= PINS_THRESHOLDS[2]) return 'Hard';
  return 'Super Hard';
}
