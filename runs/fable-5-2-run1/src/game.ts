import { Sfx } from './audio/sfx';
import type { Input } from './core/input';
import { Rng } from './core/rng';
import { CLASS_IDS, type ClassId } from './data/classes';
import { EQUIP_SLOTS, RARITIES, type Item } from './data/items';
import { SPAWNABLE, type MobType } from './data/mobs';
import { hitColor, spawnMob, updateMob, type Mob } from './entities/mob';
import { HURT_IFRAMES, Player } from './entities/player';
import {
  BulletPool, C_CYAN, C_GREEN, C_ORANGE, C_PINK, C_PURPLE, C_RED, C_WHITE, C_YELLOW, F_BURN, F_CLUSTER, F_CRIT, F_HOMING,
  F_HUG, F_KNOCK, F_LOB, F_PRIMARY, FloatTexts, Particles,
} from './entities/pools';
import { BULLET, BULLET_SPRITE_COUNT, FIRST_ENEMY_BULLET } from './render/bulletIds';
import { mitigate } from './systems/damage';
import {
  BULLET_CAP, MOB_CAP, PLAYER_BULLET_CAP, bossDue, eliteChance, itemLevel, pickMobType, spawnGroup, spawnInterval, targetMobCount,
} from './systems/difficulty';
import { rollDrops } from './systems/loot';
import { updatePlayer } from './systems/playerControl';
import { World } from './world/world';
import { GROUND_Y, PLAT_H, TIER_Y, worldSignature, type Platform } from './world/worldgen';

export const VIEW_W = 960;
export const VIEW_H = 540;
export const BEST_KEY = 'bhp.best.v1';

export type GameState = 'title' | 'playing' | 'paused' | 'inventory' | 'skills' | 'sheet' | 'results';

export const PK_XP = 0, PK_GEAR = 1, PK_HEART = 2;
export interface Pickup {
  kind: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  item: Item | null;
  life: number;
  rest: boolean;
  mag: boolean;
}
export interface Field { x: number; y: number; r: number; raw: number; life: number; tick: number }
export interface Meteor { x: number; y: number; delay: number; total: number; r: number; raw: number; crit: boolean; burn: boolean }
export interface Bolt { pts: number[]; life: number; max: number; color: string }
export interface Ring { x: number; y: number; r0: number; r1: number; life: number; max: number; color: string }
export interface Toast { text: string; color: string; life: number }
export interface Best { kills: number; time: number; level: number; classId: ClassId }
export interface Result extends Best { newBest: boolean }
export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void }

export interface GameOpts {
  seed: number;
  stress?: boolean;
  storage?: KV | null;
  classId?: ClassId;
}

const XP_ORB_CAP = 260;
/** Vertical span that contains every platform (plus the largest bullet radius). */
const PLAT_BAND_TOP = TIER_Y[TIER_Y.length - 1]! - 20;
const PLAT_BAND_BOTTOM = TIER_Y[0]! + PLAT_H + 20;

export class Game {
  readonly seed: number;
  readonly stress: boolean;
  readonly storage: KV | null;
  readonly sfx = new Sfx();
  rng: Rng;
  state: GameState = 'title';
  time = 0;
  kills = 0;
  frame = 0;
  world: World;
  player: Player;
  mobs: Mob[] = [];
  /** Enemy and player bullets. Their combined count never exceeds BULLET_CAP. */
  readonly eb = new BulletPool(BULLET_CAP);
  readonly pb = new BulletPool(PLAYER_BULLET_CAP);
  readonly parts = new Particles();
  readonly texts = new FloatTexts();
  pickups: Pickup[] = [];
  fields: Field[] = [];
  meteors: Meteor[] = [];
  bolts: Bolt[] = [];
  rings: Ring[] = [];
  toasts: Toast[] = [];
  bannerText = '';
  bannerT = 0;
  bannerColor = '#fff';
  camX = -VIEW_W / 2;
  shake = 0;
  nextMobId = 1;
  /** Jumper path plans still allowed this frame. */
  planBudget = 0;
  private serial = 0;
  /** Platforms near the camera, bucketed by tier, rebuilt each step for bullet collision. */
  private tierPlats: Platform[][] = TIER_Y.map(() => []);
  // Director
  spawnT = 1;
  bossCount = 0;
  spawnedLeft = 0;
  spawnedRight = 0;
  spawnedByType: Record<string, number> = {};
  private fullToastT = 0;
  // UI state (kept here so input handling stays testable without a DOM)
  ui = { titleSel: 0, invCol: 1, invRow: 0, skillB: 0, skillT: 0, msg: '', msgT: 0 };
  /** F3 overlay level: 0 off, 1 stats, 2 stats + hitboxes and jumper routes. */
  debug = 0;
  best: Best | null = null;
  result: Result | null = null;

  constructor(opts: GameOpts) {
    this.seed = opts.seed;
    this.stress = opts.stress ?? false;
    this.storage = opts.storage ?? null;
    this.rng = new Rng(opts.seed ^ 0x5bd1e995);
    this.world = new World(opts.seed);
    this.player = new Player(opts.classId ?? 'gunslinger');
    this.world.update(0);
    this.loadBest();
    if (this.stress) {
      this.debug = 1;
      this.startRun(opts.classId ?? 'gunslinger');
    } else if (opts.classId) {
      this.ui.titleSel = CLASS_IDS.indexOf(opts.classId);
    }
  }

  // ---------------------------------------------------------------- runs
  private loadBest(): void {
    try {
      const raw = this.storage?.getItem(BEST_KEY);
      if (!raw) return;
      const b = JSON.parse(raw) as Partial<Best>;
      if (typeof b.kills === 'number' && typeof b.time === 'number' && typeof b.level === 'number' && b.classId && CLASS_IDS.includes(b.classId)) {
        this.best = { kills: b.kills, time: b.time, level: b.level, classId: b.classId };
      }
    } catch {
      this.best = null;
    }
  }

