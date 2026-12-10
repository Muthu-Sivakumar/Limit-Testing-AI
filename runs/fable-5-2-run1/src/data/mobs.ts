export type MobType = 'grunt' | 'jumper' | 'shooter' | 'flyer' | 'bomber' | 'support' | 'boss';

export interface MobDef {
  type: MobType;
  name: string;
  hp: number;
  /** Contact / projectile / explosion damage before time scaling. */
  dmg: number;
  speed: number;
  xp: number;
  w: number;
  h: number;
  flying: boolean;
  /** Seconds survived before this archetype starts spawning. */
  unlockAt: number;
  /** Relative spawn weight once unlocked. */
  weight: number;
  dropChance: number;
  /** Extra bullet pattern an elite of this archetype gains. */
  elitePattern: 'shock' | 'ring' | 'fan' | 'spiral' | 'cross' | 'orbs';
}

export const MOBS: Record<MobType, MobDef> = {
  grunt: { type: 'grunt', name: 'Grunt', hp: 30, dmg: 10, speed: 92, xp: 4, w: 26, h: 28, flying: false, unlockAt: 0, weight: 10, dropChance: 0.045, elitePattern: 'shock' },
  jumper: { type: 'jumper', name: 'Jumper', hp: 26, dmg: 10, speed: 125, xp: 5, w: 24, h: 26, flying: false, unlockAt: 20, weight: 6, dropChance: 0.055, elitePattern: 'ring' },
  shooter: { type: 'shooter', name: 'Shooter', hp: 24, dmg: 7, speed: 78, xp: 6, w: 22, h: 32, flying: false, unlockAt: 45, weight: 6, dropChance: 0.065, elitePattern: 'fan' },
  flyer: { type: 'flyer', name: 'Flyer', hp: 20, dmg: 6, speed: 120, xp: 6, w: 30, h: 20, flying: true, unlockAt: 75, weight: 5, dropChance: 0.065, elitePattern: 'spiral' },
  bomber: { type: 'bomber', name: 'Bomber', hp: 18, dmg: 22, speed: 185, xp: 5, w: 22, h: 22, flying: false, unlockAt: 105, weight: 4, dropChance: 0.05, elitePattern: 'cross' },
  support: { type: 'support', name: 'Support', hp: 42, dmg: 6, speed: 84, xp: 9, w: 22, h: 32, flying: false, unlockAt: 140, weight: 2, dropChance: 0.12, elitePattern: 'orbs' },
  boss: { type: 'boss', name: 'Warden', hp: 650, dmg: 9, speed: 150, xp: 150, w: 76, h: 68, flying: true, unlockAt: 180, weight: 0, dropChance: 1, elitePattern: 'ring' },
};

export const SPAWNABLE: readonly MobType[] = ['grunt', 'jumper', 'shooter', 'flyer', 'bomber', 'support'];

export const ELITE = { hpMult: 3.6, dmgMult: 1.4, xpMult: 4, scale: 1.3 } as const;
