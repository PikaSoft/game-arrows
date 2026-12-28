import { Theme } from '../../../shared/themes';
import { BLAST_R, CHICK_R, flightPath, FOX_R, Item, PULL_MAX, SlingsSim, StepEvents } from '../core/sim';
import { Chick, Mat, Shot, SLING_X, SLING_Y, WORLD_W } from '../core/types';

/** Body and shade. */
export const CHICK_COLOURS: Record<Chick, [string, string]> = {
  plain: ['#f6cf3c', '#cf9a12'],
  split: ['#58a9ea', '#2c71b3'],
  dash: ['#e8574c', '#a92f2b'],
  boom: ['#4b4753', '#26232c'],
};
const MAT_COLOURS: Record<Mat, [string, string]> = {
  straw: ['#ecc965', '#b98f2c'],
  wood: ['#c08348', '#7d4d24'],
  stone: ['#a9abb0', '#6b6e76'],
};

/** What must be in view: a little either side of the world, and this much sky and soil. */
const VIEW_L = -0.8;
const VIEW_W = WORLD_W + 1.2;
const SKY = 17;
const SOIL = 1.3;
/** How far back a full pull draws the chick, in world units. */
const PULL_BACK = 2.5;
/** Steps over which a chick springs from the pulled pouch into its flight. */
const SPRING = 10;

interface Puff {
  kind: 'dust' | 'blast' | 'chip' | 'confetti' | 'ring';
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  colour: string;
  t0: number;
  ms: number;
}

export interface Aim {
  px: number;
  py: number;
}

const back = (a: Aim) => ({ x: SLING_X - (a.px / PULL_MAX) * PULL_BACK, y: SLING_Y - (a.py / PULL_MAX) * PULL_BACK });

export class SlingsRenderer {
  sim: SlingsSim | null = null;
  aim: Aim | null = null;
  /** The throw to point out. */
  hint: Shot | null = null;

