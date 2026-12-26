import { Rng } from '../../../shared/rng';
import { Difficulty } from './types';

export const TUTORIAL_COUNT = 6;
/** The first level that can have a cut-out board. */
export const SHAPED_INTRO = 10;

export type GoalKind = 'score' | 'collect' | 'jelly' | 'frost';

export interface SweetsSpec {
  cols: number;
  rows: number;
  colours: number;
  goals: GoalKind[];
  shaped: boolean;
  /** How much of each goal to ask for, 0 (little) to 1 (a lot). */
  amount: number;
  /** Moves allowed, as a multiple of par. */
  slack: number;
  tip?: string;
}

export const TIPS = [
  'Drag a candy on to its neighbour to swap them. Line up three or more of the same to clear them.',
  'Line up four to make a striped candy. Match it to clear a whole row or column, the way its stripes run.',
  'An L or T shape makes a wrapped candy, which blasts the squares round it twice. Five in a line makes a colour bomb: swap it with any candy to clear that colour.',
  'Collect the candies shown at the top before your moves run out.',
  'Clear candies on top of jelly to remove it. Darker jelly has two coats.',
  'Frosting holds up everything above it. Match beside it to break it. Thick frosting takes two.',
];
export const SHAPED_TIP = 'Some boards have squares missing. Candies fall straight past the gaps.';

/** What level n should be like. Grows over about 40 levels, then varies. */
export function sweetsSpecFor(n: number): SweetsSpec {
  if (n <= TUTORIAL_COUNT) {
    const goals: GoalKind[][] = [['score'], ['score'], ['score'], ['collect'], ['jelly'], ['frost']];
    return {
      cols: n < 4 ? 6 : 7,
      rows: n < 4 ? 6 : 7,
      colours: n < 4 ? 4 : 5,
      goals: goals[n - 1],
      shaped: false,
      amount: 0,
      slack: 2,
      tip: TIPS[n - 1],
    };
  }
  const rng = new Rng(n * 7349 + 11);
  // Past the ramp, levels land anywhere in its upper part, with a breather every fifth.
  const ramp = Math.min(1, (n - TUTORIAL_COUNT) / 40);
  const breather = n % 5 === 0;
  const t = Math.max(0, (ramp < 1 ? ramp : 0.55 + 0.45 * rng.next()) - (breather ? 0.35 : 0));
  const kinds: GoalKind[] = ['score', 'collect', 'jelly', 'frost'];
  const first = kinds[(n + Math.floor(n / 4)) % 4];
  const goals = [first];
  if (n >= 15 && rng.next() < 0.25 + 0.35 * t) goals.push(rng.pick(kinds.filter((k) => k !== first && k !== 'score')));
  const shaped = n === SHAPED_INTRO || (n > SHAPED_INTRO && rng.next() < 0.6);
  return {
    cols: 7 + Math.round(2 * Math.min(1, t * 0.8 + rng.next() * 0.4)),
    rows: 7 + Math.round(2 * Math.min(1, t * 0.8 + rng.next() * 0.4)),
    colours: t > 0.3 && rng.next() < 0.3 + 0.5 * t ? 6 : 5,
    goals,
    shaped,
    amount: Math.min(1, Math.max(0, t + (rng.next() - 0.5) * 0.3)),
    slack: 1.75 - 0.6 * t + (rng.next() - 0.5) * 0.15,
    tip: n === SHAPED_INTRO ? SHAPED_TIP : undefined,
  };
}

/** The label from the percent of the bot's runs that miss the move limit. */
export function rateSweets(score: number): Difficulty {
  return score < 5 ? 'Easy' : score < 15 ? 'Medium' : score < 30 ? 'Hard' : 'Super Hard';
}
