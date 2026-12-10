export interface Progress {
  level: number;
  xp: number;
  skillPoints: number;
}

export const MAX_LEVEL = 99;

/** XP needed to go from `level` to `level + 1`. */
export function xpToNext(level: number): number {
  return Math.round(22 * Math.pow(level, 1.8));
}

/**
 * Adds XP, rolling over as many levels as it covers. Each level gained grants
 * exactly one skill point. Returns the number of levels gained.
 */
export function addXp(p: Progress, amount: number): number {
  if (amount <= 0 || p.level >= MAX_LEVEL) return 0;
  p.xp += amount;
  let gained = 0;
  while (p.level < MAX_LEVEL && p.xp >= xpToNext(p.level)) {
    p.xp -= xpToNext(p.level);
    p.level++;
    p.skillPoints++;
    gained++;
  }
  if (p.level >= MAX_LEVEL) p.xp = 0;
  return gained;
}
