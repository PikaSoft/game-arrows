import { SavedMine } from '../core/sim';

/** Deep Dig progress: records that outlast a mine, and the mine in progress (if any). */
export interface DigProgress {
  /** Metres. */
  bestDepth: number;
  /** Everything ever sold, in in-game dollars. */
  earned: number;
  tows: number;
  relics: number;
  saved: SavedMine | null;
}

export const DIG_KEY = 'dig.v1';

const defaults = (): DigProgress => ({ bestDepth: 0, earned: 0, tows: 0, relics: 0, saved: null });

/** The saved mine itself is checked when it's opened (`DigSim.fromSave`). */
export function loadDig(): DigProgress {
  const p = defaults();
  try {
    const raw = JSON.parse(localStorage.getItem(DIG_KEY) ?? 'null') as Partial<DigProgress> | null;
    if (!raw || typeof raw !== 'object') return p;
    for (const k of ['bestDepth', 'earned', 'tows', 'relics'] as const) {
      const v = raw[k];
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) p[k] = Math.floor(v);
    }
    if (raw.saved && typeof raw.saved === 'object') p.saved = raw.saved;
  } catch {
    // Unreadable, or storage is unavailable: start afresh.
  }
  return p;
}

/** Returns false if it couldn't be stored, so the player can be told. */
export function saveDig(p: DigProgress): boolean {
  try {
    localStorage.setItem(DIG_KEY, JSON.stringify(p));
    return true;
  } catch {
    // Storage can be unavailable (private mode, blocked, full). The game still works.
    return false;
  }
}

export function resetDig(p: DigProgress): void {
  Object.assign(p, defaults());
  saveDig(p);
}
