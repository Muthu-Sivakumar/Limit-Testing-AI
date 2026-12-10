import { ELITE, MOBS, type MobDef, type MobType } from '../data/mobs';
import type { Game } from '../game';
import { BULLET } from '../render/bulletIds';
import { MOB_CAP, aggression, bossHp, dmgMult, hpMult, mobDefense, xpMult } from '../systems/difficulty';
import { GROUND_ID, planPath, type Step } from '../systems/pathing';
import { GROUND_Y } from '../world/worldgen';
import { GRAVITY, moveBody, type Body } from './physics';
import { C_GREEN, C_ORANGE, C_RED, C_YELLOW } from './pools';

export const JUMPER_MAX_JUMP = 190;
/** Mobs only open fire when roughly on screen. */
const FIRE_RANGE = 640;
const TAU = Math.PI * 2;

type JumpStep = Extract<Step, { kind: 'jump' }>;

export interface Mob extends Body {
  id: number;
  type: MobType;
  def: MobDef;
  elite: boolean;
  alive: boolean;
  hp: number;
  maxHp: number;
  dmg: number;
  armor: number;
  speed: number;
  xp: number;
  /** State-machine state and its timer. */
  state: number;
  t: number;
  atkT: number;
  eliteT: number;
  aux: number;
  dir: number;
  flash: number;
  anim: number;
  /** Knockback velocity, decays quickly. */
  kx: number;
  stun: number;
  /** Seconds of haste/damage buff left (granted by Support mobs). */
  buff: number;
  /** Telegraph timer: the renderer flashes the mob while > 0. */
  tele: number;
  invuln: number;
  // Jumper pathing
  plan: Step[];
  planT: number;
  planReached: boolean;
  /** Start/goal surface ids of the current plan, and its age, to avoid needless replanning. */
  planFrom: number;
  planTo: number;
  planAge: number;
  air: JumpStep | null;
  wasAir: boolean;
  // Boss / pattern state
  phase: number;
  spin: number;
  spinT: number;
  spinAcc: number;
  side: number;
  seed: number;
  /** Serials of the last few piercing bullets that hit this mob. */
  recent: Int32Array;
  recentI: number;
}

export function spawnMob(g: Game, type: MobType, x: number, y: number, elite: boolean): Mob | null {
  if (g.mobs.length >= MOB_CAP) return null;
  const def = MOBS[type];
  const t = g.time;
  const boss = type === 'boss';
  if (boss) elite = false;
  const sc = elite ? ELITE.scale : 1;
  const hp = boss ? bossHp(t, Math.max(1, g.bossCount)) : Math.round(def.hp * hpMult(t) * (elite ? ELITE.hpMult : 1));
  const m: Mob = {
    x, y, vx: 0, vy: 0, w: def.w * sc, h: def.h * sc, onGround: false, surface: null, hitWall: false,
    id: g.nextMobId++, type, def, elite, alive: true,
    hp, maxHp: hp,
    dmg: def.dmg * dmgMult(t) * (elite ? ELITE.dmgMult : 1),
    armor: mobDefense(t) + (boss ? 10 : elite ? 6 : 0),
    speed: def.speed * (0.9 + g.rng.next() * 0.2),
    xp: Math.round(def.xp * xpMult(t) * (elite ? ELITE.xpMult : 1)),
    state: 0, t: 0, atkT: 0.6 + g.rng.next() * 1.4, eliteT: 2 + g.rng.next() * 2, aux: 0,
    dir: x < g.player.x ? 1 : -1, flash: 0, anim: g.rng.next() * 3, kx: 0, stun: 0, buff: 0, tele: 0, invuln: 0,
    plan: [], planT: 0, planReached: true, planFrom: NaN, planTo: NaN, planAge: 0, air: null, wasAir: false,
    phase: 1, spin: 0, spinT: 0, spinAcc: 0, side: g.rng.next() < 0.5 ? -1 : 1, seed: g.rng.next(),
    recent: new Int32Array(4), recentI: 0,
  };
  if (boss) { m.atkT = 1.5; m.aux = 3; m.invuln = 0.8; }
  g.mobs.push(m);
  return m;
}

// --------------------------------------------------------------- patterns
export function fireRing(g: Game, x: number, y: number, n: number, speed: number, dmg: number, spr: number, offset = 0): void {
  for (let i = 0; i < n; i++) {
    const a = offset + (i / n) * TAU;
    g.enemyShot(x, y, Math.cos(a) * speed, Math.sin(a) * speed, dmg, spr);
  }
}

