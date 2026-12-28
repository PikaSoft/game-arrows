import { V3 } from '../../yarn/core/surface';
import { ball, box, cyl, lathe, pipe, place, plate, ring, Solid } from './solids';

export interface Part {
  name: string;
  hex: string;
  /** In its place in the model. y is up, and a model's front faces +z. */
  solid: Solid;
  /** The parts this one is screwed onto. They can't fall before it does. */
  on: number[];
  /** Most screws it may have. */
  most: number;
}

export interface ScrewModel {
  id: string;
  name: string;
  parts: Part[];
}

const WHITE = '#f1ece2';
const STEEL = '#9aa6b2';
const SLATE = '#5d6876';
const DARK = '#3f434d';
const GLASS = '#a9d3e6';
const WOOD = '#c79a68';
const BARK = '#8f6a48';
const CORAL = '#e58a78';
const MUSTARD = '#e6bf63';
const MINT = '#93c9a8';
const LEAF = '#7fae6d';
const DENIM = '#7496c4';
const LILAC = '#b3a0d6';
const ROSE = '#eeb3bd';

interface More {
  /** Degrees about x, y and z. */
  turn?: V3;
  on?: string | string[];
  most?: number;
}

class Kit {
  readonly parts: Part[] = [];

  put(name: string, hex: string, solid: Solid, at: V3, { turn, on = [], most = 9 }: More = {}): this {
    const onto = (Array.isArray(on) ? on : [on]).map((n) => {
      const i = this.parts.findIndex((p) => p.name === n);
      if (i < 0) throw new Error(`No part called ${n} yet`);
      return i;
    });
    this.parts.push({ name, hex, solid: place(solid, at, turn), on: onto, most });
    return this;
  }

  /** The same part on the left and, mirrored, on the right. A `*` in `on` becomes the side. */
  pair(name: string, hex: string, solid: Solid, at: V3, more: More = {}): this {
    for (const [side, k] of [['L', -1], ['R', 1]] as const) {
      const t = more.turn ?? [0, 0, 0];
      const on = (Array.isArray(more.on) ? more.on : more.on ? [more.on] : []).map((n) => n.replace('*', side));
      this.put(name + side, hex, solid, [at[0] * k, at[1], at[2]], { ...more, on, turn: [t[0], t[1] * k, t[2] * k] });
    }
    return this;
  }
}

/** Points round a wobbly circle, for plate(). */
const blob = (n: number, r: (a: number) => number): [number, number][] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [Math.cos(a) * r(a), Math.sin(a) * r(a)];
  });

const heart = (k: number): [number, number][] =>
  Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * Math.PI * 2;
    return [(-16 * Math.sin(a) ** 3 * k) / 16, ((13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a) + 2) * k) / 16];
  });

function gift(k: Kit): void {
  k.put('floor', CORAL, box(2, 0.38, 2), [0, -1, 0])
    .put('toy', MUSTARD, ball(0.56), [0, -0.27, 0], { on: 'floor', most: 5 })
    .put('hat', DENIM, cyl(0.42, 0.24, 0.36), [0, 0.32, 0], { on: 'toy', most: 1 })
    .put('front', ROSE, box(1.9, 1.35, 0.18), [0, -0.14, 0.86], { on: 'floor' })
    .put('back', ROSE, box(1.9, 1.35, 0.18), [0, -0.14, -0.86], { on: 'floor' })
    .pair('side', ROSE, box(0.18, 1.35, 1.52), [0.86, -0.14, 0], { on: 'floor' })
    .put('lid', CORAL, box(2.15, 0.38, 2.15), [0, 0.73, 0], { on: ['front', 'back', 'sideL', 'sideR'] })
    .put('ribbon', WHITE, box(0.42, 0.1, 2.2), [0, 0.96, 0], { on: 'lid', most: 4 })
    .put('strip', WHITE, box(0.42, 1.2, 0.1), [0, -0.14, 0.99], { on: 'front', most: 3 })
    .pair('bow', MINT, ball(0.42, 0.26, 0.3), [0.42, 1.2, 0], { turn: [0, 0, 22], on: 'ribbon', most: 2 })
    .put('knot', MUSTARD, ball(0.23), [0, 1.17, 0], { on: 'ribbon', most: 1 });
}

