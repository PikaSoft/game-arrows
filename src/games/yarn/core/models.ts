import { ball, decal, panel, part, Patch, slices, spot, spun, Surface, tube, V3, wobbly } from './surface';

export interface Colour {
  name: string;
  hex: string;
}

/** Every yarn colour. The index also picks the colour's shape (see render/shapes.ts). */
export const COLOURS: Colour[] = [
  { name: 'red', hex: '#d63a3a' },
  { name: 'orange', hex: '#f0862a' },
  { name: 'yellow', hex: '#f8cc3c' },
  { name: 'lime', hex: '#a6cb34' },
  { name: 'green', hex: '#2c8648' },
  { name: 'sky', hex: '#55b2ec' },
  { name: 'blue', hex: '#3153c4' },
  { name: 'purple', hex: '#8a4cc6' },
  { name: 'pink', hex: '#f58cb8' },
  { name: 'brown', hex: '#8c5932' },
  { name: 'cream', hex: '#f5e8cf' },
  { name: 'charcoal', hex: '#4b4a57' },
];
const [RED, ORANGE, YELLOW, LIME, GREEN, SKY, BLUE, PURPLE, PINK, BROWN, CREAM, CHARCOAL] = COLOURS.map((_, i) => i);

export interface YarnModel {
  id: string;
  name: string;
  patches: Patch[];
}

const knit = (colour: number, surfaces: Surface | Surface[], tier = 0): Patch[] =>
  (Array.isArray(surfaces) ? surfaces : [surfaces]).map((f) => ({ colour, tier, at: f.at, out: f.out }));

function globe(): Patch[] {
  const c: V3 = [0, 0.75, 0];
  const r: V3 = [1, 1, 1];
  const sea = ball(c, r);
  const cup = spun([0, 0, 0], [[0.8, 0.1], [0.62, -0.18], [0.36, -0.5], [0.27, -0.85], [0.36, -1.2], [0.6, -1.4]]);
  const foot = spun([0, -1.4, 0], [[0.62, 0.04], [0.84, 0], [0.9, -0.16], [0.88, -0.32]]);
  return [
    ...knit(SKY, [...slices(sea, 4, 0, 0.5, 0.06), ...slices(sea, 4, 0.5, 1, 0.18)]),
    ...knit(LIME, [
      spot(c, r, 0.04, 32, 0.52, 0.42, wobbly(1)),
      spot(c, r, 0.25, 12, 0.36, 0.55, wobbly(4)),
      spot(c, r, 0.5, 30, 0.6, 0.38, wobbly(2.2)),
      spot(c, r, 0.76, 20, 0.4, 0.5, wobbly(5.1)),
      spot(c, r, 0.12, -22, 0.24, 0.24, wobbly(3)),
      spot(c, r, 0.62, -20, 0.27, 0.22, wobbly(0.4)),
    ], 1),
    ...knit(CREAM, spot(c, r, 0, 90, 0.34, 0.34, wobbly(2, 0.12)), 1),
    ...knit(YELLOW, slices(cup, 4)),
    ...knit(GREEN, slices(foot, 3)),
  ];
}

function cat(): Patch[] {
  const bc: V3 = [0, -0.5, 0];
  const br: V3 = [0.78, 0.86, 0.72];
  const hc: V3 = [0, 0.68, 0.12];
  const hr: V3 = [0.74, 0.62, 0.62];
  const ear = (s: number) => tube([[0.4 * s, 1.02, 0.1], [0.47 * s, 1.25, 0.1], [0.53 * s, 1.5, 0.1]], [0.25, 0.16, 0], 0.6);
  const tail = tube([[0.2, -1.05, -0.55], [0.75, -1.1, -0.8], [1.12, -0.7, -0.75], [1.05, -0.2, -0.7], [1.2, 0.12, -0.7]], [0.17, 0.17, 0.16, 0.15, 0]);
  return [
    ...knit(ORANGE, slices(ball(bc, br), 5, 0, 1, 0.1)),
    ...knit(ORANGE, slices(ball(hc, hr), 4, 0, 1, 0.125)),
    ...knit(ORANGE, [ear(1), ear(-1)]),
    ...knit(ORANGE, part(tail, 0, 1, 0, 0.6)),
    ...knit(CREAM, part(tail, 0, 1, 0.6, 1)),
    ...knit(CREAM, spot(bc, br, 0, -4, 0.52, 0.66), 1),
    ...knit(CREAM, spot(hc, hr, 0, -18, 0.48, 0.33), 1),
    ...knit(CHARCOAL, [spot(hc, hr, 0.085, 20, 0.13, 0.17), spot(hc, hr, -0.085, 20, 0.13, 0.17)], 1),
    ...knit(PINK, spot(hc, hr, 0, -6, 0.14, 0.1), 2),
    ...knit(CREAM, [ball([0.38, -1.24, 0.5], [0.27, 0.18, 0.34]), ball([-0.38, -1.24, 0.5], [0.27, 0.18, 0.34])]),
    ...knit(BROWN, spot(hc, hr, 0, 60, 0.13, 0.32), 1),
  ];
}

