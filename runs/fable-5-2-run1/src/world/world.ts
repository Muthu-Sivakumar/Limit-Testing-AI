import { CHUNK_W, generateChunk, type ChunkData, type Platform } from './worldgen';

/** Chunks are kept this many chunk-widths around the camera chunk... */
const KEEP_AHEAD = 2;
/** ...and freed once further than this. */
const FREE_BEYOND = 3;

/** Runtime chunk manager: generates ahead of the camera, frees far behind it. */
export class World {
  readonly seed: number;
  readonly chunks = new Map<number, ChunkData>();
  created = 0;
  freed = 0;
  /** Called when a chunk is freed so renderers can drop cached art. */
  onFree: ((index: number) => void) | null = null;
  private scratch: Platform[] = [];

  constructor(seed: number) {
    this.seed = seed;
  }

  /** Ensures chunks around `x` exist and frees distant ones. */
  update(x: number): void {
    const c = Math.floor(x / CHUNK_W);
    for (let i = c - KEEP_AHEAD; i <= c + KEEP_AHEAD; i++) {
      if (!this.chunks.has(i)) {
        this.chunks.set(i, generateChunk(this.seed, i));
        this.created++;
      }
    }
    for (const i of this.chunks.keys()) {
      if (Math.abs(i - c) > FREE_BEYOND) {
        this.chunks.delete(i);
        this.freed++;
        this.onFree?.(i);
      }
    }
  }

  /**
   * Platforms overlapping [x0, x1]. Returns a shared scratch array that is
   * only valid until the next call (no per-frame allocation).
   */
  near(x0: number, x1: number): Platform[] {
    const out = this.scratch;
    out.length = 0;
    const c0 = Math.floor(x0 / CHUNK_W);
    const c1 = Math.floor(x1 / CHUNK_W);
    for (let i = c0; i <= c1; i++) {
      const ch = this.chunks.get(i);
      if (!ch) continue;
      const ps = ch.platforms;
      for (let j = 0; j < ps.length; j++) {
        const p = ps[j]!;
        if (p.x + p.w >= x0 && p.x <= x1) out.push(p);
      }
    }
    return out;
  }

  /** Like `near` but returns a fresh array (for planners that hold on to it). */
  collect(x0: number, x1: number): Platform[] {
    return this.near(x0, x1).slice();
  }
}
