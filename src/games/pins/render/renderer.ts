import { Theme } from '../../../shared/themes';
import { CUP_HALF, PinsSim, StepEvents } from '../core/sim';
import { BIG_R, BOMB_R, MID, NECK_HALF, PIN_R, PinsLevel, SMALL_R, TANK_W, WALL_R } from '../core/types';

/** Main colour and a darker shade. Index 0 is a ball with no colour yet. */
const COLOURS: [string, string][] = [
  ['#b3b1b5', '#8a878e'],
  ['#e5484d', '#a92b34'],
  ['#3f7de0', '#2653a3'],
  ['#f2c230', '#bd8f10'],
  ['#4bb062', '#2d7a40'],
  ['#9b5cd0', '#693693'],
  ['#f08a3c', '#b85c17'],
];

const CUP_H = 2.3;
/** Spare room round the tank for the rings, in tank units. */
const SIDE = 1.75;
const ABOVE = 0.45;
const BELOW = 0.35;
/** Smallest distance from a pin that still counts as tapping it, in CSS pixels. */
const TAP_PX = 22;

interface Puff {
  kind: 'ring' | 'blast' | 'speck' | 'confetti';
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  colour: string;
  t0: number;
  ms: number;
}

export class PinsRenderer {
  sim: PinsSim | null = null;
  level: PinsLevel | null = null;
  /** Pin to point out, or -1. */
  hint = -1;

