import { afterEach, describe, expect, it, vi } from 'vitest';
import { ITEMS, MAX_ITEMS, MAX_TIER, TIER_COST, UpgradeId, UPGRADES } from '../src/games/dig/core/economy';
import { DigEvent, DigSim, drillSeconds, gasDamage, HALF_H, lavaDamage, STEP_HZ } from '../src/games/dig/core/sim';
import { BEDROCK, decodeDug, EARTH, EMPTY, GAS, H, LAVA, ORE, ORES, RELIC, relicColumn, ROCK, tileAt, W, World } from '../src/games/dig/core/world';
import { DIG_KEY, loadDig, resetDig, saveDig } from '../src/games/dig/game/storage';

const run = (s: DigSim, seconds: number): DigEvent[] => {
  const all: DigEvent[] = [];
  for (let i = 0; i < seconds * STEP_HZ; i++) all.push(...s.step());
  return all;
};

/** The first tile of a kind with earth above it, away from the sides. */
function find(seed: number, kind: number, ok: (x: number, y: number) => boolean = () => true): [number, number] {
  for (let y = 5; y < H - 3; y++) for (let x = 2; x < W - 2; x++) if (tileAt(seed, x, y) === kind && ok(x, y)) return [x, y];
  throw new Error(`no ${kind}`);
}
/** A digger standing in a one-tile hole right above (x, y). */
function above(seed: number, x: number, y: number): DigSim {
  const s = new DigSim(seed);
  s.world.setDug(x, y - 1);
  s.x = x + 0.5;
  s.y = y - HALF_H;
  return s;
}
const max = (s: DigSim) => {
  for (const u of UPGRADES) {
    s.cash = 1e6;
    while (s.upgrade(u.id));
  }
  s.cash = 0;
  return s;
};

describe('dig world', () => {
  it('is the same every time for a seed, and differs between seeds', () => {
    let same = 0;
    for (let y = 1; y < 200; y++) {
      for (let x = 0; x < W; x++) {
        expect(tileAt(7, x, y)).toBe(tileAt(7, x, y));
        if (tileAt(7, x, y) === tileAt(8, x, y)) same++;
      }
    }
    expect(same).toBeLessThan(199 * W * 0.85);
  });

  it('has not changed layout under WORLD_VERSION 1', () => {
    // Saved mines rely on this. If it fails, raise WORLD_VERSION and keep the old layout.
    let sum = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) sum = (Math.imul(sum, 31) + tileAt(12345, x, y)) >>> 0;
    expect(sum).toMatchInlineSnapshot(`2202881617`);
  });

  it('keeps each ore in its rows, with every ore present', () => {
    for (const seed of [1, 2, 3]) {
      const count = ORES.map(() => 0);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const t = tileAt(seed, x, y);
          if (t < ORE) continue;
          expect(y).toBeGreaterThanOrEqual(ORES[t - ORE].from);
          expect(y).toBeLessThanOrEqual(ORES[t - ORE].to);
          count[t - ORE]++;
        }
      }
      expect(Math.min(...count)).toBeGreaterThan(20);
    }
  });

  it('can always be dug down to the relic without dynamite', () => {
    for (let seed = 0; seed < 60; seed++) {
      // Down and sideways only, never through rock. The way back up is the hole just dug.
      let open = new Set<number>();
      for (let x = 0; x < W; x++) if (tileAt(seed, x, 0) !== BEDROCK) open.add(x);
      for (let y = 1; y < H; y++) {
        const pass = (x: number) => ![ROCK, BEDROCK].includes(tileAt(seed, x, y));
        const next = new Set([...open].filter(pass));
        for (const x of [...next]) for (const d of [-1, 1]) for (let c = x + d; pass(c) && !next.has(c); c += d) next.add(c);
        open = next;
      }
      expect(open.has(relicColumn(seed)), `seed ${seed}`).toBe(true);
      expect(tileAt(seed, relicColumn(seed), H - 1)).toBe(RELIC);
    }
  });

  it('packs the dug tiles small and reads them back', () => {
    const w = new World(5);
    for (const [x, y] of [[0, 1], [31, 599], [12, 300]]) w.setDug(x, y);
    const text = w.encode();
    expect(text.length).toBeLessThan(3300);
    const back = new World(5, decodeDug(text)!);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) expect(back.at(x, y)).toBe(w.at(x, y));
    expect(decodeDug('!!')).toBeNull();
    expect(decodeDug('AAAA')).toBeNull();
    expect(decodeDug(3)).toBeNull();
  });
});

