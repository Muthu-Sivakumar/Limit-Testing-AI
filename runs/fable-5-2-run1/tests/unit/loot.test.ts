import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { AFFIXES, EQUIP_SLOTS, INVENTORY_SIZE, RARITIES, WEAPON_KINDS } from '../../src/data/items';
import { SPAWNABLE } from '../../src/data/mobs';
import { Player } from '../../src/entities/player';
import { dropChance, ilvlScale, rollDrops, rollItem, rollRarity, starterWeapon } from '../../src/systems/loot';

describe('rarity rolls', () => {
  it('has five tiers with rising power and affix counts', () => {
    expect(RARITIES).toHaveLength(5);
    for (let i = 1; i < RARITIES.length; i++) {
      expect(RARITIES[i]!.mult).toBeGreaterThan(RARITIES[i - 1]!.mult);
      expect(RARITIES[i]!.affixes).toBeGreaterThan(RARITIES[i - 1]!.affixes);
      expect(RARITIES[i]!.weight).toBeLessThan(RARITIES[i - 1]!.weight);
    }
  });

  it('commons are most frequent; luck shifts rolls upward; minRarity is respected', () => {
    const rng = new Rng(1);
    const count = (luck: number, min = 0): number[] => {
      const c = [0, 0, 0, 0, 0];
      for (let i = 0; i < 20000; i++) c[rollRarity(rng.next, luck, min)]!++;
      return c;
    };
    const plain = count(0);
    expect(plain[0]).toBeGreaterThan(plain[1]!);
    expect(plain[1]).toBeGreaterThan(plain[2]!);
    expect(plain[2]).toBeGreaterThan(plain[3]!);
    expect(plain[3]).toBeGreaterThan(plain[4]!);
    expect(plain[4]).toBeGreaterThan(0);
    const lucky = count(2);
    expect(lucky[3]! + lucky[4]!).toBeGreaterThan((plain[3]! + plain[4]!) * 3);
    const min2 = count(0, 2);
    expect(min2[0]! + min2[1]!).toBe(0);
  });
});

