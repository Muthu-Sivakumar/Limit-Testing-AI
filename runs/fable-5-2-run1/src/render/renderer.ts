import { PK_GEAR, PK_XP, VIEW_H, VIEW_W, type Game } from '../game';
import type { Mob } from '../entities/mob';
import { PCOL } from '../entities/pools';
import { hash2 } from '../core/rng';
import type { World } from '../world/world';
import { CHUNK_W, GROUND_Y, TILE } from '../world/worldgen';
import { ELITE_PAD, mobIdx, playerIdx, type Art, type Sprite } from './sprites';
import { RARITIES } from '../data/items';
import { BulletLayer } from './bulletLayer';

const STRIP_TOP = 28; // room above the ground line for decorations in a chunk strip

/**
 * Draws the game onto three stacked canvases: the world (terrain, mobs,
 * player), the bullet layer, and an effects layer (particles, lightning,
 * combat text) that the HUD and menus in ui/ also draw on.
 */
export class Renderer {
  /** World layer. */
  readonly ctx: CanvasRenderingContext2D;
  /** Effects + HUD layer (transparent, cleared every frame). */
  readonly fx: CanvasRenderingContext2D;
  readonly art: Art;
  private sky: Sprite;
  private far: Sprite;
  private mid: Sprite;
  private strips = new Map<number, Sprite>();
  private world: World | null = null;
  private fontKey = '';
  private bullets: BulletLayer;

  constructor(canvas: HTMLCanvasElement, bulletCanvas: HTMLCanvasElement, fxCanvas: HTMLCanvasElement, art: Art) {
    canvas.width = fxCanvas.width = VIEW_W;
    canvas.height = fxCanvas.height = VIEW_H;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.ctx.imageSmoothingEnabled = false;
    this.fx = fxCanvas.getContext('2d')!;
    this.fx.imageSmoothingEnabled = false;
    this.bullets = new BulletLayer(bulletCanvas, VIEW_W, VIEW_H);
    this.art = art;
    this.sky = this.makeSky();
    this.far = this.makeHills(0x51, '#2a2350', '#221c44', 150, 250);
    this.mid = this.makeHills(0x77, '#1f3a45', '#19303a', 90, 330);
  }

  // ------------------------------------------------------------ prebaked
  private makeSky(): Sprite {
    const c = document.createElement('canvas');
    c.width = VIEW_W;
    c.height = VIEW_H;
    const x = c.getContext('2d')!;
    // Banded gradient keeps the pixel-art look.
    const bands = ['#0d0b24', '#141032', '#1c1440', '#28184c', '#3a1d55', '#522458', '#6e2d57', '#8c3a52', '#a84c4c', '#c2643f'];
    const bh = Math.ceil(GROUND_Y / bands.length);
    bands.forEach((col, i) => { x.fillStyle = col; x.fillRect(0, i * bh, VIEW_W, bh); });
    for (let i = 0; i < 90; i++) {
      const h = hash2(i, 991);
      const sx = h % VIEW_W;
      const sy = (h >>> 10) % 260;
      x.fillStyle = (h >>> 20) % 3 === 0 ? '#ffffff' : '#9a8fd0';
      const s = (h >>> 24) % 5 === 0 ? 3 : 2;
      x.fillRect(sx, sy, s, s);
    }
    // Moon
    x.fillStyle = '#f4e9c8';
    x.beginPath(); x.arc(780, 90, 34, 0, 7); x.fill();
    x.fillStyle = '#d9cba4';
    x.fillRect(764, 78, 10, 10); x.fillRect(790, 96, 14, 8); x.fillRect(776, 108, 6, 6);
    return c;
  }

  /** Tileable silhouette strip (periodic over VIEW_W) for parallax layers. */
  private makeHills(seed: number, c1: string, c2: string, amp: number, baseY: number): Sprite {
    // Only as tall as the band the hills occupy; drawn with its bottom on the ground line.
    const c = document.createElement('canvas');
    const bandTop = Math.floor((baseY - amp) / 4) * 4 - 4;
    c.width = VIEW_W;
    c.height = GROUND_Y - bandTop;
    const x = c.getContext('2d')!;
    x.translate(0, -bandTop);
    const k = (Math.PI * 2) / VIEW_W;
    const ph = [hash2(seed, 1) % 100, hash2(seed, 2) % 100, hash2(seed, 3) % 100];
    for (let px = 0; px < VIEW_W; px += 4) {
      const h = Math.sin(px * k * 2 + ph[0]!) * 0.5 + Math.sin(px * k * 5 + ph[1]!) * 0.3 + Math.sin(px * k * 11 + ph[2]!) * 0.2;
      const top = Math.round((baseY - (h * 0.5 + 0.5) * amp) / 4) * 4;
      x.fillStyle = c1;
      x.fillRect(px, top, 4, GROUND_Y - top);
      x.fillStyle = c2;
      x.fillRect(px, top + 28, 4, GROUND_Y - top - 28);
    }
    return c;
  }