describe('dig rules', () => {
  it('rests on the pump slab without burning fuel', () => {
    const s = new DigSim(1);
    run(s, 5);
    expect(s.y).toBeCloseTo(-HALF_H);
    expect(s.building?.id).toBe('pump');
    expect(s.fuel).toBe(s.tank);
    s.steer(0, 1);
    expect(run(s, 2)).toEqual([{ type: 'blocked', tile: BEDROCK }]);
  });

  it('drills down and sideways, not up', () => {
    const [x, y] = find(1, EARTH, (a, b) => tileAt(1, a, b + 1) === EARTH && tileAt(1, a + 1, b) === EARTH && tileAt(1, a + 1, b + 1) === EARTH && tileAt(1, a, b - 2) === EARTH);
    const s = above(1, x, y);
    s.steer(0, 1);
    while (!s.world.isDug(x, y)) s.step();
    s.steer(1, 0);
    run(s, drillSeconds(y, 0) + 0.3);
    expect(s.world.at(x + 1, y)).toBe(EMPTY);
    const up = above(1, x, y);
    up.steer(0, -1);
    run(up, 3);
    expect(up.world.isDug(x, y - 2)).toBe(false);
    expect(up.y).toBeGreaterThan(y - 1);
  });

  it('keeps ore while there is room, and loses it when full', () => {
    const [x, y] = find(1, ORE);
    const s = above(1, x, y);
    s.steer(0, 1);
    const ev = run(s, drillSeconds(y, 0) + 0.02);
    expect(ev).toContainEqual({ type: 'dug', tile: ORE, x, y, kept: true });
    expect(s.cargoCount).toBe(1);
    expect(s.sell()).toBe(ORES[0].value);
    expect(s.cash).toBe(ORES[0].value);
    const full = above(1, x, y);
    full.cargo[1] = full.hold;
    full.steer(0, 1);
    expect(run(full, drillSeconds(y, 0) + 0.02)).toContainEqual({ type: 'dug', tile: ORE, x, y, kept: false });
    expect(full.cargoCount).toBe(full.hold);
  });

  it('stops at rock, which dynamite clears', () => {
    const [x, y] = find(1, ROCK);
    const s = above(1, x, y);
    s.steer(0, 1);
    expect(run(s, 1)).toEqual([{ type: 'blocked', tile: ROCK }]);
    s.items.dynamite = 1;
    expect(s.useItem('dynamite')).toBe(true);
    expect(s.world.at(x, y)).toBe(EMPTY);
    expect(s.items.dynamite).toBe(0);
    expect(s.useItem('dynamite')).toBe(false);
  });

  it('hurts in lava and gas, less with cooling', () => {
    for (const [kind, damage] of [[LAVA, lavaDamage], [GAS, gasDamage]] as const) {
      const [x, y] = find(1, kind);
      const s = above(1, x, y);
      s.levels.hull = MAX_TIER;
      s.hull = s.maxHull;
      s.steer(0, 1);
      run(s, drillSeconds(y, 0) + 0.01);
      expect(s.maxHull - s.hull).toBeCloseTo(damage(y, 0));
      expect(damage(y, MAX_TIER)).toBeLessThan(damage(y, 0) / 2);
    }
  });

  it('hurts to land hard but not to land gently', () => {
    const drop = (steer: (s: DigSim) => void) => {
      const s = new DigSim(1);
      for (let y = 1; y < 40; y++) s.world.setDug(2, y);
      s.world.setDug(2, 0);
      s.x = 2.5;
      s.y = 0.5;
      s.grounded = false;
      for (let i = 0; i < 8 * STEP_HZ; i++) {
        steer(s);
        s.step();
      }
      return s;
    };
    expect(drop(() => {}).hull).toBeLessThan(new DigSim(1).maxHull);
    expect(drop((s) => s.steer(0, s.vy > 6 ? -0.4 : 0)).hull).toBe(new DigSim(1).maxHull);
  });

  it('tows a broke, empty digger up with enough to carry on', () => {
    const s = above(1, 10, 30);
    s.world.setDug(10, 20);
    s.cargo[0] = 3;
    s.levels.drill = 2;
    s.fuel = 0.001;
    const ev = run(s, 1);
    expect(ev.find((e) => e.type === 'towed')).toMatchObject({ reason: 'fuel', fee: 0, lost: 3 });
    expect(s.fuel).toBeGreaterThanOrEqual(s.tank / 2 - 0.1);
    expect(s.building?.id).toBe('pump');
    expect(s.cargoCount).toBe(0);
    expect(s.levels.drill).toBe(2);
    expect(s.world.isDug(10, 20)).toBe(true);
    s.cash = 1000;
    s.hull = 0;
    expect(run(s, 0.02)[0]).toMatchObject({ type: 'towed', reason: 'hull', fee: 100 });
    expect(s.cash).toBe(900);
    expect(s.hull).toBe(s.maxHull / 2);
  });

  it('uses items only when they would help', () => {
    const s = new DigSim(1);
    for (const i of ITEMS) {
      s.cash = i.price - 1;
      expect(s.buyItem(i.id)).toBe(false);
      s.cash = i.price * 20;
      for (let n = 0; n < 12; n++) s.buyItem(i.id);
      expect(s.items[i.id]).toBe(MAX_ITEMS);
      expect(s.cash).toBe(i.price * (20 - MAX_ITEMS));
      expect(s.useItem(i.id), i.id).toBe(false);
    }
    s.fuel = 1;
    s.hull = 1;
    s.y = 10.5;
    s.world.setDug(16, 10);
    expect(s.useItem('fuel') && s.useItem('repair') && s.useItem('teleport')).toBe(true);
    expect(s.fuel).toBe(1 + s.tank / 2);
    expect(s.hull).toBe(1 + s.maxHull / 2);
    expect(s.atSurface).toBe(true);
    expect(s.items).toEqual({ fuel: 8, repair: 8, dynamite: 9, teleport: 8 });
  });

  it('sells upgrades, fuel and repairs for the right money', () => {
    const s = new DigSim(1);
    s.cash = TIER_COST[1] - 1;
    expect(s.upgrade('tank')).toBe(false);
    s.cash++;
    expect(s.upgrade('tank')).toBe(true);
    expect(s.cash).toBe(0);
    expect(s.fuel).toBe(s.tank);
    s.fuel = 5;
    s.cash = 4;
    expect(s.fill()).toBe(true);
    expect([s.fuel, s.cash]).toEqual([9, 0]);
    expect(s.fill()).toBe(false);
    s.hull = 10;
    s.cash = 1000;
    s.mend();
    expect([s.hull, s.cash]).toEqual([20, 980]);
    expect(max(s).upgradeCost('drill')).toBeNull();
  });

  it('pays for the relic at the surface, and puts it back after a tow', () => {
    const x = relicColumn(3);
    const s = max(above(3, x, H - 1));
    s.steer(0, 1);
    run(s, 1);
    expect(s.relic).toBe(true);
    s.hull = 0;
    run(s, 0.01);
    expect(s.relic).toBe(false);
    expect(s.world.at(x, H - 1)).toBe(RELIC);
    s.relic = true;
    expect(run(s, 0.01)).toContainEqual({ type: 'relicHome' });
    expect(s.relic).toBe(false);
    expect(s.cash).toBeGreaterThan(0);
  });
});

