/** Turns the build's stages into "which node burns at which level". Pure logic. */
import type { BuildData } from '../contracts/schema';
import { isAsc, type Tree } from './graph';
import { classify, type Flame } from './classify';

export interface Step {
  node: number;            // index in the tree
  level: number;           // character level at which the build takes it
  stage: number;           // index in data.stages, -1 for the free ascendancy start
  parent: number;          // step it burns from, -1 = the Witch start
  edge: number;            // edge towards the parent, -1 if the data is not connected
  asc: number;             // 0 = passive point, 1.. = order within the ascendancy, -1 = the free ascendancy start
  flame: Flame;
}
export interface Plan { steps: Step[]; warnings: string[]; }
type StageLike = Pick<BuildData['stages'][number], 'from' | 'to' | 'treeOrder' | 'ascendancy'>;
type PlanInput = { stages: StageLike[]; rewards?: BuildData['rewards'] };

const QUEST_POINTS = 24;   // PoB: 24 points from quests on top of one per level from 2 to 100

/** Levels at which `n` points spread evenly over one stage arrive. Level 1 never has a point; the last one lands on `to`. */
export function spread(n: number, from: number, to: number): number[] {
  const first = Math.max(from, 2), span = Math.max(1, to - first + 1);
  return Array.from({ length: n }, (_, j) => first - 1 + Math.ceil(((j + 1) * span) / n));
}
/** Level at which each of the build's passive points is earned: one per level from 2, plus quest points at the level of the quest. Null if the data lists no quest points. */
export function earnedLevels(n: number, rewards: BuildData['rewards'] = []): number[] | null {
  const quests = rewards.filter(r => r.act <= 6 && r.level !== undefined && /weapon set passive/i.test(r.reward)).map(r => ({ level: r.level!, points: Number(/\+(\d+)/.exec(r.reward)?.[1] ?? 0) }));
  if (!quests.length) return null;
  const out: number[] = [];
  for (let level = 2; level <= 100 && out.length < n; level++) { const have = level - 1 + quests.reduce((a, q) => a + (q.level <= level ? q.points : 0), 0); while (out.length < Math.min(n, have)) out.push(level); }
  while (out.length < n) out.push(100);
  return out;
}
/** What the build has spent by a level. For counters outside the tree. */
export function spentAt(data: Pick<BuildData, 'stages' | 'rewards'>, level: number): { passive: number; ascendancy: number } {
  const n = data.stages.reduce((a, s) => a + s.treeOrder.length, 0), at = earnedLevels(n, data.rewards) ?? data.stages.flatMap(s => spread(s.treeOrder.length, s.from, s.to));
  const asc = data.stages.flatMap(s => trialLevels(s.ascendancy.length, s.from, s.to, trialsIn(data.rewards, s)));
  return { passive: at.filter(l => l <= level).length, ascendancy: asc.filter(l => l <= level).length };
}
const trialsIn = (rewards: BuildData['rewards'] | undefined, st: { from: number; to: number }): number[] => (rewards ?? []).filter(r => r.level !== undefined && r.level >= st.from && r.level <= st.to && /ascendancy/i.test(r.reward + r.name)).map(r => r.level!).sort((a, b) => a - b);
/** Ascendancy points come two at a time from trials: use the level of a matching reward in the stage, else space the pairs evenly. */
export function trialLevels(n: number, from: number, to: number, known: number[] = []): number[] {
  const pairs = Math.ceil(n / 2);
  const at = Array.from({ length: pairs }, (_, p) => known[p] ?? Math.min(to, Math.round(from + ((to - from + 1) * (p + 0.5)) / pairs)));
  for (let p = 1; p < pairs; p++) at[p] = Math.max(at[p], at[p - 1]);
  return Array.from({ length: n }, (_, j) => at[j >> 1]);
}
/** Points the build has spent by a level. */
export function pointsAt(plan: Plan, level: number): { passive: number; ascendancy: number } {
  let passive = 0, ascendancy = 0;
  for (const s of plan.steps) if (s.level <= level) { if (s.asc === 0) passive++; else if (s.asc > 0) ascendancy++; }
  return { passive, ascendancy };
}

export function makePlan(tree: Tree, data: PlanInput): Plan {
  const steps: Step[] = [], warnings: string[] = [], stepOf = new Map<number, number>();
  const add = (node: number, level: number, stage: number, asc: number): void => {
    let parent = -1, edge = -1;                                // burn from the most recently lit neighbour, so the fire travels
    for (const l of tree.links[node]) {
      const s = l.to === tree.start ? -1 : stepOf.get(l.to);
      if (s !== undefined && (edge < 0 || s > parent)) { parent = s; edge = l.edge; }
    }
    if (edge < 0) warnings.push(`node ${tree.id[node]} "${tree.name(node)}" (stage ${stage + 1}) does not touch anything taken before it`);
    // never earlier than the node it grows from
    stepOf.set(node, steps.length);
    steps.push({ node, level: Math.max(level, parent >= 0 ? steps[parent].level : 1), stage, parent, edge, asc, flame: classify(tree.stats(node)) });
  };
  const usable = (ids: number[], asc: boolean, stage: number): number[] => ids.flatMap(id => {
    const i = tree.index.get(id);
    if (i === tree.start || i === tree.ascStart) return [];
    if (i === undefined) { warnings.push(`node ${id} (stage ${stage + 1}) is not on the Witch's tree`); return []; }
    if (isAsc(tree.kind[i]) !== asc) { warnings.push(`node ${id} "${tree.name(i)}" (stage ${stage + 1}) is in the wrong list`); return []; }
    return [i];
  });
  const once = (nodes: number[], stage: number, seen: Set<number>): number[] => nodes.filter(n => {
    if (seen.has(n)) { warnings.push(`node ${tree.id[n]} is listed twice (again in stage ${stage + 1})`); return false; }
    seen.add(n); return true;
  });
  const seen = new Set<number>();
  let spent = 0; const earned = earnedLevels(data.stages.reduce((a, s) => a + s.treeOrder.length, 0), data.rewards);
  data.stages.forEach((st, s) => {
    const nodes = once(usable(st.treeOrder, false, s), s, seen), levels = earned ? earned.slice(spent, spent + nodes.length) : spread(nodes.length, st.from, st.to);
    nodes.forEach((n, j) => add(n, levels[j] ?? st.to, s, 0));
    spent += nodes.length;
    if (spent > st.to - 1 + QUEST_POINTS) warnings.push(`stage ${s + 1} ends with ${spent} points; level ${st.to} allows at most ${st.to - 1 + QUEST_POINTS}`);
  });
  let order = 0;
  data.stages.forEach((st, s) => {
    const nodes = once(usable(st.ascendancy, true, s), s, seen);
    const known = trialsIn(data.rewards, st);
    const levels = trialLevels(nodes.length, st.from, st.to, known);
    nodes.forEach((n, j) => {
      if (!order) add(tree.ascStart, levels[j], -1, -1);
      add(n, levels[j], s, ++order);
    });
  });
  return { steps, warnings };
}
