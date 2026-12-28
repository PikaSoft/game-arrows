import { Rng } from '../../../shared/rng';
import { pinsScore, pinsSpecFor, PinsSpec, ratePins, TUTORIAL_COUNT } from './difficulty';
import { crosses, PinsSim } from './sim';
import { playPins, solvePins, PinsSolution } from './solver';
import { BIG_R, BOMB_R, BURST, Item, MID, NECK_HALF, Pin, PIN_R, PinsLayout, PinsLevel, Seg, SMALL_R, Spike, SPIKE_H, TANK_W, WALL_R } from './types';

export const COLOURS = 6;
/** Tallest stack of chambers above the funnel. */
const MAX_DEPTH = 10.6;
const FUNNEL_H = 1.7;
const NECK_H = 1.1;
/** How far a pin's ring sits outside the tank. */
const RING_OUT = 1;

/** What a chamber holds. */
type Fill =
  | { kind: 'empty' }
  | { kind: 'balls'; colours: number[]; count: number }
  | { kind: 'big'; colour: number; count: number }
  | { kind: 'bomb'; x: number };

type Floor = 'flat' | 'slantL' | 'slantR' | 'cross';

interface Chamber {
  fill: Fill;
  height: number;
  floor: Floor;
  /** Positions of spikes on the floor. */
  spikes: number[];
}

/** The top of the tank can be split in two, by a wall or by a pin. */
interface Split {
  kind: 'wall' | 'pin';
  x: number;
  left: Chamber[];
  right: Chamber[];
}

interface Plan {
  split: Split | null;
  stack: Chamber[];
  /** The funnel at the bottom. Its floor is the pin across the neck. */
  bottom: { fill: Fill; height: number; spikes: number[] };
}

/** Surface under or over a chamber: the height things rest on, and the lowest point below. */
interface Surface {
  over(x: number): number;
  under(x: number): number;
}
const level = (y: number): Surface => ({ over: () => y, under: () => y });

const at = (p: Seg, x: number) => p.y1 + ((p.y2 - p.y1) * (x - p.x1)) / (p.x2 - p.x1);

