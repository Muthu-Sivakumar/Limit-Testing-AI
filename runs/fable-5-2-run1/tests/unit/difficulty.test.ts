import { describe, expect, it } from 'vitest';
import { MOBS, SPAWNABLE, type MobType } from '../../src/data/mobs';
import {
  BOSS_INTERVAL, BULLET_CAP, ELITE_START, MOB_CAP, PLAYER_BULLET_CAP, aggression, bossDue, bossHp, dmgMult, eliteChance,
  hpMult, itemLevel, pickMobType, spawnGroup, spawnInterval, targetMobCount, unlockedTypes, xpMult,
} from '../../src/systems/difficulty';

describe('time-based difficulty', () => {
  it('uses the hard caps from the spec', () => {
    expect(MOB_CAP).toBe(150);
    expect(BULLET_CAP).toBe(3000);
    expect(PLAYER_BULLET_CAP).toBeLessThan(BULLET_CAP);
  });

  it('mob stats, aggression and rewards rise with time survived', () => {
    for (const f of [hpMult, dmgMult, xpMult, aggression]) {
      expect(f(0)).toBe(1);
      let prev = 1;
      for (let t = 30; t <= 1200; t += 30) {
        expect(f(t)).toBeGreaterThan(prev);
        prev = f(t);
      }
    }
    expect(itemLevel(0)).toBe(1);
    expect(itemLevel(600)).toBeGreaterThan(itemLevel(60));
  });

  it('spawn rate increases and the target population grows up to the cap', () => {
    let prev = Infinity;
    for (let t = 0; t <= 600; t += 30) {
      expect(spawnInterval(t)).toBeLessThanOrEqual(prev);
      prev = spawnInterval(t);
    }
    expect(spawnInterval(0)).toBeGreaterThan(spawnInterval(300) * 2);
    expect(spawnInterval(1e6)).toBeGreaterThan(0);
    expect(targetMobCount(0)).toBeLessThan(10);
    expect(targetMobCount(300)).toBeGreaterThan(targetMobCount(60));
    expect(targetMobCount(1e6)).toBe(MOB_CAP);
    expect(spawnGroup(600)).toBeGreaterThan(spawnGroup(0));
  });

  it('archetypes unlock in stages so the first minute is learnable', () => {
    expect(unlockedTypes(0)).toEqual(['grunt']);
    const order: MobType[] = ['grunt', 'jumper', 'shooter', 'flyer', 'bomber', 'support'];
    for (let i = 1; i < order.length; i++) expect(MOBS[order[i]!].unlockAt).toBeGreaterThan(MOBS[order[i - 1]!].unlockAt);
    // Only melee archetypes during the first 45 seconds: no bullets yet.
    expect(unlockedTypes(44)).toEqual(['grunt', 'jumper']);
    expect(unlockedTypes(60)).not.toContain('flyer');
    expect(unlockedTypes(200)).toEqual([...SPAWNABLE]);
  });

  it('pickMobType only returns unlocked archetypes and follows the weights', () => {
    for (let r = 0; r < 1; r += 0.01) expect(pickMobType(10, r)).toBe('grunt');
    const seen = new Map<string, number>();
    for (let i = 0; i < 1000; i++) {
      const t = pickMobType(300, i / 1000);
      seen.set(t, (seen.get(t) ?? 0) + 1);
    }
    expect([...seen.keys()].sort()).toEqual([...SPAWNABLE].sort());
    expect(seen.get('grunt')!).toBeGreaterThan(seen.get('support')!);
    for (let r = 0; r < 1; r += 0.05) expect(unlockedTypes(50)).toContain(pickMobType(50, r));
  });

  it('elites only appear after the early game', () => {
    expect(eliteChance(ELITE_START - 1)).toBe(0);
    expect(eliteChance(ELITE_START)).toBeGreaterThan(0);
    expect(eliteChance(600)).toBeGreaterThan(eliteChance(200));
    expect(eliteChance(1e6)).toBeLessThanOrEqual(0.25);
  });

  it('a boss is due every 3 minutes', () => {
    expect(BOSS_INTERVAL).toBe(180);
    expect(bossDue(179.9, 0)).toBe(false);
    expect(bossDue(180, 0)).toBe(true);
    expect(bossDue(180, 1)).toBe(false);
    expect(bossDue(359, 1)).toBe(false);
    expect(bossDue(360, 1)).toBe(true);
    expect(bossDue(545, 2)).toBe(true);
    expect(bossHp(360, 2)).toBeGreaterThan(bossHp(180, 1));
  });
});
