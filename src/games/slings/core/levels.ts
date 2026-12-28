import { Rng } from '../../../shared/rng';
import { Builder } from './builder';
import { MAX_PAR, rateSlings, SlingsSpec, slingsScore, slingsSpecFor, SPARE, TUTORIAL_COUNT } from './difficulty';
import { LANDMARKS } from './forts';
import { SlingsSim } from './sim';
import { SlingsSolution, solveSlings } from './solver';
import { Chick, Fort, Mat, SlingsLevel } from './types';

/** Where generated forts may stand. */
const LEFT = 18.5;
const RIGHT = 37;
/** Forts to look at before taking the closest one seen. */
const TRIES = 10;

const TUTORIALS: ((b: Builder) => void)[] = [
  (b) => {
    b.fox(24, b.crates(24, 0, 1.4, 1, 'straw'));
    b.crates(27, 0, 1.2, 2, 'straw');
  },
  (b) => {
    b.fox(18, b.crates(18, 0, 1.3, 1, 'wood'));
    b.fox(33, b.mound(33, 3.4, 2.4));
  },
  (b) => {
    b.crates(21, 0, 1.2, 3, 'straw');
    b.fox(23, 0);
    b.crates(27.6, 0, 1.2, 2, 'wood');
    b.fox(30, b.storey([28.8, 31.2], 0, 1.9, 'wood', 'wood'));
    b.crates(34.5, 0, 1.4, 2, 'stone');
  },
  (b) => {
    const y = b.storey([24.2, 27.8], 0, 2.4, 'straw', 'stone');
    b.block(26, y, 3, 1.4, 'stone');
    b.fox(26, 0);
  },
];

/** Rooms side by side and on top of each other. Returns the places a fox could be. */
function house(b: Builder, x: number, y: number, bays: number, floors: number, spec: SlingsSpec, rng: Rng, spots: number[][]): number {
  const bay = 2.5 + rng.next() * 0.8;
  let from = 0;
  let to = bays;
  for (let f = 0; f < floors; f++) {
    const xs: number[] = [];
    for (let i = from; i <= to; i++) xs.push(x + i * bay);
    for (let i = from; i < to; i++) spots.push([x + (i + 0.5) * bay, y, 1]);
    y = b.storey(xs, y, 1.8 + rng.next() * 0.7, rng.pick(spec.mats), rng.pick(spec.mats));
    // Upper floors may be narrower, but always stand on the posts below.
    if (to - from > 1 && rng.next() < 0.6) {
      if (rng.next() < 0.5) from++;
      else to--;
    }
  }
  const mid = x + ((from + to) / 2) * bay;
  const roll = rng.next();
  if (roll < 0.35) spots.push([mid, y, 0]);
  else if (roll < 0.8) b.crates(mid, y, 0.8 + rng.next() * 0.5, rng.int(1, 2), rng.pick(spec.mats));
  return bays * bay;
}

function generate(spec: SlingsSpec, rng: Rng): Fort | null {
  const b = new Builder();
  const spots: number[][] = [];
  let x = LEFT + rng.next() * 4;
  for (let i = 0; i < spec.pieces; i++) {
    const roll = i === 0 && spec.pieces === 1 ? 0 : rng.next();
    const hill = rng.next() < spec.mounds ? 0.8 + rng.next() * 2.2 : 0;
    if (roll < 0.6) {
      const bays = rng.next() < 0.45 ? 2 : 1;
      const width = bays * 3.3;
      const floors = rng.int(Math.min(2, spec.floors), spec.floors);
      if (hill) b.mound(x + width / 2, width + 1.6, hill);
      x += 0.5 + house(b, x + 0.4, hill, bays, floors, spec, rng, spots);
      if (hill) x += 1.4;
    } else if (roll < 0.8) {
      // A pillar with a lookout on it.
      const size = 1.2 + rng.next() * 0.4;
      if (hill) b.mound(x + 1, 3, hill);
      const y = b.crates(x + 1, hill, size, rng.int(1, spec.floors + 1), rng.pick(spec.mats));
      spots.push([x + 1, b.beam(x + 1, y, 2.4, 'wood'), 0]);
      x += 2.8;
    } else {
      // A wall to hide behind.
      b.crates(x + 0.6, 0, 1 + rng.next() * 0.3, rng.int(2, 3), rng.pick(spec.mats));
      spots.push([x + 2.2, 0, 0]);
      x += 3;
    }
    x += 0.8 + rng.next() * 1.8;
  }
  if (x > RIGHT + 2) return null;
  // Rooms first: a fox in the open is easy meat.
  rng.shuffle(spots);
  spots.sort((p, q) => q[2] - p[2]);
  const n = Math.max(1, spec.foxes);
  if (spots.length < n) return null;
  const open = spots.filter((s) => !s[2]);
  const picked = spots.slice(0, n);
  if (open.length && n > 1 && picked.every((s) => s[2])) picked[n - 1] = open[0];
  for (const [fx, fy] of picked) b.fox(fx, fy);
  return b;
}