/** Turn a plan into walls, pins and spikes, and fill the chambers. Null if something does not fit. */
function build(plan: Plan, rng: Rng): PinsLayout | null {
  const pins: Pin[] = [];
  const spikes: Spike[] = [];
  const items: Item[] = [];
  const walls: Seg[] = [];
  const jobs: { fill: Fill; x0: number; x1: number; ceil: Surface; floor: Surface }[] = [];

  /** A flat pin with its ring outside the tank on the side it can slide out of. */
  const flat = (y: number, x0: number, x1: number): number => {
    const fromLeft = x0 > 0 ? false : x1 < TANK_W ? true : rng.next() < 0.5;
    pins.push(fromLeft ? { x1: x0 - RING_OUT, y1: y, x2: x1 === TANK_W ? x1 + 0.35 : x1, y2: y } : { x1: x1 + RING_OUT, y1: y, x2: x0 === 0 ? x0 - 0.35 : x0, y2: y });
    return pins.length - 1;
  };
  const spikeOn = (pin: number, x: number, y: number) => spikes.push({ pin, x1: x, y1: y, x2: x, y2: y - SPIKE_H });

  /** Lay chambers from `y` down. Returns the last floor and the depth reached. */
  const lay = (chambers: Chamber[], x0: number, x1: number, y: number, ceil: Surface): { y: number; floor: Surface } => {
    for (const c of chambers) {
      const w = x1 - x0;
      y += c.height;
      let floor: Surface;
      if (c.floor === 'flat') {
        const p = flat(y, x0, x1);
        for (const x of c.spikes) spikeOn(p, x, y);
        floor = level(y);
      } else if (c.floor === 'cross') {
        const drop = 1.9;
        const slope = drop / (w * 0.68);
        const a: Pin = { x1: x0 - RING_OUT, y1: y - RING_OUT * slope, x2: x0 + w * 0.68, y2: y + drop };
        const b: Pin = { x1: x1 + RING_OUT, y1: y - RING_OUT * slope, x2: x1 - w * 0.68, y2: y + drop };
        pins.push(a, b);
        const here = (x: number) => [x <= a.x2 ? at(a, x) : null, x >= b.x2 ? at(b, x) : null].filter((v): v is number => v !== null);
        floor = { over: (x) => Math.min(...here(x)), under: (x) => Math.max(...here(x)) };
        y += drop;
      } else {
        const drop = 1.5;
        const slope = drop / w;
        const p: Pin =
          c.floor === 'slantR' ? { x1: x0 - RING_OUT, y1: y - RING_OUT * slope, x2: x1, y2: y + drop } : { x1: x1 + RING_OUT, y1: y - RING_OUT * slope, x2: x0, y2: y + drop };
        pins.push(p);
        for (const x of c.spikes) spikeOn(pins.length - 1, x, at(p, x));
        floor = { over: (x) => at(p, x), under: (x) => at(p, x) };
        y += drop;
      }
      jobs.push({ fill: c.fill, x0, x1, ceil, floor });
      ceil = floor;
    }
    return { y, floor: ceil };
  };

  let y = 0;
  let ceil = level(0);
  if (plan.split) {
    const { kind, x: mid, left, right } = plan.split;
    if (kind === 'wall') {
      const l = lay(left, 0, mid, 0, ceil);
      const r = lay(right, mid, TANK_W, 0, ceil);
      if (Math.abs(l.y - r.y) > 1e-6) return null;
      y = l.y;
      walls.push({ x1: mid, y1: 0, x2: mid, y2: y });
      ceil = level(y);
    } else {
      // An upright pin over one floor, pulled out through the roof.
      y = left[0].height;
      const floor = level(y);
      flat(y, 0, TANK_W);
      pins.push({ x1: mid, y1: -RING_OUT, x2: mid, y2: y - 0.05 });
      jobs.push({ fill: left[0].fill, x0: 0, x1: mid, ceil, floor }, { fill: right[0].fill, x0: mid, x1: TANK_W, ceil, floor });
      ceil = floor;
    }
  }
  const s = lay(plan.stack, 0, TANK_W, y, ceil);
  y = s.y + plan.bottom.height;
  if (y > MAX_DEPTH) return null;

  const neckTop = y + FUNNEL_H;
  const neckY = neckTop + NECK_H;
  const nl = MID - NECK_HALF - WALL_R;
  const nr = MID + NECK_HALF + WALL_R;
  // The side walls stand just outside the tank, so its inside is TANK_W wide.
  const L = -WALL_R;
  const R = TANK_W + WALL_R;
  walls.push(
    { x1: L, y1: -WALL_R, x2: R, y2: -WALL_R },
    { x1: L, y1: -WALL_R, x2: L, y2: y },
    { x1: R, y1: -WALL_R, x2: R, y2: y },
    { x1: L, y1: y, x2: nl, y2: neckTop },
    { x1: R, y1: y, x2: nr, y2: neckTop },
    { x1: nl, y1: neckTop, x2: nl, y2: neckY },
    { x1: nr, y1: neckTop, x2: nr, y2: neckY },
  );
  const outY = neckTop + 0.15;
  pins.push(rng.next() < 0.5 ? { x1: nl - 0.85, y1: outY, x2: nr + 0.3, y2: outY } : { x1: nr + 0.85, y1: outY, x2: nl - 0.3, y2: outY });
  const slope = FUNNEL_H / (nl - L);
  const funnel: Surface = {
    over: (x) => (x < nl ? y + (x - L) * slope : x > nr ? y + (R - x) * slope : outY),
    under: () => outY,
  };
  for (const x of plan.bottom.spikes) spikeOn(-1, x, funnel.over(x));
  jobs.push({ fill: plan.bottom.fill, x0: 0, x1: TANK_W, ceil: s.floor, floor: funnel });

  const layout: PinsLayout = { walls, pins, spikes, items, neckY, cupY: neckY + 1.15 };
  for (const j of jobs) if (!fill(j.fill, j, layout, rng)) return null;
  return settleLayout(layout);
}

