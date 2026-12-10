import { describe, expect, it } from 'vitest';
import { CLASS_IDS } from '../../src/data/classes';
import { SKILL_TREES } from '../../src/data/skills';
import { Player } from '../../src/entities/player';
import { xpToNext } from '../../src/systems/leveling';
import { allocate, canAllocate, collectAbilityMods, collectStatMods, validateTree } from '../../src/systems/skilltree';

describe('skill tree data', () => {
  it.each(CLASS_IDS)('%s has a valid 3 x 5 tree with in-branch prerequisites', (id) => {
    const tree = SKILL_TREES[id];
    expect(validateTree(tree)).toEqual([]);
    expect(tree.branches).toHaveLength(3);
    for (let b = 0; b < 3; b++) {
      const nodes = tree.nodes.filter((n) => n.branch === b).sort((x, y) => x.tier - y.tier);
      expect(nodes.map((n) => n.tier)).toEqual([0, 1, 2, 3, 4]);
      // Every branch mixes stat bonuses and ability modifiers... at tree level at least.
    }
    const stat = tree.nodes.filter((n) => n.mods).length;
    const ability = tree.nodes.filter((n) => n.ability).length;
    expect(stat).toBeGreaterThanOrEqual(5);
    expect(ability).toBeGreaterThanOrEqual(5);
    expect(stat + ability).toBe(15);
  });

  it('trees are class specific', () => {
    const names = CLASS_IDS.map((id) => SKILL_TREES[id].nodes.map((n) => n.name).join());
    expect(new Set(names).size).toBe(3);
  });
});

describe('skill tree rules', () => {
  const tree = SKILL_TREES.gunslinger;
  const [n0, n1, n2] = tree.nodes.filter((n) => n.branch === 0).map((n) => n.id) as [string, string, string];

  it('needs a skill point', () => {
    expect(canAllocate(tree, new Set(), 0, n0)).toMatchObject({ ok: false, reason: 'No skill points' });
    expect(canAllocate(tree, new Set(), 1, n0).ok).toBe(true);
  });

  it('enforces prerequisites within the branch', () => {
    const got = new Set<string>();
    expect(canAllocate(tree, got, 5, n1).ok).toBe(false);
    expect(canAllocate(tree, got, 5, n2).ok).toBe(false);
    expect(allocate(tree, got, 5, n0)).toBe(4);
    expect(canAllocate(tree, got, 4, n1).ok).toBe(true);
    expect(canAllocate(tree, got, 4, n2).ok).toBe(false); // can't skip a node
    // Progress in one branch unlocks nothing in another.
    const other = tree.nodes.find((n) => n.branch === 1 && n.tier === 1)!;
    expect(canAllocate(tree, got, 4, other.id).ok).toBe(false);
  });

  it('cannot learn a node twice or an unknown node', () => {
    const got = new Set<string>();
    expect(allocate(tree, got, 2, n0)).toBe(1);
    expect(allocate(tree, got, 1, n0)).toBeNull();
    expect(allocate(tree, got, 1, 'nope')).toBeNull();
    expect(got.size).toBe(1);
  });

  it('collects stat modifiers and sums ability modifiers of learned nodes only', () => {
    const got = new Set<string>();
    expect(collectStatMods(tree, got)).toEqual([]);
    expect(collectAbilityMods(tree, got)).toEqual({});
    for (const n of tree.nodes.filter((x) => x.branch === 1)) got.add(n.id);
    expect(collectStatMods(tree, got)).toEqual([{ stat: 'cdr', kind: 'flat', value: 0.1 }]);
    expect(collectAbilityMods(tree, got)).toEqual({ 'fan.extra': 6, 'grenade.burn': 1, 'grenade.cluster': 3, 'storm.duration': 2, 'storm.homing': 1 });
  });

  it('a full tree costs exactly 15 points', () => {
    const got = new Set<string>();
    let pts = 15;
    for (const n of [...tree.nodes].sort((a, b) => a.tier - b.tier)) pts = allocate(tree, got, pts, n.id)!;
    expect(pts).toBe(0);
    expect(got.size).toBe(15);
  });
});

describe('player skills', () => {
  it('spends level-up points, updates stats and exposes ability modifiers', () => {
    const p = new Player('vanguard');
    const first = p.tree.nodes.find((n) => n.branch === 0 && n.tier === 0)!; // +15% Max HP
    expect(p.learn(first.id)).toBe(false); // no points yet
    p.gainXp(xpToNext(1) + xpToNext(2));
    expect(p.prog.skillPoints).toBe(2);
    const hp = p.stats.hp;
    expect(p.learn(first.id)).toBe(true);
    expect(p.prog.skillPoints).toBe(1);
    expect(p.stats.hp).toBe(Math.round(hp * 1.15));
    const pellets = p.tree.nodes.find((n) => n.ability?.['shot.pellets'])!;
    expect(p.learn(pellets.id)).toBe(false); // prerequisite missing
    expect(p.mod('shot.pellets')).toBe(0);
    expect(p.learn(pellets.requires!)).toBe(true);
    expect(p.prog.skillPoints).toBe(0);
  });
});
