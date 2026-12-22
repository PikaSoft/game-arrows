import { Rng } from '../../../shared/rng';

/** The town: BLOCKS x BLOCKS square blocks with a road round every one. Units are arbitrary. */
export const BLOCKS = 5;
export const BLOCK = 8;
export const ROAD = 3;
export const SIZE = BLOCKS * BLOCK + (BLOCKS + 1) * ROAD;

/** Distance from a road's middle to the middle of a lane. */
export const LANE = 0.75;
/** People walk round their block this far in from its edge. */
export const WALK_INSET = 0.65;

export type KindId =
  | 'cone'
  | 'person'
  | 'hydrant'
  | 'lamp'
  | 'bush'
  | 'bench'
  | 'tree'
  | 'kiosk'
  | 'car'
  | 'fountain'
  | 'van'
  | 'house'
  | 'shop'
  | 'flats'
  | 'tower';

export interface Kind {
  /** A hole must have at least this radius to swallow it. */
  r: number;
  /** Footprint (w across, d deep, facing east for vehicles) and height, for drawing. */
  w: number;
  d: number;
  h: number;
  points: number;
}

/** Everything that can be swallowed, smallest first. */
export const KINDS: Record<KindId, Kind> = {
  cone: { r: 0.25, w: 0.4, d: 0.4, h: 0.5, points: 1 },
  person: { r: 0.3, w: 0.4, d: 0.4, h: 0.9, points: 2 },
  hydrant: { r: 0.3, w: 0.35, d: 0.35, h: 0.5, points: 1 },
  lamp: { r: 0.4, w: 0.16, d: 0.16, h: 2.2, points: 2 },
  bush: { r: 0.5, w: 0.9, d: 0.9, h: 0.6, points: 2 },
  bench: { r: 0.6, w: 1.1, d: 0.45, h: 0.4, points: 2 },
  tree: { r: 0.85, w: 1.5, d: 1.5, h: 2, points: 4 },
  kiosk: { r: 1.05, w: 1.4, d: 1.4, h: 1.3, points: 7 },
  car: { r: 1.1, w: 2, d: 1.05, h: 0.8, points: 8 },
  fountain: { r: 1.3, w: 2.2, d: 2.2, h: 0.5, points: 10 },
  van: { r: 1.4, w: 2.5, d: 1.15, h: 1.3, points: 12 },
  house: { r: 1.7, w: 2.4, d: 2.4, h: 1.7, points: 18 },
  shop: { r: 2.2, w: 3.6, d: 2.6, h: 2.2, points: 30 },
  flats: { r: 3, w: 4.2, d: 4.2, h: 5.5, points: 60 },
  tower: { r: 3.55, w: 5, d: 5, h: 8.5, points: 100 },
};

export type BlockType = 'park' | 'houses' | 'shops' | 'flats' | 'tower';

export interface Item {
  kind: KindId;
  x: number;
  y: number;
  /** Picks a colour. */
  tint: number;
  /** Seconds since it began to fall, or -1 while it stands. */
  fall: number;
  /** While falling: the hole it falls into, and where it is from that hole's middle. */
  into: number;
  dx: number;
  dy: number;
  /** Swallowed for good, or (people and vehicles) until backIn seconds pass. */
  gone: boolean;
  backIn: number;
  /** Vehicles: 0 east, 1 south, 2 west, 3 north. */
  dir: number;
  /** Vehicles: seconds spent waiting. People: how far round the block they are. */
  t: number;
  /** People: the block they walk round (index), and +1 or -1 for which way. */
  block: number;
  way: number;
}

export interface Town {
  blocks: BlockType[];
  items: Item[];
}

/** Top-left corner of a block along one axis. */
export const blockStart = (i: number): number => ROAD + i * (BLOCK + ROAD);
/** Middle of road i (0 to BLOCKS) along one axis. */
export const roadMiddle = (i: number): number => ROAD / 2 + i * (BLOCK + ROAD);

export function makeItem(kind: KindId, x: number, y: number, rng: Rng): Item {
  return { kind, x, y, tint: rng.int(0, 999), fall: -1, into: -1, dx: 0, dy: 0, gone: false, backIn: 0, dir: 0, t: 0, block: -1, way: 1 };
}

/** Put a person where their distance round the block says they are. */
export function placePerson(it: Item): void {
  const side = BLOCK - 2 * WALK_INSET;
  const s = ((it.t % (4 * side)) + 4 * side) % (4 * side);
  const x0 = blockStart(it.block % BLOCKS) + WALK_INSET;
  const y0 = blockStart(Math.floor(it.block / BLOCKS)) + WALK_INSET;
  const k = s % side;
  if (s < side) [it.x, it.y] = [x0 + k, y0];
  else if (s < 2 * side) [it.x, it.y] = [x0 + side, y0 + k];
  else if (s < 3 * side) [it.x, it.y] = [x0 + side - k, y0 + side];
  else [it.x, it.y] = [x0, y0 + side - k];
}