  startRun(classId: ClassId): void {
    this.rng = new Rng(this.seed ^ 0x5bd1e995);
    this.world = new World(this.seed);
    this.player = new Player(classId);
    this.mobs = [];
    this.eb.clear();
    this.pb.clear();
    this.parts.n = 0;
    this.pickups = [];
    this.fields = [];
    this.meteors = [];
    this.bolts = [];
    this.rings = [];
    this.toasts = [];
    this.bannerT = 0;
    this.time = 0;
    this.kills = 0;
    this.spawnT = 1;
    this.bossCount = 0;
    this.spawnedLeft = 0;
    this.spawnedRight = 0;
    this.spawnedByType = {};
    this.camX = -VIEW_W / 2;
    this.result = null;
    this.world.update(0);
    this.state = 'playing';
    this.ui.invCol = 1;
    this.ui.invRow = 0;
    this.ui.skillB = 0;
    this.ui.skillT = 0;
  }

  private die(): void {
    const p = this.player;
    p.alive = false;
    p.hp = 0;
    const r: Result = { kills: this.kills, time: this.time, level: p.prog.level, classId: p.classId, newBest: false };
    if (!this.best || r.kills > this.best.kills) {
      r.newBest = true;
      this.best = { kills: r.kills, time: r.time, level: r.level, classId: r.classId };
      try {
        this.storage?.setItem(BEST_KEY, JSON.stringify(this.best));
      } catch {
        /* storage unavailable: the score just isn't persisted */
      }
    }
    this.result = r;
    this.state = 'results';
    this.parts.burst(p.x, p.y - 22, 40, C_RED, 320, 0.9, 4, 500);
    this.sfx.play('gameover');
  }

  // --------------------------------------------------------------- input
  handleKey(code: string): void {
    if (code === 'F3') { this.debug = (this.debug + 1) % 3; return; }
    if (code === 'KeyM') { this.sfx.toggleMute(); return; }
    const ui = this.ui;
    const p = this.player;
    switch (this.state) {
      case 'title': {
        const n = CLASS_IDS.length;
        if (code === 'KeyA' || code === 'ArrowLeft') { ui.titleSel = (ui.titleSel + n - 1) % n; this.sfx.play('ui'); }
        else if (code === 'KeyD' || code === 'ArrowRight') { ui.titleSel = (ui.titleSel + 1) % n; this.sfx.play('ui'); }
        else if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') { ui.titleSel = Number(code.slice(5)) - 1; this.sfx.play('ui'); }
        else if (code === 'Enter' || code === 'Space') { this.sfx.play('select'); this.startRun(CLASS_IDS[ui.titleSel]!); }
        break;
      }
      case 'playing':
        if (code === 'Space' || code === 'ArrowUp') p.jumpBuf = 0.13;
        else if (code === 'ArrowDown') p.wantDrop = true;
        else if (code === 'Escape') this.state = 'paused';
        else this.openPanel(code);
        break;
      case 'paused':
        if (code === 'Escape' || code === 'Enter') this.state = 'playing';
        else if (code === 'Backspace') this.die();
        else this.openPanel(code);
        break;
      case 'results':
        if (code === 'Enter' || code === 'Space') { this.state = 'title'; this.sfx.play('select'); }
        break;
      case 'inventory':
        if (code === 'Escape' || code === 'KeyI') this.state = 'playing';
        else if (!this.openPanel(code)) this.inventoryKey(code);
        break;
      case 'skills':
        if (code === 'Escape' || code === 'KeyK') this.state = 'playing';
        else if (!this.openPanel(code)) this.skillKey(code);
        break;
      case 'sheet':
        if (code === 'Escape' || code === 'KeyC') this.state = 'playing';
        else this.openPanel(code);
        break;
    }
  }

  /** I / K / C switch to a panel from play, pause or another panel. Panels pause the game. */
  private openPanel(code: string): boolean {
    const to: GameState | null = code === 'KeyI' ? 'inventory' : code === 'KeyK' ? 'skills' : code === 'KeyC' ? 'sheet' : null;
    if (!to || to === this.state) return false;
    this.state = to;
    this.ui.msgT = 0;
    this.sfx.play('ui');
    return true;
  }

  /** Inventory cursor: column 0 is the 5 equipment slots, columns 1-5 are the 5x4 bag. */
  private inventoryKey(code: string): void {
    const ui = this.ui;
    const p = this.player;
    const maxRow = (): number => (ui.invCol === 0 ? EQUIP_SLOTS.length - 1 : 3);
    if (code === 'KeyA' || code === 'ArrowLeft') ui.invCol = Math.max(0, ui.invCol - 1);
    else if (code === 'KeyD' || code === 'ArrowRight') ui.invCol = Math.min(5, ui.invCol + 1);
    else if (code === 'KeyW' || code === 'ArrowUp') ui.invRow = Math.max(0, ui.invRow - 1);
    else if (code === 'KeyS' || code === 'ArrowDown') ui.invRow = Math.min(maxRow(), ui.invRow + 1);
    else if (code === 'Enter' || code === 'Space' || code === 'KeyE') {
      if (ui.invCol === 0) {
        if (!p.equip[ui.invRow]) return;
        if (p.unequip(ui.invRow)) this.sfx.play('select');
        else this.uiMsg('Inventory full');
      } else {
        const i = ui.invRow * 5 + (ui.invCol - 1);
        if (p.equipFromInv(i)) this.sfx.play('gear');
      }
      return;
    } else if (code === 'KeyX') {
      if (ui.invCol > 0 && p.discard(ui.invRow * 5 + (ui.invCol - 1))) this.sfx.play('deny');
      return;
    } else return;
    ui.invRow = Math.min(ui.invRow, maxRow());
    this.sfx.play('ui');
  }

