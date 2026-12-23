import { expect, test } from 'vitest';
import { createArena } from '../arena';
import raw from '../data/build.json';
import type { BuildData } from '../contracts/schema';
import { liveCopy, patchSims } from './swaps';
import { Plan } from './plan';

const base = raw as unknown as BuildData, live = liveCopy(base), plan = new Plan(live), sim = createArena(live);
const hounds = (level: number, on: Record<string, 1>) => { patchSims(base, live, on, level); sim.start('free', plan.stage(level), 1); return sim.entities.filter(e => e.kind === 'hound').length; };
test('the hound swap puts three hounds in the arena, only once it is on and unlocked', () => {
  expect(hounds(90, {})).toBe(1); expect(hounds(90, { loyal_pack: 1 })).toBe(3); expect(hounds(70, { loyal_pack: 1 })).toBe(1); expect(hounds(90, {})).toBe(1);
  expect(base.skills.find(s => s.id === 'infernal_hound')?.sim.limit).toBe(1);
});
test('no left click skill from level 41, and every stage has its helpers', () => {
  for (const l of [41, 60, 80, 100]) expect(plan.bar(l).some(s => s.slot.key === 'LMB')).toBe(false);
  for (const s of base.stages) for (const g of s.legion ?? []) expect(plan.always(s.to).some(a => a.skill.id === g.skill && a.lit)).toBe(true);
});
test('ascendancy points arrive at the trials, never at the start of a stage', () => {
  const gains = Array.from({ length: 99 }, (_, i) => plan.change(i + 1, i + 2)).flatMap((c, i) => c?.ascendancy ? [[i + 2, c.ascendancy]] : []);
  expect(gains).toEqual([[22, 2], [38, 2], [65, 2], [82, 2]]);
});
