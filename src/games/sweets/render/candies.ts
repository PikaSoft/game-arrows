import { ARMED, BOMB, COL, ROW, WRAP } from '../core/types';

/** Candy colours, the same on every theme. Each colour also has its own shape. */
export const CANDY_COLOURS = ['#e8413c', '#f08a24', '#f4c62b', '#35a852', '#3079e8', '#9250d8', '#1fb8b4'];
export const CANDY_NAMES = ['red hearts', 'orange triangles', 'yellow stars', 'green clovers', 'blue rounds', 'purple hexagons', 'teal diamonds'];

const TAU = Math.PI * 2;

/** The outline of a candy, centred on 0, 0 and about 1 across from the middle to the edge. */
export function outline(c: number): Path2D {
  const p = new Path2D();
  const poly = (pts: [number, number][], r: number) => {
    // Rounded corners: start half way along the last side.
    const n = pts.length;
    p.moveTo((pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2);
    for (let i = 0; i < n; i++) {
      const [bx, by] = pts[(i + 1) % n];
      p.arcTo(pts[i][0], pts[i][1], bx, by, r);
    }
    p.closePath();
  };
  const ring = (n: number, radius: (k: number) => number, turn: number): [number, number][] =>
    Array.from({ length: n }, (_, k) => {
      const a = turn + (k * TAU) / n;
      return [Math.cos(a) * radius(k), Math.sin(a) * radius(k)];
    });
  if (c === 0) {
    p.moveTo(0, 0.92);
    p.bezierCurveTo(-0.55, 0.5, -1, 0.15, -0.98, -0.32);
    p.bezierCurveTo(-0.95, -0.95, -0.22, -1, 0, -0.45);
    p.bezierCurveTo(0.22, -1, 0.95, -0.95, 0.98, -0.32);
    p.bezierCurveTo(1, 0.15, 0.55, 0.5, 0, 0.92);
  } else if (c === 1) {
    poly([[0, -1.2], [1.18, 0.86], [-1.18, 0.86]], 0.3);
  } else if (c === 2) {
    poly(ring(10, (k) => (k % 2 ? 0.62 : 1.12), -Math.PI / 2), 0.13);
  } else if (c === 3) {
    for (const [x, y] of [[-0.42, -0.42], [0.42, -0.42], [0.42, 0.42], [-0.42, 0.42]]) {
      p.moveTo(x + 0.52, y);
      p.arc(x, y, 0.52, 0, TAU);
    }
    p.rect(-0.42, -0.42, 0.84, 0.84);
  } else if (c === 4) {
    p.arc(0, 0, 0.92, 0, TAU);
  } else if (c === 5) {
    poly(ring(6, () => 1.04, 0), 0.2);
  } else {
    poly([[0, -1.12], [0.95, 0], [0, 1.12], [-0.95, 0]], 0.2);
  }
  return p;
}

/** Draw a candy centred on 0, 0 in a square `s` across. */
function paint(ctx: CanvasRenderingContext2D, s: number, c: number, kind: number): void {
  const r = s * 0.39;
  ctx.save();
  ctx.scale(r, r);
  ctx.lineJoin = 'round';
  if (kind === BOMB) {
    // A swirl of every colour.
    for (let k = 0; k < CANDY_COLOURS.length; k++) {
      const a = (k * TAU) / CANDY_COLOURS.length;
      const b = a + TAU / CANDY_COLOURS.length;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(Math.cos(a - 0.7) * 0.6, Math.sin(a - 0.7) * 0.6, Math.cos(a), Math.sin(a));
      ctx.arc(0, 0, 1, a, b);
      ctx.quadraticCurveTo(Math.cos(b - 0.7) * 0.6, Math.sin(b - 0.7) * 0.6, 0, 0);
      ctx.fillStyle = CANDY_COLOURS[k];
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, TAU);
    ctx.strokeStyle = '#3a2a4a';
    ctx.lineWidth = 0.14;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 0.26, 0, TAU);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.restore();
    return;
  }

  const colour = CANDY_COLOURS[c];
  const wrapped = kind === WRAP || kind === ARMED;
  if (wrapped) {
    // Twisted paper ends and a pale wrapper behind the candy.
    ctx.fillStyle = colour;
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 0.06;
    for (const d of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(d * 0.72, d * -0.72);
      ctx.lineTo(d * 1.24, d * -0.78);
      ctx.lineTo(d * 1.02, d * -1.02);
      ctx.lineTo(d * 0.78, d * -1.24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.roundRect(-1, -1, 2, 2, 0.42);
    ctx.fillStyle = '#fff6dc';
    ctx.fill();
    ctx.strokeStyle = colour;
    ctx.lineWidth = 0.16;
    ctx.stroke();
    ctx.scale(0.68, 0.68);
  }
  const shape = outline(c);
  ctx.strokeStyle = 'rgba(0,0,0,0.38)';
  ctx.lineWidth = 0.14;
  ctx.stroke(shape);
  ctx.fillStyle = colour;
  ctx.fill(shape);
  ctx.save();
  ctx.clip(shape);
  if (kind === ROW || kind === COL) {
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    for (const o of [-0.62, 0, 0.62]) {
      if (kind === ROW) ctx.fillRect(-1.3, o - 0.13, 2.6, 0.26);
      else ctx.fillRect(o - 0.13, -1.3, 0.26, 2.6);
    }
  } else {
    // Shade below, shine above.
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.beginPath();
    ctx.ellipse(0, 1.15, 1.4, 0.75, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(-0.3, -0.42, 0.3, 0.17, -0.5, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  ctx.restore();
}

/** Ready-drawn candies at one size, so a full board costs only image copies. */
export class CandySprites {
  private cache = new Map<string, HTMLCanvasElement>();
  constructor(
    /** Square size in device pixels. */
    readonly size: number,
  ) {}

  get(c: number, kind: number): HTMLCanvasElement {
    const key = `${c}/${kind}`;
    let el = this.cache.get(key);
    if (!el) {
      el = document.createElement('canvas');
      el.width = el.height = Math.max(1, Math.round(this.size));
      const ctx = el.getContext('2d')!;
      ctx.translate(el.width / 2, el.height / 2);
      paint(ctx, el.width, c, kind);
      this.cache.set(key, el);
    }
    return el;
  }
}