function house(k: Kit): void {
  k.put('ground', LEAF, box(3, 0.38, 2.5), [0, -1.2, 0])
    .put('walls', WHITE, box(2, 1.3, 1.6), [0, -0.38, 0], { on: 'ground' })
    .put('gable', ROSE, plate([[-1, 0], [1, 0], [0, 0.86]], 1.56), [0, 0.26, 0], { on: 'walls', most: 6 })
    .pair('roof', CORAL, box(1.55, 0.16, 2.05), [0.6, 0.8, 0], { turn: [0, 0, -40.7], on: 'gable' })
    .put('chimney', SLATE, box(0.38, 0.75, 0.38), [0.62, 1.2, -0.45], { on: 'roofR', most: 4 })
    .put('door', DENIM, box(0.56, 0.95, 0.12), [-0.45, -0.52, 0.86], { on: 'walls', most: 5 })
    .put('frame', WOOD, box(0.76, 0.7, 0.1), [0.5, -0.22, 0.84], { on: 'walls', most: 4 })
    .put('pane', GLASS, box(0.52, 0.46, 0.1), [0.5, -0.22, 0.94], { on: 'frame', most: 1 })
    .put('sill', WOOD, box(0.84, 0.34, 0.34), [0.5, -0.76, 0.97], { on: 'walls', most: 3 })
    .pair('window', GLASS, box(0.1, 0.62, 0.8), [1.04, -0.28, 0], { on: 'walls', most: 4 })
    .put('attic', GLASS, cyl(0.24, 0.12), [0, 0.56, 0.83], { turn: [90, 0, 0], on: 'gable', most: 1 })
    .put('step', STEEL, box(0.8, 0.12, 0.34), [-0.45, -0.96, 1.04], { on: 'ground', most: 2 })
    .put('trunk', BARK, cyl(0.16, 0.6), [-1.25, -0.75, -0.6], { on: 'ground', most: 0 })
    .put('tree', MINT, ball(0.4, 0.52, 0.4), [-1.3, -0.1, -0.6], { on: 'trunk', most: 5 });
}

function car(k: Kit): void {
  k.put('chassis', DARK, box(3, 0.36, 1.3), [0, -0.52, 0])
    .put('engine', STEEL, box(0.62, 0.42, 0.72), [1.05, -0.13, 0], { on: 'chassis' })
    .put('seats', BARK, box(1.1, 0.5, 0.9), [-0.1, -0.1, 0], { on: 'chassis', most: 6 })
    .put('spare', DARK, cyl(0.36, 0.22), [-1.05, -0.2, 0], { on: 'chassis', most: 4 })
    .put('near', CORAL, box(3.05, 0.58, 0.16), [0, -0.07, 0.68], { on: 'chassis' })
    .put('far', CORAL, box(3.05, 0.58, 0.16), [0, -0.07, -0.68], { on: 'chassis' })
    .put('bonnet', CORAL, box(0.92, 0.14, 1.5), [1.06, 0.26, 0], { on: ['near', 'far'] })
    .put('boot', CORAL, box(0.72, 0.14, 1.5), [-1.16, 0.26, 0], { on: ['near', 'far'] })
    .put('cabin', GLASS, plate([[-0.78, 0], [0.62, 0], [0.32, 0.6], [-0.58, 0.6]], 1.36), [-0.05, 0.2, 0], { on: ['near', 'far', 'seats'] })
    .put('roof', WHITE, box(1.06, 0.13, 1.44), [-0.18, 0.85, 0], { on: 'cabin', most: 6 })
    .put('nose', STEEL, box(0.16, 0.5, 1.15), [1.58, -0.12, 0], { on: 'chassis', most: 6 })
    .put('tail', STEEL, box(0.16, 0.5, 1.15), [-1.58, -0.12, 0], { on: 'chassis', most: 6 });
  for (const [z, side, panel] of [[1, 'near', 'near'], [-1, 'far', 'far']] as const) for (const [x, end] of [[0.98, 'front'], [-0.98, 'rear']] as const) {
    k.put(`${side} ${end} wheel`, SLATE, cyl(0.45, 0.26), [x, -0.58, z * 0.88], { turn: [90, 0, 0], on: ['chassis', panel], most: 5 })
      .put(`${side} ${end} cap`, MUSTARD, cyl(0.22, 0.1), [x, -0.58, z * 1.05], { turn: [z * 90, 0, 0], on: `${side} ${end} wheel`, most: 1 });
  }
}

