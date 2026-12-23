/** Whether a weight at (x, y) stands over its footing, and if not, where it tips. */
export interface Lean {
  /** How far outside its footing the weight is. 0 when it stands. */
  off: number;
  /** The nearest point of the footing, which it turns about. */
  x: number;
  y: number;
}

/** The outline of a set of points: x and y in turn, anticlockwise. */
function outline(pts: number[]): number[] {
  const p: [number, number][] = [];
  for (let i = 0; i < pts.length; i += 2) p.push([pts[i], pts[i + 1]]);
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (from: [number, number][]) => {
    const out: [number, number][] = [];
    for (const c of from) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2], out[out.length - 1]];
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 1e-9) break;
        out.pop();
      }
      out.push(c);
    }
    out.pop();
    return out;
  };
  const all = [...half(p), ...half(p.reverse())];
  return all.length ? all.flat() : pts.slice(0, 2);
}

/** Weigh something with its centre of gravity at (x, y) against the points it stands on. */
export function lean(x: number, y: number, feet: number[]): Lean {
  if (!feet.length) return { off: Infinity, x, y };
  const h = outline(feet);
  const n = h.length / 2;
  const best: Lean = { off: Infinity, x, y };
  let inside = n > 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const [ax, ay, bx, by] = [h[i * 2], h[i * 2 + 1], h[j * 2], h[j * 2 + 1]];
    const [ex, ey] = [bx - ax, by - ay];
    if (ex * (y - ay) - ey * (x - ax) < 0) inside = false;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)));
    const [px, py] = [ax + ex * t, ay + ey * t];
    const off = Math.hypot(x - px, y - py);
    if (off < best.off) [best.off, best.x, best.y] = [off, px, py];
  }
  if (inside) best.off = 0;
  return best;
}
