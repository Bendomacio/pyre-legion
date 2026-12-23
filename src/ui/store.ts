/** Everything the player changes, saved as pyre.* and guarded for sandboxes that forbid storage. */
import type { Quality, StationId } from '../contracts/app';

export interface SavedItem { name: string; base: string; score: number; mods: string[]; at: number }
export interface Saved {
  level: number; station: Exclude<StationId, 'altar'>; companion: boolean; seen: boolean;
  done: Record<string, 1>; bonus: Record<string, 1>; swap: Record<string, 1>; gear: Record<string, SavedItem>;
  quality: Quality | 'auto'; volume: number; muted: boolean; motion: 'auto' | 'less' | 'full';
  move: 'mouse' | 'wasd'; keys: Record<string, string>;
}
const DEFAULTS: Saved = { level: 1, station: 'ascent', companion: false, seen: false, done: {}, bonus: {}, swap: {}, gear: {},
  quality: 'auto', volume: 0.7, muted: false, motion: 'auto', move: 'wasd', keys: {} };
const KEY = 'pyre.save';

function read(): Partial<Saved> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v as Partial<Saved> : {};
  } catch { return {}; }
}
/** A damaged or older save must never stop the guide from opening, so every field is checked. */
function sane(p: Partial<Saved>): Saved {
  const s: Saved = { ...structuredClone(DEFAULTS) };
  const obj = <T>(v: unknown): Record<string, T> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, T> : {};
  if (Number.isFinite(p.level)) s.level = Math.min(100, Math.max(1, Math.round(p.level as number)));
  if (['ascent', 'arena', 'tree', 'armoury'].includes(p.station as string)) s.station = p.station as Saved['station'];
  s.companion = p.companion === true; s.seen = p.seen === true; s.muted = p.muted === true;
  s.done = obj(p.done); s.bonus = obj(p.bonus); s.swap = obj(p.swap); s.keys = obj(p.keys);
  for (const [k, v] of Object.entries(obj<SavedItem>(p.gear)))
    if (v && typeof v.name === 'string' && Number.isFinite(v.score) && Array.isArray(v.mods)) s.gear[k] = v;
  if (['auto', 'showpiece', 'balanced', 'companion'].includes(p.quality as string)) s.quality = p.quality as Saved['quality'];
  if (Number.isFinite(p.volume)) s.volume = Math.min(1, Math.max(0, p.volume as number));
  if (['auto', 'less', 'full'].includes(p.motion as string)) s.motion = p.motion as Saved['motion'];
  if (p.move === 'mouse' || p.move === 'wasd') s.move = p.move;
  return s;
}

type Fn = (s: Readonly<Saved>, changed: ReadonlySet<keyof Saved>) => void;
class Store {
  state: Saved = sane(read());
  private subs = new Set<Fn>();
  private timer = 0;
  canSave = true;
  /** Set when a shared link shows a level that is not the player's own. Theirs stays saved until they move the fuse. */
  own: number | null = null;
  set(patch: Partial<Saved>): void {
    const changed = new Set<keyof Saved>();
    for (const k of Object.keys(patch) as (keyof Saved)[]) if (this.state[k] !== patch[k]) changed.add(k);
    if (!changed.size) return;
    this.state = { ...this.state, ...patch };
    for (const f of [...this.subs]) f(this.state, changed);
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.flush(), 200);
  }
  flush(): void { try { localStorage.setItem(KEY, JSON.stringify(this.own === null ? this.state : { ...this.state, level: this.own })); this.canSave = true; } catch { this.canSave = false; } }
  toggle(map: 'done' | 'bonus' | 'swap', id: string): void {
    const m = { ...this.state[map] };
    if (m[id]) delete m[id]; else m[id] = 1;
    this.set({ [map]: m });
  }
  on(f: Fn): () => void { this.subs.add(f); return () => this.subs.delete(f); }
  reset(): void { this.own = null; this.set({ level: 1, done: {}, bonus: {}, swap: {}, gear: {} }); this.flush(); }
}
export const store = new Store();
// The guards let the pure parts be tested without a browser.
if (typeof document !== 'undefined') addEventListener('pagehide', () => store.flush());

const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
export const lessMotion = (): boolean => store.state.motion === 'less' || (store.state.motion === 'auto' && !!mq?.matches);
export const onMotion = (f: () => void): void => { mq?.addEventListener('change', f); store.on((_, c) => { if (c.has('motion')) f(); }); };
/** Checklist lines are remembered by their words, so re-ordering or editing the guide never ticks the wrong line. */
export function lineId(stage: string, text: string): string {
  let n = 5381; for (let i = 0; i < text.length; i++) n = (n * 33 ^ text.charCodeAt(i)) >>> 0;
  return `${stage}.${n.toString(36)}`;
}
