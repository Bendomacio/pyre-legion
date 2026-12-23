/** The PoE2 1.0 passive tree as a constellation that ignites along the build's path. Owns one canvas and one hover card. */
import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import '@fontsource/grenze-gotisch/latin-600.css';
import './tree.css';
import type { BuildData } from '../contracts/schema';
import type { PassiveTree } from '../contracts/app';
import { Camera, type View } from './camera';
import { crimson } from './classify';
import { decode, edgePoint, isAsc, isNamed, Kind, type RawTree, type Tree } from './graph';
import { Glyphs, placeLabels, slotBox, type Box, type LabelIn } from './labels';
import { makePlan, type Plan } from './plan';
import { flameSize, MAX_SPARKS, radiusOf, Renderer, TEX_W, type Frame } from './renderer';

export { classify, FLAME_RULE } from './classify';
export { pointsAt } from './plan';

const BODY = '"Barlow Semi Condensed", "Arial Narrow", sans-serif', DISPLAY = '"Grenze Gotisch", serif';
const BONE = [0.925, 0.886, 0.812], ASH = [0.62, 0.585, 0.545], HOT = [1, 0.945, 0.812], ROSE = [1, 0.74, 0.76];
const SPEED = 420, MAX_BURN = 2.6, COOL = 2.6;          // tree units per second, longest ignition in seconds, cooling time constant
const MAX_STEPS = 256, MAX_TEXT = 420;

interface Shown { alpha: number; slot: number; on: boolean; }
export interface TreeDebug { fps: number; cpuMs: number; gpuMs: number; view: View; labels: { text: string; box: Box }[]; thread: number[]; lit: number; running: boolean; frames: number; }

class BurningTree implements PassiveTree {
  private host!: HTMLElement; private root!: HTMLDivElement; private canvas!: HTMLCanvasElement; private card!: HTMLDivElement; private live!: HTMLDivElement;
  private tree!: Tree; private plan: Plan = { steps: [], warnings: [] }; private r!: Renderer; private glyphs!: Glyphs; private data!: BuildData;
  private cam = new Camera(); private dpr = 1; private abort = new AbortController(); private ro?: ResizeObserver; private motion = matchMedia('(prefers-reduced-motion: reduce)');
  private active = true; private ready = false; private raf = 0; private last = 0; private time = 0; private dirty = true; private focused = true; private awake = 0; private lost = false;
  private level = 1; private goal: 'path' | 'all' | number = 'path'; private following = true;
  // fire simulation, one entry per plan step
  private prog = new Float32Array(MAX_STEPS); private heat = new Float32Array(MAX_STEPS); private flash = new Float32Array(MAX_STEPS).fill(9);
  private kids: number[][] = []; private stepOf = new Map<number, number>(); private burning = false; private lightAge = 1; private newest = -1; private next = -1;
  private near: { step: number; w: number; dx: number; dy: number }[][] = [];
  private light!: Uint8Array; private flags!: Uint8Array; private stepData = new Float32Array(256 * 2 * 4);
  private flames = new Float32Array(MAX_STEPS * 8); private rings = new Float32Array(4 * 4600); private text = new Float32Array(MAX_TEXT * 12);
  private sparkAt = 0; private spark = new Float32Array(8);
  private hover = -1; private pinned = -1; private query = ''; private matches: number[] = []; private grid = new Map<number, number[]>();
  private shown = new Map<number, Shown>(); private thread: number[] = []; private boxes: { text: string; box: Box }[] = [];
  private pointers = new Map<number, { x: number; y: number; t: number }>(); private drag = { moved: 0, vx: 0, vy: 0, pinch: 0, far: false };
  private stat = { fps: 0, cpu: 0, frames: 0 };

