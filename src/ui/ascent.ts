/** Ascent: what to do right now on one side, how the build stands on the other. The fuse and bar sit below. */
import type { App } from './app';
import { cls, fill, h, type Kid } from './dom';
import type { ActionBar } from './bar';
import { icon, skillIcon, slotIcon } from './icons';
import { within, words, type Change } from './plan';
import { store } from './store';

export const tick = (text: string, on: boolean, flip: () => void, extra: Kid = null): HTMLElement =>
  h('button', { class: `tick ${on ? 'on' : ''}`, type: 'button', role: 'checkbox', 'aria-checked': String(on), on: { click: flip } }, h('i', { class: 'box' }, icon('check')), h('span', null, text), extra);

export class Ascent {
  readonly el: HTMLElement;
  private now = h('section', { class: 'now', 'aria-label': 'Do this now' });
  private state = h('section', { class: 'state', 'aria-label': 'How you stand' });
  private tabs = h('div', { class: 'mini-tabs seg', role: 'tablist' });
  private aim: string | null = null; private tab = 'now';
  constructor(private app: App, private bar: ActionBar) {
    for (const [id, name] of [['now', 'Do now'], ['state', 'Power']] as const) this.tabs.append(h('button', { type: 'button', role: 'tab', 'data-tab': id, on: { click: () => { this.tab = id; this.showTab(); } } }, name));
    this.el = h('main', { class: 'screen ascent', id: 'ascent' }, this.now, this.state, this.tabs); this.showTab();
  }
  private showTab(): void { this.el.dataset.tab = this.tab; for (const b of this.tabs.children) b.setAttribute('aria-selected', String((b as HTMLElement).dataset.tab === this.tab)); }
  update(): void {
    const { plan } = this.app, { level, done, bonus } = store.state, st = plan.stage(level), all = plan.todo(level, done);
    const open = all.filter(t => !t.done), shown = within(open.length ? open : all, t => t.text, 38 - words(st.mantra), 3), rest = open.length - shown.length, up = plan.nextUp(level);
    fill(this.now, h('p', { class: 'act-name' }, st.act), h('h1', null, st.title), h('p', { class: 'mantra' }, st.mantra),
      h('div', { class: 'todo' }, shown.map(t => tick(t.text, t.done, () => store.toggle('done', t.id))),
        h('div', { class: 'under' }, rest > 0 && h('span', { class: 'rest' }, `+${rest} more`), !open.length && all.length > 0 && h('span', { class: 'rest' }, 'All done'),
          st.watch.slice(0, 2).map(w => h('button', { class: 'watch', type: 'button', 'aria-label': `Danger: ${w}` }, icon('danger'), h('span', { class: 'pop plate' }, w))),
          up && h('button', { class: 'soon', type: 'button', 'aria-label': `Next, at level ${up.level}`, on: { click: () => this.app.setLevel(up.level) } }, h('span', null, 'At ', h('b', null, String(up.level))), up.items.slice(0, 2).map(m => { const s = plan.skill.get(m.id); return s ? skillIcon(s) : icon('flame'); })))));
    const next = plan.data.stages[plan.data.stages.indexOf(st) + 1], rows: [string, keyof typeof st.power, string][] = [['Packs', 'pack', 'you'], ['Boss', 'boss', 'you'], ['Minions', 'minions', 'legion'], ['Defence', 'defence', 'defence']];
    const gears = st.gear.slice(0, 10), sel = gears.find(g => g.slot === this.aim) ?? gears[0], due = plan.data.rewards.filter(r => r.must && (r.level ?? 1) <= level).length, miss = plan.missing(level, bonus).length;
    const line = h('p', { class: 'aim' }, sel?.aim ?? '');
    fill(this.state,
      h('button', { class: 'power', type: 'button', 'aria-label': `Power: ${rows.map(([n, k]) => `${n} ${st.power[k]}`).join(', ')}. ${(st.computed ?? []).map(c => `${c.label} ${c.value}`).join(', ')}` }, rows.map(([n, k, c]) => h('div', { class: `pw pw-${c}`, role: 'img', 'aria-label': `${n} ${st.power[k]} of 100` }, h('span', null, n), h('div', { class: 'gauge' }, h('i', { style: `width:${st.power[k]}%` }), next && next.power[k] > st.power[k] && h('u', { style: `left:${next.power[k]}%` })), h('b', null, String(st.power[k])))),
        !!st.computed?.length && h('span', { class: 'sums plate' }, st.computed.map(c => h('span', null, h('span', null, c.label), h('b', null, c.value))))),
      h('div', { class: 'phone-legion' }, this.bar.helpers(level)),
      gears.length > 0 && h('div', { class: 'aims' }, h('div', { class: 'aim-row', role: 'group', 'aria-label': 'Gear to look for' }, gears.map(g => {
        const nm = plan.data.gear.find(x => x.id === g.slot)?.name ?? g.slot, b = h('button', { type: 'button', class: g === sel ? 'on' : '', 'aria-label': `${nm}: ${g.aim}`, title: nm }, slotIcon(g.slot));
        const pick = () => { this.aim = g.slot; line.textContent = g.aim; for (const o of b.parentElement!.children) cls(o, 'on', o === b); };
        for (const ev of ['pointerenter', 'focus', 'click'] as const) b.addEventListener(ev, pick);
        return b;
      })), line),
      due > 0 && h('button', { class: `bonus-btn ${miss ? 'hot' : ''}`, type: 'button', 'aria-label': `Permanent bonuses: ${miss} of ${due} missing by level ${level}`, on: { click: () => this.app.open('bonuses') } }, icon('bonus'), miss ? h('span', null, h('b', null, String(miss)), ` of ${due} bonuses missing`) : h('span', null, 'No bonuses missing')));
  }
}