  private skillKey(code: string): void {
    const ui = this.ui;
    const p = this.player;
    if (code === 'KeyA' || code === 'ArrowLeft') ui.skillB = Math.max(0, ui.skillB - 1);
    else if (code === 'KeyD' || code === 'ArrowRight') ui.skillB = Math.min(2, ui.skillB + 1);
    else if (code === 'KeyW' || code === 'ArrowUp') ui.skillT = Math.max(0, ui.skillT - 1);
    else if (code === 'KeyS' || code === 'ArrowDown') ui.skillT = Math.min(4, ui.skillT + 1);
    else if (code === 'Enter' || code === 'Space' || code === 'KeyE') {
      const node = p.tree.nodes.find((n) => n.branch === ui.skillB && n.tier === ui.skillT);
      if (!node) return;
      if (p.learn(node.id)) { this.sfx.play('levelup'); this.uiMsg(`Learned ${node.name}`); }
      else {
        this.sfx.play('deny');
        this.uiMsg(p.allocated.has(node.id) ? 'Already learned' : p.prog.skillPoints < 1 ? 'No skill points' : 'Learn the previous skill in this branch first');
      }
      return;
    } else return;
    this.sfx.play('ui');
  }

  private uiMsg(text: string): void {
    this.ui.msg = text;
    this.ui.msgT = 2;
  }

  // -------------------------------------------------------------- update
  update(dt: number, input: Input): void {
    const keys = input.drain();
    for (let i = 0; i < keys.length; i++) this.handleKey(keys[i]!);
    const dash = input.consumeDash();
    if (this.ui.msgT > 0) this.ui.msgT -= dt;
    if (this.state === 'playing') this.step(dt, input, dash);
  }