/** Put a vehicle on a road, `along` units from the start of it, in the lane for its direction. */
export function placeVehicle(it: Item, road: number, along: number, dir: number): void {
  it.dir = dir;
  it.t = 0;
  const m = roadMiddle(road);
  // Everyone drives on the right.
  if (dir === 0) [it.x, it.y] = [along, m + LANE];
  else if (dir === 2) [it.x, it.y] = [along, m - LANE];
  else if (dir === 1) [it.x, it.y] = [m - LANE, along];
  else [it.x, it.y] = [m + LANE, along];
}

/** Build a town. The tall buildings are in the middle; parks and houses are further out. */
export function buildTown(rng: Rng): Town {
  const blocks: BlockType[] = [];
  const items: Item[] = [];
  const mid = (BLOCKS - 1) / 2;
  for (let b = 0; b < BLOCKS * BLOCKS; b++) {
    const ring = Math.max(Math.abs((b % BLOCKS) - mid), Math.abs(Math.floor(b / BLOCKS) - mid));
    const type: BlockType =
      ring === 0
        ? 'tower'
        : ring === 1
          ? rng.pick<BlockType>(['tower', 'flats', 'flats', 'shops', 'park'])
          : rng.pick<BlockType>(['houses', 'houses', 'houses', 'shops', 'park', 'flats']);
    blocks.push(type);
    fillBlock(b, type, items, rng);
  }
  // Traffic: a few vehicles on every road, spaced out so they don't start on top of each other.
  for (let road = 0; road <= BLOCKS; road++) {
    for (const dir of [0, 1, 2, 3]) {
      const it = makeItem(rng.next() < 0.25 ? 'van' : 'car', 0, 0, rng);
      placeVehicle(it, road, 4 + rng.next() * (SIZE - 8), dir);
      items.push(it);
    }
  }
  return { blocks, items };
}

function fillBlock(b: number, type: BlockType, items: Item[], rng: Rng): void {
  const cx = blockStart(b % BLOCKS) + BLOCK / 2;
  const cy = blockStart(Math.floor(b / BLOCKS)) + BLOCK / 2;
  const add = (kind: KindId, dx: number, dy: number) => items.push(makeItem(kind, cx + dx, cy + dy, rng));
  const small = (): KindId => rng.pick<KindId>(['bush', 'bush', 'bench', 'tree']);

  if (type === 'park') {
    add('fountain', 0, 0);
    for (const dx of [-2.2, 0, 2.2]) {
      for (const dy of [-2.2, 0, 2.2]) {
        if (dx || dy) add(rng.pick<KindId>(['tree', 'tree', 'bush', 'bench']), dx + (rng.next() - 0.5) * 0.4, dy + (rng.next() - 0.5) * 0.4);
      }
    }
  } else if (type === 'houses') {
    const garden = rng.int(0, 5);
    [[-1.75, -1.75], [1.75, -1.75], [-1.75, 1.75], [1.75, 1.75]].forEach(([dx, dy], k) => {
      if (k !== garden) return add('house', dx, dy);
      add('tree', dx - 0.6, dy - 0.6);
      add('tree', dx + 0.7, dy + 0.6);
      return add('bush', dx + 0.7, dy - 0.8);
    });
    add('bush', 0, 0);
    add('bush', 0, rng.pick([-2, 2]));
    add('bush', rng.pick([-2, 2]), 0);
  } else if (type === 'shops') {
    const flip = rng.pick([-1, 1]);
    add('shop', -1.2 * flip, -1.65);
    add('shop', 1.2 * flip, 1.65);
    add('kiosk', 2.2 * flip, -1.65);
    add('tree', -2.2 * flip, 1);
    add('tree', -2.2 * flip, 2.5);
  } else if (type === 'flats') {
    const fx = rng.pick([-1, 1]);
    const fy = rng.pick([-1, 1]);
    add('flats', -0.9 * fx, -0.9 * fy);
    add('kiosk', 2.2 * fx, 2.2 * fy);
    for (const k of [-2.4, -0.7]) {
      add(small(), 2.2 * fx, k * fy);
      add(small(), k * fx, 2.2 * fy);
    }
  } else {
    add('tower', 0, 0);
  }

  // Street furniture round the edge of the pavement.
  const edge = BLOCK / 2 - 0.3;
  for (const [ax, ay] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    for (const k of [-2.6, 0, 2.6]) {
      if (rng.next() < 0.25) continue;
      const along = k + (rng.next() - 0.5);
      add(rng.pick<KindId>(['cone', 'hydrant', 'lamp', 'cone']), ax * edge + (ax ? 0 : along), ay * edge + (ay ? 0 : along));
    }
  }
  for (let k = 0; k < 2; k++) {
    const it = makeItem('person', 0, 0, rng);
    it.block = b;
    it.way = rng.pick([-1, 1]);
    it.t = rng.next() * 100;
    placePerson(it);
    items.push(it);
  }
}
