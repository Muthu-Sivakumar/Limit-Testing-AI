import {
  AFFIXES, RARITIES, SLOTS, SLOT_NAMES, WEAPON_KINDS, WEAPON_KIND_IDS,
  type AffixDef, type Item, type Slot, type WeaponKind,
} from '../data/items';
import { MOBS, type MobType } from '../data/mobs';
import type { StatMod } from './stats';

type Rand = () => number;

let nextItemId = 1;

/** Chance that a kill drops gear. Elites drop far more often; bosses always do. */
export function dropChance(type: MobType, elite: boolean): number {
  if (type === 'boss') return 1;
  const base = MOBS[type].dropChance;
  return elite ? Math.min(1, base * 4 + 0.25) : base;
}

/** Luck skews the weights toward higher tiers: weight_i * (1 + luck)^i. */
export function rollRarity(rand: Rand, luck = 0, minRarity = 0): number {
  let total = 0;
  const w: number[] = [];
  for (let i = 0; i < RARITIES.length; i++) {
    const v = i < minRarity ? 0 : RARITIES[i]!.weight * Math.pow(1 + luck, i);
    w.push(v);
    total += v;
  }
  let x = rand() * total;
  for (let i = 0; i < w.length; i++) {
    x -= w[i]!;
    if (x < 0) return i;
  }
  return RARITIES.length - 1;
}

/** Power multiplier for flat combat stats at an item level. */
export function ilvlScale(ilvl: number): number {
  return 1 + 0.1 * (Math.max(1, ilvl) - 1);
}

function round(v: number, kind: 'flat' | 'pct', a: AffixDef | null): number {
  if (a?.fixed) return v;
  if (kind === 'pct' || (a !== null && a.max < 1)) return Math.round(v * 1000) / 1000;
  return Math.round(v * 10) / 10;
}

function rollAffix(a: AffixDef, rarity: number, ilvl: number, rand: Rand): StatMod {
  if (a.fixed) return { stat: a.stat, kind: a.kind, value: a.min };
  const r = a.min + (a.max - a.min) * rand();
  const growth = a.scales ? ilvlScale(ilvl) : Math.min(1.5, 1 + 0.02 * (ilvl - 1));
  return { stat: a.stat, kind: a.kind, value: round(r * RARITIES[rarity]!.mult * growth, a.kind, a) };
}

function implicitMods(slot: Slot, rarity: number, ilvl: number): StatMod[] {
  const s = RARITIES[rarity]!.mult * ilvlScale(ilvl);
  const f = (v: number): number => Math.round(v * s * 10) / 10;
  switch (slot) {
    case 'weapon': return [{ stat: 'attack', kind: 'flat', value: f(3) }];
    case 'armor': return [{ stat: 'defense', kind: 'flat', value: f(4) }, { stat: 'hp', kind: 'flat', value: f(10) }];
    case 'helm': return [{ stat: 'defense', kind: 'flat', value: f(2) }, { stat: 'hp', kind: 'flat', value: f(6) }];
    case 'accessory': return [];
  }
}

export interface RollOpts {
  slot?: Slot;
  rarity?: number;
  minRarity?: number;
  luck?: number;
  weaponKind?: WeaponKind;
}

/** Rolls a complete item: slot, rarity tier, implicit stats and unique random affixes. */
export function rollItem(rand: Rand, ilvl: number, opts: RollOpts = {}): Item {
  const slot = opts.slot ?? (rand() < 0.3 ? 'weapon' : SLOTS[1 + Math.floor(rand() * 3)]!);
  const rarity = opts.rarity ?? rollRarity(rand, opts.luck ?? 0, opts.minRarity ?? 0);
  const def = RARITIES[rarity]!;
  const mods = implicitMods(slot, rarity, ilvl);
  const implicits = mods.length;

  const pool = AFFIXES.filter((a) => a.slots.includes(slot) && rarity >= (a.minRarity ?? 0));
  const count = Math.min(pool.length, def.affixes + (slot === 'accessory' ? 1 : 0));
  let suffix = '';
  for (let i = 0; i < count; i++) {
    let total = 0;
    for (const a of pool) total += a.weight ?? 1;
    let x = rand() * total;
    let idx = pool.length - 1;
    for (let j = 0; j < pool.length; j++) {
      x -= pool[j]!.weight ?? 1;
      if (x < 0) { idx = j; break; }
    }
    const a = pool.splice(idx, 1)[0]!;
    if (i === 0) suffix = a.suffix;
    mods.push(rollAffix(a, rarity, ilvl, rand));
  }

  let weaponKind: WeaponKind | undefined;
  let base: string;
  if (slot === 'weapon') {
    weaponKind = opts.weaponKind ?? WEAPON_KIND_IDS[Math.floor(rand() * WEAPON_KIND_IDS.length)]!;
    base = WEAPON_KINDS[weaponKind].name;
  } else {
    const names = SLOT_NAMES[slot];
    base = names[Math.floor(rand() * names.length)]!;
  }
  const item: Item = { id: nextItemId++, name: `${base} ${suffix}`.trim(), slot, rarity, ilvl, mods, implicits };
  if (weaponKind) item.weaponKind = weaponKind;
  return item;
}

/** Rolls the gear (if any) a dying mob leaves behind. */
export function rollDrops(rand: Rand, type: MobType, elite: boolean, ilvl: number): Item[] {
  if (type === 'boss') {
    return [
      rollItem(rand, ilvl + 1, { minRarity: 2, luck: 2 }),
      rollItem(rand, ilvl + 1, { minRarity: 2, luck: 1 }),
    ];
  }
  if (rand() >= dropChance(type, elite)) return [];
  return [rollItem(rand, ilvl, elite ? { minRarity: 1, luck: 0.8 } : {})];
}

/** The plain weapon every run starts with. */
export function starterWeapon(): Item {
  return {
    id: nextItemId++, name: 'Worn Sidearm', slot: 'weapon', rarity: 0, ilvl: 1,
    mods: [{ stat: 'attack', kind: 'flat', value: 2 }], implicits: 1, weaponKind: 'standard',
  };
}