export function fireFan(g: Game, x: number, y: number, angle: number, n: number, spread: number, speed: number, dmg: number, spr: number): void {
  for (let i = 0; i < n; i++) {
    const a = n === 1 ? angle : angle + (i / (n - 1) - 0.5) * spread;
    g.enemyShot(x, y, Math.cos(a) * speed, Math.sin(a) * speed, dmg, spr);
  }
}

const aimAt = (g: Game, x: number, y: number): number => Math.atan2(g.player.y - 22 - y, g.player.x - x);
const inFireRange = (g: Game, m: Mob): boolean => Math.abs(m.x - g.player.x) < FIRE_RANGE;

// --------------------------------------------------------------- archetypes
/** Grunt: chase -> wind-up -> lunge -> recover. */
function grunt(g: Game, m: Mob, dt: number, sp: number): number {
  const p = g.player;
  const dx = p.x - m.x;
  const adx = Math.abs(dx);
  const up = m.y - p.y;
  switch (m.state) {
    case 0:
      m.dir = dx >= 0 ? 1 : -1;
      if (m.onGround && m.atkT <= 0) {
        if (adx < 86 && Math.abs(up) < 70) { m.state = 1; m.t = 0.36; m.tele = 0.36; return 0; }
        // Player is standing right overhead: hop at them.
        if (up > 50 && adx < 60) { m.vy = -540; m.atkT = 1.3; }
      }
      return adx > 8 ? m.dir * sp : 0;
    case 1:
      m.t -= dt;
      if (m.t <= 0) { m.state = 2; m.t = 0.26; m.vy = -200; }
      return 0;
    case 2:
      m.t -= dt;
      if (m.t <= 0) { m.state = 3; m.t = 0.42; }
      return m.dir * sp * 3.4;
    default:
      m.t -= dt;
      if (m.t <= 0) { m.state = 0; m.atkT = 1.1; }
      return 0;
  }
}

/**
 * Jumper: plans a route over the platform graph to the surface the player is
 * standing on (see systems/pathing.ts), then executes it step by step: walk to
 * a launch spot beside the next platform, jump straight up, steer onto it once
 * its feet clear the top; or walk to a drop spot and fall through.
 */
function jumper(g: Game, m: Mob, dt: number, sp: number): number {
  const p = g.player;
  if (!m.onGround) {
    m.wasAir = true;
    const a = m.air;
    if (!a) return m.aux;
    if (m.y < a.to.y - 1) {
      const d = a.tx - m.x;
      return Math.abs(d) > 5 ? Math.sign(d) * 190 : 0;
    }
    const d = a.lx - m.x;
    return Math.abs(d) > 2 ? Math.sign(d) * 60 : 0;
  }
  if (m.wasAir) {
    // Just landed.
    m.wasAir = false;
    m.air = null;
    m.aux = 0;
    m.planT = 0;
    m.planFrom = NaN; // whatever happened in the air, plan afresh from where we landed
    if (m.elite && inFireRange(g, m)) fireRing(g, m.x, m.y - m.h / 2, 10, 150, m.dmg * 0.6, BULLET.ePurple, m.seed * TAU);
  }
  m.planT -= dt;
  // Route planning is budgeted per frame so a crowd of jumpers never replans all at once.
  if (m.planT <= 0) {
    const from = m.surface ? m.surface.id : GROUND_ID;
    const to = p.surfaceId;
    if (from === m.planFrom && to === m.planTo && m.planAge < 2) {
      // Same start and goal surfaces as the last plan: it is still valid, keep following it.
      m.planT = 0.3;
      m.planAge += 0.3;
    } else if (g.planBudget > 0) {
      g.planBudget--;
      m.planT = 0.45 + m.seed * 0.25;
      m.planAge = 0;
      m.planFrom = from;
      m.planTo = to;
      const lo = Math.min(m.x, p.x) - 420;
      const hi = Math.max(m.x, p.x) + 420;
      const plan = planPath(g.world.collect(lo, hi), from, to, m.x, p.x, m.w / 2, JUMPER_MAX_JUMP);
      m.plan = plan.steps;
      m.planReached = plan.reached;
    }
  }
  const step = m.plan[0];
  if (!step) {
    // Already on the best surface: close in and pounce.
    const dx = p.x - m.x;
    const adx = Math.abs(dx);
    m.dir = dx >= 0 ? 1 : -1;
    if (adx < 150 && m.atkT <= 0) {
      const rise = Math.max(0, Math.min(150, m.y - p.y));
      m.vy = -Math.sqrt(2 * GRAVITY * (40 + rise));
      m.aux = m.dir * Math.max(140, Math.min(300, adx * 2.2));
      m.atkT = 1.5;
      return m.aux;
    }
    return adx > 10 ? m.dir * sp : 0;
  }
  if (step.kind === 'jump') {
    const d = step.lx - m.x;
    if (Math.abs(d) <= 3) {
      m.vy = -Math.sqrt(2 * GRAVITY * (m.y - step.to.y + 46));
      m.air = step;
      m.plan.shift();
      m.dir = step.tx >= step.lx ? 1 : -1;
      return 0;
    }
    m.dir = d >= 0 ? 1 : -1;
    return m.dir * Math.min(sp * 1.15, Math.abs(d) / dt);
  }
  const d = step.x - m.x;
  if (Math.abs(d) <= 4 || !m.surface) {
    if (m.surface) { m.y += 2; m.onGround = false; }
    m.plan.shift();
    m.aux = 0;
    return 0;
  }
  m.dir = d >= 0 ? 1 : -1;
  return m.dir * Math.min(sp * 1.15, Math.abs(d) / dt);
}

