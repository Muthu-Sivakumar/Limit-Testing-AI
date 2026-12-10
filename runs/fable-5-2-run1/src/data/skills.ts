import type { StatKey, StatMod } from '../systems/stats';
import type { ClassId } from './classes';

/**
 * Passive skill trees, defined purely as data: 3 branches x 5 nodes per class.
 * A node either grants stat modifiers (`mods`) or tweaks how an ability or the
 * primary attack behaves (`ability`: named numeric knobs read by the combat code).
 * Each node requires the previous node of its branch.
 */
export interface SkillNode {
  id: string;
  name: string;
  desc: string;
  branch: number;
  tier: number;
  requires: string | null;
  mods?: StatMod[];
  ability?: Record<string, number>;
}

export interface SkillTree {
  classId: ClassId;
  branches: readonly [string, string, string];
  nodes: SkillNode[];
}

type NodeSpec = [name: string, desc: string, effect: StatMod[] | Record<string, number>];

const flat = (stat: StatKey, value: number): StatMod => ({ stat, kind: 'flat', value });
const pct = (stat: StatKey, value: number): StatMod => ({ stat, kind: 'pct', value });

function tree(classId: ClassId, prefix: string, branches: [string, NodeSpec[]][]): SkillTree {
  const nodes: SkillNode[] = [];
  branches.forEach(([, specs], b) => {
    specs.forEach(([name, desc, effect], t) => {
      const node: SkillNode = {
        id: `${prefix}${b}${t}`, name, desc, branch: b, tier: t,
        requires: t === 0 ? null : `${prefix}${b}${t - 1}`,
      };
      if (Array.isArray(effect)) node.mods = effect;
      else node.ability = effect;
      nodes.push(node);
    });
  });
  return { classId, branches: [branches[0]![0], branches[1]![0], branches[2]![0]], nodes };
}

export const SKILL_TREES: Record<ClassId, SkillTree> = {
  gunslinger: tree('gunslinger', 'g', [
    ['Marksman', [
      ['Steady Aim', '+10% Attack', [pct('attack', 0.1)]],
      ['Deadeye', '+8% Crit Chance', [flat('critChance', 0.08)]],
      ['Full Metal Jacket', 'Primary shots pierce 1 extra enemy', { 'primary.pierce': 1 }],
      ['Hollow Points', '+40% Crit Damage', [flat('critDamage', 0.4)]],
      ['Ricochet', 'Critical primary shots ricochet to another enemy', { 'primary.ricochet': 1 }],
    ]],
    ['Trickster', [
      ['Quick Hands', '+10% Cooldown Reduction', [flat('cdr', 0.1)]],
      ['Extended Cylinder', 'Fan Fire shoots 6 more bullets', { 'fan.extra': 6 }],
      ['Incendiary', 'Frag Grenade leaves a burning field', { 'grenade.burn': 1 }],
      ['Cluster Charge', 'Frag Grenade splits into 3 bomblets', { 'grenade.cluster': 3 }],
      ['Eye of the Storm', 'Bullet Storm lasts 2s longer and its shots home in', { 'storm.duration': 2, 'storm.homing': 1 }],
    ]],
    ['Drifter', [
      ['Light Feet', '+10% Move Speed', [pct('moveSpeed', 0.1)]],
      ['Trigger Discipline', '+15% Attack Speed', [pct('attackSpeed', 0.15)]],
      ['Grit', '+25 Max HP, +1 HP Regen', [flat('hp', 25), flat('hpRegen', 1)]],
      ['Twin Irons', '+1 Projectile', [flat('projectiles', 1)]],
      ['Dash Volley', 'Dashing and double-jumping fires a ring of bullets', { 'dash.volley': 10 }],
    ]],
  ]),
  arcanist: tree('arcanist', 'a', [
    ['Pyromancy', [
      ['Kindle', '+12% Attack', [pct('attack', 0.12)]],
      ['Unstable Orbs', 'Arcane Orb blast radius +40%', { 'orb.radius': 0.4 }],
      ['Scorched Earth', 'Meteor leaves a burning field', { 'meteor.burn': 1 }],
      ['Combustion', '+10% Crit Chance', [flat('critChance', 0.1)]],
      ['Meteor Shower', 'Meteor calls 2 extra meteors', { 'meteor.extra': 2 }],
    ]],
    ['Stormcalling', [
      ['Quicken', '+15% Attack Speed', [pct('attackSpeed', 0.15)]],
      ['Forked Lightning', 'Chain Lightning arcs to 4 more enemies', { 'chain.jumps': 4 }],
      ['Attunement', '+12% Cooldown Reduction', [flat('cdr', 0.12)]],
      ['Static Shock', 'Chain Lightning stuns for 0.8s', { 'chain.stun': 0.8 }],
      ['Thunderhead', 'Arcane Orb hits have a 30% chance to call lightning', { 'orb.lightning': 0.3 }],
    ]],
    ['Wardcraft', [
      ['Mana Skin', '+20 Max HP, +25 Pickup Radius', [flat('hp', 20), flat('pickupRadius', 25)]],
      ['Stoneward', '+6 Defense', [flat('defense', 6)]],
      ['Siphon', 'Arcane Nova heals 12% of max HP', { 'nova.heal': 0.12 }],
      ['Split Focus', '+1 Projectile', [flat('projectiles', 1)]],
      ['Echo', 'Arcane Nova releases a second ring', { 'nova.double': 1 }],
    ]],
  ]),
  vanguard: tree('vanguard', 'v', [
    ['Juggernaut', [
      ['Thick Hide', '+15% Max HP', [pct('hp', 0.15)]],
      ['Plating', '+8 Defense', [flat('defense', 8)]],
      ['Second Wind', '+2 HP Regen, +10% HP Regen', [flat('hpRegen', 2), pct('hpRegen', 0.1)]],
      ['Retribution', 'Bulwark ends in a damaging shockwave ring', { 'bulwark.nova': 1 }],
      ['Thorns', 'Enemies that touch you take 250% Attack as damage', { thorns: 2.5 }],
    ]],
    ['Breaker', [
      ['Heavy Hands', '+12% Attack', [pct('attack', 0.12)]],
      ['Wide Choke', 'Scattergun fires 2 more pellets', { 'shot.pellets': 2 }],
      ['Aftershock', 'Shield Slam radius +40%', { 'slam.radius': 0.4 }],
      ['Brutality', '+10% Crit Chance, +30% Crit Damage', [flat('critChance', 0.1), flat('critDamage', 0.3)]],
      ['Fissure', 'Quake leaves burning fissures', { 'quake.burn': 1 }],
    ]],
    ['Warlord', [
      ['March', '+8% Move Speed', [pct('moveSpeed', 0.08)]],
      ['Drill', '+10% Cooldown Reduction', [flat('cdr', 0.1)]],
      ['Shockfront', 'Shield Slam launches a piercing wave forward', { 'slam.wave': 1 }],
      ['Tempo', '+15% Attack Speed', [pct('attackSpeed', 0.15)]],
      ['Bloodlust', 'Each kill heals 2% of max HP', { 'kill.heal': 0.02 }],
    ]],
  ]),
};