/** Put a chamber's contents in place, from its floor up, clear of every pin and wall. */
function fill(f: Fill, room: { x0: number; x1: number; ceil: Surface; floor: Surface }, layout: PinsLayout, rng: Rng): boolean {
  if (f.kind === 'empty') return true;
  const r = f.kind === 'balls' ? SMALL_R : f.kind === 'big' ? BIG_R : BOMB_R;
  const segs = [...layout.walls.map((s) => ({ ...s, r: WALL_R })), ...layout.pins.map((s) => ({ ...s, r: PIN_R })), ...layout.spikes.map((s) => ({ ...s, r: 0.02 }))];
  const free = (x: number, y: number) =>
    y < room.floor.over(x) &&
    y > room.ceil.under(x) &&
    segs.every((s) => {
      const dx = s.x2 - s.x1;
      const dy = s.y2 - s.y1;
      const t = Math.max(0, Math.min(1, ((x - s.x1) * dx + (y - s.y1) * dy) / (dx * dx + dy * dy)));
      const ex = s.x1 + dx * t - x;
      const ey = s.y1 + dy * t - y;
      return ex * ex + ey * ey > (r + s.r) * (r + s.r);
    });

  const spots: [number, number][] = [];
  if (f.kind === 'bomb') {
    const y = room.floor.over(f.x) - r - PIN_R - 0.05;
    if (!free(f.x, y)) return false;
    layout.items.push({ kind: 'bomb', x: f.x, y, colour: 0 });
    return true;
  }
  const gap = r * 2 + 0.01;
  let bottom = 0;
  for (let x = room.x0; x <= room.x1; x += 0.5) bottom = Math.max(bottom, room.floor.over(x));
  for (let row = 0, y = bottom - r - 0.1; y > 0; row++, y -= f.kind === 'big' ? gap * 0.5 : gap * 0.87) {
    for (let x = room.x0 + r + (row % 2) * r + 0.01; x < room.x1; x += gap) {
      if (free(x, y) && spots.every(([sx, sy]) => (sx - x) * (sx - x) + (sy - y) * (sy - y) >= 4 * r * r)) spots.push([x, y]);
    }
  }
  if (spots.length < (f.kind === 'big' ? 1 : Math.min(8, f.count))) return false;
  // Balls: fill from the bottom. Big balls: whichever spots come up.
  const used = f.kind === 'big' ? rng.shuffle(spots).slice(0, f.count) : spots.slice(0, f.count);
  for (const [x, y] of used) layout.items.push({ kind: f.kind === 'big' ? 'big' : 'ball', x, y, colour: f.kind === 'big' ? f.colour : rng.pick(f.colours) });
  return true;
}

/** Let everything come to rest behind the pins. Null if anything touches something it should not. */
function settleLayout(layout: PinsLayout): PinsLayout | null {
  const sim = new PinsSim(layout);
  const before = sim.bodies.length;
  let quiet = true;
  while (!sim.asleep && !sim.failed) {
    const ev = sim.step();
    if (ev.coloured || ev.bursts.length || ev.blasts.length || ev.saved.length) quiet = false;
  }
  if (!quiet || sim.failed || sim.bodies.length !== before) return null;
  return { ...layout, items: sim.bodies.map((b) => ({ kind: b.kind, x: b.x, y: b.y, colour: b.colour })) };
}

const GREY = 0;