  /** Advances the simulation by dt seconds. */
  step(dt: number, input: Pick<Input, 'down'>, dash: number): void {
    const p = this.player;
    this.frame++;
    this.time += dt;
    updatePlayer(this, dt, input, dash);
    this.world.update(p.x);
    if (!this.stress) this.director(dt);

    const mobs = this.mobs;
    this.planBudget = 3;
    for (let i = 0; i < mobs.length; i++) {
      const m = mobs[i]!;
      if (!m.alive) continue;
      updateMob(this, m, dt);
      if (!m.alive) continue;
      const far = Math.abs(m.x - p.x);
      if (far > 1700 && m.type !== 'boss') { m.alive = false; continue; }
      // Contact damage
      if (m.type !== 'bomber' && m.type !== 'support' && p.iframes <= 0 && far < (m.w + p.w) / 2 - 4
        && m.y - m.h < p.y - 4 && m.y > p.y - p.h + 4 && m.stun <= 0) {
        const hit = this.hurtPlayer(m.dmg * (m.type === 'boss' ? 2 : 1) * (m.buff > 0 ? 1.3 : 1), m.x);
        const thorns = p.mod('thorns');
        if (hit && thorns > 0) this.damageMob(m, p.stats.attack * thorns, false, m.x >= p.x ? 1 : -1, 200);
      }
    }
    this.sortMobs();
    this.cachePlatforms();
    this.updatePlayerBullets(dt);
    this.updateEnemyBullets(dt);
    this.updateEffects(dt);
    this.updatePickups(dt);
    this.parts.update(dt);
    this.texts.update(dt);

    // Sweep dead mobs.
    let w = 0;
    for (let i = 0; i < mobs.length; i++) {
      const m = mobs[i]!;
      if (m.alive) mobs[w++] = m;
    }
    mobs.length = w;

    if (this.stress) this.stressFill();

    const target = p.x + p.facing * 50 - VIEW_W / 2;
    this.camX += (target - this.camX) * Math.min(1, dt * 6);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 30);
    if (this.bannerT > 0) this.bannerT -= dt;
    if (this.fullToastT > 0) this.fullToastT -= dt;
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      if ((this.toasts[i]!.life -= dt) <= 0) this.toasts.splice(i, 1);
    }
  }

  /** Insertion sort by x (nearly sorted frame to frame), then soft separation of stacked ground mobs. */
  private sortMobs(): void {
    const a = this.mobs;
    for (let i = 1; i < a.length; i++) {
      const m = a[i]!;
      let j = i - 1;
      while (j >= 0 && a[j]!.x > m.x) { a[j + 1] = a[j]!; j--; }
      a[j + 1] = m;
    }
    for (let i = 0; i + 1 < a.length; i++) {
      const m = a[i]!;
      const o = a[i + 1]!;
      if (m.type === 'boss' || o.type === 'boss' || m.def.flying !== o.def.flying) continue;
      const d = o.x - m.x;
      const min = (m.w + o.w) * 0.36;
      if (d < min && Math.abs(o.y - m.y) < 20) {
        const push = Math.min(14, (min - d) * 1.5);
        m.kx -= push;
        o.kx += push;
      }
    }
  }

  // ------------------------------------------------------------ director
  /** Time-driven spawning: both off-screen edges, staged unlocks, growing rate, a boss every 3 minutes. */
  private director(dt: number): void {
    const t = this.time;
    if (bossDue(t, this.bossCount)) {
      this.bossCount++;
      const side = this.rng.next() < 0.5 ? -1 : 1;
      const x = side < 0 ? this.camX - 90 : this.camX + VIEW_W + 90;
      if (spawnMob(this, 'boss', x, 150, false)) {
        this.count('boss', side);
        this.banner('! WARNING !  THE WARDEN APPROACHES', 3, '#ff5a5a');
        this.sfx.play('boss');
        this.shake = Math.max(this.shake, 8);
      } else {
        this.bossCount--;
      }
    }
    this.spawnT -= dt;
    if (this.spawnT > 0) return;
    this.spawnT = spawnInterval(t) * (this.hasBoss() ? 1.5 : 1);
    const target = targetMobCount(t);
    if (this.mobs.length >= target) return;
    const group = spawnGroup(t) + (this.rng.next() < Math.min(0.6, t / 200) ? 1 : 0);
    for (let i = 0; i < group && this.mobs.length < target; i++) {
      const side = this.rng.next() < 0.5 ? -1 : 1;
      this.spawnAtEdge(pickMobType(t, this.rng.next()), side, this.rng.next() < eliteChance(t));
    }
  }

  /** Spawns a mob just outside the given screen edge (-1 left, +1 right). */
  spawnAtEdge(type: MobType, side: number, elite: boolean): Mob | null {
    const off = 40 + this.rng.next() * 110;
    const x = side < 0 ? this.camX - off : this.camX + VIEW_W + off;
    const y = type === 'flyer' ? 70 + this.rng.next() * 160 : GROUND_Y;
    const m = spawnMob(this, type, x, y, elite);
    if (m) this.count(type, side);
    return m;
  }

  private count(type: string, side: number): void {
    if (side < 0) this.spawnedLeft++;
    else this.spawnedRight++;
    this.spawnedByType[type] = (this.spawnedByType[type] ?? 0) + 1;
  }

  hasBoss(): boolean {
    for (const m of this.mobs) if (m.type === 'boss' && m.alive) return true;
    return false;
  }

  /** ?stress=1: hold both hard caps (150 mobs, 3,000 bullets) every frame, all on screen. */
  private stressFill(): void {
    const cx = this.camX + VIEW_W / 2;
    let guard = 0;
    while (this.mobs.length < MOB_CAP && guard++ < MOB_CAP) {
      const type = SPAWNABLE[Math.floor(this.rng.next() * SPAWNABLE.length)]!;
      const x = cx + (this.rng.next() - 0.5) * 1100;
      const y = type === 'flyer' ? 60 + this.rng.next() * 200 : GROUND_Y;
      spawnMob(this, type, x, y, this.rng.next() < 0.08);
    }
    const eb = this.eb;
    const want = BULLET_CAP - this.pb.n;
    while (eb.n < want) {
      const a = this.rng.next() * 6.2832;
      const s = 50 + this.rng.next() * 120;
      const spr = FIRST_ENEMY_BULLET + Math.floor(this.rng.next() * (BULLET_SPRITE_COUNT - FIRST_ENEMY_BULLET));
      eb.spawn(cx + (this.rng.next() - 0.5) * 920, 16 + this.rng.next() * (GROUND_Y - 30), Math.cos(a) * s, Math.sin(a) * s, 5, spr, 4, 2 + this.rng.next() * 6);
    }
  }

  // ------------------------------------------------------------- bullets
  private cachePlatforms(): void {
    const cx = this.camX + VIEW_W / 2;
    for (const list of this.tierPlats) list.length = 0;
    const near = this.world.near(cx - 1100, cx + 1100);
    for (let i = 0; i < near.length; i++) this.tierPlats[near[i]!.tier]!.push(near[i]!);
  }

  /**
   * True when a projectile of radius r at (x, y) is inside a platform.
   * Platforms only exist at the fixed tier heights, so the height test rejects
   * almost every bullet before any platform is looked at.
   */
  hitsPlatform(x: number, y: number, r: number): boolean {
    for (let t = 0; t < TIER_Y.length; t++) {
      const top = TIER_Y[t]!;
      if (y + r <= top || y - r >= top + PLAT_H) continue;
      const ps = this.tierPlats[t]!;
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i]!;
        if (x + r > p.x && x - r < p.x + p.w) return true;
      }
      return false;
    }
    return false;
  }

  /** Enemy bullet. Refused when the global cap (or, outside stress mode, the enemy share of it) is full. */
  enemyShot(x: number, y: number, vx: number, vy: number, dmg: number, spr: number): boolean {
    const eb = this.eb;
    if (eb.n + this.pb.n >= BULLET_CAP) return false;
    if (!this.stress && eb.n >= BULLET_CAP - PLAYER_BULLET_CAP) return false;
    eb.spawn(x, y, vx, vy, dmg, spr, spr === BULLET.eRed ? 6 : 4, 7);
    return true;
  }

  playerShot(
    x: number, y: number, vx: number, vy: number, dmg: number, spr: number, r: number, life: number,
    flags: number, pierce: number, aoe: number, grav: number,
  ): number {
    const pb = this.pb;
    if (pb.n >= PLAYER_BULLET_CAP) return -1;
    if (pb.n + this.eb.n >= BULLET_CAP) this.eb.kill(0);
    const i = pb.spawn(x, y, vx, vy, dmg, spr, r, life);
    pb.flags[i] = flags;
    pb.pierce[i] = pierce;
    pb.aoe[i] = aoe;
    pb.grav[i] = grav;
    pb.last[i] = ++this.serial;
    return i;
  }

  private updatePlayerBullets(dt: number): void {
    const b = this.pb;
    const mobs = this.mobs;
    const n = mobs.length;
    for (let i = b.n - 1; i >= 0; i--) {
      const life = b.life[i]! - dt;
      const fl = b.flags[i]!;
      if (life <= 0) {
        if (fl & F_LOB) this.detonate(i);
        b.kill(i);
        continue;
      }
      b.life[i] = life;
      if ((fl & F_HOMING) && ((i + this.frame) & 3) === 0) {
        const t = this.nearestMob(b.x[i]!, b.y[i]!, 300, 0);
        if (t) {
          const vx = b.vx[i]!;
          const vy = b.vy[i]!;
          const sp = Math.hypot(vx, vy);
          const dx = t.x - b.x[i]!;
          const dy = t.y - t.h / 2 - b.y[i]!;
          const d = Math.hypot(dx, dy) || 1;
          const k = 0.22;
          const nx = vx / sp + (dx / d - vx / sp) * k;
          const ny = vy / sp + (dy / d - vy / sp) * k;
          const nl = Math.hypot(nx, ny) || 1;
          b.vx[i] = (nx / nl) * sp;
          b.vy[i] = (ny / nl) * sp;
        }
      }
      if (b.grav[i]! !== 0) b.vy[i] = b.vy[i]! + b.grav[i]! * dt;
      const x = (b.x[i] = b.x[i]! + b.vx[i]! * dt);
      const y = (b.y[i] = b.y[i]! + b.vy[i]! * dt);
      if (y >= GROUND_Y && !(fl & F_HUG)) {
        if (b.aoe[i]! > 0) this.detonate(i);
        else this.parts.add(x, GROUND_Y - 2, 0, -60, 0.15, 3, C_YELLOW);
        b.kill(i);
        continue;
      }
      const r = b.r[i]!;
      // Platforms stop projectiles (shockwaves and the Nova ring are energy waves and pass through).
      // The half-step sample keeps fast shots from skipping over a thin platform.
      if (!(fl & F_HUG) && y < PLAT_BAND_BOTTOM && y > PLAT_BAND_TOP
        && (this.hitsPlatform(x, y, r - 1) || this.hitsPlatform(x - b.vx[i]! * dt * 0.5, y - b.vy[i]! * dt * 0.5, r - 1))) {
        if (b.aoe[i]! > 0) this.detonate(i);
        else this.parts.add(x, y, -b.vx[i]! * 0.1, -b.vy[i]! * 0.1, 0.15, 3, C_YELLOW);
        b.kill(i);
        continue;
      }
      const minX = x - 64 - r;
      let lo = 0;
      let hi = n;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (mobs[mid]!.x < minX) lo = mid + 1;
        else hi = mid;
      }
      const maxX = x + 64 + r;
      const serial = b.last[i]!;
      for (let k = lo; k < n; k++) {
        const m = mobs[k]!;
        if (m.x > maxX) break;
        if (!m.alive) continue;
        const hw = m.w / 2;
        if (x + r < m.x - hw || x - r > m.x + hw || y + r < m.y - m.h || y - r > m.y) continue;
        const rc = m.recent;
        if (rc[0] === serial || rc[1] === serial || rc[2] === serial || rc[3] === serial) continue;
        rc[m.recentI] = serial;
        m.recentI = (m.recentI + 1) & 3;
        const dir = b.vx[i]! >= 0 ? 1 : -1;
        if (b.aoe[i]! > 0) {
          this.detonate(i);
          if (fl & F_PRIMARY) this.onPrimaryHit(m, b.dmg[i]!, false);
        } else {
          const crit = (fl & F_CRIT) !== 0;
          this.damageMob(m, b.dmg[i]!, crit, dir, fl & F_KNOCK ? 150 : 45);
          if (fl & F_PRIMARY) this.onPrimaryHit(m, b.dmg[i]!, crit);
        }
        if (b.pierce[i]! > 0) {
          b.pierce[i] = b.pierce[i]! - 1;
        } else {
          b.kill(i);
          break;
        }
      }
    }
  }

  /** Skill-tree procs that trigger when the primary attack lands. */
  private onPrimaryHit(m: Mob, raw: number, crit: boolean): void {
    const p = this.player;
    if (crit && p.mod('primary.ricochet') > 0) {
      const cy = m.y - m.h / 2;
      const t = this.nearestMob(m.x, cy, 280, 0, [m]);
      if (t) {
        const a = Math.atan2(t.y - t.h / 2 - cy, t.x - m.x);
        const i = this.playerShot(m.x, cy, Math.cos(a) * 760, Math.sin(a) * 760, raw * 0.7, BULLET.pGun, 4, 0.45, F_CRIT, 0, 0, 0);
        // The ricochet must not immediately re-hit the mob it bounced off.
        if (i >= 0) { m.recent[m.recentI] = this.pb.last[i]!; m.recentI = (m.recentI + 1) & 3; }
      }
    }
    const zap = p.mod('orb.lightning');
    if (zap > 0 && m.alive && this.rng.next() < zap) {
      this.addBolt(m.x + (this.rng.next() - 0.5) * 40, 0, m.x, m.y - m.h / 2, '#9be8ff', 0.2);
      this.damageMob(m, p.stats.attack * 0.9, false, 0, 0);
      this.sfx.play('zap');
    }
  }

  /** Explodes player bullet `i` (does not remove it from the pool). */
  private detonate(i: number): void {
    const b = this.pb;
    const x = b.x[i]!;
    const y = Math.min(b.y[i]!, GROUND_Y - 2);
    const fl = b.flags[i]!;
    const raw = b.dmg[i]!;
    const aoe = b.aoe[i]!;
    const p = this.player;
    this.explode(x, y, aoe, raw, (fl & F_CRIT) !== 0, 140, fl & F_LOB ? '#f08a2c' : '#b06cff');
    if (fl & F_BURN) this.addField(x, GROUND_Y, 84, p.stats.attack * 0.6, 4);
    if (fl & F_CLUSTER) {
      const n = p.mod('grenade.cluster');
      for (let k = 0; k < n; k++) {
        const vx = (k - (n - 1) / 2) * 190 + (this.rng.next() - 0.5) * 60;
        this.playerShot(x, y - 8, vx, -420 - this.rng.next() * 80, raw * 0.45, BULLET.pGrenade, 5, 1.2, F_LOB | (fl & F_BURN), 0, aoe * 0.7, 1300);
      }
    }
  }

  private updateEnemyBullets(dt: number): void {
    const b = this.eb;
    const p = this.player;
    const hx0 = p.x - 6, hx1 = p.x + 6, hy0 = p.y - 36, hy1 = p.y - 6;
    const cx = this.camX + VIEW_W / 2;
    const minX = cx - 1000, maxX = cx + 1000;
    const bul = p.bulwarkT > 0;
    const bcy = p.y - 21;
    const canHit = !this.stress && p.alive;
    const bx = b.x, by = b.y, bvx = b.vx, bvy = b.vy, bl = b.life, br = b.r;
    for (let i = b.n - 1; i >= 0; i--) {
      const life = bl[i]! - dt;
      const x = bx[i]! + bvx[i]! * dt;
      const y = by[i]! + bvy[i]! * dt;
      if (life <= 0 || y > GROUND_Y + 2 || y < -300 || x < minX || x > maxX) { b.kill(i); continue; }
      bl[i] = life;
      bx[i] = x;
      by[i] = y;
      if (bul) {
        const dx = x - p.x, dy = y - bcy;
        if (dx * dx + dy * dy < 46 * 46) {
          this.parts.add(x, y, dx * 4, dy * 4, 0.2, 3, C_CYAN);
          b.kill(i);
          continue;
        }
      }
      const r = br[i]!;
      if (y < PLAT_BAND_BOTTOM && y > PLAT_BAND_TOP && this.hitsPlatform(x, y, r - 1)) {
        if (this.parts.n < 500) this.parts.add(x, y, 0, 30, 0.15, 3, C_PINK);
        b.kill(i);
        continue;
      }
      if (x + r > hx0 && x - r < hx1 && y + r > hy0 && y - r < hy1 && canHit && p.iframes <= 0) {
        this.hurtPlayer(b.dmg[i]!, x);
        b.kill(i);
      }
    }
  }

  /** Removes enemy bullets within r of a point (Arcane Nova). Returns how many. */
  clearEnemyBullets(x: number, y: number, r: number): number {
    const b = this.eb;
    let n = 0;
    for (let i = b.n - 1; i >= 0; i--) {
      const dx = b.x[i]! - x, dy = b.y[i]! - y;
      if (dx * dx + dy * dy < r * r) {
        if (n < 40) this.parts.add(b.x[i]!, b.y[i]!, dx * 2, dy * 2, 0.25, 3, C_PURPLE);
        b.kill(i);
        n++;
      }
    }
    return n;
  }

  // -------------------------------------------------------------- combat
  /** Nearest living mob to a point. facing: -1/+1 restricts to that side of x, 0 = any. */
  nearestMob(x: number, y: number, range: number, facing: number, exclude?: readonly Mob[]): Mob | null {
    let best: Mob | null = null;
    let bd = range * range;
    const mobs = this.mobs;
    for (let i = 0; i < mobs.length; i++) {
      const m = mobs[i]!;
      if (!m.alive) continue;
      const dx = m.x - x;
      if (facing !== 0 && dx * facing < -10) continue;
      const dy = m.y - m.h / 2 - y;
      const d = dx * dx + dy * dy;
      if (d >= bd) continue;
      if (exclude && exclude.includes(m)) continue;
      bd = d;
      best = m;
    }
    return best;
  }

  /** Applies player damage to a mob: defense, feedback, knockback and death. */
  damageMob(m: Mob, raw: number, crit: boolean, dir: number, knock: number): void {
    if (!m.alive) return;
    const cy = m.y - m.h / 2;
    if (m.invuln > 0) {
      if ((this.frame & 7) === 0) this.texts.add(m.x, m.y - m.h - 6, 'IMMUNE', '#a4aab4');
      return;
    }
    const amount = Math.max(1, Math.round(mitigate(raw, m.armor)));
    m.hp -= amount;
    m.flash = 0.09;
    if (m.type !== 'boss') m.kx += dir * knock * (m.elite ? 0.4 : 1);
    this.texts.add(m.x + (Math.random() - 0.5) * 16, m.y - m.h - 4, crit ? `${amount}!` : `${amount}`, crit ? '#ffd84a' : '#ffffff', crit);
    this.parts.burst(m.x, cy, crit ? 5 : 2, crit ? C_YELLOW : C_WHITE, 150, 0.22, 3);
    this.sfx.play(crit ? 'crit' : 'hit');
    if (m.hp <= 0) this.killMob(m);
  }

  private killMob(m: Mob): void {
    m.alive = false;
    this.kills++;
    const p = this.player;
    const cy = m.y - m.h / 2;
    const boss = m.type === 'boss';
    this.parts.burst(m.x, cy, boss ? 60 : m.elite ? 22 : 10, hitColor(m), boss ? 380 : 220, boss ? 1 : 0.45, boss ? 5 : 4, 400);
    this.sfx.play(boss ? 'explode' : 'death');
    // XP orbs
    const orbs = boss ? 14 : m.elite ? 4 : 1;
    for (let k = 0; k < orbs; k++) this.dropXp(m.x, cy, m.xp / orbs);
    // Gear: chance by archetype and elite status; bosses always drop.
    for (const item of rollDrops(this.rng.next, m.type, m.elite, itemLevel(this.time))) {
      this.pickups.push({ kind: PK_GEAR, x: m.x, y: cy, vx: (this.rng.next() - 0.5) * 160, vy: -260, value: 0, item, life: 90, rest: false, mag: false });
    }
    if (this.rng.next() < (boss ? 1 : m.elite ? 0.12 : 0.005)) {
      this.pickups.push({ kind: PK_HEART, x: m.x, y: cy, vx: (this.rng.next() - 0.5) * 100, vy: -240, value: 0.12, item: null, life: 30, rest: false, mag: false });
    }
    const heal = p.mod('kill.heal');
    if (heal > 0 && p.alive) p.hp = Math.min(p.stats.hp, p.hp + p.stats.hp * heal);
    if (m.type === 'bomber') {
      // A bomber shot down early blows up among its friends instead.
      this.explode(m.x, cy, 74, m.dmg * 2.5 + p.stats.attack, false, 160, '#f08a2c');
    }
    if (boss) {
      this.banner('WARDEN DEFEATED', 2.5, '#ffd84a');
      this.shake = Math.max(this.shake, 12);
      this.addRing(m.x, cy, 20, 300, 0.6, '#ffd84a');
      this.clearEnemyBullets(m.x, cy, 2000);
    }
  }

  private dropXp(x: number, y: number, value: number): void {
    let count = 0;
    let any: Pickup | null = null;
    for (const pk of this.pickups) {
      if (pk.kind === PK_XP) { count++; any = pk; }
    }
    if (count >= XP_ORB_CAP && any) { any.value += value; return; }
    this.pickups.push({
      kind: PK_XP, x, y, vx: (this.rng.next() - 0.5) * 200, vy: -160 - this.rng.next() * 140,
      value, item: null, life: 45, rest: false, mag: false,
    });
  }

  /** Player-owned area damage. */
  explode(x: number, y: number, r: number, raw: number, crit: boolean, knock: number, color: string): void {
    const mobs = this.mobs;
    for (let i = 0; i < mobs.length; i++) {
      const m = mobs[i]!;
      if (!m.alive) continue;
      const hw = m.w / 2;
      const nx = Math.max(m.x - hw, Math.min(x, m.x + hw));
      const ny = Math.max(m.y - m.h, Math.min(y, m.y));
      const dx = nx - x, dy = ny - y;
      if (dx * dx + dy * dy > r * r) continue;
      this.damageMob(m, raw, crit, m.x >= x ? 1 : -1, knock);
    }
    this.addRing(x, y, r * 0.2, r, 0.25, color);
    this.parts.burst(x, y, Math.min(18, 6 + r / 10), C_ORANGE, r * 2.6, 0.35, 4);
    this.sfx.play('explode');
    this.shake = Math.max(this.shake, Math.min(6, r / 30));
  }

  /** Applies damage to the player after defense. Returns true if it landed. */
  hurtPlayer(raw: number, srcX: number): boolean {
    const p = this.player;
    if (!p.alive || p.iframes > 0 || this.stress) return false;
    let d = mitigate(raw, p.stats.defense);
    if (p.bulwarkT > 0) d *= 0.3;
    const amount = Math.max(1, Math.round(d));
    p.hp -= amount;
    p.iframes = HURT_IFRAMES;
    p.hurtFlash = 0.3;
    p.vx += (p.x >= srcX ? 1 : -1) * 120;
    this.shake = Math.max(this.shake, 6);
    this.texts.add(p.x, p.y - p.h - 6, `-${amount}`, '#ff5a5a', true);
    this.parts.burst(p.x, p.y - 22, 8, C_RED, 200, 0.35, 3);
    this.sfx.play('hurt');
    if (p.hp <= 0) this.die();
    return true;
  }

  healPlayer(amount: number): void {
    const p = this.player;
    const before = p.hp;
    p.hp = Math.min(p.stats.hp, p.hp + amount);
    const got = Math.round(p.hp - before);
    if (got > 0) this.texts.add(p.x, p.y - p.h - 6, `+${got}`, '#7dff9a', true);
    this.parts.burst(p.x, p.y - 22, 8, C_GREEN, 120, 0.4, 3);
    this.sfx.play('heal');
  }

  // ------------------------------------------------------------- effects
  addField(x: number, y: number, r: number, raw: number, life: number): void {
    if (this.fields.length < 24) this.fields.push({ x, y, r, raw, life, tick: 0 });
  }

  addRing(x: number, y: number, r0: number, r1: number, life: number, color: string): void {
    if (this.rings.length < 40) this.rings.push({ x, y, r0, r1, life, max: life, color });
  }

  /** Jagged lightning line between two points (visual only). */
  addBolt(x0: number, y0: number, x1: number, y1: number, color: string, life: number): void {
    if (this.bolts.length >= 30) return;
    const pts: number[] = [x0, y0];
    const segs = Math.max(2, Math.min(8, Math.round(Math.hypot(x1 - x0, y1 - y0) / 40)));
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      pts.push(x0 + (x1 - x0) * t + (Math.random() - 0.5) * 22, y0 + (y1 - y0) * t + (Math.random() - 0.5) * 22);
    }
    pts.push(x1, y1);
    this.bolts.push({ pts, life, max: life, color });
  }

  toast(text: string, color: string): void {
    this.toasts.push({ text, color, life: 3 });
    if (this.toasts.length > 5) this.toasts.shift();
  }

  banner(text: string, dur: number, color: string): void {
    this.bannerText = text;
    this.bannerT = dur;
    this.bannerColor = color;
  }

  private updateEffects(dt: number): void {
    const p = this.player;
    for (let i = this.fields.length - 1; i >= 0; i--) {
      const f = this.fields[i]!;
      f.life -= dt;
      f.tick -= dt;
      if (f.tick <= 0) {
        f.tick = 0.3;
        for (const m of this.mobs) {
          if (m.alive && Math.abs(m.x - f.x) < f.r + m.w / 2 && m.y > f.y - 60 && m.y - m.h < f.y + 10) {
            this.damageMob(m, f.raw, false, 0, 0);
          }
        }
      }
      if (Math.random() < dt * 30) {
        this.parts.add(f.x + (Math.random() - 0.5) * f.r * 2, f.y - 2, 0, -50 - Math.random() * 60, 0.5, 3, Math.random() < 0.5 ? C_ORANGE : C_YELLOW);
      }
      if (f.life <= 0) this.fields.splice(i, 1);
    }
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const mt = this.meteors[i]!;
      mt.delay -= dt;
      if (mt.delay <= 0) {
        this.explode(mt.x, mt.y - 10, mt.r, mt.raw, mt.crit, 260, '#f08a2c');
        this.parts.burst(mt.x, mt.y - 10, 20, C_ORANGE, 320, 0.5, 4, 300);
        this.shake = Math.max(this.shake, 8);
        if (mt.burn) this.addField(mt.x, Math.min(GROUND_Y, mt.y), mt.r * 0.8, p.stats.attack * 0.7, 4);
        this.meteors.splice(i, 1);
      }
    }
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      if ((this.bolts[i]!.life -= dt) <= 0) this.bolts.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      if ((this.rings[i]!.life -= dt) <= 0) this.rings.splice(i, 1);
    }
  }

  private updatePickups(dt: number): void {
    const p = this.player;
    const pcx = p.x;
    const pcy = p.y - 22;
    const rad = p.stats.pickupRadius;
    const list = this.pickups;
    for (let i = list.length - 1; i >= 0; i--) {
      const pk = list[i]!;
      pk.life -= dt;
      const dx = pcx - pk.x;
      const dy = pcy - pk.y;
      let remove = pk.life <= 0 || Math.abs(dx) > 2600;
      if (pk.kind === PK_GEAR) {
        if (!pk.rest) {
          pk.vy += 900 * dt;
          pk.x += pk.vx * dt;
          pk.y += pk.vy * dt;
          if (pk.y >= GROUND_Y - 8) { pk.y = GROUND_Y - 8; pk.rest = true; }
        } else if (Math.abs(dx) < 24 && pk.y > p.y - p.h - 6 && pk.y < p.y + 8 && pk.item) {
          // Gear is picked up by walking over it, unless the bag is full.
          if (p.pickup(pk.item)) {
            const rar = RARITIES[pk.item.rarity]!;
            this.toast(`${rar.name}: ${pk.item.name}  (I)`, rar.color);
            this.sfx.play('gear');
            remove = true;
          } else if (this.fullToastT <= 0) {
            this.toast('Inventory full (I to manage)', '#ff8a5a');
            this.sfx.play('deny');
            this.fullToastT = 3;
          }
        }
      } else {
        const d2 = dx * dx + dy * dy;
        if (!pk.mag && d2 < rad * rad) pk.mag = true;
        if (pk.mag) {
          const d = Math.sqrt(d2) || 1;
          const sp = 620;
          pk.x += (dx / d) * sp * dt;
          pk.y += (dy / d) * sp * dt;
          if (d < 20) {
            remove = true;
            if (pk.kind === PK_XP) {
              const gained = p.gainXp(pk.value);
              this.sfx.play('pickup');
              if (gained > 0) this.onLevelUp();
            } else {
              this.healPlayer(p.stats.hp * pk.value);
            }
          }
        } else if (!pk.rest) {
          pk.vy += 900 * dt;
          pk.x += pk.vx * dt;
          pk.y += pk.vy * dt;
          if (pk.y >= GROUND_Y - 7) { pk.y = GROUND_Y - 7; pk.rest = true; }
        }
      }
      if (remove) {
        list[i] = list[list.length - 1]!;
        list.pop();
      }
    }
  }

  private onLevelUp(): void {
    const p = this.player;
    this.toast(`LEVEL ${p.prog.level}!  +1 skill point  (K)`, '#ffd84a');
    this.addRing(p.x, p.y - 22, 10, 120, 0.5, '#ffd84a');
    this.parts.burst(p.x, p.y - 22, 24, C_YELLOW, 260, 0.6, 3);
    this.sfx.play('levelup');
  }

  // ------------------------------------------------------------- testing
  /** Plain-data view of the game, used by the Playwright tests and the debug overlay. */
  snapshot() {
    const p = this.player;
    const types: Record<string, number> = {};
    let elites = 0;
    for (const m of this.mobs) {
      types[m.type] = (types[m.type] ?? 0) + 1;
      if (m.elite) elites++;
    }
    return {
      state: this.state, seed: this.seed, stress: this.stress, time: this.time, kills: this.kills,
      classId: p.classId, titleSel: this.ui.titleSel,
      player: {
        x: p.x, y: p.y, vx: p.vx, vy: p.vy, hp: p.hp, maxHp: p.stats.hp, level: p.prog.level, xp: p.prog.xp,
        skillPoints: p.prog.skillPoints, onGround: p.onGround, onPlatform: p.onGround && p.surface !== null,
        facing: p.facing, dashes: p.dashes, jumps: p.jumps, doubleJumps: p.doubleJumps, drops: p.drops,
        iframes: p.iframes, dashCd: p.dashCd, inventory: p.inv.length, equipped: p.equip.filter(Boolean).length,
        stats: { ...p.stats }, learned: p.allocated.size,
      },
      mobs: this.mobs.length, mobTypes: types, elites,
      bullets: this.eb.n + this.pb.n, enemyBullets: this.eb.n, playerBullets: this.pb.n,
      particles: this.parts.n, pickups: this.pickups.length,
      spawnedLeft: this.spawnedLeft, spawnedRight: this.spawnedRight, spawnedByType: { ...this.spawnedByType },
      bossCount: this.bossCount,
      chunks: [...this.world.chunks.keys()].sort((a, b) => a - b),
      chunksCreated: this.world.created, chunksFreed: this.world.freed,
      worldSig: worldSignature(this.seed, -3, 3),
      best: this.best, result: this.result, sounds: this.sfx.played,
    };
  }
}
