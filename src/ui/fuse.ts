/** The fuse. Level 1 to 100 as a braided cord: ash behind, a live flame at your level, unburnt cord ahead. */
import { clamp, cls, fill, h, lerp, setText } from './dom';
import { icon, skillIcon } from './icons';
import type { Milestone, Plan } from './plan';
import { lessMotion } from './store';
import { ticker } from './ticker';

export interface FuseHost {
  /** Called with whole levels while the flame is being moved. `settled` is false during a drag. */
  change(level: number, settled: boolean): void;
  sound(kind: 'tick' | 'milestone' | 'grab' | 'drop'): void;
}
interface P { x: number; y: number; vx: number; vy: number; age: number; life: number; r: number; spark: boolean }
const RAMP = ['#fff1cf', '#ffa63d', '#ff5a14', '#a5230a', '#4a0f06'];

export class Fuse {
  readonly el: HTMLElement;
  private rope = h('canvas', { class: 'fuse-rope', 'aria-hidden': 'true' });
  private fire = h('canvas', { class: 'fuse-fire', 'aria-hidden': 'true' });
  private track = h('div', { class: 'fuse-track', 'aria-hidden': 'true' });
  private num = h('button', { class: 'fuse-num', type: 'button', 'aria-label': 'Type a level' }, '1');
  private entry = h('input', { class: 'fuse-entry', type: 'text', inputmode: 'numeric', maxlength: 3, 'aria-label': 'Level', autocomplete: 'off', hidden: true });
  private read = h('div', { class: 'fuse-read' });
  private tip = h('div', { class: 'fuse-tip', 'aria-hidden': 'true' });
  private rem = 16; private W = 0; private H = 0; private dpr = 1; private dial = false; private step = 10; private pad = 30;
  private level = 1; private pos = 1; private vel = 0; private target = 1; private wave = 0; private heat = 0;
  private grab: { id: number; x: number; from: number; lastX: number; lastT: number; v: number; moved: boolean } | null = null;
  private parts: P[] = []; private emit = 0; private dirty = true; private live = false; private lastPos = -1; private running = false;
  private tileA!: HTMLCanvasElement; private tileB!: HTMLCanvasElement; private tileHot!: HTMLCanvasElement; private knotA!: HTMLCanvasElement; private knotB!: HTMLCanvasElement;
  private sprites: HTMLCanvasElement[] = []; private tileL = 1; private tileH = 1; private lit: HTMLElement[] = [];
  private typed = ''; private typeTimer = 0; private wheelAcc = 0;

