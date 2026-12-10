export const STAT_KEYS = [
  'hp', 'hpRegen', 'attack', 'defense', 'moveSpeed', 'attackSpeed',
  'critChance', 'critDamage', 'cdr', 'projectiles', 'pickupRadius',
] as const;
export type StatKey = (typeof STAT_KEYS)[number];
export type Stats = Record<StatKey, number>;

export interface StatMod {
  stat: StatKey;
  kind: 'flat' | 'pct';
  value: number;
}

export const STAT_LABELS: Record<StatKey, string> = {
  hp: 'Max HP', hpRegen: 'HP Regen', attack: 'Attack', defense: 'Defense',
  moveSpeed: 'Move Speed', attackSpeed: 'Attack Speed', critChance: 'Crit Chance',
  critDamage: 'Crit Damage', cdr: 'Cooldown Red.', projectiles: 'Projectiles',
  pickupRadius: 'Pickup Radius',
};

/** Stats that are shown as percentages (stored as fractions). */
const PERCENT_STATS: ReadonlySet<StatKey> = new Set<StatKey>(['critChance', 'critDamage', 'cdr']);

export const CDR_CAP = 0.6;

export function zeroStats(): Stats {
  const s = {} as Stats;
  for (const k of STAT_KEYS) s[k] = 0;
  return s;
}

/**
 * final = (class base + level growth + sum of flat mods) * (1 + sum of pct mods)
 * Flat bonuses always apply before percentage multipliers, regardless of the
 * order the modifiers are supplied in.
 */
export function computeStats(
  base: Stats,
  growth: Partial<Stats>,
  level: number,
  mods: readonly StatMod[],
): Stats {
  const flat = zeroStats();
  const pct = zeroStats();
  for (const m of mods) {
    if (m.kind === 'flat') flat[m.stat] += m.value;
    else pct[m.stat] += m.value;
  }
  const out = {} as Stats;
  const lv = Math.max(1, Math.floor(level)) - 1;
  for (const k of STAT_KEYS) {
    const pre = base[k] + (growth[k] ?? 0) * lv + flat[k];
    out[k] = pre * Math.max(0, 1 + pct[k]);
  }
  out.hp = Math.max(1, Math.round(out.hp));
  out.hpRegen = Math.max(0, out.hpRegen);
  out.attack = Math.max(1, out.attack);
  out.defense = Math.max(0, out.defense);
  out.moveSpeed = Math.min(480, Math.max(60, out.moveSpeed));
  out.attackSpeed = Math.max(0.2, out.attackSpeed);
  out.critChance = Math.min(1, Math.max(0, out.critChance));
  out.critDamage = Math.max(1, out.critDamage);
  out.cdr = Math.min(CDR_CAP, Math.max(0, out.cdr));
  out.projectiles = Math.max(1, Math.floor(out.projectiles + 1e-6));
  out.pickupRadius = Math.max(16, out.pickupRadius);
  return out;
}

export function formatStat(k: StatKey, v: number): string {
  if (PERCENT_STATS.has(k)) return `${Math.round(v * 100)}%`;
  if (k === 'attackSpeed') return `${v.toFixed(2)}/s`;
  if (k === 'hpRegen') return `${v.toFixed(1)}/s`;
  if (k === 'attack' || k === 'defense') return v.toFixed(1);
  return `${Math.round(v)}`;
}

export function formatMod(m: StatMod): string {
  const sign = m.value >= 0 ? '+' : '-';
  const a = Math.abs(m.value);
  const label = STAT_LABELS[m.stat];
  if (m.kind === 'pct') return `${sign}${Math.round(a * 100)}% ${label}`;
  if (PERCENT_STATS.has(m.stat)) return `${sign}${Math.round(a * 100)}% ${label}`;
  const n = Number.isInteger(a) ? `${a}` : a.toFixed(1);
  return `${sign}${n} ${label}`;
}

export interface StatPart {
  /** Class base plus level growth. */
  base: number;
  /** Sum of flat bonuses from gear and skills. */
  flat: number;
  /** Sum of percentage bonuses from gear and skills (0.1 = +10%). */
  pct: number;
}

/** Per-stat breakdown shown on the character sheet. */
export function statBreakdown(
  base: Stats,
  growth: Partial<Stats>,
  level: number,
  mods: readonly StatMod[],
): Record<StatKey, StatPart> {
  const out = {} as Record<StatKey, StatPart>;
  const lv = Math.max(1, Math.floor(level)) - 1;
  for (const k of STAT_KEYS) out[k] = { base: base[k] + (growth[k] ?? 0) * lv, flat: 0, pct: 0 };
  for (const m of mods) {
    if (m.kind === 'flat') out[m.stat].flat += m.value;
    else out[m.stat].pct += m.value;
  }
  return out;
}
