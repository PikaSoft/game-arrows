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

/** Candy mode: the plate to play next, and how many pieces of candy have gone in altogether. */
export interface CandyProgress {
  stage: number;
  eaten: number;
  /** Whether the hole takes the last of a plate by itself. */
  autoFinish: boolean;
}

export const CANDY_KEY = 'hole-candy.v1';

export function loadCandy(): CandyProgress {
  const p: CandyProgress = { stage: 1, eaten: 0, autoFinish: true };
  try {
    const raw = JSON.parse(localStorage.getItem(CANDY_KEY) ?? '{}') as Partial<CandyProgress> | null;
    if (Number.isInteger(raw?.stage) && raw!.stage! > 0) p.stage = raw!.stage!;
    if (Number.isInteger(raw?.eaten) && raw!.eaten! > 0) p.eaten = raw!.eaten!;
    if (typeof raw?.autoFinish === 'boolean') p.autoFinish = raw.autoFinish;
  } catch {
    // Damaged or unavailable storage: start from the first plate.
  }
  return p;
}

export function saveCandy(p: CandyProgress): void {
  try {
    localStorage.setItem(CANDY_KEY, JSON.stringify(p));
  } catch {
    // The game still works without storage.
  }
}

/** Back to the first plate. How plates finish is a setting, not progress, so it stays. */
export function resetCandy(p: CandyProgress): void {
  Object.assign(p, { stage: 1, eaten: 0 });
  saveCandy(p);
}
