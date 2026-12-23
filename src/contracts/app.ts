/** Module contracts. OWNER: lead. Propose changes in your report; do not edit. */
import type { BuildData, SkillId, Stage } from './schema';
export type StationId = 'altar' | 'arena' | 'ascent' | 'tree' | 'armoury';
export type Quality = 'showpiece' | 'balanced' | 'companion';          // companion = nearly no GPU: the player is in the game
export interface Vec2 { x: number; z: number; }

/** src/world/index.ts exports createWorld(): World. Real-time 3D. Knows nothing about DOM panels. */
export interface World {
  init(canvas: HTMLCanvasElement, data: BuildData, onProgress: (p: number, label: string) => void): Promise<void>;
  goto(station: StationId, opts?: { instant?: boolean }): Promise<void>; // continuous camera flight through one world
  ignite(amount: number): void;                                          // 0..1 hold-to-ignite intro on the altar
  setStage(stage: Stage, level: number): void;                           // witch + legion + fire grow with level
  showSkill(id: SkillId | null): void;                                   // looping hero shot of one skill at the altar/ascent
  arena: ArenaView;
  film: FilmControl;
  setQuality(q: Quality): void; setPaused(p: boolean): void; setVolume(v: number): void;
  setInsets(px: { left: number; right: number; top: number; bottom: number }): void; // keep the subject clear of panels
  project(anchor: string): { x: number; y: number; visible: boolean } | null;         // 3D anchor -> CSS px for labels
  stats(): { fps: number; drawCalls: number; particles: number; gpuMs?: number };
  dispose(): void;
}
/** Opening film. The UI owns start, skip, replay and captions; the audio clock is the master clock.
 *  play(clock): each frame the world reads clock() in seconds (0..FILM_LENGTH) and shows that moment of CUES. Without a clock it runs on its own.
 *  stop(): cut cleanly to the altar hero view (used by skip and at the end). seek(t): show exactly time t, deterministic, for scrubbing and offline renders. */
export interface FilmControl { play(clock?: () => number): void; seek(t: number): void; stop(): void; readonly time: number; readonly playing: boolean; }
/** src/audio/index.ts exports createAudio(): Audio. filmTime() is null when the film is not sounding (then the UI falls back to performance.now). */
export interface Audio {
  unlock(): Promise<void>;                                               // call from a user gesture
  playFilm(from?: number): void; stopFilm(fade?: number): void; filmTime(): number | null;
  ambience(station: StationId | 'companion' | null): void;
  sfx(id: string, opts?: { pan?: number; distance?: number; power?: number }): void;
  bindArena(sim: ArenaSim): () => void;                                  // plays every arena sound from sim events; returns unbind
  setVolume(v: number): void; setMuted(b: boolean): void; dispose(): void;
}
/** Frame order, owned by the UI: sim.tick(dt) once per frame, then the world renders the bound sim. The world never ticks the sim.
 *  The view half of the arena: renders whatever the sim says. */
export interface ArenaView {
  bind(sim: ArenaSim): void; unbind(): void;
  groundPoint(clientX: number, clientY: number): Vec2 | null;            // mouse -> arena floor
}

/** src/arena/index.ts exports createArena(data): ArenaSim. Pure logic: no three.js, no DOM, deterministic with a seed. */
export type EntityKind = 'witch'|'demon'|'hound'|'arsonist'|'skull'|'solerai'|'magus'|'foe_a'|'foe_b'|'boss';
export interface Entity { id: number; kind: EntityKind; x: number; z: number; px: number; pz: number; face: number; hp: number; maxHp: number;
  anim: 'idle'|'move'|'cast'|'attack'|'command'|'die'; animT: number; burning: number; /* 0..1 */ }
export type ArenaEvent =
  | { t: 'cast'; skill: SkillId; at: Vec2; to: Vec2; time: number; infused: boolean; by: number }
  | { t: 'wall'; id: number; a: Vec2; b: Vec2; life: number; by?: number }          // by = the caster's entity id: the Magus's walls burn crimson
  | { t: 'projectile'; id: number; skill: SkillId; from: Vec2; to: Vec2; speed: number; charged: boolean; small?: boolean; by: number }
  | { t: 'projectileEnd'; id: number; at: Vec2 }
  | { t: 'explosion'; skill: SkillId; at: Vec2; radius: number; infused: boolean }
  | { t: 'comet'; at: Vec2; radius: number; fall: number; infused: boolean }
  | { t: 'storm'; id: number; at: Vec2; radius: number; life: number; infused: boolean }
  | { t: 'bolt'; storm: number; at: Vec2; radius: number }
  | { t: 'seed'; foe: number; on: boolean }
  | { t: 'infusion'; count: number; delta: number; at: Vec2 }
  | { t: 'spawn'; id: number; kind: EntityKind; at: Vec2 } | { t: 'death'; id: number; kind: EntityKind; at: Vec2 }
  | { t: 'damage'; at: Vec2; amount: number; big: boolean; by: 'you'|'legion' }
  | { t: 'telegraph'; at: Vec2; radius: number; time: number; shape: 'circle'|'line'; to?: Vec2; run?: number }                  // run = seconds a line stays lit after `time`, while the boss charges down it
  | { t: 'boss'; act: 'slam'|'ring'|'windup'|'run'|'recover'|'phase'|'exposed'; time: number }   // the boss starts this act now, lasting `time` seconds
  | { t: 'playerHit'; amount: number } | { t: 'demon'; on: boolean }
  | { t: 'coach'; step: number; ok: boolean; msg: string } | { t: 'wave'; n: number } | { t: 'end'; won: boolean };
export type ArenaMode = 'showreel' | 'learn' | 'free' | 'boss';
export interface ArenaHud { mana: number; maxMana: number; life: number; maxLife: number; infusions: number; maxInfusions: number; spirits: number; maxSpirits: number;
  cooldowns: Record<SkillId, number>; casting: { skill: SkillId; t: number } | null; combo: { index: number; next: string | null; streak: number };
  bestStreak: number; grade: number;                                    // grade 0-100, weights infused casts far above wall shots
  score: { kills: number; dps: number; infusedPct: number; wallPct: number; time: number }; mode: ArenaMode; running: boolean; }
export interface ArenaSim {
  readonly entities: readonly Entity[]; readonly hud: ArenaHud; readonly size: number;  // arena radius in metres
  readonly alpha: number;                                                // 0..1 between the last two fixed steps, for interpolation
  start(mode: ArenaMode, stage: Stage, seed?: number): void; stop(): void;
  tick(dt: number): void;                                                // fixed 60 Hz inside; px/pz hold the previous position for interpolation
  press(key: string, aim: Vec2): void; release(key: string): void; move(dir: Vec2): void; moveTo(p: Vec2 | null): void; dodge(dir: Vec2): void;
  on(fn: (e: ArenaEvent) => void): () => void;
}
/** src/tree/index.ts exports createTree(): PassiveTree. Own canvas; transparent background so the 3D world glows through. */
export interface PassiveTree {
  mount(host: HTMLElement, data: BuildData): Promise<void>; setLevel(level: number, animate?: boolean): void;
  focus(target: 'path' | 'all' | number): void; search(q: string): number; setActive(on: boolean): void; dispose(): void;
  setInsets(px: { left: number; right: number; top: number; bottom: number }): void;  // panels covering the canvas; frame the path in what is left
}
