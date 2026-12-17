import { Theme } from '../../../shared/themes';
import { H, ROCK_R, ROCK_SIDES, RocksSim, SAUCER_R, SHIP_LEN, SHIP_R, W, WARP_COOLDOWN } from '../core/sim';

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  t0: number;
  life: number;
  size: number;
}

interface Label {
  x: number;
  y: number;
  text: string;
  t0: number;
}

interface Ring {
  x: number;
  y: number;
  t0: number;
}

/** The touch stick, in CSS pixels relative to the canvas: where the press began and where it is now. */
export interface StickView {
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** Full push at this many pixels. */
  reach: number;
}

const ROCK_COLORS = ['', '#d08a3c', '#a77a52', '#8a6f5a'];
const SAUCER_COLOR = '#7b62d6';

export class RocksRenderer {
  sim: RocksSim | null = null;
  stick: StickView | null = null;
  /** Size of one field unit in CSS pixels, and the field's top-left corner. */
  unit = 20;
  ox = 0;
  oy = 0;

  private ctx: CanvasRenderingContext2D;
  private cssW = 0;
  private cssH = 0;
  private dpr = 1;
  private bits: Bit[] = [];
  private labels: Label[] = [];
  private rings: Ring[] = [];
  private stars: { x: number; y: number; r: number }[] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    public theme: Theme,
  ) {
    this.ctx = canvas.getContext('2d')!;
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 50; k++) this.stars.push({ x: rnd() * W, y: rnd() * H, r: 0.03 + rnd() * 0.05 });
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.cssW = r.width;
    this.cssH = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.unit = Math.max(8, Math.min((this.cssW - 12) / W, (this.cssH - 8) / H));
    this.ox = (this.cssW - W * this.unit) / 2;
    this.oy = (this.cssH - H * this.unit) / 2;
  }

  setSim(s: RocksSim | null): void {
    this.sim = s;
    this.bits = [];
    this.labels = [];
    this.rings = [];
    this.stick = null;
  }

  /** A burst of bits at a point (field units). */
  burst(x: number, y: number, color: string, n = 10, spread = 5): void {
    const now = performance.now();
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.3 + Math.random()) * spread;
      this.bits.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        color,
        t0: now,
        life: 350 + Math.random() * 350,
        size: 0.08 + Math.random() * 0.1,
      });
    }
  }

  rockHit(x: number, y: number, size: number, points: number): void {
    this.burst(x, y, ROCK_COLORS[size], 6 + size * 4, 2 + size);
    if (points >= 100) this.labels.push({ x, y, text: `+${points}`, t0: performance.now() });
  }

  saucerHit(x: number, y: number, points: number): void {
    this.burst(x, y, SAUCER_COLOR, 18, 6);
    this.labels.push({ x, y, text: `+${points}`, t0: performance.now() });
  }

  shipHit(x: number, y: number): void {
    this.burst(x, y, this.theme.accent, 24, 6);
    this.burst(x, y, this.theme.line, 10, 4);
  }

  /** An expanding ring where the ship warped from and to. */
  warp(fromX: number, fromY: number, toX: number, toY: number): void {
    const t0 = performance.now();
    this.rings.push({ x: fromX, y: fromY, t0 }, { x: toX, y: toY, t0 });
  }

  label(x: number, y: number, text: string): void {
    this.labels.push({ x, y, text, t0: performance.now() });
  }

  /** Run a drawing at a point and at its copies across any edge it is close to. */
  private wrapped(x: number, y: number, r: number, fn: (x: number, y: number) => void): void {
    const xs = [x];
    const ys = [y];
    if (x < r) xs.push(x + W);
    if (x > W - r) xs.push(x - W);
    if (y < r) ys.push(y + H);
    if (y > H - r) ys.push(y - H);
    for (const a of xs) for (const b of ys) fn(a, b);
  }

  draw(): void {
    const ctx = this.ctx;
    const u = this.unit;
    const now = performance.now();
    const ox = this.ox;
    const oy = this.oy;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    const s = this.sim;
    if (!s) return;
    const t = this.theme;
    const X = (x: number) => ox + x * u;
    const Y = (y: number) => oy + y * u;

    // The field, with faint stars. Everything else is clipped to it, so things crossing an
    // edge show half on each side.
    ctx.save();
    ctx.fillStyle = t.surface;
    ctx.beginPath();
    ctx.roundRect(ox, oy, W * u, H * u, u * 0.4);
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = t.muted;
    ctx.globalAlpha = 0.35;
    for (const st of this.stars) {
      ctx.beginPath();
      ctx.arc(X(st.x), Y(st.y), st.r * u, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Rocks: filled outlines.
    ctx.lineWidth = Math.max(1.5, u * 0.08);
    ctx.strokeStyle = t.line;
    for (const r of s.rocks) {
      const rad = ROCK_R[r.size];
      ctx.fillStyle = ROCK_COLORS[r.size];
      this.wrapped(r.x, r.y, rad, (x, y) => {
        ctx.beginPath();
        for (let k = 0; k < ROCK_SIDES; k++) {
          const a = r.angle + (k / ROCK_SIDES) * Math.PI * 2;
          const d = rad * r.shape[k];
          const px = X(x + Math.cos(a) * d);
          const py = Y(y + Math.sin(a) * d);
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      });
    }

    // Saucer.
    const sc = s.saucer;
    if (sc) {
      const rad = SAUCER_R[sc.size];
      this.wrapped(sc.x, sc.y, rad * 1.4, (x, y) => {
        ctx.fillStyle = SAUCER_COLOR;
        ctx.beginPath();
        ctx.ellipse(X(x), Y(y + rad * 0.1), rad * 1.3 * u, rad * 0.5 * u, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(X(x), Y(y - rad * 0.15), rad * 0.6 * u, rad * 0.55 * u, 0, Math.PI, 0);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        for (const dx of [-0.6, 0, 0.6]) {
          ctx.globalAlpha = Math.floor(now / 150 + dx * 3) % 2 === 0 ? 0.95 : 0.4;
          ctx.beginPath();
          ctx.arc(X(x + dx * rad), Y(y + rad * 0.1), u * 0.06, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      });
    }

    // Shots: the ship's in the line colour, saucers' in red.
    for (const sh of s.shots) {
      ctx.fillStyle = sh.enemy ? t.danger : t.line;
      ctx.globalAlpha = Math.min(1, sh.life * 6);
      ctx.beginPath();
      ctx.arc(X(sh.x), Y(sh.y), Math.max(1.6, u * (sh.enemy ? 0.1 : 0.08)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Ship: blinking while safe, gone while it waits to come back.
    const blink = s.safeLeft > 0 && Math.floor(now / 110) % 2 === 0;
    if (s.shipAlive && !blink) {
      this.wrapped(s.shipX, s.shipY, SHIP_LEN, (x, y) => this.ship(x, y, s.angle, s.thrusting, now));
    }

    // Warp rings.
    this.rings = this.rings.filter((r) => now - r.t0 < 450);
    ctx.strokeStyle = t.accent;
    for (const r of this.rings) {
      const k = (now - r.t0) / 450;
      ctx.globalAlpha = 1 - k;
      ctx.lineWidth = Math.max(1.5, u * 0.08);
      ctx.beginPath();
      ctx.arc(X(r.x), Y(r.y), (0.3 + k * 1.3) * u, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Flying bits.
    this.bits = this.bits.filter((q) => now - q.t0 < q.life);
    for (const q of this.bits) {
      const tt = (now - q.t0) / 1000;
      ctx.globalAlpha = 1 - (now - q.t0) / q.life;
      ctx.fillStyle = q.color;
      ctx.fillRect(X(q.x + q.vx * tt - q.size / 2), Y(q.y + q.vy * tt - q.size / 2), q.size * u, q.size * u);
    }
    ctx.globalAlpha = 1;

    // Floating labels (points, extra lives, waves).
    this.labels = this.labels.filter((l) => now - l.t0 < 1200);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(u * 0.6)}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
    for (const l of this.labels) {
      const k = (now - l.t0) / 1200;
      ctx.globalAlpha = 1 - k * k;
      ctx.fillStyle = t.text;
      ctx.fillText(l.text, X(l.x), Y(l.y - k * 1.2));
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // Warp charge: a small bar under the field's top edge while it recharges.
    if (s.warpLeft > 0 && s.shipAlive) {
      const k = 1 - s.warpLeft / WARP_COOLDOWN;
      ctx.fillStyle = t.muted;
      ctx.globalAlpha = 0.4;
      ctx.fillRect(X(W / 2 - 2), Y(0.35), 4 * u, u * 0.12);
      ctx.globalAlpha = 1;
      ctx.fillStyle = t.accent;
      ctx.fillRect(X(W / 2 - 2), Y(0.35), 4 * u * k, u * 0.12);
    }

    // Touch stick.
    const st = this.stick;
    if (st) {
      const len = Math.hypot(st.dx, st.dy);
      const k = len > st.reach ? st.reach / len : 1;
      ctx.strokeStyle = t.line;
      ctx.fillStyle = t.line;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.reach, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.arc(st.x + st.dx * k, st.y + st.dy * k, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  private ship(x: number, y: number, angle: number, thrust: boolean, now: number): void {
    const ctx = this.ctx;
    const u = this.unit;
    const t = this.theme;
    const cx = this.ox + x * u;
    const cy = this.oy + y * u;
    const L = SHIP_LEN * u;
    const Wd = SHIP_R * 2 * u;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    if (thrust && Math.floor(now / 60) % 2 === 0) {
      ctx.fillStyle = t.danger;
      ctx.beginPath();
      ctx.moveTo(-Wd * 0.22, L * 0.32);
      ctx.lineTo(0, L * 0.75);
      ctx.lineTo(Wd * 0.22, L * 0.32);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = t.accent;
    ctx.strokeStyle = t.line;
    ctx.lineWidth = Math.max(1.5, u * 0.08);
    ctx.beginPath();
    ctx.moveTo(0, -L * 0.55);
    ctx.lineTo(Wd / 2, L * 0.45);
    ctx.lineTo(0, L * 0.25);
    ctx.lineTo(-Wd / 2, L * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