function plane(k: Kit): void {
  k.put('body', WHITE, lathe([[0, -1.7], [0.16, -1.66], [0.3, -1.3], [0.44, -0.7], [0.52, 0], [0.52, 0.7], [0.5, 1.05], [0, 1.05]]), [0, 0, 0], { turn: [90, 0, 0] })
    .put('cowl', CORAL, cyl(0.54, 0.34, 0.46), [0, 0, 1.22], { turn: [90, 0, 0], on: 'body', most: 6 })
    .put('prop', WOOD, box(1.7, 0.36, 0.1), [0, 0, 1.48], { on: 'cowl', most: 4 })
    .put('spinner', MUSTARD, ball(0.24, 0.24, 0.26), [0, 0, 1.56], { on: 'prop', most: 1 })
    .put('seat', BARK, box(0.42, 0.44, 0.42), [0, 0.5, 0.1], { on: 'body', most: 3 })
    .put('canopy', GLASS, ball(0.42, 0.44, 0.66), [0, 0.46, 0.12], { on: ['body', 'seat'], most: 6 })
    .pair('wing', CORAL, plate([[0, -0.42], [1.5, -0.3], [1.62, 0.05], [1.5, 0.26], [0, 0.42]], 0.17), [0.4, -0.12, 0.25], { on: 'body' })
    .pair('pod', SLATE, cyl(0.22, 0.75, 0.18), [1.15, -0.28, 0.35], { turn: [90, 0, 0], on: 'wing*', most: 4 })
    .put('fin', CORAL, plate([[-0.42, 0], [0.32, 0], [-0.1, 0.72], [-0.42, 0.72]], 0.15), [0, 0.22, -1.3], { turn: [0, -90, 0], on: 'body', most: 5 })
    .pair('tail', CORAL, plate([[0, -0.3], [0.8, -0.24], [0.8, 0.12], [0, 0.3]], 0.14), [0.16, 0.02, -1.4], { on: 'body', most: 4 })
    .pair('leg', STEEL, box(0.12, 0.6, 0.34), [0.34, -0.62, 0.55], { turn: [0, 0, 12], on: 'body', most: 2 })
    .pair('wheel', DARK, cyl(0.26, 0.18), [0.52, -0.92, 0.55], { turn: [0, 0, -90], on: 'leg*', most: 2 });
  for (const p of k.parts) if (/^(wing|tail)/.test(p.name)) flat(p);
}

/** Lay a plate that was made standing up flat, front edge first, about its own middle height. */
function flat(p: Part): void {
  const right = p.name.endsWith('R');
  const wing = p.name.startsWith('wing');
  const at: V3 = wing ? [right ? 0.4 : -0.4, -0.12, 0.25] : [right ? 0.16 : -0.16, 0.02, -1.4];
  const back = place(p.solid, [-at[0], -at[1], -at[2]]);
  p.solid = place(place(back, [0, 0, 0], [90, 0, 0]), [0, 0, 0], [0, 0, right ? 0 : 180]);
  p.solid = place(p.solid, at);
}

function robot(k: Kit): void {
  k.put('hips', SLATE, box(0.95, 0.4, 0.7), [0, -0.62, 0])
    .put('torso', DENIM, box(1.3, 1.15, 0.8), [0, 0.12, 0], { on: 'hips' })
    .put('heart', CORAL, plate(heart(0.36), 0.16), [0, 0.12, 0.46], { on: 'torso', most: 2 })
    .put('chest', WHITE, box(1.1, 0.95, 0.14), [0, 0.12, 0.62], { on: ['torso', 'heart'], most: 8 })
    .put('dial', MUSTARD, cyl(0.24, 0.12), [0.2, 0.26, 0.74], { turn: [90, 0, 0], on: 'chest', most: 1 })
    .put('pack', STEEL, box(0.85, 0.8, 0.3), [0, 0.15, -0.54], { on: 'torso', most: 8 })
    .put('neck', DARK, cyl(0.24, 0.2), [0, 0.78, 0], { on: 'torso', most: 0 })
    .put('head', DENIM, box(1, 0.72, 0.76), [0, 1.22, 0], { on: 'neck' })
    .put('mask', WHITE, box(0.84, 0.54, 0.12), [0, 1.22, 0.43], { on: 'head', most: 4 })
    .pair('eye', MINT, cyl(0.17, 0.12), [0.2, 1.3, 0.54], { turn: [90, 0, 0], on: 'mask', most: 1 })
    .pair('ear', MUSTARD, cyl(0.24, 0.16), [0.58, 1.22, 0], { turn: [0, 0, -90], on: 'head', most: 1 })
    .put('lamp', CORAL, ball(0.22), [0, 1.74, 0], { on: 'head', most: 2 })
    .pair('shoulder', MUSTARD, ball(0.32), [0.86, 0.46, 0], { on: 'torso', most: 3 })
    .pair('arm', STEEL, box(0.36, 0.85, 0.38), [0.95, -0.15, 0], { on: 'shoulder*', most: 6 })
    .pair('hand', CORAL, ball(0.27), [0.95, -0.72, 0], { on: 'arm*', most: 3 })
    .pair('leg', STEEL, box(0.4, 0.7, 0.44), [0.29, -1.1, 0], { on: 'hips', most: 6 })
    .pair('foot', DARK, box(0.5, 0.34, 0.8), [0.31, -1.52, 0.1], { on: 'leg*', most: 5 });
}

