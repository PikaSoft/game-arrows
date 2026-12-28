import { Theme } from '../../../shared/themes';
import { Plate, ScrewsSim } from '../core/sim';
import { Move, PLATE_R, Pt, ScrewsLevel } from '../core/types';

/** Main colour and a darker edge for each plate. */
const COLOURS: [string, string][] = [
  ['#e5686b', '#a93a42'],
  ['#5b93e6', '#2f5fae'],
  ['#f0c04a', '#b98a18'],
  ['#62ba77', '#34804a'],
  ['#a876d6', '#714399'],
  ['#ee9650', '#b5601e'],
  ['#55bfc0', '#278586'],
];

/** Board edge beyond the outer holes, and room beyond that for plates that swing out. */
const EDGE = 0.72;
const ROOM = 0.18;
const HOLE_R = 0.2;
const HEAD_R = 0.3;
/** Smallest distance from a hole that still counts as tapping it, in CSS pixels. */
const TAP_PX = 24;
const FLY_MS = 200;

interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  colour: string;
  t0: number;
  ms: number;
}

interface Sprite {
  face: HTMLCanvasElement;
  shade: HTMLCanvasElement;
  /** Top left corner in the plate's coordinates, and size, in board units. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export class ScrewsRenderer {
  sim: ScrewsSim | null = null;
  level: ScrewsLevel | null = null;
  /** Board hole whose screw is lifted, or -1. */
  lifted = -1;
  hint: Move | null = null;

  private ctx: CanvasRenderingContext2D;
  private cssW = 0;
  private cssH = 0;
  private dpr = 1;
  private unit = 50;
  private ox = 0;
  private oy = 0;
  private puffs: Puff[] = [];
  private ghosts: { plate: Plate; t0: number }[] = [];
  private flight: (Move & { t0: number }) | null = null;
  private refused: { hole: number; t0: number } | null = null;
  private sprites = new Map<number, Sprite>();

  constructor(
    private canvas: HTMLCanvasElement,
    public theme: Theme,
  ) {
    this.ctx = canvas.getContext('2d')!;
  }

  setLevel(sim: ScrewsSim | null, level: ScrewsLevel | null): void {
    this.sim = sim;
    this.level = level;
    this.puffs = [];
    this.sprites.clear();
    this.clearMarks();
  }

  /** Show another state of the same level, after an undo or a hint. */
  setSim(sim: ScrewsSim): void {
    this.sim = sim;
    this.clearMarks();
  }

  private clearMarks(): void {
    this.lifted = -1;
    this.hint = null;
    this.ghosts = [];
    this.flight = null;
    this.refused = null;
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.cssW = r.width;
    this.cssH = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.sprites.clear();
    const l = this.level;
    if (!l) return;
    const w = l.cols - 1 + (EDGE + ROOM) * 2;
    const h = l.rows - 1 + (EDGE + ROOM) * 2;
    this.unit = Math.max(12, Math.min(this.cssW / w, this.cssH / h, 84));
    this.ox = (this.cssW - (l.cols - 1) * this.unit) / 2;
    this.oy = (this.cssH - (l.rows - 1) * this.unit) / 2;
  }