/** Shooter: hold a preferred distance band, then aim (telegraph) and fire an aimed burst. */
function shooter(g: Game, m: Mob, dt: number, sp: number): number {
  const p = g.player;
  const dx = p.x - m.x;
  const adx = Math.abs(dx);
  m.dir = dx >= 0 ? 1 : -1;
  switch (m.state) {
    case 0: {
      if (m.atkT <= 0 && adx < 540) { m.state = 1; m.t = 0.45; m.tele = 0.45; return 0; }
      if (adx > 370) return m.dir * sp;
      if (adx < 220) return -m.dir * sp;
      return 0;
    }
    case 1:
      m.t -= dt;
      if (m.t <= 0) { m.state = 2; m.t = 0; m.aux = 3 + Math.min(4, Math.floor(g.time / 90)); }
      return 0;
    default:
      m.t -= dt;
      if (m.t <= 0) {
        const mx = m.x + m.dir * 14;
        const my = m.y - m.h * 0.45;
        const a = aimAt(g, mx, my) + (g.rng.next() - 0.5) * 0.08;
        g.enemyShot(mx, my, Math.cos(a) * 270, Math.sin(a) * 270, m.dmg, BULLET.ePink);
        g.sfx.play('enemyShot');
        m.t = 0.12;
        if (--m.aux <= 0) { m.state = 0; m.atkT = 1.9 + g.rng.next() * 0.8; }
      }
      return 0;
  }
}

/** Flyer: ignores terrain, hovers above the player and fires radial spreads. */
function flyer(g: Game, m: Mob, dt: number, sp: number): void {
  const p = g.player;
  m.t -= dt;
  if (m.t <= 0) { m.side = -m.side; m.t = 2.5 + g.rng.next() * 3; }
  const tx = p.x + m.side * (150 + m.seed * 120);
  const ty = Math.max(60, Math.min(GROUND_Y - 110, p.y - 170 - m.seed * 70)) + Math.sin(m.anim * 2.2 + m.seed * 9) * 16;
  const wantX = Math.max(-sp, Math.min(sp, (tx - m.x) * 1.6));
  const wantY = Math.max(-sp, Math.min(sp, (ty - m.y) * 1.6));
  const k = Math.min(1, dt * 3);
  m.vx += (wantX - m.vx) * k;
  m.vy += (wantY - m.vy) * k;
  m.x += (m.vx + m.kx) * dt;
  m.y += m.vy * dt;
  m.dir = p.x >= m.x ? 1 : -1;
  if (m.aux > 0) {
    m.aux -= dt;
    if (m.aux <= 0) {
      const n = 10 + Math.min(10, Math.floor(g.time / 60));
      fireRing(g, m.x, m.y - m.h / 2, n, 150, m.dmg, BULLET.eCyan, m.anim);
      g.sfx.play('enemyShot');
      m.atkT = 2.8 + g.rng.next();
    }
  } else if (m.atkT <= 0 && inFireRange(g, m)) {
    m.aux = 0.35;
    m.tele = 0.35;
  }
}

