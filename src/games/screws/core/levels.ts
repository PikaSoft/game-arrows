import { Rng } from '../../../shared/rng';
import { rateScrews, screwsSpecFor, ScrewsSpec, TUTORIAL_COUNT } from './difficulty';
import { dist2, inside, ScrewsSim } from './sim';
import { carelessClears, holding, luckOf, solveScrews } from './solver';
import { Move, PLATE_R, PlateSpec, Pt, SCREW_R, ScrewsLayout, ScrewsLevel } from './types';

const COLOURS = 7;
/** Physics steps the solver may spend on one candidate. */
const BUDGET = 60_000;
/** Stop looking for better candidates once this many are spent. */
const LEVEL_BUDGET = 150_000;
/** With nothing found after each of these, make do with one plate fewer. */
const GIVE_UP = 250_000;
/** Solved candidates to choose from. */
const CHOICES = 4;
/** Careless playouts to try before solving. If none clears, the board is most likely hopeless. */
const PROBES = 6;

/** Plate shapes as cores on the hole grid. Turned and mirrored at random. */
const SHAPES: { parts: Pt[][]; weight: number }[] = [
  { parts: [[[0, 0], [1, 0]]], weight: 1 },
  { parts: [[[0, 0], [2, 0]]], weight: 4 },
  { parts: [[[0, 0], [3, 0]]], weight: 4 },
  { parts: [[[0, 0], [4, 0]]], weight: 2 },
  { parts: [[[0, 0], [2, 2]]], weight: 2 },
  { parts: [[[0, 0], [2, 0], [0, 2]]], weight: 2 },
  { parts: [[[0, 0], [2, 0], [1, 1]]], weight: 1 },
  { parts: [[[0, 0], [1, 0], [1, 1], [0, 1]]], weight: 1 },
  { parts: [[[0, 0], [2, 0], [2, 1], [0, 1]]], weight: 1 },
  { parts: [[[0, 0], [2, 0]], [[0, 0], [0, 2]]], weight: 3 },
  { parts: [[[0, 0], [3, 0]], [[0, 0], [0, 1]]], weight: 2 },
];
const BAG = SHAPES.flatMap((s) => Array<Pt[][]>(s.weight).fill(s.parts));

/** Does this plate, at the start, lie over the point? */
const over = (p: PlateSpec, [x, y]: Pt) => p.parts.some((q) => inside(q, x, y) || dist2(q, x, y) < (PLATE_R + SCREW_R) * (PLATE_R + SCREW_R) - 1e-6);
const has = (list: Pt[], [x, y]: Pt) => list.some((p) => p[0] === x && p[1] === y);

/** Cores of two plates on one layer must not touch. */
function apart(a: PlateSpec, b: PlateSpec): boolean {
  const min = (PLATE_R * 2 + 0.05) * (PLATE_R * 2 + 0.05);
  // Check close points along both outlines, which also finds bars that cross.
  const dots = (q: Pt[]) => q.flatMap(([x, y], i): Pt[] => {
    const [u, v] = q[(i + 1) % q.length];
    return Array.from({ length: 9 }, (_, k): Pt => [x + ((u - x) * k) / 8, y + ((v - y) * k) / 8]);
  });
  const clear = (q: Pt[], r: Pt[]) => dots(r).every(([x, y]) => !inside(q, x, y) && dist2(q, x, y) >= min);
  return a.parts.every((q) => b.parts.every((r) => clear(q, r) && clear(r, q)));
}

function randomPlate(rng: Rng, spec: ScrewsSpec): PlateSpec {
  const shape = rng.pick(BAG);
  const flip = rng.next() < 0.5;
  const turns = rng.int(0, 3);
  const place = ([x, y]: Pt): Pt => {
    let p: Pt = flip ? [-x, y] : [x, y];
    for (let i = 0; i < turns; i++) p = [-p[1], p[0]];
    return p;
  };
  const parts = shape.map((q) => q.map(place));
  const all = parts.flat();
  const lo = (k: 0 | 1) => Math.min(...all.map((p) => p[k]));
  const hi = (k: 0 | 1) => Math.max(...all.map((p) => p[k]));
  const dx = rng.int(0, Math.max(0, spec.cols - 1 - hi(0) + lo(0))) - lo(0);
  const dy = rng.int(0, Math.max(0, spec.rows - 1 - hi(1) + lo(1))) - lo(1);
  const plate: PlateSpec = { layer: rng.int(0, spec.layers - 1), colour: 0, parts: parts.map((q) => q.map(([x, y]): Pt => [x + dx, y + dy])), holes: [] };
  // Corners always have a hole; so do some of the grid points between them.
  const corners = plate.parts.flat();
  for (let y = 0; y < spec.rows; y++) {
    for (let x = 0; x < spec.cols; x++) {
      if (has(corners, [x, y]) || (over(plate, [x, y]) && rng.next() < 0.45)) plate.holes.push([x, y]);
    }
  }
  return plate;
}

