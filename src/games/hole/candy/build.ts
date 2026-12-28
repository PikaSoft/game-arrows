import { Rng } from '../../../shared/rng';

/**
 * Candy plates. Units are set by the hole, which starts every plate with radius START.
 * x is right, y is towards the player and z is up; the plate's top is z = 0.
 */
export type Shape = 'box' | 'can' | 'ball' | 'gum' | 'ring';

export const enum Look {
  Gloss,
  Sugar,
  Stripe,
  Wafer,
  Sprinkle,
  Layers,
  Jelly,
  /** Glowing treats with a power inside. */
  Special,
}

/** What a glowing treat does when it is eaten. */
export type Power = 'boom' | 'giant';

export interface Piece {
  shape: Shape;
  /** Middle of the piece, half its size each way, and its turn about z. */
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
  yaw: number;
  look: Look;
  color: string;
  power?: Power;
}

export interface Plate {
  pieces: Piece[];
  /** Radius of the plate, and the top of the tallest structure. */
  radius: number;
  height: number;
  /** What the biggest structure is called. */
  name: string;
  world: World;
}

/** Most pieces on one plate, so phones keep up. */
export const MAX_PIECES = 520;
/** Nothing is taller than this. */
export const MAX_HEIGHT = 15;
/** No structure grows past this far from its middle, so plates don't take an age to cross. */
const MAX_REACH = 17;
/** The hole's radius at the start of every plate. */
export const START = 0.75;

/** The radius of the smallest hole a piece can go through, whichever way round it goes. */
export function needOf(p: Pick<Piece, 'shape' | 'hx' | 'hy' | 'hz'>): number {
  if (p.shape !== 'box') return p.hx;
  const [a, b] = [p.hx, p.hy, p.hz].sort((x, y) => x - y);
  return Math.hypot(a, b);
}

const PINK = '#ff7ab5';
const RED = '#f2485f';
const ORANGE = '#ff9d42';
const YELLOW = '#ffd650';
const MINT = '#62dcb0';
const SKY = '#5cb6fa';
const VIOLET = '#a981f0';
const CREAM = '#fff1df';
const CHOC = '#80502f';
const BISCUIT = '#dca05c';
const SWEETS = [PINK, RED, ORANGE, YELLOW, MINT, SKY, VIOLET];
/** Half the size of a plain cube of candy. */
const C = 0.4;

type Kit = {
  rng: Rng;
  /** Three colours for this structure. */
  hues: string[];
  add: (shape: Shape, x: number, y: number, z: number, h: [number, number, number], look: Look, color: string, yaw?: number) => void;
};

/** A ring of blocks, laid like bricks. */
function ring(k: Kit, x: number, y: number, r: number, z: number, layer: number, color: string, look: Look, hz = C): number {
  const n = Math.max(6, Math.round((2 * Math.PI * r) / 1.05));
  const hx = (r - C) * Math.tan(Math.PI / n);
  for (let i = 0; i < n; i++) {
    const a = ((i + (layer % 2) / 2) / n) * Math.PI * 2;
    k.add('box', x + Math.cos(a) * r, y + Math.sin(a) * r, z + hz, [Math.max(0.2, hx), C, hz], look, color, a + Math.PI / 2);
  }
  return n;
}

function topper(k: Kit, x: number, y: number, z: number, r = 0.45): void {
  if (k.rng.next() < 0.5) k.add('ball', x, y, z + r, [r, r, r], Look.Gloss, k.hues[2]);
  else k.add('gum', x, y, z + r, [r, r, r], Look.Sugar, k.hues[2]);
}

/** A round tower, with a stepped dome or battlements on top. Returns its height. */
function roundTower(k: Kit, x: number, y: number, r: number, layers: number, dome: boolean): number {
  let z = 0;
  for (let l = 0; l < layers; l++, z += 2 * C) ring(k, x, y, r, z, l, l % 3 === 2 ? CREAM : k.hues[0], l % 3 === 2 ? Look.Gloss : Look.Sugar);
  if (dome) {
    // Every course leans in by less than half a block, so each block still stands on the last.
    let q = r - 0.3;
    for (let l = layers; q > 0.8; l++, q -= 0.32, z += 2 * C) ring(k, x, y, q, z, l, k.hues[1], Look.Gloss);
    k.add('can', x, y, z + 0.2, [q + 0.6, q + 0.6, 0.2], Look.Sprinkle, CREAM);
    topper(k, x, y, z + 0.4);
    return z + 1.3;
  }
  const n = Math.max(3, Math.round(r * 2.2));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    k.add('gum', x + Math.cos(a) * r, y + Math.sin(a) * r, z + 0.36, [0.36, 0.36, 0.36], Look.Sugar, k.hues[1]);
  }
  return z + 0.8;
}

/** One course of a rectangle of blocks, w by d between the middles of its walls. */
function course(k: Kit, x: number, y: number, w: number, d: number, z: number, layer: number, look: Look, color: string, door: 'none' | 'open' | 'lintel' = 'none'): void {
  // Alternate which walls run through the corners, as bricklayers do.
  const thru = layer % 2 === 0;
  const wall = (len: number, at: (t: number) => [number, number], yaw: number, front: boolean) => {
    const n = Math.max(1, Math.round(len / 1.05));
    const h = len / n / 2;
    let lintel = 0;
    for (let i = 0; i < n; i++) {
      const t = -len / 2 + h * (2 * i + 1);
      if (front && door === 'open' && Math.abs(t) < 0.7) continue;
      if (front && door === 'lintel' && Math.abs(t) < 0.7 + 2 * h) {
        lintel = Math.max(lintel, Math.abs(t) + h);
        continue;
      }
      const [px, py] = at(t);
      k.add('box', px, py, z + C, [h, C, C], look, color, yaw);
    }
    if (lintel) k.add('box', ...at(0), z + C, [lintel, C, C], look, CHOC, yaw);
  };
  const lw = w + (thru ? 2 * C : -2 * C);
  const ld = d + (thru ? -2 * C : 2 * C);
  for (const s of [-1, 1]) {
    if (lw > 0.3) wall(lw, (t) => [x + t, y + (s * d) / 2], 0, s === 1);
    if (ld > 0.3) wall(ld, (t) => [x + (s * w) / 2, y + t], Math.PI / 2, false);
  }
}

type Maker = (k: Kit, s: number) => void;