/** Draw up a random plan from a handful of building blocks. */
function makePlan(spec: PinsSpec, rng: Rng): Plan {
  const palette = rng.shuffle([1, 2, 3, 4, 5, 6]);
  const colours = () => (rng.next() < 0.65 ? [rng.pick(palette.slice(0, 3))] : palette.slice(0, 2));
  const balls = (grey: boolean, wide = true): Fill => ({ kind: 'balls', colours: grey ? [GREY] : colours(), count: wide ? rng.int(16, 30) : rng.int(9, 15) });
  const bigs = (most: number): Fill => ({ kind: 'big', colour: rng.pick(palette.slice(0, 3)), count: rng.int(1, most) });
  const slant = (): Floor => (rng.next() < 0.5 ? 'slantL' : 'slantR');
  let crossed = false;
  const floorUnder = (odds: number): Floor => (spec.cross && !crossed ? ((crossed = true), 'cross') : !spec.slants || rng.next() > odds ? 'flat' : rng.next() < 0.5 ? 'cross' : slant());

  const target = rng.int(spec.minPins, spec.maxPins);
  const plan: Plan = { split: null, stack: [], bottom: { fill: { kind: 'empty' }, height: rng.next() * 0.5 + 0.3, spikes: [] } };
  let pins = 1;

  // The funnel: usually grey balls waiting for some colour.
  const roll = rng.next();
  if (roll < 0.68) plan.bottom.fill = { kind: 'balls', colours: [GREY], count: rng.int(20, 34) };
  else if (roll < 0.85) plan.bottom.fill = { kind: 'balls', colours: colours(), count: rng.int(14, 24) };
  else plan.bottom.spikes = rng.next() < 0.5 ? [1.7, TANK_W - 1.7] : [rng.next() < 0.5 ? 1.9 : TANK_W - 1.9];

  /** Something to drop, over an empty chamber with spikes in it. */
  const overSpikes = (what: 'bomb' | 'big' | 'both'): Chamber[] => {
    const x = rng.next() < 0.5 ? 1 + rng.next() * 1.4 : TANK_W - 1 - rng.next() * 1.4;
    const out: Chamber[] = [];
    const top = floorUnder(what === 'both' ? 0.8 : 0.35);
    if (what === 'both') {
      out.push({ fill: bigs(3), height: top === 'cross' ? 2 : 2.3, floor: top, spikes: [] });
      out.push({ fill: { kind: 'bomb', x }, height: top === 'cross' ? 0.15 : 1.35, floor: 'flat', spikes: [] });
    } else if (what === 'big') out.push({ fill: bigs(3), height: top === 'cross' ? 2 : 2.3, floor: top, spikes: [] });
    else out.push({ fill: { kind: 'bomb', x }, height: 1.3, floor: 'flat', spikes: [] });
    // On a slanted floor everything rolls to the low end, so the spike waits there.
    const catcher = what === 'bomb' ? 'flat' : rng.next() < 0.5 && spec.slants ? slant() : 'flat';
    const at = catcher === 'slantR' ? [TANK_W - 1.5] : catcher === 'slantL' ? [1.5] : what === 'bomb' ? [x] : [x, TANK_W - x];
    out.push({ fill: { kind: 'empty' }, height: 1.5, floor: catcher, spikes: at });
    return out;
  };

  const count = (cs: Chamber[]) => cs.reduce((s, c) => s + (c.floor === 'cross' ? 2 : 1), 0);

  if (spec.top !== 'open') {
    const x = rng.pick([3.1, 4, 4, 4.9]);
    if (spec.top === 'pin') {
      const grey = rng.next() < 0.5;
      const height = 2.1;
      const cell = (g: boolean): Chamber => ({ fill: balls(g, false), height, floor: 'flat', spikes: [] });
      plan.split = { kind: 'pin', x, left: [cell(grey)], right: [cell(!grey)] };
      pins += 2;
    } else {
      const deep = target >= 5 && rng.next() < 0.6;
      const side = (colour: boolean, x: number): Chamber[] => {
        const one = (h: number): Chamber => {
          const r = rng.next();
          const f: Fill =
            spec.bombs && r < 0.3 ? { kind: 'bomb', x } : spec.bigs && r > 0.6 && h > 2.2 ? bigs(1) : balls(!colour && rng.next() < 0.6, false);
          return { fill: f, height: h, floor: 'flat', spikes: [] };
        };
        if (!deep || rng.next() < 0.4) return [one(deep ? 4 : 2.4)];
        const h = rng.next() < 0.5 ? 2.4 : 1.6;
        return [one(h), one(4 - h)];
      };
      const left = side(true, 1.7);
      const right = side(false, TANK_W - 1.7);
      plan.split = { kind: 'wall', x, left, right };
      pins += left.length + right.length;
      // Whatever needs a spike in the two halves lands in the middle.
      if ([...left, ...right].some((c) => c.fill.kind === 'bomb' || c.fill.kind === 'big')) {
        if (plan.bottom.fill.kind === 'empty') plan.bottom.spikes = [1.7, TANK_W - 1.7];
        else {
          plan.stack.push({ fill: { kind: 'empty' }, height: 1.7, floor: 'flat', spikes: [1.7, TANK_W - 1.7] });
          pins++;
        }
      }
    }
  }
  for (let guard = 0; pins < target && guard < 12; guard++) {
    const room = target - pins;
    const r = rng.next();
    const before: boolean = crossed;
    let next: Chamber[];
    if (spec.bombs && spec.bigs && room >= 3 && r < 0.45) next = overSpikes('both');
    else if (spec.bombs && room >= 2 && r < 0.6) next = overSpikes('bomb');
    else if (spec.bigs && room >= 2 && r < 0.75) next = overSpikes('big');
    else {
      const floor = room >= 2 ? floorUnder(0.55) : floorUnder(0.35) === 'flat' ? 'flat' : slant();
      const usable: Floor = spec.slants ? floor : 'flat';
      next = [{ fill: balls(rng.next() < 0.4), height: usable === 'cross' ? 1.4 : 1.6 + rng.next() * 0.4, floor: usable, spikes: [] }];
    }
    if (count(next) > room) {
      crossed = before;
      continue;
    }
    plan.stack.push(...next);
    pins += count(next);
  }
  return plan;
}

