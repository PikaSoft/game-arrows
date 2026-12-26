import { Theme } from '../../../shared/themes';
import { ARMED, Blast, BOMB, Candy, Snapshot, Step } from '../core/types';
import { CANDY_COLOURS, CandySprites } from './candies';

export interface BoardShape {
  cols: number;
  rows: number;
  holes: boolean[];
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  t0: number;
  life: number;
  size: number;
}
interface Popup {
  x: number;
  y: number;
  text: string;
  t0: number;
}

const SWAP_MS = 170;
const BAD_MS = 300;
const CLEAR_MS = 260;
const SHUFFLE_MS = 500;
const POPUP_MS = 900;
/** Falling speeds up: this many squares per ms squared, halved. */
const FALL = 0.00005;

type Anim = Step | { kind: 'bad'; a: number; b: number; after: Snapshot };

/** Plays the steps of a move one after another, from one snapshot of the board to the next. */
export class SweetsRenderer {
  /** The square tapped first, waiting for a neighbour. */
  picked = -1;
  /** Two squares to swap, shown until the next move. */
  hint: [number, number] | null = null;
  cell = 40;
  ox = 0;
  oy = 0;

  private ctx: CanvasRenderingContext2D;
  private cssW = 0;
  private cssH = 0;
  private dpr = 1;
  private shape: BoardShape | null = null;
  private view: Snapshot | null = null;
  private queue: Anim[] = [];
  private anim: Anim | null = null;
  private t0 = 0;
  private onStep: (s: Step) => void = () => {};
  private onDone: () => void = () => {};
  private sprites = new CandySprites(1);
  private particles: Particle[] = [];
  private popups: Popup[] = [];
  private raf = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    public theme: Theme,
  ) {
    this.ctx = canvas.getContext('2d')!;
  }

  get busy(): boolean {
    return !!this.anim || this.queue.length > 0;
  }

  /** Show a board at rest, dropping anything still playing. */
  setBoard(shape: BoardShape | null, view: Snapshot | null): void {
    this.stop();
    this.shape = shape;
    this.view = view;
    this.particles = [];
    this.popups = [];
    this.picked = -1;
    this.hint = null;
    this.layout();
    this.invalidate();
  }

  /** Forget any animation and its callbacks, and stop drawing. */
  stop(): void {
    this.queue = [];
    this.anim = null;
    this.onDone = () => {};
    this.onStep = () => {};
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  play(steps: Step[], onStep: (s: Step) => void, onDone: () => void): void {
    this.queue = steps.slice();
    this.onStep = onStep;
    this.onDone = onDone;
    this.next(performance.now());
    this.invalidate();
  }

  /** Two candies start to swap and slide back. */
  playBad(a: number, b: number): void {
    if (!this.view) return;
    this.queue = [{ kind: 'bad', a, b, after: this.view }];
    this.onStep = () => {};
    this.onDone = () => {};
    this.next(performance.now());
    this.invalidate();
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.cssW = r.width;
    this.cssH = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.layout();
    this.invalidate();
  }

  private layout(): void {
    const s = this.shape;
    if (!s || !this.cssW) return;
    this.cell = Math.max(16, Math.min((this.cssW - 20) / s.cols, (this.cssH - 28) / s.rows, 64));
    this.ox = (this.cssW - s.cols * this.cell) / 2;
    this.oy = (this.cssH - s.rows * this.cell) / 2;
    const px = Math.round(this.cell * this.dpr);
    if (px !== this.sprites.size) this.sprites = new CandySprites(px);
  }

  /** The square under a point, or -1. */
  cellAt(px: number, py: number): number {
    const s = this.shape;
    if (!s) return -1;
    const x = Math.floor((px - this.ox) / this.cell);
    const y = Math.floor((py - this.oy) / this.cell);
    return x < 0 || y < 0 || x >= s.cols || y >= s.rows || s.holes[y * s.cols + x] ? -1 : y * s.cols + x;
  }

  celebrate(): void {
    const t0 = performance.now();
    for (let k = 0; k < 90; k++) {
      this.particles.push({
        x: Math.random() * this.cssW,
        y: -10 - Math.random() * 60,
        vx: (Math.random() - 0.5) * 0.08,
        vy: 0.12 + Math.random() * 0.18,
        color: CANDY_COLOURS[k % CANDY_COLOURS.length],
        t0: t0 + Math.random() * 400,
        life: 2200,
        size: 3 + Math.random() * 3,
      });
    }
    this.invalidate();
  }

  invalidate(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.draw();
    });
  }

  private x(i: number): number {
    return this.ox + ((i % this.shape!.cols) + 0.5) * this.cell;
  }
  private y(i: number): number {
    return this.oy + (Math.floor(i / this.shape!.cols) + 0.5) * this.cell;
  }

  private next(now: number): void {
    this.anim = this.queue.shift() ?? null;
    this.t0 = now;
    const a = this.anim;
    if (!a) return;
    if (a.kind === 'clear') {
      this.popups.push({ x: this.x(a.at), y: this.y(a.at), text: `+${a.points}`, t0: now });
      const keep = new Set(a.after.cells.map((k) => k?.id));
      this.view!.cells.forEach((k, i) => {
        if (!k || keep.has(k.id)) return;
        for (let n = 0; n < 5; n++) {
          const dir = Math.random() * Math.PI * 2;
          const v = 0.03 + Math.random() * 0.09;
          this.particles.push({
            x: this.x(i),
            y: this.y(i),
            vx: Math.cos(dir) * v,
            vy: Math.sin(dir) * v - 0.04,
            color: k.c < 0 ? CANDY_COLOURS[n] : CANDY_COLOURS[k.c],
            t0: now + 60,
            life: 420,
            size: this.cell * (0.06 + Math.random() * 0.07),
          });
        }
      });
    }
    if (a.kind !== 'bad') this.onStep(a);
  }

  private duration(a: Anim): number {
    if (a.kind === 'swap') return SWAP_MS;
    if (a.kind === 'bad') return BAD_MS;
    if (a.kind === 'clear') return CLEAR_MS;
    if (a.kind === 'shuffle') return SHUFFLE_MS;
    let far = 0;
    this.eachMove(a, (_k, i, fromRow) => (far = Math.max(far, Math.floor(i / this.shape!.cols) - fromRow)));
    return far ? Math.sqrt(far / FALL) + 40 : 0;
  }

  /** Every candy after a fall, with the row it started from. */
  private eachMove(a: Step & { kind: 'fall' }, fn: (k: Candy, i: number, fromRow: number) => void): void {
    const { cols } = this.shape!;
    const was = new Map<number, number>();
    this.view!.cells.forEach((k, i) => k && was.set(k.id, i));
    a.after.cells.forEach((k, i) => {
      if (k) fn(k, i, a.from.get(k.id) ?? Math.floor((was.get(k.id) ?? i) / cols));
    });
  }

  private draw(): void {
    const ctx = this.ctx;
    const now = performance.now();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    if (this.shape && this.view) {
      let finished: (() => void) | null = null;
      while (this.anim) {
        const d = this.duration(this.anim);
        if (now - this.t0 < d) break;
        this.view = this.anim.after;
        this.next(Math.max(this.t0 + d, now - 40));
        if (!this.anim) finished = this.onDone;
      }
      this.drawSquares();
      this.drawCandies(now);
      this.drawMarks(now);
      finished?.();
    }
    this.drawPopups(now);
    this.drawParticles(now);
    if (this.anim || this.popups.length || this.particles.length || this.hint) this.invalidate();
  }

  private drawSquares(): void {
    const ctx = this.ctx;
    const { cols, holes } = this.shape!;
    const c = this.cell;
    // The tray, one overlapping rounded square per cell, so it follows the board's outline.
    ctx.fillStyle = this.theme.surface;
    ctx.beginPath();
    holes.forEach((h, i) => {
      if (!h) ctx.roundRect(this.x(i) - c / 2 - 5, this.y(i) - c / 2 - 5, c + 10, c + 10, c * 0.22);
    });
    ctx.fill();
    // Jelly and frosting change part way through a clear, when the candy has gone.
    const mid = this.anim?.kind === 'clear' && performance.now() - this.t0 > CLEAR_MS / 2 ? this.anim.after : this.view!;
    holes.forEach((h, i) => {
      if (h) return;
      const x = this.x(i) - c / 2;
      const y = this.y(i) - c / 2;
      ctx.beginPath();
      ctx.roundRect(x + 1, y + 1, c - 2, c - 2, c * 0.16);
      ctx.fillStyle = this.theme.line;
      ctx.globalAlpha = ((i % cols) + Math.floor(i / cols)) % 2 ? 0.07 : 0.12;
      ctx.fill();
      ctx.globalAlpha = 1;
      const j = mid.jelly[i];
      if (j) {
        ctx.fillStyle = j > 1 ? 'rgba(214,48,128,0.72)' : 'rgba(240,120,175,0.5)';
        ctx.fill();
        ctx.lineWidth = j > 1 ? 2.5 : 1.5;
        ctx.strokeStyle = j > 1 ? 'rgba(150,20,85,0.9)' : 'rgba(214,48,128,0.65)';
        ctx.stroke();
      }
    });
    holes.forEach((_, i) => mid.frost[i] && this.drawFrost(i, mid.frost[i]));
  }

  private drawFrost(i: number, layers: number): void {
    const ctx = this.ctx;
    const c = this.cell;
    const x = this.x(i);
    const y = this.y(i);
    ctx.fillStyle = '#a9bfd2';
    ctx.beginPath();
    ctx.roundRect(x - c * 0.46, y - c * 0.42, c * 0.92, c * 0.9, c * 0.2);
    ctx.fill();
    ctx.fillStyle = '#fbfdff';
    ctx.beginPath();
    ctx.roundRect(x - c * 0.46, y - c * 0.46, c * 0.92, c * 0.84, c * 0.2);
    ctx.fill();
    ctx.strokeStyle = '#9fb7cc';
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.5, c * 0.055);
    // One wave of icing for each layer.
    for (let k = 0; k < layers; k++) {
      const yy = y - c * 0.04 + (k - (layers - 1) / 2) * c * 0.32;
      ctx.beginPath();
      ctx.moveTo(x - c * 0.28, yy);
      ctx.bezierCurveTo(x - c * 0.14, yy - c * 0.2, x - c * 0.06, yy + c * 0.2, x + c * 0.04, yy);
      ctx.bezierCurveTo(x + c * 0.12, yy - c * 0.18, x + c * 0.2, yy + c * 0.1, x + c * 0.28, yy - c * 0.02);
      ctx.stroke();
    }
  }

  private candy(k: Candy, x: number, y: number, scale = 1, alpha = 1): void {
    if (scale <= 0 || alpha <= 0) return;
    const s = this.cell * scale;
    this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(this.sprites.get(k.c, k.s), x - s / 2, y - s / 2, s, s);
    this.ctx.globalAlpha = 1;
  }

  private drawCandies(now: number): void {
    const ctx = this.ctx;
    const a = this.anim;
    const view = this.view!;
    const t = now - this.t0;
    if (!a) {
      view.cells.forEach((k, i) => {
        const wiggle = this.hint?.includes(i) ? 1 + 0.09 * Math.sin(now / 130) : 1;
        if (k) this.candy(k, this.x(i), this.y(i), wiggle);
      });
      return;
    }
    if (a.kind === 'bad') {
      // Half way over and back.
      const f = Math.sin((Math.PI * Math.min(1, t / BAD_MS))) * 0.5;
      view.cells.forEach((k, i) => {
        if (!k) return;
        const to = i === a.a ? a.b : i === a.b ? a.a : i;
        this.candy(k, this.x(i) + (this.x(to) - this.x(i)) * f, this.y(i) + (this.y(to) - this.y(i)) * f);
      });
      return;
    }
    if (a.kind === 'swap' || a.kind === 'shuffle') {
      const p = Math.min(1, t / this.duration(a));
      const f = p * p * (3 - 2 * p);
      const to = new Map<number, number>();
      a.after.cells.forEach((k, i) => k && to.set(k.id, i));
      view.cells.forEach((k, i) => {
        if (!k) return;
        const j = to.get(k.id) ?? i;
        this.candy(f < 0.5 ? k : (a.after.cells[j] ?? k), this.x(i) + (this.x(j) - this.x(i)) * f, this.y(i) + (this.y(j) - this.y(i)) * f);
      });
      return;
    }
    if (a.kind === 'clear') {
      const p = Math.min(1, t / CLEAR_MS);
      const after = new Map<number, Candy>();
      a.after.cells.forEach((k) => k && after.set(k.id, k));
      view.cells.forEach((k, i) => {
        if (!k) return;
        const stays = after.get(k.id);
        if (!stays) this.candy(k, this.x(i), this.y(i), 1 + 0.25 * Math.sin(p * Math.PI) - p, 1 - p * p);
        else this.candy(stays, this.x(i), this.y(i), stays.s === ARMED ? 1 + 0.15 * Math.sin(p * Math.PI * 3) : 1);
      });
      for (const i of a.made) this.candy(a.after.cells[i]!, this.x(i), this.y(i), Math.min(1, p * 1.4) * (1 + 0.25 * Math.sin(p * Math.PI)));
      for (const b of a.blasts) this.drawBlast(b, p);
      return;
    }
    // Falling. New candies come in from above, hidden until they pass the board's top edge.
    ctx.save();
    ctx.beginPath();
    this.shape!.holes.forEach((h, i) => !h && ctx.rect(this.x(i) - this.cell / 2, this.y(i) - this.cell / 2, this.cell, this.cell));
    ctx.clip();
    this.eachMove(a, (k, i, fromRow) => {
      const row = Math.min(Math.floor(i / this.shape!.cols), fromRow + FALL * t * t);
      this.candy(k, this.x(i), this.oy + (row + 0.5) * this.cell);
    });
    ctx.restore();
  }

  private drawBlast(b: Blast, p: number): void {
    const ctx = this.ctx;
    const { cols, rows } = this.shape!;
    const c = this.cell;
    const x = this.x(b.at);
    const y = this.y(b.at);
    const grow = Math.min(1, p * 2);
    ctx.save();
    ctx.globalAlpha = (1 - p) * 0.85;
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    ctx.shadowColor = this.theme.accent;
    ctx.shadowBlur = c * 0.3;
    if (b.kind === 'row' || b.kind === 'col') {
      const w = c * 0.34 * (1 - p * 0.6);
      const lo = b.kind === 'row' ? this.ox : this.oy;
      const hi = lo + (b.kind === 'row' ? cols : rows) * c;
      const from = (b.kind === 'row' ? x : y) + (lo - (b.kind === 'row' ? x : y)) * grow;
      const to = (b.kind === 'row' ? x : y) + (hi - (b.kind === 'row' ? x : y)) * grow;
      ctx.beginPath();
      if (b.kind === 'row') ctx.roundRect(from, y - w / 2, to - from, w, w / 2);
      else ctx.roundRect(x - w / 2, from, w, to - from, w / 2);
      ctx.fill();
    } else if (b.kind === 'square') {
      const r = ((b.reach ?? 1) + 0.5) * c * grow;
      ctx.lineWidth = c * 0.2 * (1 - p);
      ctx.beginPath();
      ctx.roundRect(x - r, y - r, r * 2, r * 2, c * 0.4);
      ctx.stroke();
    } else {
      ctx.lineWidth = Math.max(1.5, c * 0.06);
      ctx.beginPath();
      for (const i of b.targets ?? []) {
        ctx.moveTo(x, y);
        ctx.lineTo(x + (this.x(i) - x) * grow, y + (this.y(i) - y) * grow);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  /** The picked candy, and the pair a hint points at. */
  private drawMarks(now: number): void {
    const ctx = this.ctx;
    const c = this.cell;
    const ring = (i: number, colour: string) => {
      ctx.strokeStyle = colour;
      ctx.lineWidth = Math.max(2.5, c * 0.07);
      ctx.beginPath();
      ctx.roundRect(this.x(i) - c / 2 + 1, this.y(i) - c / 2 + 1, c - 2, c - 2, c * 0.18);
      ctx.stroke();
    };
    if (this.hint) {
      ctx.globalAlpha = 0.65 + 0.35 * Math.sin(now / 130);
      for (const i of this.hint) ring(i, this.theme.accent);
      ctx.globalAlpha = 1;
    }
    if (this.picked >= 0) ring(this.picked, this.theme.line);
  }

  private drawPopups(now: number): void {
    const ctx = this.ctx;
    this.popups = this.popups.filter((q) => now - q.t0 < POPUP_MS);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.font = `800 ${Math.max(15, this.cell * 0.5)}px system-ui, sans-serif`;
    for (const q of this.popups) {
      const t = (now - q.t0) / POPUP_MS;
      const x = Math.min(this.cssW - 30, Math.max(30, q.x));
      const y = q.y - t * this.cell;
      ctx.globalAlpha = 1 - t * t;
      ctx.strokeStyle = this.theme.surface;
      ctx.lineWidth = 5;
      ctx.strokeText(q.text, x, y);
      ctx.fillStyle = this.theme.text;
      ctx.fillText(q.text, x, y);
    }
    ctx.globalAlpha = 1;
  }

  private drawParticles(now: number): void {
    const ctx = this.ctx;
    this.particles = this.particles.filter((q) => now - q.t0 < q.life);
    for (const q of this.particles) {
      const dt = now - q.t0;
      if (dt < 0) continue;
      ctx.globalAlpha = 1 - dt / q.life;
      ctx.fillStyle = q.color;
      ctx.beginPath();
      ctx.arc(q.x + q.vx * dt, q.y + q.vy * dt + 0.00012 * dt * dt, q.size / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** A small picture of a candy, for the goals above the board. */
  static picture(c: number): string {
    return new CandySprites(48).get(c, c < 0 ? BOMB : 0).toDataURL();
  }
}
