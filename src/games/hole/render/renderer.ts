import { Theme } from '../../../shared/themes';
import { FALL_TIME, Hole, HoleSim, MAX_SIZE, NAMES, SIZE_AT } from '../core/sim';
import { BLOCK, BLOCKS, blockStart, Item, Kind, KINDS, roadMiddle, SIZE } from '../core/town';

/** The touch stick, in CSS pixels relative to the canvas: where the press began and where it is now. */
export interface StickView {
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** Full speed at this many pixels. */
  reach: number;
}

interface Label {
  x: number;
  y: number;
  text: string;
  t0: number;
  big: boolean;
}

export const HOLE_COLORS = ['#e3a23b', '#4c9bd6', '#d65a9a', '#5fb35a', '#9a6fd6', '#e0693f'];
const CAR_COLORS = ['#c9473d', '#3f7fc0', '#e8c23a', '#f2efe8', '#4d9a74', '#7a6fb0'];
const WALLS = ['#e9cfa6', '#d9b48f', '#c9d3d8', '#e3b7a0', '#d8d2b8'];
const ROOFS = ['#b5533f', '#8a5a44', '#5b7391', '#a8473f'];
const SHIRTS = ['#c9473d', '#3f7fc0', '#4d9a74', '#e8a637', '#8a5fb0'];
const LEAVES = ['#5d9a4a', '#6dab52', '#4f8a48'];
const GLASS = ['#6f93b0', '#7d8fa8', '#5f8a96'];
/** How deep the walls of a hole are drawn. */
const DEPTH = 1.6;
/** Most grass shown past the edge of town, in units. */
const MARGIN = 2.5;

/** Blend two #rrggbb colours: k = 0 is all a, k = 1 all b. */
function mix(a: string, b: string, k: number): string {
  let out = '#';
  for (const i of [1, 3, 5]) {
    const v = parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k;
    out += Math.round(v).toString(16).padStart(2, '0');
  }
  return out;
}
const shades = new Map<string, string>();
function dark(c: string, k: number): string {
  const key = c + k;
  let v = shades.get(key);
  if (!v) shades.set(key, (v = mix(c, '#1a1420', k)));
  return v;
}

/**
 * A camera high above the town and a little to the south. Ground points keep their place;
 * anything above the ground is pushed away from the point right under the camera (vx, vy),
 * which is exact perspective for a camera looking straight down.
 */
export class HoleRenderer {
  sim: HoleSim | null = null;
  stick: StickView | null = null;

