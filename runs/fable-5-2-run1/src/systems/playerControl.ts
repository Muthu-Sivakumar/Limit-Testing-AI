import type { Input } from '../core/input';
import { GRAVITY, moveBody } from '../entities/physics';
import { DASH_CD, DASH_IFRAMES, DASH_SPEED, DASH_TIME, JUMP_V } from '../entities/player';
import { C_CYAN, C_GREY, C_WHITE } from '../entities/pools';
import type { Game } from '../game';
import { castAbility, dashVolley, firePrimary, tickAbilityEffects } from './abilities';

const ABILITY_KEYS = ['KeyQ', 'KeyE', 'KeyR'] as const;

/** Movement, jumping, dashing, drop-through, auto-attack and ability casting for one step. */
export function updatePlayer(g: Game, dt: number, input: Pick<Input, 'down'>, dashReq: number): void {
  const p = g.player;
  const s = p.stats;
  p.anim += dt;
  if (p.iframes > 0) p.iframes -= dt;
  if (p.dashCd > 0) p.dashCd -= dt;
  if (p.hurtFlash > 0) p.hurtFlash -= dt;
  if (p.jumpBuf > 0) p.jumpBuf -= dt;
  p.coyote = p.onGround ? 0.09 : p.coyote - dt;

  let move = 0;
  if (input.down('ArrowLeft')) move -= 1;
  if (input.down('ArrowRight')) move += 1;
  if (move !== 0) p.facing = move;

  // Dash: double-tap Left/Right. Works grounded or (once per airtime) in the air.
  if (dashReq !== 0 && p.dashCd <= 0 && p.dashT <= 0 && (p.onGround || p.airDash)) {
    if (!p.onGround) p.airDash = false;
    p.dashT = DASH_TIME;
    p.dashDir = dashReq;
    p.facing = dashReq;
    p.dashCd = DASH_CD;
    p.iframes = Math.max(p.iframes, DASH_IFRAMES);
    p.dashes++;
    g.sfx.play('dash');
    dashVolley(g);
  }

  if (p.dashT > 0) {
    p.dashT -= dt;
    p.vx = p.dashDir * DASH_SPEED;
    p.vy = 0;
    g.parts.add(p.x, p.y - 8 - Math.random() * 30, -p.dashDir * 40, 0, 0.22, 4, C_CYAN);
  } else {
    const target = move * s.moveSpeed;
    p.vx += (target - p.vx) * Math.min(1, dt * 20);
  }

  // Jump / double jump. The double jump counts as a dash: same cooldown, same i-frames.
  if (p.jumpBuf > 0) {
    if (p.onGround || p.coyote > 0) {
      p.vy = -JUMP_V;
      p.onGround = false;
      p.coyote = 0;
      p.jumpBuf = 0;
      p.dashT = 0;
      p.jumps++;
      g.sfx.play('jump');
      g.parts.burst(p.x, p.y, 4, C_GREY, 70, 0.25, 3);
    } else if (p.airJump && p.dashCd <= 0) {
      p.vy = -JUMP_V * 0.94;
      p.airJump = false;
      p.jumpBuf = 0;
      p.dashT = 0;
      p.dashCd = DASH_CD;
      p.iframes = Math.max(p.iframes, DASH_IFRAMES);
      p.doubleJumps++;
      g.sfx.play('dash');
      g.addRing(p.x, p.y, 6, 30, 0.2, '#9be8ff');
      g.parts.burst(p.x, p.y, 8, C_WHITE, 120, 0.3, 3);
      dashVolley(g);
    }
  }
  // Releasing the jump key (Space or Up) early shortens the jump.
  if (p.vy < -120 && !input.down('Space') && !input.down('ArrowUp') && p.dashT <= 0) p.vy += GRAVITY * dt * 1.4;

  // Down arrow: drop through the platform underfoot (the ground is never droppable).
  if (p.wantDrop) {
    p.wantDrop = false;
    if (p.onGround && p.surface) {
      p.y += 2;
      p.vy = 80;
      p.onGround = false;
      p.coyote = 0;
      p.drops++;
    }
  }

  moveBody(p, dt, g.world, p.dashT > 0 ? 0 : GRAVITY);
  if (p.onGround) {
    p.airJump = true;
    p.airDash = true;
  }

  if (p.hp < s.hp) p.hp = Math.min(s.hp, p.hp + s.hpRegen * dt);

  tickAbilityEffects(g, dt);

  // Primary attack: fires by itself at the nearest mob in the facing direction.
  // (Bullet Storm temporarily lets it pick targets on either side.)
  p.atkT -= dt;
  if (p.atkT <= 0) {
    const storm = p.stormT > 0;
    const t = g.nearestMob(p.x, p.y - 22, p.def.primary.range, storm ? 0 : p.facing);
    if (t) {
      firePrimary(g, t.x, t.y - t.h / 2);
      p.atkT = 1 / (s.attackSpeed * p.weapon().rate * (storm ? 2 : 1));
    } else {
      p.atkT = 0;
    }
  }

  for (let i = 0; i < 3; i++) {
    if (p.cds[i]! > 0) p.cds[i] = p.cds[i]! - dt;
    else if (input.down(ABILITY_KEYS[i]!) && castAbility(g, i)) p.cds[i] = p.cooldownFor(i);
  }
}
