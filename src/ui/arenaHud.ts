/** Arena HUD: vessels, infusions, combo strip, coach line, score, touch controls. All input for the practice ground lives here. */
import type { ArenaEvent, ArenaMode, Vec2 } from '../contracts/app';
import type { App } from './app';
import type { ActionBar } from './bar';
import { clamp, cls, fill, h, setText, svg } from './dom';
import { icon, skillIcon } from './icons';
import { actionFor, DODGE, keycap, MOVE } from './keys';
import { sound } from './sound';
import { store } from './store';

const MODES: [ArenaMode, string][] = [['learn', 'Learn'], ['free', 'Free'], ['boss', 'Boss'], ['showreel', 'Watch']];
class Vessel {
  readonly el: HTMLElement; private num = h('b'); private last = -1; private fluid: SVGElement; private tilt: SVGElement;
  constructor(kind: 'life' | 'mana', name: string) {
    const O = 'M60 9L90 21 104 52 92 86 60 103 28 86 16 52 30 21Z', id = `vc-${kind}`;
    const s = svg(`<defs><clipPath id="${id}"><path d="${O}"/></clipPath><linearGradient id="${id}-f" x1="0" y1="0" x2="0" y2="96" gradientUnits="userSpaceOnUse"><stop class="f1"/><stop offset=".12" class="f2"/><stop offset=".55" class="f3"/><stop offset="1" class="f4"/></linearGradient><linearGradient id="${id}-m" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#a88f7c"/><stop offset=".35" stop-color="#5a4a41"/><stop offset="1" stop-color="#241c19"/></linearGradient></defs>
<path d="M60 0L97 14 114 52 100 93 60 114 20 93 6 52 23 14Z" fill="url(#${id}-m)" stroke="#0b0706" stroke-width="1.5"/><path class="v-glass" d="${O}"/>
<g clip-path="url(#${id})"><g class="v-tilt"><g class="v-fluid"><path class="v-wave b" d="M-120 2q30-7 60 0t60 0 60 0 60 0 60 0 60 0V130H-120Z"/><path class="v-wave" fill="url(#${id}-f)" d="M-120 5q30 7 60 0t60 0 60 0 60 0 60 0 60 0V130H-120Z"/><g class="v-bub"><circle cx="38" cy="62" r="2.200"/><circle cx="70" cy="74" r="1.600"/><circle cx="84" cy="50" r="2.600"/><circle cx="54" cy="42" r="1.400"/></g></g></g><path class="v-shade" d="M60 9L90 21 104 52 92 86 60 103 28 86 16 52 30 21Z"/></g>
<path class="v-glint" d="M33 25L24 51 31 72"/><path class="v-glint thin" d="M40 21L58 14"/><path class="v-rim" d="${O}"/><g fill="#1a1412" stroke="#c0a48e" stroke-width=".9"><circle cx="60" cy="4.500" r="1.900"/><circle cx="109" cy="52" r="1.900"/><circle cx="11" cy="52" r="1.900"/><circle cx="60" cy="108.500" r="1.900"/></g>`, '0 0 120 114', 'v-svg');
    this.fluid = s.querySelector<SVGElement>('.v-fluid')!; this.tilt = s.querySelector<SVGElement>('.v-tilt')!;
    this.el = h('div', { class: `vessel ${kind}`, role: 'img', 'aria-label': name }, s, this.num);
  }
  set(v: number, max: number): void {
    const r = Math.round(v); if (r === this.last) return; if (this.last > 0 && this.last - r > max * 0.03) { this.tilt.classList.remove('go'); void this.el.offsetWidth; this.tilt.classList.add('go'); } this.last = r; const f = clamp(v / Math.max(1, max), 0, 1);
    this.fluid.style.transform = `translateY(${104 - f * 90}px)`; setText(this.num, String(r)); cls(this.el, 'low', f < 0.3);
  }
}
export class ArenaHudView {
  readonly el: HTMLElement;
  readonly life = new Vessel('life', 'Life'); readonly mana = new Vessel('mana', 'Mana');
  private embers = h('div', { class: 'embers', role: 'img', 'aria-label': 'Infusions' }); private strip = h('div', { class: 'strip', 'aria-label': 'Combo' }); private coach = h('p', { class: 'coach', role: 'status', 'aria-live': 'polite' });
  private modes = h('div', { class: 'seg', role: 'tablist', 'aria-label': 'Mode' }); private over = h('div', { class: 'ending plate', role: 'status' });
  private foeFill = h('i'); private foeBar = h('div', { class: 'foe-bar', role: 'img', 'aria-label': 'Boss life' }, h('b', null, 'The Jailer'), h('span', null, this.foeFill, h('u'))); private foeLast = -1;
  private touch = h('div', { class: 'touch' }); private knob = h('i');
  private mode: ArenaMode = 'learn'; private aim: Vec2 = { x: 0, z: 4 }; private mouse = { x: 0, y: 0 }; private down = new Set<string>(); private off: (() => void) | null = null; private stick: Vec2 | null = null; private active = false; private lastCombo = ''; private lastInf = -1; private coachT = 0; private finished = false; private live: { key: string; code: string }[] = []; private quiet: (() => void) | null = null;
  constructor(private app: App, private bar: ActionBar) {
    for (const [m, n] of MODES) this.modes.append(h('button', { type: 'button', role: 'tab', 'data-m': m, on: { click: () => this.start(m) } }, n));
    this.touch.append(h('div', { class: 'stick', 'aria-hidden': 'true' }, this.knob), h('button', { class: 'dodge', type: 'button', 'aria-label': 'Dodge', on: { pointerdown: e => { e.preventDefault(); this.dodge(); } } }, icon('dodge')));
    this.el = h('main', { class: 'screen arena', id: 'arena' }, h('div', { class: 'arena-top' }, this.modes, this.foeBar, this.strip, this.coach), this.over, this.touch);
    this.bindStick();
    addEventListener('keydown', e => this.key(e, true)); addEventListener('keyup', e => this.key(e, false)); addEventListener('blur', () => this.letGo());
    // The whole page belongs to the practice ground while it runs: no menus, no middle-click scroll, no browser back.
    addEventListener('contextmenu', e => { if (this.active && !(e.target as Element).closest?.('dialog')) e.preventDefault(); });
    for (const t of ['mousedown', 'mouseup', 'auxclick'] as const) addEventListener(t, e => { if (this.active && e.button > 0) e.preventDefault(); });
  }
  /** The canvas gets the mouse, so panels never fire a spell by accident. */
  bindCanvas(c: HTMLCanvasElement): void {
    c.addEventListener('pointermove', e => { this.mouse = { x: e.clientX, y: e.clientY }; if (this.active && this.live.length) { this.point(); for (const k of this.live) this.app.sim?.press(k.key, this.aim); } });
    c.addEventListener('pointerdown', e => { if (!this.active) return; this.mouse = { x: e.clientX, y: e.clientY }; this.point(); if (e.pointerType === 'mouse') { c.setPointerCapture(e.pointerId); this.act(`Mouse${e.button}`, true); } });
    c.addEventListener('pointerup', e => { if (this.active && e.pointerType === 'mouse') this.act(`Mouse${e.button}`, false); });
  }
  enter(): void { this.active = true; this.start(this.mode); }
  leave(): void { this.active = false; this.letGo(); this.off?.(); this.off = null; this.quiet?.(); this.quiet = null; this.app.sim?.stop(); this.app.world.arena.unbind(); this.bar.onPress = null; this.bar.clearHud(); }
  start(mode: ArenaMode): void {
    const { sim, world, plan } = this.app; this.mode = mode; this.finished = false; cls(this.over, 'on', false); this.lastCombo = ''; this.lastInf = -1;
    for (const b of this.modes.children) b.setAttribute('aria-selected', String((b as HTMLElement).dataset.m === mode));
    if (!sim) { setText(this.coach, 'The practice ground did not load.'); return; }
    this.off?.(); this.off = sim.on(e => this.event(e)); sim.start(mode, plan.stage(store.state.level)); world.arena.bind(sim); this.quiet ??= sound.arena(sim);
    this.bar.onPress = mode === 'showreel' ? null : (k, d) => { if (d) { this.touchAim(); sim.press(k, this.aim); } else sim.release(k); };
    setText(this.coach, mode === 'showreel' ? 'Watch the rotation' : '');
  }
  // ---- input
  private letGo(): void { for (const c of [...this.down]) this.act(c, false); this.down.clear(); this.app.sim?.move({ x: 0, z: 0 }); }
  private point(): void { const p = this.app.world.arena.groundPoint(this.mouse.x, this.mouse.y); if (p) this.aim = p; }
  /** On touch there is no cursor: aim at the nearest foe. */
  private touchAim(): void {
    if (matchMedia('(hover: hover)').matches) return; const es = this.app.sim!.entities, me = es.find(e => e.kind === 'witch' || e.kind === 'demon'); let best = 1e9;
    if (me) for (const e of es) if (e.kind.startsWith('foe') || e.kind === 'boss') { const d = (e.x - me.x) ** 2 + (e.z - me.z) ** 2; if (d < best) { best = d; this.aim = { x: e.x, z: e.z }; } }
  }
  private act(code: string, on: boolean): boolean {
    const { sim } = this.app; if (!sim || this.mode === 'showreel') return false;
    if (/^Arrow|^Key[WASD]$/.test(code) && (code.startsWith('Arrow') || store.state.move === 'wasd')) { if (on) this.down.add(code); else this.down.delete(code); this.walk(); return true; }
    const a = actionFor(code); if (!a) return false;
    if (on) this.down.add(code); else this.down.delete(code);
    this.point();
    if (a === DODGE) { if (on) this.dodge(); } else if (a === MOVE) sim.moveTo(on ? this.aim : null); else if (on) { this.live.push({ key: a, code }); sim.press(a, this.aim); } else { this.live = this.live.filter(k => k.code !== code); sim.release(a); }
    return true;
  }
  private dir(): Vec2 {
    if (this.stick) return this.stick; const d = this.down, has = (a: string, b: string) => Number(d.has(a) || d.has(b)), x = has('ArrowRight', 'KeyD') - has('ArrowLeft', 'KeyA'), z = has('ArrowDown', 'KeyS') - has('ArrowUp', 'KeyW'), l = Math.hypot(x, z) || 1; return { x: x / l, z: z / l };
  }
  private walk(): void { this.app.sim?.move(this.dir()); }
  private dodge(): void {
    const sim = this.app.sim; if (!sim) return; let d = this.dir();
    if (!d.x && !d.z) { const me = sim.entities.find(e => e.kind === 'witch' || e.kind === 'demon'); if (me) { const x = this.aim.x - me.x, z = this.aim.z - me.z, l = Math.hypot(x, z) || 1; d = { x: x / l, z: z / l }; } }
    sim.dodge(d);
  }
  private key(e: KeyboardEvent, on: boolean): void {
    if (!this.active || e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || (e.target as Element).closest?.('input,textarea,.fuse')) return;
    if (on && e.code === 'Enter' && this.finished) { this.start(this.mode); e.preventDefault(); return; }
    if ((e.target as Element).closest?.('button') && (e.code === 'Space' || e.code === 'Enter') && (e.target as Element).matches(':focus-visible')) return;
    if (this.act(e.code, on)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }
  private bindStick(): void {
    const s = this.touch.firstElementChild as HTMLElement; let id = -1;
    const move = (e: PointerEvent) => { if (e.pointerId !== id) return; const r = s.getBoundingClientRect(), k = r.width / 2; let x = (e.clientX - r.left - k) / k, z = (e.clientY - r.top - k) / k; const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l; } this.knob.style.transform = `translate(${x * k * 0.6}px,${z * k * 0.6}px)`; this.stick = l < 0.15 ? { x: 0, z: 0 } : { x, z }; this.walk(); };
    s.addEventListener('pointerdown', e => { id = e.pointerId; s.setPointerCapture(id); move(e); }); s.addEventListener('pointermove', move);
    const up = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; this.stick = null; this.knob.style.transform = ''; this.walk(); }; s.addEventListener('pointerup', up); s.addEventListener('pointercancel', up);
  }
  // ---- output
  private event(e: ArenaEvent): void {
    if (e.t === 'coach') { setText(this.coach, e.msg); cls(this.coach, 'bad', !e.ok); this.coachT = 2.6; }
    else if (e.t === 'playerHit') { this.life.el.classList.remove('hit'); void this.life.el.offsetWidth; this.life.el.classList.add('hit'); }
    else if (e.t === 'infusion' && e.delta > 0) { this.embers.classList.remove('gain'); void this.embers.offsetWidth; this.embers.classList.add('gain'); }
    else if (e.t === 'end') this.finish(e.won);
  }
  private finish(won: boolean): void {
    const { score: s, grade, bestStreak } = this.app.sim!.hud; this.finished = true;
    const tip = s.infusedPct < 40 ? 'Hold an infusion before each big cast.' : s.wallPct < 45 && this.app.plan.bar(store.state.level).some(b => b.lit && b.slot.key === 'LMB') ? 'Fire through the wall more often.' : !won ? 'Dodge first, cast second.' : 'Clean run. Try it at a higher level.';
    fill(this.over, h('h2', null, won ? 'All ash' : 'Burnt out'), h('b', { class: 'grade', 'aria-label': `Grade ${grade} of 100` }, String(grade)), h('dl', null, ([['Kills', s.kills], ['Best streak', bestStreak], ['Infused', `${Math.round(s.infusedPct)}%`]] as const).map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, String(v))))), h('p', null, tip), h('button', { class: 'btn', type: 'button', on: { click: () => this.start(this.mode) } }, 'Again', h('kbd', { class: 'key wide' }, 'Enter')));
    cls(this.over, 'on', true);
  }
  frame(dt: number): void {
    const { sim } = this.app; if (!sim || !this.active) return;
    if (this.down.size && [...this.down].some(c => actionFor(c) === MOVE)) { this.point(); sim.moveTo(this.aim); }
    sim.tick(dt); const d = sim.hud; this.life.set(d.life, d.maxLife); cls(this.el, 'low', d.running && d.life < d.maxLife * 0.3); this.mana.set(d.mana, d.maxMana); this.bar.hud(d);
    if (d.infusions !== this.lastInf) { this.lastInf = d.infusions; fill(this.embers, Array.from({ length: d.maxInfusions }, (_, i) => h('span', { class: i < d.infusions ? 'on' : '' }, icon('infusion')))); this.embers.setAttribute('aria-label', `${d.infusions} of ${d.maxInfusions} infusions`); }
    const jailer = sim.entities.find(e => e.kind === 'boss'), left = jailer ? Math.max(0, Math.ceil(1000 * jailer.hp / jailer.maxHp)) : 0;
    if (left !== this.foeLast) { this.foeLast = left; cls(this.foeBar, 'on', left > 0); cls(this.foeBar, 'late', left <= 500); this.foeFill.style.transform = `scaleX(${left / 1000})`; }
    const combo = this.app.plan.stage(store.state.level).combo, sig = `${d.combo.index}|${d.combo.next}|${combo.length}`;
    if (sig !== this.lastCombo) {
      this.lastCombo = sig; const need = combo.findIndex(c => c.key === d.combo.next), lit = need < 0 ? d.combo.index : need;   // the key to press now can be an earlier step the current one still needs
      fill(this.strip, combo.map((c, i) => { const sk = this.app.plan.skill.get(c.skill); return h('span', { class: `beat ${i === lit ? 'white' : i < d.combo.index ? 'done' : ''} ${sk?.heat === 'legion' ? 'legion' : ''}` }, keycap(c.key), sk && skillIcon(sk)); }));
      if (this.mode === 'learn' && this.coachT <= 0) this.say();
    }
    if (this.coachT > 0 && (this.coachT -= dt) <= 0) { cls(this.coach, 'bad', false); if (this.mode === 'learn') this.say(); else setText(this.coach, ''); }
  }
  private say(): void { const d = this.app.sim!.hud, c = this.app.plan.stage(store.state.level).combo[d.combo.index]; if (c) setText(this.coach, c.say); }
  get emberRow(): HTMLElement { return this.embers; }
  redraw(): void { this.lastCombo = ''; }
}
