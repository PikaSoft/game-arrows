import { Rng } from '../../../shared/rng';
import { DT, GRAVITY } from './physics';
import { LAUNCH_SPEED, PULL_MAX, SlingsSim } from './sim';
import { Chick, Fort, Shot, SLING_X, SLING_Y } from './types';

export interface SlingsSolution {
  shots: Shot[];
  /** Average share of the foxes knocked out by the first throws tried. */
  ease: number;
}

/** Throws tried from each position, and positions carried to the next throw. */
const TRIES = 30;
const BEAM = 2;

/** An aim that passes through a point: the low way or the high way. Null if out of range. */
function aimAt(x: number, y: number, pull: number, high: boolean): { px: number; py: number; steps: number } | null {
  const v = (LAUNCH_SPEED * pull) / PULL_MAX;
  const dx = x - SLING_X;
  const dy = y - SLING_Y;
  const root = v * v * v * v - GRAVITY * (GRAVITY * dx * dx + 2 * dy * v * v);
  if (dx <= 0 || root < 0) return null;
  const slope = (v * v + (high ? 1 : -1) * Math.sqrt(root)) / (GRAVITY * dx);
  const l = Math.sqrt(1 + slope * slope);
  return { px: Math.trunc(pull / l), py: Math.trunc((pull * slope) / l), steps: Math.round(dx / ((v / l) * DT)) };
}

/** Sensible throws at what is standing: mostly at foxes, sometimes at the fort. */
function shotsFor(sim: SlingsSim, chick: Chick, rng: Rng): Shot[] {
  const foxes = sim.items.filter((i) => i.kind === 'fox');
  const blocks = sim.items.filter((i) => i.kind === 'block');
  const out: Shot[] = [];
  for (let i = 0; i < TRIES * 3 && out.length < TRIES; i++) {
    const at = i % 3 === 2 && blocks.length ? rng.pick(blocks) : foxes[i % foxes.length];
    const pull = rng.pick([PULL_MAX, PULL_MAX, 84, 72]);
    const aim = aimAt(at.body.x + (rng.next() - 0.5) * 1.6, at.body.y + (rng.next() - 0.5) * 2, pull, rng.next() < 0.35);
    if (!aim) continue;
    let tap = -1;
    if (chick === 'split') tap = Math.round(aim.steps * (0.45 + rng.next() * 0.4));
    if (chick === 'dash') tap = Math.round(aim.steps * (0.5 + rng.next() * 0.45));
    if (chick === 'boom' && rng.next() < 0.5) tap = Math.max(1, aim.steps - rng.int(0, 4));
    out.push({ px: aim.px, py: aim.py, tap });
  }
  return out;
}

const worth = (s: SlingsSim): number =>
  s.items.reduce((v, i) => v + (i.kind === 'fox' ? 100 + i.hp * 3 : i.kind === 'block' ? 1 + i.hp / i.max : 0), 0);

/**
 * Play throws on the real rules, keeping the few best positions after each one, until a fort
 * is cleared. Null if that takes more than `most` throws, or if the first throws do so well
 * that their share of foxes is over `easiest`.
 */
export function solveSlings(fort: Fort, chicks: Chick[], most: number, seed: number, easiest = 1): SlingsSolution | null {
  const rng = new Rng(seed * 6353 + 11);
  let line: { sim: SlingsSim; shots: Shot[] }[] = [{ sim: new SlingsSim(fort, chicks), shots: [] }];
  const start = line[0].sim.foxesLeft;
  let ease = 0;
  for (let turn = 0; turn < most; turn++) {
    const next: { sim: SlingsSim; shots: Shot[]; worth: number }[] = [];
    let out = 0;
    for (const from of line) {
      const shots = shotsFor(from.sim, chicks[turn], rng);
      for (const shot of shots) {
        const sim = from.sim.clone();
        sim.play(shot);
        out += (start - sim.foxesLeft) / start;
        if (sim.phase === 'won' || sim.phase === 'aim') next.push({ sim, shots: [...from.shots, shot], worth: worth(sim) });
      }
      if (!turn) ease = shots.length ? out / shots.length : 0;
    }
    if (ease > easiest) return null;
    const won = next.find((n) => n.sim.phase === 'won');
    if (won) return { shots: won.shots, ease };
    next.sort((a, b) => a.worth - b.worth);
    line = next.slice(0, BEAM);
  }
  return null;
}

/** Play a list of throws from the start. */
export function playSlings(fort: Fort, chicks: Chick[], shots: Shot[]): SlingsSim {
  const sim = new SlingsSim(fort, chicks);
  for (const s of shots) sim.play(s);
  return sim;
}