/** Structures get more pieces with s = 1, 2, 3... Plates also make them of bigger candy. */
export const STRUCTURES: { name: string; make: Maker }[] = [
  {
    name: 'Fudge pyramid',
    make: (k, s) => {
      const n = Math.min(2 + s, 9);
      for (let l = 0; l < n; l++) {
        const m = n - l;
        for (let i = 0; i < m * m; i++) {
          const x = (i % m) - (m - 1) / 2;
          const y = Math.floor(i / m) - (m - 1) / 2;
          k.add('box', x * 0.84, y * 0.84, (2 * l + 1) * C, [C, C, C], l % 2 ? Look.Sugar : Look.Layers, k.hues[l % 3]);
        }
      }
      topper(k, 0, 0, n * 2 * C);
    },
  },
  {
    name: 'Wafer stack',
    make: (k, s) => {
      const n = Math.min(5 + s * 3, 20);
      for (let l = 0; l < n; l++) {
        for (const o of [-1, 0, 1]) {
          const turn = l % 2 === 1;
          k.add('box', turn ? o * 0.61 : 0, turn ? 0 : o * 0.61, 0.25 + l * 0.5, [0.9, 0.29, 0.25], Look.Wafer, [BISCUIT, k.hues[0], CHOC][l % 3], turn ? Math.PI / 2 : 0);
        }
      }
      topper(k, 0, 0, n * 0.5);
    },
  },
  {
    name: 'Doughnut towers',
    make: (k, s) => {
      const towers = Math.min(1 + Math.floor(s / 2), 7);
      const n = Math.min(4 + s, 16);
      for (let t = 0; t < towers; t++) {
        const a = (t / Math.max(1, towers - 1)) * Math.PI * 2;
        const [x, y] = t ? [Math.cos(a) * 2.2, Math.sin(a) * 2.2] : [0, 0];
        const m = t ? Math.max(3, n - 2 - (t % 3)) : n;
        for (let l = 0; l < m; l++) k.add('ring', x, y, 0.3 + l * 0.6, [0.82, 0.82, 0.3], Look.Sprinkle, [k.hues[0], CHOC, k.hues[1], CREAM][(l + t) % 4]);
        k.add('ball', x, y, m * 0.6 + 0.5, [0.5, 0.5, 0.5], Look.Gloss, k.hues[2]);
      }
    },
  },
  {
    name: 'Gumdrop tower',
    make: (k, s) => {
      roundTower(k, 0, 0, Math.min(1.2 + s * 0.3, 4), Math.min(3 + s, 9), s % 2 === 0);
    },
  },
  {
    name: 'Candy cane pavilion',
    make: (k, s) => {
      // Pillars on a grid, beams along the rows, planks across the beams, and up again.
      let g = Math.min(2 + Math.floor(s / 3), 4);
      const floors = Math.min(1 + Math.floor((s + 1) / 2), 5);
      const gap = 2.2;
      let z = 0;
      for (let f = 0; f < floors; f++) {
        const at = (i: number) => (i - (g - 1) / 2) * gap;
        for (let i = 0; i < g * g; i++) k.add('can', at(i % g), at(Math.floor(i / g)), z + 0.75, [0.34, 0.34, 0.75], Look.Stripe, f % 2 ? k.hues[0] : RED);
        z += 1.5;
        for (let row = 0; row < g; row++) for (let i = 0; i < g - 1; i++) k.add('box', at(i) + gap / 2, at(row), z + 0.2, [gap / 2, 0.36, 0.2], Look.Gloss, CHOC);
        z += 0.4;
        for (let row = 0; row < g - 1; row++) {
          const n = (g - 1) * 3;
          const w = ((g - 1) * gap + 0.7) / n;
          for (let i = 0; i < n; i++) k.add('box', at(0) - 0.35 + w * (i + 0.5), at(row) + gap / 2, z + 0.15, [w / 2, gap / 2, 0.15], Look.Wafer, i % 2 ? k.hues[1] : BISCUIT);
        }
        z += 0.3;
        // Tall ones step in a bay part way up; the smaller grid must land on the planks.
        if (g > 2 && f % 2 === 1) g -= 1;
      }
      for (let i = 0; i < g - 1; i++) topper(k, (i - (g - 2) / 2) * gap, 0, z);
    },
  },
  {
    name: 'Gingerbread house',
    make: (k, s) => {
      const w = Math.min(2.6 + s * 0.7, 7);
      const d = Math.min(2.6 + s * 0.5, 6);
      const tall = Math.min(3 + Math.floor(s / 2), 6);
      let z = 0;
      let l = 0;
      for (; l < tall; l++, z += 2 * C) course(k, 0, 0, w, d, z, l, Look.Sprinkle, l % 3 === 2 ? CREAM : BISCUIT, l < 2 ? 'open' : l === 2 ? 'lintel' : 'none');
      // A stepped roof: each course sits a little further in than the one below.
      let [a, b] = [w - 0.5, d - 0.5];
      for (; Math.min(a, b) > 1; l++, a -= 0.6, b -= 0.6, z += 2 * C) course(k, 0, 0, a, b, z, l, Look.Gloss, k.hues[l % 2]);
      // The ridge spans what is left of the opening.
      const n = Math.max(1, Math.round(a / 0.8));
      const step = (a + 0.6) / n;
      for (let i = 0; i < n; i++) k.add('box', -a / 2 - 0.3 + step * (i + 0.5), 0, z + 0.2, [step / 2, b / 2 + 0.4, 0.2], Look.Wafer, CHOC);
      topper(k, 0, 0, z + 0.4);
    },
  },
  {
    name: 'Birthday cake',
    make: (k, s) => {
      const tiers = Math.min(2 + Math.floor(s / 3), 4);
      let r = Math.min(1.4 + tiers * 0.7 + s * 0.12, 5);
      let z = 0;
      for (let t = 0; t < tiers; t++, r -= 1.1) {
        for (let l = 0; l < 2; l++, z += 2 * C) {
          const m = Math.ceil(r / 0.84);
          for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) {
            if (Math.hypot(i, j) * 0.84 <= r) k.add('box', i * 0.84, j * 0.84, z + C, [0.41, 0.41, C], l ? Look.Sprinkle : Look.Layers, l ? CREAM : k.hues[t % 3]);
          }
        }
        // Candles on the ledge, over the middles of blocks.
        const c = Math.floor(r / 0.84);
        for (const [i, j] of [[c, 0], [-c, 0], [0, c], [0, -c]]) if (c * 0.84 > r - 1.1 + 0.42) k.add('can', i * 0.84, j * 0.84, z + 0.5, [0.16, 0.16, 0.5], Look.Stripe, k.hues[(t + 1) % 3]);
      }
      topper(k, 0, 0, z, 0.6);
    },
  },
  {
    name: 'Peppermint temple',
    make: (k, s) => {
      const n = Math.min(6 + s, 13);
      const r = n * 0.33;
      const floors = Math.min(1 + Math.floor(s / 3), 3);
      let z = 0;
      for (let f = 0; f < floors; f++) {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          k.add('can', Math.cos(a) * r, Math.sin(a) * r, z + 0.9, [0.36, 0.36, 0.9], Look.Stripe, f % 2 ? k.hues[0] : RED);
        }
        z += 1.8;
        for (let i = 0; i < n; i++) {
          const a = ((i + 0.5) / n) * Math.PI * 2;
          const mid = r * Math.cos(Math.PI / n);
          const half = (mid - 0.42) * Math.tan(Math.PI / n);
          k.add('box', Math.cos(a) * mid, Math.sin(a) * mid, z + 0.25, [half, 0.42, 0.25], Look.Gloss, CREAM, a + Math.PI / 2);
        }
        z += 0.5;
      }
      let q = r - 0.15;
      for (let l = 0; q > 0.8; l++, q -= 0.32, z += 2 * C) ring(k, 0, 0, q, z, l, k.hues[l % 2], Look.Sugar);
      k.add('can', 0, 0, z + 0.2, [q + 0.6, q + 0.6, 0.2], Look.Gloss, YELLOW);
      topper(k, 0, 0, z + 0.4);
    },
  },
  {
    name: 'Sugar castle',
    make: (k, s) => {
      const w = Math.min(6 + s * 0.6, 11);
      const r = 1.35;
      const high = Math.min(4 + Math.floor(s / 2), 8);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) roundTower(k, (sx * w) / 2, (sy * w) / 2, r, high, s % 2 === 1);
      // Walls stop short of the towers. The front one has a gate with a beam over it.
      const len = w - 2 * (r + C) - 0.1;
      const n = Math.max(2, Math.round(len / 0.9));
      const h = len / n / 2;
      const walls = Math.max(3, high - 2);
      for (let side = 0; side < 4; side++) {
        const along = side % 2 === 0;
        const off = (side < 2 ? 1 : -1) * (w / 2);
        const put = (t: number, z: number, hx: number, hz: number, look: Look, color: string) =>
          k.add('box', along ? t : off, along ? off : t, z, [hx, C, hz], look, color, along ? 0 : Math.PI / 2);
        for (let l = 0; l < walls; l++) {
          for (let i = 0; i < n; i++) {
            const t = -len / 2 + h * (2 * i + 1);
            put(t, (2 * l + 1) * C, h, C, Look.Layers, l % 2 ? k.hues[1] : CREAM);
          }
        }
        for (let i = 0; i < n; i += 2) put(-len / 2 + h * (2 * i + 1), walls * 2 * C + 0.25, 0.3, 0.25, Look.Gloss, k.hues[2]);
      }
      if (w > 7) roundTower(k, 0, 0, Math.min(1.6 + (w - 7) * 0.3, 2.4), Math.min(high + 3, 11), true);
    },
  },
  {
    name: 'Jelly tower',
    make: (k, s) => {
      const w = Math.min(1 + Math.floor((s + 1) / 3), 4);
      const n = Math.min(3 + s, 12);
      for (let l = 0; l < n; l++) {
        const z = l * 0.9;
        for (let i = 0; i < w * w; i++) k.add('box', ((i % w) - (w - 1) / 2) * 1.02, (Math.floor(i / w) - (w - 1) / 2) * 1.02, z + 0.45, [0.5, 0.5, 0.45], Look.Jelly, k.hues[(l + (i % 2)) % 3]);
      }
      k.add('ball', 0, 0, n * 0.9 + 0.5, [0.5, 0.5, 0.5], Look.Jelly, k.hues[2]);
    },
  },
  {
    name: 'Lollipop grove',
    make: (k, s) => {
      const n = Math.min(3 + s * 2, 26);
      for (let i = 0; i < n; i++) {
        const a = i * 2.4;
        const d = 0.68 * Math.sqrt(i);
        const h = 1 + 0.22 * ((i * 7) % 5);
        k.add('can', Math.cos(a) * d, Math.sin(a) * d, h, [0.18, 0.18, h], Look.Stripe, k.hues[0]);
        k.add('ball', Math.cos(a) * d, Math.sin(a) * d, h * 2 + 0.5, [0.5, 0.5, 0.5], Look.Gloss, k.hues[i % 3]);
      }
    },
  },
  {
    name: 'Gumball rack',
    make: (k, s) => {
      const w = Math.min(2 + Math.floor(s / 2), 5);
      const n = Math.min(1 + s, 6);
      const half = w * 0.5;
      let z = 0;
      for (let l = 0; l < n; l++) {
        for (let i = 0; i < w * w; i++) k.add('ball', (i % w) - half + 0.5, Math.floor(i / w) - half + 0.5, z + 0.48, [0.48, 0.48, 0.48], Look.Gloss, SWEETS[(i * 3 + l) % SWEETS.length]);
        z += 0.96;
        // Trays: planks one way, then the other.
        for (let i = 0; i < w; i++) k.add('box', l % 2 ? i - half + 0.5 : 0, l % 2 ? 0 : i - half + 0.5, z + 0.12, l % 2 ? [0.48, half, 0.12] : [half, 0.48, 0.12], Look.Wafer, BISCUIT);
        z += 0.24;
      }
      topper(k, 0, 0, z);
    },
  },
  {
    name: 'Sweet skyscraper',
    make: (k, s) => {
      const w = 1 + Math.min(1, Math.floor(s / 5));
      const n = Math.min(2 + s, 11);
      const half = w * 0.95;
      let z = 0;
      for (let l = 0; l < n; l++) {
        for (let i = 0; i < (w + 1) ** 2; i++) k.add('box', ((i % (w + 1)) - w / 2) * 1.2, (Math.floor(i / (w + 1)) - w / 2) * 1.2, z + 0.5, [0.36, 0.36, 0.5], Look.Gloss, k.hues[l % 2]);
        z += 1;
        for (let i = 0; i < w * 2; i++) k.add('box', 0, -half + 0.475 + i * 0.95, z + 0.13, [half + 0.12, 0.46, 0.13], Look.Layers, CREAM);
        z += 0.26;
      }
      topper(k, 0, 0, z);
    },
  },
  {
    name: 'Macaron towers',
    make: (k, s) => {
      // Shell, filling, shell, on a square of towers that are taller in the middle.
      const g = Math.min(1 + Math.floor(s / 3), 4);
      const n = Math.min(3 + s, 11);
      for (let t = 0; t < g * g; t++) {
        const [i, j] = [(t % g) - (g - 1) / 2, Math.floor(t / g) - (g - 1) / 2];
        const m = Math.max(2, n - Math.round(Math.hypot(i, j) * 1.5));
        for (let l = 0; l < m; l++) {
          const color = k.hues[(l + t) % 3];
          k.add('can', i * 1.8, j * 1.8, l + 0.2, [0.8, 0.8, 0.2], Look.Sugar, color);
          k.add('can', i * 1.8, j * 1.8, l + 0.5, [0.7, 0.7, 0.1], Look.Gloss, CREAM);
          k.add('can', i * 1.8, j * 1.8, l + 0.8, [0.8, 0.8, 0.2], Look.Sugar, color);
        }
        topper(k, i * 1.8, j * 1.8, m);
      }
    },
  },
  {
    name: 'Cupcake pyramid',
    make: (k, s) => {
      let z = 0;
      for (let g = Math.min(1 + s, 6); g > 0; g--) {
        const at = (i: number) => i - (g - 1) / 2;
        for (let i = 0; i < g * g; i++) {
          k.add('can', at(i % g), at(Math.floor(i / g)), z + 0.3, [0.36, 0.36, 0.3], Look.Wafer, BISCUIT);
          k.add('gum', at(i % g), at(Math.floor(i / g)), z + 0.88, [0.46, 0.46, 0.28], Look.Sprinkle, k.hues[(i + g) % 3]);
        }
        z += 1.16;
        // A tray for the next tier, which stands over the gaps in this one.
        if (g > 1) for (let i = 0; i < g; i++) k.add('box', 0, at(i), z + 0.12, [g / 2, 0.48, 0.12], Look.Gloss, CREAM);
        z += 0.24;
      }
    },
  },
  {
    name: 'Toffee henge',
    make: (k, s) => {
      // Rings of standing slabs joined by lintels, round a taller gate.
      const slabs = (n: number, tall: number, color: string) => {
        const r = n * 0.33;
        const mid = r * Math.cos(Math.PI / n);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          k.add('box', Math.cos(a) * r, Math.sin(a) * r, tall, [0.4, 0.3, tall], Look.Sugar, color, a + Math.PI / 2);
          const b = ((i + 0.5) / n) * Math.PI * 2;
          k.add('box', Math.cos(b) * mid, Math.sin(b) * mid, tall * 2 + 0.25, [(mid - 0.4) * Math.tan(Math.PI / n), 0.4, 0.25], Look.Gloss, CHOC, b + Math.PI / 2);
        }
      };
      const n = Math.min(7 + s, 13);
      slabs(n, 1.1, BISCUIT);
      if (s > 4) slabs(n + 6, 0.8, k.hues[0]);
      if (s > 9) slabs(n + 12, 0.6, k.hues[1]);
      for (const x of [-0.75, 0.75]) k.add('box', x, 0, 1.5, [0.3, 0.45, 1.5], Look.Layers, k.hues[1]);
      k.add('box', 0, 0, 3.25, [1.15, 0.45, 0.25], Look.Gloss, CHOC);
      topper(k, 0, 0, 3.5);
    },
  },
  {
    name: 'Liquorice spiral',
    make: (k, s) => {
      // Columns along a spiral, tallest at its heart. Push one and the rest follow.
      const n = Math.min(8 + s * 3, 38);
      let a = 0;
      for (let i = 0; i < n; i++) {
        const r = 1.6 + a * 0.22;
        const m = Math.max(1, Math.round((Math.min(4 + s * 0.5, 9) * (n - i)) / n));
        for (let l = 0; l < m; l++) k.add('box', Math.cos(a) * r, Math.sin(a) * r, (2 * l + 1) * C, [0.3, 0.35, C], l === m - 1 ? Look.Sprinkle : Look.Layers, l === m - 1 ? k.hues[i % 3] : i % 2 ? CHOC : k.hues[0], a + Math.PI / 2);
        a += 0.9 / r;
      }
    },
  },
  {
    name: 'Sugar colosseum',
    make: (k, s) => {
      const r = Math.min(2.6 + s * 0.3, 5.5);
      const high = Math.min(3 + Math.floor(s / 2), 8);
      const rings = r > 4 ? 3 : 2;
      for (let q = 0; q < rings; q++) {
        const layers = Math.max(1, Math.round((high * (rings - q)) / rings));
        for (let l = 0; l < layers; l++) ring(k, 0, 0, r - q * 1.1, l * 2 * C, l, l % 2 ? CREAM : k.hues[q], l % 2 ? Look.Gloss : Look.Sugar);
      }
      const n = Math.round(r * 3);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        k.add('gum', Math.cos(a) * r, Math.sin(a) * r, high * 2 * C + 0.36, [0.36, 0.36, 0.36], Look.Sugar, YELLOW);
      }
    },
  },
  {
    name: 'Snowman family',
    make: (k, s) => {
      const n = Math.min(1 + s, 18);
      for (let i = 0; i < n; i++) {
        const [x, y] = [Math.cos(i * 2.4) * 1.65 * Math.sqrt(i), Math.sin(i * 2.4) * 1.65 * Math.sqrt(i)];
        let z = 0;
        for (const r of [0.8, 0.58, 0.4]) {
          k.add('ball', x, y, z + r, [r, r, r], Look.Sugar, r === 0.58 ? '#ffffff' : CREAM);
          z += 2 * r;
        }
        k.add('can', x, y, z + 0.06, [0.42, 0.42, 0.06], Look.Gloss, k.hues[i % 3]);
        k.add('can', x, y, z + 0.34, [0.27, 0.27, 0.22], Look.Gloss, k.hues[i % 3]);
      }
    },
  },
  {
    name: 'Marshmallow igloo',
    make: (k, s) => {
      let z = 0;
      let l = 0;
      let q = Math.min(1.5 + s * 0.3, 5);
      for (; l < 2; l++, z += 0.5) ring(k, 0, 0, q, z, l, CREAM, Look.Sugar, 0.25);
      for (q -= 0.3; q > 0.8; l++, q -= 0.32, z += 0.5) ring(k, 0, 0, q, z, l, l % 3 === 2 ? k.hues[0] : CREAM, Look.Sugar, 0.25);
      k.add('can', 0, 0, z + 0.2, [q + 0.6, q + 0.6, 0.2], Look.Gloss, k.hues[1]);
      topper(k, 0, 0, z + 0.4);
    },
  },
  {
    name: 'Candy rockets',
    make: (k, s) => {
      const rockets = Math.min(1 + Math.floor(s / 2), 7);
      const n = Math.min(3 + Math.floor(s / 2), 9);
      for (let t = 0; t < rockets; t++) {
        const a = (t / Math.max(1, rockets - 1)) * Math.PI * 2;
        const [x, y] = t ? [Math.cos(a) * 3.4, Math.sin(a) * 3.4] : [0, 0];
        const m = t ? Math.max(2, n - 1 - (t % 2)) : n;
        for (let i = 0; i < 4; i++) {
          const f = (i / 4) * Math.PI * 2 + Math.PI / 4;
          k.add('box', x + Math.cos(f) * 1.22, y + Math.sin(f) * 1.22, 0.7, [0.32, 0.12, 0.7], Look.Gloss, k.hues[2], f);
        }
        let z = 0;
        for (let l = 0; l < m; l++, z += 0.9) k.add('can', x, y, z + 0.45, [0.88, 0.88, 0.45], l % 2 ? Look.Stripe : Look.Gloss, l % 2 ? k.hues[0] : CREAM);
        for (const r of [0.7, 0.48]) {
          k.add('can', x, y, z + 0.25, [r, r, 0.25], Look.Gloss, k.hues[1]);
          z += 0.5;
        }
        k.add('gum', x, y, z + 0.36, [0.36, 0.36, 0.36], Look.Gloss, k.hues[2]);
      }
    },
  },
  {
    name: 'Skittle alley',
    make: (k, s) => {
      const rows = Math.min(2 + s, 10);
      const back = ((rows - 1) * 0.85) / 2;
      for (let j = 0; j < rows; j++) for (let i = 0; i <= j; i++) {
        const [x, y] = [(i - j / 2) * 0.98, back - j * 0.85];
        k.add('can', x, y, 0.5, [0.32, 0.32, 0.5], Look.Gloss, CREAM);
        k.add('can', x, y, 1.2, [0.2, 0.2, 0.2], Look.Gloss, RED);
        k.add('ball', x, y, 1.67, [0.27, 0.27, 0.27], Look.Gloss, k.hues[(i + j) % 3]);
      }
      // The ball, waiting in front of the first pin.
      k.add('ball', 0, back + 1.6, 0.85, [0.85, 0.85, 0.85], Look.Gloss, k.hues[0]);
    },
  },
  {
    name: 'Toffee aqueduct',
    make: (k, s) => {
      const gap = 2.2;
      const tall = Math.min(2 + Math.floor(s / 3), 4);
      const tiers = Math.min(1 + Math.floor((s + 1) / 3), 4);
      let n = Math.min(3 + Math.floor(s / 2), 9);
      let z = 0;
      for (let t = 0; t < tiers && n > 1; t++, n -= 2) {
        const at = (i: number) => (i - (n - 1) / 2) * gap;
        for (let l = 0; l < tall; l++, z += 2 * C) for (let i = 0; i < n; i++) k.add('box', at(i), 0, z + C, [C, 0.7, C], Look.Sugar, l % 2 ? k.hues[t % 3] : BISCUIT);
        for (let i = 0; i < n - 1; i++) k.add('box', at(i) + gap / 2, 0, z + 0.2, [gap / 2, 0.75, 0.2], Look.Gloss, CHOC);
        z += 0.4;
      }
      topper(k, 0, 0, z);
    },
  },
  {
    name: 'Peppermint lighthouse',
    make: (k, s) => {
      const n = Math.min(4 + s, 13);
      let q = 1.15 + n * 0.09;
      let z = 0;
      for (let l = 0; l < n; l++, z += 2 * C, q -= 0.09) ring(k, 0, 0, q, z, l, Math.floor(l / 2) % 2 ? CREAM : RED, Look.Gloss);
      // The lamp stands on a gallery, under a little roof.
      k.add('can', 0, 0, z + 0.15, [q + 0.5, q + 0.5, 0.15], Look.Wafer, CHOC);
      z += 0.3;
      k.add('ball', 0, 0, z + 0.45, [0.45, 0.45, 0.45], Look.Jelly, YELLOW);
      for (let i = 0; i < 4; i++) k.add('can', Math.cos((i * Math.PI) / 2) * 0.8, Math.sin((i * Math.PI) / 2) * 0.8, z + 0.5, [0.14, 0.14, 0.5], Look.Stripe, RED);
      k.add('can', 0, 0, z + 1.15, [1, 1, 0.15], Look.Gloss, k.hues[0]);
      topper(k, 0, 0, z + 1.3);
    },
  },
  {
    name: 'Praline pagoda',
    make: (k, s) => {
      const floors = Math.min(1 + Math.floor((s + 1) / 2), 5);
      let w = 1.4 + floors;
      let z = 0;
      for (let f = 0; f < floors; f++, w -= 1) {
        const tall = s > 8 ? 3 : 2;
        for (let l = 0; l < tall; l++, z += 2 * C) course(k, 0, 0, w, w, z, l, Look.Sugar, l ? CREAM : k.hues[0]);
        // Eaves: planks that reach past the walls, turned the other way on each floor.
        const long = (w / 2 + C) / 0.9;
        const n = Math.max(2, Math.round((w + 2 * C) / 0.95));
        const h = (w / 2 + C) / n;
        for (let i = 0; i < n; i++) {
          const t = -w / 2 - C + h * (2 * i + 1);
          k.add('box', f % 2 ? t : 0, f % 2 ? 0 : t, z + 0.15, [long, h, 0.15], Look.Gloss, k.hues[1], f % 2 ? Math.PI / 2 : 0);
        }
        z += 0.3;
      }
      topper(k, 0, 0, z);
    },
  },
  {
    name: 'Twisted tower',
    make: (k, s) => {
      const w = Math.min(2 + Math.floor(s / 4), 5);
      const n = Math.min(6 + s * 2, 24);
      for (let l = 0; l < n; l++) {
        const a = (l % 2) * (Math.PI / 2) + l * 0.12;
        for (let i = 0; i < w; i++) {
          const o = (i - (w - 1) / 2) * 0.94;
          k.add('box', -Math.sin(a) * o, Math.cos(a) * o, 0.25 + l * 0.5, [w * 0.47, 0.44, 0.25], l % 2 ? Look.Wafer : Look.Gloss, k.hues[l % 3], a);
        }
      }
      topper(k, 0, 0, n * 0.5);
    },
  },
  {
    name: 'Sugar crown',
    make: (k, s) => {
      // Columns side by side in a circle, rising to points.
      const n = 4 * Math.min(2 + Math.floor((s + 1) / 2), 8);
      const base = Math.min(1 + Math.floor(s / 2), 5);
      const r = (n * 1.05) / (2 * Math.PI);
      const hx = (r - C) * Math.tan(Math.PI / n);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const [x, y] = [Math.cos(a) * r, Math.sin(a) * r];
        const m = base + [0, 1, 3, 1][i % 4];
        for (let l = 0; l < m; l++) k.add('box', x, y, (2 * l + 1) * C, [hx, C, C], l === 0 ? Look.Sprinkle : Look.Gloss, l === 0 ? k.hues[0] : YELLOW, a + Math.PI / 2);
        if (i % 4 === 2) k.add('ball', x, y, m * 2 * C + 0.4, [0.4, 0.4, 0.4], Look.Jelly, k.hues[1 + ((i >> 2) % 2)]);
      }
    },
  },
  {
    name: 'Chocolate chess set',
    make: (k, s) => {
      const g = Math.min(2 + Math.floor(s / 2), 8);
      for (let i = 0; i < g * g; i++) {
        const [cx, cy] = [i % g, Math.floor(i / g)];
        const [x, y] = [(cx - (g - 1) / 2) * 1.35, (cy - (g - 1) / 2) * 1.35];
        const color = cy < g / 2 ? CHOC : CREAM;
        const part = (r: number, z: number, h: number, look = Look.Gloss, c = color) => k.add('can', x, y, z + h, [r, r, h], look, c);
        part(0.5, 0, 0.18, Look.Layers);
        if (cy > 0 && cy < g - 1) {
          // Pawns in the middle rows, and the big pieces along the back ones.
          part(0.26, 0.36, 0.35);
          k.add('ball', x, y, 1.4, [0.34, 0.34, 0.34], Look.Gloss, color);
        } else if (cx % 3 === 0) {
          part(0.36, 0.36, 0.6);
          part(0.5, 1.56, 0.2, Look.Sugar);
        } else {
          part(0.3, 0.36, 0.85);
          part(0.44, 2.06, 0.1, Look.Gloss, YELLOW);
          k.add('gum', x, y, 2.6, [0.34, 0.34, 0.34], Look.Sugar, k.hues[cx % 3]);
        }
      }
    },
  },
  {
    name: 'Biscuit maze',
    make: (k, s) => {
      // Walls inside walls, each with a doorway. At these widths the blocks beside every
      // doorway land on one another.
      const walls = Math.min(1 + Math.floor((s + 1) / 3), 4);
      const tall = Math.min(3 + Math.floor(s / 4), 6);
      for (let i = 0; i < walls; i++) {
        const w = 3.4 + i * 3;
        const high = Math.max(3, tall - i);
        for (let l = 0; l < high; l++) course(k, 0, 0, w, w, l * 2 * C, l, l % 2 ? Look.Sprinkle : Look.Wafer, l % 2 ? k.hues[i % 3] : BISCUIT, l < 2 ? 'open' : l === 2 ? 'lintel' : 'none');
      }
      k.add('can', 0, 0, 0.75, [0.5, 0.5, 0.75], Look.Stripe, RED);
      topper(k, 0, 0, 1.5);
    },
  },
];

