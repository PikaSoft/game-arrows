import { add, cross, norm, sub, V3 } from '../../yarn/core/surface';

/** Radius of a screw's head. Everything about where screws can sit follows from it. */
export const HEAD = 0.125;
/** Numbers per vertex: position, then normal. */
export const STRIDE = 6;

/** A solid as triangles, with places where a screw could go. */
export interface Solid {
  verts: number[];
  index: number[];
  seats: Seat[];
}
export interface Seat {
  at: V3;
  /** Straight out of the surface: the way the screw comes out. */
  out: V3;
}
type P2 = [number, number];

const empty = (): Solid => ({ verts: [], index: [], seats: [] });
/** How far a head's middle keeps from the edge of a flat place. */
const MARGIN = HEAD * 1.15;
/** How rounded a box's edges are. */
const ROUND = 0.04;

/** Evenly spread places along a length, clear of both ends. None if it is too short. */
function along(length: number, start = MARGIN, end = MARGIN, step = HEAD * 3.1): number[] {
  const room = length - start - end;
  if (room < -0.03) return [];
  if (room < HEAD * 2.6) return [start + room / 2];
  const n = Math.max(1, Math.floor(room / step));
  return Array.from({ length: n + 1 }, (_, i) => start + (room * i) / n);
}

/** Two triangles over a grid of (cols + 1) by (rows + 1) vertices that starts at `base`. */
function grid(s: Solid, base: number, cols: number, rows: number): void {
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = base + r * (cols + 1) + c;
    s.index.push(a, a + 1, a + cols + 2, a, a + cols + 2, a + cols + 1);
  }
}

/** A box with rounded edges. */
export function box(w: number, h: number, d: number, round = ROUND): Solid {
  const s = empty();
  const half: V3 = [w / 2, h / 2, d / 2];
  const r = Math.min(round, ...half);
  const steps = half.map((v) => [-v, -v + r * 0.35, -v + r, v - r, v - r * 0.35, v]);
  for (let axis = 0; axis < 3; axis++) for (const side of [1, -1]) {
    const [a, b] = [(axis + 1) % 3, (axis + 2) % 3];
    const base = s.verts.length / STRIDE;
    for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) {
      const q: V3 = [0, 0, 0];
      q[axis] = half[axis] * side;
      q[a] = steps[a][side > 0 ? i : 5 - i];
      q[b] = steps[b][j];
      const core = q.map((v, k) => Math.max(r - half[k], Math.min(half[k] - r, v))) as V3;
      const n = norm(sub(q, core));
      s.verts.push(...add(core, n, r), ...n);
    }
    grid(s, base, 5, 5);
    for (const u of along(half[a] * 2, MARGIN + r, MARGIN + r)) for (const v of along(half[b] * 2, MARGIN + r, MARGIN + r)) {
      const at: V3 = [0, 0, 0];
      const out: V3 = [0, 0, 0];
      out[axis] = side;
      at[axis] = half[axis] * side;
      at[a] = u - half[a];
      at[b] = v - half[b];
      s.seats.push({ at, out });
    }
  }
  return s;
}

const TURNS = 36;

/**
 * A shape turned on a lathe round the y axis, from its outline as [radius, height] going up
 * the outside. Corners sharper than about 35 degrees stay sharp.
 */
