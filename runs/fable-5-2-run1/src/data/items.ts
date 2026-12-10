import type { StatKey, StatMod } from '../systems/stats';

export type Slot = 'weapon' | 'armor' | 'helm' | 'accessory';
export const SLOTS: readonly Slot[] = ['weapon', 'armor', 'helm', 'accessory'];
/** Equipment layout: weapon, armor, helm, accessory x2. */
export const EQUIP_SLOTS: readonly Slot[] = ['weapon', 'armor', 'helm', 'accessory', 'accessory'];
export const INVENTORY_SIZE = 20;

export interface RarityDef {
  name: string;
  color: string;
  affixes: number;
  mult: number;
  weight: number;
}
export const RARITIES: readonly RarityDef[] = [
  { name: 'Common', color: '#b8bcc4', affixes: 1, mult: 1.0, weight: 60 },
  { name: 'Uncommon', color: '#58c46a', affixes: 2, mult: 1.25, weight: 26 },
  { name: 'Rare', color: '#4a8cff', affixes: 3, mult: 1.55, weight: 10 },
  { name: 'Epic', color: '#b06cff', affixes: 4, mult: 1.9, weight: 3.2 },
  { name: 'Legendary', color: '#f08a2c', affixes: 5, mult: 2.4, weight: 0.8 },
];

export type WeaponKind = 'standard' | 'rapid' | 'heavy' | 'scatter' | 'seeker' | 'lance';

/** How an equipped weapon reshapes the class's primary attack. */
export interface WeaponKindDef {
  name: string;
  desc: string;
  dmg: number;
  rate: number;
  extraProjectiles: number;
  pierce: number;
  speed: number;
  spread: number;
  homing: boolean;
}
export const WEAPON_KINDS: Record<WeaponKind, WeaponKindDef> = {
  standard: { name: 'Sidearm', desc: 'Balanced shots', dmg: 1, rate: 1, extraProjectiles: 0, pierce: 0, speed: 1, spread: 1, homing: false },
  rapid: { name: 'Repeater', desc: 'Fires 35% faster, hits 20% softer', dmg: 0.8, rate: 1.35, extraProjectiles: 0, pierce: 0, speed: 1.1, spread: 1, homing: false },
  heavy: { name: 'Cannon', desc: 'Slow heavy shots that pierce', dmg: 1.6, rate: 0.68, extraProjectiles: 0, pierce: 1, speed: 0.9, spread: 1, homing: false },
  scatter: { name: 'Scatterer', desc: '+2 projectiles in a wide fan', dmg: 0.62, rate: 1, extraProjectiles: 2, pierce: 0, speed: 1, spread: 1.7, homing: false },
  seeker: { name: 'Seeker', desc: 'Shots curve toward enemies', dmg: 0.9, rate: 1, extraProjectiles: 0, pierce: 0, speed: 0.9, spread: 1, homing: true },
  lance: { name: 'Lance', desc: 'Fast shots that pierce 3 enemies', dmg: 0.95, rate: 0.9, extraProjectiles: 0, pierce: 3, speed: 1.45, spread: 0.6, homing: false },
};
export const WEAPON_KIND_IDS = Object.keys(WEAPON_KINDS) as WeaponKind[];

export const SLOT_NAMES: Record<Slot, readonly string[]> = {
  weapon: ['Sidearm'],
  armor: ['Hauberk', 'Coat', 'Cuirass'],
  helm: ['Helm', 'Hood', 'Visor'],
  accessory: ['Ring', 'Charm', 'Amulet'],
};

export interface AffixDef {
  stat: StatKey;
  kind: 'flat' | 'pct';
  min: number;
  max: number;
  slots: readonly Slot[];
  /** Whether the value grows with item level (flat combat stats do). */
  scales: boolean;
  suffix: string;
  minRarity?: number;
  weight?: number;
  fixed?: boolean;
}

export const AFFIXES: readonly AffixDef[] = [
  { stat: 'hp', kind: 'flat', min: 8, max: 16, slots: ['armor', 'helm', 'accessory'], scales: true, suffix: 'of Vigor' },
  { stat: 'hp', kind: 'pct', min: 0.04, max: 0.08, slots: ['armor', 'helm'], scales: false, suffix: 'of the Ox' },
  { stat: 'hpRegen', kind: 'flat', min: 0.4, max: 0.9, slots: ['armor', 'helm', 'accessory'], scales: true, suffix: 'of Mending' },
  { stat: 'attack', kind: 'flat', min: 1.5, max: 3, slots: ['weapon', 'accessory'], scales: true, suffix: 'of Might' },
  { stat: 'attack', kind: 'pct', min: 0.04, max: 0.08, slots: ['weapon', 'accessory'], scales: false, suffix: 'of Fury' },
  { stat: 'defense', kind: 'flat', min: 2, max: 4, slots: ['armor', 'helm'], scales: true, suffix: 'of Stone' },
  { stat: 'defense', kind: 'pct', min: 0.05, max: 0.1, slots: ['armor', 'helm'], scales: false, suffix: 'of the Wall' },
  { stat: 'moveSpeed', kind: 'pct', min: 0.03, max: 0.06, slots: ['armor', 'accessory'], scales: false, suffix: 'of Haste' },
  { stat: 'attackSpeed', kind: 'pct', min: 0.04, max: 0.08, slots: ['weapon', 'accessory', 'helm'], scales: false, suffix: 'of Flurry' },
  { stat: 'critChance', kind: 'flat', min: 0.02, max: 0.04, slots: ['weapon', 'accessory', 'helm'], scales: false, suffix: 'of Precision' },
  { stat: 'critDamage', kind: 'flat', min: 0.08, max: 0.16, slots: ['weapon', 'accessory'], scales: false, suffix: 'of Ruin' },
  { stat: 'cdr', kind: 'flat', min: 0.02, max: 0.04, slots: ['helm', 'accessory'], scales: false, suffix: 'of Focus' },
  { stat: 'pickupRadius', kind: 'flat', min: 10, max: 20, slots: ['accessory', 'helm'], scales: false, suffix: 'of Greed' },
  { stat: 'projectiles', kind: 'flat', min: 1, max: 1, slots: ['weapon', 'accessory'], scales: false, suffix: 'of Multitudes', minRarity: 3, weight: 0.5, fixed: true },
];

export interface Item {
  id: number;
  name: string;
  slot: Slot;
  rarity: number;
  ilvl: number;
  /** Implicit mods first (count = implicits), then rolled affixes. */
  mods: StatMod[];
  implicits: number;
  weaponKind?: WeaponKind;
}