const plain = (f: Fort): Fort => ({ blocks: f.blocks, mounds: f.mounds, foxes: f.foxes });

function finish(n: number, fort: Fort, s: SlingsSolution, spec: SlingsSpec, name?: string): SlingsLevel {
  return {
    ...plain(fort),
    number: n,
    ...(name ? { name } : {}),
    chicks: spec.chicks.slice(0, s.shots.length + SPARE),
    solution: s.shots,
    ease: s.ease,
    difficulty: n <= TUTORIAL_COUNT ? 'Tutorial' : rateSlings(slingsScore(s.shots.length, s.ease)),
    tip: spec.tip,
  };
}

const HARDER: Record<Mat, Mat> = { straw: 'wood', wood: 'stone', stone: 'stone' };
const SWAPPED: Record<Mat, Mat> = { straw: 'wood', wood: 'straw', stone: 'wood' };

function landmark(n: number, spec: SlingsSpec): SlingsLevel | null {
  const which = LANDMARKS[spec.landmark % LANDMARKS.length];
  const b = new Builder();
  which.build(b);
  // Later visits find the fort rebuilt in something else, if it still stands and can be won.
  const round = Math.floor(spec.landmark / LANDMARKS.length);
  const change = round === 0 ? null : round % 2 ? HARDER : SWAPPED;
  const forts: Fort[] = [];
  if (change) forts.push({ ...plain(b), blocks: b.blocks.map((o) => ({ ...o, mat: change[o.mat] })) });
  forts.push(plain(b));
  for (const fort of forts) {
    if (!new SlingsSim(fort, []).steady) continue;
    // Some line-ups make short work of a fort, so take the one that has to think hardest.
    let pick: { s: SlingsSolution; chicks: Chick[]; score: number } | null = null;
    for (let turn = 0; turn < 4; turn++) {
      const chicks = [...spec.chicks.slice(turn), ...spec.chicks.slice(0, turn)];
      const s = solveSlings(fort, chicks, MAX_PAR, n + turn * 1000);
      if (!s) continue;
      const score = slingsScore(s.shots.length, s.ease);
      if (!pick || score > pick.score) pick = { s, chicks, score };
    }
    if (pick) return finish(n, fort, pick.s, { ...spec, chicks: pick.chicks }, which.name);
  }
  return null;
}

/**
 * Level n: a tutorial, a hand-built landmark, or the first random fort that stands still, can
 * be won and is about as hard as wanted. Everything comes from n, so it is the same for all.
 */
export function buildSlingsLevel(n: number): SlingsLevel {
  const spec = slingsSpecFor(n);
  if (n <= TUTORIAL_COUNT) {
    const b = new Builder();
    TUTORIALS[n - 1](b);
    return finish(n, b, solveSlings(b, spec.chicks, MAX_PAR, n)!, spec);
  }
  if (spec.landmark >= 0) {
    const l = landmark(n, spec);
    if (l) return l;
  }
  const rng = new Rng(n * 7121 + 5);
  let pick: { fort: Fort; s: SlingsSolution; off: number } | null = null;
  let ask = spec;
  for (let t = 0, tries = 0; tries < TRIES || (!pick && t < 600); t++) {
    // Keeps failing: ask for less.
    if (t === 200) ask = { ...spec, foxes: Math.min(spec.foxes, 2), pieces: Math.min(spec.pieces, 2), floors: 2 };
    if (t > 600) break;
    const fort = generate(ask, rng);
    if (!fort || !new SlingsSim(fort, []).steady) continue;
    tries++;
    // Don't bother finishing a fort that is already too easy, unless nothing else turns up.
    const s = solveSlings(fort, spec.chicks, MAX_PAR, n * 31 + t, tries < TRIES && spec.minScore > 1.5 ? 1 / (2 * spec.minScore - 2.5) : 1);
    if (!s) continue;
    const score = slingsScore(s.shots.length, s.ease);
    const off = Math.max(spec.minScore - score, score - spec.maxScore, 0);
    if (!pick || off < pick.off) pick = { fort, s, off };
    if (!off) break;
  }
  // Not seen in testing, but never leave a player without a level.
  if (!pick) return { ...buildSlingsLevel(TUTORIAL_COUNT), number: n, difficulty: 'Easy', tip: spec.tip };
  return finish(n, pick.fort, pick.s, spec);
}
