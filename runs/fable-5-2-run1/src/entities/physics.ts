import type { World } from '../world/world';
import { GROUND_Y, type Platform } from '../world/worldgen';

export const GRAVITY = 1700;
export const MAX_FALL = 900;

/** `x` is the horizontal centre, `y` is the feet (bottom edge). */
export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  onGround: boolean;
  /** Platform last landed on; null means the ground. */
  surface: Platform | null;
  hitWall: boolean;
}

const EPS = 0.01;

/**
 * Integrates one step against the ground and solid platforms.
 *
 * Collisions are swept "crossing" tests rather than overlap tests, so nothing
 * tunnels at low frame rates and a body that starts inside a platform (for
 * example after pressing S to drop through it) simply passes out of it.
 * Platforms block from above (landing), from below (head bump) and from the sides.
 */
export function moveBody(b: Body, dt: number, world: World, gravity: number = GRAVITY): void {
  b.vy = Math.min(b.vy + gravity * dt, MAX_FALL);
  const hw = b.w / 2;
  const dx = b.vx * dt;
  const dy = b.vy * dt;
  const pad = Math.abs(dx) + hw + 2;
  const plats = world.near(b.x - pad, b.x + pad);
  b.hitWall = false;

  if (dx !== 0) {
    const top = b.y - b.h;
    const bot = b.y;
    let nx = b.x + dx;
    for (let i = 0; i < plats.length; i++) {
      const p = plats[i]!;
      if (bot <= p.y + EPS || top >= p.y + p.h - EPS) continue;
      if (dx > 0 && b.x + hw <= p.x + EPS && nx + hw > p.x) {
        nx = p.x - hw;
        b.hitWall = true;
      } else if (dx < 0 && b.x - hw >= p.x + p.w - EPS && nx - hw < p.x + p.w) {
        nx = p.x + p.w + hw;
        b.hitWall = true;
      }
    }
    b.x = nx;
  }

  b.onGround = false;
  let ny = b.y + dy;
  if (dy >= 0) {
    for (let i = 0; i < plats.length; i++) {
      const p = plats[i]!;
      if (b.x + hw <= p.x + EPS || b.x - hw >= p.x + p.w - EPS) continue;
      if (b.y <= p.y + EPS && ny >= p.y) {
        ny = p.y;
        b.vy = 0;
        b.onGround = true;
        b.surface = p;
      }
    }
    if (ny >= GROUND_Y) {
      ny = GROUND_Y;
      b.vy = 0;
      b.onGround = true;
      b.surface = null;
    }
  } else {
    const oldTop = b.y - b.h;
    for (let i = 0; i < plats.length; i++) {
      const p = plats[i]!;
      if (b.x + hw <= p.x + EPS || b.x - hw >= p.x + p.w - EPS) continue;
      const under = p.y + p.h;
      if (oldTop >= under - EPS && ny - b.h < under) {
        ny = under + b.h;
        b.vy = 0;
      }
    }
  }
  b.y = ny;
}
