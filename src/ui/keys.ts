/** Skill keys as the player has them. The guide's own key names stay the reference; this maps them to real buttons. */
import { h, type Kid } from './dom';
import { icon } from './icons';
import { store } from './store';

export const DODGE = 'DODGE', MOVE = 'MOVE';
const ALT: Record<string, string> = { LMB: 'Mouse0', RMB: 'Mouse2', MMB: 'Mouse1', SPACE: 'Space', SHIFT: 'ShiftLeft', CTRL: 'ControlLeft' };
const norm = (key: string): string => ALT[key.toUpperCase()] ?? (/^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : key);
const WASD = ['KeyW', 'KeyA', 'KeyS', 'KeyD'], SPARE = ['Mouse2', 'KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyT', 'KeyV', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'];
let all: string[] = [], now: Set<string> | null = null, cache: Map<string, string> | null = null;
export function setSkillKeys(keys: string[]): void { all = [...new Set(keys)]; cache = null; }
/** The keys this stage really uses. A key whose skill has retired goes back to walking. */
export function setLiveKeys(keys: string[]): void { now = new Set(keys); cache = null; }
store.on((_, c) => { if (c.has('keys') || c.has('move')) cache = null; });

/** data key -> physical code. WASD movement pushes clashing skills to the nearest free button. */
export function bindings(): Map<string, string> {
  if (cache) return cache;
  const m = new Map<string, string>(), own = store.state.keys, wasd = store.state.move === 'wasd', used = new Set<string>(wasd ? WASD : []);
  const want = [...all, DODGE], put = (k: string, c: string) => { m.set(k, c); used.add(c); };
  for (const k of want) if (own[k] && !used.has(own[k]!)) put(k, own[k]!);
  for (const k of want) if (!m.has(k)) { const c = k === DODGE ? 'Space' : norm(k); if (!used.has(c)) put(k, c); }
  for (const k of want) if (!m.has(k)) put(k, SPARE.find(c => !used.has(c)) ?? 'Digit0');
  const busy = new Set([...m].filter(([k]) => k === DODGE || !now || now.has(k)).map(([, c]) => c));
  if (!wasd) m.set(MOVE, own[MOVE] && !busy.has(own[MOVE]!) ? own[MOVE]! : ['Mouse0', 'Mouse2'].find(c => !busy.has(c)) ?? 'Mouse1');
  return cache = m;
}
export const actionFor = (code: string): string | null => { for (const [k, c] of bindings()) if (c === code && (k === DODGE || k === MOVE || !now || now.has(k))) return k; return null; };
export function codeName(c: string): string {
  return c.replace(/^Key|^Digit|^Arrow/, '').replace(/(Left|Right)$/, '').replace('Control', 'Ctrl').replace('Mouse0', 'Left click').replace('Mouse1', 'Middle').replace('Mouse2', 'Right click');
}
export const keyName = (k: string): string => codeName(bindings().get(k) ?? norm(k));
export function keycap(k: string, extra = ''): HTMLElement {
  const c = bindings().get(k) ?? norm(k);
  const face: Kid = c === 'Mouse0' ? icon('lmb') : c === 'Mouse2' ? icon('rmb') : codeName(c);
  return h('kbd', { class: `key ${typeof face === 'string' && face.length > 2 ? 'wide' : ''} ${extra}`, 'aria-label': codeName(c) }, face);
}