/** The milestone moment: exactly what changed, once, then out of the way. */
export class Moment {
  readonly el = h('div', { class: 'moment', role: 'status', 'aria-live': 'polite' });
  private t = 0;
  constructor(private plan: App['plan']) { this.el.addEventListener('click', () => this.clear()); }
  show(c: Change): void {
    const items: HTMLElement[] = [], put = (ic: Element, text: string, k = '') => items.push(h('li', { class: k }, ic, h('span', null, text)));
    for (const s of c.skills) put(skillIcon(s), s.name, s.heat === 'legion' ? 'legion' : '');
    if (c.ascendancy) put(icon('ascendancy'), `+${c.ascendancy} ascendancy`);
    if (c.spirit > 0) put(icon('gem_spirit', 'h-spirit'), `+${c.spirit} Spirit`);
    for (const name of new Set(c.gems.map(g => g.support.name))) put(icon('gem_support', 'h-support'), name);
    for (const b of c.bonuses) if (!c.ascendancy || !/ascendancy/i.test(b.reward)) put(icon('bonus', 'h-support'), b.reward);
    for (const l of c.lost) put(skillIcon(l), `${l.name} out`, 'gone');
    const magus = c.skills.findIndex(s => this.plan.always(c.to).some(a => a.inside && a.skill === s));
    if (magus >= 0) items.splice(Math.min(magus + 1, 4), 0, h('li', { class: 'stay' }, icon('danger'), h('span', null, 'Magus gem stays level 1')));
    const max = 5, more = items.length - max;
    fill(this.el, h('p', { class: 'm-level' }, c.stage ? c.stage.act : ['Level ', h('b', null, String(c.to))]), h('h2', null, c.stage ? c.stage.title : this.plan.stage(c.to).title), h('ul', null, items.slice(0, max), more > 0 && h('li', { class: 'gone' }, `+${more}`)));
    this.el.classList.remove('on'); void this.el.offsetWidth; cls(this.el, 'on', true);
    clearTimeout(this.t); this.t = window.setTimeout(() => this.clear(), 3200);
  }
  clear(): void { clearTimeout(this.t); cls(this.el, 'on', false); }
}
