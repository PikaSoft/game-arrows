import { FOX_R } from './sim';
import { BlockSpec, Fort, Mat } from './types';

/** Puts forts together from the ground up. Every call takes the height to stand on. */
export class Builder implements Fort {
  blocks: BlockSpec[] = [];
  mounds: Fort['mounds'] = [];
  foxes: Fort['foxes'] = [];

  /** A block standing at height y, middle at x. Returns the height of its top. */
  block(x: number, y: number, w: number, h: number, mat: Mat): number {
    this.blocks.push({ x, y: y + h / 2, w, h, mat });
    return y + h;
  }
  post(x: number, y: number, h: number, mat: Mat): number {
    return this.block(x, y, 0.55, h, mat);
  }
  beam(x: number, y: number, w: number, mat: Mat): number {
    return this.block(x, y, w, 0.5, mat);
  }
  /** A column of crates. */
  crates(x: number, y: number, size: number, count: number, mat: Mat): number {
    for (let i = 0; i < count; i++) y = this.block(x, y, size, size, mat);
    return y;
  }
  /** Posts at each place with one beam across them all. */
  storey(xs: number[], y: number, h: number, posts: Mat, beam: Mat, over = 0.45): number {
    for (const x of xs) this.post(x, y, h, posts);
    const l = xs[0] - over;
    const r = xs[xs.length - 1] + over;
    return this.beam((l + r) / 2, y + h, r - l, beam);
  }
  mound(x: number, w: number, h: number, y = 0): number {
    this.mounds.push({ x, y: y + h / 2, w, h });
    return y + h;
  }
  fox(x: number, y: number): void {
    this.foxes.push({ x, y: y + FOX_R });
  }
}
