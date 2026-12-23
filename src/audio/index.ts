/** Sound: film score (master clock), station beds and a polyphony-managed effects player.
 *  Graph: film ----------------------------> out
 *         beds -> bedDuck ------------------> out      out -> ceiling (soft clip) -> master volume -> speakers
 *         effects -> fxDuck -> compressor --> out
 *         cues (telegraph, hurt, roar, UI) -> out      cues skip the compressor so danger always cuts through */
import type { ArenaSim, Audio, StationId } from '../contracts/app';
import bankJson from './assets/bank.json';
import filmUrl from './assets/film.webm?url';
import altarUrl from './assets/amb_altar.webm?url';
import arenaUrl from './assets/amb_arena.webm?url';
import softUrl from './assets/amb_soft.webm?url';
import fxArenaUrl from './assets/sfx_arena.webm?url';
import fxUiUrl from './assets/sfx_ui.webm?url';
import { bindArena } from './arena';

export interface SfxOpts { pan?: number; distance?: number; power?: number; /** loops only: seconds to burn */ duration?: number }
export interface AudioEx extends Audio {
  sfx(id: string, opts?: SfxOpts): void;
  /** Plays every arena event of a sim. Returns the unbind function. */
  bindArena(sim: ArenaSim): () => void;
  /** For tests and the dev page. */
  debug(): { state: string; voices: number; dropped: number; out: AudioNode | null; ctx: AudioContext | null };
}
type FileId = 'film' | 'altar' | 'arena' | 'soft' | 'fxArena' | 'fxUi';
type Bed = 'altar' | 'arena' | 'soft';
interface Sprite { file: 'arena' | 'ui'; loop?: boolean; at: [number, number][] }
const bank = bankJson as unknown as { film: { length: number }; loops: Record<Bed, [number, number]>; sprites: Record<string, Sprite> };
const URLS: Record<FileId, string> = { film: filmUrl, altar: altarUrl, arena: arenaUrl, soft: softUrl, fxArena: fxArenaUrl, fxUi: fxUiUrl };
const RATE = 48000, FILM = bank.film.length;
const BED: Record<StationId, Bed> = { altar: 'altar', ascent: 'altar', arena: 'arena', tree: 'soft', armoury: 'soft' };
const BED_GAIN: Record<Bed, number> = { altar: 0.55, arena: 0.5, soft: 0.5 };

/** Per sound: most voices at once, shortest gap in seconds, rank (higher is kept longer), bed/effects duck in dB, bus. */
interface Rule { max: number; gap: number; rank: number; duck?: number; hold?: number; cue?: boolean; gain?: number }
const R = (max: number, gap: number, rank: number, x: Partial<Rule> = {}): Rule => ({ max, gap, rank, ...x });
const RULES: Record<string, Rule> = {
  wall_ignite: R(2, 0.12, 6), wall_loop: R(2, 0.3, 5), storm_loop: R(2, 0.3, 5), storm_bolt: R(4, 0.05, 3),
  seed_plant: R(2, 0.06, 3), seed_burst: R(3, 0.06, 5), infusion: R(2, 0.08, 6), command: R(2, 0.1, 5),
  fireball_cast: R(3, 0.05, 4), fireball_hit: R(4, 0.045, 3), fireball_charged: R(2, 0.08, 5),
  comet_incoming: R(2, 0.2, 7), comet_impact: R(2, 0.15, 9, { duck: -7, hold: 0.45 }), comet_impact_infused: R(2, 0.15, 9, { duck: -9, hold: 0.6 }),
  skull_shriek: R(3, 0.09, 2), hound_growl: R(2, 0.25, 2), hound_leap: R(2, 0.12, 3), hound_explode: R(3, 0.06, 5), arsonist_throw: R(2, 0.1, 2), magus_cast: R(1, 0.4, 4),
  demon_on: R(1, 0.5, 8, { duck: -6, hold: 0.5 }), demon_off: R(1, 0.5, 6), foe_death: R(2, 0.09, 1), dodge: R(1, 0.1, 6),
  player_hurt: R(1, 0.18, 10, { cue: true, duck: -4, hold: 0.12 }), telegraph: R(2, 0.12, 10, { cue: true, duck: -5, hold: 0.35 }), boss_roar: R(1, 1, 10, { cue: true, duck: -6, hold: 0.9 }),
};
const UI_RULE = R(3, 0.035, 8, { cue: true });
/** Friendly names other modules use. Skill ids work too. */
const ALIAS: Record<string, string> = {
  'fuse-grab': 'ui_drag', 'fuse-tick': 'ui_tick', 'fuse-drop': 'ui_socket', 'fuse-milestone': 'ui_milestone', station: 'ui_socket', drag: 'ui_drag', tick: 'ui_tick', milestone: 'ui_milestone', socket: 'ui_socket',
  good: 'ui_good', bad: 'ui_bad', 'verdict-good': 'ui_good', 'verdict-bad': 'ui_bad', ignite: 'ui_ignite',
  flame_wall: 'wall_ignite', living_bomb: 'seed_plant', fireball: 'fireball_cast', firestorm: 'storm_bolt', comet: 'comet_impact', raging_spirits: 'skull_shriek', infernal_hound: 'hound_growl', skeletal_arsonist: 'arsonist_throw', demon_magus: 'magus_cast', demon_form: 'demon_on',
};
const resolve = (id: string): string => { const k = id.replace(/-/g, '_'); return bank.sprites[id] ? id : bank.sprites[k] ? k : ALIAS[id] ?? ALIAS[k] ?? (bank.sprites[`ui_${k}`] ? `ui_${k}` : ''); };
export const SFX_IDS: readonly string[] = Object.keys(bank.sprites);

