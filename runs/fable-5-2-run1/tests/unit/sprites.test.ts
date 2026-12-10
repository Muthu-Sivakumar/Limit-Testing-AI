import { describe, expect, it } from 'vitest';
import { CLASSES, CLASS_IDS } from '../../src/data/classes';
import { SPAWNABLE } from '../../src/data/mobs';
import { BULLET, BULLET_SPRITE_COUNT, FIRST_ENEMY_BULLET } from '../../src/render/bulletIds';
import {
  ABILITY_ICONS, BOSS_HALF, BULLET_SPRITES, DECO_SPRITES, GEAR_ICONS, MOB_SPRITES, PALETTE, PICKUP_SPRITES,
  PLAYER_LEG, PLAYER_LEGS, PLAYER_TOPS, TILE_SPRITES, type Rows,
} from '../../src/render/spriteData';
import { DECO_KINDS } from '../../src/world/worldgen';

/** Every sprite must be rectangular and only use palette characters. */
function check(name: string, rows: Rows, extra = ''): void {
  expect(rows.length, name).toBeGreaterThan(0);
  const w = rows[0]!.length;
  for (const r of rows) {
    expect(r.length, `${name}: ragged row "${r}"`).toBe(w);
    for (const ch of r) expect(ch === '.' || ch in PALETTE || extra.includes(ch), `${name}: unknown colour "${ch}"`).toBe(true);
  }
}

describe('pixel art data', () => {
  it('player sprites exist for every class', () => {
    for (const id of CLASS_IDS) {
      check(`top ${id}`, PLAYER_TOPS[id]!);
      expect(PLAYER_LEG[id]! in PALETTE).toBe(true);
      expect(PLAYER_TOPS[id]![0]!.length).toBe(PLAYER_LEGS.stand[0]!.length);
    }
    for (const [k, rows] of Object.entries(PLAYER_LEGS)) check(`legs ${k}`, rows, 'L');
    expect(new Set(CLASS_IDS.map((id) => PLAYER_TOPS[id]!.join())).size).toBe(3);
  });

  it('every mob archetype has two same-sized frames', () => {
    for (const t of SPAWNABLE) {
      const frames = MOB_SPRITES[t]!;
      expect(frames, t).toBeTruthy();
      check(`${t} a`, frames[0]);
      check(`${t} b`, frames[1]);
      expect(frames[0].length).toBe(frames[1].length);
      expect(frames[0][0]!.length).toBe(frames[1][0]!.length);
    }
    check('boss a', BOSS_HALF[0]);
    check('boss b', BOSS_HALF[1]);
  });

  it('projectile sprites line up with their numeric ids', () => {
    const names = Object.keys(BULLET_SPRITES);
    expect(names.length).toBe(BULLET_SPRITE_COUNT);
    for (const [name, id] of Object.entries(BULLET)) expect(names[id]).toBe(name);
    names.forEach((n, i) => {
      check(n, BULLET_SPRITES[n]!);
      expect(n.startsWith('e')).toBe(i >= FIRST_ENEMY_BULLET);
    });
  });

  it('pickups, gear, terrain, decorations and ability icons are well formed', () => {
    for (const [k, rows] of Object.entries(PICKUP_SPRITES)) check(k, rows);
    expect(Object.keys(GEAR_ICONS).sort()).toEqual(['accessory', 'armor', 'helm', 'weapon']);
    for (const [k, rows] of Object.entries(GEAR_ICONS)) check(k, rows, 'X');
    for (const [k, rows] of Object.entries(TILE_SPRITES)) check(k, rows);
    expect(DECO_SPRITES.length).toBe(DECO_KINDS);
    DECO_SPRITES.forEach((rows, i) => check(`deco ${i}`, rows));
    for (const id of CLASS_IDS) for (const a of CLASSES[id].abilities) check(`icon ${a.id}`, ABILITY_ICONS[a.id]!);
  });
});
