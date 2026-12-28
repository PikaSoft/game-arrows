export type Difficulty = 'Tutorial' | 'Easy' | 'Medium' | 'Hard' | 'Super Hard';

export type Mat = 'straw' | 'wood' | 'stone';
export type Chick = 'plain' | 'split' | 'dash' | 'boom';

/** The world is WORLD_W wide with the ground at y = 0. y points up. */
export const WORLD_W = 40;
export const SLING_X = 5;
export const SLING_Y = 3.4;

/** A box by its middle and full size. */
export interface BlockSpec {
  x: number;
  y: number;
  w: number;
  h: number;
  mat: Mat;
}

/** Solid ground that stands above the grass. Never moves or breaks. */
export interface MoundSpec {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FoxSpec {
  x: number;
  y: number;
}

export interface Fort {
  blocks: BlockSpec[];
  mounds: MoundSpec[];
  foxes: FoxSpec[];
}

/**
 * One throw. (px, py) is the way the chick flies, in whole steps up to PULL_MAX long, so
 * every aim is one of a fixed set and plays out the same everywhere. `tap` is the step of
 * the flight on which the power is used, or -1.
 */
export interface Shot {
  px: number;
  py: number;
  tap: number;
}

export interface SlingsLevel extends Fort {
  number: number;
  /** Name of a hand-built fort. */
  name?: string;
  chicks: Chick[];
  /** The throws the solver won with. Their count is par. */
  solution: Shot[];
  /** Average share of the foxes that a sensible first throw knocks out. */
  ease: number;
  difficulty: Difficulty;
  tip?: string;
}
