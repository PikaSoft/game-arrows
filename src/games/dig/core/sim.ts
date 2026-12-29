import { FUEL_PRICE, ItemId, ITEMS, Levels, MAX_ITEMS, MAX_TIER, RELIC_PRIZE, REPAIR_PRICE, startLevels, startStock, Stock, TIER_COST, tierValue, TOW_SHARE, UpgradeId } from './economy';
import { BEDROCK, Building, BUILDINGS, decodeDug, EMPTY, GAS, H, LAVA, ORE, ORES, RELIC, ROCK, ROW_M, SKY, START_X, W, World, WORLD_VERSION } from './world';

export const STEP_HZ = 120;
const DT = 1 / STEP_HZ;
/** Half the digger's width and height, in tiles: it fits a one-tile tunnel with a little room. */
export const HALF_W = 0.36;
export const HALF_H = 0.38;

const GRAVITY = 14;
const MAX_FALL = 16;
/** Landing faster than this hurts. */
export const SAFE_LANDING = 9;
const FALL_DAMAGE = 1.6;
const THRUST = 26;
const DRIVE = 26;
/** How fast the digger lines itself up with a tunnel it's being steered into. */
const NUDGE = 3;
/** Litres a second. */
const BURN_IDLE = 0.03;
const BURN_DRIVE = 0.1;
const BURN_FLY = 0.25;
const BURN_DRILL = 0.3;
/** Below this share of a tank the gauge warns. */
export const LOW_FUEL = 0.25;

export type TowReason = 'fuel' | 'hull';
export type DigEvent =
  | { type: 'drill'; seconds: number }
  | { type: 'dug'; tile: number; x: number; y: number; kept: boolean }
  | { type: 'blocked'; tile: number }
  | { type: 'hurt'; amount: number; from: 'fall' | 'lava' | 'gas' }
  | { type: 'towed'; reason: TowReason; fee: number; lost: number; relic: boolean; x: number; y: number }
  | { type: 'relicHome' };

/** A mine in progress, as it's stored. */
export interface SavedMine {
  world: number;
  seed: number;
  dug: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fuel: number;
  hull: number;
  cash: number;
  cargo: number[];
  levels: Levels;
  items: Stock;
  /** The relic is aboard, on its way up. */
  relic: boolean;
  /** Seconds played. */
  time: number;
}

interface Drill {
  tx: number;
  ty: number;
  dx: number;
  fromX: number;
  fromY: number;
  t: number;
  seconds: number;
}

/** Seconds to drill one tile in row y. */
export const drillSeconds = (y: number, tier: number): number => (0.55 * (1 + Math.max(0, y) / 250)) / tierValue('drill', tier);
export const lavaDamage = (y: number, cooling: number): number => (10 + y * 0.1) * (1 - tierValue('cooling', cooling));
export const gasDamage = (y: number, cooling: number): number => (15 + y * 0.15) * (1 - tierValue('cooling', cooling));

/** The rules of the mine with no drawing or timing: one `step()` is 1/STEP_HZ of a second. */
export class DigSim {
  world: World;
  /** The digger's middle, in tiles; rows count down from 0 at the surface. */
  x = START_X;
  y = -HALF_H;
  vx = 0;
  vy = 0;
  /** Where the player is steering, each from -1 to 1 (down is positive). */
  ix = 0;
  iy = 0;
  grounded = true;
  drill: Drill | null = null;
  /** -1 or 1: the way it last drove. */
  facing = 1;
  flying = false;
  fuel: number;
  hull: number;
  cash = 0;
  cargo: number[] = ORES.map(() => 0);
  levels: Levels = startLevels();
  items: Stock = startStock();
  relic = false;
  time = 0;
  private blockedAt = -1;

  constructor(readonly seed: number) {
    this.world = new World(seed);
    this.fuel = this.tank;
    this.hull = this.maxHull;
  }

