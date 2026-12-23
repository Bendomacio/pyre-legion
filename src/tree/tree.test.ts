import { describe, expect, it } from 'vitest';
import sample from '../../scripts/tree/pob_sample.json';
import build from '../data/build.json';
import type { BuildData } from '../contracts/schema';
import { withSwaps } from '../ui/swaps';
import file from './tree.json?raw';
import { classify } from './classify';
import { decode, isAsc, Kind, route, type RawTree } from './graph';
import { covers, placeLabels, slotBox, type LabelIn } from './labels';
import { makePlan, pointsAt, spread, trialLevels } from './plan';

const raw = JSON.parse(file) as RawTree, tree = decode(raw);
const data = build as unknown as BuildData, stages = data.stages;

describe('extraction', () => {
  it('has the counts verified against PoB', () => {
    expect(tree.count).toBe(sample.nodes); expect(tree.edges.length).toBe(sample.edges); expect(raw.arc.length / 3).toBe(sample.arcs);
    const kinds = Object.values(sample.kinds); raw.kind.forEach(k => kinds[k]--); expect(kinds.every(k => k === 0)).toBe(true);
    expect(file.length).toBeLessThan(1_200_000);
  });
  it('places 20 sampled nodes where PoB does', () => { for (const n of sample.sampleNodes) { const i = tree.index.get(n.id)!; expect(Math.hypot(tree.x[i] - n.x, tree.y[i] - n.y)).toBeLessThan(0.1); } });
  it('bends 20 sampled connections as PoB does', () => {
    for (const s of sample.sampleArcs) {
      const a = tree.index.get(s.a)!, b = tree.index.get(s.b)!, e = tree.edges[tree.links[a].find(l => l.to === b)!.edge];
      expect(Math.hypot(e.arc!.cx - s.cx, e.arc!.cy - s.cy)).toBeLessThan(0.1); expect(Math.abs(e.arc!.r - s.r)).toBeLessThan(0.15); expect(Math.abs(Math.abs(e.arc!.sweep) - s.sweep)).toBeLessThan(0.005);
    }
  });
  it('uses the Witch versions of nodes', () => { const i = tree.index.get(51184)!; expect(tree.name(i)).toBe('Raw Destruction'); expect(tree.stats(i).join()).toMatch(/Minions/); });
});

describe('connectivity', () => {
  it('reaches nearly every bought node from the Witch start', () => {
    const seen = new Set([tree.start]), q = [tree.start];
    for (const n of q) for (const l of tree.links[n]) if (!seen.has(l.to) && !isAsc(tree.kind[l.to]) && tree.kind[l.to] !== Kind.ClassStart) { seen.add(l.to); q.push(l.to); }
    const all = [...tree.kind].filter((k, i) => !isAsc(k) && k !== Kind.ClassStart && !tree.anoint.has(i)).length;
    expect((seen.size - 1) / all).toBeGreaterThan(0.99);
  });
  it('finds the known shortest routes', () => { const len = (id: number): number => route(tree, [tree.start], tree.index.get(id)!)!.length; expect(len(51184)).toBe(5); expect(len(24655)).toBe(11); expect(len(14265)).toBe(19); });
  it('accepts the build and reports broken data', () => {
    expect(makePlan(tree, data).warnings).toEqual([]);
    const bad = stages.map((s, i) => (i ? s : { ...s, treeOrder: [...s.treeOrder.slice(3), 999999, s.treeOrder[4]] })), w = makePlan(tree, { stages: bad }).warnings.join('\n');
    expect(w).toMatch(/999999.*not on/); expect(w).toMatch(/does not touch/); expect(w).toMatch(/listed twice/);
  });
});

