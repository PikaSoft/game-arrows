import type { YarnModel } from './models';
import { add, cross, dot, len, norm, Patch, sub, V3 } from './surface';

/** Height of each tier above the body, and of each layer of yarn. */
export const TIER = 0.085;
export const LAYER = 0.015;
/** How far a patch with this many layers left stands off its surface. */
export const thickness = (tier: number, layers: number): number => tier * TIER + 0.012 + layers * LAYER;

/** Numbers per vertex: point, normal, lift, s, t, u, v. */
export const STRIDE = 11;
const GRID = 18;

export interface PatchMesh {
  /**
   * Points lie on the bare surface. The shader (and castRay) push them out along the normal
   * by the patch's thickness times `lift`, which is 0 at the foot of the edge. `u` and `v`
   * are distances along the knitting, so stitches are the same size everywhere.
   */
  verts: Float32Array;
  index: Uint16Array;
  /** Length of the patch along its rows and down them. */
  width: number;
  height: number;
  /** Centre of the patch, for shapes and for aiming at it. */
  mid: V3;
  midNormal: V3;
}

/** The normal, on the side the surface calls out. */
export function normalAt(f: Patch, s: number, t: number): V3 {
  const e = 0.01;
  // Step inwards from the ends, where some surfaces close to a point.
  const [a, b] = [Math.min(1 - e, Math.max(e, s)), Math.min(1 - e, Math.max(e, t))];
  const n = cross(sub(f.at(a + e, b), f.at(a - e, b)), sub(f.at(a, b + e), f.at(a, b - e)));
  const out = f.out(a, b);
  if (len(n) < 1e-9) return norm(out);
  return norm(dot(n, out) < 0 ? [-n[0], -n[1], -n[2]] : n);
}

export function buildPatch(f: Patch): PatchMesh {
  const n = GRID;
  const lines = Array.from({ length: n + 1 }, (_, i) => i / n);
  const pts = lines.map((t) => lines.map((s) => f.at(s, t)));
  // Distance along each row from the middle, and along the middle column from the top.
  const m = n / 2;
  const v = [0];
  for (let j = 1; j <= n; j++) {
    let d = 0;
    for (const i of [n / 6, m, n - n / 6]) d += len(sub(pts[j][i], pts[j - 1][i])) / 3;
    v.push(v[j - 1] + d);
  }
  let width = 0;
  const verts: number[] = [];
  const index: number[] = [];
  const us = pts.map((row) => {
    const u = [0];
    for (let i = 1; i <= n; i++) u.push(u[i - 1] + len(sub(row[i], row[i - 1])));
    width = Math.max(width, u[n]);
    return u.map((x) => x - u[m]);
  });
  const put = (i: number, j: number, normal: V3, lift: number, dv = 0) =>
    verts.push(...pts[j][i], ...normal, lift, lines[i], lines[j], us[j][i], v[j] + dv);
  const normals = pts.map((row, j) => row.map((_, i) => normalAt(f, lines[i], lines[j])));
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    // The outermost ring sits a little lower, for a soft edge.
    const rim = i === 0 || j === 0 || i === n || j === n;
    put(i, j, normals[j][i], rim ? 0.72 : 1);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i;
    index.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1);
  }
  // The edge, folded down to the surface below.
  const ring: [number, number][] = [];
  for (let i = 0; i < n; i++) ring.push([i, 0]);
  for (let j = 0; j < n; j++) ring.push([n, j]);
  for (let i = n; i > 0; i--) ring.push([i, n]);
  for (let j = n; j > 0; j--) ring.push([0, j]);
  const base = verts.length / STRIDE;
  for (const [i, j] of ring) {
    put(i, j, normals[j][i], 0.72);
    put(i, j, normals[j][i], 0, 0.05);
  }
  ring.forEach((_, k) => {
    const a = base + k * 2;
    const b = base + ((k + 1) % ring.length) * 2;
    index.push(a, b, a + 1, b, b + 1, a + 1);
  });
  return { verts: new Float32Array(verts), index: new Uint16Array(index), width, height: v[n], mid: f.at(0.5, 0.5), midNormal: normalAt(f, 0.5, 0.5) };
}

const meshes = new Map<string, PatchMesh[]>();
export function meshesOf(model: YarnModel): PatchMesh[] {
  let m = meshes.get(model.id);
  if (!m) meshes.set(model.id, (m = model.patches.map(buildPatch)));
  return m;
}

/** Distance along the ray to the patch at this thickness, or Infinity. Both sides count. */
export function castRay(m: PatchMesh, thick: number, from: V3, dir: V3): number {
  const { verts, index } = m;
  const p = (i: number): V3 => {
    const k = i * STRIDE;
    const h = thick * verts[k + 6];
    return [verts[k] + verts[k + 3] * h, verts[k + 1] + verts[k + 4] * h, verts[k + 2] + verts[k + 5] * h];
  };
  let best = Infinity;
  for (let i = 0; i < index.length; i += 3) {
    const a = p(index[i]);
    const e1 = sub(p(index[i + 1]), a);
    const e2 = sub(p(index[i + 2]), a);
    const q = cross(dir, e2);
    const det = dot(e1, q);
    if (Math.abs(det) < 1e-12) continue;
    const s = sub(from, a);
    const u = dot(s, q) / det;
    if (u < 0 || u > 1) continue;
    const r = cross(s, e1);
    const w = dot(dir, r) / det;
    if (w < 0 || u + w > 1) continue;
    const t = dot(e2, r) / det;
    if (t > 1e-6 && t < best) best = t;
  }
  return best;
}

const covers = new Map<string, number[][]>();
/** For each patch, the patches of a higher tier that lie on it. Worked out from the shapes. */
export function coversOf(model: YarnModel): number[][] {
  let out = covers.get(model.id);
  if (out) return out;
  const ms = meshesOf(model);
  out = model.patches.map((p, i) => {
    const on: number[] = [];
    model.patches.forEach((q, j) => {
      if (q.tier <= p.tier) return;
      // Look straight down at the lower patch from points all over the upper one.
      for (let a = 1; a < 8; a++) for (let b = 1; b < 8; b++) {
        const n = normalAt(q, a / 8, b / 8);
        const from = add(q.at(a / 8, b / 8), n, 0.1);
        if (castRay(ms[i], 0, from, [-n[0], -n[1], -n[2]]) < 0.16) {
          on.push(j);
          return;
        }
      }
    });
    return on;
  });
  covers.set(model.id, out);
  return out;
}
