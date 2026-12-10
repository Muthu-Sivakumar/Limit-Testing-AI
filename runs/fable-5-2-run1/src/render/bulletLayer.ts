import type { BulletPool } from '../entities/pools';
import { BULLET_SPRITES, PALETTE } from './spriteData';

/**
 * Bullets are the one thing there can be thousands of, and thousands of
 * drawImage calls per frame is the single most expensive thing a Canvas 2D
 * game can do. Instead, every bullet sprite is blitted by hand into one
 * 32-bit pixel buffer and shown with a single putImageData per frame on its
 * own canvas, stacked over the world canvas (the browser composites the two).
 * Cost is ~80 array writes per bullet, independent of the GPU and of how the
 * browser batches canvas calls.
 */
interface PixelSprite {
  w: number;
  h: number;
  /** Row-major ABGR pixels (little-endian RGBA); 0 = transparent. */
  px: Uint32Array;
}

function toAbgr(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

function bakePixels(rows: readonly string[], scale: number): PixelSprite {
  const h = rows.length * scale;
  const w = rows[0]!.length * scale;
  const px = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = rows[(y / scale) | 0]!;
    for (let x = 0; x < w; x++) {
      const ch = row[(x / scale) | 0]!;
      if (ch !== '.') px[y * w + x] = toAbgr(PALETTE[ch] ?? '#ff00ff');
    }
  }
  return { w, h, px };
}

export class BulletLayer {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private img: ImageData;
  private buf: Uint32Array;
  private sprites: PixelSprite[];
  private readonly w: number;
  private readonly h: number;
  private dirty = false;
  private shown = false;

  constructor(canvas: HTMLCanvasElement, w: number, h: number) {
    this.w = w;
    this.h = h;
    this.canvas = canvas;
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
    this.img = this.ctx.createImageData(w, h);
    this.buf = new Uint32Array(this.img.data.buffer);
    this.sprites = Object.values(BULLET_SPRITES).map((rows) => bakePixels(rows, 2));
  }

  begin(): void {
    if (this.dirty) this.buf.fill(0);
    this.dirty = false;
  }

  /** Blits every bullet of a pool. `camX`/`offY` convert world to screen space. */
  blit(pool: BulletPool, camX: number, offY: number): void {
    const W = this.w, H = this.h, buf = this.buf, sprites = this.sprites;
    const bx = pool.x, by = pool.y, bs = pool.spr;
    const n = pool.n;
    if (n > 0) this.dirty = true;
    for (let i = 0; i < n; i++) {
      const s = sprites[bs[i]!]!;
      const sw = s.w, sh = s.h, px = s.px;
      const x0 = ((bx[i]! - camX) | 0) - (sw >> 1);
      const y0 = ((by[i]! + offY) | 0) - (sh >> 1);
      if (x0 >= 0 && y0 >= 0 && x0 + sw <= W && y0 + sh <= H) {
        // Fully on screen: no per-pixel clipping.
        let d = y0 * W + x0;
        let k = 0;
        for (let y = 0; y < sh; y++) {
          for (let x = 0; x < sw; x++) {
            const c = px[k++]!;
            if (c !== 0) buf[d + x] = c;
          }
          d += W;
        }
      } else if (x0 > -sw && y0 > -sh && x0 < W && y0 < H) {
        for (let y = 0; y < sh; y++) {
          const yy = y0 + y;
          if (yy < 0 || yy >= H) continue;
          for (let x = 0; x < sw; x++) {
            const xx = x0 + x;
            if (xx < 0 || xx >= W) continue;
            const c = px[y * sw + x]!;
            if (c !== 0) buf[yy * W + xx] = c;
          }
        }
      }
    }
  }

  /** Presents the buffer. Skipped while the layer stays empty. */
  end(): void {
    if (!this.dirty && !this.shown) return;
    this.ctx.putImageData(this.img, 0, 0);
    this.shown = this.dirty;
  }
}