function suits(l: PinsLayout, spec: PinsSpec): boolean {
  const has = (f: (i: Item) => boolean) => l.items.some(f);
  if (l.pins.length < spec.minPins || l.pins.length > spec.maxPins) return false;
  if (!has((i) => i.colour > 0)) return false;
  if (spec.cross && !l.pins.some((p, i) => i > 0 && crosses(p.x1, p.y1, p.x2, p.y2, l.pins[i - 1]))) return false;
  if (spec.needBomb && !has((i) => i.kind === 'bomb')) return false;
  if (spec.needBig && !has((i) => i.kind === 'big')) return false;
  if (spec.needSlant && !l.pins.some((p) => p.y1 !== p.y2 && p.x1 !== p.x2)) return false;
  // Rings too close together are hard to tell apart, and to tap.
  const close = (p: Pin, q: Pin) => (p.x1 - q.x1) * (p.x1 - q.x1) + (p.y1 - q.y1) * (p.y1 - q.y1) < 0.81;
  if (l.pins.some((p, i) => l.pins.some((q, j) => j < i && close(p, q)))) return false;
  // Something has to go wrong for a level to be a puzzle: grey balls or a bomb.
  if (!has((i) => i.colour === 0)) return false;
  const t = totalOf(l);
  return t >= 24 && t <= 110;
}

export const totalOf = (l: PinsLayout): number => l.items.reduce((s, i) => s + (i.kind === 'ball' ? 1 : i.kind === 'big' ? BURST : 0), 0);

/** Every pin should matter: either the solution pulls it, or pulling it first spoils the solution. */
function everyPinMatters(l: PinsLayout, s: PinsSolution): boolean {
  return l.pins.every((_, i) => s.order.includes(i) || playPins(l, [i, ...s.order], s.goal).failed !== null);
}

