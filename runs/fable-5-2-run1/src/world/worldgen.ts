import { Rng, hash2 } from '../core/rng';

export const TILE = 32;
export const CHUNK_TILES = 30;
export const CHUNK_W = TILE * CHUNK_TILES; // 960
export const GROUND_Y = 452;
export const PLAT_H = 16;
/** Top edge of each platform tier. Tiers are one jump (90px) apart. */
export const TIER_Y: readonly number[] = [362, 272, 182];
/** Platforms keep this far from chunk edges, so same-tier gaps are always >= 2 * margin. */
const EDGE_MARGIN_TILES = 2;
const MIN_GAP_TILES = 3;

export interface Platform {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  tier: number;
}

export interface Deco {
  x: number;
  kind: number;
}

export interface ChunkData {
  index: number;
  platforms: Platform[];
  decos: Deco[];
}

export const DECO_KINDS = 6;

/**
 * Pure, seeded chunk generation: the same (seed, index) always yields the same
 * chunk, independent of the order chunks are requested in.
 */
export function generateChunk(seed: number, index: number): ChunkData {
  const rng = new Rng(hash2(seed, index));
  const platforms: Platform[] = [];
  let n = 0;
  for (let tier = 0; tier < TIER_Y.length; tier++) {
    // Higher tiers are sparser.
    const density = tier === 0 ? 0.85 : tier === 1 ? 0.6 : 0.35;
    let tx = EDGE_MARGIN_TILES + rng.int(0, 4);
    while (tx < CHUNK_TILES - EDGE_MARGIN_TILES - 2) {
      const wTiles = rng.int(3, tier === 0 ? 7 : 5);
      const end = Math.min(tx + wTiles, CHUNK_TILES - EDGE_MARGIN_TILES);
      if (end - tx >= 2 && rng.chance(density)) {
        platforms.push({
          id: index * 32 + n++,
          x: index * CHUNK_W + tx * TILE,
          y: TIER_Y[tier]!,
          w: (end - tx) * TILE,
          h: PLAT_H,
          tier,
        });
      }
      tx = end + MIN_GAP_TILES + rng.int(0, 5);
    }
  }
  const decos: Deco[] = [];
  const count = rng.int(5, 10);
  for (let i = 0; i < count; i++) {
    decos.push({ x: index * CHUNK_W + rng.int(8, CHUNK_W - 24), kind: rng.int(0, DECO_KINDS - 1) });
  }
  return { index, platforms, decos };
}

/** Compact fingerprint of a range of chunks, used to compare worlds. */
export function worldSignature(seed: number, from: number, to: number): string {
  let h = 0;
  for (let i = from; i <= to; i++) {
    const c = generateChunk(seed, i);
    for (const p of c.platforms) h = hash2(hash2(hash2(h, p.x), p.y), p.w);
    for (const d of c.decos) h = hash2(hash2(h, d.x), d.kind);
    h = hash2(h, c.platforms.length);
  }
  return h.toString(16);
}