  async mount(host: HTMLElement, data: BuildData): Promise<void> {
    this.host = host; this.data = data;
    const raw = JSON.parse((await import('./tree.json?raw')).default) as RawTree;
    if (this.abort.signal.aborted) return;
    this.tree = decode(raw);
    const t = this.tree;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    this.root = document.createElement('div'); this.root.className = 'pt-root';
    this.canvas = document.createElement('canvas'); this.canvas.className = 'pt-canvas'; this.canvas.tabIndex = 0;
    this.canvas.setAttribute('role', 'application'); this.canvas.setAttribute('aria-label', 'Passive tree. Left and right arrows step along the path, up and down jump between notables.');
    this.card = document.createElement('div'); this.card.className = 'pt-card';
    this.live = document.createElement('div'); this.live.className = 'pt-live'; this.live.setAttribute('aria-live', 'polite');
    this.root.append(this.canvas, this.card, this.live); host.append(this.root);
    this.light = new Uint8Array(TEX_W * Math.ceil(t.count / TEX_W) * 4); this.flags = new Uint8Array(this.light.length);
    for (let i = 0; i < t.count; i++) { const c = this.cell(t.x[i], t.y[i]), l = this.grid.get(c); if (l) l.push(i); else this.grid.set(c, [i]); }
    this.r = new Renderer(this.canvas, t); this.glyphs = new Glyphs(this.r);
    this.setPlan(makePlan(t, data));
    this.listen(); this.resize(); this.cam.goto(this.frameFor(this.goal), true);
    this.ready = true; this.kick();
    const fonts = [`600 16px ${BODY}`, `500 16px ${BODY}`, `600 40px ${DISPLAY}`].map(f => document.fonts.load(f, 'Infernalist'));
    void Promise.allSettled(fonts).then(() => { this.glyphs.clear(); this.kick(); });
  }
  setLevel(level: number, animate = true): void {
    this.level = level;
    if (!this.ready) return;
    if (!animate || this.motion.matches) this.settle();
    this.markNext(); this.burning = true;
    if (this.following && this.goal === 'path') { const v = this.frameFor('path'), c = this.cam.target; if (Math.abs(Math.log(v.k / c.k)) > 0.04 || Math.hypot(v.x - c.x, v.y - c.y) * c.k > 24) this.cam.goto(v, !animate || this.motion.matches); }
    if (this.pinned >= 0) this.showCard(this.pinned);
    this.kick();
  }
  focus(target: 'path' | 'all' | number): void {
    if (typeof target === 'number' && this.ready && !this.tree.index.has(target)) { console.warn(`[tree] focus: node ${target} is not on the Witch's tree`); return; }
    this.goal = target; this.following = true;
    if (!this.ready) return;
    this.pinned = typeof target === 'number' ? this.tree.index.get(target)! : -1; this.showCard(this.pinned);
    this.cam.goto(this.frameFor(target), this.motion.matches || !this.active); this.kick();
  }
  /** All words must match, in the name or the stats. Returns the number of nodes found; an empty query clears the search. */
  search(q: string): number {
    this.query = q.trim().toLowerCase(); this.matches = [];
    if (!this.ready) return 0;
    if (this.query) {
      const words = this.query.split(/\s+/), t = this.tree;
      for (let i = 0; i < t.count; i++) { if (t.kind[i] === Kind.ClassStart) continue; const s = `${t.name(i)}\n${t.stats(i).join('\n')}`.toLowerCase(); if (words.every(w => s.includes(w))) this.matches.push(i); }
      const v = this.matches.some(i => { const [x, y] = this.cam.toScreen(t.x[i], t.y[i]); const f = this.free; return x > f.x + 20 && y > f.y + 20 && x < f.x + f.w - 20 && y < f.y + f.h - 20; });
      if (this.matches.length && !v) { this.following = false; this.cam.goto(this.fit(this.matches, 0.8), this.motion.matches); }
    }
    this.lightAge = 1; this.kick(); return this.matches.length;
  }
  setActive(on: boolean): void {
    if (on === this.active) return;
    this.active = on;
    if (!this.ready) return;
    if (on) { this.ro?.observe(this.root); this.resize(); this.kick(); }
    else { cancelAnimationFrame(this.raf); this.raf = 0; this.ro?.disconnect(); this.pointers.clear(); this.hover = -1; this.showCard(this.pinned); }
  }
  /** Panels covering the canvas, in CSS px from each edge. Views are framed, and names placed, in what is left. */
  setInsets(px: { left: number; right: number; top: number; bottom: number }): void {
    const p = this.insets; if (p.left === px.left && p.right === px.right && p.top === px.top && p.bottom === px.bottom) return;
    this.insets = { left: px.left, right: px.right, top: px.top, bottom: px.bottom };
    if (!this.ready) return;
    this.limits(); if (this.following) this.cam.goto(this.frameFor(this.goal), this.motion.matches || !this.active);
    this.kick();
  }
  private insets = { left: 0, right: 0, top: 0, bottom: 0 };
  private get free(): Box {
    const { left, right, top, bottom } = this.insets, { w, h } = this.cam, fw = Math.max(Math.min(160, w), w - left - right), fh = Math.max(Math.min(160, h), h - top - bottom);
    return { x: Math.max(0, Math.min(left, w - fw)), y: Math.max(0, Math.min(top, h - fh)), w: fw, h: fh };
  }
  private limits(): void { const f = this.free; this.cam.min = (Math.min(f.w, f.h) / 26800) * 0.75; }
  /** The view that puts a tree point at the middle of the free area. */
  private centred(x: number, y: number, k: number): View { const f = this.free; k = Math.max(this.cam.min, Math.min(this.cam.max, k)); return { x: x - (f.x + f.w / 2 - this.cam.w / 2) / k, y: y - (f.y + f.h / 2 - this.cam.h / 2) / k, k }; }
  dispose(): void { this.abort.abort(); this.active = false; cancelAnimationFrame(this.raf); this.raf = 0; this.ro?.disconnect(); if (this.ready) { this.r.dispose(); this.root.remove(); } this.ready = false; }
  /** Measurements for tests and the dev page. */
  debug(): TreeDebug { return { fps: this.stat.fps, cpuMs: this.stat.cpu, gpuMs: this.r.gpuMs, view: { x: this.cam.x, y: this.cam.y, k: this.cam.k }, labels: this.boxes, thread: this.thread, lit: this.plan.steps.filter((s, i) => s.asc >= 0 && this.prog[i] >= 1).length, running: this.raf !== 0, frames: this.stat.frames }; }
  screenOf(id: number): [number, number] { const i = this.tree.index.get(id)!; return this.cam.toScreen(this.tree.x[i], this.tree.y[i]); }