/** Each plate belongs to a world with its own colours, physics, layout and structures. */
export interface World {
  name: string;
  hint: string;
  gravity: number;
  friction: number;
  /** How springy everything is, 0 to 1. */
  bounce: number;
  /** What goes round the structures. */
  around: 'nothing' | 'dominoes' | 'walls' | 'canes';
  structures: string[];
  /** Plate, its trim, the tablecloth and the inside of the hole. */
  plate: string;
  trim: string;
  cloth: string;
  hole: string;
}

export const WORLDS: World[] = [
  {
    name: 'Candy Party', hint: 'Eat small sweets to grow', gravity: 40, friction: 0.5, bounce: 0.1, around: 'nothing',
    structures: ['Fudge pyramid', 'Doughnut towers', 'Wafer stack', 'Macaron towers'], plate: '#fff7ef', trim: '#fab8d1', cloth: '#ffc4dc', hole: '#e04d8f',
  },
  {
    name: 'Domino Dash', hint: 'Pop the glowing sweet to start the dominoes', gravity: 40, friction: 0.4, bounce: 0.05, around: 'dominoes',
    structures: ['Wafer stack', 'Fudge pyramid', 'Gumdrop tower', 'Liquorice spiral'], plate: '#fff3c9', trim: '#ffb03a', cloth: '#ff9f6b', hole: '#e8642c',
  },
  {
    name: 'Jelly Jungle', hint: 'Everything bounces', gravity: 40, friction: 0.45, bounce: 0.72, around: 'nothing',
    structures: ['Jelly tower', 'Lollipop grove', 'Gumdrop tower', 'Twisted tower'], plate: '#e6f9d2', trim: '#7ccf6a', cloth: '#54b98a', hole: '#1f9a62',
  },
  {
    name: 'Frosty Parlour', hint: 'Slippery! One push goes a long way', gravity: 40, friction: 0.06, bounce: 0.15, around: 'nothing',
    structures: ['Candy cane pavilion', 'Doughnut towers', 'Peppermint temple', 'Snowman family'], plate: '#eefaff', trim: '#8fd6f5', cloth: '#7fb9ec', hole: '#2f7fd6',
  },
  {
    name: 'Sugar City', hint: 'Bring down the skyline', gravity: 40, friction: 0.5, bounce: 0.08, around: 'nothing',
    structures: ['Sweet skyscraper', 'Gumball rack', 'Gingerbread house', 'Praline pagoda'], plate: '#e9e4f5', trim: '#ffd650', cloth: '#6e6aa8', hole: '#4c3fb0',
  },
  {
    name: 'Moon Cake', hint: 'Low gravity: watch it float', gravity: 16, friction: 0.4, bounce: 0.35, around: 'nothing',
    structures: ['Birthday cake', 'Lollipop grove', 'Jelly tower', 'Candy rockets'], plate: '#d9d3f7', trim: '#a981f0', cloth: '#322a5e', hole: '#7b3fd0',
  },
  {
    name: 'Castle Siege', hint: 'Break through the walls', gravity: 40, friction: 0.5, bounce: 0.05, around: 'walls',
    structures: ['Sugar castle', 'Gumdrop tower', 'Peppermint temple', 'Sugar colosseum'], plate: '#fdeadb', trim: '#e0705f', cloth: '#b5495b', hole: '#a32246',
  },
  {
    name: 'Bakery Street', hint: 'Topple the cake stands', gravity: 40, friction: 0.5, bounce: 0.08, around: 'nothing',
    structures: ['Cupcake pyramid', 'Macaron towers', 'Birthday cake', 'Gingerbread house'], plate: '#fffaf0', trim: '#f2a0a0', cloth: '#a8dccf', hole: '#d9647a',
  },
  {
    name: 'Skittle Alley', hint: 'Send the pins flying', gravity: 40, friction: 0.2, bounce: 0.3, around: 'nothing',
    structures: ['Skittle alley', 'Gumball rack', 'Chocolate chess set', 'Doughnut towers'], plate: '#f7dfb8', trim: '#f2485f', cloth: '#8a5a44', hole: '#c2283f',
  },
  {
    name: 'Cocoa Canyon', hint: 'Knock the legs from under the arches', gravity: 40, friction: 0.55, bounce: 0.04, around: 'nothing',
    structures: ['Toffee aqueduct', 'Toffee henge', 'Candy cane pavilion', 'Fudge pyramid'], plate: '#f6dfc4', trim: '#b06a3b', cloth: '#d98e5a', hole: '#7a3f1d',
  },
  {
    name: 'Rocket Range', hint: 'Light gravity, tall rockets', gravity: 24, friction: 0.4, bounce: 0.2, around: 'nothing',
    structures: ['Candy rockets', 'Peppermint lighthouse', 'Sweet skyscraper', 'Twisted tower'], plate: '#dfe6f2', trim: '#ff9d42', cloth: '#2b3a67', hole: '#e0562c',
  },
  {
    name: 'Snow Day', hint: 'Icy underfoot. Mind the snowmen', gravity: 34, friction: 0.05, bounce: 0.1, around: 'nothing',
    structures: ['Marshmallow igloo', 'Snowman family', 'Peppermint lighthouse', 'Sugar crown'], plate: '#ffffff', trim: '#a9d4f2', cloth: '#c3dff5', hole: '#3f8fc9',
  },
  {
    name: 'Carnival', hint: 'Roll up, and roll through the fence', gravity: 40, friction: 0.45, bounce: 0.25, around: 'canes',
    structures: ['Twisted tower', 'Lollipop grove', 'Candy cane pavilion', 'Skittle alley'], plate: '#fff4d6', trim: '#f2485f', cloth: '#5cc4c0', hole: '#d63a6a',
  },
  {
    name: 'Biscuit Maze', hint: 'Eat your way in through the walls', gravity: 40, friction: 0.5, bounce: 0.05, around: 'walls',
    structures: ['Biscuit maze', 'Wafer stack', 'Sugar colosseum', 'Liquorice spiral'], plate: '#f3e6cc', trim: '#c98f4e', cloth: '#8fae6b', hole: '#6a7f35',
  },
  {
    name: 'Pagoda Garden', hint: 'Take out a corner and watch it bow', gravity: 40, friction: 0.45, bounce: 0.1, around: 'nothing',
    structures: ['Praline pagoda', 'Toffee henge', 'Lollipop grove', 'Peppermint temple'], plate: '#fbeee6', trim: '#e0705f', cloth: '#9cc7a4', hole: '#b8433a',
  },
  {
    name: 'Bouncy Castle', hint: 'The bounciest plate there is', gravity: 36, friction: 0.5, bounce: 0.82, around: 'nothing',
    structures: ['Jelly tower', 'Sugar castle', 'Gumball rack', 'Sugar crown'], plate: '#fde6ff', trim: '#ff7ab5', cloth: '#7fd0ff', hole: '#c74bd1',
  },
  {
    name: 'Jawbreaker Giant', hint: 'Heavy gravity: it all comes down hard', gravity: 68, friction: 0.55, bounce: 0.03, around: 'nothing',
    structures: ['Gumdrop tower', 'Toffee aqueduct', 'Cupcake pyramid', 'Sugar colosseum'], plate: '#f0dcd0', trim: '#d9743f', cloth: '#8c3b3b', hole: '#5e1f2b',
  },
  {
    name: 'Royal Court', hint: 'Checkmate the chocolate king', gravity: 40, friction: 0.45, bounce: 0.08, around: 'nothing',
    structures: ['Chocolate chess set', 'Sugar crown', 'Sugar castle', 'Praline pagoda'], plate: '#f6efda', trim: '#d9a92e', cloth: '#6b4a9c', hole: '#4a2a7d',
  },
  {
    name: 'Lighthouse Bay', hint: 'Slick with spray. Fell the lighthouses', gravity: 40, friction: 0.14, bounce: 0.12, around: 'canes',
    structures: ['Peppermint lighthouse', 'Snowman family', 'Toffee aqueduct', 'Marshmallow igloo'], plate: '#f8ecd0', trim: '#5cb6fa', cloth: '#2f8fa8', hole: '#176b8a',
  },
  {
    name: 'Midnight Market', hint: 'Dominoes after dark', gravity: 40, friction: 0.4, bounce: 0.08, around: 'dominoes',
    structures: ['Liquorice spiral', 'Macaron towers', 'Biscuit maze', 'Candy rockets'], plate: '#cfc8e8', trim: '#ff9d42', cloth: '#1f2547', hole: '#ff6a3d',
  },
  {
    name: 'Sugar Olympus', hint: 'Bring down the home of the gods', gravity: 40, friction: 0.5, bounce: 0.06, around: 'walls',
    structures: ['Sugar colosseum', 'Peppermint temple', 'Toffee henge', 'Birthday cake'], plate: '#fdf8ec', trim: '#ffd650', cloth: '#8fb8e8', hole: '#c9962a',
  },
];
export const worldFor = (stage: number): World => WORLDS[(stage - 1) % WORLDS.length];

