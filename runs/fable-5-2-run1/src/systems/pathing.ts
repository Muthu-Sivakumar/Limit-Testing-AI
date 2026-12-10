import { GROUND_Y, type Platform } from '../world/worldgen';

/**
 * Platform-aware route planning for Jumper mobs.
 *
 * Surfaces are the ground (id GROUND_ID) and every nearby platform. Because
 * platforms are solid from below, a mob can only get onto one by jumping up
 * beside its edge and steering in once its feet clear the top. The planner
 * builds that graph and runs a breadth-first search over it.
 */
export const GROUND_ID = -1e9;

export type Step =
  /** Walk to `lx`, jump straight up, then steer onto the platform toward `tx`. */
  | { kind: 'jump'; lx: number; tx: number; to: Platform }
  /** Walk to `x` and drop through the current platform. */
  | { kind: 'drop'; x: number; toId: number };

export interface Plan {
  steps: Step[];
  /** False when the goal surface cannot be reached and the plan leads to the closest alternative. */
  reached: boolean;
  /** Surface id the plan ends on. */
  endId: number;
}

const surfY = (plats: readonly Platform[], id: number): number => {
  if (id === GROUND_ID) return GROUND_Y;
  for (const p of plats) if (p.id === id) return p.y;
  return GROUND_Y;
};

function columnClear(plats: readonly Platform[], lx: number, hw: number, fromY: number, target: Platform): boolean {
  for (const c of plats) {
    if (c === target) continue;
    if (c.x < lx + hw && c.x + c.w > lx - hw && c.y < fromY - 1 && c.y + c.h > target.y - 56) return false;
  }
  return true;
}

/** Launch spot for jumping from surface `from` onto platform `b`, nearest to `nearX`, or null. */
export function findLaunch(
  plats: readonly Platform[],
  from: Platform | null,
  b: Platform,
  hw: number,
  maxJump: number,
  nearX: number,
): { lx: number; tx: number } | null {
  const fromY = from ? from.y : GROUND_Y;
  const rise = fromY - b.y;
  if (rise <= 0 || rise > maxJump) return null;
  const inset = Math.min(26, b.w / 2);
  const cands = [
    { lx: b.x - hw - 5, tx: b.x + inset },
    { lx: b.x + b.w + hw + 5, tx: b.x + b.w - inset },
  ];
  let best: { lx: number; tx: number } | null = null;
  for (const c of cands) {
    if (from && (c.lx < from.x + 2 || c.lx > from.x + from.w - 2)) continue;
    if (!columnClear(plats, c.lx, hw, fromY, b)) continue;
    if (!best || Math.abs(c.lx - nearX) < Math.abs(best.lx - nearX)) best = c;
  }
  return best;
}

/** Highest surface strictly below platform `a` at column `x` (what a drop lands on). */
export function surfaceBelow(plats: readonly Platform[], a: Platform, x: number, hw: number): number {
  let best: Platform | null = null;
  for (const p of plats) {
    if (p === a || p.y <= a.y) continue;
    if (p.x < x + hw && p.x + p.w > x - hw && (!best || p.y < best.y)) best = p;
  }
  return best ? best.id : GROUND_ID;
}

export function planPath(
  plats: readonly Platform[],
  fromId: number,
  toId: number,
  startX: number,
  goalX: number,
  hw: number,
  maxJump: number,
): Plan {
  const byId = new Map<number, Platform>();
  for (const p of plats) byId.set(p.id, p);
  if (fromId !== GROUND_ID && !byId.has(fromId)) fromId = GROUND_ID;
  if (fromId === toId) return { steps: [], reached: true, endId: fromId };

  // BFS. `xAt` tracks where the mob will be standing when it reaches a node.
  const prev = new Map<number, { from: number; step: Step }>();
  const xAt = new Map<number, number>([[fromId, startX]]);
  const queue: number[] = [fromId];
  const seen = new Set<number>([fromId]);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === toId) break;
    const a = cur === GROUND_ID ? null : byId.get(cur)!;
    const x = xAt.get(cur)!;
    // Up edges.
    for (const b of plats) {
      if (seen.has(b.id)) continue;
      const l = findLaunch(plats, a, b, hw, maxJump, x);
      if (!l) continue;
      seen.add(b.id);
      prev.set(b.id, { from: cur, step: { kind: 'jump', lx: l.lx, tx: l.tx, to: b } });
      xAt.set(b.id, l.tx);
      queue.push(b.id);
    }
    // Down edge: drop through at the spot on this platform closest to the goal column.
    if (a) {
      const dx = Math.min(a.x + a.w - hw, Math.max(a.x + hw, goalX));
      const below = surfaceBelow(plats, a, dx, hw);
      if (!seen.has(below)) {
        seen.add(below);
        prev.set(below, { from: cur, step: { kind: 'drop', x: dx, toId: below } });
        xAt.set(below, dx);
        queue.push(below);
      }
    }
  }

  let endId = toId;
  let reached = seen.has(toId);
  if (!reached) {
    // Fall back to the reachable surface closest to the goal's height, then to the goal column.
    const goalY = surfY(plats, toId);
    let bestScore = Infinity;
    endId = fromId;
    for (const id of seen) {
      const score = Math.abs(surfY(plats, id) - goalY) * 4 + Math.abs((xAt.get(id) ?? startX) - goalX);
      if (score < bestScore) { bestScore = score; endId = id; }
    }
  }
  const steps: Step[] = [];
  let at = endId;
  while (at !== fromId) {
    const p = prev.get(at);
    if (!p) break;
    steps.unshift(p.step);
    at = p.from;
  }
  if (reached && endId !== toId) reached = false;
  return { steps, reached, endId };
}
