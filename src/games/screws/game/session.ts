import { screwsStars } from '../core/difficulty';
import { ScrewsSim } from '../core/sim';
import { Move, ScrewsLevel } from '../core/types';

export const HINTS = 3;

interface Past extends Move {
  /** The board as it was just before the move. */
  before: ScrewsSim;
  /** Everything was at rest when the move was made, as it always is in the solution. */
  rested: boolean;
}

export interface Hint extends Move {
  /** Moves taken back to return to the solution's route. */
  rewound: number;
}

/** One level being played. The UI steps `sim`; this keeps moves, undo, hints and stars. */
export class ScrewsSession {
  sim: ScrewsSim;
  hintsUsed = 0;
  elapsedMs = 0;
  private past: Past[] = [];

  constructor(readonly level: ScrewsLevel) {
    this.sim = new ScrewsSim(level);
    this.sim.settle();
  }

  /** Moves made, not counting undone ones. */
  get moves(): number {
    return this.past.length;
  }

  get canUndo(): boolean {
    return this.past.length > 0 && !this.sim.won;
  }

  get hintsLeft(): number {
    return HINTS - this.hintsUsed;
  }

  get stars(): number {
    return screwsStars(this.moves, this.level.par, this.hintsUsed);
  }

  move(from: number, to: number): boolean {
    if (!this.sim.canMove(from, to)) return false;
    this.past.push({ from, to, before: this.sim.clone(), rested: this.sim.asleep });
    return this.sim.move(from, to);
  }

  undo(): boolean {
    if (!this.canUndo) return false;
    this.sim = this.past.pop()!.before;
    return true;
  }

  /** The solution's next move, after going back to the last position on its route. */
  hint(): Hint | null {
    if (!this.hintsLeft || !this.sim.asleep || this.sim.won) return null;
    const { solution } = this.level;
    let same = 0;
    while (same < this.past.length && same < solution.length) {
      const p = this.past[same];
      if (!p.rested || p.from !== solution[same].from || p.to !== solution[same].to) break;
      same++;
    }
    const rewound = this.past.length - same;
    if (rewound) {
      this.sim = this.past[same].before;
      this.past.length = same;
      // The move was made while plates were still moving, so let them finish.
      this.sim.settle();
    }
    this.hintsUsed++;
    return { ...solution[same], rewound };
  }

  /** Back to the start. Used hints stay used. */
  restart(): void {
    this.sim = new ScrewsSim(this.level);
    this.sim.settle();
    this.past = [];
    this.elapsedMs = 0;
  }
}
