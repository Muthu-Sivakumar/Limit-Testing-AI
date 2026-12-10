import type { SkillNode, SkillTree } from '../data/skills';
import type { StatMod } from './stats';

export const BRANCHES = 3;
export const NODES_PER_BRANCH = 5;

export function findNode(tree: SkillTree, id: string): SkillNode | undefined {
  return tree.nodes.find((n) => n.id === id);
}

export interface AllocCheck {
  ok: boolean;
  reason?: string;
}

/** Rules: node exists, not already taken, its prerequisite is taken, a point is available. */
export function canAllocate(
  tree: SkillTree,
  allocated: ReadonlySet<string>,
  points: number,
  id: string,
): AllocCheck {
  const node = findNode(tree, id);
  if (!node) return { ok: false, reason: 'Unknown skill' };
  if (allocated.has(id)) return { ok: false, reason: 'Already learned' };
  if (node.requires !== null && !allocated.has(node.requires)) {
    return { ok: false, reason: `Requires ${findNode(tree, node.requires)?.name ?? node.requires}` };
  }
  if (points < 1) return { ok: false, reason: 'No skill points' };
  return { ok: true };
}

/** Spends a point on a node. Returns the remaining points, or null if not allowed. */
export function allocate(
  tree: SkillTree,
  allocated: Set<string>,
  points: number,
  id: string,
): number | null {
  if (!canAllocate(tree, allocated, points, id).ok) return null;
  allocated.add(id);
  return points - 1;
}

export function collectStatMods(tree: SkillTree, allocated: ReadonlySet<string>): StatMod[] {
  const out: StatMod[] = [];
  for (const n of tree.nodes) if (allocated.has(n.id) && n.mods) out.push(...n.mods);
  return out;
}

/** Sums the ability-modifier knobs of every learned node. */
export function collectAbilityMods(tree: SkillTree, allocated: ReadonlySet<string>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const n of tree.nodes) {
    if (!allocated.has(n.id) || !n.ability) continue;
    for (const [k, v] of Object.entries(n.ability)) out[k] = (out[k] ?? 0) + v;
  }
  return out;
}

/** Structural validation used by the tests: 3x5, unique ids, in-branch prerequisites. */
export function validateTree(tree: SkillTree): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  if (tree.nodes.length !== BRANCHES * NODES_PER_BRANCH) errs.push(`expected 15 nodes, got ${tree.nodes.length}`);
  for (const n of tree.nodes) {
    if (ids.has(n.id)) errs.push(`duplicate id ${n.id}`);
    ids.add(n.id);
    if (!n.mods && !n.ability) errs.push(`${n.id} has no effect`);
    if (n.mods && n.ability) errs.push(`${n.id} mixes effects`);
    if (n.tier === 0) {
      if (n.requires !== null) errs.push(`${n.id} root has a prerequisite`);
    } else {
      const req = n.requires === null ? undefined : findNode(tree, n.requires);
      if (!req) errs.push(`${n.id} missing prerequisite`);
      else if (req.branch !== n.branch || req.tier !== n.tier - 1) errs.push(`${n.id} prerequisite outside branch order`);
    }
  }
  for (let b = 0; b < BRANCHES; b++) {
    const count = tree.nodes.filter((n) => n.branch === b).length;
    if (count !== NODES_PER_BRANCH) errs.push(`branch ${b} has ${count} nodes`);
  }
  return errs;
}
