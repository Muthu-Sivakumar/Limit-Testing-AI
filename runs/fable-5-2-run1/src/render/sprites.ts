import { CLASS_IDS, type ClassId } from '../data/classes';
import type { MobType } from '../data/mobs';
import { ELITE } from '../data/mobs';
import {
  ABILITY_ICONS, BOSS_HALF, BULLET_SPRITES, DECO_SPRITES, GEAR_ICONS, MOB_SPRITES, PALETTE, PICKUP_SPRITES,
  PLAYER_LEG, PLAYER_LEGS, PLAYER_TOPS, RARITY_CHARS, TILE_SPRITES, type Rows,
} from './spriteData';

export type Sprite = HTMLCanvasElement;

export { BULLET } from './bulletIds';

interface BakeOpts {
  flip?: boolean;
  white?: boolean;
  swap?: Record<string, string>;
  /** Palette char for a 1-pixel outline drawn around the sprite (adds a 1px border). */
  outline?: string;
}

/** Pads the art by one pixel and outlines every opaque region. */
function withOutline(rows: Rows, ch: string): string[] {
  const w = rows[0]!.length;
  const padded = ['.'.repeat(w + 2), ...rows.map((r) => `.${r}.`), '.'.repeat(w + 2)];
  const solid = (x: number, y: number): boolean => (padded[y]?.[x] ?? '.') !== '.';
  return padded.map((row, y) =>
    row.split('').map((c, x) =>
      c === '.' && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) ? ch : c,
    ).join(''),
  );
}

/** Rasterises a pixel-art data array into a canvas at an integer scale. */
export function bake(rows: Rows, scale: number, opts: BakeOpts = {}): Sprite {
  if (opts.outline) rows = withOutline(rows, opts.outline);
  const h = rows.length;
  const w = rows[0]!.length;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < h; y++) {
    const row = rows[y]!;
    for (let x = 0; x < w; x++) {
      let ch = row[x]!;
      if (ch === '.') continue;
      if (opts.swap && opts.swap[ch]) ch = opts.swap[ch]!;
      ctx.fillStyle = opts.white && ch !== opts.outline ? '#ffffff' : PALETTE[ch] ?? '#ff00ff';
      const px = opts.flip ? w - 1 - x : x;
      const x0 = Math.round(px * scale);
      const y0 = Math.round(y * scale);
      ctx.fillRect(x0, y0, Math.round((px + 1) * scale) - x0, Math.round((y + 1) * scale) - y0);
    }
  }
  return c;
}

/** Extra pixels below an elite sprite's feet caused by its outline border. */
export const ELITE_PAD = Math.round(3 * ELITE.scale);

const mirrorRows = (half: Rows): string[] => half.map((r) => r + r.split('').reverse().join(''));

/** Sprite lookup for a mob: [elite][frame][facingLeft][white]. */
export type MobSheet = Sprite[];
export const mobIdx = (elite: boolean, frame: number, left: boolean, white: boolean): number =>
  ((elite ? 1 : 0) << 3) | ((frame & 1) << 2) | ((left ? 1 : 0) << 1) | (white ? 1 : 0);

export interface Art {
  /** Per class: 4 frames (idle, runA, runB, jump) x [right, left] x [normal, white]. */
  player: Record<ClassId, Sprite[]>;
  mobs: Record<MobType, MobSheet>;
  bullets: Sprite[];
  xp: Sprite;
  heart: Sprite;
  /** gear[slot][rarity] at world size, gearBig at UI size. */
  gear: Record<string, Sprite[]>;
  gearBig: Record<string, Sprite[]>;
  tiles: Record<string, Sprite>;
  decos: Sprite[];
  icons: Record<string, Sprite>;
}

export const playerIdx = (frame: number, left: boolean, white: boolean): number =>
  (frame << 2) | ((left ? 1 : 0) << 1) | (white ? 1 : 0);

export function buildArt(): Art {
  const player = {} as Record<ClassId, Sprite[]>;
  for (const id of CLASS_IDS) {
    const legs = [PLAYER_LEGS.stand, PLAYER_LEGS.runA, PLAYER_LEGS.runB, PLAYER_LEGS.runA];
    const out: Sprite[] = [];
    legs.forEach((lg, f) => {
      const rows = [...PLAYER_TOPS[id]!, ...lg];
      for (const left of [false, true]) {
        for (const white of [false, true]) {
          out[playerIdx(f, left, white)] = bake(rows, 3, { flip: left, white, swap: { L: PLAYER_LEG[id]! } });
        }
      }
    });
    player[id] = out;
  }

  const mobs = {} as Record<MobType, MobSheet>;
  const sheet = (frames: readonly [Rows, Rows], scale: number): MobSheet => {
    const out: Sprite[] = [];
    for (const elite of [false, true]) {
      for (let f = 0; f < 2; f++) {
        for (const left of [false, true]) {
          for (const white of [false, true]) {
            // Elites wear their aura as a baked outline that pulses gold/orange between frames.
            out[mobIdx(elite, f, left, white)] = elite
              ? bake(frames[f]!, scale * ELITE.scale, { flip: left, white, outline: f === 0 ? 'y' : 'o' })
              : bake(frames[f]!, scale, { flip: left, white });
          }
        }
      }
    }
    return out;
  };
  for (const k of Object.keys(MOB_SPRITES)) mobs[k as MobType] = sheet(MOB_SPRITES[k]!, 3);
  mobs.boss = sheet([mirrorRows(BOSS_HALF[0]), mirrorRows(BOSS_HALF[1])], 4);

  const bullets = Object.values(BULLET_SPRITES).map((rows) => bake(rows, 2));
  const gear: Record<string, Sprite[]> = {};
  const gearBig: Record<string, Sprite[]> = {};
  for (const [slot, rows] of Object.entries(GEAR_ICONS)) {
    gear[slot] = RARITY_CHARS.map((ch) => bake(rows, 2, { swap: { X: ch } }));
    gearBig[slot] = RARITY_CHARS.map((ch) => bake(rows, 4, { swap: { X: ch } }));
  }
  const tiles: Record<string, Sprite> = {};
  for (const [k, rows] of Object.entries(TILE_SPRITES)) tiles[k] = bake(rows, 2);

  const icons: Record<string, Sprite> = {};
  for (const [k, rows] of Object.entries(ABILITY_ICONS)) icons[k] = bake(rows, 4);

  return {
    player, mobs, bullets, icons,
    xp: bake(PICKUP_SPRITES.xp!, 2),
    heart: bake(PICKUP_SPRITES.heart!, 2),
    gear, gearBig, tiles,
    decos: DECO_SPRITES.map((rows) => bake(rows, 2)),
  };
}
