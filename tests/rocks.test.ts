import { beforeEach, describe, expect, test } from 'vitest';
import {
  delta,
  dist2,
  EXTRA_LIFE_EVERY,
  FIRE_EVERY,
  H,
  MAX_LIVES,
  MAX_SHOTS,
  MAX_SPEED,
  RESPAWN_TIME,
  ROCK_POINTS,
  ROCK_R,
  RocksSim,
  SAFE_TIME,
  SAUCER_POINTS,
  SPAWN_CLEAR,
  START_LIVES,
  STEP_HZ,
  W,
  WARP_CLEAR,
  WARP_COOLDOWN,
  WAVE_BONUS,
  WAVE_GAP,
  wrap,
} from '../src/games/rocks/core/sim';
import { loadRocks, recordRocksGame, resetRocks, ROCKS_KEY } from '../src/games/rocks/game/storage';

const steps = (sim: RocksSim, seconds: number) => {
  for (let k = 0; k < Math.round(seconds * STEP_HZ) && !sim.over; k++) sim.step();
};

/** A sim with no saucers. */
const calm = (seed = 1) => {
  const s = new RocksSim(seed);
  (s as unknown as { saucerInterval: () => number }).saucerInterval = () => 1e9;
  (s as unknown as { saucerLeft: number }).saucerLeft = 1e9;
  return s;
};

/** Turn towards the nearest rock and warp away from anything about to hit. */
function autoplay(sim: RocksSim, seconds: number): void {
  for (let k = 0; k < seconds * STEP_HZ && !sim.over; k++) {
    let target: { x: number; y: number } | null = null;
    let best = Infinity;
    for (const r of sim.rocks) {
      const d = dist2(sim.shipX, sim.shipY, r.x, r.y);
      if (d < best) {
        best = d;
        target = r;
      }
    }
    if (target) {
      const dx = delta(sim.shipX, target.x, W);
      const dy = delta(sim.shipY, target.y, H);
      sim.setStick(Math.atan2(dx, -dy), 0);
    } else sim.setStick(null);
    if (Math.sqrt(best) < 2.6) sim.warp();
    sim.step();
  }
}

