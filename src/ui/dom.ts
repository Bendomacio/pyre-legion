/** Tiny DOM helper. Strings always become text nodes, so pasted or data text can never turn into markup. */
export type Kid = Node | string | number | null | undefined | false | Kid[];
type Handlers = { [K in keyof HTMLElementEventMap]?: (e: HTMLElementEventMap[K]) => void };
export interface Props { class?: string; on?: Handlers; style?: string; [attr: string]: unknown }

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'on') { for (const [n, fn] of Object.entries(v as Handlers)) el.addEventListener(n, fn as EventListener); }
    else if (k === 'class') el.className = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  add(el, kids);
  return el;
}
export function add(el: Element, kids: Kid[]): void {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    if (Array.isArray(k)) add(el, k);
    else el.append(k instanceof Node ? k : String(k));
  }
}
export function fill(el: Element, ...kids: Kid[]): void { el.replaceChildren(); add(el, kids); }

/** Only for our own hand-drawn icon strings. */
export function svg(markup: string, viewBox = '0 0 48 48', cls = 'ic'): SVGSVGElement {
  const t = document.createElement('template');
  t.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" class="${cls}" aria-hidden="true" focusable="false">${markup}</svg>`;
  return t.content.firstElementChild as SVGSVGElement;
}
export function setText(el: Element, s: string): void { if (el.textContent !== s) el.textContent = s; }
export function cls(el: Element, name: string, on: boolean): void { if (el.classList.contains(name) !== on) el.classList.toggle(name, on); }
export const clamp = (v: number, a: number, b: number): number => v < a ? a : v > b ? b : v;
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const isTyping = (t: EventTarget | null): boolean => t instanceof HTMLInputElement ? !['checkbox', 'range', 'radio'].includes(t.type)
  : t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;

/** Copy that still works on file:// and in sandboxed frames. Resolves false when the browser refuses. */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through to the old way */ }
  const ta = h('textarea', { style: 'position:fixed;opacity:0;top:0', readonly: true, 'aria-hidden': 'true' });
  ta.value = text;
  const host = document.querySelector('dialog[open]') ?? document.body;
  const back = document.activeElement as HTMLElement | null;
  host.append(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove(); back?.focus?.();
  return ok;
}
