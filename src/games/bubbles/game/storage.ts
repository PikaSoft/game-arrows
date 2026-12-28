import { CELLS } from '../core/board';
import { EndlessSave } from '../core/game';
import { BOMB, DUCK, EMPTY } from '../core/types';

export interface BubblesRecord {
  stars: number;
  bestShots: number;
}

export interface BubblesProgress {
  unlocked: number;
  current: number;
  levels: Record<number, BubblesRecord>;
  /** Best endless score. */
  best: number;
  /** The endless game in progress. */
  endless: EndlessSave | null;
}

export const BUBBLES_KEY = 'bubbles.v1';

const defaults = (): BubblesProgress => ({ unlocked: 1, current: 1, levels: {}, best: 0, endless: null });

/** A saved board is only used if it is whole. */
export function validSave(s: EndlessSave | null | undefined): EndlessSave | null {
  if (!s || !Array.isArray(s.cells) || s.cells.length !== CELLS) return null;
  const whole = (k: number, lo: number, hi: number) => Number.isInteger(k) && k >= lo && k <= hi;
  const ok =
    s.cells.every((k) => whole(k, EMPTY, DUCK)) &&
    whole(s.parity, 0, 1) &&
    [s.current, s.next].every((k) => whole(k, 0, BOMB)) &&
    [s.score, s.shots, s.misses, s.dealt, s.pushed, s.seed].every((v) => whole(v, 0, Number.MAX_SAFE_INTEGER));
  return ok ? s : null;
}

export function loadBubbles(): BubblesProgress {
  try {
    const raw = localStorage.getItem(BUBBLES_KEY);
    if (!raw) return defaults();
    const p = JSON.parse(raw) as Partial<BubblesProgress>;
    return { ...defaults(), ...p, levels: p.levels ?? {}, endless: validSave(p.endless) };
  } catch {
    return defaults();
  }
}

export function saveBubbles(p: BubblesProgress): void {
  try {
    localStorage.setItem(BUBBLES_KEY, JSON.stringify(p));
  } catch {
    // Storage can be unavailable (private mode, blocked). The game still works.
  }
}

/** Record a clear. Keeps the best stars and the fewest shots separately. */
export function recordBubblesClear(p: BubblesProgress, level: number, stars: number, shots: number) {
  const prev = p.levels[level];
  const newBest = !prev || shots < prev.bestShots;
  p.levels[level] = { stars: Math.max(stars, prev?.stars ?? 0), bestShots: Math.min(shots, prev?.bestShots ?? Infinity) };
  p.unlocked = Math.max(p.unlocked, level + 1);
  p.current = level + 1;
  saveBubbles(p);
  return { newBest, prev };
}

/** Keep the endless board (null once it is over) and the best score. */
export function recordBubblesEndless(p: BubblesProgress, save: EndlessSave | null, score: number): void {
  p.best = Math.max(p.best, score);
  p.endless = save;
  saveBubbles(p);
}

export function resetBubbles(p: BubblesProgress): void {
  Object.assign(p, defaults());
  saveBubbles(p);
}