function cactus(): Patch[] {
  const pot = spun([0, -0.85, 0], [[0.66, 0.05], [0.62, -0.15], [0.54, -0.42], [0.44, -0.68]]);
  const rim = spun([0, -0.85, 0], [[0.6, 0.16], [0.76, 0.14], [0.76, -0.06], [0.68, -0.09]]);
  const c: V3 = [0, 0.2, 0];
  const r: V3 = [0.52, 1.12, 0.52];
  const arm = (s: number, y: number, top: number) =>
    tube([[0.35 * s, y, 0], [0.75 * s, y - 0.02, 0], [0.98 * s, y + 0.2, 0], [1 * s, top - 0.15, 0], [1 * s, top + 0.1, 0]], [0.17, 0.2, 0.22, 0.2, 0]);
  return [
    ...knit(GREEN, slices(ball(c, r), 5, 0, 1, -0.1)),
    ...knit(GREEN, [arm(1, 0.1, 0.85), arm(-1, 0.35, 1.12)]),
    ...knit(BROWN, slices(pot, 3)),
    ...knit(BROWN, slices(rim, 2, 0, 1, 0.25)),
    ...knit(PINK, ball([0, 1.36, 0], [0.26, 0.16, 0.26])),
    ...knit(PINK, ball([1, 1, 0], [0.17, 0.12, 0.17])),
  ];
}

function cupcake(): Patch[] {
  const paper = spun([0, -0.6, 0], [[0.95, 0.25], [0.86, -0.2], [0.76, -0.62], [0.7, -0.75]]);
  const drip = (s: number) => 0.05 * Math.sin(s * Math.PI * 2 * 7);
  const low = spun([0, -0.35, 0], [[0.72, 0.42], [1.02, 0.3], [1.1, 0.05], [1, -0.12]]);
  const mid = spun([0, 0.1, 0], [[0.45, 0.42], [0.76, 0.3], [0.84, 0.08], [0.74, -0.06]]);
  const top = spun([0, 0.52, 0], [[0.03, 0.5], [0.3, 0.34], [0.52, 0.12], [0.46, -0.04]]);
  const sprinkle = (f: Surface, s: number, t: number) => decal(f, s, t, 0.028, 0.16);
  return [
    ...knit(PINK, slices(paper, 6)),
    ...knit(CREAM, slices(low, 4, 0, 1, 0.1, drip)),
    ...knit(CREAM, slices(mid, 3, 0, 1, 0.2)),
    ...knit(CREAM, slices(top, 2, 0, 1, 0.25)),
    ...knit(RED, ball([0, 1.14, 0], [0.23, 0.22, 0.23])),
    ...knit(SKY, [sprinkle(low, 0.02, 0.5), sprinkle(low, 0.36, 0.5), sprinkle(low, 0.69, 0.5)], 1),
    ...knit(YELLOW, [sprinkle(low, 0.18, 0.5), sprinkle(low, 0.52, 0.5), sprinkle(low, 0.86, 0.5)], 1),
  ];
}

function mushroom(): Patch[] {
  const cap = spun([0, 0.25, 0], [[0.02, 0.98], [0.55, 0.86], [1.02, 0.45], [1.22, 0], [1.1, -0.17]]);
  const gills = spun([0, 0.25, 0], [[1.08, -0.16], [0.7, -0.1], [0.36, -0.03]]);
  const stem = spun([0, -0.35, 0], [[0.36, 0.58], [0.37, 0.1], [0.46, -0.4], [0.58, -0.72], [0.44, -0.86]]);
  return [
    ...knit(RED, slices(cap, 5, 0, 1, 0.1)),
    ...knit(BROWN, slices(gills, 3)),
    ...knit(CREAM, slices(stem, 3, 0, 1, 0.17)),
    ...knit(CREAM, [0, 0.2, 0.4, 0.6, 0.8].map((s, i) => decal(cap, s, i % 2 ? 0.44 : 0.6, i % 2 ? 0.05 : 0.036, i % 2 ? 0.1 : 0.09)), 1),
    ...knit(LIME, [0.12, 0.5, 0.82].map((s) => ball([Math.sin(s * 6.283) * 0.72, -1.16, Math.cos(s * 6.283) * 0.72], [0.2, 0.15, 0.2]))),
  ];
}

function snowman(): Patch[] {
  const c0: V3 = [0, -0.75, 0];
  const r0: V3 = [0.82, 0.72, 0.82];
  const c1: V3 = [0, 0.25, 0];
  const r1: V3 = [0.6, 0.54, 0.6];
  const c2: V3 = [0, 0.98, 0];
  const r2: V3 = [0.44, 0.42, 0.44];
  const scarf = spun([0, 0.66, 0], [[0.4, 0.13], [0.53, 0.08], [0.55, -0.05], [0.44, -0.12]]);
  const brim = spun([0, 1.27, 0], [[0.3, 0.05], [0.56, 0.05], [0.58, -0.02], [0.3, -0.04]], false);
  const hat = spun([0, 1.3, 0], [[0, 0.48], [0.31, 0.48], [0.34, 0.4], [0.32, 0]], false);
  return [
    ...knit(CREAM, slices(ball(c0, r0), 4, 0, 1, 0.125)),
    ...knit(CREAM, slices(ball(c1, r1), 3, 0, 1, 0.17)),
    ...knit(CREAM, slices(ball(c2, r2), 2, 0, 1, 0.25)),
    ...knit(RED, slices(scarf, 2, 0, 1, 0.25)),
    ...knit(RED, tube([[0.25, 0.62, 0.5], [0.34, 0.4, 0.64], [0.36, 0.05, 0.66]], [0.12, 0.13, 0.12], 0.45)),
    ...knit(CHARCOAL, [brim, ...slices(hat, 2, 0, 1, 0.25)]),
    ...knit(ORANGE, tube([[0, 0.98, 0.38], [0, 0.97, 0.6], [0, 0.95, 0.85]], [0.12, 0.08, 0])),
    ...knit(CHARCOAL, [spot(c2, r2, 0.075, 20, 0.15), spot(c2, r2, -0.075, 20, 0.15)], 1),
    ...knit(GREEN, [spot(c1, r1, 0, 8, 0.16), spot(c1, r1, 0, -30, 0.16), spot(c0, r0, 0, 22, 0.13)], 1),
  ];
}

