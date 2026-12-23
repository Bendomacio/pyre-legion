/** The Loot Judge view: paste box, molten gauge, verdict, lit lines. Used in the Armoury and in companion mode. */
import type { App } from './app';
import { cls, fill, h, setText } from './dom';
import { icon, slotIcon } from './icons';
import { judge, looksLikeItem, parseItem, shortMod, toSaved, type Judgement, type Verdict } from './loot';
import { sound } from './sound';
import { store } from './store';

const VERDICT: Record<Verdict, string> = { vendor: 'Vendor it', keep: 'Keep it', upgrade: 'Upgrade', wear: 'Wear it now' };
const ARC = 'M14 92A78 78 0 0 1 170 92', NS = 'http://www.w3.org/2000/svg';
export class JudgeView {
  readonly el = h('section', { class: 'judge', 'aria-label': 'Loot judge' });
  readonly box = h('textarea', { class: 'paste', rows: 2, spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Paste item text here', placeholder: 'Paste item here' });
  private out = h('div', { class: 'verdict', 'aria-live': 'polite' });
  current: Judgement | null = null;
  constructor(private app: App, private onSlot?: (slot: string) => void) {
    this.box.addEventListener('input', () => this.run(this.box.value));
    this.el.append(this.box, this.out); this.clear();
  }
  clear(): void { this.current = null; this.box.value = ''; cls(this.el, 'has', false); fill(this.out, h('div', { class: 'judge-empty' }, icon('hammer'), h('p', null, 'Hover loot in game, Ctrl+C, then paste.'))); }
  run(text: string): void {
    if (!text.trim()) { this.clear(); return; }
    const p = parseItem(text);
    if (!p.ok) { this.current = null; cls(this.el, 'has', false); fill(this.out, h('div', { class: 'judge-empty bad', role: 'alert' }, icon('danger'), h('p', null, looksLikeItem(text) ? p.error : 'That is not a copied item. Try Ctrl+C again.'))); return; }
    this.box.value = '';
    const { data } = this.app, j = judge(p.item, data.loot, data.gear, store.state.gear, store.state.level);
    if (j.slot) this.onSlot?.(j.slot);
    this.current = j; this.draw(j);
  }
  private gauge(j: Judgement): SVGSVGElement {
    const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 184 100'); s.setAttribute('class', 'arc'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', `Score ${j.score} of 100`);
    for (const c of ['arc-bed', 'arc-fill']) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', ARC); p.setAttribute('class', c); p.setAttribute('pathLength', '100'); p.style.setProperty('--v', String(j.score)); s.append(p); }
    if (j.saved) { const a = Math.PI * (1 - j.saved.score / 100), l = document.createElementNS(NS, 'path'), pt = (r: number) => `${92 + Math.cos(a) * r} ${92 - Math.sin(a) * r}`; l.setAttribute('d', `M${pt(64)}L${pt(91)}`); l.setAttribute('class', 'arc-saved'); s.append(l); }
    return s;
  }
  private draw(j: Judgement): void {
    cls(this.el, 'has', true); sound.sfx(j.verdict === 'wear' || j.verdict === 'upgrade' ? 'ui_good' : 'ui_bad'); const best = new Map(j.matches.map(m => [m.line, m]));
    const lines = j.item.lines.map((l, i) => { const m = best.get(i); return h('li', { class: m ? `f${m.factor >= 1 ? 4 : m.factor >= 0.8 ? 3 : m.factor >= 0.6 ? 2 : 1}` : 'dud', title: m?.label }, h('span', null, l.text), m && icon('flame')); });
    const save = h('button', { class: 'btn', type: 'button', on: { click: () => { store.set({ gear: { ...store.state.gear, [j.savedKey]: toSaved(j) } }); setText(save, 'Saved'); save.disabled = true; } } }, 'Wearing it');
    fill(this.out, h('div', { class: `ruling v-${j.verdict}` }, this.gauge(j), h('b', { class: 'score' }, String(j.score)), h('h2', null, VERDICT[j.verdict]), h('p', null, j.why)),
      h('header', { class: `item r-${j.item.rarity.replace(/[^a-z]/g, '')}` }, j.slot ? slotIcon(j.slot) : icon('danger'), h('div', null, h('b', null, j.item.name), j.item.base !== j.item.name && h('span', null, j.item.base))),
      lines.length > 0 && h('ul', { class: 'lines' }, lines),
      j.missing.length > 0 && !j.item.unidentified && h('div', { class: 'missing' }, h('span', null, 'Missing'), j.missing.map(m => h('em', null, shortMod(m)))),
      j.saved && h('div', { class: 'versus' }, h('span', null, 'Wearing'), h('b', null, j.saved.name), h('em', null, String(j.saved.score))),
      h('div', { class: 'judge-acts' }, j.slot && !j.item.unidentified && save, h('button', { class: 'btn quiet', type: 'button', on: { click: () => { this.clear(); this.box.focus(); } } }, 'Next item')));
  }
}
