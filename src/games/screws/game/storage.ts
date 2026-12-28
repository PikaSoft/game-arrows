export interface ScrewsRecord {
  stars: number;
  bestMs: number;
}

export interface ScrewsProgress {
  unlocked: number;
  current: number;
  /** Show each colour's shape on the screws in the model too. */
  shapes: boolean;
  levels: Record<number, ScrewsRecord>;
}

export const SCREWS_KEY = 'screws.v1';

const defaults = (): ScrewsProgress => ({ unlocked: 1, current: 1, shapes: false, levels: {} });

export function loadScrews(): ScrewsProgress {
  try {
    const raw = localStorage.getItem(SCREWS_KEY);
    if (!raw) return defaults();
    const p = JSON.parse(raw) as Partial<ScrewsProgress>;
    return { ...defaults(), ...p, levels: p.levels ?? {} };
  } catch {
    return defaults();
  }
}

export function saveScrews(p: ScrewsProgress): void {
  try {
    localStorage.setItem(SCREWS_KEY, JSON.stringify(p));
  } catch {
    // Storage can be unavailable (private mode, blocked). The game still works.
  }
}

/** Record a clear. Keeps the best stars and best time separately. */
export function recordScrewsClear(p: ScrewsProgress, level: number, stars: number, ms: number) {
  const prev = p.levels[level];
  const newBestTime = !prev || ms < prev.bestMs;
  p.levels[level] = {
    stars: Math.max(stars, prev?.stars ?? 0),
    bestMs: Math.min(ms, prev?.bestMs ?? Infinity),
  };
  p.unlocked = Math.max(p.unlocked, level + 1);
  p.current = level + 1;
  saveScrews(p);
  return { newBestTime, prev };
}

export function resetScrews(p: ScrewsProgress): void {
  const d = defaults();
  p.unlocked = d.unlocked;
  p.current = d.current;
  p.levels = {};
  saveScrews(p);
}