function teapot(): Patch[] {
  const pot = spun([0, -0.15, 0], [[0.42, 0.68], [0.85, 0.46], [1.02, 0], [0.88, -0.48], [0.56, -0.72]]);
  const lid = spun([0, 0.5, 0], [[0.04, 0.27], [0.28, 0.21], [0.48, 0.05], [0.5, -0.02]]);
  const spout = tube([[0.85, -0.3, 0], [1.2, -0.18, 0], [1.34, 0.2, 0], [1.6, 0.48, 0]], [0.28, 0.22, 0.16, 0.14]);
  const handle = tube([[-0.8, 0.3, 0], [-1.25, 0.42, 0], [-1.5, 0.08, 0], [-1.3, -0.35, 0], [-0.82, -0.45, 0]], [0.12, 0.13, 0.13, 0.13, 0.12]);
  const foot = spun([0, -0.86, 0], [[0.52, 0.04], [0.62, -0.05], [0.62, -0.16]]);
  return [
    ...knit(SKY, slices(pot, 6, 0, 1, 0.083)),
    ...knit(CREAM, slices(lid, 2, 0, 1, 0.25)),
    ...knit(YELLOW, ball([0, 0.88, 0], [0.16, 0.15, 0.16])),
    ...knit(SKY, [part(spout, 0, 1, 0, 0.55), part(spout, 0, 1, 0.55, 1)]),
    ...knit(CREAM, [part(handle, 0, 1, 0, 0.5), part(handle, 0, 1, 0.5, 1)]),
    ...knit(CREAM, slices(foot, 2, 0, 1, 0.25)),
    ...knit(PINK, [0, 0.12, 0.88, 0.38, 0.5, 0.62].map((s, i) => decal(pot, s, 0.5, 0.045, i % 3 ? 0.09 : 0.11, (a) => 0.85 + 0.22 * Math.cos(a * 5))), 1),
  ];
}

function duck(): Patch[] {
  const bc: V3 = [0, -0.4, 0];
  const br: V3 = [0.8, 0.62, 1.02];
  const hc: V3 = [0, 0.52, 0.52];
  const hr: V3 = [0.5, 0.48, 0.5];
  return [
    ...knit(YELLOW, slices(ball(bc, br), 4, 0, 1, 0.125)),
    ...knit(YELLOW, slices(ball(hc, hr), 2, 0, 1, 0.25)),
    ...knit(ORANGE, ball([0, 0.42, 1.08], [0.24, 0.09, 0.26])),
    ...knit(CHARCOAL, [spot(hc, hr, 0.1, 16, 0.15), spot(hc, hr, -0.1, 16, 0.15)], 1),
    ...knit(CREAM, [spot(bc, br, 0.27, 8, 0.6, 0.42), spot(bc, br, -0.27, 8, 0.6, 0.42)], 1),
    ...knit(YELLOW, tube([[0, -0.2, -0.85], [0, 0.05, -1.1], [0, 0.35, -1.25]], [0.25, 0.17, 0])),
  ];
}

function house(): Patch[] {
  const [w, d, lo, hi, top] = [0.95, 0.75, -1, 0.15, 1.05];
  const box = (x: number, z: number): V3 => [x, 0, z];
  const wall = (a: V3, b: V3, l = lo, h = hi) => panel([a[0], h, a[2]], [b[0], h, b[2]], [b[0], l, b[2]], [a[0], l, a[2]]);
  const front = wall(box(-w, d), box(w, d));
  const back = wall(box(w, -d), box(-w, -d));
  const right = wall(box(w, d), box(w, -d));
  const left = wall(box(-w, -d), box(-w, d));
  const [e, f, drop] = [w + 0.16, d + 0.24, 0.06];
  const roof = panel([-e, top, 0.02], [e, top, 0.02], [e, hi - drop, f], [-e, hi - drop, f]);
  const rear = panel([e, top, -0.02], [-e, top, -0.02], [-e, hi - drop, -f], [e, hi - drop, -f]);
  const gable = (x: number) => panel([x, top - 0.1, 0], [x, top - 0.1, 0], [x, hi, -d * Math.sign(x)], [x, hi, d * Math.sign(x)]);
  const window = (g: Surface, s: number, t = 0.4) => decal(g, s, t, 0.13, 0.2, (a) => 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** 0.8);
  const chimney = spun([0.5, 0.75, -0.32], [[0, 0.62], [0.17, 0.62], [0.17, 0.5], [0.17, -0.2]], false);
  return [
    ...knit(CREAM, [part(front, 0, 0.5), part(front, 0.5, 1), part(back, 0, 0.5), part(back, 0.5, 1), right, left]),
    ...knit(CREAM, [gable(w), gable(-w)]),
    ...knit(RED, [part(roof, 0, 0.5), part(roof, 0.5, 1), part(rear, 0, 0.5), part(rear, 0.5, 1)]),
    ...knit(BROWN, slices(chimney, 2, 0, 1, 0.25)),
    ...knit(GREEN, part(front, 0.4, 0.6, 0.38, 0.98), 1),
    ...knit(SKY, [window(front, 0.2), window(front, 0.8), window(back, 0.28), window(back, 0.72), window(right, 0.5), window(left, 0.5)], 1),
    ...knit(LIME, [ball([-0.75, -0.9, 1.05], [0.25, 0.22, 0.22]), ball([0.75, -0.9, 1.05], [0.25, 0.22, 0.22])]),
  ];
}