describe('dig saves', () => {
  const store = new Map<string, string>();
  const stub = () => vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  afterEach(() => {
    vi.unstubAllGlobals();
    store.clear();
  });

  it('comes back the same and carries on the same', () => {
    stub();
    const a = new DigSim(99);
    a.x = 8.5;
    const wiggle = (s: DigSim, i: number) => s.steer(Math.sin(i / 200), Math.cos(i / 330) + 0.3);
    for (let i = 0; i < 3000; i++) {
      wiggle(a, i);
      a.step();
    }
    while (a.drill) a.step();
    a.cash = 1234;
    a.items.dynamite = 2;
    saveDig({ ...loadDig(), saved: a.toSave(), bestDepth: 50 });
    const p = loadDig();
    expect(p.bestDepth).toBe(50);
    const b = DigSim.fromSave(p.saved)!;
    expect(b.toSave()).toEqual(a.toSave());
    for (let i = 0; i < 3000; i++) {
      wiggle(a, i);
      wiggle(b, i);
      a.step();
      b.step();
    }
    const [sa, sb] = [a.toSave(), b.toSave()];
    expect(sb).toEqual(sa);
    resetDig(p);
    expect(loadDig().saved).toBeNull();
  });

  it('saved half way through a tile, comes back outside the ground', () => {
    const [x, y] = find(1, EARTH);
    const s = above(1, x, y);
    s.steer(0, 1);
    run(s, 0.2);
    expect(s.drill).not.toBeNull();
    const b = DigSim.fromSave(s.toSave())!;
    expect(b.y).toBeCloseTo(y - HALF_H);
    expect(b.grounded).toBe(true);
  });

  it('copes with damaged saves', () => {
    stub();
    for (const text of ['', '{', 'null', '[]', '7', '{"saved":5,"bestDepth":"x","earned":-4}']) {
      store.set(DIG_KEY, text);
      expect(loadDig()).toEqual({ bestDepth: 0, earned: 0, tows: 0, relics: 0, saved: null });
    }
    const good = new DigSim(4).toSave();
    for (const bad of [null, 3, {}, { ...good, world: 99 }, { ...good, dug: 'x' }, { ...good, seed: NaN }]) expect(DigSim.fromSave(bad)).toBeNull();
    const s = DigSim.fromSave({ ...good, cash: -5, fuel: 1e9, hull: 'x', cargo: [999, 'a', 4], levels: { drill: 77, tank: -2 }, items: null, x: 5, y: 100 })!;
    expect(s.cash).toBe(0);
    expect(s.fuel).toBe(s.tank);
    expect(s.hull).toBe(s.maxHull);
    expect(s.cargoCount).toBe(s.hold);
    expect(s.levels.drill).toBe(MAX_TIER);
    expect(s.levels.tank).toBe(0);
    expect(s.atSurface).toBe(true);
    run(s, 1);
  });

  it('still plays when storage is blocked', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('no'); },
      setItem: () => { throw new Error('no'); },
    });
    expect(saveDig(loadDig())).toBe(false);
  });
});

