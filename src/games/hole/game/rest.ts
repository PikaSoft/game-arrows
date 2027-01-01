/**
 * Enforced breaks. Clearing a few plates without stopping locks Hungry Hole for a while, both
 * modes alike. Staying away from the game for as long, at any time, clears the count.
 */
export const PLATES_PER_SITTING = 3;
export const BREAK_MS = 5 * 60_000;
/** How often the time of play is noted while playing. */
const NOTE_EVERY = 1000;

export const REST_KEY = 'hole-rest.v1';

export interface Sitting {
  /** Plates cleared since the last break. */
  plates: number;
  /** When the game was last being played, in ms since 1970. */
  last: number;
}

export function loadSitting(): Sitting {
  const s: Sitting = { plates: 0, last: 0 };
  try {
    const raw = JSON.parse(localStorage.getItem(REST_KEY) ?? '{}') as Partial<Sitting> | null;
    if (Number.isInteger(raw?.plates) && raw!.plates! > 0) s.plates = raw!.plates!;
    if (Number.isFinite(raw?.last) && raw!.last! > 0) s.last = raw!.last!;
  } catch {
    // Damaged or unavailable storage: a fresh start.
  }
  return s;
}

function note(s: Sitting, now: number): void {
  if (now - s.last >= BREAK_MS) s.plates = 0;
  s.last = now;
  try {
    localStorage.setItem(REST_KEY, JSON.stringify(s));
  } catch {
    // Breaks still work until the page is closed.
  }
}

/** Call on every frame of play, in either mode. Paused time is not play. */
export function notePlay(s: Sitting, now = Date.now()): void {
  // A clock that was put back must not stop the count.
  if (now < s.last || now - s.last >= NOTE_EVERY) note(s, now);
}

/** Call when a plate is cleared. */
export function notePlate(s: Sitting, now = Date.now()): void {
  note(s, now);
  s.plates++;
  note(s, now);
}

/** Milliseconds of break still to go, or 0 when the game may be played. */
export function restLeft(s: Sitting, now = Date.now()): number {
  if (s.plates < PLATES_PER_SITTING) return 0;
  // If the clock was put back, the wait starts over rather than lasting until it catches up.
  if (now < s.last) note(s, now);
  return Math.max(0, s.last + BREAK_MS - now);
}
