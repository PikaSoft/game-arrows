export interface YarnRecord {
  stars: number;
  bestMs: number;
}

export interface YarnProgress {
  unlocked: number;
  current: number;
  /** Show each colour's shape on the model too. */
  shapes: boolean;
  levels: Record<number, YarnRecord>;
}

export const YARN_KEY = 'yarn.v1';

const defaults = (): YarnProgress => ({ unlocked: 1, current: 1, shapes: false, levels: {} });

export function loadYarn(): YarnProgress {
  try {
    const raw = localStorage.getItem(YARN_KEY);
    if (!raw) return defaults();
    const p = JSON.parse(raw) as Partial<YarnProgress>;
    return { ...defaults(), ...p, levels: p.levels ?? {} };
  } catch {
    return defaults();
  }
}

export function saveYarn(p: YarnProgress): void {
  try {
    localStorage.setItem(YARN_KEY, JSON.stringify(p));
  } catch {
    // Storage can be unavailable (private mode, blocked). The game still works.
  }
}

/** Record a clear. Keeps the best stars and best time separately. */
export function recordYarnClear(p: YarnProgress, level: number, stars: number, ms: number) {
  const prev = p.levels[level];
  const newBestTime = !prev || ms < prev.bestMs;
  p.levels[level] = {
    stars: Math.max(stars, prev?.stars ?? 0),
    bestMs: Math.min(ms, prev?.bestMs ?? Infinity),
  };
  p.unlocked = Math.max(p.unlocked, level + 1);
  p.current = level + 1;
  saveYarn(p);
  return { newBestTime, prev };
}

export function resetYarn(p: YarnProgress): void {
  const d = defaults();
  p.unlocked = d.unlocked;
  p.current = d.current;
  p.levels = {};
  saveYarn(p);
}
