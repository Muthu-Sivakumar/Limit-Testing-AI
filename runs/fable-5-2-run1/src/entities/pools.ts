/** Fixed-capacity structure-of-arrays pools: no per-frame allocation, cheap iteration. */

export const F_CRIT = 1;
export const F_HOMING = 2;
/** Explodes when it reaches the ground or its fuse runs out (grenades). */
export const F_LOB = 4;
export const F_PRIMARY = 8;
export const F_BURN = 16;
export const F_CLUSTER = 32;
/** Travels along the ground and is never stopped by it (shockwaves). */
export const F_HUG = 64;
export const F_KNOCK = 128;

export class BulletPool {
  n = 0;
  readonly cap: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly life: Float32Array;
  readonly dmg: Float32Array;
  readonly r: Float32Array;
  readonly aoe: Float32Array;
  readonly grav: Float32Array;
  readonly spr: Uint8Array;
  readonly pierce: Int16Array;
  readonly flags: Uint16Array;
  /** Unique serial per player bullet; mobs remember recent serials so piercing shots hit each mob once. */
  readonly last: Int32Array;

  constructor(cap: number) {
    this.cap = cap;
    this.x = new Float32Array(cap);
    this.y = new Float32Array(cap);
    this.vx = new Float32Array(cap);
    this.vy = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.dmg = new Float32Array(cap);
    this.r = new Float32Array(cap);
    this.aoe = new Float32Array(cap);
    this.grav = new Float32Array(cap);
    this.spr = new Uint8Array(cap);
    this.pierce = new Int16Array(cap);
    this.flags = new Uint16Array(cap);
    this.last = new Int32Array(cap);
  }

  /** Returns the new bullet's index, or -1 when the pool is full. */
  spawn(x: number, y: number, vx: number, vy: number, dmg: number, spr: number, r: number, life: number): number {
    if (this.n >= this.cap) return -1;
    const i = this.n++;
    this.x[i] = x; this.y[i] = y; this.vx[i] = vx; this.vy[i] = vy;
    this.dmg[i] = dmg; this.spr[i] = spr; this.r[i] = r; this.life[i] = life;
    this.aoe[i] = 0; this.grav[i] = 0; this.pierce[i] = 0; this.flags[i] = 0; this.last[i] = -1;
    return i;
  }

  /** Swap-remove. Iterate backwards when killing during a loop. */
  kill(i: number): void {
    const j = --this.n;
    if (i === j) return;
    this.x[i] = this.x[j]!; this.y[i] = this.y[j]!; this.vx[i] = this.vx[j]!; this.vy[i] = this.vy[j]!;
    this.dmg[i] = this.dmg[j]!; this.spr[i] = this.spr[j]!; this.r[i] = this.r[j]!; this.life[i] = this.life[j]!;
    this.aoe[i] = this.aoe[j]!; this.grav[i] = this.grav[j]!; this.pierce[i] = this.pierce[j]!;
    this.flags[i] = this.flags[j]!; this.last[i] = this.last[j]!;
  }

  clear(): void {
    this.n = 0;
  }
}

export const PCOL = ['#ffffff', '#ffd84a', '#f08a2c', '#e24a4a', '#6ee6ff', '#b06cff', '#58c46a', '#a4aab4', '#ff7ad1', '#4a8cff', '#8a5a32'] as const;
export const C_WHITE = 0, C_YELLOW = 1, C_ORANGE = 2, C_RED = 3, C_CYAN = 4, C_PURPLE = 5,
  C_GREEN = 6, C_GREY = 7, C_PINK = 8, C_BLUE = 9, C_BROWN = 10;

export const PARTICLE_CAP = 1200;

export class Particles {
  n = 0;
  readonly x = new Float32Array(PARTICLE_CAP);
  readonly y = new Float32Array(PARTICLE_CAP);
  readonly vx = new Float32Array(PARTICLE_CAP);
  readonly vy = new Float32Array(PARTICLE_CAP);
  readonly life = new Float32Array(PARTICLE_CAP);
  readonly size = new Uint8Array(PARTICLE_CAP);
  readonly col = new Uint8Array(PARTICLE_CAP);
  readonly grav = new Float32Array(PARTICLE_CAP);

  add(x: number, y: number, vx: number, vy: number, life: number, size: number, col: number, grav = 0): void {
    if (this.n >= PARTICLE_CAP) return;
    const i = this.n++;
    this.x[i] = x; this.y[i] = y; this.vx[i] = vx; this.vy[i] = vy;
    this.life[i] = life; this.size[i] = size; this.col[i] = col; this.grav[i] = grav;
  }

  /** Radial burst. Uses Math.random: particles are cosmetic and never affect the simulation. */
  burst(x: number, y: number, count: number, col: number, speed: number, life: number, size = 3, grav = 0): void {
    for (let k = 0; k < count; k++) {
      const a = Math.random() * 6.2832;
      const s = speed * (0.3 + Math.random() * 0.7);
      this.add(x, y, Math.cos(a) * s, Math.sin(a) * s, life * (0.5 + Math.random() * 0.5), size, col, grav);
    }
  }

  update(dt: number): void {
    for (let i = this.n - 1; i >= 0; i--) {
      const l = this.life[i]! - dt;
      if (l <= 0) {
        const j = --this.n;
        this.x[i] = this.x[j]!; this.y[i] = this.y[j]!; this.vx[i] = this.vx[j]!; this.vy[i] = this.vy[j]!;
        this.life[i] = this.life[j]!; this.size[i] = this.size[j]!; this.col[i] = this.col[j]!; this.grav[i] = this.grav[j]!;
        continue;
      }
      this.life[i] = l;
      this.vy[i] = this.vy[i]! + this.grav[i]! * dt;
      this.x[i] = this.x[i]! + this.vx[i]! * dt;
      this.y[i] = this.y[i]! + this.vy[i]! * dt;
    }
  }
}

export interface FloatText {
  x: number;
  y: number;
  life: number;
  text: string;
  color: string;
  big: boolean;
}

export const TEXT_CAP = 70;

/** Ring buffer of floating combat text (damage numbers, heals, pickups). */
export class FloatTexts {
  readonly items: FloatText[] = [];
  private next = 0;
  constructor() {
    for (let i = 0; i < TEXT_CAP; i++) this.items.push({ x: 0, y: 0, life: 0, text: '', color: '#fff', big: false });
  }
  add(x: number, y: number, text: string, color: string, big = false): void {
    const t = this.items[this.next]!;
    this.next = (this.next + 1) % TEXT_CAP;
    t.x = x; t.y = y; t.text = text; t.color = color; t.big = big; t.life = big ? 0.9 : 0.65;
  }
  update(dt: number): void {
    for (const t of this.items) {
      if (t.life <= 0) continue;
      t.life -= dt;
      t.y -= 46 * dt;
    }
  }
}
