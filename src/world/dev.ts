import { createWorld } from './index';
import { createArena } from '../arena/index';
import { data } from '../data/index';
import type { ArenaMode, ArenaSim, StationId } from '../contracts/app';
import { LEVELS } from './core/pipeline';
const w = createWorld(), ui = document.getElementById('ui')!, c = document.getElementById('c') as HTMLCanvasElement; const q = new URLSearchParams(location.search); if (q.has('noui')) ui.className = 'off'; w.autoFreeze = !q.has('nofreeze');
const st = document.createElement('div'); st.id = 'st'; ui.append(st); const btn = (t: string, f: () => void) => { const b = document.createElement('button'); b.textContent = t; b.onclick = f; ui.append(b); }; const range = (t: string, a: number, b: number, s: number, v: number, f: (x: number) => void) => { const l = document.createElement('label'), i = document.createElement('input'), o = document.createElement('span'); i.type = 'range'; i.min = `${a}`; i.max = `${b}`; i.step = `${s}`; i.value = `${v}`; o.textContent = `${t} ${v}`; i.oninput = () => { o.textContent = `${t} ${i.value}`; f(+i.value); }; l.append(o, i); ui.append(l); };
let sim: ArenaSim | null = null, last = performance.now(); const stageOf = (l: number) => data.stages.find((s) => l >= s.from && l <= s.to) ?? data.stages[data.stages.length - 1];
const fight = (mode: ArenaMode, lvl = 90, seed = 7) => { sim = createArena(data); w.arena.bind(sim); sim.start(mode, stageOf(lvl), seed); void w.goto('arena', { instant: true }); };
const tick = (n: number) => { const dt = Math.min(.05, (n - last) / 1000); last = n; if (sim && !(window as unknown as { hold?: boolean }).hold) sim.tick(dt); const s = w.stats(); st.textContent = `${s.fps} fps  gpu ${s.gpuMs?.toFixed(2) ?? '-'} ms  ${s.drawCalls} calls  ${s.particles} particles  tier ${w.level}`; requestAnimationFrame(tick); };
Object.assign(window, { world: w, data, fight, stageOf, LEVELS, getSim: () => sim, step: (n: number) => { for (let i = 0; i < n; i++) sim?.tick(1 / 60); } });
w.init(c, data, (p, l) => { document.title = `${Math.round(p * 100)}% ${l}`; }).then(() => {
  const lvl = +(q.get('level') ?? 60); w.setStage(stageOf(lvl), lvl); range('level', 1, 100, 1, lvl, (v) => w.setStage(stageOf(v), v)); range('ignite', 0, 1, .01, 0, (v) => w.ignite(v)); range('film', 0, 70, .05, 0, (v) => w.film.seek(v));
  btn('Play film', () => w.film.play()); btn('Stop film', () => w.film.stop()); for (const s of ['altar', 'ascent', 'arena', 'tree', 'armoury'] as StationId[]) btn(s, () => void w.goto(s)); btn('no skill', () => w.showSkill(null)); for (const s of data.skills) btn(s.id, () => w.showSkill(s.id)); for (const m of ['showreel', 'learn', 'free', 'boss'] as ArenaMode[]) btn(`arena ${m}`, () => fight(m)); LEVELS.forEach((_, i) => btn(`tier ${i}`, () => w.lockLevel(i))); btn('auto', () => w.lockLevel(null)); btn('companion', () => w.setQuality('companion')); btn('insets', () => w.setInsets({ left: 420, right: 0, top: 0, bottom: 160 }));
  (window as unknown as { up: boolean }).up = true; w.ready.then(() => { (window as unknown as { full: boolean }).full = true; }, console.error);
}, (e) => { console.error('init failed', e.code, e.message); });
requestAnimationFrame(tick);
