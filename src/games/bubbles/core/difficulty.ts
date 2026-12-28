import { Rng } from '../../../shared/rng';
import { Difficulty, GoalKind, Specials } from './types';

export const TUTORIAL_COUNT = 6;
export const BOMB_INTRO = 8;
export const WILD_INTRO = 12;

export interface BubblesSpec {
  goal: GoalKind;
  rows: number;
  colours: number;
  /** Chance that a bubble copies a neighbour: higher means bigger clumps. */
  clump: number;
  stones: number;
  ducks: number;
  shaped: boolean;
  specials: Specials;
  /** Shots allowed, as a multiple of par. */
  slack: number;
  tip?: string;
}

export const TIPS = [
  'Drag to aim and let go to shoot. Three or more touching bubbles of one colour pop. Clear them all.',
  'Bounce shots off the side walls to reach round corners. Tap the launcher to swap in the next bubble.',
  'Bubbles that lose their hold on the top drop off, for double points. Pop what a bunch hangs from.',
  'Free the ducklings: pop what holds them up and they float down.',
  'Reach the score at the top before your bubbles run out. Dropped bubbles are worth twice as much.',
  'Stones never pop. Drop them by clearing what they hang from.',
];
export const BOMB_TIP = 'A bomb goes off where it lands and clears every bubble up to two away, but not stones.';
export const WILD_TIP = 'A rainbow bubble pops every colour it touches. If it touches none, it stays and matches any colour.';

/** What level n should be like. Grows over about 40 levels, then varies. */
export function bubblesSpecFor(n: number): BubblesSpec {
  if (n <= TUTORIAL_COUNT) {
    const goals: GoalKind[] = ['clear', 'clear', 'clear', 'ducks', 'score', 'clear'];
    return { goal: goals[n - 1], rows: 5, colours: 3, clump: 0.6, stones: 0, ducks: 0, shaped: false, specials: { bomb: 0, wild: 0 }, slack: 2, tip: TIPS[n - 1] };
  }
  const rng = new Rng(n * 6661 + 17);
  // Past the ramp, levels land anywhere in its upper part, with a breather every fifth.
  const ramp = Math.min(1, (n - TUTORIAL_COUNT) / 40);
  const breather = n % 5 === 0;
  const t = Math.max(0, (ramp < 1 ? ramp : 0.55 + 0.45 * rng.next()) - (breather ? 0.35 : 0));
  const goal = (['clear', 'ducks', 'score'] as const)[(n + Math.floor(n / 3)) % 3];
  const every = (from: number) => (n === from ? 7 : n > from && rng.next() < 0.6 ? rng.int(9, 14) : 0);
  return {
    goal,
    rows: Math.min(9, 5 + Math.round(3 * t + rng.next())),
    colours: Math.min(6, 4 + Math.floor(t * 1.7 + rng.next() * 0.8)),
    clump: 0.6 - 0.25 * t,
    stones: rng.next() < 0.35 + 0.4 * t ? rng.int(2, 3 + Math.round(5 * t)) : 0,
    ducks: goal === 'ducks' ? rng.int(2, 3 + Math.round(2 * t)) : 0,
    shaped: rng.next() < 0.6,
    specials: { bomb: every(BOMB_INTRO), wild: every(WILD_INTRO) },
    slack: 1.6 - 0.5 * t + (rng.next() - 0.5) * 0.15,
    tip: n === BOMB_INTRO ? BOMB_TIP : n === WILD_INTRO ? WILD_TIP : undefined,
  };
}

/** The label from the percent of the bot's runs that miss the limit. */
export function rateBubbles(score: number): Difficulty {
  return score < 5 ? 'Easy' : score < 15 ? 'Medium' : score < 30 ? 'Hard' : 'Super Hard';
}
