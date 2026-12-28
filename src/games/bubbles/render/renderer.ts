import { Theme } from '../../../shared/themes';
import { FIELD_H, LAUNCH_X, LAUNCH_Y, LINE_Y, Trace } from '../core/aim';
import { Board, FIELD_W, ROW_H } from '../core/board';
import { BOMB, DUCK, EMPTY, Gone, isColour, ShotResult } from '../core/types';
import { BUBBLE_COLOURS, BubbleSprites, burstColour } from './bubbles';

/** Where the waiting bubble sits, and how big it is next to the one in the launcher. */
const NEXT_X = LAUNCH_X - 2.1;
const NEXT_SIZE = 0.72;
/** Flight speed, in bubbles per ms. */
const SPEED = 0.034;
const PUSH_MS = 260;
const POP_MS = 200;
const POPUP_MS = 900;
const GRAVITY = 0.00004;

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
interface Leaving extends Gone {
  x: number;
  y: number;
  t0: number;
  vx: number;
}

/** Draws the field in units of one bubble. Popping and dropping play on while the next shot is aimed. */
export class BubblesRenderer {
  /** The path to show while aiming, or for a hint. */
  guide: Trace | null = null;
  hinting = false;
  current = EMPTY;
  next = EMPTY;
  /** Pixels per bubble. */
  unit = 30;