// ---------- A test player ----------

/**
 * Digs with the real controls. It picks the next tile (ore close by first, then down),
 * remembers the open tiles, and goes home by the shortest open way when it should.
 */
class Bot {
  trips = 0;
  tows = 0;
  steps = 0;
  best = 0;
  won = false;
  /** How deep to start digging: less after a tow, more after a good trip. */
  private limit = H;
  constructor(readonly s: DigSim) {}

  private step(ix: number, iy: number) {
    this.s.steer(ix, iy);
    for (const e of this.s.step()) {
      if (e.type === 'towed') this.tows++;
      if (e.type === 'relicHome') this.won = true;
    }
    this.steps++;
    this.best = Math.max(this.best, this.s.depth);
  }
  private get cell(): [number, number] {
    return [Math.floor(this.s.x), Math.floor(this.s.y)];
  }

  /** Go to the next tile over, open or not. False if it takes far too long. */
  private to(tx: number, ty: number): boolean {
    const s = this.s;
    const tows = this.tows;
    for (let i = 0; i < 6 * STEP_HZ; i++) {
      const [cx, cy] = this.cell;
      if (this.tows > tows) return false;
      if (cx === tx && cy === ty && !s.drill && Math.abs(s.x - tx - 0.5) < 0.13) return true;
      const off = tx + 0.5 - s.x;
      if (s.drill) this.step(tx > cx ? 1 : tx < cx ? -1 : 0, ty > cy ? 1 : 0);
      else if (ty > cy) this.step(Math.max(-0.4, Math.min(0.4, off * 3)), s.vy > 6 ? -0.3 : Math.abs(off) < 0.13 ? 1 : 0);
      else if (ty < cy) this.step(Math.max(-0.4, Math.min(0.4, off * 3)), -1);
      else if (tx === cx) this.step(Math.max(-0.5, Math.min(0.5, off * 4)), s.vy > 0.5 ? -0.21 : 0);
      else this.step(Math.sign(tx - cx), s.grounded ? 0 : s.y - Math.floor(s.y) > 0.55 ? -0.25 : 0);
    }
    return false;
  }