  private ctx: CanvasRenderingContext2D;
  private cssW = 0;
  private cssH = 0;
  private dpr = 1;
  private unit = 30;
  private ox = 0;
  private oy = 0;
  private puffs: Puff[] = [];
  private shakeUntil = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    public theme: Theme,
  ) {
    this.ctx = canvas.getContext('2d')!;
  }

  setSim(sim: PinsSim | null, level: PinsLevel | null): void {
    this.sim = sim;
    this.level = level;
    this.puffs = [];
    this.hint = -1;
    this.shakeUntil = 0;
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.cssW = r.width;
    this.cssH = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    const l = this.level;
    if (!l) return;
    // An upright pin has its ring above the roof.
    const top = Math.min(0, ...l.pins.map((p) => p.y1)) - ABOVE;
    const height = l.cupY + CUP_H + BELOW - top;
    this.unit = Math.max(8, Math.min(this.cssW / (TANK_W + SIDE * 2), this.cssH / height, 54));
    this.ox = this.cssW / 2 - MID * this.unit;
    this.oy = (this.cssH - height * this.unit) / 2 - top * this.unit;
  }

  /** The nearest pin still in place under a point on the screen, or -1. */
  pinAt(clientX: number, clientY: number): number {
    const s = this.sim;
    if (!s) return -1;
    const box = this.canvas.getBoundingClientRect();
    const x = (clientX - box.left - this.ox) / this.unit;
    const y = (clientY - box.top - this.oy) / this.unit;
    let best = -1;
    let bestD = Math.max(0.5, TAP_PX / this.unit);
    s.layout.pins.forEach((p, i) => {
      if (s.pulled[i]) return;
      const dx = p.x2 - p.x1;
      const dy = p.y2 - p.y1;
      const t = Math.max(0, Math.min(1, ((x - p.x1) * dx + (y - p.y1) * dy) / (dx * dx + dy * dy)));
      const d = Math.hypot(p.x1 + dx * t - x, p.y1 + dy * t - y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  /** Where a pin's ring is on the page. */
  ringAt(i: number): { x: number; y: number } {
    const box = this.canvas.getBoundingClientRect();
    const p = this.sim!.layout.pins[i];
    return { x: box.left + this.ox + p.x1 * this.unit, y: box.top + this.oy + p.y1 * this.unit };
  }

  effects(ev: StepEvents): void {
    const now = performance.now();
    for (const b of ev.bursts) this.puffs.push({ kind: 'ring', x: b.x, y: b.y, vx: 0, vy: 0, r: BIG_R, colour: COLOURS[b.colour][0], t0: now, ms: 380 });
    for (const b of ev.blasts) {
      this.puffs.push({ kind: 'blast', x: b.x, y: b.y, vx: 0, vy: 0, r: 2.3, colour: this.theme.accent, t0: now, ms: 480 });
      this.shakeUntil = now + 260;
    }
    for (const d of ev.destroyed) {
      for (let k = 0; k < (d.r > SMALL_R ? 10 : 2); k++) {
        const a = Math.random() * Math.PI * 2;
        const v = 2 + Math.random() * 4;
        this.puffs.push({ kind: 'speck', x: d.x, y: d.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 0.09, colour: COLOURS[d.colour][0], t0: now, ms: 500 });
      }
    }
  }

  confetti(): void {
    const now = performance.now();
    const y = this.level?.cupY ?? 0;
    for (let k = 0; k < 70; k++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6;
      const v = 7 + Math.random() * 9;
      this.puffs.push({ kind: 'confetti', x: MID, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 0.13 + Math.random() * 0.08, colour: this.theme.confetti[k % this.theme.confetti.length], t0: now, ms: 1300 });
    }
  }

  draw(): void {
    const { ctx, unit: u } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    const s = this.sim;
    const l = this.level;
    if (!s || !l) return;
    const now = performance.now();
    const shake = now < this.shakeUntil ? ((this.shakeUntil - now) / 260) * 5 : 0;
    ctx.save();
    // From here on everything is drawn in tank units.
    ctx.translate(this.ox + (Math.random() - 0.5) * shake, this.oy + (Math.random() - 0.5) * shake);
    ctx.scale(u, u);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    this.tank(l);
    this.cup(s, l);
    l.spikes.forEach((k) => {
      if (k.pin < 0) this.spike(k.x1, k.y1, k.y2);
    });
    for (const b of s.bodies) {
      if (b.kind === 'bomb') this.bomb(b.x, b.y, b.angle, now);
      else this.ball(b.x, b.y, b.r, b.colour);
    }
    l.pins.forEach((_, i) => this.pin(s, i, now));
    this.drawPuffs(now);

    ctx.restore();
  }

  private tank(l: PinsLevel): void {
    const { ctx, theme } = this;
    const L = -WALL_R;
    const R = TANK_W + WALL_R;
    const nl = MID - NECK_HALF - WALL_R;
    const nr = MID + NECK_HALF + WALL_R;
    // The funnel is the wall that slopes from the side of the tank to the neck.
    const funnel = l.walls.find((w) => w.x1 === L && w.x2 === nl)!;
    const outline = () => {
      const c = 0.5;
      ctx.beginPath();
      ctx.moveTo(nl, l.neckY);
      ctx.lineTo(nl, funnel.y2);
      ctx.lineTo(L, funnel.y1);
      ctx.lineTo(L, L + c);
      ctx.quadraticCurveTo(L, L, L + c, L);
      ctx.lineTo(R - c, L);
      ctx.quadraticCurveTo(R, L, R, L + c);
      ctx.lineTo(R, funnel.y1);
      ctx.lineTo(nr, funnel.y2);
      ctx.lineTo(nr, l.neckY);
    };
    outline();
    ctx.fillStyle = theme.surface;
    ctx.fill();
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = WALL_R * 2;
    outline();
    ctx.stroke();
    for (const w of l.walls) {
      if (w.x1 !== w.x2 || w.x1 <= L || w.x1 >= R || w.x1 === nl || w.x1 === nr) continue;
      ctx.beginPath();
      ctx.moveTo(w.x1, w.y1);
      ctx.lineTo(w.x2, w.y2);
      ctx.stroke();
    }
  }

  private ball(x: number, y: number, r: number, colour: number): void {
    const { ctx, theme } = this;
    const [main, dark] = COLOURS[colour];
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = dark;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x - r * 0.06, y - r * 0.08, r * 0.88, 0, Math.PI * 2);
    ctx.fillStyle = main;
    ctx.fill();
    ctx.beginPath();
    if (colour === 0) {
      // A hollow middle marks grey balls without relying on colour.
      ctx.arc(x, y, r * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = theme.surface;
    } else {
      ctx.arc(x - r * 0.34, y - r * 0.38, r * 0.22, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
    }
    ctx.fill();
  }

  private bomb(x: number, y: number, angle: number, now: number): void {
    const { ctx, theme } = this;
    const r = BOMB_R;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.max(-0.5, Math.min(0.5, angle)));
    ctx.strokeStyle = '#a5794a';
    ctx.lineWidth = 0.09;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.8);
    ctx.quadraticCurveTo(0.05, -r * 1.5, 0.27, -r * 1.35);
    ctx.stroke();
    ctx.fillStyle = theme.danger;
    ctx.beginPath();
    ctx.arc(0.29, -r * 1.35, 0.085 + 0.03 * Math.sin(now / 90), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2c2a33';
    ctx.strokeStyle = '#77727f';
    ctx.lineWidth = 0.05;
    ctx.fillRect(-0.14, -r * 1.05, 0.28, 0.16);
    ctx.beginPath();
    ctx.arc(0, 0, r - 0.025, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // A warning mark, so it never reads as just a dark ball.
    ctx.strokeStyle = '#ffd25e';
    ctx.lineWidth = 0.09;
    ctx.beginPath();
    ctx.moveTo(-0.15, -0.13);
    ctx.lineTo(0.15, 0.17);
    ctx.moveTo(0.15, -0.13);
    ctx.lineTo(-0.15, 0.17);
    ctx.stroke();
    ctx.restore();
  }

  private spike(x: number, base: number, tip: number): void {
    const { ctx, theme } = this;
    ctx.beginPath();
    ctx.moveTo(x - 0.2, base);
    ctx.lineTo(x, tip);
    ctx.lineTo(x + 0.2, base);
    ctx.closePath();
    ctx.fillStyle = theme.danger;
    ctx.fill();
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 0.06;
    ctx.stroke();
  }

  private pin(s: PinsSim, i: number, now: number): void {
    const { ctx, theme } = this;
    const p = s.layout.pins[i];
    const len = Math.hypot(p.x2 - p.x1, p.y2 - p.y1);
    const gone = s.slid[i] / len;
    if (gone >= 1) return;
    const ux = (p.x1 - p.x2) / len;
    const uy = (p.y1 - p.y2) / len;
    ctx.save();
    ctx.globalAlpha = 1 - gone * gone;
    ctx.translate(ux * s.slid[i], uy * s.slid[i]);
    for (const k of s.layout.spikes) if (k.pin === i) this.spike(k.x1, k.y1, k.y2);
    const ring = 0.34;
    const stroke = (width: number, colour: string) => {
      ctx.strokeStyle = colour;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(p.x1 - ux * ring, p.y1 - uy * ring);
      ctx.lineTo(p.x2, p.y2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(p.x1, p.y1, ring, 0, Math.PI * 2);
      ctx.stroke();
    };
    if (i === this.hint && !s.pulled[i]) {
      ctx.globalAlpha = 0.45 + 0.35 * Math.sin(now / 160);
      stroke(PIN_R * 6, theme.moving);
      ctx.globalAlpha = 1;
    }
    stroke(PIN_R * 2.3, theme.line);
    stroke(PIN_R * 1.2, theme.accent);
    ctx.restore();
  }

  /** The cup, with the balls saved so far packed in rows and a mark at the goal. */
  private cup(s: PinsSim, l: PinsLevel): void {
    const { ctx, theme } = this;
    const top = l.cupY;
    const half = CUP_HALF - 0.12;
    const inset = 0.22;
    const inner = (half - inset) * 2 - 0.1;
    // The size at which every ball in the level just fits.
    let r: number = SMALL_R;
    let cols = 1;
    let rows = 1;
    for (; r > 0.05; r *= 0.97) {
      cols = Math.floor(inner / (2 * r) - 0.5);
      rows = Math.ceil(l.total / cols);
      if (rows * r * 1.74 + r * 0.3 < CUP_H - 0.25) break;
    }
    const floor = top + CUP_H - 0.1;
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(MID - half, top);
      ctx.lineTo(MID - half + inset, top + CUP_H - 0.25);
      ctx.quadraticCurveTo(MID - half + inset, top + CUP_H, MID - half + inset + 0.25, top + CUP_H);
      ctx.lineTo(MID + half - inset - 0.25, top + CUP_H);
      ctx.quadraticCurveTo(MID + half - inset, top + CUP_H, MID + half - inset, top + CUP_H - 0.25);
      ctx.lineTo(MID + half, top);
    };
    path();
    ctx.fillStyle = theme.surface;
    ctx.fill();
    s.cup.forEach((c, k) => {
      const row = Math.floor(k / cols);
      const x = MID - (cols + 0.5) * r + (k % cols) * 2 * r + r + (row % 2) * r;
      this.ball(x, floor - r - row * r * 1.74, r, c);
    });
    const goalY = floor - Math.ceil(l.goal / cols) * r * 1.74;
    ctx.strokeStyle = s.saved >= l.goal ? theme.moving : theme.muted;
    ctx.lineWidth = 0.07;
    ctx.setLineDash([0.16, 0.2]);
    ctx.beginPath();
    ctx.moveTo(MID - half + 0.15, goalY);
    ctx.lineTo(MID + half - 0.15, goalY);
    ctx.stroke();
    ctx.setLineDash([]);
    path();
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 0.13;
    ctx.stroke();
    ctx.strokeStyle = s.failed ? theme.danger : s.saved >= l.goal ? theme.moving : theme.accent;
    ctx.lineWidth = 0.28;
    ctx.beginPath();
    ctx.moveTo(MID - half - 0.05, top);
    ctx.lineTo(MID + half + 0.05, top);
    ctx.stroke();
  }

  private drawPuffs(now: number): void {
    const { ctx } = this;
    this.puffs = this.puffs.filter((p) => now - p.t0 < p.ms);
    for (const p of this.puffs) {
      const t = (now - p.t0) / p.ms;
      const sec = (now - p.t0) / 1000;
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = ctx.strokeStyle = p.colour;
      if (p.kind === 'ring' || p.kind === 'blast') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.6 + 0.6 * t), 0, Math.PI * 2);
        ctx.lineWidth = 0.3 * (1 - t) + 0.02;
        ctx.stroke();
        if (p.kind === 'blast') {
          ctx.globalAlpha = (1 - t) * 0.5;
          ctx.fill();
        }
      } else {
        const g = p.kind === 'confetti' ? 14 : 6;
        const x = p.x + p.vx * sec;
        const y = p.y + p.vy * sec + g * sec * sec;
        ctx.fillRect(x - p.r, y - p.r * 0.6, p.r * 2, p.r * 1.2);
      }
    }
    ctx.globalAlpha = 1;
  }
}