function rocket(k: Kit): void {
  k.put('tank', STEEL, cyl(0.5, 1.7), [0, -0.1, 0])
    .put('base', SLATE, cyl(0.66, 0.4, 0.6), [0, -1.12, 0], { on: 'tank', most: 6 })
    .put('nozzle', DARK, cyl(0.5, 0.42, 0.47), [0, -1.5, 0], { on: 'base', most: 5 });
  // The skin comes off the tank in three pieces.
  for (const [i, y] of [-0.62, -0.06, 0.5].entries()) {
    k.put(`skin ${i}`, i === 1 ? CORAL : WHITE, pipe(0.64, 0.51, 0.54), [0, y, 0], { on: 'tank', most: 8 });
  }
  k.put('collar', MUSTARD, cyl(0.66, 0.34, 0.6), [0, 0.95, 0], { on: 'tank', most: 6 })
    .put('nose', CORAL, lathe([[0, 0], [0.56, 0], [0.54, 0.2], [0.46, 0.45], [0.32, 0.7], [0.14, 0.88], [0, 0.93]]), [0, 1.13, 0], { on: 'collar', most: 7 })
    .put('port', WOOD, cyl(0.3, 0.16), [0, 0.45, 0.66], { turn: [90, 0, 0], on: ['skin 2', 'skin 1'], most: 4 })
    .put('glass', GLASS, cyl(0.21, 0.12), [0, 0.45, 0.76], { turn: [90, 0, 0], on: 'port', most: 1 });
  for (let i = 0; i < 4; i++) {
    const a = 45 + i * 90;
    const [s, c] = [Math.sin((a * Math.PI) / 180), Math.cos((a * Math.PI) / 180)];
    k.put(`fin ${i}`, CORAL, plate([[0, -0.4], [0.72, -0.75], [0.72, -0.2], [0, 0.55]], 0.16), [s * 0.56, -0.92, c * 0.56], { turn: [0, a - 90, 0], on: ['base', 'skin 0'], most: 5 });
  }
  k.pair('booster', DENIM, cyl(0.25, 1.05), [0.9, -0.45, 0], { on: ['skin 0', 'skin 1'], most: 7 })
    .pair('tip', MUSTARD, ball(0.25, 0.36, 0.25, 0), [0.9, 0.07, 0], { on: 'booster*', most: 3 });
}

function burger(k: Kit): void {
  k.put('plate', DENIM, cyl(1.55, 0.18, 1.6), [0, -1.1, 0], { most: 6 })
    .put('bun', WOOD, cyl(1.15, 0.42, 1.22, 0.1), [0, -0.8, 0], { on: 'plate' })
    .put('patty', BARK, cyl(1.22, 0.38, 1.22, 0.1), [0, -0.4, 0], { on: 'bun' })
    .put('cheese', MUSTARD, box(1.95, 0.12, 1.95), [0, -0.15, 0], { on: 'patty', turn: [0, 20, 0], most: 8 })
    .put('lettuce', LEAF, plate(blob(40, (a) => 1.28 + Math.sin(a * 9) * 0.07), 0.14), [0, -0.02, 0], { turn: [-90, 0, 0], on: 'cheese', most: 8 });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    k.put(`tomato ${i}`, CORAL, cyl(0.46, 0.2), [Math.sin(a) * 0.62, 0.15, Math.cos(a) * 0.62], { on: 'lettuce', most: 3 });
  }
  k.put('onion', LILAC, pipe(0.78, 0.36, 0.16), [0, 0.33, 0], { on: ['tomato 0', 'tomato 1', 'tomato 2'], most: 6 })
    .put('top', WOOD, ball(1.24, 0.82, 1.24, 0), [0, 0.42, 0], { on: 'onion' })
    .put('stick', WHITE, cyl(0.06, 0.5), [0, 1.4, 0], { on: 'top', most: 0 })
    .put('olive', MINT, ball(0.25, 0.22, 0.25), [0, 1.62, 0], { on: 'stick', most: 2 });
}

