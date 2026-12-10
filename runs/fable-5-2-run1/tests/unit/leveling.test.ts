import { describe, expect, it } from 'vitest';
import { Player } from '../../src/entities/player';
import { MAX_LEVEL, addXp, xpToNext, type Progress } from '../../src/systems/leveling';

describe('xp and leveling', () => {
  it('requires more xp each level', () => {
    for (let l = 1; l < 60; l++) expect(xpToNext(l + 1)).toBeGreaterThan(xpToNext(l));
    expect(xpToNext(1)).toBeGreaterThan(0);
  });

  it('levels up exactly at the threshold and carries the remainder', () => {
    const p: Progress = { level: 1, xp: 0, skillPoints: 0 };
    expect(addXp(p, xpToNext(1) - 1)).toBe(0);
    expect(p.level).toBe(1);
    expect(addXp(p, 4)).toBe(1);
    expect(p).toEqual({ level: 2, xp: 3, skillPoints: 1 });
  });

  it('grants one skill point per level, including multi-level gains', () => {
    const p: Progress = { level: 1, xp: 0, skillPoints: 0 };
    const need = xpToNext(1) + xpToNext(2) + xpToNext(3);
    expect(addXp(p, need + 5)).toBe(3);
    expect(p).toEqual({ level: 4, xp: 5, skillPoints: 3 });
  });

  it('ignores non-positive xp and stops at the level cap', () => {
    const p: Progress = { level: 1, xp: 0, skillPoints: 0 };
    expect(addXp(p, 0)).toBe(0);
    expect(addXp(p, -5)).toBe(0);
    addXp(p, 1e12);
    expect(p.level).toBe(MAX_LEVEL);
    expect(p.skillPoints).toBe(MAX_LEVEL - 1);
    expect(addXp(p, 100)).toBe(0);
  });

  it('player stats grow automatically on level-up', () => {
    const p = new Player('vanguard');
    const before = { ...p.stats };
    p.hp = 50;
    expect(p.gainXp(xpToNext(1))).toBe(1);
    expect(p.prog.level).toBe(2);
    expect(p.prog.skillPoints).toBe(1);
    expect(p.stats.hp).toBe(before.hp + p.def.growth.hp!);
    expect(p.stats.attack).toBeCloseTo(before.attack + p.def.growth.attack!);
    expect(p.stats.defense).toBeCloseTo(before.defense + p.def.growth.defense!);
    expect(p.hp).toBeGreaterThan(50);
  });
});
