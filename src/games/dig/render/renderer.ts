import { Theme } from '../../../shared/themes';
import { DigSim, HALF_H, HALF_W } from '../core/sim';
import { BEDROCK, Building, BUILDINGS, EARTH, EMPTY, GAS, H, hash, LAVA, ORE, ORES, RELIC, ROCK, W } from '../core/world';

/** Earth colour by row, the same on every theme, so depth can be told at a glance. */
const LAYERS: [number, [number, number, number]][] = [
  [0, [151, 104, 66]],
  [120, [132, 78, 58]],
  [240, [104, 66, 76]],
  [360, [72, 66, 98]],
  [480, [52, 72, 92]],
  [600, [64, 42, 58]],
];
const BUILDING_COLORS: Record<Building['id'], string> = { supply: '#5b93e6', buyer: '#e0b52f', pump: '#e2604f', workshop: '#4fa86c' };
/** Tiles across a phone's screen. */
const VIEW_W = 9;
const VIEW_H = 11;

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
interface Label {
  x: number;
  y: number;
  text: string;
  t0: number;
}

export interface Stick {
  x: number;
  y: number;
  dx: number;
  dy: number;
  reach: number;
}

function earthAt(y: number): [number, number, number] {
  let i = 0;
  while (i < LAYERS.length - 2 && y >= LAYERS[i + 1][0]) i++;
  const [y0, a] = LAYERS[i];
  const [y1, b] = LAYERS[i + 1];
  const k = Math.max(0, Math.min(1, (y - y0) / (y1 - y0)));
  return [0, 1, 2].map((c) => a[c] + (b[c] - a[c]) * k) as [number, number, number];
}
const shade = (c: [number, number, number], k: number) => `rgb(${c.map((v) => Math.round(Math.min(255, v * k))).join(',')})`;