  /** The shortest way through open tiles to a goal, as tiles to visit. */
  private path(goal: (x: number, y: number) => boolean): [number, number][] | null {
    const [sx, sy] = this.cell;
    const key = (x: number, y: number) => (y + 5) * W + x;
    const from = new Map<number, [number, number] | null>([[key(sx, sy), null]]);
    const queue: [number, number][] = [[sx, sy]];
    for (const [x, y] of queue) {
      if (goal(x, y)) {
        const out: [number, number][] = [];
        for (let p: [number, number] | null = [x, y]; p; p = from.get(key(...p))!) out.unshift(p);
        return out.slice(1);
      }
      for (const [a, b] of [[x, y - 1], [x + 1, y], [x - 1, y], [x, y + 1]] as [number, number][]) {
        if (b < -1 || a < 0 || a >= W || from.has(key(a, b)) || this.s.world.at(a, b) !== EMPTY) continue;
        from.set(key(a, b), [x, y]);
        queue.push([a, b]);
      }
    }
    return null;
  }
  private follow(path: [number, number][] | null): boolean {
    return !!path && path.every(([x, y]) => this.to(x, y));
  }

  private shop() {
    const s = this.s;
    s.sell();
    s.fill();
    s.mend();
    const order: UpgradeId[] = ['tank', 'drill', 'hold', 'hull', 'engine', 'cooling'];
    for (;;) {
      const id = order.filter((u) => s.upgradeCost(u) !== null).sort((a, b) => s.upgradeCost(a)! - s.upgradeCost(b)!)[0];
      if (!id || s.cash < s.upgradeCost(id)! + 60) break;
      s.upgrade(id);
    }
    if (s.levels.drill === MAX_TIER) while (s.items.dynamite < 5 && s.buyItem('dynamite'));
  }

