import type { Mob } from '../entities/mob';
import { C_CYAN, C_ORANGE, C_PURPLE, C_WHITE, C_YELLOW, F_BURN, F_CLUSTER, F_CRIT, F_HOMING, F_HUG, F_KNOCK, F_LOB, F_PRIMARY } from '../entities/pools';
import type { Game } from '../game';
import { BULLET } from '../render/bulletIds';
import { rollDamage, type DamageRoll } from './damage';

const TAU = Math.PI * 2;

function roll(g: Game, mult: number): DamageRoll {
  const s = g.player.stats;
  return rollDamage(s.attack, mult, s.critChance, s.critDamage, g.rng.next);
}

/**
 * The automatic primary attack. Shape depends on the class; the equipped
 * weapon kind then scales damage / rate / speed and may add projectiles,
 * piercing or homing. The projectile-count stat adds shots to the volley.
 */
export function firePrimary(g: Game, tx: number, ty: number): void {
  const p = g.player;
  const s = p.stats;
  const wk = p.weapon();
  const ox = p.x + p.facing * 12;
  const oy = p.y - 24;
  const base = Math.atan2(ty - oy, tx - ox);
  const count = s.projectiles + wk.extraProjectiles;
  const homing = wk.homing || (p.stormT > 0 && p.mod('storm.homing') > 0) ? F_HOMING : 0;
  const range = p.def.primary.range;
  switch (p.classId) {
    case 'gunslinger': {
      const speed = 780 * wk.speed;
      const gap = 0.075 * wk.spread;
      const pierce = wk.pierce + p.mod('primary.pierce');
      for (let k = 0; k < count; k++) {
        const a = base + (k - (count - 1) / 2) * gap;
        const r = roll(g, wk.dmg);
        g.playerShot(ox, oy, Math.cos(a) * speed, Math.sin(a) * speed, r.amount, BULLET.pGun, 4, range / speed + 0.05,
          F_PRIMARY | homing | (r.crit ? F_CRIT : 0), pierce, 0, 0);
      }
      g.parts.add(ox + p.facing * 8, oy, p.facing * 60, -20, 0.08, 4, C_YELLOW);
      g.sfx.play('shoot');
      break;
    }
    case 'arcanist': {
      const speed = 400 * wk.speed;
      const gap = 0.17 * wk.spread;
      const aoe = 54 * (1 + p.mod('orb.radius'));
      for (let k = 0; k < count; k++) {
        const a = base + (k - (count - 1) / 2) * gap;
        const r = roll(g, wk.dmg);
        g.playerShot(ox, oy, Math.cos(a) * speed, Math.sin(a) * speed, r.amount, BULLET.pOrb, 7, range / speed + 0.1,
          F_PRIMARY | homing | (r.crit ? F_CRIT : 0), wk.pierce, aoe, 0);
      }
      g.parts.burst(ox, oy, 3, C_PURPLE, 70, 0.25, 3);
      g.sfx.play('magic');
      break;
    }
    case 'vanguard': {
      const pellets = 5 + 2 * (count - 1) + p.mod('shot.pellets');
      const fan = 0.46 * wk.spread;
      for (let k = 0; k < pellets; k++) {
        const a = base + (k / (pellets - 1) - 0.5) * fan + (g.rng.next() - 0.5) * 0.05;
        const speed = 640 * wk.speed * (0.88 + g.rng.next() * 0.24);
        const r = roll(g, 0.44 * wk.dmg);
        g.playerShot(ox, oy, Math.cos(a) * speed, Math.sin(a) * speed, r.amount, BULLET.pPellet, 4, range / speed,
          F_PRIMARY | F_KNOCK | homing | (r.crit ? F_CRIT : 0), wk.pierce, 0, 0);
      }
      g.parts.burst(ox + p.facing * 8, oy, 5, C_ORANGE, 150, 0.14, 3);
      g.sfx.play('shotgun');
      break;
    }
  }
}

/** Mob with the most neighbours near it: the centre of the densest pack in range. */
function densestTarget(g: Game, range: number): Mob | null {
  const p = g.player;
  let best: Mob | null = null;
  let bestN = -1;
  for (const m of g.mobs) {
    if (!m.alive || Math.abs(m.x - p.x) > range) continue;
    let n = m.type === 'boss' ? 6 : m.elite ? 2 : 0;
    for (const o of g.mobs) {
      if (o.alive && Math.abs(o.x - m.x) < 100 && Math.abs(o.y - m.y) < 100) n++;
    }
    if (n > bestN) { bestN = n; best = m; }
  }
  return best;
}

