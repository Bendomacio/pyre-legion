/** Pyre Legion: the 3D world. createWorld() follows contracts/app.ts. */
import * as T from 'three';
import type { ArenaSim, FilmControl, Quality, StationId, Vec2, World } from '../contracts/app';
import { FILM_LENGTH } from '../contracts/film';
import type { BuildData, SkillId, Stage } from '../contracts/schema';
import { Actors, KINDS, type Kind } from './actors/actors';
import { ArenaRender } from './arena/view';
import { Frame } from './core/frame';
import { clamp, easeIO, lerp, mix3, smooth, wob, type V3 } from './core/math';
import { GRADE, LEVELS, Pipeline, type Grade } from './core/pipeline';
import { fsMat, loadBook, type BookKey, noiseTex, pass, stoneTex } from './core/tex';
import { makeGround } from './scene/ground';
import { SU } from './scene/materials';
import { Props } from './scene/props';
import { ALTAR, FORGE, makeRuins } from './scene/ruins';
import { makeRelics } from './scene/relics';
import { makeSky, SKY } from './scene/sky';
import { Film, HANDOVER } from './time/film';
import { GEAR_AT, restCam, Show, STATION, W, X } from './time/show';
import { choir } from './time/legion';
import type { Cam, View } from './time/types';

/** init() rejects with this. code: 'no-webgl' | 'context-lost' | 'load-failed'. After start-up a lost context fires 'world:lost' on the canvas. */
export class WorldError extends Error { constructor(public code: 'no-webgl' | 'context-lost' | 'load-failed', msg: string) { super(msg); this.name = 'WorldError'; } }
/** Extras beyond the contract, used by the dev page and offline renders. */
export interface WorldPlus extends World { /** the in-app motion setting: set it from the interface; 'auto' follows the system */ motion: 'auto' | 'less' | 'full'; /** every character and effect is in */ readonly ready: Promise<void>; /** the full-size set has replaced the half-size one (never on phones) */ readonly full: Promise<void>; readonly level: number; lockLevel(n: number | null): void; renderAt(t: number): void; debugSkill(t: number): void; autoFreeze: boolean; debug: { frame: Frame; actors: Actors; pipe: () => Pipeline | null; /** no letterbox, for stills */ clean: (b: boolean) => void; cam: (c: Cam | null) => void }; }
const HERO_ANCHOR: Record<string, V3> = { altar: [ALTAR[0], 2.6, ALTAR[2] - 1.4], moon: [-60, 90, -140], target: [X[0], 1.2, X[2]], wall: [4.6, 2.2, -17.4], comet: [X[0], 3.4, X[2]] };
const gearKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export function createWorld(): WorldPlus {
  let pipe: Pipeline | null = null, canvas: HTMLCanvasElement, data: BuildData, show: Show, arena: ArenaRender, props: Props; const film = new Film(), actors = new Actors(), f = new Frame();
  let raf = 0, prev = 0, now = 20, dead = false, lost = false, paused = false, blurred = false, still = false, need = 2; let quality: Quality = 'showpiece', level = 0, minLevel = 0, locked: number | null = null, bias = 0;
  let station: StationId = 'altar', from: Cam | null = null, flyT = 1, flyDur = 2.6, landed: (() => void)[] = [], altarK = 1, altarFrom = 1; const insets = { left: 0, right: 0, top: 0, bottom: 0 }, ins = { x: 0, y: 0, k: 1 };
  let heat = .04, heatTo = .04, charLevel = 1, ignite = 0, igniteTo = 0, skill: SkillId | null = null, skillT0 = 0, skillK = 0; let filmOn = false, filmT = 0, filmClock: (() => number) | null = null, seeking = false; let clean = false, debugCam: Cam | null = null, lastCam: Cam = STATION.altar(0);
  let fps = 60, slow = 0, fast = 0, settle = 0, readyRes: () => void, readyRej: (e: unknown) => void; const ready = new Promise<void>((a, b) => { readyRes = a; readyRej = b; }); ready.catch(() => undefined); let fullRes: () => void = () => undefined; const full = new Promise<void>((a) => { fullRes = a; }); const focus = new T.Vector3(0, 0, -18), v = new T.Vector3(); const ro = { obs: null as ResizeObserver | null };
  const phone = () => matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700; const reduced = () => api.motion === 'less' || (api.motion === 'auto' && matchMedia('(prefers-reduced-motion: reduce)').matches);

  const mixCam = (a: Cam, b: Cam, k: number, lift = 0): Cam => { const p = mix3(a.p, b.p, k); p[1] += Math.sin(k * Math.PI) * lift; return { p, l: mix3(a.l, b.l, smooth(0, .9, k)), fov: lerp(a.fov, b.fov, k), roll: lerp(a.roll ?? 0, b.roll ?? 0, k), focus: lerp(a.focus ?? 9, b.focus ?? 9, k), ap: lerp(a.ap ?? 0, b.ap ?? 0, k) * (1 - Math.sin(k * Math.PI)), raw: lerp(a.raw ?? 0, b.raw ?? 0, k) }; };
  function applyCam(c: Cam, full: boolean) {
    const p = pipe!, cam = p.cam, cw = canvas.clientWidth || p.w, ch = canvas.clientHeight || p.h, asp = cw / ch; let fov = c.fov; const min = full ? 1.5 : 1.35; if (asp < min) fov = 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.min(1.75, min / asp)) * 180 / Math.PI;
    const sh = f.calm ? 0 : f.shake * .06, t = f.t * 31; cam.position.set(c.p[0] + wob(t, 1) * sh, Math.max(.12, c.p[1] + wob(t, 2) * sh), c.p[2] + wob(t, 3) * sh); cam.up.set(0, 1, 0); cam.lookAt(c.l[0] + wob(t, 4) * sh * .8, c.l[1] + wob(t, 5) * sh * .8, c.l[2]); cam.rotateZ((c.roll ?? 0) + wob(t, 6) * sh * .05); cam.fov = lerp(fov * (full ? 1 : ins.k), c.fov, c.raw ?? 0); cam.near = .06;
    if (!full && (Math.abs(ins.x) > .5 || Math.abs(ins.y) > .5)) cam.setViewOffset(cw, ch, -ins.x, -ins.y, cw, ch); else if (cam.view?.enabled) cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); lastCam = c;
  }
  /** Where she and the legion belong at the ascent in this window. Wide: all of her between the panels. Narrow: head and torso above the checklist. */
  function restAt() {
    const cw = canvas.clientWidth || 1280, ch = canvas.clientHeight || 720, mid = .5 + ins.y / ch, narrow = cw < 900; const a = insets.top / ch, z = 1 - insets.bottom / ch, free = Math.max(.3, z - a); const o = narrow ? { top: .185, low: .42, y0: 1.05, mid } : { top: a + free * .305, low: a + free * .935, y0: 0, mid };
    const px = ch * (o.low - o.top) / (2.0 - o.y0) * .74, half = Math.min(cw / 2 + ins.x - (narrow ? 0 : insets.left * .8), cw / 2 - ins.x - (narrow ? 0 : insets.right * .8)); return { o, sx: clamp(half / px / 4.0, .42, 1), ox: narrow ? -ins.x / px * .7 : 0 };
  }
  function stationCam(s: StationId, t: number): Cam { const d = s === 'altar' || s === 'ascent' ? show.demo : null; const base = s === 'ascent' ? restCam(t, restAt().o) : STATION[s](t); if (!d || skillK <= .001) return base; const to = d.cam ?? STATION.ascent(t); return mixCam(base, to, easeIO(skillK)); }
  function frameAt(t: number, dt: number) {
    const p = pipe!; f.begin(t, dt); f.detail = p.tier.detail; f.calm = reduced(); f.cometModel = actors.models.has('comet'); const fight = !!arena.sim && station === 'arena' && !filmOn; f.low = fight; p.hemi.intensity = fight ? 1.25 : .42; p.moon.intensity = fight ? 2.3 : 1.5; let view: View; let full = false; const e = p.cam.matrixWorld.elements; void e;
    const setCamFor = (c: Cam) => f.look(c);
    setCamFor(lastCam);
    if (filmOn && filmT < HANDOVER) { full = true; view = film.run(f, actors, filmT); setCamFor(view.cam); }
    else if (arena.sim && station === 'arena' && !filmOn) { const r = arena.run(f, actors, dt, heat); view = { cam: r.cam, poses: r.poses, grade: { fog: .02, vig: .35, exposure: 1.08 } }; }
    else { const sk = show.demo ? data.skills.find((s) => s.id === skill) ?? null : null; show.run(f, actors, t, { station: filmOn ? 1 : altarK, level: charLevel, stageHeat: heat, ignite, skill: sk, skillT: Math.max(0, t - skillT0), turn: easeIO(skillK), ...restAt(), fire: station === 'tree' ? .6 : 1 }); view = { cam: stationCam(filmOn ? 'altar' : station, t), poses: show.poses, grade: station === 'altar' || filmOn ? { exposure: 1.12, fog: .055, vig: .62 } : station === 'ascent' ? { exposure: 1.12, fog: .05, vig: .5 } : station === 'tree' ? { exposure: .95, sat: .85, fog: .03 } : station === 'armoury' ? { exposure: 1.25, fog: .03, vig: .5 } : {} }; if (filmOn) view.grade.fade = smooth(HANDOVER, HANDOVER + 1.1, filmT); }
    let cam = view.cam; if (!full && from && flyT < 1) { const k = easeIO(flyT); const d = Math.hypot(from.p[0] - cam.p[0], from.p[2] - cam.p[2]); cam = mixCam(from, cam, k, Math.min(3.2, d * .13)); } if (debugCam) cam = debugCam; if (cam !== view.cam || !full) setCamFor(cam); applyCam(cam, full);
    const g: Grade = { ...GRADE, ...view.grade, focus: cam.focus ?? 0, aperture: cam.ap ?? 0 }; if (filmOn) { const asp = p.w / p.h; g.bars = clamp((1 - asp / 2.39) / 2, 0, .128) * (1 - smooth(HANDOVER - .1, HANDOVER + 1.6, filmT)); } if (station === 'arena' || full || p.tier.ao === false) g.exposure *= 1.0;
    focus.set(cam.l[0], 0, cam.l[2]); (SU.uSeam as T.IUniform).value = full ? .75 * smooth(22.5, 26, filmT) * (1 - .35 * smooth(50, 51, filmT)) : Math.max(.95 * smooth(.02, .9, heat), .8 * ignite * altarK); SKY.uHole.value = f.hole; SKY.uHoleDir.value.set(...f.holeDir); SKY.uCold.value = f.cold; (SU.uSkyL.value as T.Vector3).set(.10, .030, .010).multiplyScalar(Math.min(1.6, f.sky));
    if (fight) SU.uSeam.value = .09; p.keep(fight ? arena.player : null, arena.face); actors.teams(fight ? 1 : 0, f.foeRim); if (fight) actors.veils(arena.veil); if (f.quiet) { p.moon.intensity = 3.4; p.hemi.intensity = .95; } if (clean) g.bars = 0; actors.draw(f.comets.length ? [...view.poses, ...f.comets.map((c) => ({ kind: 'comet' as const, p: c.p, face: Math.atan2(c.d[0], c.d[2]), tilt: Math.asin(-c.d[1]), roll: c.spin, clip: 'idle', t: 0, scale: c.s, glow: c.glow }))] : view.poses, f.cam); props.draw(f); p.resize(canvas.clientWidth || 1280, canvas.clientHeight || 720, Math.min(devicePixelRatio || 1, 2)); p.render(f, g, focus);
  }
  /** Draws one heavy film moment and then the real picture over it before anyone sees it, so shaders and textures are ready when the film gets there. */
  function warm(t: number) { filmOn = true; const keep = filmT, cam = lastCam; filmT = t; frameAt(1000 + t, 0); filmOn = false; filmT = keep; lastCam = cam; frameAt(now, 0); if (pipe) pipe.gpuMs = 0; settle = 1.5; prev = performance.now(); }
  /**
   * Everything after the first screen, in the order the film needs it. On a slow line the half-size set comes first, so the film never waits, and the
   * full-size set replaces it later. Phones and data savers keep the half-size set. Upgrades never land in the middle of the film.
   */
  async function stream(p: Pipeline, half: boolean, fastLine: boolean, on: (x: number, l: string) => void) {
    const net = (navigator as unknown as { connection?: { saveData?: boolean } }).connection, lean = half || !!net?.saveData, small = lean || !fastLine; const kinds = [...new Set<Kind>(['foe_a', 'skull', 'hound', 'foe_b', 'arsonist', 'magus', 'comet', ...KINDS])].filter((k) => k !== 'witch' && actors.has(k)), books: BookKey[] = ['tBlastF', 'tBlastA', 'tBlastL', 'tWall'];
    const put = (t: T.Texture) => { if (!dead) p.r.initTexture(t); }; const book = async (b: BookKey, sm: boolean) => { const t = await loadBook(p.r, b, sm); if (dead) return t.dispose(); put(t); const old = p.bookTex(b); p.book(b, t); old?.dispose(); }, breath = () => new Promise((r) => setTimeout(r, 0)); const first: (() => Promise<void>)[] = [() => actors.load(kinds[0], small, put), ...books.map((b) => () => book(b, small)), ...kinds.slice(1).map((k) => () => actors.load(k, small, put))]; let i = 0;
    for (const job of first) { if (dead) return; await job(); need = 2; on(.9 + .1 * (++i / first.length), 'The legion gathers'); await breath(); }
    for (const t of [20.7, 23.6, 41, 43.6, 47.6, 52.4, 55.3, 55.8, 57.6]) { if (dead || filmOn || lost) break; warm(t); await new Promise((r) => setTimeout(r, 40)); } if (lean) return;
    void (async () => { const up: (() => Promise<void>)[] = [() => actors.load('witch', false, put), () => book('tFlame', false), () => book('tOrb', false)]; if (small) up.push(...books.map((b) => () => book(b, false)), ...kinds.map((k) => () => actors.load(k, false, put))); try { for (const job of up) { while (filmOn && !dead) await new Promise((r) => setTimeout(r, 400)); if (dead) return; await job(); need = 2; await new Promise((r) => setTimeout(r, 60)); } } catch { /* the half-size set stays */ } fullRes(); })();
  }
  /** keeps the picture above 45 fps: one step down quickly, one step up only after a calm while */
  function adapt(dt: number) {
    if (locked !== null || !pipe) return; settle -= dt; if (settle > 0) return; const target = quality === 'balanced' ? 3 : 0; const g = pipe.gpuMs; const bad = fps < 50 || g > 17; if (bad) { slow += dt; fast = 0; } else { slow = Math.max(0, slow - dt); if (g > 0 ? g < 6.5 : fps > 57) fast += dt; else fast = 0; }
    if (slow > 1.1 && level < LEVELS.length - 1) { level++; bias++; setLevel(); } else if (fast > 7 + bias * 6 && level > Math.max(target, minLevel)) { level--; setLevel(); }
  }
  function setLevel() { slow = fast = 0; settle = 1.5; if (pipe) { pipe.gpuMs = 0; pipe.setTier(LEVELS[locked ?? level]); } need = 2; }
  function loop(ms: number) {
    raf = requestAnimationFrame(loop); if (lost || !pipe) return; const dt = Math.min(.1, Math.max(0, (ms - prev) / 1000)); prev = ms; const asleep = still || paused || (blurred && api.autoFreeze); if (asleep && need <= 0) return; need--;
    const step = asleep ? 0 : dt; if (!asleep && dt > 0) { fps += (1 / dt - fps) * .06; adapt(dt); }
    now += step; const k = 1 - Math.exp(-step * 1.6); heat += (heatTo - heat) * k; ignite += (igniteTo - ignite) * (1 - Math.exp(-step * 9)); skillK += ((show.demo ? 1 : 0) - skillK) * (1 - Math.exp(-step * 2.6)); const aT = station === 'altar' ? 1 : 0;
    if (flyT < 1) { flyT = Math.min(1, flyT + step / flyDur); altarK = lerp(altarFrom, aT, easeIO(flyT)); if (flyT >= 1) { from = null; landed.splice(0).forEach((x) => x()); } } else altarK = aT;
    const cw = canvas.clientWidth || 1, ch = canvas.clientHeight || 1; const s = 1 - Math.exp(-step * 5), fx = (insets.left - insets.right) / 2, fy = (insets.top - insets.bottom) / 2, freeW = Math.max(.35, (cw - insets.left - insets.right) / cw), freeH = Math.max(.4, (ch - insets.top - insets.bottom) / ch); ins.x += (fx - ins.x) * s; ins.y += (fy - ins.y) * s; ins.k += (clamp(1 / Math.sqrt(Math.min(freeW, freeH)), 1, 1.32) - ins.k) * s;
    if (filmOn && !seeking) { filmT = filmClock ? clamp(filmClock(), 0, FILM_LENGTH) : filmT + step; if (filmT >= FILM_LENGTH - .001) { filmT = FILM_LENGTH; endFilm(); } } if (filmOn && !seeking && reduced()) { const at = heldAt(filmT); if (at !== heldT || need > 0) { const keep = filmT; heldT = filmT = at; frameAt(1000 + at, 0); filmT = keep; } return; } heldT = -1; frameAt(filmOn ? 1000 + filmT : now, step);
  }
  /** With reduced motion the film is a set of held pictures, one a shot, changing on the same clock. */
  let heldT = -1; const HELD: [number, number][] = [[0, 3], [6.5, 8], [10, 12.8], [14.9, 14.95], [15.8, 16.5], [20, 20.9], [22.3, 22.8], [23.4, 24], [25.5, 27], [30, 31.5], [34.5, 35.5], [40, 43.9], [46.8, 48.5], [50, 50.5], [51.3, 53.6], [55, 56.4], [57.2, 58.2], [58.75, 61], [64, 66]]; const heldAt = (t: number) => { let r = HELD[0][1]; for (const [a, b] of HELD) if (t >= a) r = b; return r; };
  function endFilm() { filmOn = false; seeking = false; filmClock = null; station = 'altar'; from = null; flyT = 1; altarK = 1; now = Math.max(now, 1000 + FILM_LENGTH); need = 2; landed.splice(0).forEach((x) => x()); }
  function setSkill(id: SkillId | null, keep: boolean) { const s = id ? data.skills.find((x) => x.id === id) ?? null : null; if (id !== skill || !keep) skillT0 = now; skill = s ? s.id : null; show.setSkill(s); need = 2; }
  const wake = () => { blurred = false; prev = performance.now(); need = 2; }, sleep = () => { blurred = true; need = 1; }, vis = () => (document.hidden ? sleep() : wake());

  const filmCtl: FilmControl = { play(c) { filmOn = true; seeking = false; filmClock = c ?? null; filmT = c ? clamp(c(), 0, FILM_LENGTH) : 0; still = quality === 'companion'; need = 2; }, seek(t) { filmOn = true; seeking = true; filmT = clamp(t, 0, FILM_LENGTH); need = 2; if (pipe && !lost) frameAt(1000 + filmT, 0); }, stop() { if (filmOn) endFilm(); }, get time() { return filmT; }, get playing() { return filmOn && !seeking; } };
  const ray = new T.Raycaster(), plane = new T.Plane(new T.Vector3(0, 1, 0), 0), hit = new T.Vector3(), ndc = new T.Vector2();
  const api: WorldPlus = {
    ready, full, autoFreeze: true, motion: 'auto', get level() { return locked ?? level; }, lockLevel(n) { locked = n; setLevel(); }, renderAt(t) { frameAt(t, 0); }, debugSkill(t) { skillK = 1; const keep = now; skillT0 = keep; frameAt(keep + t, 0); }, debug: { frame: f, actors, pipe: () => pipe, clean: (b) => { clean = b; }, cam: (c) => { debugCam = c; need = 2; } },
    async init(cv, d, on) {
      canvas = cv; data = d; const step = (p: number, l: string) => on(clamp(p), l); step(.02, 'Waking the stones');
      const onLost = (e: Event) => { e.preventDefault(); lost = true; cv.dispatchEvent(new CustomEvent('world:lost', { detail: { code: 'context-lost' } })); }; cv.addEventListener('webglcontextlost', onLost);
      try { pipe = new Pipeline(cv, LEVELS[2]); } catch (e) { throw new WorldError('no-webgl', `WebGL2 is not available: ${(e as Error).message}`); } const p = pipe, chk = () => { if (lost || p.r.getContext().isContextLost()) throw new WorldError('context-lost', 'The graphics context was lost while loading'); };
      const gl = p.r.getContext() as WebGL2RenderingContext; if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new WorldError('no-webgl', 'This device cannot render HDR targets');
      try {
        const noise = noiseTex(p.r); SU.tNoise.value = noise.texture; SU.tStone.value = stoneTex(p.r, noise.texture).texture;
        // quick timing test: a fixed heavy pass, forced to finish with a one-pixel read
        const probe = new T.WebGLRenderTarget(1024, 1024, { depthBuffer: false }), pm = fsMat('varying vec2 vUv; uniform sampler2D tN; uniform float k; void main(){ vec4 s=vec4(0); for(int i=0;i<48;i++){ float a=float(i); s+=texture2D(tN,vUv*(1.+a*.05)+s.xy*.02+k); s=sin(s*1.7)+cos(s.yzwx); } gl_FragColor=s; }', { tN: { value: noise.texture }, k: { value: 0 } }), px = new Uint8Array(4); const run = (n: number) => { const t0 = performance.now(); for (let i = 0; i < n; i++) { pm.uniforms.k.value = i * .01; pass(p.r, pm, probe); } p.r.readRenderTargetPixels(probe, 0, 0, 1, 1, px); return performance.now() - t0; }; run(2); const cost = run(10) / 10; probe.dispose(); pm.dispose();
        const mobile = phone(); level = cost < .55 ? 0 : cost < 1.1 ? 1 : cost < 2.2 ? 2 : cost < 4.5 ? 3 : cost < 10 ? 4 : 5; if (mobile) { level = Math.max(level, 3); minLevel = 3; } if (reduced()) level = Math.max(level, 2); if (quality === 'balanced') level = Math.max(level, 3); const half = mobile || level >= 3; (api as { probeMs?: number }).probeMs = cost;
        const maxT = p.r.capabilities.maxTextureSize; const ground = makeGround(p.r, Math.min(maxT, half ? 1536 : 4096), noise.texture); props = new Props(); p.scene.add(ground.mesh, makeRuins(), makeRelics(FORGE), makeSky(), actors.group, props.group); step(.2, 'Waking the stones'); chk();
        p.book('tFlame', await loadBook(p.r, 'tFlame', true)); step(.35, 'Lighting the ember'); p.book('tOrb', await loadBook(p.r, 'tOrb', true)); chk(); const tw = performance.now(); await actors.load('witch', true); step(.8, 'She takes her place'); chk(); show = new Show(d); arena = new ArenaRender(d); p.setTier(LEVELS[locked ?? level]);
        p.resize(cv.clientWidth || 1280, cv.clientHeight || 720, Math.min(devicePixelRatio || 1, 2)); frameAt(now, 0); chk(); step(.9, 'She takes her place');
        void (async () => { try { await stream(p, half, performance.now() - tw < 900, on); readyRes(); } catch (e) { readyRej(new WorldError('load-failed', String(e))); } })();
      } catch (e) { if (e instanceof WorldError) throw e; throw new WorldError(lost ? 'context-lost' : 'load-failed', String((e as Error).message ?? e)); }
      addEventListener('blur', sleep); addEventListener('focus', wake); addEventListener('pointerdown', wake); document.addEventListener('visibilitychange', vis); ro.obs = new ResizeObserver(() => { need = 2; }); ro.obs.observe(cv); prev = performance.now(); settle = 2.5; raf = requestAnimationFrame(loop);
    },
    goto(s, o) { if (filmOn) endFilm(); if (s === station && flyT >= 1) return Promise.resolve(); landed.splice(0).forEach((x) => x()); from = { ...lastCam }; altarFrom = altarK; station = s; if (o?.instant || reduced()) { flyT = 1; from = null; altarK = s === 'altar' ? 1 : 0; need = 2; return Promise.resolve(); } flyT = 0; const c = s === 'arena' && arena?.sim ? STATION.arena(0) : STATION[s](now); flyDur = clamp(1.5 + Math.hypot(c.p[0] - from.p[0], c.p[1] - from.p[1], c.p[2] - from.p[2]) * .055, 1.6, 3.2); return new Promise((r) => landed.push(r)); },
    ignite(a) { igniteTo = clamp(a); need = 2; },
    setStage(_s, l) { charLevel = l; heatTo = .04 + .96 * Math.pow(clamp((l - 1) / 99), .85); show?.setLevel(l); if (skill) setSkill(skill, true); need = 2; },
    showSkill(id) { setSkill(id, false); },
    arena: { bind(s: ArenaSim) { arena.bind(s); need = 2; }, unbind() { arena.unbind(); }, groundPoint(x: number, y: number): Vec2 | null { if (!pipe) return null; const r = canvas.getBoundingClientRect(); ndc.set((x - r.left) / r.width * 2 - 1, -((y - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, pipe.cam); return ray.ray.intersectPlane(plane, hit) ? { x: hit.x, z: hit.z } : null; } },
    film: filmCtl,
    setQuality(q) { if (q === quality) return; quality = q; still = q === 'companion'; if (q === 'balanced') level = Math.max(level, 3); if (q === 'showpiece' && level >= 3 && !phone()) level = Math.max(minLevel, 2); setLevel(); prev = performance.now(); },
    setPaused(b) { paused = b; prev = performance.now(); need = 2; }, setVolume() { /* sound lives in src/audio */ },
    setInsets(px) { Object.assign(insets, px); need = 2; },
    project(a) {
      if (!pipe) return null; const k = a.toLowerCase(); let p: V3 | null = null; if (/solerai/.test(k)) { const q = choir(1, W, .32, now)[0]; p = [q.p[0], 1.6, q.p[2]]; } else if (k.startsWith('gear:')) { const g = GEAR_AT[gearKey(k.slice(5))]; if (g) p = [FORGE[0] + g[0], g[1], FORGE[2] + g[2]]; } else if (k === 'witch') p = [show.witch?.p[0] ?? W[0], 1.95, show.witch?.p[2] ?? W[2]]; else if (k === 'witch.hand' || k === 'hand' || k === 'ember') p = show.hand; else if (k === 'hero' || k === 'skill') p = [X[0], 1.6, X[2]]; else if (HERO_ANCHOR[k]) p = HERO_ANCHOR[k]; else { const id = data.skills.find((s) => s.id === k); const kind = /hound/.test(k) ? 'hound' : /arsonist/.test(k) ? 'arsonist' : /magus/.test(k) ? 'magus' : /spirit|skull/.test(k) ? 'skull' : /demon/.test(k) ? 'demon' : ''; const q = kind ? show.poses.find((x) => x.kind === kind) : undefined; if (q) p = [q.p[0], q.p[1] + (kind === 'magus' ? 3.3 : kind === 'skull' ? .4 : 1.5), q.p[2]]; else if (id) p = [X[0], 1.6, X[2]]; }
      if (!p) return null; v.set(...p).project(pipe.cam); return { x: (v.x * .5 + .5) * canvas.clientWidth, y: (-v.y * .5 + .5) * canvas.clientHeight, visible: v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 };
    },
    stats() { return { fps: Math.round(fps), drawCalls: pipe?.calls ?? 0, particles: pipe?.nParticles ?? 0, gpuMs: pipe?.gpuMs || undefined }; },
    dispose() { dead = true; cancelAnimationFrame(raf); removeEventListener('blur', sleep); removeEventListener('focus', wake); removeEventListener('pointerdown', wake); document.removeEventListener('visibilitychange', vis); ro.obs?.disconnect(); arena?.unbind(); pipe?.dispose(); pipe = null; },
  };
  return api;
}
export { createWorld as default };
export type { Stage };
