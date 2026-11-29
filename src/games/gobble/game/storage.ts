/** Number Gobble progress: best score, furthest board and most numbers in one game, and games played. */
export interface GobbleProgress {
  best: number;
  bestBoard: number;
  bestEaten: number;
  runs: number;
}

export const GOBBLE_KEY = 'gobble.v1';

const defaults = (): GobbleProgress => ({ best: 0, bestBoard: 0, bestEaten: 0, runs: 0 });

export function loadGobble(): GobbleProgress {
  try {
    const raw = localStorage.getItem(GOBBLE_KEY);
    if (!raw) return defaults();
    return { ...defaults(), ...(JSON.parse(raw) as Partial<GobbleProgress>) };
  } catch {
    return defaults();
  }
}

export function saveGobble(p: GobbleProgress): void {
  try {
    localStorage.setItem(GOBBLE_KEY, JSON.stringify(p));
  } catch {
    // Storage can be unavailable (private mode, blocked). The game still works.
  }
}

/** Record a finished game. Returns the best score before it. */
export function recordGame(p: GobbleProgress, score: number, board: number, eaten: number): number {
  const prev = p.best;
  p.best = Math.max(p.best, score);
  p.bestBoard = Math.max(p.bestBoard, board);
  p.bestEaten = Math.max(p.bestEaten, eaten);
  p.runs++;
  saveGobble(p);
  return prev;
}

export function resetGobble(p: GobbleProgress): void {
  Object.assign(p, defaults());
  saveGobble(p);
}