/** Physics steps the solver may spend on one candidate. */
const BUDGET = 3500;
/** Good candidates to compare, and how many plans to try before settling for fewer. */
const KEEP = 2;
const TRIES = 60;
/** A level that most random orders would pass is no puzzle. */
const MAX_LUCK = 0.5;

const TUTORIAL_PLANS: Plan[] = [
  { split: null, stack: [], bottom: { fill: { kind: 'balls', colours: [1, 2], count: 30 }, height: 0.6, spikes: [] } },
  {
    split: null,
    stack: [{ fill: { kind: 'balls', colours: [3], count: 24 }, height: 2, floor: 'flat', spikes: [] }],
    bottom: { fill: { kind: 'balls', colours: [GREY], count: 26 }, height: 1.4, spikes: [] },
  },
  {
    split: {
      kind: 'wall',
      x: MID,
      left: [{ fill: { kind: 'balls', colours: [GREY], count: 14 }, height: 2.4, floor: 'flat', spikes: [] }],
      right: [{ fill: { kind: 'balls', colours: [4], count: 14 }, height: 2.4, floor: 'flat', spikes: [] }],
    },
    stack: [],
    bottom: { fill: { kind: 'balls', colours: [GREY], count: 18 }, height: 1.4, spikes: [] },
  },
  {
    split: null,
    stack: [{ fill: { kind: 'balls', colours: [2, 5], count: 24 }, height: 1.2, floor: 'cross', spikes: [] }],
    bottom: { fill: { kind: 'balls', colours: [GREY], count: 26 }, height: 1, spikes: [] },
  },
];

function finish(n: number, layout: PinsLayout, s: PinsSolution): PinsLevel {
  return {
    ...layout,
    number: n,
    total: totalOf(layout),
    best: s.best,
    goal: s.goal,
    solution: s.order,
    luck: s.luck,
    difficulty: n <= TUTORIAL_COUNT ? 'Tutorial' : ratePins(pinsScore(s.luck, s.topDown)),
    tip: pinsSpecFor(n).tip,
  };
}

/**
 * Level n: the hardest of a few random tanks that the solver can finish. Everything comes
 * from n and is measured in physics steps, so the level is the same on every device.
 */
export function buildPinsLevel(n: number): PinsLevel {
  const rng = new Rng(n * 7577 + 3);
  if (n <= TUTORIAL_COUNT) {
    const layout = build(TUTORIAL_PLANS[n - 1], rng)!;
    return finish(n, layout, solvePins(layout, totalOf(layout), 1e6)!);
  }
  let spec = pinsSpecFor(n);
  let pick: { layout: PinsLayout; s: PinsSolution } | null = null;
  let kept = 0;
  for (let t = 0; kept < KEEP && (t < TRIES || !pick) && t < TRIES * 6; t++) {
    // Nothing yet: ask for less, a step at a time.
    if (t === TRIES) spec = { ...spec, minPins: 3, maxPins: Math.max(4, spec.maxPins - 1), needSlant: false, cross: false, top: 'open' };
    if (t === TRIES * 3) spec = { ...spec, needBomb: false, needBig: false };
    const layout = build(makePlan(spec, rng), rng);
    if (!layout || !suits(layout, spec)) continue;
    const s = solvePins(layout, totalOf(layout), BUDGET, n);
    if (!s || s.luck > MAX_LUCK || !everyPinMatters(layout, s)) continue;
    kept++;
    if (!pick || pinsScore(s.luck, s.topDown) < pinsScore(pick.s.luck, pick.s.topDown)) pick = { layout, s };
  }
  // Not seen in testing, but never leave a player without a level.
  if (!pick) return { ...buildPinsLevel(TUTORIAL_COUNT), number: n, difficulty: 'Easy', tip: spec.tip };
  return finish(n, pick.layout, pick.s);
}
