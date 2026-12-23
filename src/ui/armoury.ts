/** Armoury: a paper doll on the left, one slot (or the judge) on the right, the witch between them. */
import type { GearSlot } from '../contracts/schema';
import type { App } from './app';
import { cls, fill, h, svg } from './dom';
import { icon, slotIcon } from './icons';
import { JudgeView } from './judge';
import { rate, shortMod } from './loot';
import { words } from './plan';
import { store } from './store';

const DOLL = '<path d="M100 8C84 14 77 32 80 52L70 66C48 72 40 84 36 108L22 168 34 176 52 132C54 190 40 262 24 330L60 338 100 344 140 338 176 330C160 262 146 190 148 132L166 176 178 168 164 108C160 84 152 72 130 66L120 52C123 32 116 14 100 8Z"/><path class="e" d="M100 20C90 26 87 38 90 52L100 62 110 52C113 38 110 26 100 20ZM76 74L100 90 124 74M100 90V334M64 128C84 140 116 140 136 128M60 134C82 147 118 147 140 134M84 150C80 220 66 280 58 334M116 150C120 220 134 280 142 334"/>';
/** Where each slot sits on the doll. Anything beyond these flows into the row below. */
const PLACE: [RegExp, string][] = [[/^staff|^wand|^weapon|main/, 'weapon'], [/sceptre|focus|shield|off/, 'off'], [/helm/, 'helmet'], [/amulet/, 'amulet'], [/body|chest/, 'body'], [/^ring/, 'ring'], [/glove/, 'gloves'], [/belt/, 'belt'], [/boot/, 'boots']];

export class Armoury {
  readonly el: HTMLElement; readonly judge: JudgeView;
  private doll = h('div', { class: 'doll', role: 'group', 'aria-label': 'Gear slots' });
  private detail = h('section', { class: 'detail plate', 'aria-label': 'Slot' });
  private slot = ''; private side: HTMLElement;
  constructor(private app: App) {
    this.slot = app.data.gear[0]?.id ?? '';
    this.judge = new JudgeView(app, s => { if (app.data.gear.some(g => g.id === s)) { this.slot = s; this.update(); } });
    this.side = h('div', { class: 'side' }, h('div', { class: 'seg', role: 'tablist' }, this.seg('slot', 'What to wear'), this.seg('judge', 'Judge loot')), this.detail, this.judge.el);
    this.el = h('main', { class: 'screen armoury', id: 'armoury' }, this.doll, this.side); this.show('slot');
  }
  private seg(m: string, name: string): HTMLElement { return h('button', { type: 'button', role: 'tab', 'data-m': m, on: { click: () => { this.show(m); if (m === 'judge') this.judge.box.focus({ preventScroll: true }); } } }, name); }
  show(m: string): void { this.side.dataset.mode = m; for (const b of this.side.querySelectorAll<HTMLElement>('[role=tab]')) b.setAttribute('aria-selected', String(b.dataset.m === m)); }
  update(): void {
    const { level } = store.state, want = this.app.plan.stage(level).gear.map(g => g.slot), saved = store.state.gear, used = new Set<string>(), kids: HTMLElement[] = [], extra: HTMLElement[] = [];
    // Wand or staff, sceptre or focus: the one this stage asks for takes the hand.
    const gear = [...this.app.data.gear].sort((a, b) => Number(want.includes(b.id)) - Number(want.includes(a.id)));
    for (const g of gear) {
      const spot = PLACE.find(([r]) => r.test(g.id))?.[1], keys = spot === 'ring' ? [`${g.id}#1`, `${g.id}#2`] : [g.id];
      keys.forEach((k, i) => {
        const it = saved[k], score = it ? rate(it.mods, g.id, this.app.data.loot, level).score : 0;
        const b = h('button', { class: `gslot ${g.id === this.slot ? 'on' : ''} ${it ? `worn w${Math.min(3, Math.floor(score / 25))}` : ''}`, type: 'button', 'aria-pressed': String(g.id === this.slot), title: g.name, 'aria-label': `${g.name}${it ? `, wearing ${it.name}, score ${score}` : ''}`, on: { click: () => { this.slot = g.id; this.show('slot'); this.update(); this.el.querySelector<HTMLElement>('.gslot.on')?.focus({ preventScroll: true }); } } }, slotIcon(g.id), it && h('b', null, String(score)));
        const at = spot === 'ring' ? `ring${i + 1}` : spot;
        if (at && !used.has(at)) { used.add(at); b.classList.add(`at-${at}`); kids.push(b); } else extra.push(b);
      });
    }
    fill(this.doll, svg(DOLL, '0 0 200 352', 'figure'), kids, extra.length > 0 && h('div', { class: 'more-slots' }, extra));
    const g = gear.find(x => x.id === this.slot); if (g) this.paint(g); else fill(this.detail, h('p', null, 'No gear data yet'));
  }
  private paint(g: GearSlot): void {
    const { level } = store.state, base = g.bases.filter(b => b.level <= level).sort((a, b) => b.level - a.level)[0], up = g.bases.filter(b => b.level > level && b !== base).sort((a, b) => a.level - b.level)[0];
    const aim = this.app.plan.stage(level).gear.find(x => x.slot === g.id)?.aim, tier = level < 45 ? ['early', 'mid', 'luxury'] : level < 80 ? ['mid', 'luxury', 'early'] : ['luxury', 'mid', 'early'];
    const af = [...g.affixes].sort((a, b) => b.weight - a.weight).map(a => ({ a, name: shortMod(a.text) })), top = Math.max(1, ...af.map(x => x.a.weight));
    let left = 34 - (aim ? words(aim) : 0); const show = af.filter(x => { const w = words(x.name) > 2 ? words(x.name) : 0; left -= w; return left >= 0; }).slice(0, 6);
    const pop = h('p', { class: 'why' });
    const chip = (ic: string, name: string, why = '', cl = ''): HTMLElement => { const b = why ? h('button', { class: `chip ${cl}`, type: 'button' }, icon(ic), h('span', null, name)) : h('span', { class: `chip ${cl}` }, icon(ic), h('span', null, name)); if (why) for (const ev of ['pointerenter', 'focus', 'click'] as const) b.addEventListener(ev, () => { pop.textContent = why; }); return b; };
    fill(this.detail, h('header', null, slotIcon(g.id), h('div', null, h('h2', null, g.name), base && h('p', { class: 'base' }, base.name), up && h('p', { class: 'then' }, h('b', null, String(up.level)), h('span', null, up.name)))),
      aim && h('p', { class: 'aim' }, aim),
      show.length ? h('ul', { class: 'affixes' }, show.map(({ a, name }) => h('li', { title: a.text.replace(/#/g, 'X') }, h('span', null, name), h('div', { class: 'gauge' }, h('i', { style: `width:${a.weight / top * 100}%` })), a.good && h('b', null, a.good)))) : h('p', { class: 'aim' }, 'Any of these bases will do'),
      (g.runes.length > 0 || g.uniques.length > 0) && h('div', { class: 'chips' }, g.runes.slice(0, 2).map(r => chip('gem_support', r)), [...g.uniques].sort((a, b) => tier.indexOf(a.tier) - tier.indexOf(b.tier)).slice(0, 2).map(u => chip('bonus', u.name, u.why, 'unique'))), pop);
    cls(this.detail, 'bare', !g.affixes.length);
  }
}