function train(k: Kit): void {
  k.put('frame', DARK, box(3, 0.36, 1), [0, -0.62, 0])
    .put('firebox', CORAL, box(0.5, 0.6, 0.7), [-0.3, -0.14, 0], { on: 'frame', most: 4 })
    .put('boiler', MINT, cyl(0.5, 1.8), [0.45, 0.08, 0], { turn: [0, 0, -90], on: ['frame', 'firebox'] })
    .put('face', SLATE, cyl(0.54, 0.2), [1.42, 0.08, 0], { turn: [0, 0, -90], on: 'boiler', most: 6 })
    .put('lamp', MUSTARD, cyl(0.22, 0.16), [1.58, 0.08, 0], { turn: [0, 0, -90], on: 'face', most: 1 })
    .put('band', MUSTARD, pipe(0.57, 0.5, 0.34), [0.5, 0.08, 0], { turn: [0, 0, -90], on: 'boiler', most: 6 })
    .put('funnel', SLATE, cyl(0.2, 0.7, 0.32), [1.05, 0.82, 0], { on: 'boiler', most: 5 })
    .put('dome', CORAL, ball(0.3, 0.36, 0.3, 0), [0.02, 0.5, 0], { on: 'boiler', most: 3 })
    .put('stove', BARK, box(0.7, 0.8, 0.6), [-1, -0.04, 0], { on: 'frame', most: 6 })
    .put('cab near', CORAL, box(1, 1.15, 0.14), [-1, 0.13, 0.5], { on: 'frame', most: 7 })
    .put('cab far', CORAL, box(1, 1.15, 0.14), [-1, 0.13, -0.5], { on: 'frame', most: 7 })
    .put('window near', GLASS, box(0.52, 0.42, 0.1), [-1, 0.36, 0.6], { on: 'cab near', most: 1 })
    .put('window far', GLASS, box(0.52, 0.42, 0.1), [-1, 0.36, -0.6], { on: 'cab far', most: 1 })
    .put('cab back', CORAL, box(0.14, 1.15, 0.85), [-1.5, 0.13, 0], { on: 'frame', most: 6 })
    .put('roof', WHITE, box(1.35, 0.16, 1.35), [-1, 0.8, 0], { on: ['cab near', 'cab far', 'cab back'], most: 8 })
    .put('plough', STEEL, plate([[-0.55, -0.3], [0.55, -0.3], [0.42, 0.2], [-0.42, 0.2]], 0.2), [1.6, -0.72, 0], { turn: [0, 90, 0], on: 'frame', most: 4 });
  for (const z of [1, -1]) for (const [x, r] of [[-1, 0.46], [0.05, 0.36], [0.95, 0.36]]) {
    k.put(`wheel ${x} ${z}`, STEEL, cyl(r, 0.2), [x, r - 1.2, z * 0.64], { turn: [90, 0, 0], on: ['frame', ...(x === -1 ? [z > 0 ? 'cab near' : 'cab far'] : [])], most: x === -1 ? 5 : 4 });
  }
}

function turtle(k: Kit): void {
  k.put('belly', MUSTARD, cyl(1.2, 0.36, 1.25), [0, -0.5, 0])
    .put('body', WOOD, ball(1.12, 0.82, 1.12, 0), [0, -0.32, 0], { on: 'belly' })
    .put('rim', BARK, pipe(1.42, 1.14, 0.34), [0, -0.3, 0], { on: 'belly' });
  for (let i = 0; i < 6; i++) {
    const a = 30 + i * 60;
    const [s, c] = [Math.sin((a * Math.PI) / 180), Math.cos((a * Math.PI) / 180)];
    k.put(`scute ${i}`, i % 2 ? LEAF : MINT, plate(blob(6, () => 0.5), 0.18, 0.05), [s * 0.92, 0.22, c * 0.92], { turn: [-38, a, 0], on: 'body', most: 5 });
  }
  k.put('crown', LEAF, plate(blob(6, () => 0.58), 0.2, 0.05), [0, 0.58, 0], { turn: [-90, 0, 0], on: 'body', most: 7 })
    .put('gem', CORAL, cyl(0.3, 0.16, 0.24), [0, 0.74, 0], { on: 'crown', most: 1 })
    .put('neck', LEAF, cyl(0.26, 0.5), [0, -0.18, 1.45], { turn: [65, 0, 0], on: 'rim', most: 2 })
    .put('head', LEAF, ball(0.44, 0.4, 0.5), [0, 0.12, 1.86], { on: 'neck', most: 6 })
    .pair('eye', WHITE, cyl(0.17, 0.12), [0.3, 0.3, 2.16], { turn: [62, 40, 0], on: 'head', most: 1 })
    .put('cap', DENIM, ball(0.36, 0.28, 0.38, 0), [0, 0.42, 1.76], { on: 'head', most: 3 })
    .pair('arm', LEAF, ball(0.36, 0.26, 0.56), [1.1, -0.56, 1], { turn: [0, 48, 0], on: ['belly', 'rim'], most: 5 })
    .pair('leg', LEAF, ball(0.34, 0.26, 0.48), [1.05, -0.56, -1.02], { turn: [0, 132, 0], on: ['belly', 'rim'], most: 5 });
}