describe('levels', () => {
  it('spreads points over a stage', () => { expect(spread(8, 1, 9)).toEqual([2, 3, 4, 5, 6, 7, 8, 9]); expect(spread(2, 10, 19)).toEqual([14, 19]); expect(spread(0, 1, 9)).toEqual([]); expect(Math.max(...spread(27, 24, 40))).toBe(40); });
  it('hands out ascendancy points in pairs, at trial levels when known', () => { expect(trialLevels(4, 41, 60)).toEqual([46, 46, 56, 56]); expect(trialLevels(3, 10, 23, [22])).toEqual([22, 22, 22]); });
  it('matches the stage ends and never goes down', () => {
    const p = makePlan(tree, data); let sum = 0, asc = 0, last = 0;
    expect(pointsAt(p, 1)).toEqual({ passive: 0, ascendancy: 0 });
    for (const s of stages) { sum += s.treeOrder.length; asc += s.ascendancy.length; const have = pointsAt(p, s.to); expect(have.ascendancy).toBe(asc); expect(have.passive).toBeGreaterThanOrEqual(sum); }
    expect(pointsAt(p, 100).passive).toBe(sum);   // earned by the real rule, so a stage may run ahead of its plan but never behind it
    for (let l = 1; l <= 100; l++) { const n = pointsAt(p, l).passive; expect(n).toBeGreaterThanOrEqual(last); expect(n).toBeLessThanOrEqual(l - 1 + 24); last = n; }
    for (const s of p.steps) if (s.parent >= 0) expect(p.steps[s.parent].level).toBeLessThanOrEqual(s.level);
  });
  it('copes with empty data', () => { expect(makePlan(tree, { stages: stages.map(({ from, to }) => ({ from, to, treeOrder: [], ascendancy: [] })) })).toEqual({ steps: [], warnings: [] }); });
});

describe('the build', () => {
  const swaps = data.swaps ?? [], all = withSwaps(data, Object.fromEntries(swaps.map(s => [s.id, 1 as const])));
  for (const [name, d] of [['as written', data], ['with every swap on', all]] as const) it(`burns in order from the Witch start, ${name}`, () => {
    const { steps, warnings } = makePlan(tree, d); expect(warnings).toEqual([]);
    steps.forEach((s, i) => { const from = s.parent < 0 ? (s.asc ? tree.ascStart : tree.start) : steps[s.parent].node; expect(s.parent).toBeLessThan(i); if (s.asc !== -1) expect(tree.links[s.node].some(l => l.to === from && l.edge === s.edge)).toBe(true); });
    expect(steps.filter(s => !s.asc).map(s => tree.id[s.node])).toEqual(d.stages.flatMap(s => s.treeOrder));
    expect(steps.filter(s => s.asc > 0).map(s => tree.id[s.node])).toEqual(d.stages.flatMap(s => s.ascendancy));
  });
  it('gives each ascendancy pair at its trial', () => {
    const trials = data.rewards.filter(r => /ascendancy/i.test(r.reward + r.name)).map(r => r.level!).sort((a, b) => a - b);
    for (const d of [data, all]) { const p = makePlan(tree, d); trials.forEach((l, i) => { expect(pointsAt(p, l - 1).ascendancy).toBe(i * 2); expect(pointsAt(p, l).ascendancy).toBe(i * 2 + 2); }); }
  });
});

describe('look', () => {
  it('colours by stat text', () => {
    expect(classify(['Minions deal 20% increased Fire Damage'])).toBe('legion'); expect(classify(['12% increased Spell Damage'])).toBe('spell');
    expect(classify(['16% increased Spell Damage', 'Minions deal 16% increased Damage'])).toBe('both'); expect(classify(['+5 to any Attribute'])).toBe('plain');
  });
  it('keeps labels in the free area and off the burning thread', () => {
    const area = { x: 100, y: 50, w: 300, h: 400 }, hard = Array.from({ length: 101 }, (_, i) => [250, 50 + i * 4]).flat();
    const items: LabelIn[] = Array.from({ length: 12 }, (_, id) => ({ id, x: 250, y: 70 + id * 32, r: 4, w: 80, h: 18, slot: -1, shown: false }));
    const slots = placeLabels(items, [], [], area, 20, hard); expect(slots.filter(s => s >= 0).length).toBeGreaterThan(8);
    items.forEach((it, i) => { if (slots[i] < 0) return; const b = slotBox(it, slots[i]); expect(covers(b, hard, 0)).toBe(false); expect(b.x >= 100 && b.x + b.w <= 400 && b.y >= 50 && b.y + b.h <= 450).toBe(true); });
  });
  it('never overlaps labels', () => {
    let seed = 7; const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const items: LabelIn[] = Array.from({ length: 200 }, (_, id) => ({ id, x: rnd() * 800, y: rnd() * 600, r: 6, w: 60 + rnd() * 80, h: 18, slot: -1, shown: false }));
    const slots = placeLabels(items, [], [], { x: 0, y: 0, w: 800, h: 600 }, 200), on = items.flatMap((it, i) => (slots[i] < 0 ? [] : [slotBox(it, slots[i])]));
    expect(on.length).toBeGreaterThan(40);
    on.forEach((a, i) => on.slice(i + 1).forEach(b => expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false)));
  });
});
