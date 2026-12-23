/** Help, settings, bonuses, take-it-with-you and sources. Native dialogs: focus trap and Esc come for free. */
import type { App, DialogId } from './app';
import { tick } from './ascent';
import { copyText, fill, h, setText, type Kid } from './dom';
import { icon } from './icons';
import { bindings, codeName, DODGE, keycap, keyName, MOVE } from './keys';
import { store } from './store';

/** Symptom first; the fix opens under it, one at a time. */
export const faults = (list: { symptom: string; fix: string }[]): HTMLElement => h('div', { class: 'faults' }, list.map(t => h('details', { name: 'fault' }, h('summary', null, t.symptom), h('p', null, t.fix))));

export class Dialogs {
  private dlg = h('dialog', { class: 'dlg plate' }); private body = h('div', { class: 'dlg-body' }); private title = h('h2'); private cur: DialogId | null = null; private grab: ((e: KeyboardEvent | PointerEvent) => void) | null = null;
  constructor(private app: App) {
    this.dlg.append(h('header', null, this.title, h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', on: { click: () => this.dlg.close() } }, icon('close'))), this.body);
    this.dlg.addEventListener('click', e => { if (e.target === this.dlg) this.dlg.close(); }); this.dlg.addEventListener('close', () => { this.cur = null; this.grab = null; });
    this.dlg.addEventListener('cancel', e => { if (this.grab) { e.preventDefault(); this.grab = null; this.draw(); } }); document.body.append(this.dlg);
    this.dlg.addEventListener('keydown', e => { if (this.grab) this.grab(e); }, true); this.dlg.addEventListener('pointerdown', e => { if (this.grab && e.button > 0) this.grab(e); }, true); this.dlg.addEventListener('contextmenu', e => { if (this.cur === 'settings') e.preventDefault(); });
  }
  get isOpen(): boolean { return this.dlg.open; }
  open(id: DialogId): void { this.cur = id; this.draw(); this.dlg.dataset.id = id; this.dlg.setAttribute('aria-label', this.title.textContent ?? ''); if (!this.dlg.open) this.dlg.showModal(); this.body.scrollTop = 0; }
  refresh(): void { if (this.cur && this.dlg.open) this.draw(); }
  private draw(): void { const y = this.body.scrollTop; ({ help: () => this.help(), settings: () => this.settings(), bonuses: () => this.bonuses(), take: () => this.take(), sources: () => this.sources() })[this.cur!](); this.body.scrollTop = y; }
  private put(title: string, ...k: Kid[]): void { setText(this.title, title); fill(this.body, ...k); }

  private help(): void {
    const row = (keys: string[], what: string) => h('div', { class: 'k-row' }, h('span', null, keys.map(k => h('kbd', { class: `key ${k.length > 2 ? 'wide' : ''}` }, k))), h('span', null, what));
    this.put('Keys', h('div', { class: 'k-grid' }, row(['H'], 'Ascent'), row(['G'], 'Arena'), row(['P'], 'Passive tree'), row(['I'], 'Armoury'), row(['C'], 'Companion mode'), row(['L'], 'Judge loot'), row(['B'], 'Bonuses'), row(['\u2190', '\u2192'], 'Level'), row(['4', '1'], 'Type a level'), row(['Page Up'], 'Next milestone'), row(['M'], 'Mute'), row(['?'], 'This help')),
      h('h3', null, 'Arena'), h('div', { class: 'k-grid' }, h('div', { class: 'k-row' }, h('span', null, store.state.move === 'wasd' ? ['W', 'A', 'S', 'D'].map(k => h('kbd', { class: 'key' }, k)) : keycap(MOVE)), h('span', null, 'Move')), h('div', { class: 'k-row' }, h('span', null, keycap(DODGE)), h('span', null, 'Dodge'))),
      this.app.data.troubleshooting.length > 0 && [h('h3', null, 'Something wrong?'), faults(this.app.data.troubleshooting)],
      h('footer', null, h('button', { class: 'link', type: 'button', on: { click: () => this.app.open('sources') } }, 'Sources'), h('span', null, `Patch ${this.app.data.meta.patch}, checked ${this.app.data.meta.checked}`)));
  }
  private settings(): void {
    const s = store.state, pick = <T extends string>(name: string, cur: T, opts: [T, string][], set: (v: T) => void) => h('div', { class: 'set' }, h('span', null, name), h('div', { class: 'seg', role: 'group', 'aria-label': name }, opts.map(([v, n]) => h('button', { type: 'button', 'aria-pressed': String(v === cur), on: { click: () => { set(v); this.draw(); } } }, n))));
    const vol = h('input', { type: 'range', min: 0, max: 100, step: 5, value: Math.round(s.volume * 100), 'aria-label': 'Volume', style: `--v:${s.volume * 100}%` }); vol.addEventListener('input', () => { vol.style.setProperty('--v', `${vol.value}%`); store.set({ volume: Number(vol.value) / 100, muted: false }); });
    const keys = [...bindings().keys()].map(k => { const sk = this.app.data.stages.flatMap(x => x.bar).find(b => b.key === k), name = k === DODGE ? 'Dodge' : k === MOVE ? 'Move' : this.app.plan.skill.get(sk?.skill ?? '')?.name ?? k;
      const b = h('button', { class: 'bind', type: 'button', 'aria-label': `${name}: ${keyName(k)}. Change key` }, h('span', null, name), keycap(k)); b.addEventListener('click', () => this.rebind(b, k)); return b; });
    const reset = h('button', { class: 'btn quiet danger', type: 'button' }, 'Reset progress'); reset.addEventListener('click', () => { if (reset.dataset.sure) { store.reset(); this.app.notice('Progress cleared.'); this.dlg.close(); } else { reset.dataset.sure = '1'; setText(reset, 'Erase it all?'); } });
    this.put('Settings', pick('Picture', s.quality, [['auto', 'Auto'], ['showpiece', 'Full'], ['balanced', 'Light']], v => store.set({ quality: v })), pick('Motion', s.motion, [['auto', 'System'], ['full', 'Full'], ['less', 'Less']], v => store.set({ motion: v })),
      h('div', { class: 'set' }, h('span', null, 'Volume'), vol), pick('Movement', s.move, [['mouse', 'Mouse'], ['wasd', 'WASD']], v => store.set({ move: v, keys: {} })), h('h3', null, 'Your keys'), h('div', { class: 'binds' }, keys),
      !store.canSave && h('p', { class: 'note' }, 'This browser is not saving your progress.'), h('footer', null, h('button', { class: 'btn quiet', type: 'button', on: { click: () => { this.dlg.close(); this.app.replayFilm(); } } }, icon('replay'), 'Replay film'), Object.keys(s.keys).length > 0 && h('button', { class: 'btn quiet', type: 'button', on: { click: () => { store.set({ keys: {} }); this.draw(); } } }, 'Default keys'), reset));
  }
  private rebind(b: HTMLElement, k: string): void {
    b.classList.add('wait'); setText(b.lastElementChild!, 'Press');
    this.grab = e => {
      e.preventDefault(); e.stopPropagation(); const code = e instanceof KeyboardEvent ? e.code : `Mouse${e.button}`; this.grab = null;
      if (code !== 'Escape' && !/^(Meta|F\d|Tab)/.test(code)) { const own = { ...store.state.keys }, was = bindings().get(k); for (const [o, c] of bindings()) if (c === code && o !== k && was) own[o] = was; own[k] = code; store.set({ keys: own }); this.app.notice(`Set to ${codeName(code)}.`); }
      this.draw(); this.body.querySelector<HTMLElement>(`.bind[aria-label^="${CSS.escape(b.firstElementChild!.textContent ?? '')}"]`)?.focus();
    };
  }
  private bonuses(): void {
    const { level, bonus } = store.state, all = this.app.data.rewards.filter(r => r.must), acts = [...new Set(all.map(r => r.act))].sort((a, b) => a - b), miss = this.app.plan.missing(level, bonus).length, got = all.filter(r => bonus[r.id]).length;
    this.put('Permanent bonuses', h('p', { class: 'tot' }, h('b', null, `${got}/${all.length}`), miss > 0 && h('em', null, `${miss} missing by level ${level}`)), acts.map(a => { const rs = all.filter(r => r.act === a), n = rs.filter(r => bonus[r.id]).length;
      return h('section', { class: 'act-list' }, h('h3', null, a > 6 ? 'Endgame' : `Act ${a}`, h('span', null, `${n}/${rs.length}`)), rs.map(r => { const t = tick(r.reward, !!bonus[r.id], () => { store.toggle('bonus', r.id); this.body.querySelector<HTMLElement>(`[data-r="${CSS.escape(r.id)}"]`)?.focus({ preventScroll: true }); }, h('small', null, r.pick ? `Pick ${r.pick}` : r.zone)); t.dataset.r = r.id; t.title = `${r.name}, ${r.zone}. ${r.how}`; if (!bonus[r.id] && (r.level ?? 1) <= level) t.classList.add('hot'); return t; })); }));
  }
  private copy(label: string, text: string, quiet = false): HTMLElement {
    const b = h('button', { class: quiet ? 'btn quiet' : 'btn', type: 'button' }, icon('copy'), h('span', null, label)), raw = h('textarea', { class: 'raw', readonly: true, rows: 2, 'aria-label': 'Code to copy by hand', hidden: true }); raw.value = text;
    b.addEventListener('click', async () => { const ok = await copyText(text); setText(b.lastElementChild!, ok ? 'Copied' : 'Press Ctrl+C'); if (!ok) { raw.hidden = false; raw.focus(); raw.select(); } setTimeout(() => setText(b.lastElementChild!, label), 1800); });
    return h('div', { class: 'copy' }, b, raw);
  }
  private take(): void {
    const { data, plan } = this.app, now = plan.stage(store.state.level), withPob = data.stages.filter(s => s.pob), f = data.buildFile;
    const save = f && h('button', { class: 'btn quiet', type: 'button', on: { click: () => { const u = URL.createObjectURL(new Blob([f.content], { type: 'text/plain' })), a = h('a', { href: u, download: f.filename }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); } } }, 'Save file');
    this.put('Take it with you', f && h('section', { class: 'take' }, h('h3', null, 'In the game'), h('p', null, f.howto), h('div', { class: 'row' }, this.copy('Copy file', f.content), save), h('small', null, f.filename)),
      h('section', { class: 'take' }, h('h3', null, 'Path of Building'), withPob.length ? h('div', { class: 'pobs' }, withPob.map(s => h('div', { class: s === now ? 'now-pob' : '' }, h('span', null, `${s.title} ${s.from}\u2013${s.to}`), this.copy('Copy code', s.pob!, s !== now)))) : h('p', null, 'No code for this build yet.')),
      /^https?:/.test(location.protocol) && h('section', { class: 'take' }, h('h3', null, 'Show a friend'), this.copy(`Copy link to level ${store.state.level}`, `${location.href.split('#')[0]}#level-${store.state.level}`)));
  }
  private sources(): void {
    const seen = new Set<string>(), all = [...this.app.data.sources, ...this.app.data.skills.flatMap(s => s.source.map(x => ({ ...x, label: `${s.name}, ${x.label}` })))].filter(s => /^https?:\/\//.test(s.url) && !seen.has(s.url) && seen.add(s.url));
    this.put('Sources', h('ul', { class: 'src' }, all.map(s => h('li', null, h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.label)))), h('p', { class: 'fan' }, 'Numbers are calculated or estimated, not measured in the live game.'), h('p', { class: 'fan' }, 'Fan-made. Not affiliated with or endorsed by Grinding Gear Games.'), h('footer', null, h('button', { class: 'link', type: 'button', on: { click: () => this.app.open('help') } }, 'Back to keys')));
  }
}
