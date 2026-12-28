import { copy } from '../../yarn/core/rules';
import { SLOTS } from '../../yarn/core/types';
import { Session as SortingSession } from '../../yarn/game/session';
import { fitOf, hangingOff } from '../core/fit';
import { MODELS, ScrewModel } from '../core/models';
import { ScrewLevel } from '../core/types';

/**
 * One play of a Take Apart level. Undo is free. Each hint, the extra box and the extra hole
 * cost a star each.
 */
export class Session extends SortingSession {
  readonly model: ScrewModel;
  /** The screws that keep each part up. */
  private readonly keeps: number[][];

  constructor(override readonly level: ScrewLevel) {
    super(level);
    this.model = MODELS.find((m) => m.id === level.model)!;
    const fit = fitOf(this.model);
    this.keeps = fit.falls.map((part) => {
      const hung = hangingOff(fit.carries, part);
      return level.spots.flatMap((s, i) => (hung.has(fit.spots[s].part) ? [i] : []));
    });
  }

  isOut(screw: number): boolean {
    return this.state.taken[screw] > 0;
  }
  /** Has this part come off? */
  hasFallen(part: number): boolean {
    return this.keeps[part].every((i) => this.isOut(i));
  }

  get holeOpen(): boolean {
    return this.state.held.length > SLOTS;
  }
  get canOpenHole(): boolean {
    return !this.won && !this.holeOpen;
  }
  openHole(): boolean {
    if (!this.canOpenHole) return false;
    this.history.push(copy(this.state));
    this.hinted = null;
    this.state.held.push(null);
    return true;
  }

  override stars(): number {
    return Math.max(1, 3 - this.hintsUsed - (this.extraOpen ? 1 : 0) - (this.holeOpen ? 1 : 0));
  }
}