  private ctx: CanvasRenderingContext2D;
  private cssW = 0;
  private cssH = 0;
  private dpr = 1;
  private labels: Label[] = [];
  /** Camera: middle of the view, units across the short side, pixels per unit, height. */
  private camX = 0;
  private camY = 0;
  private span = 13;
  private u = 20;
  private camH = 20;
  private vx = 0;
  private vy = 0;
  private lastT = 0;
  /** Jump straight to the player on the next frame (a new round). */
  private snap = false;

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
  }

  setSim(s: HoleSim | null): void {
    this.sim = s;
    this.labels = [];
    this.stick = null;
    if (s) {
      this.span = this.spanFor(s.player);
      this.snap = true;
    }
  }

  label(x: number, y: number, text: string, big = false): void {
    this.labels.push({ x, y, text, big, t0: performance.now() });
  }

  private spanFor(h: Hole): number {
    return 10 + h.r * 4;
  }

  private sx(x: number, z = 0): number {
    const k = this.camH / (this.camH - z);
    return this.cssW / 2 + (this.vx + (x - this.vx) * k - this.camX) * this.u;
  }
  private sy(y: number, z = 0): number {
    const k = this.camH / (this.camH - z);
    return this.cssH / 2 + (this.vy + (y - this.vy) * k - this.camY) * this.u;
  }
  private scaleAt(z: number): number {
    return (this.camH / (this.camH - z)) * this.u;
  }

  draw(): void {
    const ctx = this.ctx;
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastT) / 1000);
    this.lastT = now;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    const s = this.sim;
    if (!s || !this.cssW) return;
    const me = s.player;

    // Follow the player, and pull back as the hole grows. Stop near the edge of town, so
    // the view isn't half empty grass.
    this.span += (this.spanFor(me) - this.span) * (1 - Math.exp(-dt * 3));
    this.u = Math.min(this.cssW, this.cssH) / this.span;
    const halfW = this.cssW / this.u / 2;
    const halfH = this.cssH / this.u / 2;
    const keep = (v: number, half: number) =>
      half - MARGIN > SIZE / 2 ? SIZE / 2 : Math.min(SIZE + MARGIN - half, Math.max(half - MARGIN, v));
    const ease = this.snap ? 1 : 1 - Math.exp(-dt * 9);
    this.snap = false;
    this.camX += (keep(me.x, halfW) - this.camX) * ease;
    this.camY += (keep(me.y, halfH) - this.camY) * ease;
    this.camH = Math.max(18, this.span * 1.5);
    this.vx = this.camX;
    this.vy = this.camY + this.camH * 0.4;

    const visible = (x: number, y: number, m: number) => Math.abs(x - this.camX) < halfW + m && Math.abs(y - this.camY) < halfH + m;

    this.ground(s);
    const standing: Item[] = [];
    const falling: Item[] = [];
    for (const it of s.town.items) {
      if (it.gone || !visible(it.x, it.y, 6)) continue;
      (it.fall >= 0 ? falling : standing).push(it);
    }
    for (const it of standing) this.shadow(it);

    // Small holes first, so a big one covers them.
    const holes = s.holes.map((h, i) => ({ h, i })).filter(({ h }) => h.outLeft <= 0 && visible(h.x, h.y, h.r + 1));
    holes.sort((a, b) => a.h.r - b.h.r);
    for (const { h, i } of holes) {
      const blink = h.safeLeft > 0 && Math.floor(now / 130) % 2 === 0;
      this.hole(h, i, falling.filter((it) => it.into === i), blink);
    }

    // Furthest from the point under the camera first: nearer things lean over further ones.
    const far = (it: Item) => (it.x - this.vx) ** 2 + (it.y - this.vy) ** 2;
    standing.sort((a, b) => far(b) - far(a));
    for (const it of standing) {
      const k = KINDS[it.kind];
      ctx.globalAlpha = me.outLeft <= 0 && this.covers(it, k, me) ? 0.45 : 1;
      this.item(it, k, 0);
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const { h, i } of holes) if (i > 0) this.name(h, i, me);
    this.drawLabels(now);
    this.drawStick();
  }

  // ---------- Ground ----------
  private ground(s: HoleSim): void {
    const ctx = this.ctx;
    const t = this.theme;
    const u = this.u;
    const grass = mix(t.surface, '#6fae5a', 0.5);
    ctx.fillStyle = mix(t.bg, '#6fae5a', 0.28);
    ctx.fillRect(0, 0, this.cssW, this.cssH);
    ctx.fillStyle = mix(t.bg, t.muted, 0.6);
    ctx.fillRect(this.sx(0), this.sy(0), SIZE * u, SIZE * u);

    // Dashes down the middle of each road.
    ctx.strokeStyle = t.surface;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = Math.max(1, u * 0.09);
    ctx.setLineDash([u * 0.6, u * 0.6]);
    ctx.beginPath();
    for (let r = 0; r <= BLOCKS; r++) {
      const m = roadMiddle(r);
      for (let b = 0; b < BLOCKS; b++) {
        const a = blockStart(b);
        ctx.moveTo(this.sx(a + 0.3), this.sy(m));
        ctx.lineTo(this.sx(a + BLOCK), this.sy(m));
        ctx.moveTo(this.sx(m), this.sy(a + 0.3));
        ctx.lineTo(this.sx(m), this.sy(a + BLOCK));
      }
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    const pave = mix(t.surface, t.muted, 0.18);
    s.town.blocks.forEach((type, b) => {
      const x = blockStart(b % BLOCKS);
      const y = blockStart(Math.floor(b / BLOCKS));
      if (Math.abs(x + BLOCK / 2 - this.camX) * u > this.cssW / 2 + BLOCK * u) return;
      if (Math.abs(y + BLOCK / 2 - this.camY) * u > this.cssH / 2 + BLOCK * u) return;
      ctx.fillStyle = pave;
      ctx.beginPath();
      ctx.roundRect(this.sx(x), this.sy(y), BLOCK * u, BLOCK * u, u * 0.6);
      ctx.fill();
      ctx.fillStyle = type === 'park' || type === 'houses' ? grass : t.surface;
      ctx.beginPath();
      ctx.roundRect(this.sx(x + 1), this.sy(y + 1), (BLOCK - 2) * u, (BLOCK - 2) * u, u * 0.4);
      ctx.fill();
    });
  }

  private shadow(it: Item): void {
    const k = KINDS[it.kind];
    const [w, d] = this.footprint(it, k);
    const o = Math.min(0.9, k.h * 0.18);
    this.ctx.fillStyle = 'rgba(20,14,30,0.16)';
    this.ctx.beginPath();
    if (it.kind === 'tree' || it.kind === 'bush' || it.kind === 'person') {
      this.ctx.arc(this.sx(it.x + o), this.sy(it.y + o), (w / 2) * this.u, 0, Math.PI * 2);
    } else this.ctx.rect(this.sx(it.x - w / 2 + o), this.sy(it.y - d / 2 + o), w * this.u, d * this.u);
    this.ctx.fill();
  }

  // ---------- Holes ----------
  private disc(x: number, y: number, z: number, r: number): void {
    this.ctx.beginPath();
    this.ctx.arc(this.sx(x, z), this.sy(y, z), r * this.scaleAt(z), 0, Math.PI * 2);
  }

  private hole(h: Hole, i: number, falling: Item[], blink: boolean): void {
    const ctx = this.ctx;
    const color = HOLE_COLORS[i];
    ctx.save();
    if (blink) ctx.globalAlpha = 0.4;
    ctx.save();
    this.disc(h.x, h.y, 0, h.r);
    ctx.fillStyle = mix(color, '#1a1420', 0.6);
    ctx.fill();
    ctx.clip();
    this.disc(h.x, h.y, -DEPTH, h.r);
    ctx.fillStyle = '#0d0a12';
    ctx.fill();
    ctx.restore();

    // Falling things show inside the hole, and above it until their tops have gone under.
    for (const it of falling) {
      const k = KINDS[it.kind];
      const p = it.fall / FALL_TIME;
      const drop = p * p * (k.h + 5);
      ctx.save();
      this.disc(h.x, h.y, 0, h.r);
      if (drop < k.h) {
        const R = h.r * this.u;
        ctx.rect(this.sx(h.x) - R * 1.5, this.sy(h.y) - this.cssH, R * 3, this.cssH);
      }
      ctx.clip();
      ctx.globalAlpha = Math.min(1, (1 - p) * 3);
      this.item(it, k, -drop);
      ctx.restore();
    }

    // The rim. Yours fills up as you near the next size.
    const lw = Math.max(2.5, this.u * 0.13);
    ctx.lineWidth = lw;
    ctx.strokeStyle = i === 0 ? mix(color, this.theme.bg, 0.6) : color;
    this.disc(h.x, h.y, 0, h.r + 0.04);
    ctx.stroke();
    if (i === 0) {
      const from = SIZE_AT[h.size - 1];
      const share = h.size >= MAX_SIZE ? 1 : Math.min(1, (h.score - from) / (SIZE_AT[h.size] - from));
      ctx.strokeStyle = color;
      ctx.lineWidth = lw * 1.35;
      ctx.lineCap = 'round';
      if (share > 0) {
        ctx.beginPath();
        ctx.arc(this.sx(h.x), this.sy(h.y), (h.r + 0.04) * this.u, -Math.PI / 2, -Math.PI / 2 + share * Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private name(h: Hole, i: number, me: Hole): void {
    const ctx = this.ctx;
    const x = this.sx(h.x);
    const y = this.sy(h.y) - h.r * this.u - 13;
    const text = `${NAMES[i]} · ${h.size}`;
    ctx.font = '700 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    const w = ctx.measureText(text).width + 14;
    ctx.fillStyle = h.size > me.size ? this.theme.danger : this.theme.line;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - 9, w, 18, 9);
    ctx.fill();
    ctx.fillStyle = this.theme.bg;
    ctx.fillText(text, x, y + 0.5);
  }

  // ---------- Things in the town ----------
  private footprint(it: Item, k: Kind): [number, number] {
    return it.dir % 2 ? [k.d, k.w] : [k.w, k.d];
  }

  /** True when a tall thing is drawn over the player's hole, so it should be see-through. */
  private covers(it: Item, k: Kind, me: Hole): boolean {
    if (k.h < 1.2 || k.w < 1.3) return false;
    const [w, d] = this.footprint(it, k);
    const R = me.r * this.u * 0.8;
    const x = this.sx(me.x);
    const y = this.sy(me.y);
    const left = Math.min(this.sx(it.x - w / 2), this.sx(it.x - w / 2, k.h));
    const right = Math.max(this.sx(it.x + w / 2), this.sx(it.x + w / 2, k.h));
    const top = Math.min(this.sy(it.y - d / 2), this.sy(it.y - d / 2, k.h));
    const bottom = Math.max(this.sy(it.y + d / 2), this.sy(it.y + d / 2, k.h));
    return x + R > left && x - R < right && y + R > top && y - R < bottom;
  }

  /** Fill a polygon of [x, y, z] corners. */
  private poly(color: string, pts: [number, number, number][]): void {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    ctx.beginPath();
    pts.forEach(([x, y, z], k) => (k ? ctx.lineTo(this.sx(x, z), this.sy(y, z)) : ctx.moveTo(this.sx(x, z), this.sy(y, z))));
    ctx.closePath();
    ctx.fill();
  }

  /** A box standing at z0. Only walls that face the camera are drawn, with bands of windows if asked. */
  private box(x: number, y: number, w: number, d: number, z0: number, h: number, wall: string, top: string, floors = 0): void {
    const x0 = x - w / 2;
    const x1 = x + w / 2;
    const y0 = y - d / 2;
    const y1 = y + d / 2;
    const z1 = z0 + h;
    const glass = dark(wall, 0.55);
    const side = (color: string, ax: number, ay: number, bx: number, by: number) => {
      this.poly(color, [[ax, ay, z0], [bx, by, z0], [bx, by, z1], [ax, ay, z1]]);
      for (let f = 0; f < floors; f++) {
        const za = z0 + ((f + 0.3) / floors) * h;
        const zb = z0 + ((f + 0.75) / floors) * h;
        const px = (bx - ax) * 0.1;
        const py = (by - ay) * 0.1;
        this.poly(glass, [[ax + px, ay + py, za], [bx - px, by - py, za], [bx - px, by - py, zb], [ax + px, ay + py, zb]]);
      }
    };
    if (x1 < this.vx) side(dark(wall, 0.24), x1, y0, x1, y1);
    if (x0 > this.vx) side(dark(wall, 0.3), x0, y0, x0, y1);
    if (y1 < this.vy) side(dark(wall, 0.12), x0, y1, x1, y1);
    if (y0 > this.vy) side(dark(wall, 0.36), x0, y0, x1, y0);
    this.poly(top, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
  }

  private ball(x: number, y: number, z: number, r: number, color: string): void {
    this.disc(x, y, z, r);
    this.ctx.fillStyle = color;
    this.ctx.fill();
  }

  /** Draw one thing with its base at z (below zero while it falls). */
  private item(it: Item, k: Kind, z: number): void {
    const { x, y, tint } = it;
    const [w, d] = this.footprint(it, k);
    const pick = (list: string[]) => list[tint % list.length];
    switch (it.kind) {
      case 'cone':
        this.box(x, y, w, d, z, 0.06, '#e0693f', '#e0693f');
        this.ball(x, y, z + 0.15, 0.15, '#f4efe6');
        this.ball(x, y, z + 0.4, 0.09, '#e0693f');
        break;
      case 'person':
        this.ball(x, y, z + 0.25, 0.16, '#4a4458');
        this.ball(x, y, z + 0.5, 0.2, pick(SHIRTS));
        this.ball(x, y, z + 0.8, 0.14, ['#f0c9a0', '#c98f63', '#8a5a3c'][tint % 3]);
        break;
      case 'hydrant':
        this.box(x, y, w, d, z, 0.4, '#c9473d', '#d9665c');
        this.ball(x, y, z + 0.45, 0.13, '#e9b0a8');
        break;
      case 'lamp':
        this.box(x, y, w, d, z, 2, '#6a6f7a', '#6a6f7a');
        this.ball(x, y, z + 2.1, 0.24, '#ffe9a3');
        break;
      case 'bush':
        this.ball(x, y, z + 0.15, 0.45, dark(pick(LEAVES), 0.2));
        this.ball(x, y, z + 0.5, 0.33, pick(LEAVES));
        break;
      case 'bench':
        this.box(x, y, w, d, z, 0.3, '#a8713f', '#c48a52');
        this.box(x, y - d / 2 + 0.05, w, 0.1, z + 0.3, 0.3, '#a8713f', '#b57d48');
        break;
      case 'tree':
        this.box(x, y, 0.26, 0.26, z, 0.8, '#8a5f3c', '#8a5f3c');
        this.ball(x, y, z + 0.9, 0.75, dark(pick(LEAVES), 0.25));
        this.ball(x, y, z + 1.4, 0.6, dark(pick(LEAVES), 0.1));
        this.ball(x, y, z + 1.9, 0.36, pick(LEAVES));
        break;
      case 'kiosk': {
        this.box(x, y, w * 0.86, d * 0.86, z, 1, '#efe4cf', '#efe4cf');
        const c = pick(CAR_COLORS);
        this.box(x, y, w, d, z + 1, 0.25, c, c);
        for (const s of [-0.25, 0.25]) this.poly('#f7f2e8', [[x + (s - 0.1) * w, y - d / 2, z + 1.25], [x + (s + 0.1) * w, y - d / 2, z + 1.25], [x + (s + 0.1) * w, y + d / 2, z + 1.25], [x + (s - 0.1) * w, y + d / 2, z + 1.25]]);
        break;
      }
      case 'car': {
        const c = pick(CAR_COLORS);
        const f = it.dir % 2 ? [0.84, 0.55] : [0.55, 0.84];
        this.box(x, y, w, d, z + 0.1, 0.4, c, c);
        this.box(x, y, w * f[0], d * f[1], z + 0.5, 0.3, '#46566a', dark(c, 0.08));
        break;
      }
      case 'van': {
        const c = pick(CAR_COLORS);
        const ux = it.dir === 0 ? 1 : it.dir === 2 ? -1 : 0;
        const uy = it.dir === 1 ? 1 : it.dir === 3 ? -1 : 0;
        const cab = () => this.box(x + ux * 0.9, y + uy * 0.9, ux ? 0.65 : w, uy ? 0.65 : d, z + 0.1, 0.8, c, dark(c, 0.1));
        const load = () => this.box(x - ux * 0.33, y - uy * 0.33, ux ? 1.8 : w, uy ? 1.8 : d, z + 0.1, 1.2, '#ece6da', '#f8f4ec');
        // The end nearer the camera is drawn last.
        if ((this.vx - x) * ux + (this.vy - y) * uy > 0) {
          load();
          cab();
        } else {
          cab();
          load();
        }
        break;
      }
      case 'fountain':
        this.disc(x, y, z, w / 2);
        this.ctx.fillStyle = '#a9a69e';
        this.ctx.fill();
        this.ball(x, y, z + 0.35, w / 2, '#d3d0c8');
        this.ball(x, y, z + 0.35, w / 2 - 0.2, '#6db6e0');
        this.ball(x, y, z + 0.5, 0.25, '#d3d0c8');
        this.ball(x, y, z + 0.9, 0.14, '#e4f4fc');
        break;
      case 'house': {
        const c = pick(WALLS);
        const roof = ROOFS[(tint >> 3) % ROOFS.length];
        this.box(x, y, w, d, z, k.h * 0.6, c, c);
        // A pitched roof with its ridge running east to west.
        const x0 = x - w / 2 - 0.1;
        const x1 = x + w / 2 + 0.1;
        const e = z + k.h * 0.6;
        const top = z + k.h;
        const north = () => this.poly(dark(roof, 0.25), [[x0, y - d / 2 - 0.1, e], [x1, y - d / 2 - 0.1, e], [x1, y, top], [x0, y, top]]);
        const south = () => this.poly(roof, [[x0, y + d / 2 + 0.1, e], [x1, y + d / 2 + 0.1, e], [x1, y, top], [x0, y, top]]);
        if (y < this.vy) {
          north();
          south();
        } else {
          south();
          north();
        }
        break;
      }
      case 'shop': {
        const c = pick(WALLS);
        this.box(x, y, w, d, z, k.h, c, dark(c, 0.06), 2);
        const a = pick(CAR_COLORS);
        this.box(x, y, w * 0.82, d * 0.74, z + k.h, 0.12, a, a);
        break;
      }
      case 'flats': {
        const c = pick(WALLS);
        this.box(x, y, w, d, z, k.h, c, dark(c, 0.04), 5);
        this.box(x + 0.8, y - 0.8, 1.1, 1.1, z + k.h, 0.5, '#b9b4a8', '#cdc8bc');
        break;
      }
      case 'tower': {
        const c = pick(GLASS);
        this.box(x, y, w, d, z, k.h * 0.75, c, mix(c, '#ffffff', 0.15), 7);
        this.box(x, y, w * 0.66, d * 0.66, z + k.h * 0.75, k.h * 0.25, c, mix(c, '#ffffff', 0.3), 2);
        break;
      }
    }
  }

  // ---------- On top ----------
  private drawLabels(now: number): void {
    const ctx = this.ctx;
    this.labels = this.labels.filter((l) => now - l.t0 < (l.big ? 1500 : 800));
    ctx.lineJoin = 'round';
    ctx.strokeStyle = this.theme.bg;
    ctx.fillStyle = this.theme.text;
    ctx.lineWidth = 4;
    for (const l of this.labels) {
      const k = (now - l.t0) / (l.big ? 1500 : 800);
      ctx.globalAlpha = 1 - k * k;
      ctx.font = `800 ${l.big ? 22 : 15}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
      const x = this.sx(l.x);
      const y = this.sy(l.y) - k * 34;
      ctx.strokeText(l.text, x, y);
      ctx.fillText(l.text, x, y);
    }
    ctx.globalAlpha = 1;
  }

  private drawStick(): void {
    const st = this.stick;
    if (!st) return;
    const ctx = this.ctx;
    const len = Math.hypot(st.dx, st.dy);
    const k = len > st.reach ? st.reach / len : 1;
    ctx.strokeStyle = ctx.fillStyle = this.theme.line;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.arc(st.x, st.y, st.reach, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.4;
    ctx.beginPath();
    ctx.arc(st.x + st.dx * k, st.y + st.dy * k, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}
