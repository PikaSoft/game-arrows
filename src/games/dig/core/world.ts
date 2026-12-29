/**
 * The ground. What a tile was before anyone dug it is worked out from the seed and its
 * position alone, so a saved mine only has to remember which tiles have been dug.
 */
export const W = 32;
export const H = 600;
/** Metres per row, for the depth meter. */
export const ROW_M = 5;
/** Highest the digger can fly above the ground, in tiles. */
export const SKY = 10;

/**
 * Which rules lay out the ground. Raise it when `tileAt` changes and keep the old layout
 * for mines saved under the old number, or their ore would move about.
 */
export const WORLD_VERSION = 1;

/** Tile kinds. Ores follow on from ORE: ORE + n is ORES[n]. */
export const EMPTY = 0;
export const EARTH = 1;
export const ROCK = 2;
export const LAVA = 3;
export const GAS = 4;
export const RELIC = 5;
/** The sides, the floor and the slabs the buildings stand on. Nothing gets through. */
export const BEDROCK = 6;
export const ORE = 10;

export interface Ore {
  name: string;
  value: number;
  /** First and last row it's found in; it's most common half way between. */
  from: number;
  to: number;
  color: string;
}

export const ORES: readonly Ore[] = [
  { name: 'Coal', value: 25, from: 1, to: 130, color: '#2b2a2e' },
  { name: 'Copper', value: 40, from: 3, to: 190, color: '#d9793f' },
  { name: 'Iron', value: 70, from: 25, to: 260, color: '#b9c0c9' },
  { name: 'Silver', value: 130, from: 60, to: 330, color: '#eef3f8' },
  { name: 'Gold', value: 260, from: 110, to: 400, color: '#ffcf33' },
  { name: 'Amethyst', value: 500, from: 170, to: 460, color: '#b678f0' },
  { name: 'Emerald', value: 950, from: 240, to: 520, color: '#35cf7c' },
  { name: 'Ruby', value: 1800, from: 320, to: 599, color: '#ff4d5e' },
  { name: 'Diamond', value: 3400, from: 400, to: 660, color: '#9fecff' },
  { name: 'Starstone', value: 7000, from: 490, to: 720, color: '#ffe9a8' },
];

export type BuildingId = 'supply' | 'buyer' | 'pump' | 'workshop';
export interface Building {
  id: BuildingId;
  name: string;
  /** First column and width. Its slab covers the same columns of the top row. */
  x: number;
  w: number;
}
export const BUILDINGS: readonly Building[] = [
  { id: 'supply', name: 'Supply shop', x: 4, w: 3 },
  { id: 'buyer', name: 'Ore buyer', x: 10, w: 3 },
  { id: 'pump', name: 'Fuel pump', x: 15, w: 3 },
  { id: 'workshop', name: 'Workshop', x: 21, w: 3 },
];
/** Where a new digger starts and a towed one comes back: on the pump's slab. */
export const START_X = 16.5;

/** A repeatable number in [0, 1) for a tile. */
export function hash(seed: number, x: number, y: number, salt: number): number {
  let h = (seed ^ Math.imul(x + 1, 0x9e3779b1) ^ Math.imul(y + 1, 0x85ebca77) ^ Math.imul(salt + 1, 0xc2b2ae3d)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

export const relicColumn = (seed: number): number => 8 + Math.floor(hash(seed, 0, 0, 9) * 16);

/** Share of a row rising from `a` at row `from` to `b` at the bottom; none above `from`. */
const share = (y: number, from: number, a: number, b: number) => (y < from ? 0 : a + ((b - a) * (y - from)) / (H - from));

function pickOre(y: number, r: number): number {
  let total = 0;
  const weight = (o: Ore) => (y < o.from || y > o.to ? 0 : 0.15 + 1 - Math.abs((2 * (y - o.from)) / (o.to - o.from) - 1));
  for (const o of ORES) total += weight(o);
  let left = r * total;
  let last = -1;
  for (let i = 0; i < ORES.length; i++) {
    const w = weight(ORES[i]);
    if (!w) continue;
    last = i;
    left -= w;
    if (left < 0) break;
  }
  return last < 0 ? EARTH : ORE + last;
}

/** What was at (x, y) before any digging. */
export function tileAt(seed: number, x: number, y: number): number {
  if (x < 0 || x >= W || y >= H) return BEDROCK;
  if (y < 0) return EMPTY;
  if (y === 0) return BUILDINGS.some((b) => x >= b.x && x < b.x + b.w) ? BEDROCK : EARTH;
  const rx = relicColumn(seed);
  if (y === H - 1 && x === rx) return RELIC;
  // Plain earth round the relic, so it's never walled in.
  if (y >= H - 3 && Math.abs(x - rx) <= 1) return EARTH;
  let r = hash(seed, x, y, 1);
  for (const [kind, p] of [
    [ROCK, share(y, 8, 0.02, 0.11)],
    [LAVA, share(y, 150, 0.01, 0.07)],
    [GAS, share(y, 200, 0.008, 0.045)],
    [EMPTY, share(y, 4, 0.05, 0.06)],
  ]) {
    if (r < p) return kind;
    r -= p;
  }
  return r < 0.12 ? pickOre(y, hash(seed, x, y, 2)) : EARTH;
}

/** The ground of one mine: its seed and the tiles dug so far. */
export class World {
  private dug: Uint8Array;
  /** Tiles worked out so far, plus one (0 means not yet), so drawing doesn't redo them. */
  private seen = new Uint8Array(W * H);

  constructor(
    readonly seed: number,
    dug?: Uint8Array,
  ) {
    this.dug = dug ?? new Uint8Array((W * H) / 8);
  }

  isDug(x: number, y: number): boolean {
    if (x < 0 || x >= W || y < 0 || y >= H) return false;
    const i = y * W + x;
    return (this.dug[i >> 3] & (1 << (i & 7))) !== 0;
  }

  at(x: number, y: number): number {
    if (x < 0 || x >= W || y < 0 || y >= H) return tileAt(this.seed, x, y);
    if (this.isDug(x, y)) return EMPTY;
    const i = y * W + x;
    if (!this.seen[i]) this.seen[i] = tileAt(this.seed, x, y) + 1;
    return this.seen[i] - 1;
  }

  setDug(x: number, y: number, on = true): void {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const i = y * W + x;
    if (on) this.dug[i >> 3] |= 1 << (i & 7);
    else this.dug[i >> 3] &= ~(1 << (i & 7));
  }

  encode(): string {
    let s = '';
    for (const b of this.dug) s += String.fromCharCode(b);
    return btoa(s);
  }
}

/** The dug map from a save, or null if it isn't one. */
export function decodeDug(text: unknown): Uint8Array | null {
  if (typeof text !== 'string') return null;
  try {
    const s = atob(text);
    if (s.length !== (W * H) / 8) return null;
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}