  private ctx: CanvasRenderingContext2D;
  private cssW = 0;
  private cssH = 0;
  private dpr = 1;
  private ox = 0;
  private oy = 0;
  private board: Board | null = null;
  private flight: { r: ShotResult; t0: number; final: Board; onLand: () => void; onDone: () => void } | null = null;
  private push: { rows: number; t0: number; onDone: () => void } | null = null;
  private popping: Leaving[] = [];
  private falling: Leaving[] = [];
  private blast: { x: number; y: number; t0: number } | null = null;
  private particles: Particle[] = [];
  private popups: { x: number; y: number; text: string; t0: number }[] = [];
  private sprites = new BubbleSprites(1);
  private raf = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    public theme: Theme,
  ) {
    this.ctx = canvas.getContext('2d')!;
  }

  get busy(): boolean {
    return !!this.flight || !!this.push;
  }

  /** Show a board at rest, dropping anything still playing. */
  setBoard(b: Board | null): void {
    this.stop();
    this.board = b?.clone() ?? null;
    this.popping = [];
    this.falling = [];
    this.particles = [];
    this.popups = [];
    this.blast = null;
    this.guide = null;
    this.hinting = false;
    this.invalidate();
  }

  /** Forget the shot being played and its callbacks, and stop drawing. */
  stop(): void {
    this.flight = null;
    this.push = null;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** Fly a shot that has already been worked out, ending on the board `final`. */
  play(r: ShotResult, final: Board, onLand: () => void, onDone: () => void): void {
    this.guide = null;
    this.hinting = false;
    this.flight = { r, t0: performance.now(), final: final.clone(), onLand, onDone };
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
    this.unit = Math.max(10, Math.min((this.cssW - 12) / FIELD_W, (this.cssH - 12) / FIELD_H, 52));
    this.ox = (this.cssW - FIELD_W * this.unit) / 2;
    this.oy = (this.cssH - FIELD_H * this.unit) / 2;
    const px = Math.round(this.unit * this.dpr);
    if (px !== this.sprites.size) this.sprites = new BubbleSprites(px);
    this.invalidate();
  }

  /** A point on the canvas in field units. */
  toField(px: number, py: number): [number, number] {
    return [(px - this.ox) / this.unit, (py - this.oy) / this.unit];
  }

  /** True on the launcher or the bubble waiting beside it. */
  onLauncher(x: number, y: number): boolean {
    return y > LAUNCH_Y - 0.8 && x > NEXT_X - 0.8 && x < LAUNCH_X + 0.9;
  }

  celebrate(): void {
    const t0 = performance.now();
    for (let k = 0; k < 90; k++) {
      this.particles.push({
        x: Math.random() * FIELD_W,
        y: -0.3 - Math.random() * 2,
        vx: (Math.random() - 0.5) * 0.002,
        vy: 0.003 + Math.random() * 0.004,
        color: this.theme.confetti[k % this.theme.confetti.length],
        t0: t0 + Math.random() * 400,
        life: 2200,
        size: 0.1 + Math.random() * 0.1,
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

  private burst(x: number, y: number, kind: number, t0: number): void {
    for (let n = 0; n < 6; n++) {
      const dir = Math.random() * Math.PI * 2;
      const v = 0.001 + Math.random() * 0.003;
      this.particles.push({ x, y, vx: Math.cos(dir) * v, vy: Math.sin(dir) * v - 0.001, color: burstColour(kind, n), t0, life: 420, size: 0.08 + Math.random() * 0.1 });
    }
  }

  private land(now: number): void {
    const { r, final, onLand, onDone } = this.flight!;
    const b = this.board!;
    this.flight = null;
    const [x0, y0] = [b.x(r.cell), b.y(r.cell)];
    r.popped.forEach((g) => {
      const x = b.x(g.cell);
      const y = b.y(g.cell);
      // Pops spread out from where the shot landed.
      const t0 = now + Math.hypot(x - x0, y - y0) * 35;
      if (g.kind === DUCK) this.falling.push({ ...g, x, y, t0, vx: 0 });
      else if (g.kind !== BOMB) this.popping.push({ ...g, x, y, t0, vx: 0 });
      this.burst(x, y, g.kind, t0 + 40);
    });
    r.dropped.forEach((g) => this.falling.push({ ...g, x: b.x(g.cell), y: b.y(g.cell), t0: now + 90 + Math.random() * 90, vx: (Math.random() - 0.5) * 0.002 }));
    if (r.ball === BOMB) this.blast = { x: x0, y: y0, t0: now };
    if (r.points) this.popups.push({ x: x0, y: y0, text: `+${r.points}`, t0: now });
    if (r.rows) {
      this.board = final;
      this.push = { rows: r.rows, t0: now, onDone };
      onLand();
    } else {
      this.board = new Board(r.after.slice(), b.parity);
      onLand();
      onDone();
    }
  }

  private draw(): void {
    const now = performance.now();
    if (this.flight && this.board) {
      const { path } = this.flight.r;
      const length = path.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0);
      if ((now - this.flight.t0) * SPEED >= length) this.land(now);
    }
    if (this.push && now - this.push.t0 >= PUSH_MS) {
      const done = this.push.onDone;
      this.push = null;
      done();
    }
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    const b = this.board;
    if (!b) return;
    const u = this.unit;
    ctx.translate(this.ox, this.oy);
    ctx.scale(u, u);
    ctx.fillStyle = this.theme.surface;
    ctx.beginPath();
    ctx.roundRect(-0.08, -0.08, FIELD_W + 0.16, FIELD_H + 0.16, 0.4);
    ctx.fill();
    ctx.save();
    ctx.clip();
    this.drawLine(b);
    const slide = this.push ? (1 - (now - this.push.t0) / PUSH_MS) ** 2 * this.push.rows * ROW_H : 0;
    b.cells.forEach((k, i) => k !== EMPTY && this.bubble(k, b.x(i), b.y(i) - slide));
    if (this.guide) this.drawGuide(b, now);
    this.drawPopping(now);
    this.drawBlast(now);
    this.drawFlight(now);
    this.drawLauncher();
    this.drawFalling(now);
    ctx.restore();
    this.drawParticles(now);
    this.drawPopups(now);
    if (this.busy || this.hinting || this.popping.length || this.falling.length || this.particles.length || this.popups.length || this.blast) this.invalidate();
  }

  private bubble(kind: number, x: number, y: number, size = 1, alpha = 1): void {
    if (size <= 0 || alpha <= 0) return;
    this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(this.sprites.get(kind), x - size / 2, y - size / 2, size, size);
    this.ctx.globalAlpha = 1;
  }

  private drawLine(b: Board): void {
    const ctx = this.ctx;
    // The line stands out once bubbles come close to it.
    const near = b.depth >= 11;
    ctx.strokeStyle = near ? this.theme.danger : this.theme.line;
    ctx.globalAlpha = near ? 0.8 : 0.3;
    ctx.lineWidth = 0.06;
    ctx.setLineDash([0.25, 0.2]);
    ctx.beginPath();
    ctx.moveTo(0.2, LINE_Y);
    ctx.lineTo(FIELD_W - 0.2, LINE_Y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  private drawGuide(b: Board, now: number): void {
    const ctx = this.ctx;
    const { path, cell } = this.guide!;
    const colour = this.hinting ? this.theme.accent : isColour(this.current) ? BUBBLE_COLOURS[this.current] : this.theme.text;
    ctx.fillStyle = colour;
    // Dots evenly spaced along the whole path, bounces included.
    let skip = 0.9;
    for (let i = 1; i < path.length; i++) {
      const [x0, y0] = path[i - 1];
      const [x1, y1] = path[i];
      const d = Math.hypot(x1 - x0, y1 - y0);
      let at = skip;
      for (; at < d; at += 0.5) {
        ctx.beginPath();
        ctx.arc(x0 + ((x1 - x0) * at) / d, y0 + ((y1 - y0) * at) / d, 0.075, 0, Math.PI * 2);
        ctx.fill();
      }
      skip = at - d;
    }
    ctx.globalAlpha = this.hinting ? 0.6 + 0.4 * Math.sin(now / 150) : 1;
    ctx.strokeStyle = colour;
    ctx.lineWidth = 0.09;
    ctx.beginPath();
    ctx.arc(b.x(cell), b.y(cell), 0.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.2;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  private drawFlight(now: number): void {
    if (!this.flight) return;
    const { path, ball } = this.flight.r;
    let left = (now - this.flight.t0) * SPEED;
    for (let i = 1; i < path.length; i++) {
      const [x0, y0] = path[i - 1];
      const [x1, y1] = path[i];
      const d = Math.hypot(x1 - x0, y1 - y0);
      if (left <= d) {
        const f = d ? left / d : 0;
        this.bubble(ball, x0 + (x1 - x0) * f, y0 + (y1 - y0) * f);
        return;
      }
      left -= d;
    }
  }

  private drawLauncher(): void {
    const ctx = this.ctx;
    ctx.strokeStyle = this.theme.line;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    ctx.arc(LAUNCH_X, LAUNCH_Y, 0.66, 0, Math.PI * 2);
    ctx.stroke();
    if (this.next !== EMPTY) {
      // A small arrow from the waiting bubble to the launcher.
      ctx.beginPath();
      ctx.moveTo(NEXT_X + 0.6, LAUNCH_Y);
      ctx.lineTo(LAUNCH_X - 0.9, LAUNCH_Y);
      ctx.moveTo(LAUNCH_X - 1.08, LAUNCH_Y - 0.18);
      ctx.lineTo(LAUNCH_X - 0.9, LAUNCH_Y);
      ctx.lineTo(LAUNCH_X - 1.08, LAUNCH_Y + 0.18);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (this.next !== EMPTY) this.bubble(this.next, NEXT_X, LAUNCH_Y, NEXT_SIZE);
    if (this.current !== EMPTY) this.bubble(this.current, LAUNCH_X, LAUNCH_Y);
  }

  private drawPopping(now: number): void {
    this.popping = this.popping.filter((p) => now - p.t0 < POP_MS);
    for (const p of this.popping) {
      const t = Math.max(0, (now - p.t0) / POP_MS);
      this.bubble(p.kind, p.x, p.y, 1 + 0.35 * t, 1 - t * t);
    }
  }

  private drawFalling(now: number): void {
    // A freed duckling floats down; everything else falls.
    const y = (f: Leaving) => {
      const t = Math.max(0, now - f.t0);
      return f.y + (f.kind === DUCK ? t * 0.006 : GRAVITY * t * t);
    };
    this.falling = this.falling.filter((f) => y(f) < FIELD_H + 0.6);
    for (const f of this.falling) {
      const t = Math.max(0, now - f.t0);
      const sway = f.kind === DUCK ? Math.sin(t / 180) * 0.25 : f.vx * t;
      this.bubble(f.kind, f.x + sway, y(f));
    }
  }

  private drawBlast(now: number): void {
    if (!this.blast) return;
    const p = (now - this.blast.t0) / 320;
    if (p >= 1) {
      this.blast = null;
      return;
    }
    const ctx = this.ctx;
    ctx.globalAlpha = 1 - p;
    ctx.strokeStyle = this.theme.accent;
    ctx.lineWidth = 0.5 * (1 - p);
    ctx.beginPath();
    ctx.arc(this.blast.x, this.blast.y, 2.5 * Math.sqrt(p), 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private drawPopups(now: number): void {
    const ctx = this.ctx;
    this.popups = this.popups.filter((q) => now - q.t0 < POPUP_MS);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.font = '800 0.62px system-ui, sans-serif';
    for (const q of this.popups) {
      const t = (now - q.t0) / POPUP_MS;
      const x = Math.min(FIELD_W - 1, Math.max(1, q.x));
      ctx.globalAlpha = 1 - t * t;
      ctx.strokeStyle = this.theme.surface;
      ctx.lineWidth = 0.16;
      ctx.strokeText(q.text, x, q.y - t);
      ctx.fillStyle = this.theme.text;
      ctx.fillText(q.text, x, q.y - t);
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
      ctx.arc(q.x + q.vx * dt, q.y + q.vy * dt + 0.000003 * dt * dt, q.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** A small picture of a bubble, for the goals above the board. */
  static picture(kind: number): string {
    return new BubbleSprites(52).get(kind).toDataURL();
  }
}
