/** Rock Blaster progress: bests and games played. A game is not saved part way through. */
export interface RocksProgress {
  bestScore: number;
  bestWave: number;
  games: number;
}

export const ROCKS_KEY = 'rocks.v1';

const defaults = (): RocksProgress => ({ bestScore: 0, bestWave: 0, games: 0 });

export function loadRocks(): RocksProgress {
  try {
    const raw = localStorage.getItem(ROCKS_KEY);
    return raw ? { ...defaults(), ...(JSON.parse(raw) as Partial<RocksProgress>) } : defaults();
  } catch {
    return defaults();
  }
}

export function saveRocks(p: RocksProgress): void {
  try {
    localStorage.setItem(ROCKS_KEY, JSON.stringify(p));
  } catch {
    // Storage can be unavailable (private mode, blocked). The game still works.
  }
}

/** Record a finished game. Returns true when it set a new best score. */
export function recordRocksGame(p: RocksProgress, score: number, wave: number): boolean {
  const best = score > p.bestScore;
  p.bestScore = Math.max(p.bestScore, score);
  p.bestWave = Math.max(p.bestWave, wave);
  p.games++;
  saveRocks(p);
  return best;
}

export function resetRocks(p: RocksProgress): void {
  Object.assign(p, defaults());
  saveRocks(p);
}