  private ctx: CanvasRenderingContext2D;
  private cssW = 0;
  private cssH = 0;
  private dpr = 1;
  private unit = 10;
  private ox = 0;
  private ground = 0;
  private puffs: Puff[] = [];
  private shakeUntil = 0;
  /** Where the last throw went, and the pull it started from. */
  private trail: { x: number; y: number }[] = [];
  private from: Aim | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    public theme: Theme,
  ) {
    this.ctx = canvas.getContext('2d')!;
  }

  setSim(sim: SlingsSim | null): void {
    this.sim = sim;
    this.aim = this.hint = this.from = null;
    this.puffs = [];
    this.trail = [];
    this.shakeUntil = 0;
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.cssW = r.width;
    this.cssH = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.unit = Math.max(4, Math.min(this.cssW / VIEW_W, this.cssH / (SKY + SOIL)));
    this.ox = (this.cssW - VIEW_W * this.unit) / 2 - VIEW_L * this.unit;
    // Held upright there is height to spare: two thirds of it goes to the sky.
    this.ground = this.cssH - SOIL * this.unit - (this.cssH - (SKY + SOIL) * this.unit) / 3;
  }

  /** How far a finger has to move for a full pull, in CSS pixels. */
  get fullDrag(): number {
    return Math.max(80, Math.min(130, Math.min(this.cssW, this.cssH) * 0.3));
  }

  launched(aim: Aim): void {
    this.from = aim;
    this.trail = [];
  }

  /** Called after each step, so the trail does not depend on the frame rate. */
  track(): void {
    const s = this.sim;
    if (!s || s.phase !== 'fly' || s.age % 6) return;
    for (const i of s.items) if (i.kind === 'chick' && i.landed < 0) this.trail.push({ x: i.body.x, y: i.body.y });
  }

  private puff(kind: Puff['kind'], x: number, y: number, v: number, r: number, colour: string, ms: number): void {
    const a = Math.random() * Math.PI * 2;
    const k = v * (0.4 + Math.random() * 0.6);
    this.puffs.push({ kind, x, y, vx: Math.cos(a) * k, vy: Math.sin(a) * k + v * 0.3, r, colour, t0: performance.now(), ms });
  }

  effects(ev: StepEvents): void {
    const now = performance.now();
    for (const b of ev.breaks) {
      const c = MAT_COLOURS[b.mat];
      for (let k = 0; k < 8; k++) this.puff('chip', b.body.x + (Math.random() - 0.5) * b.body.hx * 2, b.body.y + (Math.random() - 0.5) * b.body.hy * 2, 5, 0.12 + Math.random() * 0.16, c[k % 2], 700);
    }
    for (const f of ev.foxes) {
      for (let k = 0; k < 9; k++) this.puff('dust', f.x, f.y, 3.5, 0.3 + Math.random() * 0.25, k % 3 ? '#ffffff' : '#ee8a3a', 600);
    }
    for (const g of ev.gone) for (let k = 0; k < 5; k++) this.puff('dust', g.x, g.y, 2, 0.25, '#ffffff', 500);
    for (const p of ev.powers) this.puffs.push({ kind: 'ring', x: p.x, y: p.y, vx: 0, vy: 0, r: 1.6, colour: CHICK_COLOURS[p.chick][0], t0: now, ms: 320 });
    for (const b of ev.blasts) {
      this.puffs.push({ kind: 'blast', x: b.x, y: b.y, vx: 0, vy: 0, r: BLAST_R * 0.8, colour: '#f59a35', t0: now, ms: 480 });
      for (let k = 0; k < 12; k++) this.puff('dust', b.x, b.y, 7, 0.5, k % 2 ? '#6d6871' : '#f5b34d', 700);
      this.shakeUntil = now + 260;
    }
  }

  confetti(): void {
    const now = performance.now();
    for (let k = 0; k < 80; k++) {
      const a = Math.PI / 2 + (Math.random() - 0.5) * 1.8;
      const v = 12 + Math.random() * 12;
      this.puffs.push({ kind: 'confetti', x: 27, y: 1, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 0.2 + Math.random() * 0.12, colour: this.theme.confetti[k % this.theme.confetti.length], t0: now, ms: 1500 });
    }
  }

  // ---------- Drawing ----------

  draw(): void {
    const { ctx, sim } = this;
    const now = performance.now();
    const t = this.theme;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = t.bg;
    ctx.fillRect(0, 0, this.cssW, this.cssH);
    if (!sim) return;
    const jolt = now < this.shakeUntil ? ((this.shakeUntil - now) / 260) * 5 : 0;
    // From here on, units are the world's and y points up.
    const k = this.unit * this.dpr;
    ctx.setTransform(k, 0, 0, -k, (this.ox + (Math.random() - 0.5) * jolt) * this.dpr, (this.ground + (Math.random() - 0.5) * jolt) * this.dpr);
    const left = -this.ox / this.unit - 1;
    const right = (this.cssW - this.ox) / this.unit + 1;
    const top = this.ground / this.unit + 1;
    const bottom = -(this.cssH - this.ground) / this.unit - 1;
    this.scenery(left, right, top, bottom);

    ctx.fillStyle = t.muted;
    ctx.globalAlpha = 0.6;
    for (const p of this.trail) this.dot(p.x, p.y, 0.13);
    ctx.globalAlpha = 1;

    const aiming = sim.phase === 'aim' && sim.chicksLeft > 0;
    this.slingBack();
    this.waiting(sim, aiming);
    if (aiming) {
      if (this.hint) this.drawHint(this.hint, now);
      const at = this.aim ? back(this.aim) : { x: SLING_X, y: SLING_Y };
      if (this.aim) {
        const pts = flightPath(this.aim.px, this.aim.py, 9, 7);
        ctx.fillStyle = t.line;
        pts.forEach((p, i) => this.dot(p.x, p.y, 0.2 - i * 0.012));
      }
      this.band(at, 0.55);
      this.chick(sim.chicks[sim.thrown], at.x, at.y, CHICK_R, 1, 0, now);
      this.band(at, -0.45);
    }
    this.slingFront();
    for (const i of sim.items) if (i.kind === 'block') this.block(i);
    for (const i of sim.items) if (i.kind === 'fox') this.fox(i, now);
    for (const i of sim.items) {
      if (i.kind !== 'chick') continue;
      let { x, y } = i.body;
      if (this.from && sim.age < SPRING) {
        const at = back(this.from);
        const w = 1 - sim.age / SPRING;
        x += (at.x - SLING_X) * w;
        y += (at.y - SLING_Y) * w;
      }
      this.chick(i.chick, x, y, i.body.hx, i.body.c, i.body.s, now, i.chick === 'boom' && i.landed >= 0);
      // Too high to see: point at where it is.
      if (y > top - 0.6) {
        ctx.fillStyle = CHICK_COLOURS[i.chick][0];
        ctx.beginPath();
        ctx.moveTo(x, top - 1.3);
        ctx.lineTo(x - 0.5, top - 2.2);
        ctx.lineTo(x + 0.5, top - 2.2);
        ctx.fill();
      }
    }
    this.drawPuffs(now);
  }

  private dot(x: number, y: number, r: number): void {
    this.ctx.beginPath();
    this.ctx.arc(x, y, r, 0, Math.PI * 2);
    this.ctx.fill();
  }

  private get dark(): boolean {
    return parseInt(this.theme.bg.slice(1, 3), 16) < 110;
  }

  private scenery(left: number, right: number, top: number, bottom: number): void {
    const { ctx, theme: t } = this;
    const sky = ctx.createLinearGradient(0, top, 0, 0);
    sky.addColorStop(0, this.dark ? '#232c3d' : '#bfe0ee');
    sky.addColorStop(1, t.bg);
    ctx.fillStyle = sky;
    ctx.fillRect(left, 0, right - left, top);
    ctx.fillStyle = this.dark ? '#e9e2c8' : '#fbe08a';
    ctx.globalAlpha = 0.8;
    this.dot(34, 14, 1.3);
    // Far hills.
    ctx.globalAlpha = this.dark ? 0.35 : 0.45;
    ctx.fillStyle = this.dark ? '#4c5f4a' : '#a9c793';
    for (const [x, rx, ry] of [[3, 12, 3.6], [20, 14, 5], [38, 13, 4]]) {
      ctx.beginPath();
      ctx.ellipse(x, 0, rx, ry, 0, 0, Math.PI);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = this.soil;
    ctx.fillRect(left, bottom, right - left, -bottom);
    this.grass(left, right, 0);
    for (const m of this.sim!.items) {
      if (m.kind !== 'mound' || m.body.hx > 100) continue;
      const { x, y, hx, hy } = m.body;
      ctx.fillStyle = this.soil;
      ctx.fillRect(x - hx, y - hy - 0.1, hx * 2, hy * 2);
      this.grass(x - hx, x + hx, y + hy);
    }
  }
  private get soil(): string {
    return this.dark ? '#4a3a2b' : '#a77c50';
  }
  private grass(l: number, r: number, y: number): void {
    this.ctx.fillStyle = this.dark ? '#4f7a41' : '#79a94f';
    this.ctx.fillRect(l, y - 0.4, r - l, 0.4);
  }

  private slingBack(): void {
    this.prong(0.55);
  }
  private slingFront(): void {
    const { ctx } = this;
    this.prong(-0.45);
    ctx.strokeStyle = '#7d4d24';
    ctx.lineWidth = 0.55;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(SLING_X, 0);
    ctx.lineTo(SLING_X, SLING_Y - 1.5);
    ctx.stroke();
  }
  private prong(side: number): void {
    const { ctx } = this;
    ctx.strokeStyle = side > 0 ? '#633b1a' : '#7d4d24';
    ctx.lineWidth = 0.42;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(SLING_X, SLING_Y - 1.5);
    ctx.quadraticCurveTo(SLING_X + side, SLING_Y - 1.2, SLING_X + side, SLING_Y + 0.1);
    ctx.stroke();
  }
  private band(at: { x: number; y: number }, side: number): void {
    const { ctx } = this;
    ctx.strokeStyle = '#4a2a1c';
    ctx.lineWidth = 0.22;
    ctx.beginPath();
    ctx.moveTo(SLING_X + side, SLING_Y);
    ctx.lineTo(at.x - 0.3, at.y - 0.1);
    ctx.stroke();
  }

  /** Chicks in line behind the slingshot, next one nearest. */
  private waiting(sim: SlingsSim, aiming: boolean): void {
    const first = sim.thrown + (aiming ? 1 : 0);
    for (let i = first; i < sim.chicks.length; i++) this.chick(sim.chicks[i], SLING_X - 1.3 - (i - first) * 1.02, 0.46, 0.46, 1, 0, performance.now() + i * 700);
  }

  private drawHint(h: Shot, now: number): void {
    const { ctx } = this;
    const steps = h.tap > 0 ? h.tap : 70;
    ctx.fillStyle = this.theme.danger;
    ctx.globalAlpha = 0.65 + 0.35 * Math.sin(now / 200);
    const pts = flightPath(h.px, h.py, Math.floor(steps / 5), 5);
    for (const p of pts) this.dot(p.x, p.y, 0.15);
    const at = back(h);
    ctx.strokeStyle = this.theme.danger;
    ctx.lineWidth = 0.14;
    ctx.beginPath();
    ctx.arc(at.x, at.y, CHICK_R + 0.12, 0, Math.PI * 2);
    ctx.stroke();
    if (h.tap > 0 && pts.length) {
      const p = pts[pts.length - 1];
      ctx.beginPath();
      ctx.arc(p.x, p.y, 0.7, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private block(i: Item): void {
    const { ctx } = this;
    const { x, y, c, s, hx, hy } = i.body;
    const [fill, edge] = MAT_COLOURS[i.mat];
    ctx.save();
    ctx.transform(c, s, -s, c, x, y);
    const e = 0.05;
    ctx.fillStyle = fill;
    ctx.strokeStyle = edge;
    ctx.lineWidth = 0.1;
    ctx.beginPath();
    ctx.rect(-hx + e, -hy + e, (hx - e) * 2, (hy - e) * 2);
    ctx.fill();
    ctx.stroke();
    // Grain runs the long way.
    const wide = hx >= hy;
    const l = (wide ? hx : hy) - 0.2;
    const w = wide ? hy : hx;
    const line = (a: number, b: number, a2: number, b2: number) => {
      ctx.moveTo(wide ? a : b, wide ? b : a);
      ctx.lineTo(wide ? a2 : b2, wide ? b2 : a2);
    };
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    if (i.mat === 'wood') {
      line(-l, w * 0.3, l * 0.5, w * 0.3);
      line(-l * 0.4, -w * 0.35, l, -w * 0.35);
    } else if (i.mat === 'straw') {
      for (let k = -l; k < l; k += 0.4) line(k, -w * 0.55, k + 0.18, w * 0.55);
    } else {
      line(-l * 0.6, w * 0.4, -l * 0.35, w * 0.4);
      line(l * 0.2, -w * 0.3, l * 0.5, -w * 0.3);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    // Cracks spread as it weakens.
    const worn = 1 - i.hp / i.max;
    if (worn > 0.15) {
      ctx.strokeStyle = this.dark ? '#1c1916' : '#3b2a1c';
      ctx.lineWidth = 0.08;
      ctx.beginPath();
      const n = worn > 0.6 ? 3 : worn > 0.35 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const a = [0.1, -0.55, 0.6][k] * l;
        ctx.moveTo(wide ? a : -w * 0.95, wide ? -w * 0.95 : a);
        ctx.lineTo(wide ? a + 0.16 : -w * 0.1, wide ? -w * 0.1 : a + 0.16);
        ctx.lineTo(wide ? a - 0.1 : w * 0.8, wide ? w * 0.8 : a - 0.1);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private chick(type: Chick, x: number, y: number, r: number, c: number, s: number, now: number, lit = false): void {
    const { ctx } = this;
    const [fill, edge] = CHICK_COLOURS[type];
    ctx.save();
    ctx.transform(c * r, s * r, -s * r, c * r, x, y);
    ctx.lineWidth = 0.13;
    ctx.lineJoin = 'round';
    // Tuft and tail.
    ctx.strokeStyle = edge;
    ctx.fillStyle = edge;
    ctx.beginPath();
    ctx.moveTo(-0.15, 0.9);
    ctx.lineTo(-0.45, 1.4);
    ctx.lineTo(0.02, 1.15);
    ctx.lineTo(0.1, 1.5);
    ctx.lineTo(0.25, 0.9);
    ctx.moveTo(-0.85, 0.25);
    ctx.lineTo(-1.35, 0.35);
    ctx.lineTo(-0.95, -0.2);
    ctx.fill();
    ctx.fillStyle = lit && Math.floor(now / 90) % 2 ? '#e8574c' : fill;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = edge;
    ctx.beginPath();
    ctx.ellipse(-0.35, -0.2, 0.42, 0.26, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f08a24';
    ctx.beginPath();
    ctx.moveTo(0.72, 0.22);
    ctx.lineTo(1.45, -0.05);
    ctx.lineTo(0.72, -0.3);
    ctx.fill();
    const shut = now % 3100 < 110;
    ctx.fillStyle = '#ffffff';
    if (!shut) this.dot(0.38, 0.32, 0.27);
    ctx.fillStyle = '#1d1a1a';
    if (shut) ctx.fillRect(0.15, 0.28, 0.45, 0.09);
    else this.dot(0.46, 0.32, 0.14);
    ctx.restore();
  }

  private fox(i: Item, now: number): void {
    const { ctx } = this;
    const { x, y, c, s } = i.body;
    ctx.save();
    ctx.transform(c * FOX_R, s * FOX_R, -s * FOX_R, c * FOX_R, x, y);
    ctx.lineWidth = 0.1;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#9c4a14';
    for (const k of [-1, 1]) {
      ctx.fillStyle = '#ee8a3a';
      ctx.beginPath();
      ctx.moveTo(k * 0.95, 0.3);
      ctx.lineTo(k * 0.85, 1.35);
      ctx.lineTo(k * 0.2, 0.9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#3c2417';
      ctx.beginPath();
      ctx.moveTo(k * 0.8, 0.8);
      ctx.lineTo(k * 0.8, 1.2);
      ctx.lineTo(k * 0.5, 0.95);
      ctx.fill();
    }
    ctx.fillStyle = '#ee8a3a';
    ctx.beginPath();
    ctx.arc(0, 0, 0.98, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // White cheeks meet at the nose.
    ctx.fillStyle = '#fff4e6';
    for (const k of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, -0.05);
      ctx.quadraticCurveTo(k * 0.55, 0.05, k * 0.85, -0.3);
      ctx.quadraticCurveTo(k * 0.55, -0.88, 0, -0.9);
      ctx.fill();
    }
    ctx.fillStyle = '#2a1a12';
    ctx.beginPath();
    ctx.ellipse(0, -0.22, 0.2, 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    const hurt = i.hp < i.max * 0.7;
    ctx.strokeStyle = '#2a1a12';
    ctx.lineWidth = 0.12;
    ctx.lineCap = 'round';
    for (const k of [-1, 1]) {
      if (hurt) {
        ctx.beginPath();
        ctx.moveTo(k * 0.4 - 0.13, 0.42);
        ctx.lineTo(k * 0.4 + 0.13, 0.16);
        ctx.moveTo(k * 0.4 - 0.13, 0.16);
        ctx.lineTo(k * 0.4 + 0.13, 0.42);
        ctx.stroke();
      } else if ((now + x * 900) % 2700 < 110) ctx.fillRect(k * 0.4 - 0.15, 0.26, 0.3, 0.08);
      else this.dot(k * 0.4, 0.3, 0.15);
    }
    ctx.restore();
  }

  private drawPuffs(now: number): void {
    const { ctx } = this;
    this.puffs = this.puffs.filter((p) => now - p.t0 < p.ms);
    for (const p of this.puffs) {
      const t = (now - p.t0) / 1000;
      const f = (now - p.t0) / p.ms;
      const falls = p.kind === 'chip' || p.kind === 'confetti' ? 9 : 0;
      const x = p.x + p.vx * t;
      const y = p.y + p.vy * t - falls * t * t;
      ctx.globalAlpha = p.kind === 'dust' ? 0.75 * (1 - f) : 1 - f * f;
      ctx.fillStyle = ctx.strokeStyle = p.colour;
      if (p.kind === 'dust') this.dot(x, y, p.r * (1 + f));
      else if (p.kind === 'blast') {
        ctx.globalAlpha = 0.7 * (1 - f);
        this.dot(x, y, p.r * Math.sqrt(f));
      } else if (p.kind === 'ring') {
        ctx.lineWidth = 0.2;
        ctx.beginPath();
        ctx.arc(x, y, p.r * f, 0, Math.PI * 2);
        ctx.stroke();
      } else ctx.fillRect(x - p.r / 2, y - p.r / 2, p.r, p.r * (p.kind === 'confetti' ? Math.abs(Math.cos(t * 9 + p.vx)) : 1));
    }
    ctx.globalAlpha = 1;
  }
}
