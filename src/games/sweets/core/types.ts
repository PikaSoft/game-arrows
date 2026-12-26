export type Difficulty = 'Tutorial' | 'Easy' | 'Medium' | 'Hard' | 'Super Hard';

/** How many different candies there are to draw from. */
export const COLOURS = 7;

/** What a candy does when it goes. */
export const PLAIN = 0;
/** Striped: clears its row. */
export const ROW = 1;
/** Striped: clears its column. */
export const COL = 2;
/** Wrapped: clears the 3x3 round it, drops, and does it again. */
export const WRAP = 3;
/** Colour bomb: clears every candy of one colour. Has no colour of its own (-1). */
export const BOMB = 4;
/** A wrapped candy that has gone off once and is about to go off again. Never at rest. */
export const ARMED = 5;

/** Never changed once made, so a snapshot of the board can share them. */
export interface Candy {
  /** Follows a candy as it moves, so it can be animated. */
  readonly id: number;
  readonly c: number;
  readonly s: number;
}

export interface Goals {
  score?: number;
  collect?: { c: number; n: number }[];
  jelly?: boolean;
  frost?: boolean;
}

export interface SweetsLevel {
  number: number;
  cols: number;
  rows: number;
  /** True where the board has no square. */
  holes: boolean[];
  /** Coats of jelly on each square, 0 to 2. */
  jelly: number[];
  /** Layers of frosting on each square, 0 to 2. A frosted square holds no candy. */
  frost: number[];
  /** The colour of the candy on each square at the start, or -1 for none. */
  start: number[];
  /** The colours that drop in. */
  colours: number[];
  goals: Goals;
  /** Seed for the candies that drop in. */
  seed: number;
  /** Moves for three stars. */
  par: number;
  /** Moves allowed. */
  limit: number;
  /** A run that wins within the limit: pairs of squares to swap. */
  winning: [number, number][];
  difficulty: Difficulty;
  /** Percent of the bot's runs that miss the limit. */
  score?: number;
  tip?: string;
}

/** A special going off, for drawing. */
export interface Blast {
  kind: 'row' | 'col' | 'square' | 'colour';
  at: number;
  /** For a square, how far it reaches each way. */
  reach?: number;
  /** For a colour bomb, the squares it picks out. */
  targets?: number[];
}

/** The board after a step. Renderers animate from one snapshot to the next by candy id. */
export interface Snapshot {
  cells: (Candy | null)[];
  jelly: number[];
  frost: number[];
}

export type Step = { after: Snapshot } & (
  | { kind: 'swap' }
  | { kind: 'clear'; blasts: Blast[]; hits: number[]; made: number[]; points: number; chain: number; at: number }
  /** `from` gives the row each new candy starts from (above the board, so negative). */
  | { kind: 'fall'; from: Map<number, number> }
  | { kind: 'shuffle' }
);