describe('Rock Blaster sim', () => {
  test('wrapping helpers', () => {
    expect(wrap(-1, W)).toBeCloseTo(W - 1);
    expect(wrap(W + 2, W)).toBeCloseTo(2);
    expect(delta(1, W - 1, W)).toBeCloseTo(-2);
    expect(delta(W - 1, 1, W)).toBeCloseTo(2);
    expect(dist2(0.5, 0.5, W - 0.5, H - 0.5)).toBeCloseTo(2);
  });

  test('starts with four big rocks away from the ship, three lives', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const s = new RocksSim(seed);
      expect(s.wave).toBe(1);
      expect(s.lives).toBe(START_LIVES);
      expect(s.rocks).toHaveLength(RocksSim.rocksFor(1));
      expect(RocksSim.rocksFor(1)).toBe(4);
      for (const r of s.rocks) {
        expect(r.size).toBe(3);
        expect(Math.sqrt(dist2(r.x, r.y, s.shipX, s.shipY))).toBeGreaterThanOrEqual(SPAWN_CLEAR - 1e-9);
      }
    }
  });

  test('is deterministic for a seed and the same controls', () => {
    const a = new RocksSim(42);
    const b = new RocksSim(42);
    autoplay(a, 30);
    autoplay(b, 30);
    expect(a.score).toBe(b.score);
    expect(a.rocks.map((r) => [r.x, r.y])).toEqual(b.rocks.map((r) => [r.x, r.y]));
  });

  test('fires by itself, at most four shots in flight', () => {
    const s = calm();
    s.rocks = [];
    (s as unknown as { gapLeft: number }).gapLeft = 1e9;
    let most = 0;
    let fired = 0;
    for (let k = 0; k < STEP_HZ * 2; k++) {
      if (s.step().fired) fired++;
      most = Math.max(most, s.shots.filter((x) => !x.enemy).length);
    }
    expect(most).toBe(MAX_SHOTS);
    expect(fired).toBeGreaterThanOrEqual(Math.floor(2 / FIRE_EVERY) - 1);
  });

  test('keys turn the ship and thrust pushes it the way it points, up to the top speed', () => {
    const s = calm();
    s.rocks = [];
    (s as unknown as { gapLeft: number }).gapLeft = 1e9;
    s.setKeys(1, false);
    steps(s, 0.2);
    expect(s.angle).toBeGreaterThan(0.5);
    s.angle = Math.PI / 2; // facing right
    s.setKeys(0, true);
    steps(s, 3);
    expect(s.shipVx).toBeGreaterThan(MAX_SPEED * 0.95);
    expect(Math.abs(s.shipVy)).toBeLessThan(0.01);
    // Letting go drifts and slows down.
    s.setKeys(0, false);
    steps(s, 2);
    expect(s.shipVx).toBeLessThan(MAX_SPEED * 0.3);
  });

  test('the stick turns the ship to its heading before pushing', () => {
    const s = calm();
    s.rocks = [];
    (s as unknown as { gapLeft: number }).gapLeft = 1e9;
    s.setStick(Math.PI, 1); // straight down, while the ship points up
    s.step();
    // Facing the other way: no push yet.
    expect(Math.hypot(s.shipVx, s.shipVy)).toBeLessThan(1e-9);
    steps(s, 1);
    expect(Math.abs(s.angle - Math.PI)).toBeLessThan(1e-6);
    expect(s.shipVy).toBeGreaterThan(2);
  });

  test('everything wraps across the edges', () => {
    const s = calm();
    s.rocks = [];
    (s as unknown as { gapLeft: number }).gapLeft = 1e9;
    s.shipX = W - 0.02;
    s.shipVx = 5;
    s.step();
    expect(s.shipX).toBeLessThan(1);
  });

  test('a shot splits a big rock into two middle ones, then small, then dust', () => {
    const s = calm();
    s.rocks = [s.rocks[0]];
    const r = s.rocks[0];
    r.vx = r.vy = 0;
    r.x = W / 2;
    r.y = H / 2 - 4;
    const score0 = s.score;
    let ev = s.step();
    for (let k = 0; k < STEP_HZ && !ev.rocksHit.length; k++) ev = s.step();
    expect(ev.rocksHit[0].size).toBe(3);
    expect(s.score - score0).toBe(ROCK_POINTS[3]);
    expect(s.rocks.map((x) => x.size)).toEqual([2, 2]);
    // Shoot the pieces down where they sit.
    for (const size of [2, 1] as const) {
      const piece = s.rocks.find((x) => x.size === size)!;
      s.rocks = [piece, ...s.rocks.filter((x) => x !== piece)];
      piece.vx = piece.vy = 0;
      piece.x = W / 2;
      piece.y = H / 2 - 3;
      for (const o of s.rocks.slice(1)) {
        o.vx = o.vy = 0;
        o.x = 1;
        o.y = H - 1;
      }
      s.shots = [];
      const before = s.score;
      let hit = false;
      for (let k = 0; k < STEP_HZ && !hit; k++) hit = s.step().rocksHit.some((h) => h.size === size);
      expect(hit).toBe(true);
      expect(s.score - before).toBe(ROCK_POINTS[size]);
    }
  });

  test('clearing a wave scores a bonus and brings one more big rock', () => {
    const s = calm();
    s.rocks = [];
    const ev = s.step();
    expect(ev.waveCleared).toBe(true);
    expect(s.score).toBe(WAVE_BONUS);
    let started = false;
    for (let k = 0; k < WAVE_GAP * STEP_HZ + 2 && !started; k++) started = s.step().waveStarted;
    expect(started).toBe(true);
    expect(s.wave).toBe(2);
    expect(s.rocks).toHaveLength(RocksSim.rocksFor(2));
    expect(RocksSim.rocksFor(2)).toBe(RocksSim.rocksFor(1) + 1);
  });

  test('a crash costs a life; the ship comes back in the middle and is safe for a while', () => {
    const s = calm();
    const r = s.rocks[0];
    s.rocks = [r];
    r.vx = r.vy = 0;
    r.x = s.shipX + 1.5;
    r.y = s.shipY;
    s.shipX = W / 2 - 3;
    s.shipY = 3;
    s.rocks[0].x = s.shipX;
    s.rocks[0].y = s.shipY;
    const ev = s.step();
    expect(ev.playerHit).not.toBeNull();
    expect(s.lives).toBe(START_LIVES - 1);
    expect(s.shipAlive).toBe(false);
    // The rock broke into pieces; move them out of the way of the middle.
    for (const p of s.rocks) {
      p.vx = p.vy = 0;
      p.x = 1;
      p.y = 1;
    }
    steps(s, RESPAWN_TIME + 0.05);
    expect(s.shipAlive).toBe(true);
    expect(s.shipX).toBe(W / 2);
    expect(s.shipY).toBe(H / 2);
    expect(s.safeLeft).toBeGreaterThan(SAFE_TIME - 0.2);
    // Sitting on a rock while safe does nothing.
    s.rocks[0].x = s.shipX;
    s.rocks[0].y = s.shipY;
    expect(s.step().playerHit).toBeNull();
  });

  test('respawn waits while a rock sits in the middle', () => {
    const s = calm();
    const r = s.rocks[0];
    s.rocks = [r];
    r.vx = r.vy = 0;
    r.size = 1;
    r.x = s.shipX;
    r.y = s.shipY;
    (s as unknown as { loseLife: (e: unknown) => void }).loseLife({});
    s.rocks = [{ ...r, size: 3, x: W / 2 + 1, y: H / 2 }];
    steps(s, RESPAWN_TIME + 1);
    expect(s.shipAlive).toBe(false);
    s.rocks[0].x = 1;
    s.rocks[0].y = 1;
    steps(s, 0.1);
    expect(s.shipAlive).toBe(true);
  });

  test('losing the last life ends the game', () => {
    const s = calm();
    s.lives = 1;
    s.rocks[0].x = s.shipX;
    s.rocks[0].y = s.shipY;
    const ev = s.step();
    expect(ev.gameOver).toBe(true);
    expect(s.over).toBe(true);
    expect(s.step().rocksHit).toHaveLength(0);
  });

  test('warp lands clear of rocks and then needs to charge', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = calm(seed);
      expect(s.warp()).toBe(true);
      for (const r of s.rocks)
        expect(Math.sqrt(dist2(s.shipX, s.shipY, r.x, r.y)) - ROCK_R[r.size]).toBeGreaterThanOrEqual(WARP_CLEAR);
      expect(s.warp()).toBe(false);
      steps(s, WARP_COOLDOWN + 0.05);
      if (!s.over && s.shipAlive) expect(s.warp()).toBe(true);
    }
  });

  test('saucers come, shoot, and score when hit', () => {
    const s = new RocksSim(3);
    for (const r of s.rocks) {
      r.vx = r.vy = 0;
      r.x = 1;
      r.y = 1;
    }
    (s as unknown as { saucerLeft: number }).saucerLeft = 0.01;
    let came = false;
    for (let k = 0; k < 5 && !came; k++) came = s.step().saucerCame;
    expect(came).toBe(true);
    const sc = s.saucer!;
    expect(sc.size).toBe(2); // wave 1: big ones only
    let fired = false;
    for (let k = 0; k < STEP_HZ * 2 && !fired && s.saucer; k++) fired = s.step().saucerFired;
    expect(fired).toBe(true);
    // Put a ship shot on it.
    s.saucer!.vx = s.saucer!.vy = 0;
    s.shots.push({ x: s.saucer!.x, y: s.saucer!.y + 0.2, vx: 0, vy: -1, life: 1, enemy: false });
    const before = s.score;
    const ev = s.step();
    expect(ev.saucerHit?.points).toBe(SAUCER_POINTS[2]);
    expect(s.score - before).toBe(SAUCER_POINTS[2]);
    expect(s.saucer).toBeNull();
  });

  test('extra life every 10000 points, up to five', () => {
    const s = calm();
    const add = (n: number) => (s as unknown as { addScore: (n: number, e: unknown) => void }).addScore(n, { extraLife: false });
    add(EXTRA_LIFE_EVERY);
    expect(s.lives).toBe(START_LIVES + 1);
    add(EXTRA_LIFE_EVERY * 5);
    expect(s.lives).toBe(MAX_LIVES);
  });

  test('an autoplayer scores and gets through a wave', () => {
    const s = new RocksSim(7);
    autoplay(s, 120);
    expect(s.score).toBeGreaterThan(500);
    expect(s.wave).toBeGreaterThanOrEqual(2);
  });
});

describe('Rock Blaster storage', () => {
  beforeEach(() => {
    const store: Record<string, string> = {};
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
      removeItem: (k: string) => {
        delete store[k];
      },
    } as Storage;
  });

  test('records bests and games, and resets', () => {
    const p = loadRocks();
    expect(p).toEqual({ bestScore: 0, bestWave: 0, games: 0 });
    expect(recordRocksGame(p, 1200, 3)).toBe(true);
    expect(recordRocksGame(p, 800, 4)).toBe(false);
    expect(loadRocks()).toEqual({ bestScore: 1200, bestWave: 4, games: 2 });
    expect(localStorage.getItem(ROCKS_KEY)).toContain('1200');
    resetRocks(p);
    expect(loadRocks()).toEqual({ bestScore: 0, bestWave: 0, games: 0 });
  });
});