  get tank(): number {
    return tierValue('tank', this.levels.tank);
  }
  get maxHull(): number {
    return tierValue('hull', this.levels.hull);
  }
  get hold(): number {
    return tierValue('hold', this.levels.hold);
  }
  get cargoCount(): number {
    return this.cargo.reduce((a, b) => a + b, 0);
  }
  get cargoValue(): number {
    return this.cargo.reduce((a, n, i) => a + n * ORES[i].value, 0);
  }
  /** Metres below the surface. */
  get depth(): number {
    return Math.max(0, Math.floor(this.y + 1)) * ROW_M;
  }
  get atSurface(): boolean {
    return this.y < 0;
  }
  /** The building the digger is parked at, if any. */
  get building(): Building | null {
    if (!this.grounded || !this.atSurface || this.drill) return null;
    return BUILDINGS.find((b) => this.x >= b.x && this.x <= b.x + b.w) ?? null;
  }

  steer(ix: number, iy: number): void {
    this.ix = Math.max(-1, Math.min(1, ix));
    this.iy = Math.max(-1, Math.min(1, iy));
  }

  private solid(tx: number, ty: number): boolean {
    return this.world.at(tx, ty) !== EMPTY;
  }

  step(): DigEvent[] {
    const ev: DigEvent[] = [];
    this.time += DT;
    if (this.drill) this.stepDrill(ev);
    else if (!this.tryDrill(ev)) this.move(ev);
    if (this.hull <= 0) this.tow('hull', ev);
    else if (this.fuel <= 0) this.tow('fuel', ev);
    if (this.relic && this.atSurface) this.bringRelicHome(ev);
    return ev;
  }

  // ---------- Drilling ----------

  /** Start on the tile being pushed against, if there is one. The ground must be underfoot. */
  private tryDrill(ev: DigEvent[]): boolean {
    if (!this.grounded) return false;
    const cx = Math.floor(this.x);
    const cy = Math.floor(this.y);
    let tx = cx;
    let ty = cy;
    let dx = 0;
    if (this.iy > 0.5 && this.iy > Math.abs(this.ix)) ty = cy + 1;
    else if (Math.abs(this.ix) > 0.5 && Math.abs(this.ix) >= Math.abs(this.iy)) {
      dx = Math.sign(this.ix);
      tx = cx + dx;
      const gap = dx > 0 ? tx - (this.x + HALF_W) : this.x - HALF_W - (tx + 1);
      if (gap > 0.02) return false;
    } else return false;
    const tile = this.world.at(tx, ty);
    if (tile === EMPTY) return false;
    if (tile === ROCK || tile === BEDROCK) {
      if (this.time - this.blockedAt > 0.8 || this.blockedAt < 0) ev.push({ type: 'blocked', tile });
      this.blockedAt = this.time;
      return false;
    }
    const seconds = drillSeconds(ty, this.levels.drill);
    this.drill = { tx, ty, dx, fromX: this.x, fromY: this.y, t: 0, seconds };
    if (dx) this.facing = dx;
    this.vx = this.vy = 0;
    this.flying = false;
    ev.push({ type: 'drill', seconds });
    return true;
  }

  private stepDrill(ev: DigEvent[]): void {
    const d = this.drill!;
    this.burn(BURN_DRILL);
    d.t += DT;
    const k = Math.min(1, d.t / d.seconds);
    // Always line up with the tile's column well before breaking into it.
    this.x = d.fromX + (d.tx + 0.5 - d.fromX) * (d.dx ? k : Math.min(1, k * 2.5));
    this.y = d.fromY + (d.ty + 1 - HALF_H - d.fromY) * k;
    if (k < 1) return;
    this.drill = null;
    this.dig(d.tx, d.ty, ev);
    this.grounded = this.solid(d.tx, d.ty + 1);
  }

  private dig(x: number, y: number, ev: DigEvent[]): void {
    const tile = this.world.at(x, y);
    this.world.setDug(x, y);
    let kept = false;
    if (tile >= ORE && this.cargoCount < this.hold) {
      this.cargo[tile - ORE]++;
      kept = true;
    } else if (tile === RELIC) this.relic = kept = true;
    ev.push({ type: 'dug', tile, x, y, kept });
    if (tile === LAVA) this.hurt(lavaDamage(y, this.levels.cooling), 'lava', ev);
    if (tile === GAS) this.hurt(gasDamage(y, this.levels.cooling), 'gas', ev);
  }