function rocket(): Patch[] {
  const hull = spun([0, 0, 0], [[0.3, 0.95], [0.5, 0.5], [0.58, 0], [0.54, -0.5], [0.4, -0.95]]);
  const nose = spun([0, 0.95, 0], [[0.01, 0.62], [0.13, 0.4], [0.23, 0.18], [0.31, 0]]);
  const bell = spun([0, -0.95, 0], [[0.36, 0.02], [0.42, -0.1], [0.46, -0.26]]);
  const fin = (k: number) => {
    const [x, z] = [Math.sin((k / 3) * Math.PI * 2 + Math.PI), Math.cos((k / 3) * Math.PI * 2 + Math.PI)];
    return tube([[x * 0.45, -0.3, z * 0.45], [x * 0.82, -0.72, z * 0.82], [x * 0.95, -1.15, z * 0.95], [x * 0.92, -1.42, z * 0.92]], [0.06, 0.16, 0.14, 0]);
  };
  const flame = spun([0, -1.2, 0], [[0.3, 0.02], [0.33, -0.16], [0.2, -0.42], [0.01, -0.7]]);
  return [
    ...knit(CREAM, [...slices(hull, 4, 0, 0.5, 0.125), ...slices(hull, 4, 0.5, 1, 0.125)]),
    ...knit(RED, slices(nose, 2, 0, 1, 0.25)),
    ...knit(CHARCOAL, slices(bell, 2, 0, 1, 0.25)),
    ...knit(RED, [fin(0.5), fin(1.5), fin(2.5)]),
    ...knit(ORANGE, slices(flame, 2, 0, 1, 0.25)),
    ...knit(BLUE, [decal(hull, 0, 0.3, 0.1, 0.13), decal(hull, 0.5, 0.3, 0.1, 0.13)], 1),
    ...knit(YELLOW, [decal(hull, 0, 0.3, 0.05, 0.07), decal(hull, 0.5, 0.3, 0.05, 0.07)], 2),
    ...knit(RED, slices(hull, 2, 0.66, 0.78, 0.25), 1),
  ];
}

function turtle(): Patch[] {
  const c: V3 = [0, -0.2, -0.1];
  const r: V3 = [0.95, 0.8, 1.1];
  const shell = ball(c, r);
  const belly = spun([0, -0.2, -0.1], [[0.88, -0.02], [0.66, -0.2], [0.01, -0.26]]);
  const leg = (x: number, z: number) => tube([[x * 0.55, -0.25, z * 0.6 - 0.1], [x * 0.95, -0.4, z * 0.9 - 0.1], [x * 1.12, -0.68, z * 1.02 - 0.1], [x * 1.12, -0.78, z * 1.02 - 0.1]], [0.2, 0.23, 0.22, 0]);
  const hc: V3 = [0, 0.12, 1.38];
  const hr: V3 = [0.36, 0.34, 0.38];
  const hex = (a: number) => 1 / Math.cos((((a % (Math.PI / 3)) + Math.PI / 3) % (Math.PI / 3)) - Math.PI / 6) ** 0.9;
  return [
    ...knit(GREEN, slices(shell, 6, 0, 0.5, 0.083)),
    ...knit(YELLOW, slices(belly, 2, 0, 1, 0.25)),
    ...knit(LIME, [leg(1, 1), leg(-1, 1), leg(1, -0.85), leg(-1, -0.85)]),
    ...knit(LIME, slices(ball(hc, hr), 2, 0, 1, 0.25)),
    ...knit(LIME, tube([[0, -0.12, 0.8], [0, -0.06, 1.05], [0, 0.03, 1.25]], [0.24, 0.22, 0.2])),
    ...knit(LIME, tube([[0, -0.3, -1.1], [0, -0.33, -1.35], [0, -0.42, -1.6]], [0.14, 0.09, 0])),
    ...knit(CHARCOAL, [spot(hc, hr, 0.12, 20, 0.17), spot(hc, hr, -0.12, 20, 0.17)], 1),
    ...knit(BROWN, spot(c, r, 0, 90, 0.36, 0.36, hex), 1),
    ...knit(BROWN, [0, 1, 2, 3, 4, 5].map((i) => spot(c, r, i / 6, 36, 0.27, 0.24, hex)), 1),
  ];
}