  /** One pre-rendered strip per chunk: ground tiles, dirt and decorations. Dropped when the chunk is freed. */
  private strip(index: number): Sprite {
    let c = this.strips.get(index);
    if (c) return c;
    const ch = this.world!.chunks.get(index)!;
    c = document.createElement('canvas');
    c.width = CHUNK_W;
    c.height = STRIP_TOP + (VIEW_H - GROUND_Y);
    const x = c.getContext('2d')!;
    x.imageSmoothingEnabled = false;
    const t = this.art.tiles;
    for (let i = 0; i < CHUNK_W / TILE; i++) {
      const v = hash2(index, i) % 3;
      x.drawImage(v === 0 ? t.groundB! : t.groundA!, i * TILE, STRIP_TOP);
      for (let r = 1; r * TILE < VIEW_H - GROUND_Y; r++) x.drawImage(t.dirt!, i * TILE, STRIP_TOP + r * TILE);
    }
    for (const d of ch.decos) {
      const s = this.art.decos[d.kind]!;
      x.drawImage(s, d.x - index * CHUNK_W, STRIP_TOP - s.height + 2);
    }
    this.strips.set(index, c);
    return c;
  }

  font(size: number, bold = true): void {
    const key = `${bold ? 'bold ' : ''}${size}px "Courier New", ui-monospace, monospace`;
    if (key !== this.fontKey) {
      this.fx.font = key;
      this.fontKey = key;
    }
  }