export function detonateBomber(g: Game, m: Mob): void {
  const p = g.player;
  const cy = m.y - m.h / 2;
  const d = Math.hypot(p.x - m.x, p.y - 22 - cy);
  if (d < 86) g.hurtPlayer(m.dmg, m.x);
  fireRing(g, m.x, cy, 12, 190, m.dmg * 0.35, BULLET.eOrange, m.seed);
  if (m.elite) fireRing(g, m.x, cy, 12, 120, m.dmg * 0.35, BULLET.eOrange, m.seed + 0.26);
  g.parts.burst(m.x, cy, 26, C_ORANGE, 260, 0.5, 4);
  g.parts.burst(m.x, cy, 10, C_YELLOW, 160, 0.4, 3);
  g.addRing(m.x, cy, 10, 86, 0.3, '#f08a2c');
  g.sfx.play('explode');
  g.shake = Math.max(g.shake, 5);
  m.alive = false;
}

/** Bomber: sprint at the player, light a short fuse when close, then explode. */
function bomber(g: Game, m: Mob, dt: number, sp: number): number {
  const p = g.player;
  const dx = p.x - m.x;
  if (m.state === 0) {
    m.dir = dx >= 0 ? 1 : -1;
    const up = m.y - p.y;
    if (Math.hypot(dx, p.y - 22 - (m.y - m.h / 2)) < 60) { m.state = 1; m.t = 0.45; m.tele = 0.45; return 0; }
    if (up > 60 && Math.abs(dx) < 130 && m.onGround) m.vy = -620;
    return m.dir * sp;
  }
  m.t -= dt;
  m.tele = 0.1;
  if (m.t <= 0) detonateBomber(g, m);
  return 0;
}

/** Support: keeps away from the player, then channels a pulse that heals and hastes nearby mobs. */
function support(g: Game, m: Mob, dt: number, sp: number): number {
  const p = g.player;
  const dx = p.x - m.x;
  const adx = Math.abs(dx);
  m.dir = dx >= 0 ? 1 : -1;
  if (m.state === 1) {
    m.t -= dt;
    if (m.t <= 0) {
      m.state = 0;
      m.atkT = 4;
      let links = 0;
      for (const o of g.mobs) {
        if (o === m || !o.alive || o.type === 'boss') continue;
        if (Math.abs(o.x - m.x) > 250 || Math.abs(o.y - m.y) > 220) continue;
        const heal = Math.min(o.maxHp - o.hp, o.maxHp * 0.15);
        if (heal > 0) {
          o.hp += heal;
          if (links < 8) g.texts.add(o.x, o.y - o.h - 4, `+${Math.round(heal)}`, '#7dff9a');
        }
        o.buff = 4.5;
        if (links++ < 6) g.addBolt(m.x, m.y - m.h, o.x, o.y - o.h / 2, '#7dff9a', 0.25);
      }
      g.addRing(m.x, m.y - m.h / 2, 20, 250, 0.45, '#7dff9a');
      g.parts.burst(m.x, m.y - m.h, 10, C_GREEN, 120, 0.5, 3);
      if (Math.abs(dx) < 700) g.sfx.play('heal');
    }
    return 0;
  }
  if (m.atkT <= 0 && adx < 760) { m.state = 1; m.t = 0.5; m.tele = 0.5; return 0; }
  if (adx < 330) return -m.dir * sp * 1.2;
  if (adx > 480) return m.dir * sp;
  return 0;
}

