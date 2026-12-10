import type { Stats } from '../systems/stats';

export type ClassId = 'gunslinger' | 'arcanist' | 'vanguard';
export const CLASS_IDS: readonly ClassId[] = ['gunslinger', 'arcanist', 'vanguard'];

export interface AbilityDef {
  id: string;
  name: string;
  desc: string;
  cooldown: number;
  color: string;
}

export interface ClassDef {
  id: ClassId;
  name: string;
  tagline: string;
  color: string;
  base: Stats;
  /** Added per level above 1. */
  growth: Partial<Stats>;
  primary: { name: string; desc: string; range: number };
  abilities: readonly [AbilityDef, AbilityDef, AbilityDef];
}

export const CLASSES: Record<ClassId, ClassDef> = {
  gunslinger: {
    id: 'gunslinger', name: 'Gunslinger', tagline: 'Fast ranged fire', color: '#f2b84a',
    base: { hp: 100, hpRegen: 1, attack: 9, defense: 4, moveSpeed: 255, attackSpeed: 4.6, critChance: 0.1, critDamage: 1.75, cdr: 0, projectiles: 1, pickupRadius: 95 },
    growth: { hp: 9, hpRegen: 0.12, attack: 1.0, defense: 0.5, attackSpeed: 0.06 },
    primary: { name: 'Quickdraw', desc: 'Rapid long-range bullets', range: 540 },
    abilities: [
      { id: 'fan', name: 'Fan Fire', desc: 'Empty the cylinder: a 12-shot fan at the nearest enemy', cooldown: 6, color: '#ffd84a' },
      { id: 'grenade', name: 'Frag Grenade', desc: 'Lob an explosive at the nearest enemy', cooldown: 9, color: '#f08a2c' },
      { id: 'storm', name: 'Bullet Storm', desc: '4s of doubled fire rate that targets in every direction', cooldown: 26, color: '#ff5a5a' },
    ],
  },
  arcanist: {
    id: 'arcanist', name: 'Arcanist', tagline: 'Slow area-of-effect magic', color: '#b06cff',
    base: { hp: 80, hpRegen: 0.8, attack: 17, defense: 2, moveSpeed: 232, attackSpeed: 1.5, critChance: 0.08, critDamage: 2.0, cdr: 0.05, projectiles: 1, pickupRadius: 115 },
    growth: { hp: 7, hpRegen: 0.1, attack: 1.9, defense: 0.35, attackSpeed: 0.02 },
    primary: { name: 'Arcane Orb', desc: 'Slow orbs that burst in an area', range: 470 },
    abilities: [
      { id: 'chain', name: 'Chain Lightning', desc: 'A bolt that arcs between 5 enemies', cooldown: 5, color: '#6ee6ff' },
      { id: 'meteor', name: 'Meteor', desc: 'Call a meteor onto the densest pack', cooldown: 10, color: '#f08a2c' },
      { id: 'nova', name: 'Arcane Nova', desc: 'A ring of piercing orbs that also erases nearby bullets', cooldown: 20, color: '#b06cff' },
    ],
  },
  vanguard: {
    id: 'vanguard', name: 'Vanguard', tagline: 'Close-range shotgun, tanky', color: '#5aa0ff',
    base: { hp: 165, hpRegen: 2, attack: 11, defense: 14, moveSpeed: 238, attackSpeed: 1.7, critChance: 0.06, critDamage: 1.6, cdr: 0, projectiles: 1, pickupRadius: 85 },
    growth: { hp: 16, hpRegen: 0.22, attack: 1.15, defense: 1.2, attackSpeed: 0.025 },
    primary: { name: 'Scattergun', desc: 'Short-range 5-pellet blast with knockback', range: 250 },
    abilities: [
      { id: 'slam', name: 'Shield Slam', desc: 'Smash nearby enemies: heavy damage, knockback and stun', cooldown: 5, color: '#5aa0ff' },
      { id: 'bulwark', name: 'Bulwark', desc: '3s barrier: 70% less damage and bullets shatter on it', cooldown: 14, color: '#9be0ff' },
      { id: 'quake', name: 'Quake', desc: 'Shockwaves tear along the ground in both directions', cooldown: 18, color: '#d9a05a' },
    ],
  },
};