function camera(k: Kit): void {
  k.put('body', SLATE, box(2.4, 1.4, 0.7), [0, 0, 0])
    .put('film', MUSTARD, cyl(0.3, 0.9), [-0.75, 0, -0.5], { on: 'body', most: 5 })
    .put('spool', STEEL, cyl(0.3, 0.9), [0.75, 0, -0.5], { on: 'body', most: 5 })
    .put('back', DARK, box(2.35, 1.35, 0.16), [0, 0, -0.9], { on: ['body', 'film', 'spool'] })
    .put('screen', GLASS, box(1.15, 0.8, 0.1), [0.2, 0, -1.02], { on: 'back', most: 4 })
    .put('grip', BARK, box(0.5, 1.3, 0.26), [-0.92, 0, 0.44], { on: 'body', most: 6 })
    .put('front', CORAL, box(1.75, 1.3, 0.14), [0.28, 0, 0.42], { on: 'body', most: 9 })
    .put('mount', STEEL, cyl(0.64, 0.22), [0.28, -0.05, 0.6], { turn: [90, 0, 0], on: 'front', most: 6 })
    .put('barrel', DARK, cyl(0.56, 0.46), [0.28, -0.05, 0.92], { turn: [90, 0, 0], on: 'mount', most: 7 })
    .put('hood', MUSTARD, pipe(0.62, 0.4, 0.3), [0.28, -0.05, 1.28], { turn: [90, 0, 0], on: 'barrel', most: 6 })
    .put('glass', GLASS, ball(0.4, 0.4, 0.14), [0.28, -0.05, 1.16], { on: 'barrel', most: 1 })
    .put('top', WHITE, box(2.44, 0.34, 0.78), [0, 0.86, 0], { on: 'body', most: 8 })
    .put('finder', SLATE, box(0.72, 0.42, 0.72), [0.28, 1.2, 0], { on: 'top', most: 6 })
    .put('flash', WHITE, box(0.52, 0.34, 0.1), [0.28, 1.2, 0.4], { on: 'finder', most: 1 })
    .put('button', CORAL, cyl(0.2, 0.18), [-0.85, 1.1, 0.05], { on: 'top', most: 1 })
    .put('knob', STEEL, cyl(0.28, 0.24), [0.95, 1.13, 0], { on: 'top', most: 1 })
    .pair('lug', STEEL, box(0.14, 0.5, 0.42), [1.26, 0.2, 0], { on: 'body', most: 2 });
}

