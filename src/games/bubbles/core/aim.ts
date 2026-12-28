import { Board, COLS, FIELD_W, ROW_H, ROWS } from './board';
import { EMPTY } from './types';

/** Where shots start: the middle, below the line. */
export const LAUNCH_X = FIELD_W / 2;
export const LAUNCH_Y = ROWS * ROW_H + 1.75;
export const FIELD_H = LAUNCH_Y + 0.9;
/** The line bubbles must not cross. */
export const LINE_Y = ROWS * ROW_H + 0.07;

/** Aims are whole numbers, so a shot is exactly the same on every device. */
export const AIM_MAX = 600;
/** Tangent of half the steepest angle from straight up, which is about 80 degrees. */
const TILT = 0.84;
/** Bubbles touch at a bit less than their full width, so a shot can slip through a gap. */
const REACH = 0.88;

/** A direction from an aim, by the half-angle formulas: no sine or cosine, which vary by device. */
export function direction(aim: number): [number, number] {
  const s = (aim / AIM_MAX) * TILT;
  return [(2 * s) / (1 + s * s), -(1 - s * s) / (1 + s * s)];
}

/** The aim that points from the launcher towards a spot, or null if it is not above the launcher. */
export function aimAt(x: number, y: number): number | null {
  const dx = x - LAUNCH_X;
  const up = LAUNCH_Y - y;
  if (up < 0.35) return null;
  const s = dx / (Math.sqrt(dx * dx + up * up) + up);
  return Math.max(-AIM_MAX, Math.min(AIM_MAX, Math.round((s / TILT) * AIM_MAX)));
}

export interface Trace {
  path: [number, number][];
  cell: number;
}

/** Where every bubble is, worked out once when many shots are traced on one board. */
export interface Spot {
  cell: number;
  x: number;
  y: number;
}
export const spots = (b: Board): Spot[] => b.cells.flatMap((k, cell) => (k === EMPTY ? [] : [{ cell, x: b.x(cell), y: b.y(cell) }]));

/** Follow a shot until it touches a bubble or the top, and find the cell it settles in. */
export function trace(b: Board, aim: number, taken = spots(b)): Trace {
  let x = LAUNCH_X;
  let y = LAUNCH_Y;
  let [dx, dy] = direction(aim);
  const path: [number, number][] = [[x, y]];
  for (;;) {
    let t = (y - 0.5) / -dy;
    const wall = dx > 0 ? (FIELD_W - 0.5 - x) / dx : dx < 0 ? (0.5 - x) / dx : Infinity;
    const bounces = wall < t;
    if (bounces) t = wall;
    let hit = -1;
    for (const s of taken) {
      const rx = s.x - x;
      const ry = s.y - y;
      const along = rx * dx + ry * dy;
      if (along <= 0) continue;
      const gap = REACH * REACH - (rx * rx + ry * ry - along * along);
      if (gap <= 0) continue;
      const at = Math.max(0, along - Math.sqrt(gap));
      if (at < t) {
        t = at;
        hit = s.cell;
      }
    }
    x += dx * t;
    y += dy * t;
    path.push([x, y]);
    if (hit < 0 && bounces) {
      dx = -dx;
      continue;
    }
    return { path, cell: settle(b, x, y, hit) };
  }
}

/** The nearest empty cell beside the bubble that was hit, or in the top row. */
function settle(b: Board, x: number, y: number, hit: number): number {
  const top = Array.from({ length: COLS }, (_, c) => c);
  const free = (list: number[]) => list.filter((i) => b.cells[i] === EMPTY);
  let options = free(hit < 0 ? top : b.neighbours(hit));
  if (!options.length) options = free(b.cells.map((_, i) => i));
  let best = options[0];
  let near = Infinity;
  for (const i of options) {
    const d = (b.x(i) - x) ** 2 + (b.y(i) - y) ** 2;
    if (d < near) {
      near = d;
      best = i;
    }
  }
  return best;
}