/** Pieces aimed for on a plate. */
export const budgetFor = (stage: number): number => Math.min(MAX_PIECES, 90 + stage * 26);
/** How much bigger than ordinary candy the biggest candy on a plate is. */
export const scaleFor = (stage: number): number => Math.min(4, 1.7 + (stage - 1) * 0.3);

const reachOf = (p: Piece[]): number => Math.max(...p.map((b) => Math.hypot(b.x, b.y) + Math.hypot(b.hx, b.hy)));
const topOf = (p: Piece[]): number => Math.max(...p.map((b) => b.z + b.hz));

function raise(make: Maker, s: number, scale: number, rng: Rng, hues: string[]): Piece[] {
  const out: Piece[] = [];
  const k = scale;
  make({ rng, hues, add: (shape, x, y, z, [hx, hy, hz], look, color, yaw = 0) => out.push({ shape, x: x * k, y: y * k, z: z * k, hx: hx * k, hy: hy * k, hz: hz * k, yaw, look, color }) }, s);
  return out;
}

/** The version of a structure with the most pieces that keeps to `share` and the limits on size. */
function fit(name: string, share: number, scale: number, rng: Rng): Piece[] {
  const { make } = STRUCTURES.find((s) => s.name === name)!;
  const hues = rng.shuffle([...SWEETS]).slice(0, 3);
  let best = raise(make, 1, scale, rng, hues);
  const over = topOf(best) / MAX_HEIGHT;
  if (over > 1) best = raise(make, 1, (scale /= over * 1.001), rng, hues);
  for (let s = 2; s <= 16; s++) {
    const next = raise(make, s, scale, rng, hues);
    if (next.length > share || topOf(next) > MAX_HEIGHT || reachOf(next) > MAX_REACH) break;
    best = next;
  }
  return best;
}

