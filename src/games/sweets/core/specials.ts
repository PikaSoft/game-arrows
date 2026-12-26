import { Board, Group } from './board';
import { ARMED, Blast, BOMB, Candy, COL, PLAIN, ROW, WRAP } from './types';

/** Everything that goes in one step, before chain reactions are worked out. */
export interface Plan {
  groups: Group[];
  /** Squares hit from the start, on top of the groups. */
  hits: number[];
  /** Squares whose special has been used up by a combination: they go without going off. */
  spent: number[];
  /** Squares whose candy will go off again next step. */
  arm: number[];
  blasts: Blast[];
  /** Where to show the points. */
  at: number;
}

export interface Cleared {
  candies: Candy[];
  hits: number[];
  blasts: Blast[];
  made: number[];
  jelly: number;
  frost: number;
}

/** The squares a row, column or square blast covers. */
export function reachOf(b: Board, blast: Blast): number[] {
  const x0 = blast.at % b.cols;
  const y0 = Math.floor(blast.at / b.cols);
  const r = blast.reach ?? 0;
  if (blast.kind === 'colour') return blast.targets ?? [];
  const out: number[] = [];
  for (let i = 0; i < b.cells.length; i++) {
    const dx = Math.abs((i % b.cols) - x0);
    const dy = Math.abs(Math.floor(i / b.cols) - y0);
    if (blast.kind === 'row' ? dy === 0 : blast.kind === 'col' ? dx === 0 : dx <= r && dy <= r) out.push(i);
  }
  return out;
}

const ofColour = (b: Board, c: number) => b.cells.map((_, i) => i).filter((i) => b.cells[i]?.c === c);

/** The colour there is most of, for a bomb set off by another blast. */
function commonest(b: Board): number {
  const n = new Map<number, number>();
  for (const k of b.cells) if (k && k.c >= 0) n.set(k.c, (n.get(k.c) ?? 0) + 1);
  let best = -1;
  for (const [c, v] of n) if (best < 0 || v > n.get(best)! || (v === n.get(best)! && c < best)) best = c;
  return best;
}

/** What goes when the board is at rest: lines, and wrapped candies due their second blast. Null if nothing. */
export function settlePlan(b: Board, prefer: number[] = []): Plan | null {
  const groups = b.groups(prefer);
  const armed = b.cells.map((_, i) => i).filter((i) => b.cells[i]?.s === ARMED);
  if (!groups.length && !armed.length) return null;
  return { groups, hits: armed, spent: [], arm: [], blasts: [], at: groups[0]?.at ?? armed[0] };
}

/**
 * What goes when the candies now on `a` and `t` have just been swapped (`t` is where the
 * player's candy went). Two specials, or a bomb and anything, combine.
 */
export function swapPlan(b: Board, a: number, t: number): Plan | null {
  const p = b.cells[t]!;
  const q = b.cells[a]!;
  const plan: Plan = { groups: [], hits: [a, t], spent: [a, t], arm: [], blasts: [], at: t };
  const striped = (k: Candy) => k.s === ROW || k.s === COL;
  if (p.s === BOMB && q.s === BOMB) {
    plan.blasts.push({ kind: 'colour', at: t, targets: b.cells.map((_, i) => i).filter((i) => !b.holes[i]) });
    return plan;
  }
  if (p.s === BOMB || q.s === BOMB) {
    const bombAt = p.s === BOMB ? t : a;
    const other = p.s === BOMB ? q : p;
    const targets = ofColour(b, other.c);
    if (other.s !== PLAIN) {
      // Every candy of the colour turns into the same special, then they all go off.
      targets.forEach((i, n) => {
        const k = b.cells[i]!;
        if (k.s === PLAIN) b.cells[i] = { ...k, s: other.s === WRAP ? WRAP : n % 2 ? ROW : COL };
      });
    }
    plan.spent = [bombAt];
    plan.blasts.push({ kind: 'colour', at: bombAt, targets });
    return plan;
  }
  if (p.s === PLAIN || q.s === PLAIN) return settlePlan(b, [t, a]);
  if (p.s === WRAP && q.s === WRAP) {
    plan.arm = [a, t];
    plan.blasts.push({ kind: 'square', at: t, reach: 2 });
  } else {
    const wide = striped(p) && striped(q) ? 0 : 1;
    for (let d = -wide; d <= wide; d++) {
      const r = b.step(t, 0, d);
      const c = b.step(t, d, 0);
      if (r >= 0) plan.blasts.push({ kind: 'row', at: r });
      if (c >= 0) plan.blasts.push({ kind: 'col', at: c });
    }
  }
  return plan;
}

/** Carry out a plan on the board, chain reactions included. Candies don't fall yet. */
export function clear(b: Board, plan: Plan): Cleared {
  const hit = new Set<number>();
  const queue: number[] = [];
  const frosted = new Set<number>();
  const blasts: Blast[] = [];
  const reach = (i: number) => {
    if (b.holes[i] || hit.has(i)) return;
    hit.add(i);
    queue.push(i);
  };
  const fire = (blast: Blast) => {
    blasts.push(blast);
    reachOf(b, blast).forEach(reach);
  };

  for (const g of plan.groups) {
    for (const i of g.cells) {
      reach(i);
      for (const j of b.neighbours(i)) if (b.frost[j]) frosted.add(j);
    }
  }
  plan.hits.forEach(reach);
  plan.blasts.forEach(fire);

  const candies: Candy[] = [];
  while (queue.length) {
    const i = queue.shift()!;
    if (b.frost[i]) {
      frosted.add(i);
      continue;
    }
    const k = b.cells[i];
    if (!k) continue;
    if (plan.arm.includes(i)) {
      b.cells[i] = { ...k, s: ARMED };
      continue;
    }
    if (!plan.spent.includes(i)) {
      if (k.s === ROW) fire({ kind: 'row', at: i });
      else if (k.s === COL) fire({ kind: 'col', at: i });
      else if (k.s === WRAP || k.s === ARMED) fire({ kind: 'square', at: i, reach: 1 });
      else if (k.s === BOMB) fire({ kind: 'colour', at: i, targets: ofColour(b, commonest(b)) });
      if (k.s === WRAP) {
        b.cells[i] = { ...k, s: ARMED };
        continue;
      }
    }
    candies.push(k);
    b.cells[i] = null;
  }

  let jelly = 0;
  for (const i of hit) {
    if (b.jelly[i] && !b.frost[i]) {
      b.jelly[i]--;
      jelly++;
    }
  }
  for (const i of frosted) b.frost[i]--;

  const made: number[] = [];
  for (const g of plan.groups) {
    if (g.make === PLAIN) continue;
    b.cells[g.at] = b.make(g.make === BOMB ? -1 : g.c, g.make);
    made.push(g.at);
  }
  return { candies, hits: [...hit], blasts, made, jelly, frost: frosted.size };
}
