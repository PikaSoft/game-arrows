/** Hungry Hole progress: bests, wins and rounds played. A round is not saved part way through. */
export interface HoleProgress {
  bestScore: number;
  bestSize: number;
  wins: number;
  games: number;
}

export const HOLE_KEY = 'hole.v1';

const defaults = (): HoleProgress => ({ bestScore: 0, bestSize: 0, wins: 0, games: 0 });

export function loadHole(): HoleProgress {
  try {
    const raw = localStorage.getItem(HOLE_KEY);
    return raw ? { ...defaults(), ...(JSON.parse(raw) as Partial<HoleProgress>) } : defaults();
  } catch {
    return defaults();
  }
}

export function saveHole(p: HoleProgress): void {
  try {
    localStorage.setItem(HOLE_KEY, JSON.stringify(p));
  } catch {
    // Storage can be unavailable (private mode, blocked). The game still works.
  }
}

/** Record a finished round. Returns true when it set a new best score. */
export function recordHoleGame(p: HoleProgress, score: number, size: number, place: number): boolean {
  const best = score > p.bestScore;
  p.bestScore = Math.max(p.bestScore, score);
  p.bestSize = Math.max(p.bestSize, size);
  if (place === 1) p.wins++;
  p.games++;
  saveHole(p);
  return best;
}

export function resetHole(p: HoleProgress): void {
  Object.assign(p, defaults());
  saveHole(p);
}