  // ---- plan and fire ------------------------------------------------------------------------------------------------
  private setPlan(plan: Plan): void {
    if (plan.steps.length > MAX_STEPS) { console.warn(`[tree] ${plan.steps.length} nodes in the build; only the first ${MAX_STEPS} are drawn`); plan.steps.length = MAX_STEPS; }
    this.plan = plan; const t = this.tree;
    if (plan.warnings.length) console.warn(`[tree] build data has ${plan.warnings.length} problem(s):\n  ${plan.warnings.join('\n  ')}`);
    this.kids = plan.steps.map(() => []); this.stepOf = new Map(plan.steps.map((s, i) => [s.node, i]));
    plan.steps.forEach((s, i) => { if (s.parent >= 0) this.kids[s.parent].push(i); });
    // the four nearest path nodes light each piece of iron
    this.near = Array.from({ length: t.count }, (_, i) => plan.steps.map((s, step) => { const dx = t.x[s.node] - t.x[i], dy = t.y[s.node] - t.y[i], d = Math.hypot(dx, dy); return { step, w: Math.exp(-(d * d) / 180000), dx: dx / (d || 1), dy: dy / (d || 1) }; })
      .filter(n => n.w > 0.02).sort((a, b) => b.w - a.w).slice(0, 4));
    this.r.setPlan(plan); this.markNext(); this.burning = true; this.lightAge = 1;
  }
  private markNext(): void {
    this.newest = this.next = -1; let lo = 0, hi = Infinity;
    this.plan.steps.forEach((s, i) => { if (s.level <= this.level) { if (s.level >= lo && s.asc >= 0) { lo = s.level; this.newest = i; } } else if (s.level < hi && s.asc >= 0) { hi = s.level; this.next = i; } });
  }
  private settle(): void { this.plan.steps.forEach((s, i) => { this.prog[i] = s.level <= this.level ? 1 : 0; this.heat[i] = 0; this.flash[i] = 9; }); this.lightAge = 1; }
  /** Fire spreads along connections from every lit node at once; going back down it dies from the tips. */
  private burn(dt: number): boolean {
    const { steps } = this.plan, n = steps.length; let busy = false, up = 0, down = 0; const rem = new Float32Array(n), back = new Float32Array(n);
    const len = (i: number): number => (steps[i].edge >= 0 ? this.tree.edges[steps[i].edge].len : 120);
    for (let i = 0; i < n; i++) if (steps[i].level <= this.level) { rem[i] = (1 - this.prog[i]) * len(i) + (steps[i].parent >= 0 ? rem[steps[i].parent] : 0); up = Math.max(up, rem[i]); }
    for (let i = n - 1; i >= 0; i--) if (steps[i].level > this.level) { let m = 0; for (const c of this.kids[i]) m = Math.max(m, back[c]); back[i] = this.prog[i] * len(i) + m; down = Math.max(down, back[i]); }
    const vUp = this.vUp = Math.max(SPEED, up / MAX_BURN, up > 0 ? this.vUp : 0), vDown = this.vDown = Math.max(1100, down / 0.9, down > 0 ? this.vDown : 0);
    if (!up) this.vUp = 0; if (!down) this.vDown = 0;
    for (let i = 0; i < n; i++) {
      const s = steps[i], l = len(i);
      if (s.level <= this.level) {
        if (this.prog[i] < 1 && (s.parent < 0 || this.prog[s.parent] >= 1)) {
          this.prog[i] = Math.min(1, this.prog[i] + (vUp * dt) / l); busy = true;
          if (Math.random() < dt * 60) this.emitOn(i, 1);
          if (this.prog[i] >= 1) { this.heat[i] = 1; this.flash[i] = 0; this.emitOn(i, isNamed(this.tree.kind[s.node]) ? 26 : 6); }
        } else if (this.prog[i] < 1) busy = true;
      } else if (this.prog[i] > 0) { busy = true; if (this.kids[i].every(c => this.prog[c] <= 0)) { this.prog[i] = Math.max(0, this.prog[i] - (vDown * dt) / l); this.heat[i] = 0; } }
      const floor = i === this.newest ? 0.8 : 0, h = this.heat[i];
      if (this.prog[i] >= 1 && Math.abs(h - floor) > 0.004) { this.heat[i] = floor + (h - floor) * Math.exp(-dt / COOL); busy = true; }
      if (this.flash[i] < 1.3) { this.flash[i] += dt; busy = true; }
    }
    return busy;
  }
  private vUp = 0; private vDown = 0;
  private emitOn(i: number, n: number): void {
    const s = this.plan.steps[i], t = this.tree; let x = t.x[s.node], y = t.y[s.node];
    if (this.prog[i] < 1 && s.edge >= 0) { const e = t.edges[s.edge]; [x, y] = edgePoint(t, e, e.b === s.node ? this.prog[i] : 1 - this.prog[i]); }
    const cr = crimson(s.flame), big = n > 10 ? 1.8 : 1;
    for (let j = 0; j < n; j++) {
      const a = Math.random() * 6.283, v = (30 + Math.random() * 110) * big, d = this.spark;
      d[0] = x; d[1] = y; d[2] = this.time; d[3] = 0.5 + Math.random() * 1.1 * big; d[4] = Math.cos(a) * v; d[5] = Math.sin(a) * v - 40; d[6] = 2 + Math.random() * 3.4; d[7] = cr === 0.5 ? Math.round(Math.random()) : cr;
      this.r.setSpark(this.sparkAt, d); this.sparkAt = (this.sparkAt + 1) % MAX_SPARKS;
    }
  }
  /** Uploads fire state: step texture, node flags, and the light the fire throws on nearby iron. */
  private pushState(): void {
    const { steps } = this.plan, d = this.stepData, t = this.tree, L = this.light, F = this.flags;
    F.fill(0); const cr = steps.map(s => crimson(s.flame));
    if (this.query) for (const m of this.matches) F[m * 4 + 3] = 255;
    steps.forEach((s, i) => {
      const o = i * 4, q = 1024 + o, p = s.parent; d[o] = this.prog[i]; d[o + 1] = this.heat[i]; d[o + 2] = p >= 0 ? cr[p] : cr[i]; d[o + 3] = cr[i]; d[q] = 1;
      const f = s.node * 4; F[f] = this.prog[i] >= 1 ? Math.min(255, this.flash[i] * 900) : 0; F[f + 1] = cr[i] * 255; F[f + 2] = 255;
    });
    const w = t.start * 4; F[w] = 255; F[w + 2] = 255;
    this.r.setSteps(d); this.r.setFlags(F);
    if (this.lightAge > 0.06) {
      this.lightAge = 0;
      for (let i = 0; i < t.count; i++) {
        let a = 0, c = 0, x = 0, y = 0;
        for (const n of this.near[i]) { const lit = this.prog[n.step] >= 1 ? n.w * (0.8 + 0.4 * this.heat[n.step]) : 0; a += lit; c += lit * cr[n.step]; x += lit * n.dx; y += lit * n.dy; }
        const m = Math.hypot(x, y) || 1, o = i * 4; L[o] = Math.min(1, a) * 255; L[o + 1] = a ? (c / a) * 255 : 0; L[o + 2] = 127.5 + (x / m) * 127; L[o + 3] = 127.5 + (y / m) * 127;
      }
      this.r.setNodes(L);
    }
  }