interface Voice { id: string; rank: number; src: AudioBufferSourceNode; gain: GainNode; level: number; at: number; end: number; loop: boolean }
interface Film { from: number; start: number | null; asked: number; src: AudioBufferSourceNode | null; gain: GainNode | null; last: number }
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const dB = (v: number): number => 10 ** (v / 20);
const hidden = (): boolean => typeof document !== 'undefined' && document.hidden;

async function bytes(url: string): Promise<ArrayBuffer> {
  if (url.startsWith('data:')) {                       // single-file build: decode here, a sandbox may refuse to fetch data URLs
    const s = atob(url.slice(url.indexOf(',') + 1)), b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b.buffer;
  }
  const r = await fetch(url); if (!r.ok) throw new Error(`audio ${r.status}`);
  return r.arrayBuffer();
}

export function createAudio(): AudioEx {
  let ctx: AudioContext | null = null, dead = false, unlocked = false, volume = 0.8, muted = false, dropped = 0;
  let master!: GainNode, out!: GainNode, bedDuck!: GainNode, fxDuck!: GainNode, fx!: GainNode, cues!: GainNode;
  const buffers = new Map<FileId, AudioBuffer>(), loading = new Map<FileId, Promise<AudioBuffer | null>>();
  const voices = new Set<Voice>(), lastAt = new Map<string, number>(), lastPick = new Map<string, number>();
  let film: Film | null = null, station: StationId | 'companion' | null = null;
  let bed: { id: Bed; src: AudioBufferSourceNode; gain: GainNode } | null = null, idle = 0, duckUntil = 0;
  const unbinders = new Set<() => void>();

  /** Decoding uses an offline context, so files can be prepared before any gesture without starting audio. */
  const load = (id: FileId): Promise<AudioBuffer | null> => {
    let p = loading.get(id);
    if (!p) {
      p = bytes(URLS[id]).then(b => new OfflineAudioContext(2, 1, RATE).decodeAudioData(b)).then(b => { if (!dead) buffers.set(id, b); return b; })
        .catch((e: unknown) => { console.warn('audio file failed', id, e); loading.delete(id); return null; });
      loading.set(id, p);
    }
    return p;
  };

  function build(): AudioContext {
    const c = new AudioContext({ latencyHint: 'interactive', sampleRate: RATE });
    master = c.createGain(); master.gain.value = muted ? 0 : volume * volume;
    const ceiling = c.createWaveShaper(), N = 8193, k = new Float32Array(N), knee = 0.86, top = 0.97;
    for (let i = 0; i < N; i++) { const x = (i / (N - 1)) * 2 - 1, a = Math.abs(x) * 4, y = a <= knee ? a : knee + (top - knee) * Math.tanh((a - knee) / (top - knee)); k[i] = Math.sign(x) * y; }
    ceiling.curve = k;                                 // unity below 0.86, never above 0.97, accepts up to +12 dB in
    const pre = c.createGain(); pre.gain.value = 0.25;
    out = c.createGain(); out.connect(pre).connect(ceiling).connect(master).connect(c.destination);
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 6; comp.attack.value = 0.002; comp.release.value = 0.12;
    const trim = c.createGain(); trim.gain.value = 0.62;  // takes back the node's automatic make-up gain
    fx = c.createGain(); fxDuck = c.createGain(); fx.connect(fxDuck).connect(comp).connect(trim).connect(out);
    bedDuck = c.createGain(); bedDuck.connect(out); cues = c.createGain(); cues.gain.value = 0.9; cues.connect(out);
    c.onstatechange = () => sync();
    return c;
  }
  const busy = (): boolean => !!film || !!bed || voices.size > 0;
  /** One place decides whether the context runs: only after a gesture, only while visible, only while something sounds. */
  function sync(): void {
    if (!ctx || dead || ctx.state === 'closed') return;
    clearTimeout(idle);
    const want = unlocked && !hidden();
    if (!want) { if (ctx.state === 'running') void ctx.suspend().catch(() => undefined); return; }
    if (busy()) { if (ctx.state !== 'running') void ctx.resume().catch(() => undefined); }
    else idle = window.setTimeout(() => { if (ctx?.state === 'running' && !busy()) void ctx.suspend().catch(() => undefined); }, 2500);
  }
  const onVis = (): void => sync();
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis);

  const ramp = (p: AudioParam, v: number, t: number): void => { const n = ctx!.currentTime; p.cancelScheduledValues(n); p.setValueAtTime(p.value, n); p.linearRampToValueAtTime(v, n + Math.max(0.005, t)); };

  // ---- film -------------------------------------------------------------------------------------
  function startFilm(f: Film): void {
    const c = ctx, b = buffers.get('film'); if (!c || !b || film !== f || f.src) return;
    const src = c.createBufferSource(), g = c.createGain(); src.buffer = b; src.connect(g).connect(out);
    const when = c.currentTime + 0.03;
    if (f.from > 0) { g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(1, when + 0.04); }
    src.start(when, f.from); f.src = src; f.gain = g; f.start = when;
    src.onended = () => { g.disconnect(); if (film === f && !hidden()) { window.setTimeout(() => { if (film === f) { film = null; setBed(2.5); sync(); } }, 400); } };
  }
  /** Seconds of the film leaving the speakers right now. */
  function heard(c: AudioContext): number {
    const lag = c.outputLatency || c.baseLatency || 0, plain = c.currentTime - lag;
    const ts = c.getOutputTimestamp?.(); if (!ts?.contextTime || !ts.performanceTime) return plain;
    const age = (performance.now() - ts.performanceTime) / 1000; if (age < -0.02 || age > 0.25) return plain;   // stale after a suspend
    const t = ts.contextTime + age; return Math.abs(t - plain) > 0.35 ? plain : Math.min(t, c.currentTime);
  }
  function filmTime(): number | null {
    const f = film; if (!f) return null;
    if (f.start === null || !ctx) {                    // decoding or waiting for the context: hold the first frame, give up after 3 s
      if (!hidden() && performance.now() - f.asked > 3000) { film = null; setBed(1); return null; }
      return f.last;
    }
    if (ctx.state === 'running') f.last = clamp(f.from + heard(ctx) - f.start, f.last, FILM);
    if (f.last >= FILM) { film = null; setBed(2.5); sync(); return null; }
    return f.last;
  }
  function killFilm(fade: number): void {
    const f = film; film = null; if (!f?.src || !f.gain || !ctx) return;
    ramp(f.gain.gain, 0, fade); f.src.stop(ctx.currentTime + Math.max(0.02, fade) + 0.02);
  }

  // ---- beds -------------------------------------------------------------------------------------
  function setBed(fade = 1.6): void {
    const c = ctx, want: Bed | null = station && station !== 'companion' && !film && unlocked ? BED[station] : null;
    if (!c || dead || bed?.id === want) return;
    if (bed) { const b = bed; bed = null; ramp(b.gain.gain, 0, Math.min(fade, 1.6)); b.src.stop(c.currentTime + Math.min(fade, 1.6) + 0.05); b.src.onended = () => b.gain.disconnect(); }
    if (!want) { sync(); return; }
    const buf = buffers.get(want);
    if (!buf) { void load(want).then(b => { if (b) setBed(fade); }); return; }
    const src = c.createBufferSource(), g = c.createGain(), [a, z] = bank.loops[want];
    src.buffer = buf; src.loop = true; src.loopStart = a; src.loopEnd = z; g.gain.value = 0; src.connect(g).connect(bedDuck); src.start(0, a);
    bed = { id: want, src, gain: g }; sync(); ramp(g.gain, BED_GAIN[want], fade);
  }

  // ---- effects ----------------------------------------------------------------------------------
  const drop = (v: Voice, fade = 0.03): void => {
    if (!voices.delete(v) || !ctx) return;
    ramp(v.gain.gain, 0, fade); v.src.stop(ctx.currentTime + fade + 0.01);
  };
  function duck(rule: Rule): void {
    if (!rule.duck || !ctx) return;
    const n = ctx.currentTime, hold = rule.hold ?? 0.2; if (n + hold < duckUntil) return; duckUntil = n + hold;
    for (const [bus, depth] of [[bedDuck, rule.duck], [fxDuck, rule.duck * 0.6]] as const) {
      const p = bus.gain; p.cancelScheduledValues(n); p.setValueAtTime(p.value, n); p.setTargetAtTime(dB(depth), n, 0.012); p.setTargetAtTime(1, n + hold, 0.22);
    }
  }
  function sfx(name: string, o: SfxOpts = {}): void {
    if (dead || !unlocked || hidden() || muted || !ctx) return;
    const id = resolve(name); if (!id) { if (import.meta.env.DEV) console.warn('unknown sound', name); return; }
    const sp = bank.sprites[id]!, file: FileId = sp.file === 'ui' ? 'fxUi' : 'fxArena', buf = buffers.get(file);
    if (!buf) { const asked = performance.now(); void load(file).then(b => { if (b && performance.now() - asked < 180) sfx(name, o); }); return; }
    const c = ctx, now = c.currentTime, rule = RULES[id] ?? UI_RULE, dist = Math.max(0, o.distance ?? 0), power = clamp(o.power ?? 1, 0.1, 3);
    if (now - (lastAt.get(id) ?? -9) < rule.gap) { dropped++; return; }        // a second hit inside the gap is masked by the first anyway
    let same = 0, active = 0, oldest: Voice | null = null, weakest: Voice | null = null;
    for (const v of voices) {
      if (v.end < now) { voices.delete(v); continue; }
      if (v.id === id) { same++; if (!oldest || v.at < oldest.at) oldest = v; }
      if (!v.loop && v.rank < 10) active++;
      if (!weakest || v.rank - (now - v.at) * 2 < weakest.rank - (now - weakest.at) * 2) weakest = v;
    }
    if (same >= rule.max && oldest) drop(oldest);
    else if (voices.size >= 22) { if (!weakest || weakest.rank > rule.rank) { dropped++; return; } drop(weakest); }
    // crowd rule: total energy stays near constant however many go off together
    const crowd = rule.cue || rule.rank >= 8 ? 1 : 1 / Math.sqrt(1 + active * 0.3);
    const level = (rule.gain ?? 1) * power ** 0.6 * crowd * dB(rule.cue ? 0 : Math.random() * 2 - 1) / (1 + dist / 9);
    let pick = Math.floor(Math.random() * sp.at.length); if (sp.at.length > 1 && pick === lastPick.get(id)) pick = (pick + 1) % sp.at.length;
    const [at, len] = sp.at[pick]!, src = c.createBufferSource(), g = c.createGain(), rate = rule.cue ? 1 : (0.965 + Math.random() * 0.07) * (1 - clamp(power - 1, -0.5, 1.5) * 0.07);
    src.buffer = buf; src.playbackRate.value = rate; let node: AudioNode = src;
    if (dist > 4) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.max(900, 18000 * Math.exp(-dist / 16)); f.Q.value = 0.3; node = node.connect(f); }
    const thick = !sp.loop && rule.rank < 8 ? active - 3 : 0;   // in a crowd small hits keep their attack but lose bass and tail
    if (thick > 0) { const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = Math.min(170, 60 + thick * 14); f.Q.value = 0.5; node = node.connect(f); }
    if (o.pan) { const p = c.createStereoPanner(); p.pan.value = clamp(o.pan, -1, 1) * 0.8; node = node.connect(p); }
    node.connect(g).connect(rule.cue ? cues : fx);
    let end = now + len / rate;
    if (sp.loop) {
      const life = Math.max(0.6, o.duration ?? 6), from = at + Math.random() * len * 0.9; end = now + life + 0.7;
      src.loop = true; src.loopStart = at; src.loopEnd = at + len; g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(level, now + 0.35);
      g.gain.setValueAtTime(level, now + Math.max(0.36, life - 0.1)); g.gain.linearRampToValueAtTime(0, end); src.start(now, from); src.stop(end + 0.02);
    } else {
      src.start(now, at, len);
      if (thick > 0) { const tau = Math.max(0.05, 0.2 - thick * 0.014); g.gain.setValueAtTime(level * 1.25, now); g.gain.setTargetAtTime(0, now + 0.07, tau); end = Math.min(end, now + 0.07 + tau * 5); src.stop(end); } else g.gain.value = level;
    }
    const v: Voice = { id, rank: rule.rank, src, gain: g, level, at: now, end, loop: !!sp.loop };
    voices.add(v); lastAt.set(id, now); lastPick.set(id, pick); duck(rule);
    src.onended = () => { voices.delete(v); g.disconnect(); if (!voices.size) sync(); };
    if (c.state !== 'running') sync();
  }

  const api: AudioEx = {
    async unlock() {
      if (dead) return;
      ctx ??= build(); unlocked = true;
      const run = ctx.state === 'running' || hidden() ? Promise.resolve() : ctx.resume();        // must be called inside the gesture
      void load('fxUi'); void load('film');
      await run; setBed(); sync();
    },
    playFilm(from = 0) {
      if (dead) return;
      killFilm(0.05); const at = clamp(from, 0, FILM - 0.05), f: Film = { from: at, start: null, asked: performance.now(), src: null, gain: null, last: at };
      film = f; setBed(0.5); sync();
      void load('film').then(async b => {
        if (film !== f || dead) return;
        if (!b || !ctx) { if (!b) { film = null; setBed(1); } return; }
        if (ctx.state !== 'running' && !hidden()) await ctx.resume().catch(() => undefined);
        startFilm(f);
      });
    },
    stopFilm(fade = 0.6) { killFilm(fade); setBed(2); sync(); },
    filmTime,
    ambience(s) {
      if (dead) return;
      station = s; setBed();
      if (s === 'arena') void load('fxArena');
      if (s === 'companion') for (const v of [...voices]) if (v.loop || !v.id.startsWith('ui_')) drop(v, 0.25);
    },
    sfx,
    setVolume(v) { volume = clamp(v, 0, 1); if (ctx) ramp(master.gain, muted ? 0 : volume * volume, 0.05); },
    setMuted(b) { muted = b; if (ctx) ramp(master.gain, muted ? 0 : volume * volume, 0.05); },
    bindArena(sim) { const off = bindArena(api, sim); unbinders.add(off); void load('fxArena'); return () => { unbinders.delete(off); off(); }; },
    debug: () => ({ state: ctx?.state ?? 'none', voices: voices.size, dropped, out: ctx ? master : null, ctx }),
    dispose() {
      if (dead) return; dead = true; clearTimeout(idle); document.removeEventListener('visibilitychange', onVis);
      for (const off of unbinders) off(); unbinders.clear(); film = null; bed = null; voices.clear(); buffers.clear(); loading.clear();
      if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => undefined); ctx = null;
    },
  };
  return api;
}
