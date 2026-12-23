/** The forged action bar: keys, sockets, always-on legion, Spirit, and what is coming next. Shared by Ascent and Arena. */
import type { ArenaHud } from '../contracts/app';
import type { Skill, Support } from '../contracts/schema';
import type { App } from './app';
import { add, cls, fill, h, setText } from './dom';
import { icon, skillIcon } from './icons';
import { keycap } from './keys';
import { sound } from './sound';
import type { AllyView, SlotView } from './plan';

export class SkillCard {
  readonly el = h('div', { class: 'card plate', role: 'tooltip', id: 'skill-card' });
  private hide = 0; private pinned = false; private cur: string | null = null;
  constructor(private app: App) {
    this.el.addEventListener('pointerenter', () => clearTimeout(this.hide));
    this.el.addEventListener('pointerleave', () => this.close());
    addEventListener('pointerdown', e => { if (this.cur && !(e.target as Element).closest?.('.card,.slot,.ally')) this.close(true); });
  }
  get open(): boolean { return this.cur !== null; }
  show(anchor: Element, skill: Skill, view: SlotView | AllyView | null, note: string | null, pin = false): void {
    clearTimeout(this.hide); if (this.cur !== skill.id) sound.sfx(skill.id, { power: 0.4 }); this.pinned = pin; this.cur = skill.id;
    const line = h('p', { class: 'card-use' }, note ?? skill.use), rest = () => setText(line, note ?? skill.use);
    const inside = view && 'inside' in view ? view.inside : null;
    const soon = view?.supports.filter(s => !s.lit).sort((a, b) => a.support.charLevel - b.support.charLevel)[0];
    const gems = view?.supports.map(s => { const why = () => this.why(line, s.support, s.lit); return h('button', { class: `gem ${s.lit ? '' : s.support.id === soon?.support.id ? 'soon-gem' : 'cold'}`, type: 'button', 'aria-label': `${s.support.name}. ${s.support.why}`, on: { pointerenter: why, focus: why, click: why, pointerleave: rest } }, h('i', { class: 'pipgem' }), h('span', null, s.support.name), !s.lit && h('em', null, String(s.support.charLevel))); });
    fill(this.el, h('header', null, skillIcon(skill), h('div', null, h('h3', null, skill.name), h('p', { class: 'card-hook' }, skill.hook))), line,
      skill.numbers.length > 0 && h('dl', { class: 'nums' }, skill.numbers.slice(0, 4).map(n => h('div', null, h('dt', null, n.label), h('dd', null, n.value)))),
      inside && h('div', { class: 'lock' }, skillIcon(inside), h('p', null, h('b', null, `Level 1 ${inside.name}`), h('strong', null, 'Never upgrade it'))),
      gems && gems.length > 0 && h('div', { class: 'gems' }, gems));
    cls(this.el, 'legion', skill.heat === 'legion'); cls(this.el, 'on', true);
    const a = anchor.getBoundingClientRect(), w = this.el.offsetWidth, ht = this.el.offsetHeight;
    this.el.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, a.left + a.width / 2 - w / 2))}px`; this.el.style.top = `${Math.max(8, a.top - ht - 12)}px`;
    this.app.showSkill(skill.id);
  }
  private why(line: HTMLElement, s: Support, lit: boolean): void { fill(line, h('b', null, lit ? s.name : `Drops from level ${s.charLevel}.`), ` ${s.why}`); }
  close(now = false): void {
    clearTimeout(this.hide); if (this.pinned && !now) return;
    this.hide = window.setTimeout(() => { this.cur = null; this.pinned = false; cls(this.el, 'on', false); this.app.showSkill(null); }, now ? 0 : 180);
  }
}

/** A helper that fights without a key, with how many there are or the warning not to level its gem. */
export function allyButton(a: AllyView, fresh = false): HTMLButtonElement {
  const b = h('button', { class: `ally heat-${a.skill.heat} ${a.lit ? '' : 'cold'} ${fresh ? 'fresh' : ''}`, type: 'button', 'aria-label': `${a.skill.name}. ${a.skill.hook}` }, skillIcon(a.skill), !a.lit ? h('em', null, String(a.at)) : a.inside ? h('i', { class: 'tag stay' }, 'Lv 1') : a.count > 1 && h('i', { class: 'tag' }, `x${a.count}`));
  if (a.inside) b.setAttribute('aria-label', `${a.skill.name}. Its ${a.inside.name} gem stays level 1. Never upgrade it`); else if (a.count > 1) b.setAttribute('aria-label', `${a.count} ${a.skill.name}s. ${a.skill.hook}`);
  return b;
}
interface SlotRef { view: SlotView; el: HTMLButtonElement; cd: HTMLElement; num: HTMLElement; last: number }
export class ActionBar {
  readonly el = h('div', { class: 'bar' });
  private row = h('div', { class: 'slots', role: 'group', 'aria-label': 'Skills' });
  private legion = h('div', { class: 'cohort', role: 'group', 'aria-label': 'Always on' });
  private nextBtn = h('button', { class: 'next plate', type: 'button' });
  private slots: SlotRef[] = []; private sig = '';
  /** Set in the arena: slots then cast instead of opening their card. */
  onPress: ((key: string, down: boolean) => void) | null = null;
  constructor(private app: App, private card: SkillCard) { this.el.append(h('div', { class: 'wing left' }, this.nextBtn), h('div', { class: 'rail' }, this.row), h('div', { class: 'wing right' }, this.legion)); }
  redraw(): void { this.sig = ''; }

  update(level: number, fresh: Set<string> = new Set()): void {
    const { plan } = this.app, bar = plan.bar(level), ally = plan.always(level), st = plan.stage(level), up = plan.nextUp(level);
    const sig = JSON.stringify([st.id, bar.map(b => [b.skill.id, b.lit, b.supports.map(s => s.lit)]), ally.map(a => [a.skill.id, a.lit, a.count, a.supports.map(s => s.lit)]), up?.level, [...fresh]]);
    if (sig === this.sig) return; this.sig = sig;
    // One support across the whole bar is the next to get; it burns white, later ones stay hollow.
    const soon = bar.filter(v => v.lit).flatMap(v => v.supports.filter(s => !s.lit)).sort((a, b) => a.support.charLevel - b.support.charLevel)[0];
    this.row.style.setProperty('--n', String(bar.length));
    this.slots = bar.map(view => {
      const cd = h('i', { class: 'cd' }), num = h('b', { class: 'cdn' });
      const el = h('button', { class: `slot heat-${view.skill.heat} ${view.lit ? '' : 'cold'} ${fresh.has(view.skill.id) ? 'fresh' : ''}`, type: 'button', 'aria-label': view.lit ? `${view.skill.name}. ${view.skill.hook}` : `${view.skill.name}, from level ${view.at}` },
        h('span', { class: 'face' }, skillIcon(view.skill), cd, num, !view.lit && h('em', null, String(view.at))), keycap(view.slot.key),
        h('span', { class: 'sockets', 'aria-hidden': 'true', style: `--m:${Math.max(3, view.supports.length)}` }, view.supports.map(s => h('i', { class: `pipgem ${s.lit && view.lit ? '' : s === soon ? 'soon-gem' : 'cold'}` }))));
      this.hook(el, view.skill, view);
      el.addEventListener('pointerdown', e => {
        if (!this.onPress) return; e.preventDefault(); this.onPress(view.slot.key, true);
        const off = () => { this.onPress?.(view.slot.key, false); removeEventListener('pointerup', off); removeEventListener('pointercancel', off); };
        addEventListener('pointerup', off); addEventListener('pointercancel', off);
      });
      return { view, el, cd, num, last: -1 };
    });
    fill(this.row, this.slots.map(s => s.el));
    const used = st.spirit.used.reduce((a, u) => a + u.cost, 0), total = Math.max(st.spirit.total, used);
    fill(this.legion);
    if (ally.length) add(this.legion, [h('div', { class: 'allies' }, ally.map(a => {
      const b = allyButton(a, fresh.has(a.skill.id));
      this.hook(b, a.skill, a); return b;
    }))]);
    if (total > 0) add(this.legion, [h('div', { class: 'spirit', role: 'img', 'aria-label': `Spirit: ${used} of ${total} used` },
      h('div', { class: 'tube' }, st.spirit.used.map(u => h('i', { style: `flex:${u.cost}` })), h('u', { style: `flex:${Math.max(0, total - used)}` })), h('span', null, h('b', null, `${used}/${total}`), ' Spirit'))]);
    this.nextBtn.hidden = !up;
    if (up) {
      fill(this.nextBtn, h('span', { class: 'at' }, 'At ', h('b', null, String(up.level))), h('span', { class: 'what' }, up.items.slice(0, 2).map(m => { const s = plan.skill.get(m.id); return h('span', null, s ? skillIcon(s) : icon('flame'), h('span', null, m.name)); })));
      this.nextBtn.onclick = () => this.app.setLevel(up.level); this.nextBtn.setAttribute('aria-label', `Next, at level ${up.level}: ${up.items.map(i => i.name).join(', ')}. Jump there`);
    }
  }
  /** The same helpers for the phone, where the bar has no room for them. */
  helpers(level: number): HTMLElement { return h('div', { class: 'allies' }, this.app.plan.always(level).map(a => { const b = allyButton(a); this.hook(b, a.skill, a); return b; })); }
  private hook(el: HTMLButtonElement, skill: Skill, view: SlotView | AllyView): void {
    const show = (pin: boolean) => this.card.show(el, skill, view, !view.lit ? `From level ${view.at}. ${skill.use}` : null, pin);
    el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && !this.onPress) show(false); });
    el.addEventListener('pointerleave', () => this.card.close());
    el.addEventListener('focus', () => { if (el.matches(':focus-visible') && !this.onPress) show(false); });
    el.addEventListener('blur', () => this.card.close());
    el.addEventListener('click', () => { if (!this.onPress) show(true); });
  }
  /** Arena only: cooldown sweeps, the casting slot and the white-hot next key. */
  hud(hud: ArenaHud): void {
    for (const s of this.slots) {
      const id = s.view.skill.id, cd = hud.cooldowns[id] ?? 0, full = Math.max(s.view.skill.sim.cooldown ?? cd, 0.01), f = Math.round(Math.min(1, cd / full) * 100);
      if (f !== s.last) { s.last = f; s.cd.style.setProperty('--f', `${f}%`); setText(s.num, cd > 0.05 ? (cd < 1 ? cd.toFixed(1) : String(Math.ceil(cd))) : ''); }
      cls(s.el, 'hot', hud.running && hud.combo.next === s.view.slot.key); cls(s.el, 'casting', hud.casting?.skill === id); cls(s.el, 'dry', (s.view.skill.sim.mana ?? 0) > hud.mana);
    }
  }
  clearHud(): void { for (const s of this.slots) { s.last = -1; s.cd.style.removeProperty('--f'); setText(s.num, ''); s.el.classList.remove('hot', 'casting', 'dry'); } }
}
