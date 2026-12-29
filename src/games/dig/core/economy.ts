/** Prices, upgrades and items. All money is whole in-game dollars. */
export type UpgradeId = 'drill' | 'hull' | 'engine' | 'tank' | 'hold' | 'cooling';

export interface Upgrade {
  id: UpgradeId;
  name: string;
  /** What each of the six tiers gives. */
  tiers: readonly number[];
  /** The tier's figure in words, for the workshop. */
  show(v: number): string;
}

export const UPGRADES: readonly Upgrade[] = [
  { id: 'drill', name: 'Drill', tiers: [1, 1.4, 1.9, 2.6, 3.5, 4.6], show: (v) => `${v}x speed` },
  { id: 'hull', name: 'Hull', tiers: [20, 35, 60, 100, 160, 250], show: (v) => `${v} strength` },
  { id: 'engine', name: 'Engine', tiers: [6, 7.5, 9, 11, 13.5, 16], show: (v) => `climbs ${v * 5} m/s` },
  { id: 'tank', name: 'Fuel tank', tiers: [12, 19, 29, 42, 60, 85], show: (v) => `${v} L` },
  { id: 'hold', name: 'Hold', tiers: [8, 14, 22, 34, 50, 75], show: (v) => `${v} ore` },
  { id: 'cooling', name: 'Cooling', tiers: [0, 0.15, 0.3, 0.45, 0.6, 0.75], show: (v) => (v ? `${Math.round(v * 100)}% less burn damage` : 'none') },
];
export const MAX_TIER = 5;
/** What it costs to go up to each tier; the first comes with the digger. */
export const TIER_COST = [0, 250, 1000, 4000, 15000, 50000] as const;

export type ItemId = 'fuel' | 'repair' | 'dynamite' | 'teleport';
export interface Item {
  id: ItemId;
  name: string;
  price: number;
  about: string;
}
export const ITEMS: readonly Item[] = [
  { id: 'fuel', name: 'Spare fuel', price: 150, about: 'Half a tank, anywhere.' },
  { id: 'repair', name: 'Repair kit', price: 250, about: 'Mends half the hull, anywhere.' },
  { id: 'dynamite', name: 'Dynamite', price: 200, about: 'Clears the tiles round you, rock too.' },
  { id: 'teleport', name: 'Teleporter', price: 800, about: 'Straight back to the surface.' },
];
export const MAX_ITEMS = 9;

export const FUEL_PRICE = 1;
export const REPAIR_PRICE = 2;
/** Share of your cash a tow costs. */
export const TOW_SHARE = 0.1;
export const RELIC_PRIZE = 100000;

export type Levels = Record<UpgradeId, number>;
export type Stock = Record<ItemId, number>;
export const startLevels = (): Levels => ({ drill: 0, hull: 0, engine: 0, tank: 0, hold: 0, cooling: 0 });
export const startStock = (): Stock => ({ fuel: 0, repair: 0, dynamite: 0, teleport: 0 });

export const tierValue = (id: UpgradeId, tier: number): number => UPGRADES.find((u) => u.id === id)!.tiers[tier];
