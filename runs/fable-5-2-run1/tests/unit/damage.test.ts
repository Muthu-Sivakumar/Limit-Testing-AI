import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { mitigate, resolveHit, rollDamage } from '../../src/systems/damage';

describe('damage and crits', () => {
  it('defense reduces damage with diminishing returns', () => {
    expect(mitigate(100, 0)).toBe(100);
    expect(mitigate(100, 100)).toBe(50);
    expect(mitigate(100, 300)).toBe(25);
    expect(mitigate(100, 50)).toBeGreaterThan(mitigate(100, 60));
    expect(mitigate(100, -20)).toBe(100);
  });

  it('a hit always deals at least 1, and zero stays zero', () => {
    expect(mitigate(0.2, 5000)).toBe(1);
    expect(mitigate(0, 10)).toBe(0);
  });

  it('crits multiply damage by crit damage', () => {
    expect(rollDamage(10, 2, 1, 1.75, () => 0.5)).toEqual({ amount: 35, crit: true });
    expect(rollDamage(10, 2, 0, 1.75, () => 0.5)).toEqual({ amount: 20, crit: false });
    // rand below the chance crits, at or above it does not
    expect(rollDamage(10, 1, 0.3, 2, () => 0.29).crit).toBe(true);
    expect(rollDamage(10, 1, 0.3, 2, () => 0.3).crit).toBe(false);
  });

  it('crit frequency matches crit chance', () => {
    const rng = new Rng(123);
    let crits = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) if (rollDamage(10, 1, 0.25, 2, rng.next).crit) crits++;
    expect(crits / n).toBeGreaterThan(0.23);
    expect(crits / n).toBeLessThan(0.27);
  });

  it('resolveHit applies crit then defense', () => {
    expect(resolveHit(20, 1, 1, 2, 100, () => 0)).toEqual({ amount: 20, crit: true });
    expect(resolveHit(20, 1, 0, 2, 100, () => 0)).toEqual({ amount: 10, crit: false });
  });
});
