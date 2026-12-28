import { canOpenExtra, copy, isStuck, isWon, openExtra, pull, Refusal, refusal, spoolsLeft, start, State, YarnEvent } from '../core/rules';
import { findPath } from '../core/solver';
import { OPEN, YarnLevel } from '../core/types';

export const HINTS_PER_LEVEL = 3;

/** One play of a Loose Thread level. Undo is free; hints and the extra basket cost a star each. */
export class Session {
  state: State;
  elapsedMs = 0;
  hints = HINTS_PER_LEVEL;
  hintsUsed = 0;
  /** The patch the last hint pointed at, until the next move. */
  hinted: number | null = null;
  readonly total: number;
  protected history: State[] = [];

  constructor(readonly level: YarnLevel) {
    this.state = start(level);
    this.total = spoolsLeft(level, this.state);
  }

  get left(): number {
    return spoolsLeft(this.level, this.state);
  }
  get won(): boolean {
    return isWon(this.level, this.state);
  }
  /** Slots full, and nothing in reach that a basket wants. */
  get stuck(): boolean {
    return isStuck(this.level, this.state);
  }
  get timerRunning(): boolean {
    return !this.won;
  }
  get canUndo(): boolean {
    return this.history.length > 0;
  }
  get extraOpen(): boolean {
    return this.state.baskets.length > OPEN;
  }
  get canOpenExtra(): boolean {
    return !this.won && canOpenExtra(this.level, this.state);
  }

  /** Pull a patch. Gives what happened, why it can't be pulled, or null if there is nothing there. */
  tap(i: number): YarnEvent[] | Exclude<Refusal, 'gone'> | null {
    const no = refusal(this.level, this.state, i);
    if (no) return no === 'gone' ? null : no;
    this.history.push(copy(this.state));
    this.hinted = null;
    return pull(this.level, this.state, i);
  }

  openExtra(): YarnEvent[] | null {
    if (!this.canOpenExtra) return null;
    this.history.push(copy(this.state));
    this.hinted = null;
    return openExtra(this.level, this.state);
  }

  /** Take back the last move. Undoing past the extra basket gives it, and its star, back. */
  undo(): boolean {
    const s = this.history.pop();
    if (!s || this.won) return false;
    this.state = s;
    this.hinted = null;
    return true;
  }

  /**
   * Point at a patch that still leads to a win. 'dead' if there is no way from here, and
   * 'unsure' if the search gave up looking; neither costs anything.
   */
  hint(): number | 'dead' | 'unsure' | null {
    if (this.hints <= 0 || this.won) return null;
    if (this.hinted !== null) return this.hinted;
    const { path, capped } = findPath(this.level, this.state);
    if (!path) return capped ? 'unsure' : 'dead';
    this.hints--;
    this.hintsUsed++;
    return (this.hinted = path[0]);
  }

  stars(): number {
    return Math.max(1, 3 - this.hintsUsed - (this.extraOpen ? 1 : 0));
  }
}
