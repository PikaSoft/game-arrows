export type Difficulty = 'Tutorial' | 'Easy' | 'Medium' | 'Hard' | 'Super Hard';

/** How many bubble colours there are, numbered from 0. */
export const COLOURS = 7;

/** What a cell can hold besides a colour. */
export const EMPTY = -1;
/** A rainbow: matches any colour. */
export const WILD = 7;
/** Only ever in the launcher; it goes off as it lands. */
export const BOMB = 8;
/** Never matches, and bombs don't break it. */
export const STONE = 9;
/** A duckling in a bubble. Never matches; dropping or bombing it sets it free. */
export const DUCK = 10;

export const isColour = (k: number) => k >= 0 && k < COLOURS;

export type GoalKind = 'clear' | 'ducks' | 'score';

/** Every how many bubbles a special one is dealt; 0 for never. */
export interface Specials {
  bomb: number;
  wild: number;
}

export interface BubblesLevel {
  number: number;
  /** What each cell holds at the start, row by row from the top. */
  start: number[];
  colours: number[];
  goal: GoalKind;
  /** Points to reach, for a score goal. */
  target: number;
  specials: Specials;
  /** Seed for the bubbles dealt to the launcher. */
  seed: number;
  /** Shots for three stars. */
  par: number;
  /** Shots allowed. */
  limit: number;
  /** A run that wins within the limit. */
  winning: Shot[];
  difficulty: Difficulty;
  /** Percent of the bot's runs that miss the limit. */
  score?: number;
  tip?: string;
}

export interface Shot {
  /** Swap the two bubbles in the launcher first. */
  swap: boolean;
  /** The aim, from -AIM_MAX (left) to AIM_MAX (right). */
  aim: number;
}

/** A bubble leaving the board. */
export interface Gone {
  cell: number;
  kind: number;
}

export interface ShotResult {
  ball: number;
  /** Where the bubble went: the launcher, each bounce, and where it stopped. */
  path: [number, number][];
  cell: number;
  popped: Gone[];
  dropped: Gone[];
  points: number;
  /** The board once everything has popped and dropped, before any new rows. */
  after: number[];
  /** Rows pushed in at the top afterwards (endless only). */
  rows: number;
}