export function lathe(outline: P2[], closed = false): Solid {
  const s = empty();
  const n = closed ? outline.length : outline.length - 1;
  const pt = (i: number) => outline[i % outline.length];
  const face = Array.from({ length: n }, (_, i): P2 => {
    const [dr, dy] = [pt(i + 1)[0] - pt(i)[0], pt(i + 1)[1] - pt(i)[1]];
    const l = Math.hypot(dr, dy) || 1;
    return [dy / l, -dr / l];
  });
  /** Do segments i and i + 1 join in a curve? */
  const smooth = (i: number): boolean => {
    if (!closed && (i < 0 || i >= n - 1)) return false;
    const [a, b] = [face[(i + n) % n], face[(i + 1 + n) % n]];
    return a[0] * b[0] + a[1] * b[1] > 0.81;
  };
  const blend = (i: number, j: number): P2 => {
    const [a, b] = [face[(i + n) % n], face[(j + n) % n]];
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
  };
  for (let i = 0; i < n; i++) {
    const base = s.verts.length / STRIDE;
    const ends: [P2, P2][] = [
      [pt(i), smooth(i - 1) ? blend(i - 1, i) : face[i]],
      [pt(i + 1), smooth(i) ? blend(i, i + 1) : face[i]],
    ];
    for (const [[r, y], [nr, ny]] of ends) for (let k = 0; k <= TURNS; k++) {
      const a = (k / TURNS) * Math.PI * 2;
      s.verts.push(Math.sin(a) * r, y, Math.cos(a) * r, Math.sin(a) * nr, ny, Math.cos(a) * nr);
    }
    grid(s, base, TURNS, 1);
  }
  // Seats run along each stretch of outline that has no sharp corner in it.
  let from = 0;
  while (from < n) {
    let to = from;
    while (to < n - 1 && smooth(to)) to++;
    const lens = Array.from({ length: to - from + 1 }, (_, k) => Math.hypot(pt(from + k + 1)[0] - pt(from + k)[0], pt(from + k + 1)[1] - pt(from + k)[1]));
    const poles = [pt(from)[0] < 1e-6, pt(to + 1)[0] < 1e-6];
    const total = lens.reduce((a, b) => a + b, 0);
    let places = along(total, poles[0] ? 0 : MARGIN, poles[1] ? 0 : MARGIN);
    // On a small round end, a ring of screws if one fits, otherwise a single one in the middle.
    if (places.length === 1 && poles[0] !== poles[1]) {
      const r = total - MARGIN > HEAD * 1.5 ? total - MARGIN : 0;
      places = [poles[0] ? r : total - r];
    }
    for (let d of places) {
      let i = from;
      while (i < to && d > lens[i - from]) d -= lens[i++ - from];
      const f = Math.min(1, d / lens[i - from]);
      const [r, y] = [pt(i)[0] + (pt(i + 1)[0] - pt(i)[0]) * f, pt(i)[1] + (pt(i + 1)[1] - pt(i)[1]) * f];
      const [n0, n1] = [smooth(i - 1) ? blend(i - 1, i) : face[i], smooth(i) ? blend(i, i + 1) : face[i]];
      const [nr, ny] = [n0[0] + (n1[0] - n0[0]) * f, n0[1] + (n1[1] - n0[1]) * f];
      if (r < 1e-6) s.seats.push({ at: [0, y, 0], out: [0, Math.sign(ny), 0] });
      else if (r > HEAD * 1.5) {
        const count = Math.max(3, Math.min(8, Math.floor((r * Math.PI * 2) / (HEAD * 3.4))));
        for (let k = 0; k < count; k++) {
          const a = ((k + 0.5) / count) * Math.PI * 2;
          s.seats.push({ at: [Math.sin(a) * r, y, Math.cos(a) * r], out: norm([Math.sin(a) * nr, ny, Math.cos(a) * nr]) });
        }
      }
    }
    from = to + 1;
  }
  return s;
}

/** A cylinder standing on y, or a cone with its top cut off, with bevelled rims. */
export function cyl(r: number, h: number, top = r, bevel = 0.03): Solid {
  const b = Math.min(bevel, h / 3, r / 2, top / 2);
  return lathe([[0, -h / 2], [r - b, -h / 2], [r, -h / 2 + b], [top, h / 2 - b], [top - b, h / 2], [0, h / 2]]);
}

/** An egg, or part of one between two latitudes in degrees. A cut end is closed flat. */
export function ball(rx: number, ry = rx, rz = rx, from = -90, to = 90): Solid {
  const arc = Array.from({ length: 15 }, (_, i): P2 => {
    const a = ((from + ((to - from) * i) / 14) * Math.PI) / 180;
    return [Math.abs(Math.cos(a)) < 1e-9 ? 0 : Math.cos(a), Math.sin(a)];
  });
  if (from > -90) arc.unshift([0, arc[0][1]]);
  if (to < 90) arc.push([0, arc[arc.length - 1][1]]);
  return stretch(lathe(arc), [rx, ry, rz]);
}

/** A round ring lying flat. */
export function ring(radius: number, thick: number): Solid {
  return lathe(Array.from({ length: 14 }, (_, i): P2 => {
    const a = (i / 14) * Math.PI * 2;
    return [radius + Math.cos(a) * thick, Math.sin(a) * thick];
  }), true);
}