function iceCream(): Patch[] {
  const cone = spun([0, -0.7, 0], [[0.62, 0.55], [0.42, 0.02], [0.2, -0.56], [0.02, -1.02]]);
  const cuff = spun([0, -0.12, 0], [[0.62, 0.1], [0.72, 0.04], [0.7, -0.1], [0.58, -0.14]]);
  const scoop = (c: V3, r: number) => ball(c, [r, r * 0.92, r]);
  const a: V3 = [-0.36, 0.3, 0.12];
  const b: V3 = [0.4, 0.32, -0.06];
  const t: V3 = [0.02, 0.92, 0];
  const chip = (c: V3, r: number, lon: number, lat: number) => spot(c, [r, r * 0.92, r], lon, lat, 0.2, 0.13);
  return [
    ...knit(ORANGE, [...slices(cone, 4, 0, 0.5, 0.125), ...slices(cone, 3, 0.5, 1)]),
    ...knit(BROWN, slices(cuff, 2, 0, 1, 0.25)),
    ...knit(PINK, slices(scoop(a, 0.52), 3, 0, 1, 0.1)),
    ...knit(PURPLE, slices(scoop(b, 0.5), 3, 0, 1, 0.1)),
    ...knit(CREAM, slices(scoop(t, 0.5), 3, 0, 1, -0.17)),
    ...knit(RED, ball([0.02, 1.5, 0], [0.19, 0.18, 0.19])),
    ...knit(SKY, [chip(t, 0.5, 0.05, 25), chip(t, 0.5, 0.38, 20), chip(t, 0.5, 0.72, 25)], 1),
    ...knit(YELLOW, [chip(a, 0.52, 0.9, 10), chip(b, 0.5, 0.1, 5), chip(b, 0.5, 0.4, 10)], 1),
  ];
}

function robot(): Patch[] {
  /** The front, right, back, left and top of a box. */
  const box = (y: number, [w, h, d]: V3): Surface[] => {
    const [t, b] = [y + h, y - h];
    return [
      panel([-w, t, d], [w, t, d], [w, b, d], [-w, b, d], 0.05),
      panel([w, t, d], [w, t, -d], [w, b, -d], [w, b, d], 0.05),
      panel([w, t, -d], [-w, t, -d], [-w, b, -d], [w, b, -d], 0.05),
      panel([-w, t, -d], [-w, t, d], [-w, b, d], [-w, b, -d], 0.05),
      panel([-w, t, -d], [w, t, -d], [w, t, d], [-w, t, d], 0.05),
    ];
  };
  const head = box(0.88, [0.55, 0.4, 0.45]);
  const body = box(-0.2, [0.68, 0.56, 0.48]);
  const arm = (s: number) => tube([[0.72 * s, 0.1, 0], [1.05 * s, 0.02, 0.02], [1.15 * s, -0.35, 0.1], [1.12 * s, -0.68, 0.22]], [0.17, 0.17, 0.15, 0.14]);
  const leg = (s: number) => tube([[0.34 * s, -0.72, 0], [0.34 * s, -0.95, 0], [0.34 * s, -1.25, 0]], [0.19, 0.18, 0.18]);
  const square = (a: number) => 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** 0.8;
  return [
    ...knit(SKY, head),
    ...knit(BLUE, body),
    ...knit(YELLOW, [decal(head[0], 0.28, 0.4, 0.14, 0.18), decal(head[0], 0.72, 0.4, 0.14, 0.18)], 1),
    ...knit(CHARCOAL, decal(head[0], 0.5, 0.8, 0.26, 0.07, square), 1),
    ...knit(CREAM, decal(body[0], 0.5, 0.45, 0.32, 0.28, square), 1),
    ...knit(RED, [decal(body[0], 0.34, 0.42, 0.09, 0.11), decal(body[0], 0.66, 0.42, 0.09, 0.11)], 2),
    ...knit(ORANGE, [part(arm(1), 0, 1, 0, 0.55), part(arm(1), 0, 1, 0.55, 1), part(arm(-1), 0, 1, 0, 0.55), part(arm(-1), 0, 1, 0.55, 1)]),
    ...knit(YELLOW, [ball([1.12, -0.82, 0.26], [0.2, 0.19, 0.2]), ball([-1.12, -0.82, 0.26], [0.2, 0.19, 0.2])]),
    ...knit(ORANGE, [leg(1), leg(-1)]),
    ...knit(BLUE, [ball([0.36, -1.36, 0.1], [0.28, 0.17, 0.38]), ball([-0.36, -1.36, 0.1], [0.28, 0.17, 0.38])]),
    ...knit(CHARCOAL, tube([[0, 1.28, 0], [0, 1.42, 0], [0, 1.58, 0]], [0.06, 0.05, 0.05])),
    ...knit(RED, ball([0, 1.68, 0], [0.15, 0.15, 0.15])),
  ];
}

