/** Finds the other modules at build time. Each one may be missing or fail; the guide must still open. */
import type { ArenaSim, Audio, PassiveTree, World } from '../contracts/app';
import type { BuildData } from '../contracts/schema';

type AnyFn = (...a: unknown[]) => unknown;
type Mod = Record<string, unknown>;
const mods = import.meta.glob<Mod>(['../world/index.ts', '../arena/index.ts', '../tree/index.ts', '../audio/index.ts']);
const load = async (name: string): Promise<Mod | null> => {
  const f = mods[`../${name}/index.ts`]; if (!f) return null;
  try { return await f(); } catch (e) { console.warn(`${name} module did not load`, e); return null; }
};
const make = async <T>(name: string, fn: string, ...args: unknown[]): Promise<T | null> => {
  const m = await load(name), f = m?.[fn]; if (typeof f !== 'function') return null;
  try { return (f as AnyFn)(...args) as T; } catch (e) { console.warn(`${name} module did not start`, e); return null; }
};
export const loadWorld = (): Promise<World | null> => make<World>('world', 'createWorld');
export const loadArena = (d: BuildData): Promise<ArenaSim | null> => make<ArenaSim>('arena', 'createArena', d);
export const loadTree = (): Promise<PassiveTree | null> => make<PassiveTree>('tree', 'createTree');
export const loadAudio = (): Promise<Audio | null> => make<Audio>('audio', 'createAudio');
export function webgl(): boolean {
  try { const g = document.createElement('canvas').getContext('webgl2'); const ok = !!g; g?.getExtension('WEBGL_lose_context')?.loseContext(); return ok; } catch { return false; }
}