/** A flat ring with square edges, like a washer or a short pipe. */
export const pipe = (outer: number, inner: number, h: number): Solid =>
  lathe([[inner, -h / 2], [outer - 0.02, -h / 2], [outer, -h / 2 + 0.02], [outer, h / 2 - 0.02], [outer - 0.02, h / 2], [inner, h / 2]], true);

/** A flat outline (anticlockwise from the front) cut out of a sheet `d` thick. */
export function plate(outline: P2[], d: number, bevel = 0.035): Solid {
  const s = empty();
  const n = outline.length;
  const mid: P2 = [outline.reduce((a, p) => a + p[0], 0) / n, outline.reduce((a, p) => a + p[1], 0) / n];
  const side = outline.map((p, i): P2 => {
    const q = outline[(i + 1) % n];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [(q[1] - p[1]) / l, (p[0] - q[0]) / l];
  });
  /** The outline moved in by k. */
  const inset = (k: number): P2[] => outline.map((p, i) => {
    const [a, b] = [side[(i + n - 1) % n], side[i]];
    const m = 1 + a[0] * b[0] + a[1] * b[1];
    return [p[0] - ((a[0] + b[0]) / m) * k, p[1] - ((a[1] + b[1]) / m) * k];
  });
  const inner = inset(bevel);
  for (const z of [1, -1]) {
    const base = s.verts.length / STRIDE;
    s.verts.push(mid[0], mid[1], (z * d) / 2, 0, 0, z);
    for (const [x, y] of inner) s.verts.push(x, y, (z * d) / 2, 0, 0, z);
    for (let i = 0; i < n; i++) {
      const [a, b] = [base + 1 + i, base + 1 + ((i + 1) % n)];
      s.index.push(base, ...(z > 0 ? [a, b] : [b, a]));
    }
    const at = (p: P2) => s.seats.push({ at: [p[0], p[1], (z * d) / 2], out: [0, 0, z] });
    const seats = inset(MARGIN + bevel);
    seats.forEach(at);
    at(mid);
    seats.forEach((p, i) => {
      const q = seats[(i + 1) % n];
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) > HEAD * 6) at([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]);
    });
  }
  const layers: [P2[], number, number][] = [[inner, -d / 2, -1], [outline, bevel - d / 2, 0], [outline, d / 2 - bevel, 0], [inner, d / 2, 1]];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const soft = (k: number): P2 => {
      const [a, b] = [side[(k + n - 1) % n], side[k % n]];
      if (a[0] * b[0] + a[1] * b[1] < 0.75) return side[i];
      const l = Math.hypot(a[0] + b[0], a[1] + b[1]);
      return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
    };
    const base = s.verts.length / STRIDE;
    for (const [ps, z, tip] of layers) for (const [k, e] of [[i, soft(i)], [j, soft(i + 1)]] as [number, P2][]) {
      s.verts.push(ps[k][0], ps[k][1], z, ...norm([e[0], e[1], tip]));
    }
    grid(s, base, 1, 3);
    const [p, q] = [outline[i], outline[j]];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (const u of along(l)) for (const v of along(d, MARGIN + bevel, MARGIN + bevel)) {
      s.seats.push({ at: [p[0] + ((q[0] - p[0]) * u) / l, p[1] + ((q[1] - p[1]) * u) / l, v - d / 2], out: [side[i][0], side[i][1], 0] });
    }
  }
  return s;
}

function mapped(s: Solid, point: (p: V3) => V3, way: (n: V3) => V3): Solid {
  const verts: number[] = [];
  for (let i = 0; i < s.verts.length; i += STRIDE) {
    verts.push(...point([s.verts[i], s.verts[i + 1], s.verts[i + 2]]), ...way([s.verts[i + 3], s.verts[i + 4], s.verts[i + 5]]));
  }
  return { verts, index: s.index, seats: s.seats.map((t) => ({ at: point(t.at), out: way(t.out) })) };
}

export const stretch = (s: Solid, k: V3): Solid =>
  mapped(s, (p) => [p[0] * k[0], p[1] * k[1], p[2] * k[2]], (n) => norm([n[0] / k[0], n[1] / k[1], n[2] / k[2]]));

