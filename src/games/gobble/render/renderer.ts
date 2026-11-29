import { Theme } from '../../../shared/themes';
import { COLS, Dir, GobbleSim, ProwlerKind, ROWS, WARN_MS } from '../core/sim';

/** Creature colours, the same on every theme. */
export const GOBBLER_COLOR = '#3fae5a';
export const PROWLER_COLORS: Record<ProwlerKind, string> = {
  roamer: '#e5533b',
  tracker: '#8e4fd6',
  sower: '#2a9fb0',
};

/** Height of the rule banner above the grid, in cells. */
const BANNER = 0.9;
const GAP = 0.25;
/** Ms a step takes to draw. */
const GLIDE_MS = 110;

export class GobbleRenderer {
  sim: GobbleSim | null = null;
  private ctx: CanvasRenderingContext2D;
  private cssW = 0;
  private cssH = 0;
  private dpr = 1;
  /** Cell size and the grid's top-left, in CSS pixels. */
  k = 48;
  ox = 0;
  oy = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    public theme: Theme,
  ) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.cssW = r.width;
    this.cssH = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    const tall = ROWS + BANNER + GAP;
    this.k = Math.max(8, Math.floor(Math.min((this.cssW - 16) / COLS, (this.cssH - 16) / tall, 110)));
    this.ox = Math.round((this.cssW - this.k * COLS) / 2);
    this.oy = Math.round((this.cssH - this.k * tall) / 2 + this.k * (BANNER + GAP));
    this.draw();
  }

  setSim(s: GobbleSim | null): void {
    this.sim = s;
  }

  draw(): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    const s = this.sim;
    if (!s) return;
    const k = this.k;
    const t = this.theme;
    this.drawBanner(s);

    // Squares and their numbers.
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const cx = this.ox + x * k;
        const cy = this.oy + y * k;
        ctx.fillStyle = t.surface;
        ctx.strokeStyle = t.muted;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(cx + 2, cy + 2, k - 4, k - 4, k * 0.16);
        ctx.fill();
        ctx.stroke();
        const c = s.cellAt(x, y);
        if (!c) continue;
        const size = c.label.length <= 2 ? 0.4 : c.label.length === 3 ? 0.34 : c.label.length === 4 ? 0.28 : 0.24;
        ctx.fillStyle = t.text;
        ctx.globalAlpha = s.over ? 0.5 : 1;
        ctx.font = `700 ${Math.round(k * size)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(c.label, cx + k / 2, cy + k / 2 + 1);
        ctx.globalAlpha = 1;
      }
    }

    // Markers where Prowlers are about to walk on.
    for (const w of s.warnings) {
      const pulse = 0.5 + 0.5 * Math.sin((s.time / 120) * Math.PI);
      const cx = this.ox + w.x * k;
      const cy = this.oy + w.y * k;
      ctx.strokeStyle = PROWLER_COLORS[w.kind];
      ctx.lineWidth = Math.max(2, k * 0.07);
      ctx.globalAlpha = 0.45 + 0.55 * pulse;
      ctx.beginPath();
      ctx.roundRect(cx + 4, cy + 4, k - 8, k - 8, k * 0.14);
      ctx.stroke();
      // A little arrow on the board's edge, pointing the way it will walk.
      const done = 1 - Math.max(0, w.t) / WARN_MS;
      this.arrow(cx + k / 2 - (DXd[w.dir] * k) / 2, cy + k / 2 - (DYd[w.dir] * k) / 2, w.dir, k * (0.16 + 0.06 * done), PROWLER_COLORS[w.kind]);
      ctx.globalAlpha = 1;
    }

    // Prowlers.
    for (const p of s.prowlers) {
      const f = Math.min(1, (s.time - p.movedAt) / GLIDE_MS);
      const x = p.px + (p.x - p.px) * f;
      const y = p.py + (p.y - p.py) * f;
      this.prowler(this.ox + (x + 0.5) * k, this.oy + (y + 0.5) * k, p.kind, p.dir, s.time);
    }

    // The Gobbler: blinks while it's safe after losing a life.
    const blink = s.safe > 0 && Math.floor(s.time / 110) % 2 === 0;
    if (!blink) {
      const f = Math.min(1, (s.time - s.movedAt) / GLIDE_MS);
      const x = s.px + (s.x - s.px) * f;
      const y = s.py + (s.y - s.py) * f;
      this.gobbler(this.ox + (x + 0.5) * k, this.oy + (y + 0.5) * k, s);
    }

    if (s.over) {
      ctx.fillStyle = t.bg;
      ctx.globalAlpha = 0.35;
      ctx.fillRect(this.ox, this.oy, COLS * k, ROWS * k);
      ctx.globalAlpha = 1;
    }
  }

  private drawBanner(s: GobbleSim): void {
    const ctx = this.ctx;
    const k = this.k;
    const h = k * BANNER;
    const y = this.oy - k * (BANNER + GAP);
    ctx.fillStyle = this.theme.accent;
    ctx.beginPath();
    ctx.roundRect(this.ox, y, COLS * k, h, h * 0.3);
    ctx.fill();
    // Dark text reads well on every theme's amber accent.
    ctx.fillStyle = '#2a1c0e';
    ctx.font = `800 ${Math.round(h * 0.46)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.spec.rule.text, this.ox + (COLS * k) / 2, y + h / 2 + 1);
  }

  private arrow(x: number, y: number, d: Dir, r: number, colour: string): void {
    const ctx = this.ctx;
    const a = [-Math.PI / 2, 0, Math.PI / 2, Math.PI][d];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(-r * 0.7, -r * 0.8);
    ctx.lineTo(-r * 0.7, r * 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /** Round green creature with big eyes; its mouth opens wide when it eats. */
  private gobbler(x: number, y: number, s: GobbleSim): void {
    const ctx = this.ctx;
    const r = this.k * 0.36;
    const line = this.theme.line;
    const since = s.lastEat ? s.time - s.lastEat.at : 1e9;
    const chomp = since < 260 ? Math.sin((since / 260) * Math.PI) : 0;
    const sad = s.lastEat && !s.lastEat.ok && since < 900;
    // Feet.
    ctx.fillStyle = '#2b8443';
    for (const fx of [-0.45, 0.45]) {
      ctx.beginPath();
      ctx.ellipse(x + fx * r, y + r * 0.92, r * 0.3, r * 0.17, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Body.
    ctx.fillStyle = sad ? '#c9473d' : GOBBLER_COLOR;
    ctx.strokeStyle = line;
    ctx.lineWidth = Math.max(1.5, r * 0.09);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Eyes look the way it last moved.
    const lx = [0, 1, 0, -1][s.facing] * r * 0.08;
    const ly = [-1, 0, 1, 0][s.facing] * r * 0.08;
    for (const ex of [-0.34, 0.34]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x + ex * r, y - r * 0.28, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1d1d1d';
      ctx.beginPath();
      ctx.arc(x + ex * r + lx, y - r * 0.28 + ly, r * 0.11, 0, Math.PI * 2);
      ctx.fill();
    }
    // Mouth.
    ctx.fillStyle = '#5a1f1f';
    ctx.beginPath();
    const mh = r * (0.08 + 0.42 * chomp);
    ctx.ellipse(x, y + r * 0.32, r * 0.42, sad ? r * 0.08 : mh, 0, 0, Math.PI * 2);
    ctx.fill();
    if (chomp > 0.2) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - r * 0.18, y + r * 0.32 - mh, r * 0.14, r * 0.12);
      ctx.fillRect(x + r * 0.04, y + r * 0.32 - mh, r * 0.14, r * 0.12);
    }
  }

  private prowler(x: number, y: number, kind: ProwlerKind, dir: Dir, time: number): void {
    const ctx = this.ctx;
    const r = this.k * 0.33;
    const colour = PROWLER_COLORS[kind];
    ctx.strokeStyle = this.theme.line;
    ctx.lineWidth = Math.max(1.5, r * 0.09);
    ctx.fillStyle = colour;
    const wob = Math.sin(time / 90) * r * 0.06;
    if (kind === 'roamer') {
      // A beetle with feelers.
      ctx.beginPath();
      ctx.ellipse(x, y + wob, r, r * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - r * 0.3, y - r * 0.75);
      ctx.lineTo(x - r * 0.55, y - r * 1.2);
      ctx.moveTo(x + r * 0.3, y - r * 0.75);
      ctx.lineTo(x + r * 0.55, y - r * 1.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y - r * 0.8 + wob);
      ctx.lineTo(x, y + r * 0.8 + wob);
      ctx.stroke();
    } else if (kind === 'tracker') {
      // A box with one big eye that follows you.
      ctx.beginPath();
      ctx.roundRect(x - r, y - r + wob, r * 2, r * 2, r * 0.35);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, y + wob, r * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1d1d1d';
      ctx.beginPath();
      ctx.arc(x + DXd[dir] * r * 0.22, y + wob + DYd[dir] * r * 0.22, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      return;
    } else {
      // A round sack of seeds with a sprout on top.
      ctx.beginPath();
      ctx.arc(x, y + r * 0.1 + wob, r * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f2d27a';
      for (const [sx, sy] of [
        [-0.35, 0.25],
        [0.3, 0.35],
        [0, 0.55],
      ]) {
        ctx.beginPath();
        ctx.arc(x + sx * r, y + sy * r + wob, r * 0.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#2e9e44';
      ctx.beginPath();
      ctx.moveTo(x, y - r * 0.75 + wob);
      ctx.quadraticCurveTo(x + r * 0.5, y - r * 1.3, x + r * 0.7, y - r * 1.05);
      ctx.stroke();
    }
    // Eyes for the beetle and the sack.
    for (const ex of [-0.3, 0.3]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x + ex * r, y - r * 0.15 + wob, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1d1d1d';
      ctx.beginPath();
      ctx.arc(x + ex * r + DXd[dir] * r * 0.07, y - r * 0.15 + wob + DYd[dir] * r * 0.07, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

const DXd = [0, 1, 0, -1];
const DYd = [-1, 0, 1, 0];