  // ---------- Moving ----------

  private move(ev: DigEvent[]): void {
    const top = tierValue('engine', this.levels.engine);
    const approach = (v: number, to: number, by: number) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));
    this.vx = approach(this.vx, this.ix * Math.min(top, 9), DRIVE * DT);
    if (Math.abs(this.ix) > 0.15) this.facing = Math.sign(this.ix);
    this.flying = this.iy < -0.2;
    if (this.flying) this.vy = approach(this.vy, this.iy * top, THRUST * DT);
    else this.vy = Math.min(MAX_FALL, this.vy + GRAVITY * DT);
    if (this.flying) this.burn(BURN_FLY);
    else if (Math.abs(this.ix) > 0.15) this.burn(BURN_DRIVE);
    else if (!(this.atSurface && this.grounded)) this.burn(BURN_IDLE);

    // Across, then up or down, stopping flush against whatever is in the way.
    const cx = Math.floor(this.x);
    const cy = Math.floor(this.y);
    let nx = this.x + this.vx * DT;
    if (this.vx !== 0) {
      const side = Math.sign(this.vx);
      const col = Math.floor(nx + side * HALF_W);
      if (col !== cx && this.hits(col, col, this.y - HALF_H, this.y + HALF_H)) {
        // Steered at the mouth of a tunnel but a little high or low: slip into line with it.
        if (!this.grounded && !this.solid(col, cy)) {
          const want = cy + 0.5;
          this.y += Math.max(-NUDGE * DT, Math.min(NUDGE * DT, want - this.y));
          this.vy = Math.max(-1, Math.min(1, this.vy));
        }
        nx = side > 0 ? col - HALF_W : col + 1 + HALF_W;
        this.vx = 0;
      }
    }
    this.x = nx;

    let ny = this.y + this.vy * DT;
    this.grounded = false;
    const left = this.x - HALF_W;
    const right = this.x + HALF_W;
    if (this.vy >= 0) {
      // A hair further, so resting on the ground counts as touching it.
      const row = Math.floor(ny + HALF_H + 1e-6);
      if (this.hitsRow(row, left, right)) {
        ny = row - HALF_H;
        if (this.vy > SAFE_LANDING) this.hurt((this.vy - SAFE_LANDING) * FALL_DAMAGE, 'fall', ev);
        this.vy = 0;
        this.grounded = true;
        // Straddling a shaft while steering down: slide over it and drop in.
        if (this.iy > 0.5 && !this.solid(Math.floor(this.x), row)) this.centre();
      }
    } else {
      const row = Math.floor(ny - HALF_H);
      if (this.hitsRow(row, left, right)) {
        ny = row + 1 + HALF_H;
        this.vy = 0;
        if (!this.solid(Math.floor(this.x), row)) this.centre();
      }
    }
    if (ny < -SKY) {
      ny = -SKY;
      this.vy = Math.max(0, this.vy);
    }
    this.y = ny;
  }

  /** Slide towards the middle of the column the digger is over. */
  private centre(): void {
    const want = Math.floor(this.x) + 0.5;
    this.x += Math.max(-NUDGE * DT, Math.min(NUDGE * DT, want - this.x));
  }

  private hits(col0: number, col1: number, top: number, bottom: number): boolean {
    for (let r = Math.floor(top + 1e-6); r <= Math.floor(bottom - 1e-6); r++) for (let c = col0; c <= col1; c++) if (this.solid(c, r)) return true;
    return false;
  }
  private hitsRow(row: number, left: number, right: number): boolean {
    for (let c = Math.floor(left + 1e-6); c <= Math.floor(right - 1e-6); c++) if (this.solid(c, row)) return true;
    return false;
  }

  private burn(rate: number): void {
    this.fuel = Math.max(0, this.fuel - rate * DT);
  }
  private hurt(amount: number, from: 'fall' | 'lava' | 'gas', ev: DigEvent[]): void {
    this.hull = Math.max(0, this.hull - amount);
    ev.push({ type: 'hurt', amount, from });
  }

  /** Park at the pump, at a standstill. */
  private toSurface(): void {
    this.x = START_X;
    this.y = -HALF_H;
    this.vx = this.vy = 0;
    this.drill = null;
    this.grounded = true;
    this.flying = false;
  }

  /**
   * Out of fuel or smashed: back to the surface without the ore, for a share of the cash.
   * Half a tank and half a hull come free, so there's always a way to carry on.
   */
  private tow(reason: TowReason, ev: DigEvent[]): void {
    const fee = Math.floor(this.cash * TOW_SHARE);
    ev.push({ type: 'towed', reason, fee, lost: this.cargoCount, relic: this.relic, x: this.x, y: this.y });
    this.cash -= fee;
    this.cargo = ORES.map(() => 0);
    if (this.relic) {
      // It goes back where it was.
      this.relic = false;
      for (let x = 0; x < W; x++) if (new World(this.seed).at(x, H - 1) === RELIC) this.world.setDug(x, H - 1, false);
    }
    this.fuel = Math.max(this.fuel, this.tank / 2);
    this.hull = Math.max(this.hull, this.maxHull / 2);
    this.toSurface();
  }

  private bringRelicHome(ev: DigEvent[]): void {
    this.relic = false;
    this.cash += RELIC_PRIZE;
    ev.push({ type: 'relicHome' });
  }

  // ---------- At the surface ----------

  /** Sell everything in the hold. Returns what it fetched. */
  sell(): number {
    const got = this.cargoValue;
    this.cash += got;
    this.cargo = ORES.map(() => 0);
    return got;
  }

  get fillCost(): number {
    return Math.ceil((this.tank - this.fuel) * FUEL_PRICE);
  }
  get mendCost(): number {
    return Math.ceil((this.maxHull - this.hull) * REPAIR_PRICE);
  }
  /** Fill the tank, or as much of it as the cash covers. */
  fill(): boolean {
    const cost = Math.min(this.fillCost, this.cash);
    if (cost <= 0) return false;
    this.fuel = Math.min(this.tank, this.fuel + cost / FUEL_PRICE);
    this.cash -= cost;
    return true;
  }
  mend(): boolean {
    const cost = Math.min(this.mendCost, this.cash);
    if (cost <= 0) return false;
    this.hull = Math.min(this.maxHull, this.hull + cost / REPAIR_PRICE);
    this.cash -= cost;
    return true;
  }

  /** Price of the next tier, or null at the top. */
  upgradeCost(id: UpgradeId): number | null {
    return this.levels[id] >= MAX_TIER ? null : TIER_COST[this.levels[id] + 1];
  }
  upgrade(id: UpgradeId): boolean {
    const cost = this.upgradeCost(id);
    if (cost === null || cost > this.cash) return false;
    const tank = this.tank;
    const hull = this.maxHull;
    this.cash -= cost;
    this.levels[id]++;
    // A bigger tank or hull comes with the extra already in it.
    this.fuel += this.tank - tank;
    this.hull += this.maxHull - hull;
    return true;
  }

  buyItem(id: ItemId): boolean {
    const price = ITEMS.find((i) => i.id === id)!.price;
    if (price > this.cash || this.items[id] >= MAX_ITEMS) return false;
    this.cash -= price;
    this.items[id]++;
    return true;
  }

  // ---------- Items ----------

  /** Use an item. Returns false, and keeps it, when there's none or it would do nothing. */
  useItem(id: ItemId): boolean {
    if (this.items[id] <= 0) return false;
    if (id === 'fuel') {
      if (this.fuel >= this.tank) return false;
      this.fuel = Math.min(this.tank, this.fuel + this.tank / 2);
    } else if (id === 'repair') {
      if (this.hull >= this.maxHull) return false;
      this.hull = Math.min(this.maxHull, this.hull + this.maxHull / 2);
    } else if (id === 'dynamite') {
      if (this.drill || !this.blast()) return false;
    } else {
      if (this.atSurface && !this.drill) return false;
      this.toSurface();
    }
    this.items[id]--;
    return true;
  }

  /** Clear the tiles round the digger. Ore, lava and gas go too; the relic and bedrock don't. */
  private blast(): boolean {
    const cx = Math.floor(this.x);
    const cy = Math.floor(this.y);
    let any = false;
    for (let y = cy - 1; y <= cy + 1; y++) {
      for (let x = cx - 1; x <= cx + 1; x++) {
        const t = this.world.at(x, y);
        if (t === EMPTY || t === BEDROCK || t === RELIC) continue;
        this.world.setDug(x, y);
        any = true;
      }
    }
    return any;
  }

  // ---------- Saving ----------

  /** The mine as it stands. A tile part way through being drilled is started again. */
  toSave(): SavedMine {
    const d = this.drill;
    return {
      world: WORLD_VERSION,
      seed: this.seed,
      dug: this.world.encode(),
      x: d ? d.fromX : this.x,
      y: d ? d.fromY : this.y,
      vx: this.vx,
      vy: this.vy,
      fuel: this.fuel,
      hull: this.hull,
      cash: this.cash,
      cargo: [...this.cargo],
      levels: { ...this.levels },
      items: { ...this.items },
      relic: this.relic,
      time: this.time,
    };
  }

  /**
   * Pick a saved mine up again. Returns null if it can't be read (it's then a new mine);
   * smaller damage is put right: figures are held within their limits, and a digger inside
   * solid ground goes to the surface.
   */
  static fromSave(raw: unknown): DigSim | null {
    if (!raw || typeof raw !== 'object') return null;
    const s = raw as Partial<Record<keyof SavedMine, unknown>>;
    const dug = decodeDug(s.dug);
    if (s.world !== WORLD_VERSION || typeof s.seed !== 'number' || !Number.isFinite(s.seed) || !dug) return null;
    const num = (v: unknown, lo: number, hi: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : or);
    const whole = (v: unknown, hi: number) => Math.floor(num(v, 0, hi, 0));
    const part = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
    const sim = new DigSim(s.seed);
    sim.world = new World(s.seed, dug);
    const levels = part(s.levels);
    for (const id of Object.keys(sim.levels) as UpgradeId[]) sim.levels[id] = whole(levels[id], MAX_TIER);
    const items = part(s.items);
    for (const id of Object.keys(sim.items) as ItemId[]) sim.items[id] = whole(items[id], MAX_ITEMS);
    const cargo = Array.isArray(s.cargo) ? s.cargo : [];
    let room = sim.hold;
    sim.cargo = ORES.map((_, i) => {
      const n = whole(cargo[i], room);
      room -= n;
      return n;
    });
    sim.cash = whole(s.cash, 1e12);
    sim.fuel = num(s.fuel, 0, sim.tank, sim.tank);
    sim.hull = num(s.hull, 0, sim.maxHull, sim.maxHull);
    sim.relic = s.relic === true;
    sim.time = num(s.time, 0, 1e9, 0);
    sim.x = num(s.x, HALF_W, W - HALF_W, START_X);
    sim.y = num(s.y, -SKY, H - HALF_H, -HALF_H);
    sim.vx = num(s.vx, -MAX_FALL, MAX_FALL, 0);
    sim.vy = num(s.vy, -MAX_FALL, MAX_FALL, 0);
    if (sim.hits(Math.floor(sim.x - HALF_W + 1e-6), Math.floor(sim.x + HALF_W - 1e-6), sim.y - HALF_H, sim.y + HALF_H)) sim.toSurface();
    sim.grounded = sim.vy >= 0 && sim.hitsRow(Math.floor(sim.y + HALF_H + 1e-6), sim.x - HALF_W, sim.x + HALF_W);
    return sim;
  }
}