export class DigRenderer {
  sim: DigSim | null = null;
  stick: Stick | null = null;
  private ctx: CanvasRenderingContext2D;
  private cssW = 0;
  private cssH = 0;
  private dpr = 1;
  private k = 40;
  /** World position of the top left of the view. */
  private x0 = 0;
  private y0 = 0;
  private particles: Particle[] = [];
  private labels: Label[] = [];
  private shakeUntil = 0;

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
    this.k = Math.max(24, Math.min(this.cssW / VIEW_W, this.cssH / VIEW_H));
    this.draw();
  }

  setSim(s: DigSim | null): void {
    this.sim = s;
    this.stick = null;
    this.particles = [];
    this.labels = [];
  }

  // ---------- Effects ----------

  burst(x: number, y: number, color: string, n: number, speed = 2, life = 420): void {
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, color, t0, life, size: 0.06 + Math.random() * 0.08 });
    }
  }
  dug(tile: number, x: number, y: number): void {
    const color = tile >= ORE ? ORES[tile - ORE].color : tile === LAVA ? '#ff7a2c' : tile === GAS ? '#b7e06a' : shade(earthAt(y), 1.25);
    this.burst(x + 0.5, y + 0.5, color, tile === EARTH ? 5 : 14);
  }
  label(x: number, y: number, text: string): void {
    this.labels.push({ x, y, text, t0: performance.now() });
  }
  shake(): void {
    this.shakeUntil = performance.now() + 260;
  }

  // ---------- Drawing ----------

  draw(): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    const s = this.sim;
    if (!s || !this.cssW) return;
    const now = performance.now();
    const k = this.k;
    const vw = this.cssW / k;
    const vh = this.cssH / k;
    this.x0 = vw >= W ? (W - vw) / 2 : Math.max(0, Math.min(W - vw, s.x - vw / 2));
    this.y0 = Math.min(H + 1 - vh, s.y - vh * 0.5);
    if (now < this.shakeUntil) {
      this.x0 += (Math.random() - 0.5) * 0.12;
      this.y0 += (Math.random() - 0.5) * 0.12;
    }
    if (this.y0 < 0) this.sky(vw);
    const r0 = Math.max(0, Math.floor(this.y0));
    const r1 = Math.min(H, Math.ceil(this.y0 + vh));
    const c0 = Math.floor(this.x0);
    const c1 = Math.ceil(this.x0 + vw);
    for (let r = r0; r <= r1; r++) for (let c = c0; c < c1; c++) this.tile(s, c, r, now);
    if (this.y0 < 0) this.surface(s);
    this.digger(s, now);
    this.effects(now);
    if (s.y > 2) this.dark(s);
    this.drawLabels(now);
    if (s.y < 1) this.signposts(vw);
    if (this.stick) this.drawStick(this.stick);
  }

  private sx = (x: number) => (x - this.x0) * this.k;
  private sy = (y: number) => (y - this.y0) * this.k;

  private sky(vw: number): void {
    const ctx = this.ctx;
    const ground = this.sy(0);
    const g = ctx.createLinearGradient(0, ground - 9 * this.k, 0, ground);
    g.addColorStop(0, this.theme.bg);
    g.addColorStop(1, this.theme.surface);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.cssW, ground);
    // Hills a long way off, drifting slower than the ground.
    ctx.fillStyle = this.theme.muted;
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    ctx.moveTo(0, ground);
    for (let px = 0; px <= this.cssW + 8; px += 8) {
      const x = (px / this.cssW) * vw + this.x0 * 0.5;
      ctx.lineTo(px, ground - this.k * (1.7 + Math.sin(x * 0.7) * 0.6 + Math.sin(x * 0.31 + 2) * 0.8));
    }
    ctx.lineTo(this.cssW, ground);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  private tile(s: DigSim, c: number, r: number, now: number): void {
    const ctx = this.ctx;
    const k = this.k;
    const t = s.world.at(c, r);
    // Snap to device pixels so no seams show between tiles.
    const snap = (v: number) => Math.round(v * this.dpr) / this.dpr;
    const x = snap(this.sx(c));
    const y = snap(this.sy(r));
    const w = snap(this.sx(c + 1)) - x;
    const h = snap(this.sy(r + 1)) - y;
    const base = earthAt(r);
    if (t === EMPTY) {
      ctx.fillStyle = shade(base, 0.38);
      ctx.fillRect(x, y, w, h);
      return;
    }
    if (t === BEDROCK) {
      ctx.fillStyle = '#4b4a50';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y + h);
      ctx.lineTo(x + w, y);
      ctx.stroke();
      return;
    }
    const n = hash(s.seed, c, r, 5);
    ctx.fillStyle = shade(base, 0.94 + n * 0.12);
    ctx.fillRect(x, y, w, h);
    // A few pebbles, always in the same places.
    ctx.fillStyle = shade(base, n > 0.5 ? 0.82 : 1.15);
    for (let i = 0; i < 3; i++) {
      const px = hash(s.seed, c, r, 20 + i);
      const py = hash(s.seed, c, r, 30 + i);
      ctx.fillRect(x + px * w * 0.88, y + py * h * 0.88, k * 0.09, k * 0.07);
    }
    const mx = x + w / 2;
    const my = y + h / 2;
    if (t === ROCK) {
      ctx.fillStyle = '#7d7b80';
      ctx.strokeStyle = '#4c4a50';
      ctx.lineWidth = Math.max(1.5, k * 0.05);
      this.poly(mx, my, k * 0.45, [0.2, 0.95, 1.8, 2.7, 3.5, 4.3, 5.3], n);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(mx - k * 0.2, my - k * 0.22, k * 0.22, k * 0.08);
    } else if (t === LAVA) {
      const glow = 0.5 + 0.5 * Math.sin(now / 420 + n * 9);
      ctx.fillStyle = '#d8401c';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = `rgba(255,${170 + glow * 50},60,0.9)`;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(x + w * (0.22 + 0.28 * i), y + h * (0.3 + 0.4 * hash(s.seed, c, r, 40 + i)), k * (0.09 + 0.05 * glow), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (t === GAS) {
      // Only a hint: three small pale bubbles.
      ctx.strokeStyle = 'rgba(200,235,130,0.38)';
      ctx.lineWidth = Math.max(1, k * 0.03);
      for (const [dx, dy, rr] of [[-0.16, 0.12, 0.08], [0.12, 0.02, 0.1], [-0.02, -0.2, 0.06]]) {
        ctx.beginPath();
        ctx.arc(mx + dx * k, my + dy * k, rr * k, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (t === RELIC) this.relic(mx, my, now);
    else if (t >= ORE) this.ore(t - ORE, mx, my, n);
  }

  /** A closed shape through points at the given angles, a little uneven. */
  private poly(x: number, y: number, r: number, angles: number[], n: number): void {
    const ctx = this.ctx;
    ctx.beginPath();
    angles.forEach((a, i) => {
      const rr = r * (0.86 + 0.14 * Math.sin(n * 40 + i * 2.3));
      const px = x + Math.cos(a) * rr;
      const py = y + Math.sin(a) * rr;
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    });
    ctx.closePath();
  }

  /** Metals are three nuggets, gems one cut stone with more sides the more it's worth. */
  private ore(i: number, x: number, y: number, n: number): void {
    const ctx = this.ctx;
    const k = this.k;
    ctx.fillStyle = ORES[i].color;
    ctx.strokeStyle = i === 0 ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.5)';
    ctx.lineWidth = Math.max(1, k * 0.035);
    if (i < 5) {
      for (const [dx, dy, r] of [[-0.17, -0.12, 0.15], [0.17, -0.02, 0.17], [-0.06, 0.2, 0.14]]) {
        this.poly(x + dx * k, y + dy * k, r * k, [0.3, 1.5, 2.7, 3.9, 5.1], n + dx);
        ctx.fill();
        ctx.stroke();
      }
      return;
    }
    const sides = i === 9 ? 10 : i - 1;
    ctx.beginPath();
    for (let a = 0; a < sides; a++) {
      const th = (a / sides) * Math.PI * 2 - Math.PI / 2;
      const r = k * (i === 9 && a % 2 ? 0.15 : 0.32);
      if (a) ctx.lineTo(x + Math.cos(th) * r, y + Math.sin(th) * r);
      else ctx.moveTo(x + Math.cos(th) * r, y + Math.sin(th) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.arc(x - k * 0.08, y - k * 0.1, k * 0.045, 0, Math.PI * 2);
    ctx.fill();
  }

  private relic(x: number, y: number, now: number): void {
    const ctx = this.ctx;
    const k = this.k;
    ctx.fillStyle = `rgba(255,220,120,${0.25 + 0.15 * Math.sin(now / 300)})`;
    ctx.beginPath();
    ctx.arc(x, y, k * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffcf4a';
    ctx.strokeStyle = '#6b4a12';
    ctx.lineWidth = Math.max(1.5, k * 0.04);
    ctx.beginPath();
    ctx.moveTo(x - k * 0.24, y - k * 0.26);
    ctx.lineTo(x + k * 0.24, y - k * 0.26);
    ctx.quadraticCurveTo(x + k * 0.22, y + k * 0.12, x + k * 0.05, y + k * 0.14);
    ctx.lineTo(x + k * 0.16, y + k * 0.32);
    ctx.lineTo(x - k * 0.16, y + k * 0.32);
    ctx.lineTo(x - k * 0.05, y + k * 0.14);
    ctx.quadraticCurveTo(x - k * 0.22, y + k * 0.12, x - k * 0.24, y - k * 0.26);
    ctx.fill();
    ctx.stroke();
  }

  private surface(s: DigSim): void {
    const ctx = this.ctx;
    const k = this.k;
    // Turf along the top of whatever ground is left.
    for (let c = Math.max(0, Math.floor(this.x0)); c < Math.min(W, this.x0 + this.cssW / k); c++) {
      const t = s.world.at(c, 0);
      if (t === EMPTY) continue;
      ctx.fillStyle = t === BEDROCK ? '#8d8b93' : '#6f9e4b';
      ctx.fillRect(this.sx(c) - 0.5, this.sy(0), k + 1, k * 0.14);
    }
    for (const b of BUILDINGS) this.building(b);
  }

  private building(b: Building): void {
    const ctx = this.ctx;
    const k = this.k;
    const x = this.sx(b.x);
    const w = b.w * k;
    if (x + w < -k || x > this.cssW + k) return;
    const y = this.sy(0);
    const color = BUILDING_COLORS[b.id];
    ctx.lineWidth = Math.max(1.5, k * 0.05);
    ctx.strokeStyle = this.theme.line;
    ctx.lineJoin = 'round';
    ctx.fillStyle = this.theme.surface;
    ctx.beginPath();
    ctx.rect(x + k * 0.25, y - k * 1.5, w - k * 0.5, k * 1.5);
    ctx.fill();
    ctx.stroke();
    // Striped awning.
    const n = 6;
    const aw = (w - k * 0.2) / n;
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = i % 2 ? '#fff' : color;
      ctx.fillRect(x + k * 0.1 + i * aw, y - k * 1.75, aw + 0.5, k * 0.42);
    }
    ctx.strokeRect(x + k * 0.1, y - k * 1.75, w - k * 0.2, k * 0.42);
    // A sign with a drawing of what's inside.
    const cx = x + w / 2;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, y - k * 2.2, k * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.fillStyle = '#fff';
    ctx.lineWidth = Math.max(2, k * 0.08);
    ctx.lineCap = 'round';
    ctx.save();
    ctx.translate(cx, y - k * 2.2);
    ctx.beginPath();
    if (b.id === 'pump') {
      ctx.moveTo(0, -k * 0.24);
      ctx.quadraticCurveTo(k * 0.32, k * 0.2, 0, k * 0.22);
      ctx.quadraticCurveTo(-k * 0.32, k * 0.2, 0, -k * 0.24);
      ctx.fill();
    } else if (b.id === 'supply') {
      ctx.moveTo(-k * 0.2, 0);
      ctx.lineTo(k * 0.2, 0);
      ctx.moveTo(0, -k * 0.2);
      ctx.lineTo(0, k * 0.2);
      ctx.stroke();
    } else if (b.id === 'workshop') {
      ctx.moveTo(-k * 0.21, k * 0.21);
      ctx.lineTo(k * 0.05, -k * 0.05);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(k * 0.12, -k * 0.12, k * 0.11, -Math.PI * 0.05, Math.PI * 1.55);
      ctx.stroke();
    } else {
      ctx.font = `800 ${k * 0.52}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('$', 0, k * 0.03);
    }
    ctx.restore();
    ctx.fillStyle = this.theme.text;
    ctx.font = `700 ${Math.max(12, k * 0.32)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(b.name, cx, y - k * 2.8);
  }

  /** At the surface, name the nearest building off each side of the screen. */
  private signposts(vw: number): void {
    const ctx = this.ctx;
    const mid = (b: Building) => b.x + b.w / 2;
    const left = BUILDINGS.filter((b) => mid(b) < this.x0).pop();
    const right = BUILDINGS.find((b) => mid(b) > this.x0 + vw);
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    for (const [b, side] of [[left, -1], [right, 1]] as const) {
      if (!b) continue;
      const text = side < 0 ? `‹ ${b.name}` : `${b.name} ›`;
      const w = ctx.measureText(text).width + 18;
      const x = side < 0 ? 8 : this.cssW - 8 - w;
      ctx.fillStyle = this.theme.line;
      ctx.beginPath();
      ctx.roundRect(x, 10, w, 26, 13);
      ctx.fill();
      ctx.fillStyle = this.theme.bg;
      ctx.textAlign = 'left';
      ctx.fillText(text, x + 9, 23.5);
    }
  }

  private digger(s: DigSim, now: number): void {
    const ctx = this.ctx;
    const k = this.k;
    ctx.save();
    const jig = s.drill ? (Math.random() - 0.5) * k * 0.04 : 0;
    ctx.translate(this.sx(s.x) + jig, this.sy(s.y));
    const hw = HALF_W * k;
    const hh = HALF_H * k;
    if (s.flying) {
      const f = hh * (0.35 + Math.random() * 0.4);
      ctx.fillStyle = '#ffb13b';
      for (const x of [-hw * 0.55, hw * 0.55]) {
        ctx.beginPath();
        ctx.moveTo(x - hw * 0.22, hh * 0.9);
        ctx.lineTo(x, hh + f);
        ctx.lineTo(x + hw * 0.22, hh * 0.9);
        ctx.fill();
      }
    }
    ctx.strokeStyle = '#2d2a30';
    ctx.lineWidth = Math.max(1.5, k * 0.045);
    ctx.lineJoin = 'round';
    // The drill bit points where it's working, or ahead.
    const down = s.drill ? !s.drill.dx : s.iy > 0.5 && s.iy > Math.abs(s.ix);
    ctx.save();
    if (down) ctx.rotate(Math.PI / 2);
    else ctx.scale(s.facing, 1);
    const root = down ? hh * 0.6 : hw * 0.55;
    const len = k * 0.4;
    const tip = root + len;
    ctx.fillStyle = '#cfd4da';
    ctx.beginPath();
    ctx.moveTo(root, -k * 0.21);
    ctx.lineTo(tip, 0);
    ctx.lineTo(root, k * 0.21);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    const turn = s.drill ? (now / 90) % 1 : 0;
    for (let i = 0; i < 2; i++) {
      const u = (i + turn) / 2;
      const half = k * 0.21 * (1 - u);
      ctx.moveTo(root + u * len, -half);
      ctx.lineTo(root + u * len + k * 0.03, half);
    }
    ctx.stroke();
    ctx.restore();
    // Tracks, body, window.
    ctx.fillStyle = '#4a4750';
    ctx.beginPath();
    ctx.roundRect(-hw, hh * 0.42, hw * 2, hh * 0.56, hh * 0.26);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f0a02e';
    ctx.beginPath();
    ctx.roundRect(-hw * 0.86, -hh * 0.86, hw * 1.72, hh * 1.4, hw * 0.35);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#bfe8f5';
    ctx.beginPath();
    ctx.arc(s.facing * hw * 0.2, -hh * 0.25, hw * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (s.relic) {
      ctx.fillStyle = '#ffcf4a';
      ctx.beginPath();
      ctx.arc(-s.facing * hw * 0.5, hh * 0.2, hw * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private effects(now: number): void {
    const ctx = this.ctx;
    this.particles = this.particles.filter((q) => now - q.t0 < q.life);
    for (const q of this.particles) {
      const t = (now - q.t0) / 1000;
      ctx.globalAlpha = 1 - (now - q.t0) / q.life;
      ctx.fillStyle = q.color;
      const size = q.size * this.k;
      ctx.fillRect(this.sx(q.x + q.vx * t) - size / 2, this.sy(q.y + q.vy * t + 4 * t * t) - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
  }

  /** The lamp's light fades further from the digger, more so the deeper it is. */
  private dark(s: DigSim): void {
    const ctx = this.ctx;
    const x = this.sx(s.x);
    const y = this.sy(s.y);
    const a = Math.min(0.62, (s.y - 2) * 0.012);
    const g = ctx.createRadialGradient(x, y, this.k * 2.4, x, y, this.k * 7);
    g.addColorStop(0, 'rgba(8,5,14,0)');
    g.addColorStop(1, `rgba(8,5,14,${a})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, Math.max(0, this.sy(0)), this.cssW, this.cssH);
  }

  private drawLabels(now: number): void {
    const ctx = this.ctx;
    this.labels = this.labels.filter((l) => now - l.t0 < 1100);
    ctx.font = `800 ${Math.max(14, this.k * 0.36)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    for (const l of this.labels) {
      const t = (now - l.t0) / 1100;
      ctx.globalAlpha = Math.min(1, 2 - 2 * t);
      const half = ctx.measureText(l.text).width / 2 + 6;
      const x = Math.max(half, Math.min(this.cssW - half, this.sx(l.x)));
      const y = this.sy(l.y - t * 1.1);
      ctx.strokeStyle = 'rgba(20,12,16,0.85)';
      ctx.strokeText(l.text, x, y);
      ctx.fillStyle = '#fff';
      ctx.fillText(l.text, x, y);
    }
    ctx.globalAlpha = 1;
  }

  private drawStick(st: Stick): void {
    const ctx = this.ctx;
    const len = Math.hypot(st.dx, st.dy) || 1;
    const m = Math.min(1, st.reach / len);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(st.x, st.y, st.reach, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.arc(st.x + st.dx * m, st.y + st.dy * m, st.reach * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}