  /** One trip: down through the open ground, dig until it's time, home, and spend. */
  trip() {
    const s = this.s;
    this.trips++;
    const tows = this.tows;
    // To the deepest tile that can be reached, within the limit.
    let deep = -1;
    this.path((_, y) => (y <= this.limit && (deep = Math.max(deep, y)), false));
    if (deep >= 0) this.follow(this.path((_, y) => y === deep));
    else this.follow(this.path((x, y) => y === -1 && x === 8));
    if (this.limit < H && this.tows === tows) {
      // Start a fresh shaft beside the old one.
      const d = this.s.x < W / 2 ? 1 : -1;
      for (let i = 0; i < 5; i++) {
        const [x, y] = this.cell;
        if ([ROCK, BEDROCK, LAVA, GAS].includes(s.world.at(x + d, y)) || !this.to(x + d, y)) break;
      }
    }
    /** Fuel for the way home from here, with some to spare. */
    let far = 0;
    let checked = NaN;
    const climb = () => {
      if (checked !== this.cell[1]) far = this.path((_, y) => y === -1)?.length ?? H;
      checked = this.cell[1];
      return 2 + (far / UPGRADES[2].tiers[s.levels.engine]) * 0.25 * 1.35;
    };
    const began = this.cell[1];
    let stuck = 0;
    while (this.tows === tows && s.cargoCount < s.hold && s.fuel > climb() && s.hull > s.maxHull * 0.4 && !s.relic && stuck < 4) {
      const [x, y] = this.cell;
      const cost = (a: number, b: number) => {
        const t = s.world.at(a, b);
        if (t === ROCK || t === BEDROCK) return 99;
        return t === LAVA || t === GAS ? 8 : 0;
      };
      const reach = (d: number, n: number) => Array.from({ length: n }, (_, i) => cost(x + d * (i + 1), y)).every((c) => c === 0);
      const wanted = (a: number) => s.world.at(a, y) >= ORE || s.world.at(a, y) === RELIC;
      let move: [number, number] | null = null;
      for (const n of [1, 2, 3]) for (const d of [1, -1]) if (!move && s.grounded && wanted(x + d * n) && reach(d, n)) move = [x + d, y];
      if (!move && y >= H - 1) {
        const rx = relicColumn(s.seed);
        move = [x + Math.sign(rx - x), y];
      }
      if (!move) {
        const c = cost(x, y + 1);
        if (c === 0) move = [x, y + 1];
        else {
          const side = [1, 2, 3, 4, 5, 6].flatMap((n) => [n, -n]).find((n) => {
            const d = Math.sign(n);
            return reach(d, Math.abs(n)) && cost(x + n, y + 1) === 0;
          });
          if (side && s.grounded) for (let i = 1; i <= Math.abs(side); i++) this.to(x + Math.sign(side) * i, y);
          move = c < 99 || side ? [this.cell[0], this.cell[1] + 1] : [x + 1, y];
        }
      }
      if (!this.to(...move) && !s.useItem('dynamite')) stuck++;
    }
    if (this.tows === tows) this.follow(this.path((_, y) => y === -1));
    if (!s.atSurface) {
      // Stranded: sit until the tow comes.
      while (this.tows === tows && this.steps < 1e7) this.step(0, 0);
    }
    this.limit = this.tows > tows ? Math.max(10, Math.floor(Math.min(this.limit, began) * 0.8)) : Math.min(H, this.limit + 40);
    this.shop();
  }
}

describe('dig economy', () => {
  it('buys a first upgrade within a few trips', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const bot = new Bot(new DigSim(seed));
      while (Object.values(bot.s.levels).every((l) => l === 0) && bot.trips < 5) bot.trip();
      expect(bot.trips, `seed ${seed}`).toBeLessThan(5);
    }
  });

  it('can be won from nothing', () => {
    for (const seed of [1, 2, 3]) {
      const bot = new Bot(new DigSim(seed));
      while (!bot.won && bot.trips < 150) {
        bot.trip();
      }
      const minutes = bot.steps / STEP_HZ / 60;
      expect(bot.won, `seed ${seed}: ${bot.best} m after ${bot.trips} trips, ${Math.round(minutes)} min`).toBe(true);
      // Long enough to be worth saving, short enough to finish.
      expect(minutes).toBeGreaterThan(45);
      expect(minutes).toBeLessThan(240);
    }
  }, 120000);
});
