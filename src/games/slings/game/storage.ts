export interface SlingsRecord {
  stars: number;
  /** Fewest chicks thrown in a win. */
  bestThrows: number;
}

export interface SlingsProgress {
  unlocked: number;
  current: number;
  levels: Record<number, SlingsRecord>;
  /** The player has been told that the game is bigger sideways. */
  turnTold: boolean;
}

export const SLINGS_KEY = 'slings.v1';

const defaults = (): SlingsProgress => ({ unlocked: 1, current: 1, levels: {}, turnTold: false });

export function loadSlings(): SlingsProgress {
  try {
    const raw = localStorage.getItem(SLINGS_KEY);
    if (!raw) return defaults();
    const p = JSON.parse(raw) as Partial<SlingsProgress>;
    return { ...defaults(), ...p, levels: p.levels ?? {} };
  } catch {
    return defaults();
  }
}

export function saveSlings(p: SlingsProgress): void {
  try {
    localStorage.setItem(SLINGS_KEY, JSON.stringify(p));
  } catch {
    // Storage can be unavailable (private mode, blocked). The game still works.
  }
}

/** Record a clear. Keeps the best stars and the fewest throws separately. */
export function recordSlingsClear(p: SlingsProgress, level: number, stars: number, throws: number) {
  const prev = p.levels[level];
  const newBest = !prev || throws < prev.bestThrows;
  p.levels[level] = {
    stars: Math.max(stars, prev?.stars ?? 0),
    bestThrows: Math.min(throws, prev?.bestThrows ?? Infinity),
  };
  p.unlocked = Math.max(p.unlocked, level + 1);
  p.current = level + 1;
  saveSlings(p);
  return { newBest, prev };
}

export function resetSlings(p: SlingsProgress): void {
  const d = defaults();
  p.unlocked = d.unlocked;
  p.current = d.current;
  p.levels = {};
  saveSlings(p);
}
