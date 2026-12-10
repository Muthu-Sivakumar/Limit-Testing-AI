import { describe, expect, it } from 'vitest';
import { GROUND_ID, findLaunch, planPath, surfaceBelow } from '../../src/systems/pathing';
import { World } from '../../src/world/world';
import { CHUNK_W, GROUND_Y, PLAT_H, TIER_Y, generateChunk, worldSignature, type Platform } from '../../src/world/worldgen';

describe('seeded world generation', () => {
  it('the same seed and index always produce the same chunk', () => {
    for (const i of [-40, -1, 0, 1, 7, 1234]) expect(generateChunk(42, i)).toEqual(generateChunk(42, i));
  });

  it('does not depend on generation order', () => {
    const a = [3, 1, 2].map((i) => generateChunk(9, i)).sort((x, y) => x.index - y.index);
    const b = [1, 2, 3].map((i) => generateChunk(9, i));
    expect(a).toEqual(b);
  });

  it('different seeds give different worlds', () => {
    expect(worldSignature(1, -5, 5)).toBe(worldSignature(1, -5, 5));
    const sigs = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((s) => worldSignature(s, -5, 5)));
    expect(sigs.size).toBe(8);
  });

  it('platforms stay inside their chunk, on tiers, above the ground, with jumpable gaps', () => {
    let total = 0;
    for (let seed = 1; seed <= 5; seed++) {
      let prev: Platform[] = [];
      for (let i = -30; i <= 30; i++) {
        const c = generateChunk(seed, i);
        total += c.platforms.length;
        for (const p of c.platforms) {
          expect(p.x).toBeGreaterThanOrEqual(i * CHUNK_W);
          expect(p.x + p.w).toBeLessThanOrEqual((i + 1) * CHUNK_W);
          expect(TIER_Y).toContain(p.y);
          expect(p.y + p.h).toBeLessThan(GROUND_Y - 40); // the player fits underneath
          expect(p.h).toBe(PLAT_H);
          expect(p.w).toBeGreaterThanOrEqual(64);
        }
        // Same-tier platforms never touch, including across the chunk seam.
        const all = [...prev, ...c.platforms];
        for (const a of all) for (const b of all) {
          if (a === b || a.y !== b.y || a.x > b.x) continue;
          expect(b.x - (a.x + a.w)).toBeGreaterThanOrEqual(96);
        }
        expect(new Set(c.platforms.map((p) => p.id)).size).toBe(c.platforms.length);
        expect(c.decos.length).toBeGreaterThan(0);
        prev = c.platforms;
      }
    }
    expect(total).toBeGreaterThan(300);
  });

  it('platform ids are unique across chunks', () => {
    const ids = new Set<number>();
    let n = 0;
    for (let i = -50; i <= 50; i++) for (const p of generateChunk(3, i).platforms) { ids.add(p.id); n++; }
    expect(ids.size).toBe(n);
  });
});

describe('chunk streaming', () => {
  it('keeps a window of chunks around the camera and frees the rest', () => {
    const w = new World(5);
    const freed: number[] = [];
    w.onFree = (i) => freed.push(i);
    w.update(0);
    expect([...w.chunks.keys()].sort((a, b) => a - b)).toEqual([-2, -1, 0, 1, 2]);
    for (let x = 0; x <= CHUNK_W * 20; x += 200) w.update(x);
    expect(w.chunks.size).toBeLessThanOrEqual(7);
    expect(w.chunks.has(20)).toBe(true);
    expect(w.chunks.has(22)).toBe(true); // generated ahead of the camera
    expect(w.chunks.has(0)).toBe(false); // freed behind it
    expect(freed).toContain(0);
    expect(w.created - w.freed).toBe(w.chunks.size);
  });

  it('a revisited chunk is regenerated identically', () => {
    const w = new World(11);
    w.update(0);
    const before = JSON.stringify(w.chunks.get(0));
    w.update(CHUNK_W * 30);
    expect(w.chunks.has(0)).toBe(false);
    w.update(0);
    expect(JSON.stringify(w.chunks.get(0))).toBe(before);
  });

  it('near() returns the platforms overlapping a range', () => {
    const w = new World(2);
    w.update(0);
    const all = [...w.chunks.values()].flatMap((c) => c.platforms);
    const p = all[0]!;
    expect(w.near(p.x + 1, p.x + 2)).toContain(p);
    expect(w.collect(p.x + p.w + 1, p.x + p.w + 2)).not.toContain(p);
  });
});

