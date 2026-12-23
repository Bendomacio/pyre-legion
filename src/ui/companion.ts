/** Companion mode: the part used every day. Big, still, readable from two metres, no animation loop and no canvas. */
import type { App } from './app';
import { cls, fill, h } from './dom';
import { icon, skillIcon } from './icons';
import { faults } from './dialogs';
import { JudgeView } from './judge';
import { keycap } from './keys';
import { words } from './plan';
import { lineId, store } from './store';

interface Pip { requestWindow(o: { width: number; height: number }): Promise<Window> }
export class Companion {
  readonly el: HTMLElement; readonly judge: JudgeView;
  private lvl = h('div', { class: 'c-level' }); private combo = h('div', { class: 'c-combo', role: 'group', 'aria-label': 'Combo' }); private todo = h('section', { class: 'c-todo', 'aria-label': 'Next actions' }); private boss = h('section', { class: 'c-boss', 'aria-label': 'Boss' }); private get = h('section', { class: 'c-get', 'aria-label': 'Next upgrades' }); private loot: HTMLElement; private fix: HTMLElement;
  private bossShift = 0; private bossLevel = 0; private told = false; private pip: Window | null = null; private home = document.createComment('companion');
  constructor(private app: App, private keydown: (e: KeyboardEvent) => void, private paste: (e: ClipboardEvent) => void) {
    this.judge = new JudgeView(app);
    this.loot = h('section', { class: 'c-loot', hidden: true, 'aria-label': 'Loot judge' }, h('button', { class: 'icon-btn c-close', type: 'button', 'aria-label': 'Close loot judge', on: { click: () => this.showLoot(false) } }, icon('close')), this.judge.el);
    this.fix = h('section', { class: 'c-loot c-fix', hidden: true, 'aria-label': 'Something wrong?' }, h('button', { class: 'icon-btn c-close', type: 'button', 'aria-label': 'Close', on: { click: () => this.showFix(false) } }, icon('close')), h('h2', null, 'Something wrong?'), faults(app.data.troubleshooting));
    const tools = h('div', { class: 'c-tools' }, h('button', { class: 'btn', type: 'button', on: { click: () => this.showLoot(true) } }, icon('hammer'), 'Judge loot'), app.data.troubleshooting.length > 0 && h('button', { class: 'btn quiet c-help', type: 'button', on: { click: () => this.showFix(true) } }, icon('help'), 'Something wrong?'),
      'documentPictureInPicture' in window && window.top === window && h('button', { class: 'btn quiet c-pin', type: 'button', on: { click: () => void this.float() } }, icon('pin'), 'Pin window'), h('button', { class: 'btn quiet', type: 'button', on: { click: () => app.companion(false) } }, icon('flame'), 'Full guide'));
    this.el = h('main', { class: 'companion', id: 'companion', hidden: true }, this.lvl, this.combo, this.todo, this.get, this.boss, tools, this.loot, this.fix);
  }
  private cover(on: HTMLElement | null): void { cls(this.el, 'looting', !!on); for (const e of this.el.children) (e as HTMLElement).inert = !!on && e !== on; for (const e of [this.loot, this.fix]) e.hidden = e !== on; }
  showFix(on: boolean): void { this.cover(on ? this.fix : null); (this.el.querySelector(on ? '.c-fix summary' : '.c-help') as HTMLElement | null)?.focus(); }
  /** Closes whatever covers the companion. False when nothing did. */
  back(): boolean { if (!this.fix.hidden) { this.showFix(false); return true; } if (this.looting) { this.showLoot(false); return true; } return false; }
  showLoot(on: boolean): void { this.cover(on ? this.loot : null); if (on) this.judge.box.focus(); else this.judge.clear(); }
  get looting(): boolean { return !this.loot.hidden; }
  runJudge(text: string): void { this.cover(this.loot); this.judge.run(text); }
  /** A small window that floats above the game in borderless mode. */
  private async float(): Promise<void> {
    const api = (window as unknown as { documentPictureInPicture?: Pip }).documentPictureInPicture; if (!api) return;
    if (this.pip) { this.pip.close(); return; }
    try {
      const w = await api.requestWindow({ width: 440, height: 760 }); this.pip = w;
      for (const s of document.styleSheets) try { const t = w.document.createElement('style'); t.textContent = [...s.cssRules].map(r => r.cssText).join('\n'); w.document.head.append(t); } catch { /* foreign sheet */ }
      for (const k of ['companion', 'less']) if (document.documentElement.classList.contains(k)) w.document.documentElement.classList.add(k);
      w.document.title = document.title; this.el.replaceWith(this.home); w.document.body.append(this.el);
      w.addEventListener('keydown', this.keydown); w.addEventListener('paste', this.paste); w.addEventListener('pagehide', () => { this.home.replaceWith(this.el); this.pip = null; });
    } catch { this.app.notice('This browser blocked the floating window.'); }
  }
  close(): void { this.pip?.close(); }
  update(): void {
    const { plan, data } = this.app, { level, done, bonus } = store.state, st = plan.stage(level);
    fill(this.lvl, h('button', { class: 'step', type: 'button', 'aria-label': 'Level down', disabled: level <= 1, on: { click: () => this.app.setLevel(level - 1) } }, icon('minus')), h('div', { class: 'c-num', role: 'status', 'aria-label': `Level ${level}` }, h('b', null, String(level)), h('span', null, st.title), plan.always(level).some(a => a.lit && a.inside) && h('strong', { class: 'c-stay' }, 'Magus gem: level 1')), h('button', { class: 'step', type: 'button', 'aria-label': 'Level up', disabled: level >= 100, on: { click: () => this.app.setLevel(level + 1) } }, icon('plus')),
      h('div', { class: 'c-burn', 'aria-hidden': 'true' }, h('i', { style: `width:${level}%` }), data.stages.map(s => h('u', { style: `left:${s.from}%` }))));
    fill(this.combo, st.combo.map((c, i) => { const s = plan.skill.get(c.skill); return h('div', { class: `c-step ${s?.heat === 'legion' ? 'legion' : ''}` }, i > 0 && h('i', { class: 'then', 'aria-hidden': 'true' }), s && skillIcon(s), keycap(c.key), h('span', null, c.say)); }));
    // The next three things: what this stage asks for, then the bonuses you walked past.
    const acts = plan.todo(level, done).filter(t => !t.done).map(t => ({ text: t.text, flip: () => store.toggle('done', t.id), ic: null as Element | null }));
    const later = plan.data.stages[plan.data.stages.indexOf(st) + 1];
    for (const r of plan.missing(level, bonus)) if (acts.length < 3) acts.push({ text: `${r.name}: ${r.reward}`, flip: () => store.toggle('bonus', r.id), ic: icon('bonus') });
    if (later) for (const t of later.now) if (acts.length < 3 && !done[lineId(later.id, t)]) acts.push({ text: `From ${later.from}: ${t}`, flip: () => store.toggle('done', lineId(later.id, t)), ic: null });
    // Glanceable means 60 words at most, so on a busy level the third action waits for the first tick.
    const lock = plan.always(level).some(a => a.lit && a.inside) ? 4 : 0, gem = plan.nextGem(level), bon = plan.nextBonus(level, bonus), foe = plan.boss(level), n3 = (...t: string[]) => t.reduce((n, x) => { const w = words(x); return n + (w > 2 ? w : 0); }, 0);
    const rest = lock + n3(...st.combo.map(c => c.say), gem ? `Gem from 1 ${gem.name} ${gem.forSkill ? `for ${gem.forSkill.name}` : ''}` : '', foe?.dodge ?? '', `${foe?.name} ${foe?.zone}`, bon ? `Missing now ${bon.reward} ${bon.zone}` : '');
    while (acts.length > 1 && (acts.length > 3 || rest + n3(...acts.map(a => a.text)) > 59)) acts.pop();
    fill(this.todo, acts.slice(0, 3).map(a => h('button', { class: 'c-act', type: 'button', role: 'checkbox', 'aria-checked': 'false', on: { click: a.flip } }, h('i', { class: 'box' }, icon('check')), h('span', null, a.text), a.ic)), !acts.length && h('p', { class: 'c-act' }, 'Nothing left to do here.'));
    const b = plan.nextBonus(level, bonus), g = plan.nextGem(level), late = !!b && (b.level ?? 1) <= level;
    // Glanceable means under 60 words, so the least urgent ones wait: first the boss answer, then who holds the bonus.
    const heavy = (...t: string[]) => t.reduce((n, x) => { const w = words(x); return n + (w > 2 ? w : 0); }, 0), core = lock + heavy(...acts.slice(0, 3).map(a => a.text), ...st.combo.map(c => c.say), g ? `Gem from 1 ${g.name} ${g.forSkill ? `for ${g.forSkill.name}` : ''}` : '');
    fill(this.get, b && h('button', { class: `c-card ${late ? 'hot' : ''}`, type: 'button', 'aria-label': `Next bonus: ${b.reward}, ${b.zone}. Tick it off`, on: { click: () => store.toggle('bonus', b.id) } }, icon('bonus'), h('div', null, h('small', null, late ? 'Missing' : `Bonus at ${b.level ?? '?'}`), h('b', null, b.reward), h('span', null, core > 36 ? b.zone : `${b.name}, ${b.zone}`))),
      g && h('div', { class: 'c-card' }, g.skill ? skillIcon(g.skill) : icon('gem_support', 'h-support'), h('div', null, h('small', null, `Gem from ${g.level}`), h('b', null, g.name), g.forSkill && h('span', null, `for ${g.forSkill.name}`))));
    if (this.bossLevel !== level) { this.bossLevel = level; this.bossShift = 0; this.told = false; }
    const spent = core + (b ? heavy(`Missing now ${b.reward} ${b.zone} ${core > 36 ? '' : b.name}`) : 0);
    const list = [...data.bosses].sort((x, y) => (x.level ?? 1) - (y.level ?? 1)), cur = plan.boss(level), i = cur ? Math.min(list.length - 1, Math.max(0, list.indexOf(cur) + this.bossShift)) : -1, x = list[i];
    this.boss.hidden = !x; if (!x) return;
    const go = (d: number) => { this.bossShift += d; this.told = false; this.update(); };
    fill(this.boss, h('header', null, icon('boss'), h('div', null, h('b', null, x.name), h('small', null, x.zone)), h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Previous boss', disabled: i === 0, on: { click: () => go(-1) } }, '\u2039'), h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Next boss', disabled: i === list.length - 1, on: { click: () => go(1) } }, '\u203a')), h('p', { class: 'cue' }, icon('dodge'), h('span', null, x.dodge)), this.told || spent + words(x.name) + words(x.zone) + words(x.dodge) + words(x.answer) <= 56 ? h('p', { class: 'answer' }, x.answer) : h('button', { class: 'answer more', type: 'button', on: { click: () => { this.told = true; this.update(); } } }, 'Show counter'));
  }
}
