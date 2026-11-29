import { BounceLevel, DEFAULT_BOUNCE, SavedFruit, isBounceLevel } from '../core/sim';

/** Fruit Drop progress: bests, games played, and the game in progress (if any). */
export interface FruitProgress {
  bestScore: number;
  /** Largest fruit ever made (its size index), or -1 before the first game. */
  bestFruit: number;
  /** Most watermelons (the largest fruit) made in one game. */
  bestWatermelons: number;
  games: number;
  saved: SavedFruit | null;
  /** How bouncy the fruit are. A preference, so resetting progress keeps it. */
  bounce: BounceLevel;
  /** Tipping the phone leans the bucket. A preference, so resetting progress keeps it. */
  tilt: boolean;
  /** Shaking the phone makes the fruit hop. A preference, so resetting progress keeps it. */
  shake: boolean;
}

export const FRUIT_KEY = 'fruit.v1';

const defaults = (): FruitProgress => ({ bestScore: 0, bestFruit: -1, bestWatermelons: 0, games: 0, saved: null, bounce: DEFAULT_BOUNCE, tilt: true, shake: true });

export function loadFruit(): FruitProgress {
  try {
    const raw = localStorage.getItem(FRUIT_KEY);
    if (!raw) return defaults();
    const p = { ...defaults(), ...(JSON.parse(raw) as Partial<FruitProgress>) };
    if (!isBounceLevel(p.bounce)) p.bounce = DEFAULT_BOUNCE;
    if (typeof p.bestWatermelons !== 'number' || !Number.isFinite(p.bestWatermelons)) p.bestWatermelons = 0;
    if (typeof p.tilt !== 'boolean') p.tilt = true;
    if (typeof p.shake !== 'boolean') p.shake = true;
    return p;
  } catch {
    return defaults();
  }
}

export function saveFruit(p: FruitProgress): void {
  try {
    localStorage.setItem(FRUIT_KEY, JSON.stringify(p));
  } catch {
    // Storage can be unavailable (private mode, blocked). The game still works.
  }
}

/** Keep bests up to date as a game goes (so they survive even if it's never finished). */
export function noteBests(p: FruitProgress, score: number, fruit: number, watermelons = 0): void {
  p.bestScore = Math.max(p.bestScore, score);
  p.bestFruit = Math.max(p.bestFruit, fruit);
  p.bestWatermelons = Math.max(p.bestWatermelons, watermelons);
}

/** Record a finished game: bests, one more game played, and nothing left to continue. */
export function recordGame(p: FruitProgress, score: number, fruit: number, watermelons = 0): void {
  noteBests(p, score, fruit, watermelons);
  p.games++;
  p.saved = null;
  saveFruit(p);
}

export function resetFruit(p: FruitProgress): void {
  Object.assign(p, defaults(), { bounce: p.bounce, tilt: p.tilt, shake: p.shake });
  saveFruit(p);
}