function wave(g: Game, dir: number, speed: number, life: number, mult: number): void {
  const p = g.player;
  const r = roll(g, mult);
  g.playerShot(p.x + dir * 16, p.y - 14, dir * speed, 0, r.amount, BULLET.pWave, 16, life, F_HUG | F_KNOCK | (r.crit ? F_CRIT : 0), 999, 0, 0);
}

function novaRing(g: Game): void {
  const p = g.player;
  const cy = p.y - 22;
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * TAU;
    const r = roll(g, 1.5);
    g.playerShot(p.x, cy, Math.cos(a) * 430, Math.sin(a) * 430, r.amount, BULLET.pNova, 6, 0.85, F_HUG | (r.crit ? F_CRIT : 0), 999, 0, 0);
  }
  const cleared = g.clearEnemyBullets(p.x, cy, 200);
  g.addRing(p.x, cy, 20, 200, 0.35, '#b06cff');
  g.parts.burst(p.x, cy, 16 + Math.min(20, cleared), C_PURPLE, 300, 0.4, 3);
  g.sfx.play('ability');
}

/**
 * Casts ability slot `i` (0=Q, 1=E, 2=R). Abilities pick their own target.
 * Returns false (and starts no cooldown) when a targeted ability has nothing to hit.
 */
export function castAbility(g: Game, i: number): boolean {
  const p = g.player;
  const cy = p.y - 22;
  const id = p.def.abilities[i]!.id;
  switch (id) {
    // ------------------------------------------------------- gunslinger
    case 'fan': {
      const t = g.nearestMob(p.x, cy, 620, 0);
      if (t) p.facing = t.x >= p.x ? 1 : -1;
      const base = t ? Math.atan2(t.y - t.h / 2 - cy, t.x - p.x) : p.facing > 0 ? 0 : Math.PI;
      const n = 12 + p.mod('fan.extra');
      const spread = 0.75 + p.mod('fan.extra') * 0.03;
      for (let k = 0; k < n; k++) {
        const a = base + (k / (n - 1) - 0.5) * spread;
        const r = roll(g, 1.1);
        const sp = 700 + (k % 3) * 60;
        g.playerShot(p.x, cy, Math.cos(a) * sp, Math.sin(a) * sp, r.amount, BULLET.pGun, 4, 0.9, r.crit ? F_CRIT : 0, 1, 0, 0);
      }
      g.parts.burst(p.x + p.facing * 14, cy, 10, C_YELLOW, 220, 0.2, 3);
      g.sfx.play('shotgun');
      return true;
    }
    case 'grenade': {
      const t = g.nearestMob(p.x, cy, 520, 0);
      if (!t) return false;
      const T = 0.55;
      const grav = 1300;
      const dx = t.x + t.vx * T * 0.5 - p.x;
      const dy = t.y - t.h / 2 - cy;
      const r = roll(g, 3.4);
      const flags = F_LOB | (r.crit ? F_CRIT : 0) | (p.mod('grenade.burn') > 0 ? F_BURN : 0) | (p.mod('grenade.cluster') > 0 ? F_CLUSTER : 0);
      g.playerShot(p.x, cy, dx / T, (dy - 0.5 * grav * T * T) / T, r.amount, BULLET.pGrenade, 6, T + 0.6, flags, 0, 92, grav);
      g.sfx.play('ability');
      return true;
    }
    case 'storm':
      p.stormT = 4 + p.mod('storm.duration');
      g.addRing(p.x, cy, 10, 90, 0.3, '#ff5a5a');
      g.parts.burst(p.x, cy, 18, C_YELLOW, 240, 0.4, 3);
      g.sfx.play('ability');
      return true;
    // --------------------------------------------------------- arcanist
    case 'chain': {
      let cur = g.nearestMob(p.x, cy, 540, 0);
      if (!cur) return false;
      const jumps = 5 + p.mod('chain.jumps');
      const stun = p.mod('chain.stun');
      const hit: Mob[] = [];
      let fx = p.x;
      let fy = cy;
      let mult = 1.7;
      for (let k = 0; k < jumps && cur; k++) {
        const m: Mob = cur;
        hit.push(m);
        const my = m.y - m.h / 2;
        g.addBolt(fx, fy, m.x, my, '#9be8ff', 0.22);
        const r = roll(g, mult);
        if (stun > 0 && m.type !== 'boss') m.stun = Math.max(m.stun, m.elite ? stun * 0.5 : stun);
        g.damageMob(m, r.amount, r.crit, Math.sign(m.x - fx), 40);
        g.parts.burst(m.x, my, 4, C_CYAN, 160, 0.25, 3);
        fx = m.x;
        fy = my;
        mult *= 0.92;
        cur = g.nearestMob(fx, fy, 230, 0, hit);
      }
      g.sfx.play('zap');
      return true;
    }
    case 'meteor': {
      const t = densestTarget(g, 600);
      if (!t) return false;
      const burn = p.mod('meteor.burn') > 0;
      const r = roll(g, 4.6);
      g.meteors.push({ x: t.x, y: t.def.flying ? t.y : t.y, delay: 0.5, total: 0.5, r: 112, raw: r.amount, crit: r.crit, burn });
      const extra = p.mod('meteor.extra');
      for (let k = 0; k < extra; k++) {
        const r2 = roll(g, 2.6);
        const ox = (k % 2 === 0 ? -1 : 1) * (90 + g.rng.next() * 80);
        g.meteors.push({ x: t.x + ox, y: t.y, delay: 0.7 + k * 0.15, total: 0.7 + k * 0.15, r: 84, raw: r2.amount, crit: r2.crit, burn });
      }
      g.sfx.play('ability');
      return true;
    }
    case 'nova': {
      novaRing(g);
      const heal = p.mod('nova.heal');
      if (heal > 0) g.healPlayer(p.stats.hp * heal);
      if (p.mod('nova.double') > 0) p.novaEcho = 0.4;
      return true;
    }
    // --------------------------------------------------------- vanguard
    case 'slam': {
      const t = g.nearestMob(p.x, cy, 260, 0);
      if (t) p.facing = t.x >= p.x ? 1 : -1;
      const radius = 125 * (1 + p.mod('slam.radius'));
      const sx = p.x + p.facing * 34;
      for (const m of g.mobs) {
        if (!m.alive) continue;
        const d = Math.hypot(m.x - sx, m.y - m.h / 2 - cy);
        if (d > radius + m.w / 2) continue;
        const r = roll(g, 2.7);
        if (m.type !== 'boss') m.stun = Math.max(m.stun, m.elite ? 0.5 : 1.1);
        g.damageMob(m, r.amount, r.crit, m.x >= p.x ? 1 : -1, 460);
      }
      if (p.mod('slam.wave') > 0) wave(g, p.facing, 540, 0.8, 1.9);
      g.addRing(sx, cy, 16, radius, 0.28, '#9bc8ff');
      g.parts.burst(sx, p.y - 6, 18, C_WHITE, 280, 0.35, 3, 500);
      g.shake = Math.max(g.shake, 7);
      g.sfx.play('explode');
      return true;
    }
    case 'bulwark':
      p.bulwarkT = 3;
      g.addRing(p.x, cy, 60, 30, 0.3, '#9be0ff');
      g.sfx.play('ability');
      return true;
    case 'quake': {
      wave(g, 1, 500, 1.25, 3.1);
      wave(g, -1, 500, 1.25, 3.1);
      const r = roll(g, 2.2);
      g.explode(p.x, p.y - 10, 100, r.amount, r.crit, 260, '#d9a05a');
      if (p.mod('quake.burn') > 0) {
        for (let k = 1; k <= 3; k++) {
          g.addField(p.x + k * 110, p.y, 62, p.stats.attack * 0.55, 3.5);
          g.addField(p.x - k * 110, p.y, 62, p.stats.attack * 0.55, 3.5);
        }
      }
      g.shake = Math.max(g.shake, 10);
      return true;
    }
  }
  return false;
}

/** Timed follow-ups of abilities (nova echo, bulwark expiry). */
export function tickAbilityEffects(g: Game, dt: number): void {
  const p = g.player;
  if (p.novaEcho > 0) {
    p.novaEcho -= dt;
    if (p.novaEcho <= 0) novaRing(g);
  }
  if (p.stormT > 0) p.stormT -= dt;
  if (p.bulwarkT > 0) {
    p.bulwarkT -= dt;
    if (p.bulwarkT <= 0 && p.mod('bulwark.nova') > 0) {
      const r = roll(g, 3.2);
      g.explode(p.x, p.y - 22, 160, r.amount, r.crit, 380, '#9be0ff');
    }
  }
}

/** Ring of bullets released by the Dash Volley skill. */
export function dashVolley(g: Game): void {
  const p = g.player;
  const n = p.mod('dash.volley');
  if (n <= 0) return;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const r = roll(g, 0.7);
    g.playerShot(p.x, p.y - 22, Math.cos(a) * 620, Math.sin(a) * 620, r.amount, BULLET.pGun, 4, 0.5, r.crit ? F_CRIT : 0, 0, 0, 0);
  }
}
