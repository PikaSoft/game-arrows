export interface PinsRecord {
  stars: number;
  /** Highest share of the balls saved, from 0 to 100. */
  bestSaved: number;
  bestMs: number;
}

export interface PinsProgress {
  unlocked: number;
  current: number;
  levels: Record<number, PinsRecord>;
}

export const PINS_KEY = 'pins.v1';

const defaults = (): PinsProgress => ({ unlocked: 1, current: 1, levels: {} });

export function loadPins(): PinsProgress {
  try {
    const raw = localStorage.getItem(PINS_KEY);
    if (!raw) return defaults();
    const p = JSON.parse(raw) as Partial<PinsProgress>;
    return { ...defaults(), ...p, levels: p.levels ?? {} };
  } catch {
    return defaults();
  }
}

export function savePins(p: PinsProgress): void {
  try {
    localStorage.setItem(PINS_KEY, JSON.stringify(p));
  } catch {
    // Storage can be unavailable (private mode, blocked). The game still works.
  }
}

/** Record a clear. Keeps the best stars, most balls saved and best time separately. */
export function recordPinsClear(p: PinsProgress, level: number, stars: number, saved: number, ms: number) {
  const prev = p.levels[level];
  const newBestSaved = !prev || saved > prev.bestSaved;
  const newBestTime = !prev || ms < prev.bestMs;
  p.levels[level] = {
    stars: Math.max(stars, prev?.stars ?? 0),
    bestSaved: Math.max(saved, prev?.bestSaved ?? 0),
    bestMs: Math.min(ms, prev?.bestMs ?? Infinity),
  };
  p.unlocked = Math.max(p.unlocked, level + 1);
  p.current = level + 1;
  savePins(p);
  return { newBestSaved, newBestTime, prev };
}

export function resetPins(p: PinsProgress): void {
  const d = defaults();
  p.unlocked = d.unlocked;
  p.current = d.current;
  p.levels = {};
  savePins(p);
}
