/** Building blocks for the knitted models. y is up, and a model's front faces +z. */

export type V3 = [number, number, number];

export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => add(a, b, -1);
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** A sheet of knitting: a point for each s (across a row) and t (row by row), both 0 to 1. */
export interface Surface {
  at(s: number, t: number): V3;
  /** Roughly which way is out at that point. Only its side matters. */
  out(s: number, t: number): V3;
}

export interface Patch extends Surface {
  /** The colour the model would have if it were real. */
  colour: number;
  /** 0 for the body, 1 for things lying on it, 2 for things on those. */
  tier: number;
}

const TAU = Math.PI * 2;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** A smooth curve through the points, by Catmull and Rom. */
function curve<T extends number[]>(pts: T[], k: number): T {
  const f = Math.max(0, Math.min(1, k)) * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(f));
  const u = f - i;
  const [a, b, c, d] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]];
  return b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u)) as T;
}

/** Part of a surface: s from s0 to s1 and t from t0 to t1. `hem` moves the t1 edge up and down. */
export function part(f: Surface, s0: number, s1: number, t0 = 0, t1 = 1, hem?: (s: number) => number): Surface {
  const map = (s: number, t: number): [number, number] => {
    const a = mix(s0, s1, s);
    return [a, mix(t0, t1 + (hem ? hem(a) : 0), t)];
  };
  return { at: (s, t) => f.at(...map(s, t)), out: (s, t) => f.out(...map(s, t)) };
}

/** Cut a surface into n equal pieces round, starting at s = from. */
export const slices = (f: Surface, n: number, t0 = 0, t1 = 1, from = 0, hem?: (s: number) => number): Surface[] =>
  Array.from({ length: n }, (_, i) => part(f, from + i / n, from + (i + 1) / n, t0, t1, hem));

/** An egg shape. s goes round from the front, t from top to bottom. */
export function ball(c: V3, r: V3): Surface {
  const dir = (s: number, t: number): V3 => {
    const w = Math.sin(t * Math.PI);
    return [Math.sin(s * TAU) * w, Math.cos(t * Math.PI), Math.cos(s * TAU) * w];
  };
  return {
    at: (s, t) => {
      const d = dir(s, t);
      return [c[0] + d[0] * r[0], c[1] + d[1] * r[1], c[2] + d[2] * r[2]];
    },
    out: (s, t) => dir(s, Math.min(0.99, Math.max(0.01, t))),
  };
}

/** A profile of [radius, height], given from the top down, spun about the y axis. */
export function spun(c: V3, profile: [number, number][], smooth = true): Surface {
  const p = (t: number): [number, number] => {
    if (smooth) return curve(profile, t);
    const f = Math.min(0.99999, Math.max(0, t)) * (profile.length - 1);
    const i = Math.floor(f);
    return [mix(profile[i][0], profile[i + 1][0], f - i), mix(profile[i][1], profile[i + 1][1], f - i)];
  };
  return {
    at: (s, t) => {
      const [r, y] = p(t);
      return [c[0] + Math.sin(s * TAU) * r, c[1] + y, c[2] + Math.cos(s * TAU) * r];
    },
    out: (s, t) => {
      const [r0, y0] = p(Math.max(0, t - 0.01));
      const [r1, y1] = p(Math.min(1, t + 0.01));
      // The profile runs downwards, so out is to its left.
      const [nr, ny] = [-(y1 - y0), r1 - r0];
      return [Math.sin(s * TAU) * nr, ny, Math.cos(s * TAU) * nr];
    },
  };
}

/** A tube along a curve, with a radius at each point. Taper to 0 to close an end. */
export function tube(points: V3[], radii: number[], flat = 1): Surface {
  const rs = radii.map((r) => [r]);
  const frame = (t: number) => {
    const a = curve(points, Math.max(0, t - 0.01));
    const b = curve(points, Math.min(1, t + 0.01));
    const along = norm(sub(b, a));
    const side = norm(cross(Math.abs(along[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1], along));
    return { side, front: cross(along, side) };
  };
  const spoke = (s: number, t: number): V3 => {
    const { side, front } = frame(t);
    const v: V3 = [0, 0, 0];
    return add(add(v, side, Math.sin(s * TAU)), front, Math.cos(s * TAU) * flat);
  };
  return {
    at: (s, t) => add(curve(points, t), spoke(s, t), Math.max(0, curve(rs, t)[0])),
    out: spoke,
  };
}

/** A flat panel from its corners (top left, top right, bottom right, bottom left, seen from outside). */
export function panel(a: V3, b: V3, c: V3, d: V3, puff = 0): Surface {
  // The diagonals still cross when a panel is a triangle.
  const face = norm(cross(sub(d, b), sub(c, a)));
  return {
    at: (s, t) => {
      const top = add(a, sub(b, a), s);
      const low = add(d, sub(c, d), s);
      return add(add(top, sub(low, top), t), face, puff * 16 * s * (1 - s) * t * (1 - t));
    },
    out: () => face,
  };
}

/** Square to disc, so a round patch needs no point where every row meets. */
const disc = (s: number, t: number): [number, number] => {
  const [a, b] = [s * 2 - 1, t * 2 - 1];
  return [a * Math.sqrt(1 - (b * b) / 2), b * Math.sqrt(1 - (a * a) / 2)];
};

/** Radius of an outline at an angle. A plain disc is 1 all the way round. */
export type Outline = (angle: number) => number;

/** A wobbly outline, for land and splashes. */
export const wobbly = (seed: number, k = 0.22): Outline => (a) =>
  1 + k * (Math.sin(a * 2 + seed) * 0.6 + Math.sin(a * 3 + seed * 2.3) * 0.5 + Math.sin(a * 5 + seed * 1.7) * 0.25);

/**
 * A round patch on an egg shape. `lon` is in turns from the front and `lat` in degrees up;
 * `w` and `h` are the patch's half-size in radians.
 */
export function spot(c: V3, r: V3, lon: number, lat: number, w: number, h = w, outline: Outline = () => 1): Surface {
  const [a, b] = [lon * TAU, (lat * Math.PI) / 180];
  const mid: V3 = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)];
  const right: V3 = [Math.cos(a), 0, -Math.sin(a)];
  const up = cross(mid, right);
  const dir = (s: number, t: number): V3 => {
    const [x, y] = disc(s, t);
    const k = outline(Math.atan2(y, x));
    const [px, py] = [x * w * k, -y * h * k];
    const far = Math.hypot(px, py);
    const f = far < 1e-6 ? 1 : Math.sin(far) / far;
    return add(add([mid[0] * Math.cos(far), mid[1] * Math.cos(far), mid[2] * Math.cos(far)], right, px * f), up, py * f);
  };
  return {
    at: (s, t) => {
      const d = dir(s, t);
      return [c[0] + d[0] * r[0], c[1] + d[1] * r[1], c[2] + d[2] * r[2]];
    },
    out: dir,
  };
}

/** A round patch on any other surface, in that surface's own s and t. */
export function decal(f: Surface, s0: number, t0: number, ws: number, wt: number, outline: Outline = () => 1): Surface {
  const map = (s: number, t: number): [number, number] => {
    const [x, y] = disc(s, t);
    const k = outline(Math.atan2(y, x));
    return [s0 + x * ws * k, t0 + y * wt * k];
  };
  return { at: (s, t) => f.at(...map(s, t)), out: (s, t) => f.out(...map(s, t)) };
}
