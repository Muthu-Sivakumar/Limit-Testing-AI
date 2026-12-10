import { CLASSES, type ClassDef, type ClassId } from '../data/classes';
import { EQUIP_SLOTS, INVENTORY_SIZE, WEAPON_KINDS, type Item, type WeaponKindDef } from '../data/items';
import { SKILL_TREES, type SkillTree } from '../data/skills';
import { addXp, type Progress } from '../systems/leveling';
import { starterWeapon } from '../systems/loot';
import { GROUND_ID } from '../systems/pathing';
import { allocate, collectAbilityMods, collectStatMods } from '../systems/skilltree';
import { computeStats, type StatMod, type Stats } from '../systems/stats';
import { GROUND_Y, type Platform } from '../world/worldgen';
import type { Body } from './physics';

export const JUMP_V = 610;
export const DASH_SPEED = 760;
export const DASH_TIME = 0.16;
/** One cooldown shared by the dash and the double jump. */
export const DASH_CD = 0.55;
export const DASH_IFRAMES = 0.3;
export const HURT_IFRAMES = 0.4;

export class Player implements Body {
  x = 0;
  y = GROUND_Y;
  vx = 0;
  vy = 0;
  w = 20;
  h = 42;
  onGround = true;
  surface: Platform | null = null;
  hitWall = false;

  readonly classId: ClassId;
  readonly def: ClassDef;
  readonly tree: SkillTree;
  prog: Progress = { level: 1, xp: 0, skillPoints: 0 };
  allocated = new Set<string>();
  /** Summed ability-modifier knobs from learned skills. */
  amods: Record<string, number> = {};
  /** weapon, armor, helm, accessory, accessory */
  equip: (Item | null)[] = [null, null, null, null, null];
  inv: Item[] = [];
  stats: Stats;
  hp: number;
  alive = true;

  facing = 1;
  cds: [number, number, number] = [0, 0, 0];
  atkT = 0;
  dashCd = 0;
  dashT = 0;
  dashDir = 1;
  iframes = 0;
  airJump = true;
  airDash = true;
  coyote = 0;
  jumpBuf = 0;
  wantDrop = false;
  stormT = 0;
  bulwarkT = 0;
  novaEcho = 0;
  hurtFlash = 0;
  anim = 0;
  /** Counters exposed for tests and the debug overlay. */
  dashes = 0;
  jumps = 0;
  doubleJumps = 0;
  drops = 0;

  constructor(classId: ClassId) {
    this.classId = classId;
    this.def = CLASSES[classId];
    this.tree = SKILL_TREES[classId];
    this.equip[0] = starterWeapon();
    this.stats = this.statsWith(this.equip);
    this.hp = this.stats.hp;
  }

  /** Id of the surface the player last stood on (jumper mobs path toward it). */
  get surfaceId(): number {
    return this.surface ? this.surface.id : GROUND_ID;
  }

  get invulnerable(): boolean {
    return this.iframes > 0;
  }

  gearMods(equip: readonly (Item | null)[]): StatMod[] {
    const out: StatMod[] = [];
    for (const it of equip) if (it) out.push(...it.mods);
    return out;
  }

  /** Final stats for a hypothetical loadout (also used for item comparison). */
  statsWith(equip: readonly (Item | null)[]): Stats {
    return computeStats(this.def.base, this.def.growth, this.prog.level, [
      ...this.gearMods(equip),
      ...collectStatMods(this.tree, this.allocated),
    ]);
  }

  /** Rebuilds final stats after any level, gear or skill change. */
  recalc(): void {
    const oldMax = this.stats.hp;
    this.stats = this.statsWith(this.equip);
    this.amods = collectAbilityMods(this.tree, this.allocated);
    if (this.stats.hp > oldMax) this.hp += this.stats.hp - oldMax;
    this.hp = Math.min(this.hp, this.stats.hp);
  }

  mod(key: string): number {
    return this.amods[key] ?? 0;
  }

  weapon(): WeaponKindDef {
    return WEAPON_KINDS[this.equip[0]?.weaponKind ?? 'standard'];
  }

  cooldownFor(i: number): number {
    return this.def.abilities[i]!.cooldown * (1 - this.stats.cdr);
  }

  /** Returns levels gained. Stats grow automatically; each level grants a skill point. */
  gainXp(amount: number): number {
    const gained = addXp(this.prog, amount);
    if (gained > 0) {
      this.recalc();
      this.hp = Math.min(this.stats.hp, this.hp + this.stats.hp * 0.1 * gained);
    }
    return gained;
  }

  learn(id: string): boolean {
    const left = allocate(this.tree, this.allocated, this.prog.skillPoints, id);
    if (left === null) return false;
    this.prog.skillPoints = left;
    this.recalc();
    return true;
  }

  // ------------------------------------------------------------ inventory
  get invFull(): boolean {
    return this.inv.length >= INVENTORY_SIZE;
  }

  pickup(item: Item): boolean {
    if (this.invFull) return false;
    this.inv.push(item);
    return true;
  }

  /** Equipment slot an item would go into: an empty matching slot, else the first matching one. */
  targetSlot(item: Item): number {
    let first = -1;
    for (let i = 0; i < EQUIP_SLOTS.length; i++) {
      if (EQUIP_SLOTS[i] !== item.slot) continue;
      if (first < 0) first = i;
      if (!this.equip[i]) return i;
    }
    return first;
  }

  /** Equips inventory item `i`, swapping the replaced item back into the same inventory cell. */
  equipFromInv(i: number, slot?: number): boolean {
    const item = this.inv[i];
    if (!item) return false;
    const s = slot ?? this.targetSlot(item);
    if (s < 0 || EQUIP_SLOTS[s] !== item.slot) return false;
    const old = this.equip[s] ?? null;
    this.equip[s] = item;
    if (old) this.inv[i] = old;
    else this.inv.splice(i, 1);
    this.recalc();
    return true;
  }

  unequip(slot: number): boolean {
    const item = this.equip[slot];
    if (!item || this.invFull) return false;
    this.equip[slot] = null;
    this.inv.push(item);
    this.recalc();
    return true;
  }

  discard(i: number): Item | null {
    if (i < 0 || i >= this.inv.length) return null;
    return this.inv.splice(i, 1)[0] ?? null;
  }
}