function castle(): Patch[] {
  const wall = (a: [number, number], b: [number, number]) =>
    panel([a[0], -0.1, a[1]], [b[0], -0.1, b[1]], [b[0], -1.1, b[1]], [a[0], -1.1, a[1]]);
  const k = 0.95;
  const walls = [wall([-k, k], [k, k]), wall([k, k], [k, -k]), wall([k, -k], [-k, -k]), wall([-k, -k], [-k, k])];
  const corners: [number, number][] = [[k, k], [k, -k], [-k, -k], [-k, k]];
  const tower = (x: number, z: number) => spun([x, 0, z], [[0.36, 0.28], [0.31, 0.12], [0.3, -0.4], [0.34, -1.12]]);
  const roof = (x: number, z: number) => spun([x, 0.28, z], [[0.01, 0.72], [0.22, 0.32], [0.43, -0.04]], false);
  const keep = spun([0, 0, 0], [[0.56, 0.75], [0.5, 0.55], [0.5, -0.2], [0.52, -1.1]]);
  const top = spun([0, 0.75, 0], [[0.01, 0.8], [0.32, 0.36], [0.66, -0.05]], false);
  const square = (a: number) => 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** 0.8;
  return [
    ...knit(CREAM, walls),
    ...knit(SKY, corners.flatMap(([x, z]) => slices(tower(x, z), 2, 0, 1, Math.atan2(x, z) / (Math.PI * 2) + 0.25))),
    ...knit(RED, corners.map(([x, z]) => roof(x, z))),
    ...knit(CREAM, slices(keep, 4, 0, 1, 0.125)),
    ...knit(PURPLE, slices(top, 3, 0, 1, 0.17)),
    ...knit(BROWN, decal(walls[0], 0.5, 0.62, 0.16, 0.3, square), 1),
    ...knit(YELLOW, [decal(walls[1], 0.5, 0.5, 0.1, 0.2), decal(walls[2], 0.5, 0.5, 0.1, 0.2), decal(walls[3], 0.5, 0.5, 0.1, 0.2)], 1),
    ...knit(YELLOW, [decal(keep, 0, 0.22, 0.06, 0.1), decal(keep, 0.5, 0.22, 0.06, 0.1)], 1),
  ];
}

function balloon(): Patch[] {
  const bag = spun([0, 0, 0], [[0.02, 1.6], [0.62, 1.44], [1.03, 0.95], [1.02, 0.4], [0.68, -0.15], [0.34, -0.5]]);
  const basket = spun([0, -1.15, 0], [[0.33, 0.18], [0.32, 0], [0.27, -0.28], [0.01, -0.32]]);
  const rim = spun([0, -0.95, 0], [[0.29, 0.06], [0.39, 0.04], [0.39, -0.05], [0.31, -0.07]]);
  const rope = (a: number) => {
    const [x, z] = [Math.sin(a), Math.cos(a)];
    return tube([[x * 0.33, -0.45, z * 0.33], [x * 0.33, -0.7, z * 0.33], [x * 0.34, -0.95, z * 0.34]], [0.035, 0.035, 0.035]);
  };
  const star = (a: number) => 0.85 + 0.25 * Math.cos(a * 5 + Math.PI / 2);
  return [
    ...slices(bag, 8, 0, 0.52).flatMap((f, i) => knit(i % 2 ? YELLOW : RED, f)),
    ...slices(bag, 8, 0.52, 1).flatMap((f, i) => knit(i % 2 ? ORANGE : PURPLE, f)),
    ...knit(CREAM, [0.0625, 0.3125, 0.5625, 0.8125].map((s) => decal(bag, s, 0.42, 0.055, 0.1, star)), 1),
    ...knit(BROWN, slices(basket, 3, 0, 1, 0.17)),
    ...knit(GREEN, slices(rim, 2, 0, 1, 0.25)),
    ...knit(CHARCOAL, [0.8, 2.37, 3.94, 5.51].map(rope)),
  ];
}

function octopus(): Patch[] {
  const c: V3 = [0, 0.5, 0];
  const r: V3 = [0.82, 0.92, 0.78];
  const leg = (k: number) => {
    const a = ((k + 0.5) / 8) * Math.PI * 2;
    const [x, z] = [Math.sin(a), Math.cos(a)];
    const lift = k % 2 ? 0.12 : -0.05;
    return tube([[x * 0.4, -0.12, z * 0.4], [x * 0.75, -0.55, z * 0.75], [x * 1.08, -0.88, z * 1.08], [x * 1.42, -0.82 + lift, z * 1.42], [x * 1.55, -0.45 + lift, z * 1.55]], [0.26, 0.24, 0.2, 0.15, 0]);
  };
  const legs = [0, 1, 2, 3, 4, 5, 6, 7].map(leg);
  return [
    ...knit(PURPLE, slices(ball(c, r), 5, 0, 1, 0.1)),
    ...knit(PURPLE, legs.map((f) => part(f, 0, 1, 0, 0.5))),
    ...knit(PINK, legs.map((f) => part(f, 0, 1, 0.5, 1))),
    ...knit(CREAM, [spot(c, r, 0.075, 8, 0.26, 0.28), spot(c, r, -0.075, 8, 0.26, 0.28)], 1),
    ...knit(CHARCOAL, [spot(c, r, 0.07, 6, 0.12, 0.14), spot(c, r, -0.07, 6, 0.12, 0.14)], 2),
    ...knit(SKY, [spot(c, r, 0.27, 38, 0.2), spot(c, r, 0.52, 25, 0.26), spot(c, r, 0.74, 42, 0.18)], 1),
  ];
}