describe('item rolls', () => {
  it('is deterministic for a given rng seed', () => {
    const a = rollItem(new Rng(77).next, 3);
    const b = rollItem(new Rng(77).next, 3);
    expect({ ...a, id: 0 }).toEqual({ ...b, id: 0 });
  });

  it('rolls the right number of unique, slot-legal affixes for each rarity', () => {
    const rng = new Rng(5);
    for (let i = 0; i < 3000; i++) {
      const it = rollItem(rng.next, 1 + (i % 12));
      const def = RARITIES[it.rarity]!;
      const affixes = it.mods.slice(it.implicits);
      const pool = AFFIXES.filter((a) => a.slots.includes(it.slot) && it.rarity >= (a.minRarity ?? 0));
      expect(affixes.length).toBe(Math.min(pool.length, def.affixes + (it.slot === 'accessory' ? 1 : 0)));
      const keys = affixes.map((m) => `${m.stat}:${m.kind}`);
      expect(new Set(keys).size, `${it.name} has duplicate affixes`).toBe(keys.length);
      for (const m of affixes) {
        expect(pool.some((a) => a.stat === m.stat && a.kind === m.kind), `${m.stat} illegal on ${it.slot}`).toBe(true);
        expect(m.value).toBeGreaterThan(0);
      }
      expect(it.slot === 'weapon').toBe(it.weaponKind !== undefined);
      if (it.weaponKind) expect(WEAPON_KINDS[it.weaponKind]).toBeTruthy();
      expect(it.name.length).toBeGreaterThan(2);
    }
  });

  it('affix values fall inside the range for their rarity and item level', () => {
    const rng = new Rng(9);
    for (let i = 0; i < 2000; i++) {
      const ilvl = 1 + (i % 10);
      const it = rollItem(rng.next, ilvl);
      const mult = RARITIES[it.rarity]!.mult;
      for (const m of it.mods.slice(it.implicits)) {
        const a = AFFIXES.find((x) => x.stat === m.stat && x.kind === m.kind && x.slots.includes(it.slot))!;
        if (a.fixed) { expect(m.value).toBe(a.min); continue; }
        const g = a.scales ? ilvlScale(ilvl) : Math.min(1.5, 1 + 0.02 * (ilvl - 1));
        expect(m.value).toBeGreaterThanOrEqual(a.min * mult * g - 0.06);
        expect(m.value).toBeLessThanOrEqual(a.max * mult * g + 0.06);
      }
    }
  });

  it('higher rarity and item level give stronger implicit stats', () => {
    const r = (rarity: number, ilvl: number): number => rollItem(new Rng(1).next, ilvl, { slot: 'weapon', rarity }).mods[0]!.value;
    expect(r(4, 1)).toBeGreaterThan(r(0, 1));
    expect(r(2, 10)).toBeGreaterThan(r(2, 1));
  });

  it('+projectile affixes only appear on epic or better gear', () => {
    const rng = new Rng(31);
    let seen = 0;
    for (let i = 0; i < 6000; i++) {
      const it = rollItem(rng.next, 5, { luck: 2 });
      if (it.mods.slice(it.implicits).some((m) => m.stat === 'projectiles')) {
        seen++;
        expect(it.rarity).toBeGreaterThanOrEqual(3);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});

describe('drops', () => {
  it('drop chance depends on archetype and is much higher for elites', () => {
    const chances = SPAWNABLE.map((t) => dropChance(t, false));
    expect(new Set(chances).size).toBeGreaterThan(2);
    for (const t of SPAWNABLE) {
      expect(dropChance(t, false)).toBeGreaterThan(0);
      expect(dropChance(t, false)).toBeLessThan(0.2);
      expect(dropChance(t, true)).toBeGreaterThan(dropChance(t, false) * 3);
    }
    expect(dropChance('support', false)).toBeGreaterThan(dropChance('grunt', false));
    expect(dropChance('boss', false)).toBe(1);
  });

  it('observed drop rate tracks the configured chance', () => {
    const rng = new Rng(4);
    let n = 0;
    for (let i = 0; i < 20000; i++) n += rollDrops(rng.next, 'grunt', false, 1).length;
    const rate = n / 20000;
    expect(Math.abs(rate - dropChance('grunt', false))).toBeLessThan(0.01);
  });

  it('bosses always drop rare-or-better gear; elite drops are uncommon-or-better', () => {
    const rng = new Rng(8);
    for (let i = 0; i < 300; i++) {
      const drops = rollDrops(rng.next, 'boss', false, 4);
      expect(drops.length).toBe(2);
      for (const d of drops) expect(d.rarity).toBeGreaterThanOrEqual(2);
      for (const d of rollDrops(rng.next, 'shooter', true, 4)) expect(d.rarity).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('inventory and equipment', () => {
  it('has weapon, armor, helm and two accessory slots, and a 20-slot bag', () => {
    expect(EQUIP_SLOTS).toEqual(['weapon', 'armor', 'helm', 'accessory', 'accessory']);
    expect(INVENTORY_SIZE).toBe(20);
  });

  it('starts with a weapon; equipping swaps the old item back into the bag', () => {
    const p = new Player('arcanist');
    const start = p.equip[0]!;
    expect(start.slot).toBe('weapon');
    const w = rollItem(new Rng(2).next, 1, { slot: 'weapon', rarity: 3 });
    p.pickup(w);
    expect(p.equipFromInv(0)).toBe(true);
    expect(p.equip[0]).toBe(w);
    expect(p.inv).toEqual([start]);
  });

  it('fills the second accessory slot before replacing the first', () => {
    const p = new Player('gunslinger');
    const rng = new Rng(3);
    const [a, b, c] = [0, 1, 2].map(() => rollItem(rng.next, 1, { slot: 'accessory' }));
    for (const it of [a!, b!, c!]) p.pickup(it);
    p.equipFromInv(0);
    p.equipFromInv(0);
    expect(p.equip[3]).toBe(a);
    expect(p.equip[4]).toBe(b);
    p.equipFromInv(0);
    expect(p.equip[3]).toBe(c);
    expect(p.inv).toEqual([a]);
  });

  it('refuses pickups and unequips when the bag is full', () => {
    const p = new Player('vanguard');
    const rng = new Rng(6);
    for (let i = 0; i < INVENTORY_SIZE; i++) expect(p.pickup(rollItem(rng.next, 1))).toBe(true);
    expect(p.invFull).toBe(true);
    expect(p.pickup(rollItem(rng.next, 1))).toBe(false);
    expect(p.inv.length).toBe(INVENTORY_SIZE);
    expect(p.unequip(0)).toBe(false);
    expect(p.discard(0)).toBeTruthy();
    expect(p.unequip(0)).toBe(true);
    expect(p.equip[0]).toBeNull();
  });

  it('comparison stats reflect swapping the item in', () => {
    const p = new Player('gunslinger');
    const better = { ...starterWeapon(), mods: [{ stat: 'attack' as const, kind: 'flat' as const, value: 12 }] };
    const trial = p.equip.slice();
    trial[p.targetSlot(better)] = better;
    expect(p.statsWith(trial).attack - p.stats.attack).toBeCloseTo(10);
    expect(p.stats.attack).toBeCloseTo(p.def.base.attack + 2); // unchanged by the preview
  });
});