describe('jumper path planning', () => {
  const plat = (id: number, x: number, tier: number, w = 160): Platform => ({ id, x, y: TIER_Y[tier]!, w, h: PLAT_H, tier });
  const HW = 12;
  const JUMP = 120;

  it('needs no steps when already on the goal surface', () => {
    expect(planPath([plat(1, 0, 0)], 1, 1, 50, 60, HW, JUMP)).toEqual({ steps: [], reached: true, endId: 1 });
  });

  it('jumps from beside the edge, never from underneath (platforms are solid from below)', () => {
    const a = plat(1, 200, 0);
    const plan = planPath([a], GROUND_ID, 1, 0, 280, HW, JUMP);
    expect(plan.reached).toBe(true);
    expect(plan.steps).toHaveLength(1);
    const s = plan.steps[0]!;
    expect(s.kind).toBe('jump');
    if (s.kind !== 'jump') return;
    expect(s.lx + HW).toBeLessThanOrEqual(a.x); // launch column clears the left edge
    expect(s.tx).toBeGreaterThan(a.x); // lands on top
    expect(s.tx).toBeLessThan(a.x + a.w);
  });

  it('picks the launch side nearer the mob', () => {
    const a = plat(1, 200, 0);
    const left = findLaunch([a], null, a, HW, JUMP, 0)!;
    const right = findLaunch([a], null, a, HW, JUMP, 900)!;
    expect(left.lx).toBeLessThan(a.x);
    expect(right.lx).toBeGreaterThan(a.x + a.w);
  });

  it('chains jumps up a staircase of tiers', () => {
    const a = plat(1, 200, 0, 256);
    const b = plat(2, 300, 1, 96); // above a, reachable from a's left part
    const plan = planPath([a, b], GROUND_ID, 2, 0, 340, HW, JUMP);
    expect(plan.reached).toBe(true);
    expect(plan.steps.map((s) => s.kind)).toEqual(['jump', 'jump']);
    expect((plan.steps[0] as { to: Platform }).to).toBe(a);
    expect((plan.steps[1] as { to: Platform }).to).toBe(b);
  });

  it('cannot reach a platform that is too high, and falls back to the closest surface', () => {
    const high = plat(2, 300, 1);
    const plan = planPath([high], GROUND_ID, 2, 0, 340, HW, JUMP);
    expect(plan.reached).toBe(false);
    expect(plan.endId).toBe(GROUND_ID);
    expect(plan.steps).toEqual([]);
    // With a stronger jump it can.
    expect(planPath([high], GROUND_ID, 2, 0, 340, HW, 190).reached).toBe(true);
  });

  it('refuses a launch column blocked by another platform overhead', () => {
    const a = plat(1, 200, 0, 256); // standing here
    const b = plat(2, 300, 1, 96); // goal, one tier up
    // Roofs on tier 1 cover both launch columns beside b.
    const roofL = plat(3, 170, 1, 126);
    const roofR = plat(4, 400, 1, 128);
    expect(findLaunch([a, b], a, b, HW, JUMP, 250)).not.toBeNull();
    expect(findLaunch([a, b, roofL, roofR], a, b, HW, JUMP, 250)).toBeNull();
  });

  it('drops down through its platform to reach a lower goal', () => {
    const a = plat(1, 200, 1);
    const below = plat(2, 180, 0, 220);
    expect(surfaceBelow([a, below], a, 260, HW)).toBe(2);
    expect(surfaceBelow([a, below], a, 900, HW)).toBe(GROUND_ID);
    const plan = planPath([a, below], 1, GROUND_ID, 260, 260, HW, JUMP);
    expect(plan.reached).toBe(true);
    expect(plan.steps.map((s) => s.kind)).toEqual(['drop', 'drop']);
    const toMid = planPath([a, below], 1, 2, 260, 260, HW, JUMP);
    expect(toMid.steps).toHaveLength(1);
    expect(toMid.steps[0]).toMatchObject({ kind: 'drop', toId: 2 });
  });

  it('routes platform -> ground -> other platform', () => {
    const a = plat(1, 0, 0);
    const b = plat(2, 600, 0);
    const plan = planPath([a, b], 1, 2, 80, 680, HW, JUMP);
    expect(plan.reached).toBe(true);
    expect(plan.steps.map((s) => s.kind)).toEqual(['drop', 'jump']);
  });
});
