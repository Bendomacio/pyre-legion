/** First screen: says what this is at once, loads in the ring, then hold to ignite, film, captions, skip and replay. */
import { CUES, FILM_LENGTH } from '../contracts/film';
import type { World } from '../contracts/app';
import type { Skill } from '../contracts/schema';
import { clamp, cls, h, setText, svg } from './dom';
import { icon, skillIcon } from './icons';
import { sound } from './sound';
import { lessMotion } from './store';
import { ticker } from './ticker';

const SHOW = 4.4;
export class Opening {
  readonly el: HTMLElement;
  private label = h('span', null, 'Lighting'); private seal: HTMLButtonElement; private line = h('p', { class: 'caption', 'aria-live': 'polite' }); private title: HTMLElement; private skip: HTMLButtonElement;
  private held = false; private ready = false; private heat = 0; private world: World | null = null; private t0 = 0; private shown = ''; private playing = false; private done: (() => void) | null = null;
  constructor(o: { name: string; tagline: string; what: string; skills: Skill[]; mute: HTMLElement; guide: () => void; companion: () => void }) {
    this.seal = h('button', { class: 'seal', type: 'button', 'aria-label': 'Loading' }, svg('<circle class="ring" cx="60" cy="60" r="56"/><circle class="load" cx="60" cy="60" r="56" pathLength="100"/><circle class="fill" cx="60" cy="60" r="56" pathLength="100"/>', '0 0 120 120', 'seal-ring'), icon('flame'), this.label);
    this.title = h('div', { class: 'o-title', 'aria-hidden': 'true' }, h('b', null, o.name), h('span', null, o.tagline)); this.skip = h('button', { class: 'btn quiet skip', type: 'button', hidden: true, on: { click: () => this.finish() } }, 'Skip', icon('skip'));
    this.el = h('div', { class: 'opening', id: 'opening' },
      h('div', { class: 'o-front' }, h('h1', { class: 'o-name' }, o.name), h('p', { class: 'o-what' }, o.what), h('div', { class: 'o-icons', 'aria-hidden': 'true' }, o.skills.map(s => skillIcon(s))), this.seal,
        h('div', { class: 'o-acts' }, h('button', { class: 'btn quiet', type: 'button', on: { click: () => { sound.unlock(); o.guide(); } } }, icon('ascent'), 'Open guide'), h('button', { class: 'btn quiet', type: 'button', on: { click: o.companion } }, icon('companion'), 'Companion'))), this.title, this.line, h('div', { class: 'o-corner' }, o.mute, this.skip));
    const press = (e: Event) => { e.preventDefault(); if (!this.ready || this.playing) return; this.held = true; sound.unlock(); sound.sfx('ui_ignite'); if (lessMotion()) this.heat = 1; ticker.add(this.burn); }, release = () => { this.held = false; };
    this.seal.addEventListener('pointerdown', press); addEventListener('pointerup', release); addEventListener('pointercancel', release);
    this.seal.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) press(e); }); this.seal.addEventListener('keyup', release); this.seal.addEventListener('contextmenu', e => e.preventDefault());
  }
  progress(p: number): void { const v = Math.round(clamp(p, 0, 1) * 100); this.el.style.setProperty('--p', String(v)); if (!this.ready) this.seal.setAttribute('aria-label', `Loading, ${v} percent`); }
  /** The 3D world, or its still stand-in, has arrived. */
  arm(world: World): void { this.world = world; this.ready = true; this.progress(1); cls(this.el, 'lit', true); setText(this.label, 'Hold to ignite'); this.seal.setAttribute('aria-label', 'Hold to ignite'); }
  /** Resolves when the film ends, or the player goes straight to the guide. */
  wait(): Promise<void> { return new Promise(r => { this.done = r; }); }
  private burn = (dt: number): void => {
    this.heat = clamp(this.heat + (this.held || this.heat >= 1 ? dt / 1.35 : -dt * 1.8), 0, 1); this.el.style.setProperty('--h', String(this.heat)); this.world?.ignite(this.heat);
    if (this.heat >= 1) { ticker.remove(this.burn); this.film(); } else if (!this.held && this.heat <= 0) ticker.remove(this.burn);
  };
  replay(world: World): Promise<void> { this.world = world; this.el.hidden = false; this.el.className = 'opening lit film'; sound.unlock(); const p = this.wait(); this.film(); return p; }
  private film(): void {
    this.held = false; this.skip.hidden = false; cls(this.el, 'film', true); this.playing = true; this.shown = ''; this.t0 = performance.now(); setText(this.line, '');
    if (!lessMotion()) { sound.playFilm(0); this.world?.film.play(this.clock); }
    this.skip.focus({ preventScroll: true }); ticker.add(this.follow);
  }
  /** Audio leads. Without sound the wall clock does, kept in step so a late audio start never jumps. */
  private clock = (): number => { const a = sound.filmTime(); if (a !== null) this.t0 = performance.now() - a * 1000; return clamp((performance.now() - this.t0) / 1000, 0, FILM_LENGTH); };
  private follow = (): void => {
    const less = lessMotion(); let t = this.clock();
    if (less) { const caps = CUES.filter(c => c.caption || c.id === 'title'), c = caps[Math.floor((performance.now() - this.t0) / 2300)]; t = c ? c.at + 1.2 : FILM_LENGTH; if (c && this.shown !== c.id) this.world?.film.seek(t); }
    let cap = '', id = ''; for (const c of CUES) if (c.at <= t && c.caption && (less || t < c.at + SHOW)) { cap = c.caption; id = c.id; }
    const titled = t >= (CUES.find(c => c.id === 'title')?.at ?? 62.5) && t < FILM_LENGTH; if (titled) { cap = ''; id = 'title'; }
    if (id !== this.shown) { this.shown = id; cls(this.title, 'on', titled); this.line.classList.remove('on'); if (cap) { setText(this.line, cap); void this.line.offsetWidth; this.line.classList.add('on'); } }
    if (t >= FILM_LENGTH - 0.02) this.finish();
  };
  finish(): void { if (this.playing) { this.playing = false; sound.stopFilm(0.8); this.world?.film.stop(); } this.world?.ignite(1); this.close(); }
  close(): void { ticker.remove(this.follow); ticker.remove(this.burn); cls(this.el, 'out', true); setText(this.line, ''); cls(this.title, 'on', false); this.skip.hidden = true; setTimeout(() => { this.el.hidden = true; }, lessMotion() ? 0 : 420); const d = this.done; this.done = null; d?.(); }
  get filming(): boolean { return this.playing; }
}
