import { MOBS, SPAWNABLE, type MobType } from '../data/mobs';

/** Hard caps (spec section 8). */
export const MOB_CAP = 150;
export const BULLET_CAP = 3000;
/** Slots kept free for the player so their attacks never get starved. */
export const PLAYER_BULLET_CAP = 400;

export const BOSS_INTERVAL = 180;
export const ELITE_START = 120;

const mins = (t: number): number => Math.max(0, t) / 60;

/** Everything below is a pure function of seconds survived. */
export function hpMult(t: number): number {
  const m = mins(t);
  return 1 + 0.35 * m + 0.09 * m * m;
}
export function dmgMult(t: number): number {
  const m = mins(t);
  return 1 + 0.2 * m + 0.05 * m * m;
}
export function mobDefense(t: number): number {
  return 1.5 * mins(t);
}
export function xpMult(t: number): number {
  return 1 + 0.12 * mins(t);
}
/** Seconds between spawn waves. */
export function spawnInterval(t: number): number {
  return Math.max(0.1, 1.1 * Math.pow(0.78, mins(t)));
}
/** Mobs per spawn wave (before a random +0..1). */
export function spawnGroup(t: number): number {
  return 1 + Math.min(4, Math.floor(mins(t) / 2));
}
/** How much faster mobs attack as time goes on. */
export function aggression(t: number): number {
  return 1 + 0.1 * mins(t);
}
/** How many mobs the director tries to keep alive. */
export function targetMobCount(t: number): number {
  return Math.min(MOB_CAP, Math.floor(4 + Math.max(0, t) / 4.5));
}
export function eliteChance(t: number): number {
  if (t < ELITE_START) return 0;
  return Math.min(0.2, 0.04 + (t - ELITE_START) / 2400);
}
export function unlockedTypes(t: number): MobType[] {
  return SPAWNABLE.filter((k) => t >= MOBS[k].unlockAt);
}
/** Weighted archetype pick among those unlocked at time t. `r` is in [0,1). */
export function pickMobType(t: number, r: number): MobType {
  const types = unlockedTypes(t);
  let total = 0;
  for (const k of types) total += MOBS[k].weight;
  let x = r * total;
  for (const k of types) {
    x -= MOBS[k].weight;
    if (x < 0) return k;
  }
  return types[types.length - 1] ?? 'grunt';
}
/** True when another boss is owed: one per full BOSS_INTERVAL survived. */
export function bossDue(t: number, bossesSpawned: number): boolean {
  return Math.floor(t / BOSS_INTERVAL) > bossesSpawned;
}
export function bossHp(t: number, bossNumber: number): number {
  return Math.round(MOBS.boss.hp * hpMult(t) * (1 + 0.6 * (bossNumber - 1)));
}
/** Item level of gear dropped at time t. */
export function itemLevel(t: number): number {
  return 1 + Math.floor(Math.max(0, t) / 40);
}