/** The extra bullet pattern every elite gains, chosen by archetype. */
function eliteAttack(g: Game, m: Mob, dt: number): void {
  if (m.spinT > 0) {
    m.spinT -= dt;
    m.spinAcc += dt;
    while (m.spinAcc >= 0.07) {
      m.spinAcc -= 0.07;
      m.spin += 0.42;
      const cy = m.y - m.h / 2;
      g.enemyShot(m.x, cy, Math.cos(m.spin) * 160, Math.sin(m.spin) * 160, m.dmg * 0.7, BULLET.ePurple);
      g.enemyShot(m.x, cy, -Math.cos(m.spin) * 160, -Math.sin(m.spin) * 160, m.dmg * 0.7, BULLET.ePurple);
    }
  }
  m.eliteT -= dt;
  if (m.eliteT > 0 || !inFireRange(g, m)) return;
  m.eliteT = 4.2 + g.rng.next();
  const cy = m.y - m.h / 2;
  const d = m.dmg * 0.6;
  switch (m.def.elitePattern) {
    case 'shock':
      for (let i = 0; i < 5; i++) {
        const s = 110 + i * 40;
        g.enemyShot(m.x, m.y - 10, s, 0, d, BULLET.eOrange);
        g.enemyShot(m.x, m.y - 10, -s, 0, d, BULLET.eOrange);
      }
      fireFan(g, m.x, cy, -Math.PI / 2, 5, 1.2, 170, d, BULLET.eOrange);
      break;
    case 'ring': fireRing(g, m.x, cy, 12, 150, d, BULLET.ePurple, m.anim); break;
    case 'fan': fireFan(g, m.x, cy, aimAt(g, m.x, cy), 9, 1.1, 210, d, BULLET.eRed); break;
    case 'spiral': m.spinT = 1.7; break;
    case 'cross': fireRing(g, m.x, cy, 8, 230, d, BULLET.eOrange, aimAt(g, m.x, cy)); break;
    case 'orbs': fireFan(g, m.x, cy, aimAt(g, m.x, cy), 5, 0.7, 120, d * 1.4, BULLET.eGreen); break;
  }
  m.tele = 0.15;
  g.sfx.play('enemyShot');
}

/**
 * Boss: three phases keyed to HP thirds. Each phase change makes it briefly
 * invulnerable, releases a shockwave ring and summons reinforcements.
 *  1. aimed fans + slow rings
 *  2. twin-arm rotating spiral in bursts + wider aimed fans
 *  3. continuous multi-arm reversing spiral + fast rings + charging dives
 */
function boss(g: Game, m: Mob, dt: number): void {
  const p = g.player;
  const cy = m.y - m.h / 2;
  const frac = m.hp / m.maxHp;
  const want = frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3;
  if (want > m.phase) {
    m.phase = want;
    m.invuln = 1.3;
    m.state = 9;
    m.t = 1.3;
    m.atkT = 1.6;
    m.aux = 2.4;
    g.sfx.play('phase');
    g.shake = Math.max(g.shake, 10);
    g.addRing(m.x, cy, 30, 420, 0.7, '#ff5a5a');
    g.banner(`WARDEN  PHASE ${want}`, 1.6, '#ff8a5a');
    fireRing(g, m.x, cy, 30, 170, m.dmg, BULLET.eRed, m.anim);
    if (want === 3) fireRing(g, m.x, cy, 30, 110, m.dmg, BULLET.eRed, m.anim + 0.1);
    const adds: MobType[] = want === 2 ? ['grunt', 'grunt', 'grunt'] : ['jumper', 'jumper', 'bomber', 'bomber'];
    adds.forEach((k, i) => spawnMob(g, k, m.x + (i - adds.length / 2) * 40, m.y, false));
  }

  // Movement
  if (m.state === 9) {
    m.t -= dt;
    if (m.t <= 0) m.state = 0;
    m.vx *= 0.9; m.vy *= 0.9;
  } else if (m.state === 5) {
    // Dive wind-up
    m.t -= dt;
    m.tele = 0.1;
    m.vx *= 0.85; m.vy *= 0.85;
    if (m.t <= 0) {
      m.state = 6;
      m.t = 0.75;
      const tx = p.x - m.x;
      const ty = p.y - 10 - m.y;
      m.vx = tx / 0.6;
      m.vy = ty / 0.6;
      m.spinAcc = 0;
    }
  } else if (m.state === 6) {
    m.t -= dt;
    m.spinAcc += dt;
    if (m.spinAcc > 0.09) {
      m.spinAcc = 0;
      g.enemyShot(m.x, cy, 0, 60, m.dmg, BULLET.eOrange);
      g.enemyShot(m.x, cy, 0, -90, m.dmg, BULLET.eOrange);
    }
    if (m.y > GROUND_Y - 6) { m.y = GROUND_Y - 6; m.vy = -Math.abs(m.vy) * 0.5; }
    if (m.t <= 0) m.state = 0;
  } else {
    const tx = p.x + Math.sin(m.anim * 0.6 + m.seed * 6) * 250;
    const ty = 190 + Math.sin(m.anim * 1.3) * 38;
    const wx = Math.max(-m.speed, Math.min(m.speed, (tx - m.x) * 1.4));
    const wy = Math.max(-m.speed, Math.min(m.speed, (ty - m.y) * 1.4));
    const k = Math.min(1, dt * 2.5);
    m.vx += (wx - m.vx) * k;
    m.vy += (wy - m.vy) * k;
  }
  m.x += m.vx * dt;
  m.y += m.vy * dt;
  m.dir = p.x >= m.x ? 1 : -1;
  // Never let the player simply outrun the fight.
  if (Math.abs(m.x - p.x) > 1100) m.x = p.x + Math.sign(m.x - p.x) * 700;
  if (m.state >= 5 || !inFireRange(g, m)) return;

  const d = m.dmg;
  m.aux -= dt;
  if (m.phase === 1) {
    if (m.atkT <= 0) {
      fireFan(g, m.x, cy, aimAt(g, m.x, cy), 5, 0.6, 230, d, BULLET.ePink);
      g.sfx.play('enemyShot');
      m.atkT = 1.4;
    }
    if (m.aux <= 0) {
      fireRing(g, m.x, cy, 20, 135, d, BULLET.eRed, m.anim);
      m.aux = 3.4;
    }
  } else if (m.phase === 2) {
    // Spiral in 3s bursts with 1.6s gaps.
    if (m.anim % 4.6 < 3) {
      m.spinAcc += dt;
      while (m.spinAcc >= 0.075) {
        m.spinAcc -= 0.075;
        m.spin += 0.23;
        for (let a = 0; a < 2; a++) {
          const ang = m.spin + a * Math.PI;
          g.enemyShot(m.x, cy, Math.cos(ang) * 175, Math.sin(ang) * 175, d, BULLET.ePurple);
        }
      }
    }
    if (m.atkT <= 0) {
      fireFan(g, m.x, cy, aimAt(g, m.x, cy), 7, 0.9, 240, d, BULLET.ePink);
      g.sfx.play('enemyShot');
      m.atkT = 1.9;
    }
    if (m.aux <= 0) {
      fireRing(g, m.x, cy, 24, 150, d, BULLET.eRed, m.anim);
      m.aux = 4;
    }
  } else {
    const dirn = Math.floor(m.anim / 4) % 2 === 0 ? 1 : -1;
    m.spinAcc += dt;
    while (m.spinAcc >= 0.085) {
      m.spinAcc -= 0.085;
      m.spin += 0.19 * dirn;
      for (let a = 0; a < 5; a++) {
        const ang = m.spin + (a * TAU) / 5;
        g.enemyShot(m.x, cy, Math.cos(ang) * 180, Math.sin(ang) * 180, d, BULLET.ePurple);
      }
    }
    if (m.aux <= 0) {
      fireRing(g, m.x, cy, 26, 205, d, BULLET.eRed, m.anim);
      m.aux = 2.5;
    }
    if (m.atkT <= 0) {
      m.state = 5;
      m.t = 0.65;
      m.atkT = 6.5;
      g.sfx.play('ability');
    }
  }
}

