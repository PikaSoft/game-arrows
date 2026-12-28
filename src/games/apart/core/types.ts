import { YarnLevel } from '../../yarn/core/types';

/**
 * A level of Take Apart. Boxes, spare holes and what blocks what work exactly as in Loose
 * Thread, so it uses that game's rules (yarn/core/rules.ts). Each screw is a patch one layer
 * deep, and `under` lists the screws that hold up whatever stands in front of it.
 */
export interface ScrewLevel extends YarnLevel {
  /** Where each screw sits, as an index into the model's spots (see fit.ts). */
  spots: number[];
}
