/** Holds the audio module. Every call is safe before it loads, or if it never does. */
import type { ArenaSim, StationId } from '../contracts/app';
import type { AudioEx } from '../audio';
import { loadAudio } from './modules';
import { store } from './store';
let api: AudioEx | null = null, wanted = false;
const safe = <T>(f: (a: AudioEx) => T): T | null => { if (!api) return null; try { return f(api); } catch (e) { console.warn('audio', e); return null; } };
export const sound = {
  async load(): Promise<void> { api ??= await loadAudio() as AudioEx | null; this.volume(); if (wanted) this.unlock(); },
  unlock(): void { wanted = true; void safe(a => a.unlock().catch(() => undefined)); },
  volume(): void { safe(a => { a.setVolume(store.state.volume); a.setMuted(store.state.muted); }); },
  sfx(id: string, opts?: { pan?: number; distance?: number; power?: number }): void { safe(a => a.sfx(id, opts)); },
  ambience(s: StationId | 'companion' | null): void { safe(a => a.ambience(s)); },
  arena(sim: ArenaSim): () => void { return safe(a => a.bindArena(sim)) ?? (() => undefined); },
  playFilm(from = 0): void { safe(a => a.playFilm(from)); }, stopFilm(fade = 0.6): void { safe(a => a.stopFilm(fade)); },
  filmTime(): number | null { return safe(a => a.filmTime()); },
};