function boat(k: Kit): void {
  const deck: [number, number][] = [[-1.45, -0.55], [0.5, -0.62], [1.15, -0.42], [1.7, 0], [1.15, 0.42], [0.5, 0.62], [-1.45, 0.55]];
  const small = deck.map(([x, y]): [number, number] => [x * 0.86, y * 0.86]);
  k.put('keel', CORAL, plate(small, 0.4), [0, -1.1, 0], { turn: [-90, 0, 0] })
    .put('hull', WHITE, plate(deck, 0.42), [0, -0.7, 0], { turn: [-90, 0, 0], on: 'keel' })
    .put('deck', WOOD, plate(deck.map(([x, y]): [number, number] => [x * 1.05, y * 1.08]), 0.14), [0, -0.42, 0], { turn: [-90, 0, 0], on: 'hull' })
    .put('stove', DARK, box(0.5, 0.4, 0.5), [-0.65, -0.15, 0], { on: 'deck', most: 5 })
    .put('cabin', DENIM, box(1.15, 0.6, 0.86), [-0.65, -0.05, 0], { on: ['deck', 'stove'] })
    .put('cabin roof', WHITE, box(1.35, 0.14, 1.06), [-0.65, 0.32, 0], { on: 'cabin', most: 6 })
    .put('port near', MUSTARD, cyl(0.21, 0.1), [-0.65, -0.05, 0.46], { turn: [90, 0, 0], on: 'cabin', most: 1 })
    .put('port far', MUSTARD, cyl(0.21, 0.1), [-0.65, -0.05, -0.46], { turn: [-90, 0, 0], on: 'cabin', most: 1 })
    .put('funnel', CORAL, cyl(0.25, 0.6), [-0.9, 0.66, 0], { on: 'cabin roof', most: 5 })
    .put('mast', BARK, box(0.18, 2.2, 0.34), [0.35, 0.72, 0], { on: 'deck', most: 4 })
    .put('sail', ROSE, plate([[0, 0], [1.05, 0], [0, 1.6]], 0.12), [0.46, 0, 0], { on: 'mast', most: 6 })
    .put('flag', MINT, plate([[0, -0.2], [0.75, -0.2], [0.75, 0.2], [0, 0.2]], 0.1), [0.35, 1.95, 0], { on: 'mast', most: 3 })
    .put('hatch', STEEL, box(0.44, 0.14, 0.44), [0.98, -0.3, 0.02], { on: 'deck', most: 1 })
    .put('buoy near', CORAL, pipe(0.32, 0.1, 0.12), [0.4, -0.72, 0.72], { turn: [90, 0, 0], on: 'hull', most: 0 })
    .put('rudder', DARK, box(0.14, 0.8, 0.36), [-1.56, -0.85, 0], { on: ['hull', 'deck', 'keel'], most: 3 });
}

function windmill(k: Kit): void {
  k.put('hill', LEAF, cyl(1.35, 0.34, 1.2, 0.1), [0, -1.5, 0], { most: 7 })
    .put('shaft', BARK, cyl(0.3, 1.9), [0, -0.4, 0], { on: 'hill', most: 5 });
  // Two storeys, each in halves round the shaft.
  for (const [i, y, r] of [[0, -0.88, 0.86], [1, 0, 0.7]] as const) {
    for (const [side, z] of [['front', 1], ['back', -1]] as const) {
      k.put(`${side} ${i}`, i ? WHITE : ROSE, plate([[-r, -0.42], [r, -0.42], [r - 0.12, 0.42], [-r + 0.12, 0.42]], 0.5), [0, y, z * 0.56], { on: ['hill', 'shaft'], most: 7 });
    }
  }
  k.put('door', DENIM, box(0.5, 0.66, 0.1), [0, -0.94, 0.85], { on: 'front 0', most: 3 })
    .put('window', GLASS, cyl(0.24, 0.1), [0, -0.02, 0.85], { turn: [90, 0, 0], on: 'front 1', most: 1 })
    .put('cap', CORAL, cyl(0.95, 0.24, 0.85), [0, 0.6, 0], { on: ['shaft', 'front 1', 'back 1'], most: 7 })
    .put('dome', CORAL, ball(0.8, 0.72, 0.8, 0), [0, 0.7, 0], { on: 'cap', most: 7 })
    .put('axle', SLATE, cyl(0.24, 0.66), [0, 0.95, 0.85], { turn: [90, 0, 0], on: 'dome', most: 2 });
  for (let i = 0; i < 4; i++) {
    const a = 45 + i * 90;
    const [s, c] = [Math.sin((a * Math.PI) / 180), Math.cos((a * Math.PI) / 180)];
    k.put(`blade ${i}`, i % 2 ? MUSTARD : WHITE, box(0.42, 1.15, 0.12), [-s * 0.84, 0.95 + c * 0.84, 1.14], { turn: [0, 0, a], on: 'axle', most: 4 });
  }
  k.put('hub', CORAL, cyl(0.32, 0.2), [0, 0.95, 1.28], { turn: [90, 0, 0], on: ['blade 0', 'blade 1', 'blade 2', 'blade 3'], most: 1 });
}