/** Build plate number `stage` (from 1). The same number always gives the same plate. */
export function buildPlate(stage: number): Plate {
  const rng = new Rng(Math.imul(stage, 7919) + 11);
  const world = worldFor(stage);
  const budget = budgetFor(stage);
  const big = scaleFor(stage);
  const loose = Math.min(30, 16 + stage);
  const pieces: Piece[] = [];
  const spots: { x: number; y: number; r: number }[] = [];
  const spare = () => budget - loose - pieces.length;
  /** Stand it on the nearest free spot to the middle. */
  const place = (group: Piece[], gap: number) => {
    const r = reachOf(group);
    const from = rng.next() * Math.PI * 2;
    for (let d = 0; ; d += 0.4) {
      for (let i = 0; i < 16; i++) {
        const a = from + (i / 16) * Math.PI * 2;
        const [x, y] = [Math.cos(a) * d, Math.sin(a) * d];
        if (spots.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r + gap)) continue;
        spots.push({ x, y, r });
        for (const p of group) pieces.push({ ...p, x: p.x + x, y: p.y + y });
        return;
      }
    }
  };
  const edge = () => Math.max(...spots.map((o) => Math.hypot(o.x, o.y) + o.r));

  // The centrepiece is made of the biggest candy, too big to swallow until the hole has grown.
  // Each time a world comes round again it has a different one.
  const main = world.structures[Math.floor((stage - 1) / WORLDS.length) % world.structures.length];
  place(fit(main, budget * 0.35, big, rng), 0);
  if (world.around === 'walls') {
    const r = edge() + 1.8;
    const kit: Kit = { rng, hues: SWEETS, add: (shape, x, y, z, [hx, hy, hz], look, color, yaw = 0) => pieces.push({ shape, x, y, z, hx, hy, hz, yaw, look, color }) };
    for (let l = 0; l < 3 && spare() > budget * 0.3; l++) ring(kit, 0, 0, r, l * 0.8, l, l === 1 ? CREAM : RED, l === 1 ? Look.Gloss : Look.Sugar);
    spots[0].r = r + 0.6;
  }
  if (world.around === 'canes') {
    // A fence of tall candy canes, each with a ball on top.
    const r = edge() + 1.4;
    const n = Math.min(Math.floor((2 * Math.PI * r) / 1.2), Math.floor(budget * 0.12));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const [x, y] = [Math.cos(a) * r, Math.sin(a) * r];
      pieces.push({ shape: 'can', x, y, z: 1.1, hx: 0.24, hy: 0.24, hz: 1.1, yaw: 0, look: Look.Stripe, color: RED });
      pieces.push({ shape: 'ball', x, y, z: 2.6, hx: 0.4, hy: 0.4, hz: 0.4, yaw: 0, look: Look.Gloss, color: SWEETS[i % SWEETS.length] });
    }
    spots[0].r = r + 0.5;
  }
  // Round it, structures of small, middling and big candy.
  const sizes = [1, Math.sqrt(big), 1, (1 + big) / 2];
  const keep = world.around === 'dominoes' ? budget * 0.3 : 0;
  for (let i = 0; spare() - keep > 12; i++) {
    const left = spare() - keep;
    const share = Math.max(18, left * (0.3 + rng.next() * 0.3));
    let group = fit(world.structures[(i + 1) % world.structures.length], share, sizes[i % sizes.length], rng);
    // Some are big even at their smallest. A wafer stack always fits in.
    if (group.length > left) group = fit('Wafer stack', share, sizes[i % sizes.length], rng);
    if (group.length > left) break;
    place(group, 1);
  }

  const treat = (power: Power, x: number, y: number) => {
    const color = power === 'boom' ? RED : YELLOW;
    pieces.push({ shape: 'ball', x, y, z: 0.5, hx: 0.5, hy: 0.5, hz: 0.5, yaw: 0, look: Look.Special, color, power });
    spots.push({ x, y, r: 0.6 });
  };
  if (world.around === 'dominoes') {
    // Rings of dominoes, each with a gap for a popping sweet that sets them off both ways.
    const step = 1.05;
    for (let ringNo = 0; ringNo < 3 && spare() > 20; ringNo++) {
      const r = edge() + 1.3;
      const n = Math.min(Math.floor((2 * Math.PI * r) / step), spare());
      const full = n === Math.floor((2 * Math.PI * r) / step);
      const turn = full ? (Math.PI * 2) / n : step / r;
      for (let i = 1; i < n; i++) {
        const a = Math.PI / 2 + i * turn;
        pieces.push({ shape: 'box', x: Math.cos(a) * r, y: Math.sin(a) * r, z: 1, hx: 0.5, hy: 0.13, hz: 1, yaw: a, look: i % 2 ? Look.Gloss : Look.Sugar, color: SWEETS[i % SWEETS.length] });
      }
      treat('boom', 0, r);
      spots.push({ x: 0, y: 0, r: r + 0.7 });
    }
  }

  // Loose sweets to start on, all round the structures, and treats with powers.
  const far = edge() + 1.8;
  const radius = far + 1.6;
  const scatter = (r: number, drop: (x: number, y: number) => void) => {
    for (let t = 0; t < 60; t++) {
      const a = rng.next() * Math.PI * 2;
      const d = Math.sqrt(rng.next()) * far;
      const [x, y] = [Math.cos(a) * d, Math.sin(a) * d];
      // Keep clear of where the hole starts, too.
      if (Math.hypot(x, y - radius + 1.3) < START + r + 0.2) continue;
      if (spots.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r + 0.35)) continue;
      drop(x, y);
      return;
    }
  };
  const powers = rng.shuffle<Power>(['boom', 'giant']).slice(0, stage < 2 ? 1 : 2);
  for (const power of powers) scatter(0.6, (x, y) => treat(power, x, y));
  for (let i = 0; i < loose && pieces.length < MAX_PIECES; i++) {
    const h = (0.3 + rng.next() * 0.15) * (i % 3 === 2 ? 1 + rng.next() * (big - 1) : 1);
    const shape = rng.pick<Shape>(['gum', 'gum', 'ball', 'box', 'ring']);
    const flat = shape === 'ring' ? h * 0.45 : h;
    const look = world.bounce > 0.5 ? Look.Jelly : shape === 'gum' || shape === 'box' ? Look.Sugar : shape === 'ring' ? Look.Sprinkle : Look.Gloss;
    const color = rng.pick(SWEETS);
    const yaw = rng.next() * 3;
    // A cube's corners stick out further than its sides.
    const room = shape === 'box' ? h * Math.SQRT2 : h;
    scatter(room, (x, y) => {
      spots.push({ x, y, r: room });
      pieces.push({ shape, x, y, z: flat, hx: h, hy: h, hz: flat, yaw, look, color });
    });
  }
  return { pieces, radius, height: topOf(pieces), name: main, world };
}
