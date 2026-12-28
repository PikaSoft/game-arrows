export type Difficulty = 'Tutorial' | 'Easy' | 'Medium' | 'Hard' | 'Super Hard';

/** Spools that fill a basket. */
export const FILL = 3;
/** Holding slots for spools no open basket wants. */
export const SLOTS = 5;
/** Baskets open at the start. The extra one makes four. */
export const OPEN = 3;

export interface YarnLevel {
  number: number;
  /** Which model in models.ts. */
  model: string;
  /** Yarn colours of each patch, outermost layer first. */
  layers: number[][];
  /** For each patch, the patches lying on top of it. */
  under: number[][];
  /** Colour of every basket, in the order they arrive. The first three start open. */
  queue: number[];
  /** One order of pulls that clears the level. */
  solution: number[];
  difficulty: Difficulty;
  /** Share of careful random playthroughs that get stuck. */
  score?: number;
  tip?: string;
}