// ------------------------------------------------------------------ update
export function updateMob(g: Game, m: Mob, dt: number): void {
  m.anim += dt;
  if (m.flash > 0) m.flash -= dt;
  if (m.buff > 0) m.buff -= dt;
  if (m.invuln > 0) m.invuln -= dt;
  if (m.tele > 0) m.tele -= dt;
  m.kx *= Math.max(0, 1 - dt * 7);
  const flying = m.def.flying;

  if (m.stun > 0) {
    m.stun -= dt;
    if (flying) { m.x += m.kx * dt; } else { m.vx = m.kx; moveBody(m, dt, g.world); }
    return;
  }
  m.atkT -= dt * aggression(g.time);
  const sp = m.speed * (m.buff > 0 ? 1.3 : 1);
  let want = 0;
  switch (m.type) {
    case 'grunt': want = grunt(g, m, dt, sp); break;
    case 'jumper': want = jumper(g, m, dt, sp); break;
    case 'shooter': want = shooter(g, m, dt, sp); break;
    case 'flyer': flyer(g, m, dt, sp); break;
    case 'bomber': want = bomber(g, m, dt, sp); break;
    case 'support': want = support(g, m, dt, sp); break;
    case 'boss': boss(g, m, dt); break;
  }
  if (!m.alive) return;
  if (m.elite) eliteAttack(g, m, dt);
  if (!flying) {
    m.vx = want + m.kx;
    moveBody(m, dt, g.world);
  }
}

export const hitColor = (m: Mob): number => (m.type === 'bomber' ? C_ORANGE : m.type === 'boss' ? C_RED : C_YELLOW);