  // ---------------------------------------------------------------- world
  renderWorld(g: Game): void {
    let ctx = this.ctx;
    const art = this.art;
    if (g.world !== this.world) {
      this.world = g.world;
      this.strips.clear();
      g.world.onFree = (i) => this.strips.delete(i);
    }
    const sh = g.shake > 0 ? g.shake : 0;
    const cam = Math.round(g.camX + (sh ? (Math.random() - 0.5) * sh : 0));
    const oy = sh ? Math.round((Math.random() - 0.5) * sh) : 0;
    const x0 = cam - 40;
    const x1 = cam + VIEW_W + 40;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(this.sky, 0, 0);
    let px = -(((cam * 0.12) % VIEW_W) + VIEW_W) % VIEW_W;
    ctx.drawImage(this.far, Math.round(px), GROUND_Y - this.far.height);
    ctx.drawImage(this.far, Math.round(px) + VIEW_W, GROUND_Y - this.far.height);
    px = -(((cam * 0.35) % VIEW_W) + VIEW_W) % VIEW_W;
    ctx.drawImage(this.mid, Math.round(px), GROUND_Y - this.mid.height);
    ctx.drawImage(this.mid, Math.round(px) + VIEW_W, GROUND_Y - this.mid.height);

    ctx.setTransform(1, 0, 0, 1, -cam, oy);

    // Terrain
    const c0 = Math.floor(cam / CHUNK_W);
    const c1 = Math.floor((cam + VIEW_W) / CHUNK_W);
    for (let i = c0; i <= c1; i++) {
      const ch = g.world.chunks.get(i);
      if (!ch) continue;
      ctx.drawImage(this.strip(i), i * CHUNK_W, GROUND_Y - STRIP_TOP);
      const tile = art.tiles.platform!;
      for (const p of ch.platforms) {
        if (p.x > x1 || p.x + p.w < x0) continue;
        for (let tx = 0; tx < p.w; tx += TILE) ctx.drawImage(tile, p.x + tx, p.y);
      }
    }

    // Burning fields
    for (const f of g.fields) {
      if (f.x + f.r < x0 || f.x - f.r > x1) continue;
      ctx.globalAlpha = 0.28 + 0.1 * Math.sin(g.time * 20 + f.x);
      ctx.fillStyle = '#f08a2c';
      ctx.fillRect(f.x - f.r, f.y - 8, f.r * 2, 8);
      ctx.fillStyle = '#ffd84a';
      ctx.fillRect(f.x - f.r * 0.7, f.y - 4, f.r * 1.4, 4);
    }
    ctx.globalAlpha = 1;

    // Meteor telegraphs
    for (const m of g.meteors) {
      const f = Math.max(0, m.delay / m.total);
      ctx.strokeStyle = '#ffb060';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(m.x, Math.min(GROUND_Y, m.y), m.r * (1 - f * 0.5), 8, 0, 0, 7);
      ctx.stroke();
      const mx = m.x + 180 * f;
      const my = m.y - 10 - 520 * f;
      ctx.drawImage(art.bullets[6]!, mx - 16, my - 16, 32, 32);
    }

    // Pickups
    const bob = Math.sin(g.time * 6) * 2;
    for (const pk of g.pickups) {
      if (pk.x < x0 || pk.x > x1) continue;
      if (pk.kind === PK_XP) ctx.drawImage(art.xp, (pk.x - 5) | 0, (pk.y - 5 + (pk.rest ? bob : 0)) | 0);
      else if (pk.kind === PK_GEAR && pk.item) {
        const rar = RARITIES[pk.item.rarity]!;
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = rar.color;
        ctx.fillRect(pk.x - 3, pk.y - 44, 6, 44);
        ctx.globalAlpha = 1;
        ctx.drawImage(art.gear[pk.item.slot]![pk.item.rarity]!, (pk.x - 8) | 0, (pk.y - 10 + bob) | 0);
      } else ctx.drawImage(art.heart, (pk.x - 7) | 0, (pk.y - 6 + bob) | 0);
    }

    // Mobs
    const mobs = g.mobs;
    for (let i = 0; i < mobs.length; i++) {
      const m = mobs[i]!;
      if (m.x < x0 - 60 || m.x > x1 + 60 || !m.alive) continue;
      this.drawMob(m);
    }

    this.drawPlayer(g);

    // Bullets: one hand-blitted layer (see bulletLayer.ts). Player's first, enemy on
    // top so threats are always readable.
    const layer = this.bullets;
    layer.begin();
    layer.blit(g.pb, cam, oy);
    layer.blit(g.eb, cam, oy);
    layer.end();
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // Everything from here on goes on the effects layer, above the bullets.
    ctx = this.fx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    ctx.setTransform(1, 0, 0, 1, -cam, oy);

    // Particles
    const pt = g.parts;
    let lastCol = -1;
    for (let i = 0; i < pt.n; i++) {
      const x = pt.x[i]!;
      if (x < x0 || x > x1) continue;
      const col = pt.col[i]!;
      if (col !== lastCol) { ctx.fillStyle = PCOL[col]!; lastCol = col; }
      const sz = pt.size[i]!;
      ctx.fillRect(x | 0, pt.y[i]! | 0, sz, sz);
    }

    // Lightning and shock rings
    for (const b of g.bolts) {
      ctx.globalAlpha = Math.min(1, b.life / b.max + 0.2);
      for (let pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = pass === 0 ? b.color : '#ffffff';
        ctx.lineWidth = pass === 0 ? 4 : 2;
        ctx.beginPath();
        ctx.moveTo(b.pts[0]!, b.pts[1]!);
        for (let k = 2; k < b.pts.length; k += 2) ctx.lineTo(b.pts[k]!, b.pts[k + 1]!);
        ctx.stroke();
      }
    }
    for (const r of g.rings) {
      const f = 1 - r.life / r.max;
      ctx.globalAlpha = Math.max(0, 1 - f);
      // Pixel-art ring: square dots around the circumference (cheaper than stroking big arcs).
      const rad = Math.max(1, r.r0 + (r.r1 - r.r0) * f);
      const n = Math.max(10, Math.min(44, (rad / 4) | 0));
      const rot = r.x * 0.01 + f;
      ctx.fillStyle = r.color;
      for (let k = 0; k < n; k++) {
        const a = rot + (k / n) * 6.2832;
        ctx.fillRect((r.x + Math.cos(a) * rad - 2) | 0, (r.y + Math.sin(a) * rad - 2) | 0, 4, 4);
      }
    }
    ctx.globalAlpha = 1;

    // Floating combat text
    ctx.textAlign = 'center';
    for (const t of g.texts.items) {
      if (t.life <= 0 || t.x < x0 || t.x > x1) continue;
      this.font(t.big ? 16 : 12);
      ctx.globalAlpha = Math.min(1, t.life * 3);
      ctx.fillStyle = '#14141c';
      ctx.fillText(t.text, t.x + 1, t.y + 1);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';

    if (g.debug > 1) this.drawDebugWorld(g, x0, x1);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private drawMob(m: Mob): void {
    const ctx = this.ctx;
    const art = this.art;
    const white = m.flash > 0 || (m.tele > 0 && ((m.anim * 16) & 1) === 1);
    const s = art.mobs[m.type][mobIdx(m.elite, (m.anim * 6) | 0, m.dir < 0, white)]!;
    if (m.invuln > 0) ctx.globalAlpha = 0.6;
    ctx.drawImage(s, (m.x - s.width / 2) | 0, (m.y - s.height + (m.elite ? ELITE_PAD : 0)) | 0);
    ctx.globalAlpha = 1;
    if (m.buff > 0) {
      // Support buff marker: a green "+" bobbing over the mob.
      const by = m.y - m.h - 14 + Math.sin(m.anim * 8) * 2;
      ctx.fillStyle = '#7dff9a';
      ctx.fillRect(m.x - 1, by - 3, 3, 9);
      ctx.fillRect(m.x - 4, by, 9, 3);
    }
    if (m.stun > 0) {
      ctx.fillStyle = '#ffd84a';
      const o = Math.sin(m.anim * 12) * 6;
      ctx.fillRect(m.x - 2 + o, m.y - m.h - 8, 4, 4);
      ctx.fillRect(m.x - 2 - o, m.y - m.h - 12, 4, 4);
    }
    if (m.type !== 'boss' && m.hp < m.maxHp) {
      const w = m.elite ? 34 : 24;
      ctx.fillStyle = '#14141c';
      ctx.fillRect(m.x - w / 2 - 1, m.y - m.h - 7, w + 2, 5);
      ctx.fillStyle = m.elite ? '#ffb040' : '#e24a4a';
      ctx.fillRect(m.x - w / 2, m.y - m.h - 6, Math.max(0, (w * m.hp) / m.maxHp), 3);
    }
  }

  private drawPlayer(g: Game): void {
    const ctx = this.ctx;
    const p = g.player;
    if (!p.alive || g.state === 'title') return;
    const art = this.art;
    if (p.bulwarkT > 0) {
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = '#9be0ff';
      ctx.beginPath();
      ctx.arc(p.x, p.y - 22, 44, 0, 7);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#9be0ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 22, 44 + Math.sin(g.time * 14) * 2, 0, 7);
      ctx.stroke();
    }
    if (p.stormT > 0) {
      ctx.strokeStyle = '#ff5a5a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 22, 30, g.time * 9, g.time * 9 + 4);
      ctx.stroke();
    }
    let frame = 0;
    if (!p.onGround) frame = 3;
    else if (Math.abs(p.vx) > 30) frame = 1 + (((p.anim * 11) | 0) & 1);
    const s = art.player[p.classId][playerIdx(frame, p.facing < 0, p.hurtFlash > 0.18)]!;
    // Blink while invulnerable (dash, double jump, or just after a hit).
    if (p.iframes > 0 && ((p.anim * 24) & 1) === 1) ctx.globalAlpha = 0.4;
    ctx.drawImage(s, (p.x - 18) | 0, (p.y - 48) | 0);
    ctx.globalAlpha = 1;
  }

  /** F3 (second level): hitboxes, the player's bullet hurtbox, and each jumper's planned route. */
  private drawDebugWorld(g: Game, x0: number, x1: number): void {
    const ctx = this.fx;
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#00ff88';
    const p = g.player;
    ctx.strokeRect(p.x - p.w / 2 + 0.5, p.y - p.h + 0.5, p.w, p.h);
    ctx.strokeStyle = '#ffffff';
    ctx.strokeRect(p.x - 6 + 0.5, p.y - 36 + 0.5, 12, 30);
    for (const m of g.mobs) {
      if (m.x < x0 || m.x > x1) continue;
      ctx.strokeStyle = '#ff4466';
      ctx.strokeRect(m.x - m.w / 2 + 0.5, m.y - m.h + 0.5, m.w, m.h);
      if (m.type === 'jumper') {
        ctx.strokeStyle = m.planReached ? '#ffe14a' : '#ff8a2c';
        ctx.beginPath();
        ctx.moveTo(m.x, m.y - 4);
        let cy = m.y;
        for (const st of m.plan) {
          if (st.kind === 'jump') { ctx.lineTo(st.lx, cy - 4); ctx.lineTo(st.lx, st.to.y - 30); ctx.lineTo(st.tx, st.to.y - 4); cy = st.to.y; }
          else { ctx.lineTo(st.x, cy - 4); ctx.lineTo(st.x, cy + 40); cy += 40; }
        }
        ctx.stroke();
      }
    }
  }
}
