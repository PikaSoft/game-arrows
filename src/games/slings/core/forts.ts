import { Builder } from './builder';

export interface Landmark {
  name: string;
  build(b: Builder): void;
}

/** Forts built by hand. They stand on x from about 18 to 37. */
export const LANDMARKS: Landmark[] = [
  {
    name: 'The Barn',
    build(b) {
      // A stepped heap of straw bales with a room in the middle.
      for (const x of [20.5, 30.5]) b.block(x, 0, 2, 1.2, 'straw');
      for (const x of [22.7, 28.3]) b.crates(x, 0, 1.2, 2, 'straw');
      const top = b.beam(25.5, 2.4, 7.2, 'wood');
      for (const x of [23.5, 25.5, 27.5]) b.block(x, top, 1.9, 1, 'straw');
      b.block(25.5, top + 1, 3, 0.9, 'straw');
      b.fox(24.6, 0);
      b.fox(26.5, 0);
      b.fox(25.5, top + 1.9);
    },
  },
  {
    name: 'The Bridge',
    build(b) {
      const bank = b.mound(20.5, 3.6, 3);
      b.mound(33.5, 4, 3);
      b.post(24.6, 0, 3, 'wood');
      b.post(29.2, 0, 3, 'wood');
      b.post(26.9, 0, 3, 'wood');
      b.beam(23.9, bank, 5.9, 'wood');
      b.beam(29.9, bank, 5.9, 'wood');
      const deck = bank + 0.5;
      const roof = b.storey([25.4, 28.4], deck, 2, 'wood', 'wood');
      b.fox(26.9, deck);
      b.fox(26.9, roof);
      b.fox(25.7, 0);
      b.fox(34, 3);
    },
  },
  {
    name: 'The Castle',
    build(b) {
      for (const x of [21, 32]) {
        const top = b.crates(x, 0, 1.6, 4, 'stone');
        const t = b.beam(x, top, 2.6, 'wood');
        b.fox(x, t);
      }
      const wall = b.storey([24, 26.5, 29], 0, 2.2, 'wood', 'stone');
      b.crates(24.2, wall, 0.9, 1, 'stone');
      b.crates(28.8, wall, 0.9, 1, 'stone');
      b.fox(25.25, 0);
      b.fox(27.75, 0);
      b.fox(26.5, wall);
    },
  },
  {
    name: 'The Pagoda',
    build(b) {
      let y = 0;
      for (const [half, h] of [
        [3, 2.2],
        [2.3, 2],
        [1.7, 1.9],
        [1.2, 1.8],
      ]) {
        const xs = half > 2 ? [27 - half, 27, 27 + half] : [27 - half, 27 + half];
        if (half <= 2) b.fox(27, y);
        else b.fox(27 + half / 2, y);
        y = b.storey(xs, y, h, 'wood', 'wood', 0.8);
      }
      b.crates(27, y, 0.8, 1, 'straw');
    },
  },
  {
    name: 'The Lighthouse',
    build(b) {
      const rock = b.mound(29, 5, 2);
      let y = b.crates(29, rock, 1.8, 3, 'stone');
      y = b.beam(29, y, 3.6, 'wood');
      b.fox(29, y);
      y = b.storey([27.7, 30.3], y, 1.9, 'straw', 'wood');
      b.crates(29, y, 0.9, 1, 'straw');
      b.fox(24.5, 0);
      b.crates(22.8, 0, 1.2, 2, 'wood');
      b.fox(34, 0);
    },
  },
  {
    name: 'The Dominoes',
    build(b) {
      for (let i = 0; i < 6; i++) b.block(20 + i * 1.9, 0, 0.6, 3.6, i % 2 ? 'wood' : 'stone');
      b.fox(31.6, 0);
      const y = b.storey([33, 36], 0, 2, 'straw', 'stone');
      b.fox(34.5, 0);
      b.fox(34.5, y);
    },
  },
  {
    name: 'The Standing Stones',
    build(b) {
      for (const x of [21, 26.8, 32.6]) {
        b.block(x - 1.4, 0, 0.9, 2.8, 'stone');
        b.block(x + 1.4, 0, 0.9, 2.8, 'stone');
        b.block(x, 2.8, 4.2, 0.8, 'stone');
        b.fox(x, 0);
      }
      b.fox(26.8, 3.6);
    },
  },
  {
    name: 'The Windmill',
    build(b) {
      let y = b.crates(28, 0, 2, 1, 'stone');
      y = b.crates(28, y, 1.7, 2, 'wood');
      y = b.crates(28, y, 1.4, 1, 'wood');
      y = b.beam(28, y, 7, 'wood');
      b.crates(25.2, y, 1, 1, 'straw');
      b.crates(30.8, y, 1, 1, 'straw');
      b.fox(28, y);
      const shed = b.storey([22, 24.6], 0, 1.9, 'wood', 'wood');
      b.fox(23.3, 0);
      b.crates(23.3, shed, 1, 1, 'straw');
      b.fox(32.5, 0);
    },
  },
  {
    name: 'The Steps',
    build(b) {
      for (let i = 0; i < 4; i++) {
        const x = 21.5 + i * 4;
        const y = b.mound(x, 4, 0.6 + i * 1.5);
        const top = b.storey([x - 1.3, x + 1.3], y, 1.8, i % 2 ? 'wood' : 'straw', i % 2 ? 'stone' : 'wood');
        b.fox(x, y);
        if (i === 1) b.crates(x, top, 1, 1, 'wood');
      }
    },
  },
  {
    name: 'The Stilt Village',
    build(b) {
      for (const [x, h, mat] of [
        [21, 3, 'wood'],
        [27, 4.4, 'wood'],
        [33, 3.4, 'straw'],
      ] as const) {
        const floor = b.storey([x - 1.3, x + 1.3], 0, h, mat, 'wood', 0.7);
        const roof = b.storey([x - 1.2, x + 1.2], floor, 1.8, 'wood', 'straw', 0.6);
        b.fox(x, floor);
        if (h > 4) b.fox(x, roof);
      }
    },
  },
  {
    name: 'The Galleon',
    build(b) {
      b.mound(21, 1.6, 2.2);
      b.mound(34.5, 1.6, 3.4);
      for (const x of [23.4, 26, 28.6, 31.2]) b.crates(x, 0, 1.1, 2, 'wood');
      const deck = b.beam(24.6, 2.2, 5, 'wood');
      b.beam(30, 2.2, 5, 'wood');
      const cabin = b.storey([29.6, 32], deck, 1.9, 'wood', 'wood');
      b.fox(30.8, deck);
      b.fox(30.8, cabin);
      const nest = b.crates(26, deck, 1.1, 4, 'wood');
      b.fox(26, b.beam(26, nest, 3, 'wood'));
      b.fox(24.7, 0);
      b.fox(27.3, 0);
    },
  },
  {
    name: 'The Vault',
    build(b) {
      const inner = b.storey([26, 29], 0, 2, 'stone', 'stone');
      b.fox(27.5, 0);
      b.fox(27.5, inner);
      for (const x of [23.6, 31.4]) b.crates(x, 0, 1.4, 3, 'stone');
      const lid = b.block(27.5, 4.2, 9.4, 0.6, 'wood');
      b.crates(24, lid, 1, 1, 'stone');
      b.crates(31, lid, 1, 1, 'stone');
      b.fox(27.5, lid);
    },
  },
];