function bee(): Patch[] {
  const body = tube([[0, 0, 0.75], [0, 0.04, 0.35], [0, 0.04, -0.1], [0, 0, -0.6], [0, -0.06, -1.05]], [0.42, 0.66, 0.74, 0.56, 0]);
  const hc: V3 = [0, 0.14, 1.02];
  const hr: V3 = [0.5, 0.48, 0.44];
  const wing = (s: number, z: number, l: number) => tube([[s * 0.25, 0.55, z], [s * (0.25 + l * 0.5), 0.6 + l * 0.55, z - 0.04], [s * (0.25 + l), 0.6 + l * 0.95, z - 0.1], [s * (0.3 + l * 1.3), 0.6 + l * 1.1, z - 0.14]], [0.08, l * 0.42, l * 0.45, 0], 0.22);
  const feeler = (s: number) => tube([[0.17 * s, 0.52, 1.12], [0.24 * s, 0.78, 1.22], [0.34 * s, 0.92, 1.36]], [0.05, 0.045, 0.045]);
  const leg = (s: number, z: number) => tube([[0.35 * s, -0.45, z], [0.5 * s, -0.7, z], [0.52 * s, -0.95, z + 0.06]], [0.09, 0.08, 0]);
  return [
    ...[0, 0.2, 0.4, 0.6, 0.8].flatMap((t, i) => knit(i % 2 ? CHARCOAL : YELLOW, slices(body, i === 4 ? 1 : 3, t, t + 0.2, 0.17))),
    ...knit(YELLOW, slices(ball(hc, hr), 2, 0, 1, 0.25)),
    ...knit(CHARCOAL, [spot(hc, hr, 0.1, 12, 0.18, 0.24), spot(hc, hr, -0.1, 12, 0.18, 0.24)], 1),
    ...knit(PINK, [spot(hc, hr, 0.13, -26, 0.15, 0.12), spot(hc, hr, -0.13, -26, 0.15, 0.12)], 1),
    ...knit(SKY, [wing(1, 0.15, 0.62), wing(-1, 0.15, 0.62), wing(1, -0.5, 0.42), wing(-1, -0.5, 0.42)]),
    ...knit(CHARCOAL, [feeler(1), feeler(-1)]),
    ...knit(ORANGE, [leg(1, 0.3), leg(-1, 0.3), leg(1, -0.2), leg(-1, -0.2)]),
  ];
}

function whale(): Patch[] {
  const c: V3 = [0, 0, 0.2];
  const r: V3 = [0.88, 0.78, 1.15];
  const body = ball(c, r);
  const tail = tube([[0, 0.02, -0.75], [0, 0.12, -1.15], [0, 0.42, -1.48], [0, 0.62, -1.6]], [0.45, 0.3, 0.17, 0.1]);
  const fluke = (s: number) => tube([[0.02 * s, 0.6, -1.58], [0.35 * s, 0.76, -1.72], [0.72 * s, 0.8, -1.95]], [0.12, 0.2, 0], 0.5);
  const fin = (s: number) => tube([[0.72 * s, -0.3, 0.5], [1.08 * s, -0.48, 0.35], [1.35 * s, -0.55, 0.05]], [0.18, 0.2, 0], 0.5);
  const jet = (x: number, z: number) => tube([[0, 0.76, 0.3], [x * 0.25, 1.1, 0.3 + z * 0.25], [x * 0.75, 1.32, 0.3 + z * 0.75], [x, 1.12, 0.3 + z]], [0.08, 0.09, 0.11, 0]);
  return [
    ...knit(BLUE, slices(body, 6, 0, 0.58, 0.083)),
    ...knit(CREAM, slices(body, 4, 0.58, 1, 0.125)),
    ...knit(BLUE, [part(tail, 0, 0.5), part(tail, 0.5, 1)]),
    ...knit(BLUE, [fluke(1), fluke(-1)]),
    ...knit(PURPLE, [fin(1), fin(-1)]),
    ...knit(CHARCOAL, [spot(c, r, 0.13, 6, 0.09, 0.12), spot(c, r, -0.13, 6, 0.09, 0.12)], 1),
    ...knit(PINK, [spot(c, r, 0.1, -10, 0.1, 0.08), spot(c, r, -0.1, -10, 0.1, 0.08)], 1),
    ...knit(SKY, [spot(c, r, 0.3, 42, 0.2, 0.16), spot(c, r, 0.45, 36, 0.17), spot(c, r, 0.68, 40, 0.22, 0.16)], 1),
    ...knit(SKY, [jet(0.5, 0), jet(-0.5, 0), jet(0, -0.5)]),
  ];
}

