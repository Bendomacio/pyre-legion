/** Chrome around the passive tree: find a node, path or whole tree, points spent. */
import type { PassiveTree } from '../contracts/app';
import type { App } from './app';
import { cls, fill, h, setText } from './dom';
import { icon } from './icons';
import { spentAt } from '../tree/plan';
import { loadTree } from './modules';
import { store } from './store';
import type { Swap } from '../contracts/schema';
import { swapsOf, withSwaps } from './swaps';
import { skillIcon } from './icons';

export class TreeScreen {
  readonly el: HTMLElement;
  private host = h('div', { class: 'tree-host' }); private tree: PassiveTree | null = null; private busy: Promise<void> | null = null;
  private find = h('input', { type: 'search', placeholder: 'Find a passive', 'aria-label': 'Find a passive', spellcheck: 'false', autocomplete: 'off', maxlength: 40 }); private hits = h('span', { class: 'hits', role: 'status', 'aria-live': 'polite' });
  private view = h('div', { class: 'seg', role: 'group', 'aria-label': 'View' }); private points = h('div', { class: 'points' }); private t = 0; private room = { left: 0, right: 0, top: 0, bottom: 0 };
  constructor(private app: App) {
    for (const [v, n] of [['path', 'Our path'], ['all', 'Whole tree']] as const) this.view.append(h('button', { type: 'button', 'data-v': v, 'aria-pressed': String(v === 'path'), on: { click: () => this.focus(v) } }, n));
    this.find.addEventListener('input', () => { clearTimeout(this.t); this.t = window.setTimeout(() => { const q = this.find.value.trim(), n = this.tree?.search(q) ?? 0; setText(this.hits, !q ? '' : n ? `${n} found` : 'No match'); }, 140); });
    this.find.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { this.find.value = ''; this.tree?.search(''); setText(this.hits, ''); this.find.blur(); } });
    this.el = h('main', { class: 'screen tree', id: 'tree' }, this.host, h('div', { class: 'tree-tools' }, h('label', { class: 'search' }, icon('search'), this.find, this.hits), this.view), this.points, h('div', { class: 'swaps', role: 'group', 'aria-label': 'Ascendancy swaps' }, swapsOf(app.data).map(s => this.swap(s))));
  }
  private focus(v: 'path' | 'all'): void { for (const b of this.view.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.v === v)); this.tree?.focus(v); }
  async enter(): Promise<void> {
    this.busy ??= (async () => {
      const t = await loadTree(); if (!t) { this.fail(); return; }
      try { await t.mount(this.host, withSwaps(this.app.data, store.state.swap)); this.tree = t; this.setInsets(this.room); t.setLevel(store.state.level, false); t.focus('path'); } catch (e) { console.warn('tree', e); this.fail(); }
    })();
    await this.busy; this.tree?.setActive(!this.el.hidden); this.update();
  }
  /** One question, one tap. What it trades shows on hover or once it is on. */
  private swap(s: Swap): HTMLElement {
    const skill = this.app.plan.skill.get(s.icon), b = h('button', { class: 'swap', type: 'button', 'aria-pressed': String(!!store.state.swap[s.id]), 'aria-label': `${s.ask} From level ${s.from}. ${s.gains}. Costs ${s.loses.toLowerCase()}`, 'data-from': s.from }, skill ? skillIcon(skill) : icon('tree'), h('span', null, h('b', null, s.ask, h('em', null, `At ${s.from}`)), h('small', null, s.gains, h('s', null, s.loses))));
    b.addEventListener('click', () => { store.toggle('swap', s.id); b.setAttribute('aria-pressed', String(!!store.state.swap[s.id])); void this.redo(); }); return b;
  }
  /** The tree reads its path once, so a swap grows a fresh one. */
  private async redo(): Promise<void> { await this.busy; const old = this.tree; this.tree = null; this.busy = null; old?.dispose(); fill(this.host); await this.enter(); }
  private fail(): void { fill(this.host, h('p', { class: 'lost' }, icon('danger'), 'The tree needs WebGL 2 to draw.')); }
  setInsets(px: { left: number; right: number; top: number; bottom: number }): void { this.room = px; try { this.tree?.setInsets(px); } catch { /* older tree build */ } }
  leave(): void { this.tree?.setActive(false); }
  pause(on: boolean): void { this.tree?.setActive(!on && !this.el.hidden); }
  update(): void {
    for (const b of this.el.querySelectorAll<HTMLElement>('.swap')) cls(b, 'early', store.state.level < Number(b.dataset.from));
    const { passive: n, ascendancy: asc } = spentAt(withSwaps(this.app.data, store.state.swap), store.state.level);
    fill(this.points, h('div', null, h('b', null, String(n)), h('span', null, 'Passives')), h('div', { class: 'asc' }, h('b', null, String(asc)), h('span', null, 'Ascendancy'))); this.tree?.setLevel(store.state.level, true);
  }
}
