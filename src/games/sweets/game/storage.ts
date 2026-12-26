import { ENDLESS_SIZE, EndlessSave } from '../core/game';

export interface SweetsRecord {
  stars: number;
  bestMoves: number;
}

export interface SweetsProgress {
  unlocked: number;
  current: number;
  levels: Record<number, SweetsRecord>;
  /** Best endless score. */
  best: number;
  /** The endless game in progress. */
  endless: EndlessSave | null;
}

export const SWEETS_KEY = 'sweets.v1';

const defaults = (): SweetsProgress => ({ unlocked: 1, current: 1, levels: {}, best: 0, endless: null });

/** A saved board is only used if it is whole. */
function validSave(s: EndlessSave | null | undefined): EndlessSave | null {
  const n = ENDLESS_SIZE * ENDLESS_SIZE;
  const ok = s && Array.isArray(s.cells) && s.cells.length === n && s.cells.every((k) => k && [k.id, k.c, k.s].every(Number.isInteger));
  return ok && [s.score, s.moves, s.seed].every(Number.isFinite) ? s : null;
}

export function loadSweets(): SweetsProgress {
  try {
    const raw = localStorage.getItem(SWEETS_KEY);
    if (!raw) return defaults();
    const p = JSON.parse(raw) as Partial<SweetsProgress>;
    return { ...defaults(), ...p, levels: p.levels ?? {}, endless: validSave(p.endless) };
  } catch {
    return defaults();
  }
}

export function saveSweets(p: SweetsProgress): void {
  try {
    localStorage.setItem(SWEETS_KEY, JSON.stringify(p));
  } catch {
    // Storage can be unavailable (private mode, blocked). The game still works.
  }
}

/** Record a clear. Keeps the best stars and the fewest moves separately. */
export function recordSweetsClear(p: SweetsProgress, level: number, stars: number, moves: number) {
  const prev = p.levels[level];
  const newBest = !prev || moves < prev.bestMoves;
  p.levels[level] = { stars: Math.max(stars, prev?.stars ?? 0), bestMoves: Math.min(moves, prev?.bestMoves ?? Infinity) };
  p.unlocked = Math.max(p.unlocked, level + 1);
  p.current = level + 1;
  saveSweets(p);
  return { newBest, prev };
}

/** Keep the endless board (null once it is over) and the best score. True for a new best. */
export function recordEndless(p: SweetsProgress, save: EndlessSave | null, score: number): boolean {
  const newBest = score > p.best;
  p.best = Math.max(p.best, score);
  p.endless = save;
  saveSweets(p);
  return newBest;
}

export function resetSweets(p: SweetsProgress): void {
  Object.assign(p, defaults());
  saveSweets(p);
}