function cake(k: Kit): void {
  k.put('stand', STEEL, cyl(1.6, 0.18, 1.5), [0, -1.2, 0], { most: 6 })
    .put('low', WOOD, cyl(1.22, 0.6), [0, -0.82, 0], { on: 'stand' })
    .put('band', ROSE, pipe(1.34, 1.2, 0.36), [0, -0.86, 0], { on: 'low', most: 8 })
    .put('low icing', WHITE, cyl(1.32, 0.18), [0, -0.44, 0], { on: 'low', most: 8 })
    .put('mid', BARK, cyl(0.84, 0.56), [0, -0.08, 0], { on: 'low icing', most: 8 })
    .put('mid band', LILAC, pipe(0.96, 0.83, 0.36), [0, -0.12, 0], { on: 'mid', most: 6 })
    .put('mid icing', WHITE, cyl(0.94, 0.18), [0, 0.28, 0], { on: 'mid', most: 6 })
    .put('high', WOOD, cyl(0.5, 0.5), [0, 0.62, 0], { on: 'mid icing', most: 5 })
    .put('high icing', ROSE, cyl(0.58, 0.18), [0, 0.94, 0], { on: 'high', most: 4 })
    .put('candle', MINT, cyl(0.17, 0.6), [0, 1.3, 0], { on: 'high icing', most: 0 })
    .put('flame', MUSTARD, ball(0.2, 0.3, 0.2), [0, 1.78, 0], { on: 'candle', most: 0 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    k.put(`cherry ${i}`, CORAL, ball(0.22), [Math.sin(a) * 1.12, -0.19, Math.cos(a) * 1.12], { on: 'low icing', most: 2 });
  }
}

function pig(k: Kit): void {
  k.put('belly', ROSE, ball(0.92, 0.84, 1.12), [0, 0, 0])
    .put('girth', DENIM, pipe(1.04, 0.92, 0.5), [0, 0, 0], { turn: [90, 0, 0], on: 'belly', most: 6 })
    .put('saddle', MUSTARD, box(0.95, 0.16, 1), [0, 1.1, 0], { on: 'girth', most: 5 })
    .put('slot', SLATE, box(0.46, 0.14, 0.4), [0, 1.22, 0], { on: 'saddle', most: 1 })
    .put('head', ROSE, ball(0.68, 0.62, 0.56), [0, 0.34, 1.12], { on: 'belly', most: 6 })
    .put('snout', CORAL, cyl(0.36, 0.3, 0.32), [0, 0.22, 1.72], { turn: [90, 0, 0], on: 'head', most: 2 })
    .pair('eye', WHITE, cyl(0.17, 0.12), [0.32, 0.55, 1.58], { turn: [70, 28, 0], on: 'head', most: 1 })
    .pair('ear', CORAL, plate([[-0.26, 0], [0.26, 0], [0.05, 0.52], [-0.05, 0.52]], 0.14), [0.4, 0.8, 1.08], { turn: [0, 0, -24], on: 'head', most: 2 })
    .pair('patch', LILAC, cyl(0.52, 0.14), [1.1, 0.1, 0], { turn: [0, 0, -90], on: 'girth', most: 5 })
    .pair('button', MUSTARD, cyl(0.24, 0.12), [1.2, 0.1, 0], { turn: [0, 0, -90], on: 'patch*', most: 1 })
    .pair('fore', CORAL, cyl(0.3, 0.75, 0.32), [0.52, -0.82, 0.55], { on: 'belly', most: 5 })
    .pair('hind', CORAL, cyl(0.3, 0.75, 0.32), [0.52, -0.82, -0.55], { on: 'belly', most: 5 })
    .put('rump', LILAC, cyl(0.5, 0.14), [0, 0.2, -1.1], { turn: [-90, 0, 0], on: 'belly', most: 4 })
    .put('tail', CORAL, ring(0.2, 0.08), [0, 0.2, -1.4], { turn: [0, 0, 90], on: 'rump', most: 0 });
}

const make = (id: string, name: string, build: (k: Kit) => void): ScrewModel => {
  const k = new Kit();
  build(k);
  return { id, name, parts: k.parts };
};

export const MODELS: ScrewModel[] = [
  make('gift', 'Gift box', gift),
  make('house', 'House', house),
  make('car', 'Car', car),
  make('plane', 'Plane', plane),
  make('robot', 'Robot', robot),
  make('rocket', 'Rocket', rocket),
  make('burger', 'Burger', burger),
  make('train', 'Train', train),
  make('turtle', 'Turtle', turtle),
  make('camera', 'Camera', camera),
  make('boat', 'Boat', boat),
  make('windmill', 'Windmill', windmill),
  make('cake', 'Cake', cake),
  make('pig', 'Piggy bank', pig),
];
