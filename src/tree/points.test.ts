import { expect, test } from 'vitest';
import raw from '../data/build.json';
import type { BuildData } from '../contracts/schema';
import { spentAt } from './plan';
const data = raw as unknown as BuildData;
test('points follow the real rule: one per level, quest points when earned, capped at the route', () => {
  expect(spentAt(data, 1).passive).toBe(0); expect(spentAt(data, 9).passive).toBe(8); expect(spentAt(data, 10).passive).toBe(11);
  expect(spentAt(data, 79).passive).toBe(102); expect(spentAt(data, 95).passive).toBe(118); expect(spentAt(data, 100).passive).toBe(118);
});
test('ascendancy points arrive with the trials', () => { expect([21, 22, 37, 38, 64, 65, 81, 82].map(l => spentAt(data, l).ascendancy)).toEqual([0, 2, 2, 4, 4, 6, 6, 8]); });