  // ---- views --------------------------------------------------------------------------------------------------------
  private fit(nodes: number[], maxK: number, pad = 0): View {
    const t = this.tree; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of nodes) { const r = radiusOf(t, n) + pad; x0 = Math.min(x0, t.x[n] - r); x1 = Math.max(x1, t.x[n] + r); y0 = Math.min(y0, t.y[n] - r); y1 = Math.max(y1, t.y[n] + r); }
    const { w, h } = this.free, narrow = w < 600, mx = narrow ? 10 : Math.min(110, w * 0.13), my = narrow ? 26 : Math.min(80, h * 0.1);
    const v = this.centred((x0 + x1) / 2, (y0 + y1) / 2, Math.min(maxK, (w - 2 * mx) / (x1 - x0), (h - 2 * my) / (y1 - y0)));
    // a tall phone has height to spare: hang the path from the top and let the rest of the tree fill what is below
    if (narrow) v.y += Math.max(0, h / 2 - my - ((y1 - y0) / 2) * v.k) / v.k;
    return v;
  }
  private frameFor(target: 'path' | 'all' | number): View {
    const t = this.tree, { w, h } = this.free, { steps } = this.plan;
    if (typeof target === 'number') { const i = t.index.get(target)!; return this.centred(t.x[i], t.y[i], Math.max(0.35, Math.min(1.5, Math.min(w, h) / 640))); }
    if (target === 'all') return this.centred(0, 0, Math.min(w, h) / 26800);
    // everything lit, the next few to come, and the ascendancy once it burns
    const list = [t.start]; let coming = 0, asc = false;
    steps.forEach(s => { if (s.asc !== 0) { asc ||= s.level <= this.level; return; } if (s.level <= this.level || coming++ < 8) list.push(s.node); });
    if (asc || !steps.length) for (let i = 0; i < t.count; i++) if (isAsc(t.kind[i])) list.push(i);
    return this.fit(list, 0.62, w < 600 ? 40 : 90);
  }

  // ---- frame --------------------------------------------------------------------------------------------------------
  private kick(): void { this.dirty = true; if (!this.raf && this.active && this.ready && !document.hidden && !this.lost) { this.last = 0; this.raf = requestAnimationFrame(this.frame); } }
  private frame = (now: number): void => {
    this.raf = 0; if (!this.active || !this.ready || this.lost) return;
    const t0 = performance.now(), gap = this.last ? now - this.last : 16.7, dt = Math.min(0.05, gap / 1000), still = this.motion.matches; this.last = now;
    if (!still) this.time += dt; this.dirty = false; this.stat.frames++; this.stat.fps += (1000 / Math.max(1, gap) - this.stat.fps) * 0.08;
    this.cam.step(dt); const moving = this.cam.moving;
    if (still) this.settle();
    if (this.burning) this.burning = this.burn(dt) && !still;
    this.lightAge += dt; if (this.burning || this.lightAge > 0.06) this.pushState();
    // idle embers rise from the hottest node and the notables
    const ambient = !still && (this.focused || now < this.awake);
    if (ambient && this.newest >= 0 && this.prog[this.newest] >= 1 && Math.random() < dt * 7) this.emitOn(this.newest, 1);
    if (ambient && Math.random() < dt * 9) { const i = (Math.random() * this.plan.steps.length) | 0; if (this.prog[i] >= 1 && isNamed(this.tree.kind[this.plan.steps[i].node])) this.emitOn(i, 1); }
    this.r.draw(this.compose(dt, still)); this.placeCard();
    this.stat.cpu += (performance.now() - t0 - this.stat.cpu) * 0.08;
    if (ambient || this.burning || moving || this.dirty || this.fading) { if (!document.hidden) this.raf = requestAnimationFrame(this.frame); } else this.last = 0;
  };
  private fading = false;
  private compose(dt: number, still: boolean): Frame {
    const t = this.tree, { cam } = this, { steps } = this.plan, fl = this.flames; let n = 0;
    const flame = (i: number, lit: number, heat: number, cr: number, flash: number): void => { fl.set([t.x[i], t.y[i], radiusOf(t, i), lit, heat, cr, flash, flameSize(t, i)], n++ * 8); };
    if (steps.length) flame(t.start, 1, this.newest < 0 ? 0.9 : 0.25, 0, 9);
    steps.forEach((s, i) => { if (this.prog[i] >= 1 && n < MAX_STEPS) flame(s.node, 1, this.heat[i], crimson(s.flame), this.flash[i]); });
    const rg = this.rings; let rn = 0; const ring = (i: number, s: number): void => { rg.set([t.x[i], t.y[i], radiusOf(t, i), s], rn++ * 4); };
    if (this.query) for (const m of this.matches) ring(m, 2);
    if (this.next >= 0) ring(steps[this.next].node, 1);
    if (this.hover >= 0) ring(this.hover, 0); if (this.pinned >= 0 && this.pinned !== this.hover) ring(this.pinned, 0);
    const lit = new Float32Array(8); let pts = 0, wake = 0;
    steps.forEach((s, i) => { if (s.asc === -1) wake = this.prog[i]; else if (s.asc > 0) { if (s.asc <= 8) lit[s.asc - 1] = this.prog[i]; pts = Math.max(pts, s.asc); } });
    return { cx: cam.x, cy: cam.y, k: cam.k, dpr: this.dpr, time: this.time, dim: this.query ? 0.38 : 1, flames: fl, flameCount: n, rings: rg, ringCount: rn, text: this.text, textCount: this.labels(dt, still), ascPoints: 8, ascLit: lit, wake };
  }

  // ---- labels -------------------------------------------------------------------------------------------------------
  private labels(dt: number, still: boolean): number {
    const t = this.tree, { cam, dpr } = this, { steps } = this.plan, area = this.free, small = area.w < 600, few = small && cam.k < 0.12 && !this.query, px = small ? 14 : cam.w > 2200 ? 17 : 15.5;
    let n = 0; const out = this.text;
    const sprite = (text: string, font: string, size: number, x: number, y: number, c: number[], a: number): void => {      // x, y = top left in CSS px
      if (n >= MAX_TEXT || a <= 0.01) return; const g = this.glyphs.get(text, font, size, dpr); if (!g) return;
      out.set([Math.round(x * dpr) - g.pad, Math.round(y * dpr) - g.pad, g.w, g.h, g.x, g.y, g.w, g.h, c[0], c[1], c[2], a], n++ * 12);
    };
    const size = px * dpr, font = `600 ${size}px ${BODY}`;
    const sees = (i: number): boolean => { const [x, y] = cam.toScreen(t.x[i], t.y[i]); return x > -40 && y > -40 && x < cam.w + 40 && y < cam.h + 40; };
    const solid: Box[] = [], soft: number[] = [];
    // name of the ascendancy, inside the emblem
    const ts = Math.min(96, Math.round((165 * cam.k) / 3) * 3);
    if (ts >= 15) { const g = this.glyphs.get(t.ascName, `600 ${ts * dpr}px ${DISPLAY}`, ts * dpr, dpr); if (g) { const w = (g.w - 2 * g.pad) / dpr, [x, y] = cam.toScreen(0, 640); sprite(t.ascName, `600 ${ts * dpr}px ${DISPLAY}`, ts * dpr, x - w / 2, y, this.plan.steps.some((s, i) => s.asc === -1 && this.prog[i] >= 1) ? BONE : ASH, 1); solid.push({ x: x - w / 2, y, w, h: ts * 1.2 }); } }
    // order numerals on the ascendancy
    const ns = Math.min(30, Math.max(12, 52 * cam.k));
    if (cam.k > 0.1) for (const s of steps) if (s.asc > 0 && sees(s.node)) {
      const f = `600 ${Math.round(ns * dpr)}px ${BODY}`, g = this.glyphs.get(String(s.asc), f, Math.round(ns * dpr), dpr); if (!g) continue;
      const [x, y] = cam.toScreen(t.x[s.node], t.y[s.node]), r = radiusOf(t, s.node) * cam.k, w = (g.w - 2 * g.pad) / dpr, bx = x + r * 0.78, by = y - r * 0.9 - ns * 0.55;
      sprite(String(s.asc), f, Math.round(ns * dpr), bx, by, s.level <= this.level ? HOT : ASH, 1); solid.push({ x: bx, y: by, w, h: ns * 1.1 });
    }
    // who may speak, most important first
    const want = new Map<number, number>(); const ask = (i: number, p: number): void => { if (sees(i)) want.set(i, Math.max(p, want.get(i) ?? 0)); };
    steps.forEach((s, i) => {
      const k = t.kind[s.node], on = s.level <= this.level; if (s.asc === -1) return;
      if (isNamed(k)) ask(s.node, k === Kind.AscNotable ? (on ? 1000 : 740) - s.asc * 12 : (on ? 600 : 400) + (i === this.newest ? 200 : 0) + (on ? i * 0.4 : -Math.min(200, s.level))); else soft.push(...cam.toScreen(t.x[s.node], t.y[s.node]));
    });
    // the lit thread, as points: names keep off it, strictly so in the small whole-path view
    const thread: number[] = [];
    steps.forEach((s, i) => { if (s.edge < 0 || this.prog[i] <= 0) return; const e = t.edges[s.edge], m = Math.min(60, Math.ceil((e.len * cam.k) / 7)); for (let j = 0; j <= m; j++) { const [x, y] = cam.toScreen(...edgePoint(t, e, j / m)); if (x > -200 && y > -40 && x < cam.w + 200 && y < cam.h + 40) thread.push(x, y); } });
    if (!few) soft.push(...thread);
    if (few) {                                                 // keystones, then the ascendancy, then what is nearest the burning head
      let head = t.start; for (const s of steps) if (s.asc === 0 && s.level <= this.level) head = s.node;
      for (const i of [...want.keys()]) { const k = t.kind[i]; want.set(i, k === Kind.Keystone ? 3000 : k === Kind.AscNotable ? 2000 - this.stepOf.get(i)! : 1000 - Math.min(800, Math.hypot(t.x[i] - t.x[head], t.y[i] - t.y[head]) / 18)); }
    }
    if (this.query && this.matches.length <= 400) for (const m of this.matches) if (isNamed(t.kind[m]) || this.matches.length <= 60) ask(m, isNamed(t.kind[m]) ? 1200 : 1100);
    if (cam.k > 0.2 && !this.query) {
      const [x0, y0] = cam.toWorld(0, 0), [x1, y1] = cam.toWorld(cam.w, cam.h);
      this.each(x0, y0, x1, y1, i => { const k = t.kind[i]; if (k === Kind.ClassStart || k === Kind.AscStart) return; if (isNamed(k) ? cam.k > 0.24 || k === Kind.Keystone : cam.k > (k === Kind.Attribute ? 1.25 : 0.8)) ask(i, isNamed(k) ? 120 : 20); });
    }
    if (this.pinned >= 0) want.delete(this.pinned); if (this.hover >= 0) want.delete(this.hover);                        // the card already names it
    const card = this.cardBox; if (card) solid.push(card);
    for (const [i, p] of want) if (p >= 100) { const [x, y] = cam.toScreen(t.x[i], t.y[i]), r = radiusOf(t, i) * cam.k * 0.9; solid.push({ x: x - r, y: y - r, w: 2 * r, h: 2 * r }); }
    const ids = [...want].map(([i, p]) => ({ i, p: p + (this.shown.get(i)?.on ? 8 : 0) })).sort((a, b) => b.p - a.p || a.i - b.i).slice(0, 220);
    const items: LabelIn[] = [];
    for (const { i } of ids) { const g = this.glyphs.get(t.name(i), font, size, dpr); if (!g) continue; const [x, y] = cam.toScreen(t.x[i], t.y[i]), s = this.shown.get(i);
      items.push({ id: i, x, y, r: Math.max(3, radiusOf(t, i) * cam.k), w: (g.w - 2 * g.pad) / dpr, h: px * 1.16, slot: s?.slot ?? -1, shown: !!s?.on, side: isAsc(t.kind[i]) ? Math.sign(t.x[i]) : 0 }); }
    const max = few ? 9 : cam.k > 0.24 ? 140 : Math.max(9, Math.min(44, (area.w * area.h) / 21000)), slots = placeLabels(items, solid, soft, area, max, few ? thread : [], cam.k > 0.24 ? [] : steps.flatMap(s => (isNamed(t.kind[s.node]) ? cam.toScreen(t.x[s.node], t.y[s.node]) : [])));
    this.thread = thread; this.boxes = []; this.fading = false;
    items.forEach((it, j) => { const s = this.shown.get(it.id) ?? { alpha: 0, slot: -1, on: false }; s.on = slots[j] >= 0; if (s.on) s.slot = slots[j]; this.shown.set(it.id, s); if (s.on) this.boxes.push({ text: t.name(it.id), box: slotBox(it, s.slot) }); });
    const live = new Map(items.map(it => [it.id, it]));
    for (const [id, s] of this.shown) {
      const it = live.get(id); if (!it) s.on = false;
      s.alpha = still ? (s.on ? 1 : 0) : Math.max(0, Math.min(1, s.alpha + (s.on ? dt / 0.16 : -dt / 0.07)));
      if (s.on ? s.alpha < 1 : s.alpha > 0) this.fading = true;
      if (!s.on && s.alpha <= 0) { this.shown.delete(id); continue; }
      if (!it || s.slot < 0) continue;
      const b = slotBox(it, s.slot), st = this.stepOf.get(id), step = st === undefined ? null : steps[st], lit = st !== undefined && this.prog[st] >= 1;
      const dimmed = this.query && !this.matches.includes(id) ? 0.3 : 1;
      sprite(t.name(id), font, size, b.x, b.y, !step ? (this.query && dimmed === 1 ? BONE : ASH) : st === this.newest && lit ? HOT : lit ? (step.flame === 'legion' ? ROSE : BONE) : ASH, s.alpha * dimmed * (step ? 1 : 0.85));
    }
    return n;
  }

  // ---- hover card ---------------------------------------------------------------------------------------------------
  private cardBox: Box | null = null; private cardFor = -1;
  private showCard(i: number): void {
    const { card } = this; this.cardFor = i;
    if (i < 0) { card.classList.remove('is-on'); this.cardBox = null; return; }
    const t = this.tree, st = this.stepOf.get(i), s = st === undefined ? null : this.plan.steps[st], el = (tag: string, text: string): HTMLElement => { const e = document.createElement(tag); e.textContent = text; return e; };
    const lines = t.stats(i), when = s && s.asc >= 0 ? `${s.level <= this.level ? 'Taken' : 'Take it'} at level ${s.level}${s.asc > 0 ? `, point ${s.asc} of 8` : ''}`
      : t.anoint.has(i) ? 'Only from an anointed amulet' : t.kind[i] === Kind.ClassStart || t.kind[i] === Kind.AscStart ? (i === t.start || i === t.ascStart ? 'Your start' : 'Another class starts here') : 'Not on our path';
    card.replaceChildren(el('b', t.name(i)), ...lines.map(l => el('p', l)), el('small', when));
    if (s) card.dataset.flame = s.flame; else delete card.dataset.flame;
    card.classList.add('is-on'); this.live.textContent = [t.name(i), ...lines, when].join('. ');
    this.placeCard();
  }
  private placeCard(): void {
    const i = this.cardFor; if (i < 0) return;
    const { cam, card } = this, w = card.offsetWidth, h = card.offsetHeight, r = Math.max(8, radiusOf(this.tree, i) * cam.k * 1.25), [x, y] = cam.toScreen(this.tree.x[i], this.tree.y[i]);
    let bx: number, by: number;
    const f = this.free, right = f.x + f.w, bottom = f.y + f.h;
    if (f.w < 600) { bx = f.x + (f.w - w) / 2; by = y > f.y + f.h * 0.62 ? f.y + 14 : bottom - h - 14; }
    else { bx = x + r + 14; if (bx + w > right - 12) bx = x - r - 14 - w; bx = Math.max(f.x + 12, Math.min(right - w - 12, bx)); by = Math.max(f.y + 12, Math.min(bottom - h - 12, y - h * 0.35)); }
    card.style.transform = `translate(${Math.round(bx)}px, ${Math.round(by)}px)`; this.cardBox = { x: bx, y: by, w, h };
  }

  // ---- input --------------------------------------------------------------------------------------------------------
  private cell(x: number, y: number): number { return Math.floor(x / 400 + 64) * 256 + Math.floor(y / 400 + 64); }
  private each(x0: number, y0: number, x1: number, y1: number, fn: (i: number) => void): void {
    const a = Math.max(0, Math.floor(x0 / 400 + 64)), b = Math.min(127, Math.floor(x1 / 400 + 64)), c = Math.max(0, Math.floor(y0 / 400 + 64)), d = Math.min(127, Math.floor(y1 / 400 + 64));
    for (let gx = a; gx <= b; gx++) for (let gy = c; gy <= d; gy++) for (const i of this.grid.get(gx * 256 + gy) ?? []) fn(i);
  }
  private pick(px: number, py: number, reach: number): number {
    const t = this.tree, [x, y] = this.cam.toWorld(px, py), k = this.cam.k, m = Math.max(100, reach / k); let best = -1, score = Infinity;
    this.each(x - m, y - m, x + m, y + m, i => {
      const d = Math.hypot(t.x[i] - x, t.y[i] - y) * k, r = radiusOf(t, i) * k; if (d > Math.max(r * 1.1, reach)) return;
      const s = d - (this.stepOf.has(i) ? 6 : 0) - (isNamed(t.kind[i]) ? 3 : 0); if (s < score) { score = s; best = i; }
    });
    return best;
  }
  private setHover(i: number): void { if (i === this.hover) return; this.hover = i; this.canvas.classList.toggle('is-node', i >= 0); this.showCard(i >= 0 ? i : this.pinned); this.kick(); }
  private stepTo(dir: number, named: boolean): void {
    const { steps } = this.plan; if (!steps.length) return;
    let i = this.pinned >= 0 ? this.stepOf.get(this.pinned) ?? this.newest : dir > 0 ? this.newest - 1 : this.newest + 1;
    do i += dir; while (i >= 0 && i < steps.length && (steps[i].asc < 0 || (named && !isNamed(this.tree.kind[steps[i].node]))));
    if (i < 0 || i >= steps.length) return;
    const n = steps[i].node, t = this.tree; this.pinned = n; this.hover = -1; this.following = false; this.showCard(n);
    this.cam.goto(this.centred(t.x[n], t.y[n], Math.max(0.3, this.cam.target.k)), this.motion.matches); this.kick();
  }
  private listen(): void {
    const c = this.canvas, o = { signal: this.abort.signal }, at = (e: MouseEvent): [number, number] => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    this.ro = new ResizeObserver(() => { this.resize(); this.kick(); }); if (this.active) this.ro.observe(this.root);
    c.addEventListener('wheel', e => { e.preventDefault(); if (!this.active) return; const [x, y] = at(e), d = e.deltaY * (e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? 400 : 1);
      this.following = false; this.cam.zoomBy(Math.exp(-Math.max(-240, Math.min(240, d)) * (e.ctrlKey ? 0.008 : 0.0019)), x, y, this.motion.matches); this.kick(); }, { ...o, passive: false });
    c.addEventListener('pointerdown', e => { if (!this.active || e.button > 1) return; c.setPointerCapture(e.pointerId); const [x, y] = at(e); this.pointers.set(e.pointerId, { x, y, t: e.timeStamp }); this.cam.stop();
      if (this.pointers.size === 1) this.drag = { moved: 0, vx: 0, vy: 0, pinch: 0, far: false }; else { const [a, b] = [...this.pointers.values()]; this.drag.far = true; this.drag.pinch = Math.hypot(a.x - b.x, a.y - b.y); } }, o);
    c.addEventListener('pointermove', e => {
      if (!this.active) return; const [x, y] = at(e), p = this.pointers.get(e.pointerId);
      if (!p) { if (e.pointerType !== 'touch') this.setHover(this.pick(x, y, 10)); if (!this.focused) { this.awake = performance.now() + 4000; this.kick(); } return; }
      const dx = x - p.x, dy = y - p.y, dt = Math.max(1, e.timeStamp - p.t) / 1000, d = this.drag; p.x = x; p.y = y; p.t = e.timeStamp;
      if (this.pointers.size === 1) {
        d.moved += Math.hypot(dx, dy); if (d.moved < 5 && !d.far) return;
        if (!d.far) { d.far = true; c.classList.add('is-drag'); this.setHover(-1); }
        this.following = false; this.cam.drag(dx, dy); const a = Math.min(1, dt * 18); d.vx += (dx / dt - d.vx) * a; d.vy += (dy / dt - d.vy) * a;
      } else {
        const [a, b] = [...this.pointers.values()], dist = Math.hypot(a.x - b.x, a.y - b.y); this.following = false;
        this.cam.drag(dx / 2, dy / 2); if (d.pinch) this.cam.zoomBy(dist / d.pinch, (a.x + b.x) / 2, (a.y + b.y) / 2, true); d.pinch = dist;
      }
      this.kick();
    }, o);
    const up = (e: PointerEvent): void => {
      if (!this.pointers.delete(e.pointerId)) return; const [x, y] = at(e), d = this.drag; d.pinch = 0; c.classList.remove('is-drag');
      if (this.pointers.size || e.type === 'pointercancel') return;
      if (!d.far) { const i = this.pick(x, y, e.pointerType === 'touch' ? 24 : 10); this.pinned = i === this.pinned ? -1 : i; this.hover = -1; this.showCard(this.pinned); this.kick(); }
      else { const p = e.timeStamp; if (!this.motion.matches && p - this.lastMove < 60) this.cam.fling(d.vx, d.vy); this.kick(); }
    };
    c.addEventListener('pointermove', e => { this.lastMove = e.timeStamp; }, o); c.addEventListener('pointerup', up, o); c.addEventListener('pointercancel', up, o);
    c.addEventListener('pointerleave', () => { if (!this.pointers.size) this.setHover(-1); }, o);
    c.addEventListener('dblclick', e => { if (!this.active) return; const [x, y] = at(e); this.following = false; this.cam.zoomBy(2.2, x, y, this.motion.matches); this.kick(); }, o);
    c.addEventListener('keydown', e => {
      if (!this.active || e.ctrlKey || e.metaKey || e.altKey) return; const mid = (f: number): void => { this.following = false; const a = this.free; this.cam.zoomBy(f, a.x + a.w / 2, a.y + a.h / 2, this.motion.matches); this.kick(); };
      const act: Record<string, () => void> = { ArrowRight: () => this.stepTo(1, false), ArrowLeft: () => this.stepTo(-1, false), ArrowUp: () => this.stepTo(1, true), ArrowDown: () => this.stepTo(-1, true),
        '+': () => mid(1.35), '=': () => mid(1.35), '-': () => mid(1 / 1.35), Home: () => this.focus('path'), End: () => this.focus('all'),
        Escape: () => { this.pinned = -1; this.hover = -1; this.showCard(-1); this.kick(); } };
      const f = act[e.key]; if (f) { e.preventDefault(); f(); }
    }, o);
    c.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; cancelAnimationFrame(this.raf); this.raf = 0; }, o);
    c.addEventListener('webglcontextrestored', () => { this.lost = false; this.r = new Renderer(c, this.tree); this.glyphs = new Glyphs(this.r); this.r.setPlan(this.plan); this.lightAge = 1; this.burning = true; this.kick(); }, o);
    // the player is in the game: hold a still, but keep answering setLevel and the mouse
    addEventListener('blur', () => { this.focused = false; }, o); addEventListener('focus', () => { this.focused = true; this.kick(); }, o);
    document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(this.raf); this.raf = 0; } else this.kick(); }, o);
    this.motion.addEventListener('change', () => this.kick(), o);
  }
  private lastMove = 0;
  private resize(): void {
    const w = this.root.clientWidth, h = this.root.clientHeight; if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio || 1, 2), W = Math.round(w * dpr), H = Math.round(h * dpr); if (this.dpr !== dpr) { this.dpr = dpr; this.glyphs?.clear(); }
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    const changed = this.cam.w !== w || this.cam.h !== h; this.cam.w = w; this.cam.h = h; this.limits();
    if (changed && this.following) this.cam.goto(this.frameFor(this.goal), true);
  }
}
export function createTree(): PassiveTree { return new BurningTree(); }