/** A random board that starts with every plate held by two or three screws. */
export function randomLayout(rng: Rng, spec: ScrewsSpec): ScrewsLayout | null {
  const { cols, rows } = spec;
  const plates: PlateSpec[] = [];
  for (let tries = 0; plates.length < spec.plates; tries++) {
    if (tries > spec.plates * 12) return null;
    const p = randomPlate(rng, spec);
    if (p.parts.flat().some(([x, y]) => x < 0 || y < 0 || x >= cols || y >= rows)) continue;
    if (plates.every((q) => q.layer !== p.layer || apart(p, q))) plates.push(p);
  }
  plates.sort((a, b) => a.layer - b.layer);
  const colours = rng.shuffle([...Array(COLOURS).keys()]);
  plates.forEach((p, i) => (p.colour = colours[i % COLOURS]));

  const grid: Pt[] = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) grid.push([x, y]);
  // A screw can start only where every plate over that spot has a hole.
  const fits = grid.filter((g) => plates.some((p) => over(p, g)) && plates.every((p) => !over(p, g) || has(p.holes, g)));
  const screws: Pt[] = [];
  for (const p of rng.shuffle(plates.slice())) {
    const want = p.holes.length > 2 && rng.next() < 0.3 ? 3 : 2;
    const free = rng.shuffle(p.holes.filter((h) => has(fits, h) && !has(screws, h)));
    let held = p.holes.filter((h) => has(screws, h)).length;
    while (held < want && free.length) {
      screws.push(free.pop()!);
      held++;
    }
    if (held < 2) return null;
  }
  const bare = rng.shuffle(grid.filter((g) => !plates.some((p) => over(p, g))));
  if (bare.length < spec.spares) return null;
  // Some spots under the plates have a hole too, to be uncovered later.
  const hidden = grid.filter((g) => plates.some((p) => over(p, g)) && !has(screws, g) && rng.next() < 0.3);
  const holes = [...screws, ...bare.slice(0, spec.spares), ...hidden].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  return { cols, rows, plates, holes, screws: holes.flatMap((h, i) => (has(screws, h) ? [i] : [])) };
}

const bar = (layer: number, colour: number, a: Pt, b: Pt, ...more: Pt[]): PlateSpec => ({ layer, colour, parts: [[a, b]], holes: [a, b, ...more] });

const TUTORIALS: ScrewsLayout[] = [
  {
    cols: 5, rows: 5,
    holes: [[1, 0], [3, 0], [1, 2], [3, 2]],
    screws: [2, 3],
    plates: [bar(0, 1, [1, 2], [3, 2])],
  },
  {
    // The top bar hides a hole until it swings.
    cols: 5, rows: 6,
    holes: [[4, 0], [0, 1], [2, 1], [3, 1], [1, 4], [4, 4]],
    screws: [1, 3, 4, 5],
    plates: [bar(0, 2, [0, 1], [3, 1]), bar(0, 0, [1, 4], [4, 4])],
  },
  {
    // The middle holes line up through both bars.
    cols: 5, rows: 6,
    holes: [[2, 0], [0, 2], [2, 2], [4, 2], [2, 4], [4, 5]],
    screws: [0, 1, 3, 4],
    plates: [bar(0, 3, [0, 2], [4, 2], [2, 2]), bar(1, 4, [2, 0], [2, 4], [2, 2])],
  },
  {
    // The top bar drops onto the screws of the one below.
    cols: 5, rows: 6,
    holes: [[0, 0], [1, 1], [3, 1], [1, 3], [3, 3], [2, 5]],
    screws: [1, 2, 3, 4],
    plates: [bar(0, 5, [1, 1], [3, 1]), bar(1, 1, [1, 3], [3, 3])],
  },
];

/** Build level n. Same n, same board, on every device. */
export function buildScrewsLevel(n: number): ScrewsLevel {
  const spec = screwsSpecFor(n);
  if (n <= TUTORIAL_COUNT) {
    const layout = TUTORIALS[n - 1];
    const { moves } = solveScrews(layout, BUDGET)!;
    return { ...layout, number: n, difficulty: 'Tutorial', par: moves.length, solution: moves, luck: luckOf(layout, moves.length, n), tip: spec.tip };
  }
  const rng = new Rng(n * 104729 + 11);
  let best: { layout: ScrewsLayout; moves: Move[]; luck: number; off: number } | null = null;
  let spent = 0;
  for (let found = 0; !best || (found < CHOICES && spent < LEVEL_BUDGET); ) {
    const layout = randomLayout(rng, best ? spec : { ...spec, plates: Math.max(3, spec.plates - Math.floor(spent / GIVE_UP)) });
    if (!layout) continue;
    const start = new ScrewsSim(layout);
    const most = holding(start) * 2;
    let hope = false;
    for (let k = 0; k < PROBES && !hope; k++) {
      const probe = carelessClears(start, most, rng);
      hope = probe.won;
      spent += probe.steps;
    }
    if (!hope) continue;
    const s = solveScrews(layout, BUDGET);
    spent += s ? s.steps : BUDGET;
    if (!s) continue;
    found++;
    const luck = luckOf(layout, s.moves.length, n);
    const off = Math.abs(luck - spec.luck);
    if (!best || off < best.off) best = { layout, moves: s.moves, luck, off };
  }
  return { ...best!.layout, number: n, difficulty: rateScrews(best!.luck), par: best!.moves.length, solution: best!.moves, luck: best!.luck };
}
