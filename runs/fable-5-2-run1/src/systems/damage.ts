/** Damage after defense. Diminishing returns: 100 defense halves damage. */
export function mitigate(raw: number, defense: number): number {
  if (raw <= 0) return 0;
  const d = Math.max(0, defense);
  return Math.max(1, raw * (100 / (100 + d)));
}

export interface DamageRoll {
  amount: number;
  crit: boolean;
}

/** Rolls outgoing damage (before the target's defense). */
export function rollDamage(
  attack: number,
  mult: number,
  critChance: number,
  critDamage: number,
  rand: () => number,
): DamageRoll {
  const crit = rand() < critChance;
  const amount = attack * mult * (crit ? critDamage : 1);
  return { amount, crit };
}

/** Full attacker -> defender resolution. */
export function resolveHit(
  attack: number,
  mult: number,
  critChance: number,
  critDamage: number,
  targetDefense: number,
  rand: () => number,
): DamageRoll {
  const r = rollDamage(attack, mult, critChance, critDamage, rand);
  return { amount: mitigate(r.amount, targetDefense), crit: r.crit };
}