  constructor(private plan: Plan, private host: FuseHost) {
    const less = h('button', { class: 'step', type: 'button', 'aria-label': 'Level down', on: { click: () => this.nudge(-1) } }, icon('minus'));
    const more = h('button', { class: 'step', type: 'button', 'aria-label': 'Level up', on: { click: () => this.nudge(1) } }, icon('plus'));
    this.read.append(less, this.num, this.entry, more);
    this.el = h('div', { class: 'fuse', role: 'slider', tabindex: '0', 'aria-label': 'Character level', 'aria-valuemin': 1, 'aria-valuemax': 100, 'aria-valuenow': 1 });
    this.el.append(this.rope, this.track, this.fire, this.tip);
    this.el.addEventListener('pointerdown', e => this.down(e));
    this.el.addEventListener('pointermove', e => this.move(e));
    this.el.addEventListener('pointerup', e => this.up(e)); this.el.addEventListener('pointercancel', e => this.up(e));
    this.el.addEventListener('pointerleave', () => this.hover(null));
    this.el.addEventListener('wheel', e => { e.preventDefault(); this.wheelAcc += e.deltaY || e.deltaX; const s = Math.trunc(this.wheelAcc / 60); if (s) { this.wheelAcc -= s * 60; this.nudge(-Math.sign(s)); } }, { passive: false });
    this.el.addEventListener('keydown', e => this.key(e));
    this.num.addEventListener('click', () => this.openEntry());
    this.entry.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { this.closeEntry(true); this.el.focus(); } else if (e.key === 'Escape') { this.closeEntry(false); this.el.focus(); } });
    this.entry.addEventListener('blur', () => this.closeEntry(true));
    new ResizeObserver(() => this.resize()).observe(this.el);
    document.fonts?.ready.then(() => { this.dirty = true; });
  }
  /** The big number lives beside the slider, not inside it, so screen readers see both controls. */
  get readout(): HTMLElement { return this.read; }

  // ---------------------------------------------------------------- input
  key(e: KeyboardEvent): boolean {
    const k = e.key; let to: number | undefined;
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    if (k === 'ArrowRight' || k === 'ArrowUp') to = this.level + (e.shiftKey ? 5 : 1);
    else if (k === 'ArrowLeft' || k === 'ArrowDown') to = this.level - (e.shiftKey ? 5 : 1);
    else if (k === 'PageUp') to = this.plan.next(this.level)?.level ?? 100;
    else if (k === 'PageDown') to = this.plan.prev(this.level)?.level ?? 1;
    else if (k === 'Home') to = 1; else if (k === 'End') to = 100;
    else if (/^\d$/.test(k)) { this.type(k); e.preventDefault(); e.stopPropagation(); return true; }
    else if (k === 'Enter' && this.typed) { this.commitTyped(); return true; }
    if (to === undefined) return false;
    e.preventDefault(); e.stopPropagation(); this.go(to); return true;
  }
  nudge(d: number): void { this.go(this.level + d); }
  type(d: string): void {
    if (!this.typed && d === '0') return;
    this.typed += d; setText(this.num, this.typed); cls(this.read, 'typing', true);
    clearTimeout(this.typeTimer);
    if (this.typed.length >= 3 || (this.typed.length === 2 && this.typed !== '10')) this.commitTyped();
    else this.typeTimer = window.setTimeout(() => this.commitTyped(), 750);
  }
  private commitTyped(): void { const v = Number(this.typed); this.typed = ''; clearTimeout(this.typeTimer); cls(this.read, 'typing', false); setText(this.num, String(this.level)); if (v) this.go(v); }
  private openEntry(): void { this.entry.hidden = false; this.num.hidden = true; this.entry.value = String(this.level); this.entry.focus(); this.entry.select(); }
  private closeEntry(ok: boolean): void {
    if (this.entry.hidden) return;
    const v = parseInt(this.entry.value, 10); this.entry.hidden = true; this.num.hidden = false;
    if (ok && Number.isFinite(v)) this.go(v);
  }
  private down(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.el.setPointerCapture(e.pointerId); this.el.focus({ preventScroll: true });
    const x = this.local(e);
    this.grab = { id: e.pointerId, x, from: this.level, lastX: x, lastT: e.timeStamp, v: 0, moved: false };
    cls(this.el, 'held', true); this.hover(null); this.host.sound('grab');
    if (!this.dial) { if (Math.abs(x - this.x(this.pos)) > this.rem * 1.6) this.aim(this.levelAt(x), false); }
    this.start();
  }
  private move(e: PointerEvent): void {
    const g = this.grab, x = this.local(e);
    if (!g || e.pointerId !== g.id) { if (e.pointerType === 'mouse') this.hover(x); return; }
    const dt = Math.max(1, e.timeStamp - g.lastT);
    g.v = lerp(g.v, (x - g.lastX) / dt, 0.4); g.lastX = x; g.lastT = e.timeStamp;
    if (Math.abs(x - g.x) > 4) g.moved = true;
    if (g.moved) this.aim(this.dial ? g.from - (x - g.x) / this.step : this.levelAt(x), false);
  }
  private up(e: PointerEvent): void {
    const g = this.grab; if (!g || e.pointerId !== g.id) return;
    this.grab = null; cls(this.el, 'held', false);
    if (this.dial) {
      // A flick carries on; a plain tap goes to the spot under the finger.
      if (!g.moved) this.aim(this.pos + (this.local(e) - this.W / 2) / this.step, true);
      else this.aim(this.target - clamp(g.v * 260 / this.step, -14, 14) * (e.timeStamp - g.lastT < 60 ? 1 : 0), true);
    } else this.aim(this.target, true);
    this.host.sound('drop');
  }
  private local(e: PointerEvent): number { return e.clientX - this.el.getBoundingClientRect().left; }
  private hover(x: number | null): void {
    const l = x === null ? 0 : clamp(Math.round(this.levelAt(x)), 1, 100);
    const near = x === null ? [] : this.plan.milestones.filter(m => Math.abs(m.level - this.levelAt(x)) < 0.75);
    const at = near.length ? near[0]!.level : l, names = near.filter(m => m.level === at);
    cls(this.tip, 'on', x !== null && at !== this.level);
    if (x === null) return;
    const px = this.x(at);
    fill(this.tip, h('b', null, String(at)), ...names.filter((m, i, a) => m.kind !== 'stage' || a.length === 1).slice(0, 3).map(m => h('span', { class: `tip-${m.kind}` }, m.name)));
    const half = this.tip.offsetWidth / 2 + 8;
    this.tip.style.transform = `translate(${clamp(px, half, this.W - half)}px,0) translateX(-50%)`;
  }

  // ---------------------------------------------------------------- level logic
  /** Milestones pull the flame in, so big moments are easy to land on. */
  private snap(raw: number): number {
    let best = 9, m = raw;
    for (const x of this.plan.milestones) { const d = Math.abs(x.level - raw); if (d < best) { best = d; m = x.level; } }
    return best < 0.95 ? m + (raw - m) * Math.pow(best / 0.95, 1.8) : raw;
  }
  private aim(raw: number, settled: boolean): void {
    const r = clamp(raw, 1, 100), s = this.snap(r); this.target = settled ? Math.round(s) : s;
    this.commit(Math.round(s), settled); this.start();
  }
  go(level: number): void { const l = clamp(Math.round(level), 1, 100); this.target = l; this.commit(l, true); this.start(); }
  private commit(l: number, settled: boolean): void {
    const old = this.level;
    if (l !== old) {
      this.level = l; this.wave = Math.min(1, this.wave + 0.35);
      const lo = Math.min(l, old), hi = Math.max(l, old);
      const hit = this.plan.milestones.some(m => l > old ? m.level > lo && m.level <= hi : m.level === l);
      this.host.sound(hit ? 'milestone' : 'tick');
      if (hit) { this.burst(l > old ? 46 : 14); if (this.grab) navigator.vibrate?.(9); }
      this.paintLevel();
    }
    if (l !== old || settled) this.host.change(l, settled);
  }
  /** From saved data: move without telling anyone. */
  setLevel(level: number, jump = false): void {
    this.level = this.target = clamp(level, 1, 100); if (jump) { this.pos = this.target; this.vel = 0; }
    this.paintLevel(); this.dirty = true; this.start();
  }
  /** Hand-over from the film: the cord lights at 1 and burns up to where the player is. */
  intro(): void { this.pos = 1; this.vel = 0; this.burst(60); this.start(); }
  private paintLevel(): void {
    setText(this.num, String(this.level));
    this.el.setAttribute('aria-valuenow', String(this.level));
    this.el.setAttribute('aria-valuetext', `Level ${this.level}, ${this.plan.stage(this.level).title}`);
    for (const m of this.lit) { const l = Number(m.dataset.l); cls(m, 'past', l < this.level); cls(m, 'here', l === this.level); }
  }
  setBonuses(done: Record<string, 1>): void {
    for (const m of this.lit) if (m.dataset.b) { cls(m, 'ticked', !!done[m.dataset.b]); }
  }

  // ---------------------------------------------------------------- geometry
  private x(level: number): number { return this.dial ? this.W / 2 + (level - this.pos) * this.step : this.pad + (level - 1) / 99 * (this.W - 2 * this.pad); }
  private levelAt(x: number): number { return this.dial ? this.pos + (x - this.W / 2) / this.step : 1 + (x - this.pad) / (this.W - 2 * this.pad) * 99; }
  private ropeY(x: number, t: number): number {
    const fx = this.x(this.pos), d = Math.abs(x - fx);
    return this.H * 0.63 + Math.sin(Math.PI * clamp(x / this.W, 0, 1)) * this.rem * 0.35 + this.wave * this.rem * 0.42 * Math.exp(-d / (this.rem * 13)) * Math.sin(t * 34 - d * 0.045);
  }
  private resize(): void {
    const r = this.el.getBoundingClientRect(); if (r.width < 10) return;
    this.rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    this.W = r.width; this.H = r.height; this.dpr = Math.min(2, devicePixelRatio || 1);
    this.dial = this.W < 900; this.step = this.rem * 1.15; this.pad = this.rem * 2.6;
    cls(this.el, 'dial', this.dial);
    this.rope.width = Math.round(this.W * this.dpr); this.rope.height = Math.round(this.H * this.dpr);
    this.fire.width = Math.round(20 * this.rem * this.dpr); this.fire.height = Math.round(this.H * this.dpr);
    this.fire.style.width = `${20 * this.rem}px`; this.fire.style.height = `${this.H}px`;
    this.bake(); this.layout(); this.dirty = true; this.lastPos = -1; this.frame(0.001, performance.now() / 1000); this.start();
  }
  /** Markers: one icon per level that adds something, bonuses as pips under the cord, acts as knots. */
  private layout(): void {
    this.lit = []; const kids: HTMLElement[] = [], w = this.dial ? 99 * this.step : this.W - 2 * this.pad, at = (l: number) => (l - 1) / 99 * w;
    this.track.style.width = `${w}px`; this.track.style.left = this.dial ? '50%' : `${this.pad}px`;
    const put = (el: HTMLElement, l: number, b?: string) => { el.style.left = `${at(l)}px`; el.dataset.l = String(l); if (b) el.dataset.b = b; this.lit.push(el); kids.push(el); };
    const byLevel = new Map<number, Milestone[]>();
    for (const m of this.plan.milestones) if (m.kind === 'skill' || m.kind === 'ascendancy') byLevel.set(m.level, [...byLevel.get(m.level) ?? [], m]);
    let lastX = -99, up = false;
    for (const [l, ms] of byLevel) {
      const x = at(l), tight = x - lastX < this.rem * 1.7; up = tight ? !up : false; lastX = x;
      const s = this.plan.skill.get(ms[ms.length - 1]!.id); if (!s) continue;
      put(h('span', { class: `mark ${up ? 'up' : ''}` }, skillIcon(s), ms.length > 1 && h('i', null, `+${ms.length - 1}`)), l);
    }
    for (const m of this.plan.milestones) if (m.kind === 'bonus') put(h('span', { class: 'pip' }), m.level, m.id);
    for (const s of this.plan.data.stages) put(h('span', { class: 'act' }, h('span', null, s.act)), s.from);
    this.track.replaceChildren(...kids); this.paintLevel();
  }

  // ---------------------------------------------------------------- textures
  private canvas(w: number, ht: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(ht)); return [c, c.getContext('2d')!];
  }
  private bake(): void {
    const k = this.rem * this.dpr, pitch = Math.max(4, Math.round(k * 0.46)), n = 24; this.tileL = pitch * n; this.tileH = Math.round(k * 1.9);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // A plait seen from the side: leaves that lean left and right in turn, each tucked under the next.
    const braid = (cols: [string, string, string], size: number, ragged: number, glow = false) => {
      const [c, g] = this.canvas(this.tileL + 8, this.tileH), mid = this.tileH / 2, L = k * 0.68 * size, W = k * 0.3 * size, off = k * 0.19 * size; g.lineCap = 'round';
      const wear = Array.from({ length: n }, rnd), tilt = Array.from({ length: n }, rnd);
      for (let i = -3; i < n + 3; i++) {
        const j = (i + n) % n, up = i % 2 === 0, r = 1 - ragged * wear[j]! * 0.75; if (ragged && wear[j]! > 0.9) continue;
        g.save(); g.translate(4 + i * pitch, mid + (up ? -off : off)); g.rotate((up ? 0.56 : -0.56) + (tilt[j]! - 0.5) * (0.12 + ragged * 0.5));
        const gr = g.createLinearGradient(0, -W, 0, W); gr.addColorStop(0, cols[2]); gr.addColorStop(0.45, cols[1]); gr.addColorStop(1, cols[0]);
        g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, L * r, W * r, 0, 0, 7); g.fill();
        if (!glow) { g.strokeStyle = '#0b0706'; g.globalAlpha = 0.75; g.lineWidth = k * 0.05; g.stroke(); g.globalAlpha = 0.5; g.strokeStyle = cols[0]; g.lineWidth = k * 0.035; for (const y of [-0.38, 0.08, 0.5]) { g.beginPath(); g.moveTo(-L * r * 0.72, W * y * r); g.quadraticCurveTo(0, W * (y - 0.16) * r, L * r * 0.72, W * y * r); g.stroke(); } }
        g.restore();
      }
      return c;
    };
    this.tileA = braid(['#33261c', '#7a624a', '#c6a67c'], 1.05, 0);
    this.tileB = braid(['#1c1816', '#4a433e', '#8f867d'], 0.72, 1);
    this.tileHot = braid(['#7a1608', '#ff5a14', '#ffe0a0'], 0.72, 1, true);
    const knot = (cols: [string, string, string]) => {
      const [c, g] = this.canvas(k * 2.4, k * 2.4), m = k * 1.2; g.lineCap = 'round';
      const loop = (rot: number, rx: number, ry: number, a0: number, a1: number) => {
        for (const [col, w] of [['#0b0706', 0.56], [cols[0], 0.48], [cols[1], 0.34], [cols[2], 0.1]] as const) { g.strokeStyle = col; g.lineWidth = k * w; g.setLineDash(w === 0.1 ? [k * 0.1, k * 0.13] : []); g.beginPath(); g.ellipse(m, m, rx, ry, rot, a0, a1); g.stroke(); }
      };
      loop(0.75, k * 0.62, k * 0.34, 0, 6.3); loop(-0.75, k * 0.62, k * 0.34, 2.4, 6.1); loop(0, k * 0.16, k * 0.52, 1.2, 5.1);
      return c;
    };
    this.knotA = knot(['#241b15', '#7d6549', '#c4a47a']); this.knotB = knot(['#161211', '#4d4640', '#857c73']);
    this.sprites = RAMP.map(col => { const [c, g] = this.canvas(64, 64), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, col); gr.addColorStop(0.35, col + '99'); gr.addColorStop(1, col + '00'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return c; });
  }

  // ---------------------------------------------------------------- frames
  /** `live` keeps the flame moving at rest. Companion mode and reduced motion draw it once and stop. */
  setLive(on: boolean): void { this.live = on; if (on) this.start(); }
  private start(): void { if (!this.running && this.W) { this.running = true; ticker.add(this.frame); } }
  private burst(count: number): void {
    if (lessMotion()) return;
    for (let i = 0; i < count; i++) { const a = -Math.PI * Math.random(), v = this.rem * (3 + Math.random() * 13); this.parts.push({ x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: 0.35 + Math.random() * 0.75, r: this.rem * (0.06 + Math.random() * 0.09), spark: true }); }
    this.heat = 1; this.start();
  }
  private frame = (dt: number, now: number): void => {
    const calm = lessMotion();
    if (calm) { this.pos = this.target; this.vel = 0; this.wave = 0; }
    else {
      // Slightly under-damped, so the flame has weight and settles into its notch.
      const steps = Math.ceil(dt / 0.008), s = dt / steps, far = Math.abs(this.target - this.pos) > 12, K = far ? 90 : 300, C = far ? 17 : 26;
      for (let i = 0; i < steps; i++) { this.vel += ((this.target - this.pos) * K - this.vel * C) * s; this.pos += this.vel * s; }
      this.pos = clamp(this.pos, 1, 100);
      if (Math.abs(this.target - this.pos) < 0.002 && Math.abs(this.vel) < 0.02) { this.pos = this.target; this.vel = 0; }
      this.wave = Math.max(0, Math.max(this.wave - dt * 1.6, Math.min(0.55, Math.abs(this.vel) / 90)));
    }
    this.heat = Math.max(0, this.heat - dt * 1.4);
    const moved = this.pos !== this.lastPos || this.wave > 0.01 || this.dirty;
    if (moved) { this.drawRope(now); this.place(); this.lastPos = this.pos; this.dirty = this.wave > 0.01; }
    this.drawFire(calm ? 0.016 : dt, now, calm);
    if ((!this.live || calm) && !moved && !this.parts.some(p => p.spark) && !this.grab) { this.running = false; ticker.remove(this.frame); this.drawFire(0.016, now, true); }
  };
  private place(): void {
    const fx = this.x(this.pos), half = this.read.offsetWidth / 2 + this.rem * 0.4;
    this.fire.style.transform = `translateX(${fx - 10 * this.rem}px)`;
    this.read.style.setProperty('--x', `${clamp(fx, half, this.W - half)}px`);
    document.documentElement.style.setProperty('--fx', `${Math.round(fx)}px`);
    if (this.dial) this.track.style.transform = `translateX(${-(this.pos - 1) * this.step}px)`; else this.track.style.transform = '';
  }
  private drawRope(t: number): void {
    const g = this.rope.getContext('2d')!, d = this.dpr, fx = this.x(this.pos), col = Math.max(3, Math.round(this.rem * 0.3)), th = this.tileH / d;
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, this.W, this.H);
    const x0 = Math.max(0, this.x(1)), x1 = Math.min(this.W, this.x(100)), off = this.dial ? this.pos * this.step : 0, L = this.tileL / d;
    for (let x = x0, cw = 0; x < x1; x += Math.max(cw, 0.5)) {
      const w = Math.min(col, x1 - x), y = this.ropeY(x + w / 2, t) - th / 2, burnt = x + w / 2 < fx, u = (((x + off) % L) + L) % L;
      cw = Math.min(w, L - u);
      g.drawImage(burnt ? this.tileB : this.tileA, u * d + 4, 0, cw * d, this.tileH, x, y, cw + 0.4, th);
      if (burnt) { const a = Math.exp(-(fx - x) / (this.rem * 5)); if (a > 0.03) { g.globalAlpha = a; g.drawImage(this.tileHot, u * d + 4, 0, cw * d, this.tileH, x, y, cw + 0.4, th); g.globalAlpha = 1; } }
    }
    for (const s of this.plan.data.stages) { const x = this.x(s.from), k = this.rem * 2.3; if (x > -k && x < this.W + k) g.drawImage(x < fx - 1 ? this.knotB : this.knotA, x - k / 2, this.ropeY(x, t) - k / 2, k, k); }
    // Fire light falling on the cord ahead.
    const gr = g.createRadialGradient(fx, this.ropeY(fx, t), 0, fx, this.ropeY(fx, t), this.rem * 8);
    gr.addColorStop(0, 'rgba(255,190,90,.75)'); gr.addColorStop(1, 'rgba(255,90,20,0)');
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = gr; g.fillRect(fx, 0, this.rem * 8, this.H); g.globalCompositeOperation = 'source-over';
  }
  private drawFire(dt: number, now: number, still: boolean): void {
    const g = this.fire.getContext('2d')!, d = this.dpr, rem = this.rem, cx = 10 * rem, cy = this.ropeY(this.x(this.pos), now), px = this.dial ? this.step : (this.W - 2 * this.pad) / 99, v = clamp(this.vel * px, -900, 900);
    const spot = (i: number, x: number, y: number, r: number, a: number) => { g.globalAlpha = a; g.drawImage(this.sprites[i]!, x - r, y - r, r * 2, r * 2); };
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, 20 * rem, this.H); g.globalCompositeOperation = 'lighter';
    const held = this.grab ? 1 : 0, size = 1 + held * 0.25 + this.heat * 0.35, breathe = still ? 1 : 1 + Math.sin(now * 9) * 0.05 + Math.sin(now * 23.7) * 0.04;
    spot(3, cx, cy, rem * 5.2 * size * breathe, 0.4); spot(2, cx, cy - rem * 0.4, rem * 2.5 * size * breathe, 0.42);
    if (still) for (let i = 0; i < 16; i++) { const a = i / 16; spot(a < 0.25 ? 0 : a < 0.5 ? 1 : a < 0.8 ? 2 : 3, cx + Math.sin(i * 1.7) * rem * 0.1, cy - rem * 2.1 * a, rem * (0.85 - a * 0.66), 0.62); }
    else {
      this.emit += dt * 62 * size;
      while (this.emit > 1) { this.emit--; this.parts.push({ x: (Math.random() - 0.5) * rem * 0.42, y: (Math.random() - 0.5) * rem * 0.2, vx: (Math.random() - 0.5) * rem * 1.6, vy: -rem * (3.4 + Math.random() * 2.8) * size, age: 0, life: 0.28 + Math.random() * 0.3, r: rem * (0.78 + Math.random() * 0.4) * size, spark: false }); }
      if (Math.random() < dt * (1.4 + Math.abs(v) / 22)) this.parts.push({ x: 0, y: -rem * 0.3, vx: -v * 0.25 + (Math.random() - 0.5) * rem * 6, vy: -rem * (3 + Math.random() * 7), age: 0, life: 0.4 + Math.random() * 0.8, r: rem * (0.05 + Math.random() * 0.07), spark: true });
    }
    let n = 0;
    for (const p of this.parts) {
      p.age += dt; if (p.age >= p.life) continue; this.parts[n++] = p;
      const a = p.age / p.life;
      if (p.spark) { p.vy += rem * 26 * dt; p.vx *= 1 - dt * 1.2; } else p.vx += (-v * 0.9 - p.vx * 2) * dt * 3 + Math.sin(now * 11 + p.life * 40) * rem * 5 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.spark) { const s = p.r * (1 - a * 0.6); g.globalAlpha = 1 - a * a; g.strokeStyle = a < 0.4 ? RAMP[0]! : RAMP[1]!; g.lineWidth = s * 1.6; g.beginPath(); g.moveTo(cx + p.x, cy + p.y); g.lineTo(cx + p.x - p.vx * 0.022, cy + p.y - p.vy * 0.022); g.stroke(); }
      else spot(a < 0.18 ? 0 : a < 0.45 ? 1 : a < 0.78 ? 2 : 3, cx + p.x, cy + p.y, p.r * (1 - a * 0.72), 0.52 * (1 - a * a));
    }
    this.parts.length = n;
    spot(0, cx, cy - rem * 0.25, rem * 0.62 * size, 0.95); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
}
