import { describe, expect, it } from 'vitest';
import { CLASSES, CLASS_IDS } from '../../src/data/classes';
import { Player } from '../../src/entities/player';
import { CDR_CAP, STAT_KEYS, computeStats, formatMod, formatStat, statBreakdown, zeroStats, type StatMod, type Stats } from '../../src/systems/stats';

const base: Stats = { hp: 100, hpRegen: 1, attack: 10, defense: 5, moveSpeed: 200, attackSpeed: 2, critChance: 0.1, critDamage: 1.5, cdr: 0, projectiles: 1, pickupRadius: 80 };
const growth: Partial<Stats> = { hp: 10, attack: 2 };

describe('computeStats', () => {
  it('returns the class base at level 1 with no modifiers', () => {
    expect(computeStats(base, growth, 1, [])).toEqual(base);
  });

  it('adds level growth per level above 1', () => {
    const s = computeStats(base, growth, 6, []);
    expect(s.hp).toBe(150);
    expect(s.attack).toBe(20);
    expect(s.defense).toBe(5);
  });

  it('applies flat bonuses before percentage multipliers', () => {
    const mods: StatMod[] = [
      { stat: 'attack', kind: 'pct', value: 0.5 },
      { stat: 'attack', kind: 'flat', value: 10 },
    ];
    // (10 + 10) * 1.5 = 30, not 10 * 1.5 + 10 = 25
    expect(computeStats(base, {}, 1, mods).attack).toBe(30);
    // Order of the modifier list is irrelevant.
    expect(computeStats(base, {}, 1, [...mods].reverse()).attack).toBe(30);
  });

  it('combines base + growth + gear + skills: (base + growth + flats) * (1 + pcts)', () => {
    const gear: StatMod[] = [{ stat: 'hp', kind: 'flat', value: 30 }, { stat: 'hp', kind: 'pct', value: 0.1 }];
    const skills: StatMod[] = [{ stat: 'hp', kind: 'flat', value: 20 }, { stat: 'hp', kind: 'pct', value: 0.15 }];
    // (100 + 10*4 + 30 + 20) * (1 + 0.1 + 0.15) = 190 * 1.25
    expect(computeStats(base, growth, 5, [...gear, ...skills]).hp).toBe(Math.round(190 * 1.25));
  });

  it('percentage bonuses add together rather than compounding', () => {
    const mods: StatMod[] = [{ stat: 'defense', kind: 'pct', value: 0.2 }, { stat: 'defense', kind: 'pct', value: 0.3 }];
    expect(computeStats(base, {}, 1, mods).defense).toBeCloseTo(7.5);
  });

  it('clamps crit chance, cooldown reduction and projectile count', () => {
    const s = computeStats(base, {}, 1, [
      { stat: 'critChance', kind: 'flat', value: 5 },
      { stat: 'cdr', kind: 'flat', value: 5 },
      { stat: 'projectiles', kind: 'flat', value: 1.9 },
      { stat: 'attack', kind: 'pct', value: -9 },
    ]);
    expect(s.critChance).toBe(1);
    expect(s.cdr).toBe(CDR_CAP);
    expect(s.projectiles).toBe(2);
    expect(s.attack).toBe(1);
  });

  it('covers the full stat list for every class', () => {
    expect(STAT_KEYS).toEqual(['hp', 'hpRegen', 'attack', 'defense', 'moveSpeed', 'attackSpeed', 'critChance', 'critDamage', 'cdr', 'projectiles', 'pickupRadius']);
    for (const id of CLASS_IDS) {
      for (const k of STAT_KEYS) expect(typeof CLASSES[id].base[k], `${id}.${k}`).toBe('number');
      expect(CLASSES[id].abilities).toHaveLength(3);
    }
    expect(Object.values(zeroStats()).every((v) => v === 0)).toBe(true);
  });

  it('breakdown reproduces the final value', () => {
    const mods: StatMod[] = [{ stat: 'attack', kind: 'flat', value: 4 }, { stat: 'attack', kind: 'pct', value: 0.25 }];
    const part = statBreakdown(base, growth, 3, mods).attack;
    expect(part).toEqual({ base: 14, flat: 4, pct: 0.25 });
    expect((part.base + part.flat) * (1 + part.pct)).toBeCloseTo(computeStats(base, growth, 3, mods).attack);
  });

  it('formats stats and modifiers', () => {
    expect(formatStat('critChance', 0.125)).toBe('13%');
    expect(formatStat('attackSpeed', 2)).toBe('2.00/s');
    expect(formatMod({ stat: 'attack', kind: 'pct', value: 0.1 })).toBe('+10% Attack');
    expect(formatMod({ stat: 'hp', kind: 'flat', value: 25 })).toBe('+25 Max HP');
    expect(formatMod({ stat: 'critChance', kind: 'flat', value: 0.08 })).toBe('+8% Crit Chance');
  });
});

describe('classes are distinct', () => {
  it('have different base stats, primaries and abilities', () => {
    const [g, a, v] = CLASS_IDS.map((id) => CLASSES[id]);
    expect(g!.base.attackSpeed).toBeGreaterThan(a!.base.attackSpeed * 2); // gunslinger: fast fire
    expect(a!.base.attack).toBeGreaterThan(g!.base.attack); // arcanist: slow, hard hits
    expect(v!.base.hp).toBeGreaterThan(g!.base.hp); // vanguard: tanky
    expect(v!.base.defense).toBeGreaterThan(a!.base.defense * 3);
    expect(v!.primary.range).toBeLessThan(g!.primary.range / 2); // close range
    const ids = CLASS_IDS.flatMap((id) => CLASSES[id].abilities.map((x) => x.id));
    expect(new Set(ids).size).toBe(9);
  });
});

describe('player stat pipeline', () => {
  it('gear and skills flow into final stats; unequipping reverts them', () => {
    const p = new Player('gunslinger');
    const before = { ...p.stats };
    p.inv.push({ id: 9001, name: 'Test Plate', slot: 'armor', rarity: 2, ilvl: 1, implicits: 1, mods: [{ stat: 'defense', kind: 'flat', value: 10 }, { stat: 'hp', kind: 'pct', value: 0.5 }] });
    expect(p.equipFromInv(0)).toBe(true);
    expect(p.stats.defense).toBeCloseTo(before.defense + 10);
    expect(p.stats.hp).toBe(Math.round(before.hp * 1.5));
    expect(p.hp).toBe(p.stats.hp); // max HP gained is granted
    expect(p.unequip(1)).toBe(true);
    expect(p.stats).toEqual(before);
    expect(p.hp).toBe(before.hp);
  });
});
