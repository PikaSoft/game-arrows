export interface ApartRecord {
  stars: number;
  bestMs: number;
}

export interface ApartProgress {
  unlocked: number;
  current: number;
  /** Show each colour's shape on the screws in the model too. */
  shapes: boolean;
  levels: Record<number, ApartRecord>;
}

export const APART_KEY = 'apart.v1';

const defaults = (): ApartProgress => ({ unlocked: 1, current: 1, shapes: false, levels: {} });

export function loadApart(): ApartProgress {
  try {
    const raw = localStorage.getItem(APART_KEY);
    if (!raw) return defaults();
    const p = JSON.parse(raw) as Partial<ApartProgress>;
    return { ...defaults(), ...p, levels: p.levels ?? {} };
  } catch {
    return defaults();
  }
}

export function saveApart(p: ApartProgress): void {
  try {
    localStorage.setItem(APART_KEY, JSON.stringify(p));
  } catch {
    // Storage can be unavailable (private mode, blocked). The game still works.
  }
}

/** Record a clear. Keeps the best stars and best time separately. */
export function recordApartClear(p: ApartProgress, level: number, stars: number, ms: number) {
  const prev = p.levels[level];
  const newBestTime = !prev || ms < prev.bestMs;
  p.levels[level] = {
    stars: Math.max(stars, prev?.stars ?? 0),
    bestMs: Math.min(ms, prev?.bestMs ?? Infinity),
  };
  p.unlocked = Math.max(p.unlocked, level + 1);
  p.current = level + 1;
  saveApart(p);
  return { newBestTime, prev };
}

export function resetApart(p: ApartProgress): void {
  const d = defaults();
  p.unlocked = d.unlocked;
  p.current = d.current;
  p.levels = {};
  saveApart(p);
}