  /** The nearest board hole to a point on the page, or -1. */
  holeAt(clientX: number, clientY: number): number {
    if (!this.level) return -1;
    const box = this.canvas.getBoundingClientRect();
    const x = (clientX - box.left - this.ox) / this.unit;
    const y = (clientY - box.top - this.oy) / this.unit;
    let best = -1;
    let bestD = Math.max(0.55, TAP_PX / this.unit);
    this.level.holes.forEach(([hx, hy], i) => {
      const d = Math.hypot(hx - x, hy - y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  /** Where a board hole is on the page. */
  pageAt(hole: number): { x: number; y: number } {
    const box = this.canvas.getBoundingClientRect();
    const [x, y] = this.level!.holes[hole];
    return { x: box.left + this.ox + x * this.unit, y: box.top + this.oy + y * this.unit };
  }

  fly(m: Move): void {
    this.flight = { ...m, t0: performance.now() };
  }

  refuse(hole: number): void {
    this.refused = { hole, t0: performance.now() };
  }

  drop(plate: Plate): void {
    this.ghosts.push({ plate, t0: performance.now() });
  }

  confetti(): void {
    const l = this.level;
    if (!l) return;
    const now = performance.now();
    for (let k = 0; k < 70; k++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6;
      const v = 4 + Math.random() * 6;
      this.puffs.push({ x: (l.cols - 1) / 2, y: l.rows - 1, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 0.07 + Math.random() * 0.05, colour: this.theme.confetti[k % this.theme.confetti.length], t0: now, ms: 1300 });
    }
  }

  draw(): void {
    const { ctx, unit: u, theme } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    const s = this.sim;
    const l = this.level;
    if (!s || !l) return;
    const now = performance.now();
    ctx.save();
    // From here on everything is drawn in board units.
    ctx.translate(this.ox, this.oy);
    ctx.scale(u, u);
    ctx.lineCap = ctx.lineJoin = 'round';

    this.board(l);
    for (const [x, y] of l.holes) this.hole(x, y);
    for (const p of s.plates) this.plate(p, 1);
    this.ghosts = this.ghosts.filter((g) => now - g.t0 < 450);
    for (const { plate: p, t0 } of this.ghosts) {
      const t = (now - t0) / 1000;
      this.plate({ ...p, x: p.x + p.vx * t, y: p.y + p.vy * t + 11 * t * t }, 1 - t / 0.45);
    }

    // Mark holes: where the lifted screw can go, and faintly the ones under a plate.
    l.holes.forEach(([x, y], i) => {
      if (s.screwed[i]) return;
      const open = s.open(i);
      if (!open) this.ring(x, y, HOLE_R, 'rgba(255,255,255,0.55)', 0.035, [0.07, 0.09]);
      else if (this.lifted >= 0) this.ring(x, y, 0.32, theme.moving, 0.07);
    });
    if (this.hint) {
      const [x, y] = l.holes[this.hint.to];
      const pulse = 0.36 + 0.05 * Math.sin(now / 160);
      this.ring(x, y, pulse, theme.accent, 0.11);
      const [a, b] = l.holes[this.hint.from];
      this.ring(a, b, pulse + 0.03, theme.accent, 0.11);
    }
    if (this.refused) {
      const t = (now - this.refused.t0) / 450;
      if (t >= 1) this.refused = null;
      else {
        const [x, y] = l.holes[this.refused.hole];
        ctx.globalAlpha = 1 - t;
        this.ring(x, y, 0.34, theme.danger, 0.1);
        ctx.globalAlpha = 1;
      }
    }

    const fly = this.flight;
    const ft = fly ? (now - fly.t0) / FLY_MS : 1;
    if (ft >= 1) this.flight = null;
    l.holes.forEach(([x, y], i) => {
      if (!s.screwed[i] || i === this.lifted || (this.flight && i === fly!.to)) return;
      this.screw(x, y, 0, x * 1.7 + y * 2.3);
    });
    if (this.lifted >= 0) {
      const [x, y] = l.holes[this.lifted];
      this.screw(x, y, 1, x * 1.7 + y * 2.3 + now / 500);
    }
    if (this.flight) {
      const [ax, ay] = l.holes[this.flight.from];
      const [bx, by] = l.holes[this.flight.to];
      const t = ft * ft * (3 - 2 * ft);
      this.screw(ax + (bx - ax) * t, ay + (by - ay) * t, 1 - ft * ft, bx * 1.7 + by * 2.3 - (1 - ft) * 5);
    }
    this.drawPuffs(now);
    ctx.restore();
  }

  private ring(x: number, y: number, r: number, colour: string, width: number, dash: number[] = []): void {
    const { ctx } = this;
    ctx.setLineDash(dash);
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private board(l: ScrewsLevel): void {
    const { ctx, theme } = this;
    const w = l.cols - 1 + EDGE * 2;
    const h = l.rows - 1 + EDGE * 2;
    ctx.beginPath();
    ctx.roundRect(-EDGE, -EDGE, w, h, 0.35);
    ctx.fillStyle = '#c99a66';
    ctx.fill();
    ctx.save();
    ctx.clip();
    // Planks with a little grain.
    ctx.strokeStyle = 'rgba(90,52,20,0.16)';
    for (let y = -EDGE, k = 0; y < h; y += 0.31, k++) {
      ctx.lineWidth = k % 4 === 0 ? 0.045 : 0.02;
      ctx.beginPath();
      ctx.moveTo(-EDGE, y);
      if (k % 4 === 0) ctx.lineTo(w, y);
      else ctx.bezierCurveTo(w * 0.25, y + 0.16 * Math.sin(k * 2.1), w * 0.6, y - 0.16 * Math.cos(k * 1.3), w, y);
      ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.roundRect(-EDGE, -EDGE, w, h, 0.35);
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 0.07;
    ctx.stroke();
  }

  private hole(x: number, y: number): void {
    const { ctx } = this;
    ctx.fillStyle = '#4a2c14';
    ctx.beginPath();
    ctx.arc(x, y, HOLE_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,235,205,0.45)';
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    ctx.arc(x, y, HOLE_R + 0.01, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }

  private plate(p: Plate, alpha: number): void {
    const { ctx } = this;
    const sp = this.sprite(p);
    ctx.globalAlpha = Math.max(0, alpha);
    for (const [img, lift] of [[sp.shade, 0.05 + p.layer * 0.025], [sp.face, 0]] as const) {
      ctx.save();
      ctx.translate(p.x + lift * 0.6, p.y + lift);
      ctx.transform(p.c, p.s, -p.s, p.c, 0, 0);
      ctx.drawImage(img, sp.x, sp.y, sp.w, sp.h);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** A plate drawn once with its holes cut out, then only moved and turned. */
  private sprite(p: Plate): Sprite {
    const old = this.sprites.get(p.id);
    if (old) return old;
    const all = p.parts.flat();
    const pad = PLATE_R + 0.05;
    const x = Math.min(...all.map((q) => q[0])) - pad;
    const y = Math.min(...all.map((q) => q[1])) - pad;
    const w = Math.max(...all.map((q) => q[0])) + pad - x;
    const h = Math.max(...all.map((q) => q[1])) + pad - y;
    const scale = this.unit * this.dpr;
    const [main, dark] = COLOURS[this.level!.plates[p.id].colour];
    const make = (paint: (c: CanvasRenderingContext2D, fill: (r: number, colour: string) => void) => void) => {
      const cv = document.createElement('canvas');
      cv.width = Math.ceil(w * scale);
      cv.height = Math.ceil(h * scale);
      const c = cv.getContext('2d')!;
      c.scale(cv.width / w, cv.height / h);
      c.translate(-x, -y);
      c.lineCap = c.lineJoin = 'round';
      paint(c, (r, colour) => {
        c.fillStyle = c.strokeStyle = colour;
        c.lineWidth = r * 2;
        for (const q of p.parts) {
          c.beginPath();
          q.forEach(([a, b]: Pt, i) => (i ? c.lineTo(a, b) : c.moveTo(a, b)));
          c.closePath();
          c.fill();
          c.stroke();
        }
      });
      c.globalCompositeOperation = 'destination-out';
      for (const [a, b] of p.holes) {
        c.beginPath();
        c.arc(a, b, HOLE_R, 0, Math.PI * 2);
        c.fill();
      }
      return cv;
    };
    const face = make((c, fill) => {
      fill(PLATE_R, dark);
      fill(PLATE_R - 0.05, main);
      c.strokeStyle = dark;
      c.lineWidth = 0.05;
      for (const [a, b] of p.holes) {
        c.beginPath();
        c.arc(a, b, HOLE_R + 0.02, 0, Math.PI * 2);
        c.stroke();
      }
    });
    const shade = make((_, fill) => fill(PLATE_R, 'rgb(45,25,8)'));
    const sc = shade.getContext('2d')!;
    // Fade the whole shadow at once, so overlapping strokes do not show.
    sc.setTransform(1, 0, 0, 1, 0, 0);
    sc.globalCompositeOperation = 'destination-in';
    sc.fillStyle = 'rgba(0,0,0,0.35)';
    sc.fillRect(0, 0, shade.width, shade.height);
    const sp = { face, shade, x, y, w, h };
    this.sprites.set(p.id, sp);
    return sp;
  }

  /** `lift` from 0 (screwed in) to 1 (held above the board). */
  private screw(x: number, y: number, lift: number, angle: number): void {
    const { ctx } = this;
    const r = HEAD_R * (1 + 0.18 * lift);
    ctx.fillStyle = 'rgba(40,22,8,0.35)';
    ctx.beginPath();
    ctx.arc(x + 0.02 + 0.08 * lift, y + 0.05 + 0.16 * lift, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(x, y - 0.1 * lift);
    ctx.fillStyle = '#6d7480';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c3cad3';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.arc(-r * 0.12, -r * 0.16, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(angle);
    ctx.strokeStyle = '#4c525c';
    ctx.lineWidth = r * 0.24;
    ctx.beginPath();
    ctx.moveTo(-r * 0.48, 0);
    ctx.lineTo(r * 0.48, 0);
    ctx.moveTo(0, -r * 0.48);
    ctx.lineTo(0, r * 0.48);
    ctx.stroke();
    ctx.restore();
  }

  private drawPuffs(now: number): void {
    const { ctx } = this;
    this.puffs = this.puffs.filter((p) => now - p.t0 < p.ms);
    for (const p of this.puffs) {
      const sec = (now - p.t0) / 1000;
      ctx.globalAlpha = 1 - (now - p.t0) / p.ms;
      ctx.fillStyle = p.colour;
      ctx.fillRect(p.x + p.vx * sec - p.r, p.y + p.vy * sec + 8 * sec * sec - p.r * 0.6, p.r * 2, p.r * 1.2);
    }
    ctx.globalAlpha = 1;
  }
}