/** Turn by degrees about x, then y, then z, and move to `at`. */
export function place(s: Solid, at: V3, turn: V3 = [0, 0, 0]): Solid {
  const [[cx, sx], [cy, sy], [cz, sz]] = turn.map((d) => [Math.cos((d * Math.PI) / 180), Math.sin((d * Math.PI) / 180)]);
  const rot = ([x, y, z]: V3): V3 => {
    [y, z] = [y * cx - z * sx, y * sx + z * cx];
    [x, z] = [x * cy + z * sy, z * cy - x * sy];
    return [x * cz - y * sz, x * sz + y * cz, z];
  };
  return mapped(s, (p) => add(rot(p), at), rot);
}

/** Triangles ready for casting rays at, with a ball round them to rule out most rays early. */
export interface Target {
  tris: Float64Array;
  mid: V3;
  reach: number;
}

export function targetOf(s: Solid): Target {
  const at = (i: number): V3 => [s.verts[i * STRIDE], s.verts[i * STRIDE + 1], s.verts[i * STRIDE + 2]];
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < s.verts.length; i += STRIDE) for (let k = 0; k < 3; k++) {
    lo[k] = Math.min(lo[k], s.verts[i + k]);
    hi[k] = Math.max(hi[k], s.verts[i + k]);
  }
  const mid = lo.map((v, k) => (v + hi[k]) / 2) as V3;
  let reach = 0;
  for (let i = 0; i < s.verts.length / STRIDE; i++) reach = Math.max(reach, Math.hypot(...sub(at(i), mid)));
  const tris: number[] = [];
  for (let i = 0; i < s.index.length; i += 3) {
    const [a, b, c] = [at(s.index[i]), at(s.index[i + 1]), at(s.index[i + 2])];
    const [e, f] = [sub(b, a), sub(c, a)];
    if (Math.hypot(...cross(e, f)) > 1e-10) tris.push(...a, ...e, ...f);
  }
  return { tris: new Float64Array(tris), mid, reach };
}

/** Is a point inside the solid? */
export function isInside(t: Target, p: V3): boolean {
  if (Math.hypot(...sub(p, t.mid)) > t.reach) return false;
  // An odd direction, so the ray doesn't run along an edge. It crosses the skin an odd number of times from inside.
  const d = norm([0.5377, 0.7139, 0.4487]);
  let odd = false;
  let from = p;
  for (let k = 0; k < 20; k++) {
    const far = cast(t, from, d);
    if (far === Infinity) return odd;
    odd = !odd;
    from = add(from, d, far + 1e-4);
  }
  return odd;
}

/** How far a ray goes before it meets the solid, from either side, or Infinity. `d` has length 1. */
export function cast(t: Target, o: V3, d: V3): number {
  const [mx, my, mz] = [t.mid[0] - o[0], t.mid[1] - o[1], t.mid[2] - o[2]];
  const b = mx * d[0] + my * d[1] + mz * d[2];
  const off = mx * mx + my * my + mz * mz - b * b;
  if (off > t.reach * t.reach || b < -t.reach) return Infinity;
  let best = Infinity;
  const { tris } = t;
  for (let i = 0; i < tris.length; i += 9) {
    const [ex, ey, ez, fx, fy, fz] = [tris[i + 3], tris[i + 4], tris[i + 5], tris[i + 6], tris[i + 7], tris[i + 8]];
    const px = d[1] * fz - d[2] * fy;
    const py = d[2] * fx - d[0] * fz;
    const pz = d[0] * fy - d[1] * fx;
    const det = ex * px + ey * py + ez * pz;
    if (det < 1e-12 && det > -1e-12) continue;
    const [sx, sy, sz] = [o[0] - tris[i], o[1] - tris[i + 1], o[2] - tris[i + 2]];
    const u = (sx * px + sy * py + sz * pz) / det;
    if (u < -1e-9 || u > 1 + 1e-9) continue;
    const qx = sy * ez - sz * ey;
    const qy = sz * ex - sx * ez;
    const qz = sx * ey - sy * ex;
    const v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
    if (v < -1e-9 || u + v > 1 + 1e-9) continue;
    const k = (fx * qx + fy * qy + fz * qz) / det;
    if (k > 1e-6 && k < best) best = k;
  }
  return best;
}
