/** Offered ascendancy swaps: one tap trades one step for another, everywhere the build is read. Nothing here if the data offers none. */
import type { BuildData, Swap } from '../contracts/schema';
export const swapsOf = (d: BuildData): Swap[] => d.swaps ?? [];
/** The same build with the chosen swaps applied to the tree path. New nodes go where the old ones were. */
export function withSwaps(d: BuildData, on: Record<string, 1>): BuildData {
  const live = swapsOf(d).filter(s => on[s.id]); if (!live.length) return d;
  return { ...d, stages: d.stages.map(st => { let asc = st.ascendancy; for (const s of live) if (asc.some(n => s.drop.includes(n))) { const i = asc.findIndex(n => s.drop.includes(n)); asc = asc.filter(n => !s.drop.includes(n)); asc = [...asc.slice(0, i), ...s.take, ...asc.slice(i)]; } return asc === st.ascendancy ? st : { ...st, ascendancy: asc }; }) };
}
/** A copy of the build whose skill numbers may change while the page runs. The world and the arena read it at every stage change. */
export const liveCopy = (d: BuildData): BuildData => ({ ...d, skills: d.skills.map(s => ({ ...s, sim: { ...s.sim } })) });
/** Puts the numbers of every active swap into the live copy, or takes them out again. True when something changed. */
export function patchSims(base: BuildData, live: BuildData, on: Record<string, 1>, level: number): boolean {
  const act = swapsOf(base).filter(s => on[s.id] && s.sim && level >= s.from); let hit = false;
  base.skills.forEach((b, i) => { const s = live.skills[i]; if (!s) return; const sim = Object.assign({ ...b.sim }, ...act.map(a => a.sim![b.id] ?? {})) as typeof b.sim; if (JSON.stringify(sim) !== JSON.stringify(s.sim)) { s.sim = sim; hit = true; } });
  return hit;
}
