import { CANDY_COLOURS, outline } from '../../sweets/render/candies';
import { BOMB, DUCK, STONE, WILD } from '../core/types';

/** Bubble colours, the same on every theme. Each one also carries its own shape. */
export const BUBBLE_COLOURS = CANDY_COLOURS;
const TAU = Math.PI * 2;

/** Colour of the bits a bubble bursts into. */
export function burstColour(kind: number, n: number): string {
  if (kind === STONE) return '#8b9097';
  if (kind === DUCK) return '#ffd84a';
  return BUBBLE_COLOURS[kind] ?? BUBBLE_COLOURS[n % BUBBLE_COLOURS.length];
}

/** Draw a bubble centred on 0, 0 with a radius of 1. */
function paint(ctx: CanvasRenderingContext2D, kind: number): void {
  const disc = (x: number, y: number, r: number, fill: string | CanvasGradient) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  if (kind === WILD) {
    BUBBLE_COLOURS.forEach((c, k) => {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 0.95, (k * TAU) / BUBBLE_COLOURS.length, ((k + 1) * TAU) / BUBBLE_COLOURS.length + 0.02);
      ctx.fillStyle = c;
      ctx.fill();
    });
    disc(0, 0, 0.42, '#fff');
  } else if (kind === BOMB) {
    ctx.strokeStyle = '#b98b4e';
    ctx.lineWidth = 0.14;
    ctx.beginPath();
    ctx.moveTo(0.4, -0.55);
    ctx.quadraticCurveTo(0.6, -0.95, 0.85, -0.75);
    ctx.stroke();
    disc(0, 0.1, 0.8, '#34313d');
    disc(0.84, -0.74, 0.15, '#ffb02e');
    // A pale rim, so it shows on dark themes.
    ctx.beginPath();
    ctx.arc(0, 0.1, 0.8, 0, TAU);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 0.07;
    ctx.stroke();
  } else if (kind === STONE) {
    disc(0, 0, 0.95, '#8b9097');
    disc(-0.32, -0.3, 0.17, '#747981');
    disc(0.38, 0.05, 0.24, '#747981');
    disc(-0.2, 0.47, 0.2, '#747981');
  } else if (kind === DUCK) {
    disc(0, 0, 0.95, '#bfe6fa');
    // Body, wing, head, beak and eye.
    ctx.fillStyle = '#ffd84a';
    ctx.beginPath();
    ctx.ellipse(-0.08, 0.32, 0.56, 0.38, 0, 0, TAU);
    ctx.fill();
    disc(0.2, -0.22, 0.36, '#ffd84a');
    ctx.fillStyle = '#efb92c';
    ctx.beginPath();
    ctx.ellipse(-0.18, 0.3, 0.28, 0.17, -0.3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#f0802a';
    ctx.beginPath();
    ctx.moveTo(0.5, -0.32);
    ctx.lineTo(0.82, -0.16);
    ctx.lineTo(0.48, -0.06);
    ctx.fill();
    disc(0.28, -0.3, 0.07, '#33291c');
  } else {
    disc(0, 0, 0.95, BUBBLE_COLOURS[kind]);
    ctx.save();
    ctx.scale(0.44, 0.44);
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.fill(outline(kind));
    ctx.restore();
  }
  if (kind !== BOMB) {
    ctx.beginPath();
    ctx.arc(0, 0, 0.92, 0, TAU);
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 0.08;
    ctx.stroke();
  }
  if (kind !== STONE) {
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.ellipse(-0.42, -0.55, 0.26, 0.14, -0.7, 0, TAU);
    ctx.fill();
  }
}

/** Ready-drawn bubbles at one size, so a full board costs only image copies. */
export class BubbleSprites {
  private cache = new Map<number, HTMLCanvasElement>();
  constructor(
    /** Bubble width in device pixels. */
    readonly size: number,
  ) {}

  get(kind: number): HTMLCanvasElement {
    let el = this.cache.get(kind);
    if (!el) {
      el = document.createElement('canvas');
      el.width = el.height = Math.max(1, Math.round(this.size));
      const ctx = el.getContext('2d')!;
      ctx.translate(el.width / 2, el.height / 2);
      ctx.scale(el.width / 2, el.height / 2);
      paint(ctx, kind);
      this.cache.set(kind, el);
    }
    return el;
  }
}