function train(): Patch[] {
  const boiler = tube([[0, 0, 1.2], [0, 0, 0.7], [0, 0, 0.2], [0, 0, -0.3]], [0.5, 0.52, 0.52, 0.5]);
  const face = ball([0, 0, 1.2], [0.5, 0.5, 0.12]);
  const [w, hi, lo, f, b] = [0.62, 0.72, -0.55, -0.3, -1.25];
  const side = [panel([w, hi, f], [w, hi, b], [w, lo, b], [w, lo, f]), panel([-w, hi, b], [-w, hi, f], [-w, lo, f], [-w, lo, b])];
  const rear = panel([w, hi, b], [-w, hi, b], [-w, lo, b], [w, lo, b]);
  const front = panel([-w, hi, f], [w, hi, f], [w, lo, f], [-w, lo, f]);
  const roof = ball([0, hi + 0.04, (f + b) / 2], [0.78, 0.2, 0.66]);
  const stack = spun([0, 0.45, 0.85], [[0.27, 0.62], [0.2, 0.4], [0.15, 0.2], [0.17, 0]]);
  const wheel = (s: number, z: number, r: number) => ball([s * 0.58, -0.98 + r, z], [0.12, r, r]);
  const square = (a: number) => 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** 0.8;
  return [
    ...knit(GREEN, [...slices(boiler, 3, 0, 0.5, 0.17), ...slices(boiler, 3, 0.5, 1, 0.17)]),
    ...knit(CHARCOAL, [part(face, -0.25, 0), part(face, 0, 0.25)]),
    ...knit(YELLOW, spot([0, 0, 1.2], [0.5, 0.5, 0.12], 0, 0, 0.4), 1),
    ...knit(RED, [...side, rear, front]),
    ...knit(SKY, [decal(side[0], 0.5, 0.3, 0.26, 0.17, square), decal(side[1], 0.5, 0.3, 0.26, 0.17, square), decal(rear, 0.5, 0.3, 0.24, 0.17, square)], 1),
    ...knit(CHARCOAL, slices(roof, 2, 0, 1, 0)),
    ...knit(CHARCOAL, slices(stack, 2, 0, 1, 0.25)),
    ...knit(YELLOW, ball([0, 0.55, 0.25], [0.2, 0.22, 0.2])),
    ...knit(ORANGE, [wheel(1, 0.9, 0.3), wheel(-1, 0.9, 0.3), wheel(1, 0.2, 0.3), wheel(-1, 0.2, 0.3), wheel(1, -0.75, 0.42), wheel(-1, -0.75, 0.42)]),
    ...knit(RED, panel([-0.4, -0.42, 1.2], [0.4, -0.42, 1.2], [0.58, -0.95, 1.55], [-0.58, -0.95, 1.55], 0.04)),
  ];
}

function owl(): Patch[] {
  const c: V3 = [0, 0.05, 0];
  const r: V3 = [0.86, 1.12, 0.74];
  const tuft = (s: number) => tube([[0.4 * s, 0.9, 0.12], [0.52 * s, 1.15, 0.12], [0.62 * s, 1.42, 0.1]], [0.22, 0.14, 0], 0.7);
  const foot = (s: number) => ball([0.3 * s, -1.08, 0.3], [0.2, 0.12, 0.28]);
  const branch = tube([[-1.4, -1.28, 0.05], [-0.5, -1.22, 0.1], [0.5, -1.26, 0.1], [1.4, -1.16, 0]], [0.13, 0.15, 0.15, 0.12]);
  const wing = (s: number) => spot(c, r, 0.27 * s, -8, 0.36, 0.62, (a) => 1 - 0.15 * Math.sin(a));
  const feather = (s: number, lat: number) => spot(c, r, 0.27 * s, lat, 0.2, 0.13);
  const body = ball(c, r);
  return [
    ...knit(BROWN, [...slices(body, 4, 0, 0.5, 0.125), ...slices(body, 4, 0.5, 1, 0.125)]),
    ...knit(BROWN, [tuft(1), tuft(-1)]),
    ...knit(CREAM, [spot(c, r, 0.065, 27, 0.32, 0.27), spot(c, r, -0.065, 27, 0.32, 0.27)], 1),
    ...knit(CHARCOAL, [spot(c, r, 0.06, 27, 0.14, 0.13), spot(c, r, -0.06, 27, 0.14, 0.13)], 2),
    ...knit(ORANGE, tube([[0, 0.38, 0.68], [0, 0.32, 0.86], [0, 0.16, 0.95]], [0.12, 0.1, 0])),
    ...knit(ORANGE, spot(c, r, 0, -24, 0.42, 0.42), 1),
    ...knit(YELLOW, [spot(c, r, -0.03, -14, 0.1, 0.07), spot(c, r, 0.03, -14, 0.1, 0.07), spot(c, r, 0, -30, 0.13, 0.08)], 2),
    ...knit(PURPLE, [wing(1), wing(-1)], 1),
    ...knit(PINK, [feather(1, 6), feather(1, -20), feather(-1, 6), feather(-1, -20)], 2),
    ...knit(YELLOW, [foot(1), foot(-1)]),
    ...knit(GREEN, [part(branch, 0, 1, 0, 0.5), part(branch, 0, 1, 0.5, 1)]),
  ];
}

export const MODELS: YarnModel[] = [
  { id: 'cactus', name: 'Cactus', patches: cactus() },
  { id: 'duck', name: 'Duck', patches: duck() },
  { id: 'mushroom', name: 'Mushroom', patches: mushroom() },
  { id: 'cat', name: 'Cat', patches: cat() },
  { id: 'snowman', name: 'Snowman', patches: snowman() },
  { id: 'cupcake', name: 'Cupcake', patches: cupcake() },
  { id: 'globe', name: 'Globe', patches: globe() },
  { id: 'teapot', name: 'Teapot', patches: teapot() },
  { id: 'rocket', name: 'Rocket', patches: rocket() },
  { id: 'house', name: 'House', patches: house() },
  { id: 'turtle', name: 'Turtle', patches: turtle() },
  { id: 'icecream', name: 'Ice cream', patches: iceCream() },
  { id: 'robot', name: 'Robot', patches: robot() },
  { id: 'castle', name: 'Castle', patches: castle() },
  { id: 'balloon', name: 'Balloon', patches: balloon() },
  { id: 'octopus', name: 'Octopus', patches: octopus() },
  { id: 'bee', name: 'Bee', patches: bee() },
  { id: 'whale', name: 'Whale', patches: whale() },
  { id: 'train', name: 'Train', patches: train() },
  { id: 'owl', name: 'Owl', patches: owl() },
];
