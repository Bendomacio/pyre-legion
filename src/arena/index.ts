/** Arena simulation: pure rules, no rendering, no DOM. Same seed and same inputs give the same fight. */
import type { ArenaEvent, ArenaHud, ArenaMode, ArenaSim, Entity, EntityKind, Vec2 } from '../contracts/app';
import type { BuildData, Skill, SkillId, SkillSim, Stage } from '../contracts/schema';
import { Grid, crossing, rng, segDist } from './grid';
import { Kit, num, roleOf, words, type Slot } from './kit';
import { Pilot } from './pilot';
import { STEP, T } from './tuning';

export class Ent implements Entity {
  px: number; pz: number; face = 0; anim: Entity['anim'] = 'idle'; animT = 0; burning = 0;
  vx = 0; vz = 0; kx = 0; kz = 0; r = 0.4; speed = 0; dead = false; gone = 0; life = Infinity;
  cd = 0; wind = 0; target: Ent | null = null; igniteDps = 0; igniteT = 0; igniteYou = true;
  seed = 0; seedLeft = 0; ward = false; curse = 0; slot = 0; dash: Vec2 | null = null; held = 0;
  constructor(public id: number, public kind: EntityKind, public x: number, public z: number, public hp: number, public maxHp = hp) { this.px = x; this.pz = z; }
  /** Change animation. A hold keeps it playing until the time is up. */
  set(a: Entity['anim'], hold = 0) { if (this.held > 0 && !hold) return; if (this.anim !== a || hold) { this.anim = a; this.animT = 0; } if (hold) this.held = hold; }
}
interface CastTag { spirits: number; }
interface Wall { id: number; a: Vec2; b: Vec2; life: number; tick: number; dps: number; mine: boolean; }
interface Shot { id: number; skill: SkillId; x: number; z: number; dx: number; dz: number; speed: number; left: number; dmg: number; radius: number; charged: boolean; infused: boolean;
  small: boolean; lob: boolean; by: Ent; side: 'you' | 'legion' | 'foe'; cast: CastTag; counts: boolean; skip: number; }
interface Storm { id: number; at: Vec2; radius: number; life: number; next: number; every: number; dmg: number; infused: boolean; hits: number; told: boolean; age: number; }
interface Remnant { at: Vec2; life: number; fly: number; }

export class Sim implements ArenaSim {
  readonly size = T.size; readonly entities: Ent[] = [];
  /** Extras beyond the contract: longest streak, and one 0-100 rotation grade (infused casts count far more than wall shots). */
  readonly hud: ArenaHud & { bestStreak: number; grade: number };
  /** 0..1 progress from px/pz to x/z, for the renderer. */
  alpha = 0;
  /** 0..1 lets the pilot play any mode (tests, attract loops). Showreel always plays at 1. */
  autopilot: number | null = null;
  kit!: Kit; player!: Ent; foes: Ent[] = []; minions: Ent[] = []; skulls: Ent[] = []; breathers: Ent[] = []; boss: Ent | null = null;
  walls: Wall[] = []; shots: Shot[] = []; storms: Storm[] = []; remnants: Remnant[] = [];
  threat: { at: Vec2; to?: Vec2; radius: number; hits: number }[] = [];
  time = 0; private lastDry = -99; rand = rng(1); demonOn = false; stacks = 0; exposed = 0; aim: Vec2 = { x: 0, z: 4 };
  private grid = new Grid(T.size + 2); private listeners = new Set<(e: ArenaEvent) => void>(); private acc = 0; private runs = 0; private ids = 1;
  private later: { at: number; run: () => void }[] = []; private pilot = new Pilot(this);
  private dir: Vec2 = { x: 0, z: 0 }; private dest: Vec2 | null = null;
  private heldKeys: string[] = []; private buffer: { slot: Slot; until: number } | null = null;
  private cast: { slot: Slot; t: number; len: number; infused: boolean; to: Vec2 } | null = null;
  private roll = { t: 0, x: 0, z: 0, wait: 0, queued: null as Vec2 | null };
  private cds = new Map<string, number>(); private infusionLeft = 0; private revive: { t: number; kind: EntityKind; slot: number }[] = [];
  private spent = { big: 0, infused: 0, shots: 0, walled: 0, early: 0 }; private dealt = 0; private numbers = 0;
  private wave = 0; private spawnT = 0; private nextWave = 0; private bossAi = { phase: 1, step: 0, t: 0, reel: 0, busy: 0, chase: 0, owed: 0, run: null as { to: Vec2; hit: boolean } | null };
  private ending: { t: number; won: boolean } | null = null; private lastSay = -99; private lastGood = 0; private toldIdle = 0;

  constructor(private data: BuildData) {
    this.hud = { mana: 0, maxMana: 0, life: T.life, maxLife: T.life, infusions: 0, maxInfusions: 0, spirits: 0, maxSpirits: 0, cooldowns: {}, casting: null,
      combo: { index: 0, next: null, streak: 0 }, score: { kills: 0, dps: 0, infusedPct: 0, wallPct: 0, time: 0 }, mode: 'showreel', running: false, bestStreak: 0, grade: 0 };
  }
  on(fn: (e: ArenaEvent) => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private emit(e: ArenaEvent) { for (const f of this.listeners) f(e); }

  // ---------------------------------------------------------------- lifecycle
  start(mode: ArenaMode, stage: Stage, seed?: number) {
    this.stop(); const k = (this.kit = new Kit(this.data, stage)), h = this.hud; this.rand = rng(seed ?? 1000 + ++this.runs);
    this.lastDry = -99; this.time = this.acc = this.alpha = this.wave = this.spawnT = this.nextWave = this.dealt = this.stacks = this.exposed = this.infusionLeft = 0;
    this.ids = 1; this.ending = null; this.lastSay = -99; this.lastGood = this.toldIdle = 0;
    this.spent = { big: 0, infused: 0, shots: 0, walled: 0, early: 0 }; this.bossAi = { phase: 1, step: 0, t: 1.6, reel: 0, busy: 0, chase: 0, owed: 0, run: null };
    this.roll = { t: 0, x: 0, z: 0, wait: 0, queued: null }; this.aim = { x: 0, z: 6 }; this.pilot.reset();
    h.maxMana = h.mana = k.maxMana; h.life = h.maxLife = T.life; h.infusions = 0; h.maxInfusions = k.bomb ? T.infusions : 0; h.spirits = 0;
    h.maxSpirits = k.spirits ? num(k.spirits.sim.limit, 10) : 0; h.cooldowns = Object.fromEntries(k.slots.map((s) => [s.skill.id, 0]));
    h.combo = { index: 0, next: null, streak: 0 }; h.bestStreak = h.grade = 0; h.score = { kills: 0, dps: 0, infusedPct: 0, wallPct: 0, time: 0 }; h.mode = mode; h.running = true;
    this.player = this.add(new Ent(this.ids++, 'witch', 0, 0, T.life));
    const n = (v: number | undefined, d: number) => Math.max(0, Math.min(12, Math.round(num(v, d))));
    if (k.hounds) for (let i = 0; i < n(k.hounds.sim.limit ?? k.hounds.sim.count, 1); i++) this.addMinion('hound', i);
    if (k.throwers) for (let i = 0; i < n(k.throwerCount, 2); i++) this.addMinion('arsonist', i);
    if (k.magus) for (let i = 0; i < n(k.magus.sim.count, 1); i++) this.addMinion('magus', i);
    if (mode === 'boss') this.spawnBoss(1);
    this.skipCurse(); h.combo.next = this.nextSlot()?.key ?? null;
    if (mode === 'learn') this.coachNext(); else if (mode === 'boss') this.say('Dodge the white', true);
  }
  stop() {
    this.hud.running = false; this.entities.length = this.foes.length = this.minions.length = this.skulls.length = this.breathers.length = 0; this.boss = null;
    this.walls.length = this.shots.length = this.storms.length = this.remnants.length = this.later.length = this.revive.length = this.threat.length = 0;
    this.cds.clear(); this.heldKeys.length = 0; this.buffer = null; this.cast = null; this.dest = null; this.dir = { x: 0, z: 0 }; this.hud.casting = null; this.demonOn = false;
  }
  tick(dt: number) {
    if (!this.hud.running || !(dt > 0)) return;
    this.acc = Math.min(this.acc + dt, 0.25);
    while (this.acc >= STEP - 1e-9 && this.hud.running) { this.acc -= STEP; this.step(); }
    this.alpha = Math.max(0, Math.min(1, this.acc / STEP));
  }

  // ---------------------------------------------------------------- input (ignored in showreel: the pilot plays)
  press(key: string, aim: Vec2) { if (this.hud.mode !== 'showreel') this.input(key, aim); }
  release(key: string) { const i = this.heldKeys.indexOf(key.toLowerCase()); if (i >= 0) this.heldKeys.splice(i, 1); }
  move(dir: Vec2) { if (this.hud.mode !== 'showreel') this.steer(dir); }
  moveTo(p: Vec2 | null) { if (this.hud.mode !== 'showreel') this.dest = p && Number.isFinite(p.x) && Number.isFinite(p.z) ? { x: p.x, z: p.z } : null; }
  dodge(dir: Vec2) { if (this.hud.mode !== 'showreel') this.rollTo(dir); }
  /** Pressing a key that is already held only updates the aim, so callers can repeat press() on mouse move. */
  input(key: string, aim: Vec2) {
    if (!this.hud.running) return; this.setAim(aim); const k = key.toLowerCase(), slot = this.kit.byKey.get(k);
    if (!slot) { if (k === 'space' || k === ' ') this.rollTo(this.dir); return; }
    if (this.heldKeys.includes(k)) return;
    this.heldKeys.push(k); this.buffer = { slot, until: this.time + (this.cast ? this.cast.len - this.cast.t : 0) + Math.max(0, this.roll.t) + T.bufferTail };
  }
  steer(dir: Vec2) { const l = Math.hypot(dir.x, dir.z), on = Number.isFinite(l) && l > 0.01; this.dir = on ? { x: dir.x / Math.max(1, l), z: dir.z / Math.max(1, l) } : { x: 0, z: 0 }; if (on) this.dest = null; }
  setAim(p: Vec2) { if (p && Number.isFinite(p.x) && Number.isFinite(p.z)) { this.aim.x = p.x; this.aim.z = p.z; } }
  rollTo(dir: Vec2) {
    if (!this.hud.running) return; const p = this.player; let x = dir?.x, z = dir?.z, l = Math.hypot(x, z);
    if (!(l > 0.01)) { x = this.dir.x; z = this.dir.z; l = Math.hypot(x, z); }
    if (!(l > 0.01) && this.dest) { x = this.dest.x - p.x; z = this.dest.z - p.z; l = Math.hypot(x, z); }
    if (!(l > 0.01)) { x = Math.sin(p.face); z = Math.cos(p.face); l = 1; }
    this.roll.queued = { x: x / l, z: z / l };
  }
  get rolling() { return this.roll.t > 0; }
  get canRoll() { return this.roll.t <= 0 && this.roll.wait <= 0; }
  get castingSlot() { return this.cast?.slot ?? null; }
  ready(s: Slot) { return (this.cds.get(s.skill.id) ?? 0) <= 0 && this.hud.mana >= s.mana && (s.role !== 'hounds' || this.freeHounds() > 0); }
  freeHounds() { let n = 0; for (const m of this.minions) if (m.kind === 'hound' && !m.dead && !m.dash) n++; return n; }

  // ---------------------------------------------------------------- one fixed step
  private step() {
    this.time += STEP; this.numbers = 48; const h = this.hud, p = this.player;
    for (const e of this.entities) { e.px = e.x; e.pz = e.z; e.animT += STEP; if (e.held > 0) e.held -= STEP; }
    this.grid.build(this.foes);
    const auto = h.mode === 'showreel' ? 1 : this.autopilot; if (auto !== null && !this.ending) this.pilot.think(auto);
    for (let i = 0; i < this.later.length;) if (this.later[i].at <= this.time + 1e-9) this.later.splice(i, 1)[0].run(); else i++;
    this.stepPlayer(p); this.stepFire(); this.stepShots(); this.stepFoes(); this.stepMinions(); this.stepBreathers(); this.stepSpawns(); this.stepCoach(); this.sweep();
    for (const [k, v] of this.cds) { const n = Math.max(0, v - STEP); this.cds.set(k, n); h.cooldowns[k] = n; }
    const s = h.score, sp = this.spent; s.time = this.time; s.dps += (this.dealt / STEP - s.dps) * (STEP / 2.5); this.dealt = 0;
    s.infusedPct = sp.big ? Math.round((100 * sp.infused) / sp.big) : 0; s.wallPct = sp.shots ? Math.round((100 * sp.walled) / sp.shots) : 0; h.grade = this.gradeNow();
    p.hp = h.life; h.spirits = this.skulls.length; h.casting = this.cast ? { skill: this.cast.slot.skill.id, t: Math.min(1, this.cast.t / Math.max(STEP, this.cast.len)) } : null;
    if (this.ending && (this.ending.t -= STEP) <= 0) { const won = this.ending.won; this.ending = null; h.running = false; h.casting = null; this.emit({ t: 'end', won }); }
  }
  /** How well the rotation is played. Early storm recasts count as wasted; wall shots matter only while there is a projectile. */
  private gradeNow() {
    const sp = this.spent, k = this.kit, s = this.hud.score; if (!sp.big) return 0; const good = (100 * Math.max(0, sp.infused - sp.early)) / sp.big;
    if (!k.shot) return Math.round(good); const filler = k.spenders.includes(k.shot);      // with fireball as filler, half of the shots infused is a perfect loop
    return Math.round(Math.min(100, good * (filler ? 2 : 1)) * 0.88 + s.wallPct * 0.12);
  }
  private stepPlayer(p: Ent) {
    const h = this.hud, r = this.roll; if (p.dead) return;
    h.mana = Math.min(h.maxMana, h.mana + this.kit.manaRegen * STEP);
    if (this.demonOn) {
      this.stacks = Math.min(T.demonStacks, this.stacks + STEP); h.life -= (T.demonDrain + T.demonDrainPerStack * Math.floor(this.stacks)) * STEP;
      if (h.life <= T.demonFloor) { h.life = Math.max(1, h.life); this.setDemon(false); this.say('Too long. Leave sooner', true, false); }
    } else h.life = Math.min(h.maxLife, h.life + T.lifeRegen * (h.mode === 'learn' ? 4 : 1) * STEP);
    if (h.infusions > 0 && (this.infusionLeft -= STEP) <= 0) { const d = -h.infusions; h.infusions = 0; this.emit({ t: 'infusion', count: 0, delta: d, at: at(p) }); }
    if (r.wait > 0) r.wait -= STEP;
    if (r.queued && this.canRoll) { r.t = T.dodgeTime; r.x = r.queued.x; r.z = r.queued.z; r.queued = null; this.cast = null; this.dest = null; p.held = 0; p.set('move'); }
    if (r.t > 0) {
      const v = T.dodgeDist / T.dodgeTime; p.x += r.x * v * STEP; p.z += r.z * v * STEP; p.face = Math.atan2(r.x, r.z);
      if ((r.t -= STEP) <= 0) { r.wait = T.dodgeRecover; r.queued = null; } this.fence(p, 0.5); return;
    }
    let dx = this.dir.x, dz = this.dir.z;
    if (this.dest) { dx = this.dest.x - p.x; dz = this.dest.z - p.z; const l = Math.hypot(dx, dz); if (l < 0.12) { this.dest = null; dx = dz = 0; } else { dx /= l; dz /= l; } }
    const speed = T.speed * (this.cast ? T.castMove : 1), moving = Math.hypot(dx, dz) > 0.05, k = 1 - Math.exp(-18 * STEP);
    p.vx += (dx * speed - p.vx) * k; p.vz += (dz * speed - p.vz) * k; p.x += p.vx * STEP; p.z += p.vz * STEP; this.fence(p, 0.5);
    const c = this.cast;
    if (c) {
      c.t += STEP; c.to.x = this.aim.x; c.to.z = this.aim.z; this.clampAim(c.to); p.face = turn(p.face, Math.atan2(c.to.x - p.x, c.to.z - p.z), 14 * STEP);
      if (c.t >= c.len) { this.cast = null; this.finish(c.slot, c.to, c.infused); }
    } else { if (moving) p.face = turn(p.face, Math.atan2(dx, dz), 12 * STEP); p.set(moving ? 'move' : 'idle'); }
    if (this.cast) return;
    if (this.buffer && this.buffer.until < this.time) this.buffer = null;
    if (this.buffer) { if (this.begin(this.buffer.slot)) this.buffer = null; }
    else for (let i = this.heldKeys.length - 1; i >= 0; i--) { const s = this.kit.byKey.get(this.heldKeys[i]); if (s && s.cast > 0 && this.begin(s, true)) break; }
  }
  private clampAim(v: Vec2) {
    const p = this.player, dx = v.x - p.x, dz = v.z - p.z, l = Math.hypot(dx, dz); if (l > T.castRange) { v.x = p.x + (dx / l) * T.castRange; v.z = p.z + (dz / l) * T.castRange; }
    const m = Math.hypot(v.x, v.z); if (m > this.size) { v.x *= this.size / m; v.z *= this.size / m; }
  }
  private begin(s: Slot, quiet = false): boolean {
    const h = this.hud, p = this.player, id = s.skill.id; if ((this.cds.get(id) ?? 0) > 0) return false;
    if (h.mana < s.mana) { const big = this.needsInfusion(s) && !!this.kit.wall, due = big && this.time - this.lastDry > 14; if (due) this.lastDry = this.time;   // own timer: other tips must not hide this one
      if (due || (!big && !quiet)) this.say(big ? 'Out of mana. Raise walls' : 'Low mana. Keep moving', due, false); return false; }
    const to = { x: this.aim.x, z: this.aim.z }; this.clampAim(to);
    if (s.role === 'seed' && !this.seedTarget(to)) { if (!quiet) this.say('Aim at an enemy', false, false); return false; }
    if (s.role === 'hounds' && !this.freeHounds()) return false;
    if (s.role === 'demon') { this.setDemon(!this.demonOn); this.pressed(s, false); return true; }
    if (this.demonOn && s.skill.kind !== 'spell' && s.skill.kind !== 'curse') this.setDemon(false);
    // An infusion already flying to you counts if it lands before the cast ends.
    const infused = !!s.sim.usesInfusion && (h.infusions > 0 || (this.remnants.length > 0 && s.cast > T.remnantFly + 0.05));
    this.emit({ t: 'cast', skill: id, at: at(p), to: at(to), time: s.cast, infused, by: p.id });
    p.held = 0; p.set(s.role === 'hounds' ? 'command' : 'cast', Math.max(0.25, s.cast)); p.face = Math.atan2(to.x - p.x, to.z - p.z);
    if (s.cast <= 0) this.finish(s, to, infused); else this.cast = { slot: s, t: 0, len: s.cast, infused, to };
    return true;
  }
  private get base() { return T.baseHit * this.kit.mul; }
  /** Damage of relDamage 1 for the player's own spells right now. */
  private get power() { return this.base * (this.demonOn ? 1 + T.demonPerStack * Math.floor(this.stacks) : 1); }
  private finish(s: Slot, to: Vec2, infused: boolean) {
    const h = this.hud, p = this.player, m = s.sim, id = s.skill.id, tag: CastTag = { spirits: this.perCast(m.spawnsSpirits) };
    infused &&= h.infusions > 0; h.mana = Math.max(0, h.mana - s.mana); if (m.cooldown) this.cds.set(id, m.cooldown);
    if (infused) { h.infusions--; this.emit({ t: 'infusion', count: h.infusions, delta: -1, at: at(p) }); }
    if (this.kit.spenders.includes(s)) { this.spent.big++; if (infused) this.spent.infused++; }
    const plain = num(m.relDamage, 1), rel = infused ? num(m.infused?.relDamage, plain) : plain, dmg = rel * this.power, radius = Math.max(0.3, infused ? num(m.infused?.radius, num(m.radius, 2.5)) : num(m.radius, 2.5));
    let left = 0; const area = () => { while (tag.spirits > 0) this.spirit(tag, to.x + (this.rand() - 0.5) * radius, to.z + (this.rand() - 0.5) * radius); };
    if (num(m.spawnsSpirits, 0) > 0) this.callBreather(p);               // only fire spells carry spawnsSpirits; Comet and curses do not
    switch (s.role) {
      case 'wall': {
        this.raise(p, to, m, dmg, true, tag); break;
      }
      case 'seed': {
        const f = this.seedTarget(to); if (!f) break;                  // one seed per enemy; several enemies may carry one
        if (f.seed <= 0) this.emit({ t: 'seed', foe: f.id, on: true });
        f.seed = num(m.duration, 15); f.seedLeft = T.seedThreshold * this.power; area(); break;
      }
      case 'projectile': {
        const dx = to.x - p.x, dz = to.z - p.z, l = Math.hypot(dx, dz) || 1;
        this.shoot({ skill: id, x: p.x, z: p.z, dx: dx / l, dz: dz / l, speed: num(m.projectileSpeed, 10), left: T.projectileRange, dmg, radius, infused, by: p, side: 'you', cast: tag, counts: true }); break;
      }
      case 'storm': {
        const lim = Math.max(1, num(m.limit, 1)); if (this.storms.length >= lim) left = this.storms[0].life; while (this.storms.length >= lim) this.storms.shift();
        // "double bolts": twice as often. Data may give relDamage per bolt or per interval (both effects multiplied in); accept both.
        const twice = infused && /doubl/i.test(m.infused?.note ?? ''), each = twice && rel >= plain * 3 ? dmg / 2 : dmg;
        const st: Storm = { id: this.ids++, at: at(to), radius, life: num(m.duration, 4), next: 0.1, every: Math.max(0.05, num(m.impactInterval, 0.25)) / (twice ? 2 : 1), dmg: each, infused, hits: 0, told: false, age: 0 };
        this.storms.push(st); this.emit({ t: 'storm', id: st.id, at: st.at, radius, life: st.life, infused }); area(); break;
      }
      case 'comet': { const spot = at(to); this.emit({ t: 'comet', at: spot, radius, fall: T.cometFall, infused }); this.after(T.cometFall, () => { if (!this.explode(spot, radius, dmg, true, id, infused, 9)) this.say('Missed. Aim ahead of them', false, false); area(); }); break; }
      case 'curse': { const spot = at(to), wait = this.kit.curseDelay; this.after(wait, () => this.around(spot.x, spot.z, radius, (f) => { f.curse = num(m.duration, 6); })); this.emit({ t: 'explosion', skill: id, at: at(to), radius, infused }); break; }
      case 'hounds': { let n = 0; for (const d of this.minions) if (d.kind === 'hound' && !d.dead && !d.dash) { const a = (n++ / 3) * 6.2832 + this.time; d.dash = { x: to.x + Math.sin(a) * 1.3, z: to.z + Math.cos(a) * 1.3 }; d.life = 2.2; d.held = 0; d.set('command', 2.2); } break; }
      case 'nova': this.explode(at(to), radius, dmg, true, id, infused, 4); area(); break;
      default: break;                                                  // auras and permanent minions have nothing to press
    }
    this.pressed(s, infused, left);
  }
  /** A wall across the line from the caster. Yours and the Magus's have separate limits, so his never push out your own. */
  private raise(from: Ent, to: Vec2, m: SkillSim, dps: number, mine: boolean, tag: CastTag) {
    const dx = to.x - from.x, dz = to.z - from.z, l = Math.hypot(dx, dz) || 1, half = num(m.radius, 5) / 2, a = { x: to.x + (dz / l) * half, z: to.z - (dx / l) * half }, b = { x: to.x - (dz / l) * half, z: to.z + (dx / l) * half };
    const lim = Math.max(1, num(m.limit, 3)); let have = 0; for (const w of this.walls) if (w.mine === mine) have++;
    if (have >= lim) this.walls.splice(this.walls.findIndex((w) => w.mine === mine), 1);
    const w: Wall = { id: this.ids++, a, b, life: num(m.duration, 5), tick: 0, dps, mine }; this.walls.push(w); this.emit({ t: 'wall', id: w.id, a, b, life: w.life, by: from.id });
    while (tag.spirits > 0) { const u = this.rand(); this.spirit(tag, a.x + (b.x - a.x) * u, a.z + (b.z - a.z) * u); }
  }
  private seedTarget(to: Vec2): Ent | null {
    let best: Ent | null = null, bd = T.seedReach;                      // nearest to the cursor, preferring foes without a seed
    for (const f of this.foes) if (!f.dead) { const d = Math.hypot(f.x - to.x, f.z - to.z) - f.r + (f.seed > 0 ? 3 : 0); if (d < bd) { bd = d; best = f; } }
    return best;
  }
  private setDemon(on: boolean) {
    if (this.demonOn === on) return; this.demonOn = on; this.stacks = 0; this.player.kind = on ? 'demon' : 'witch'; this.emit({ t: 'demon', on });
    if (!on && this.kit.demon) this.cds.set(this.kit.demon.skill.id, num(this.kit.demon.sim.cooldown, 10));
  }

  // ---------------------------------------------------------------- damage
  private after(d: number, run: () => void) { this.later.push({ at: this.time + d, run }); }
  around(x: number, z: number, r: number, fn: (f: Ent, d: number) => void) { this.grid.near(x, z, r + 1.6, (i) => { const f = this.foes[i]; if (!f || f.dead) return; const d = Math.hypot(f.x - x, f.z - z); if (d <= r + f.r) fn(f, d); }); }
  private explode(p: Vec2, r: number, dmg: number, you: boolean, skill: SkillId, infused: boolean, push = 2.5, strong = infused) {
    this.emit({ t: 'explosion', skill, at: p, radius: r, infused });
    let n = 0; this.around(p.x, p.z, r, (f, d) => { n++; this.shove(f, f.x - p.x, f.z - p.z, d, push); this.hurt(f, dmg, you, strong); }); return n;
  }
  private shove(f: Ent, dx: number, dz: number, d: number, push: number) { if (f.kind === 'boss' || d < 0.01) return; f.kx += (dx / d) * push; f.kz += (dz / d) * push; }
  /** strong = infused, bomb or hound hits: these break a caster's ward; everything else is halved by it. */
  private hurt(f: Ent, amount: number, you: boolean, strong = false, dot = false) {
    if (f.dead || !(amount > 0)) return;
    if (f.curse > 0) amount *= T.curseMul; if (f.kind === 'boss' && this.exposed > 0) amount *= T.boss.exposed;
    if (f.ward && !dot) { if (strong) f.ward = false; else amount *= T.ward; }
    if (!dot) { const ig = (amount * T.igniteShare) / T.igniteTime; if (f.igniteT <= 0 || ig >= f.igniteDps) { f.igniteDps = ig; f.igniteT = T.igniteTime; f.igniteYou = you; } }
    f.hp -= amount; this.dealt += amount;
    if (f === this.boss && this.bossAi.phase === 1 && f.hp < f.maxHp / 2) { this.bossAi.owed += Math.max(1, f.maxHp / 2 - f.hp); f.hp = f.maxHp / 2; }
    if (!dot && this.numbers-- > 0) this.emit({ t: 'damage', at: at(f), amount: Math.round(amount), big: amount > 2.4 * this.base, by: you ? 'you' : 'legion' });
    if (f.seed > 0 && (f.seedLeft -= amount) <= 0) this.pop(f);
    if (f.hp <= 0) this.kill(f);
  }
  private pop(f: Ent) {
    if (f.seed <= 0) return; f.seed = 0; this.emit({ t: 'seed', foe: f.id, on: false }); const s = this.kit.bomb; if (!s) return;
    const spot = at(f), r = num(s.sim.radius, 2.5), dmg = num(s.sim.relDamage, 1) * this.power;
    this.after(0.07, () => { this.explode(spot, r, dmg, true, s.skill.id, false, 5, true); });
    if (s.sim.makesInfusion) { this.remnants.push({ at: spot, life: T.remnantTime, fly: 0 }); this.emit({ t: 'infusion', count: this.hud.infusions, delta: 0, at: spot }); }
  }
  private kill(f: Ent) {
    if (f.dead) return; f.dead = true; f.hp = 0; f.gone = 0.7; f.held = 0; f.set('die', 1); this.hud.score.kills++; this.pop(f); this.emit({ t: 'death', id: f.id, kind: f.kind, at: at(f) });
    if (!this.player.dead) this.hud.life = Math.min(this.hud.maxLife, this.hud.life + T.killHeal);
    if (f !== this.boss) return;
    this.boss = null; this.threat.length = 0; this.exposed = 0; for (const s of this.shots) if (s.side === 'foe') s.left = 0;
    if (this.hud.mode === 'boss') { for (const o of this.foes) if (!o.dead) this.after(0.15 + this.rand() * 0.6, () => this.kill(o)); this.ending ??= { t: 1.6, won: true }; this.say('Boss down', true); }
  }
  private hitPlayer(amount: number) {
    const h = this.hud, r = this.roll; if (this.player.dead || this.ending || (r.t > 0 && T.dodgeTime - r.t < T.dodgeInvuln)) return false;
    amount *= h.mode === 'free' ? 0.45 + 0.6 * Math.min(1, this.time / T.peak) + Math.max(0, this.time - T.peak) / 240 : h.mode === 'learn' ? 0.25 + 0.04 * Math.min(8, h.combo.streak) : h.mode === 'showreel' ? 0.3 : 1;
    h.life -= amount; if (h.mode === 'learn') h.life = Math.max(12, h.life); this.emit({ t: 'playerHit', amount: Math.round(amount * 10) / 10 });
    if (h.life <= 0) { const p = this.player; h.life = 0; if (this.demonOn) this.setDemon(false); p.dead = true; p.set('die', 9); this.cast = null; this.ending = { t: 1.4, won: false }; this.emit({ t: 'death', id: p.id, kind: 'witch', at: at(p) }); }
    return true;
  }

  // ---------------------------------------------------------------- walls, storms, ignite, remnants
  private stepFire() {
    for (const w of this.walls) {
      w.life -= STEP; if ((w.tick -= STEP) > 0) continue; w.tick = 0.25;
      const reach = Math.hypot(w.a.x - w.b.x, w.a.z - w.b.z) / 2 + T.wallHalfWidth;
      this.around((w.a.x + w.b.x) / 2, (w.a.z + w.b.z) / 2, reach, (f) => { if (segDist(f.x, f.z, w.a, w.b) > T.wallHalfWidth + f.r) return; f.igniteDps = Math.max(f.igniteT > 0 ? f.igniteDps : 0, w.dps * 0.25); f.igniteT = T.igniteTime; f.igniteYou = w.mine; this.hurt(f, w.dps * 0.25, w.mine, false, true); });
    }
    drop(this.walls, (w) => w.life <= 0);
    for (const s of this.storms) {
      s.life -= STEP; s.age += STEP; s.next -= STEP;
      while (s.next <= 0) {
        s.next += s.every; const a = this.rand() * 6.2832, d = Math.sqrt(this.rand()) * s.radius, spot = { x: s.at.x + Math.sin(a) * d, z: s.at.z + Math.cos(a) * d };
        this.emit({ t: 'bolt', storm: s.id, at: spot, radius: T.boltRadius }); this.around(spot.x, spot.z, T.boltRadius, (f, q) => { s.hits++; this.shove(f, f.x - spot.x, f.z - spot.z, q, 1.2); this.hurt(f, s.dmg, true, s.infused); });
      }
    }
    for (const s of this.storms) if (!s.told && s.hits === 0 && s.age > 1.2) { s.told = true; this.say('Missed. Aim ahead of them', false, false); }
    drop(this.storms, (s) => s.life <= 0);
    const spread = Math.floor(this.time * 2) !== Math.floor((this.time - STEP) * 2);
    for (const f of this.foes) {
      if (f.dead) continue; if (f.curse > 0) f.curse -= STEP;
      if (f.seed > 0 && (f.seed -= STEP) <= 0) { f.seed = 0; this.emit({ t: 'seed', foe: f.id, on: false }); }
      if (f.igniteT > 0) {
        f.igniteT -= STEP; this.hurt(f, f.igniteDps * STEP, f.igniteYou, false, true);
        if (spread && !f.dead && this.rand() < T.igniteSpread) { let o: Ent | null = null; this.around(f.x, f.z, 1.4, (n) => { if (!o && n !== f && n.igniteT <= 0) o = n; }); if (o) { const n = o as Ent; n.igniteT = T.igniteTime; n.igniteDps = f.igniteDps * T.igniteSpreadMul; n.igniteYou = f.igniteYou; } }
      }
      f.burning = f.igniteT > 0 ? Math.min(1, 0.35 + f.igniteT / T.igniteTime) : Math.max(0, f.burning - 3 * STEP);
    }
    const h = this.hud; let flying = 0;                                // remnants wait on the ground while you are full
    for (const m of this.remnants) {
      if (m.fly <= 0) { m.life -= STEP; if (h.infusions + flying < h.maxInfusions) m.fly = T.remnantFly; }
      if (m.fly > 0) { flying++; if ((m.fly -= STEP) <= 0) { m.fly = 0; if (h.infusions < h.maxInfusions) { m.life = 0; h.infusions++; flying--; this.infusionLeft = T.infusionTime; this.emit({ t: 'infusion', count: h.infusions, delta: 1, at: at(this.player) }); } } }
    }
    drop(this.remnants, (m) => m.life <= 0);
  }

  // ---------------------------------------------------------------- projectiles
  private shoot(o: Pick<Shot, 'skill' | 'x' | 'z' | 'dx' | 'dz' | 'speed' | 'left' | 'dmg' | 'radius' | 'by' | 'side'> & Partial<Shot>) {
    const s: Shot = { charged: false, infused: false, small: false, lob: false, cast: { spirits: 0 }, counts: false, skip: 0, ...o, id: this.ids++ }; this.shots.push(s); this.tellShot(s);
  }
  private tellShot(s: Shot) { this.emit({ t: 'projectile', id: s.id, skill: s.skill, from: at(s), to: { x: s.x + s.dx * s.left, z: s.z + s.dz * s.left }, speed: s.speed, charged: s.charged, ...(s.small ? { small: true } : {}), by: s.by.id }); }
  private stepShots() {
    const n = this.shots.length, p = this.player;
    for (let i = 0; i < n; i++) {
      const s = this.shots[i]; if (s.left <= 0) continue;
      const go = Math.min(s.left, s.speed * STEP), nx = s.x + s.dx * go, nz = s.z + s.dz * go; let hit: Ent | null = null;
      if (!s.charged && s.side !== 'foe') for (const w of this.walls) {
        const c = crossing(s.x, s.z, nx, nz, w.a, w.b); if (c < 0) continue;
        // The contract has no "became charged" event: end the plain projectile and launch a charged one from the crossing point.
        s.x += s.dx * go * c; s.z += s.dz * go * c; s.left -= go * c; this.emit({ t: 'projectileEnd', id: s.id, at: at(s) }); s.charged = true; s.dmg *= T.chargeMul; s.id = this.ids++; this.tellShot(s); s.left += go * c; break;
      }
      s.x = nx; s.z = nz; s.left -= go;
      if (s.side === 'foe') {
        if (Math.hypot(p.x - nx, p.z - nz) < p.r + 0.28) { if (this.hitPlayer(s.dmg)) s.left = 0; }
        else for (const m of this.minions) if (!m.dead && Math.hypot(m.x - nx, m.z - nz) < 0.6) { this.hurtMinion(m, s.dmg); s.left = 0; break; }
      } else if (!s.lob) { let bd = 9; this.around(nx, nz, s.small ? 0.2 : T.projectileHit, (f, d) => { if (f.id !== s.skip && d < bd) { bd = d; hit = f; } }); if (hit) s.left = 0; }
      if (Math.hypot(nx, nz) > this.size + 0.5) s.left = 0;
      if (s.left <= 1e-6) { s.left = 0; this.endShot(s, hit); }
    }
    drop(this.shots, (s) => s.left <= 0);
  }
  private endShot(s: Shot, hit: Ent | null) {
    const p = at(s); this.emit({ t: 'projectileEnd', id: s.id, at: p }); if (s.side === 'foe') return;
    if (s.counts) { this.spent.shots++; if (s.charged) this.spent.walled++; }
    this.explode(p, s.radius, s.dmg, s.side === 'you', s.skill, s.infused, s.small ? 1 : 3);
    if (hit) while (s.cast.spirits > 0) this.spirit(s.cast, p.x, p.z);
    if (!s.infused || s.small) return;
    const note = this.kit.slots.find((q) => q.skill.id === s.skill)?.sim.infused?.note ?? '', n = Math.max(4, Math.min(24, parseInt(/\d+/.exec(note)?.[0] ?? '12', 10)));
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.28318 + 0.13; this.shoot({ skill: s.skill, x: p.x, z: p.z, dx: Math.sin(a), dz: Math.cos(a), speed: 13, left: 6.5, dmg: s.dmg * T.ringRel, radius: 0.8, by: s.by, side: s.side, small: true, infused: true, charged: s.charged, skip: hit ? hit.id : 0 }); }
  }

  // ---------------------------------------------------------------- foes
  private spawnFoe(kind: 'foe_a' | 'foe_b', x: number, z: number) {
    const d = kind === 'foe_a' ? T.foeA : T.foeB, grow = this.hud.mode === 'free' ? 1 + 0.9 * Math.min(1, this.time / T.peak) : 1;
    const f = new Ent(this.ids++, kind, x, z, d.hp * grow * (0.85 + this.rand() * 0.3)); f.r = d.r; f.speed = d.speed * (kind === 'foe_b' ? 0.95 + this.rand() * 0.1 : 0.88 + this.rand() * 0.24); f.ward = kind === 'foe_b'; f.cd = 1 + this.rand() * 2; f.slot = this.rand(); this.fence(f, 0.3); f.px = f.x; f.pz = f.z; this.foes.push(f); this.add(f);
  }
  private spawnBoss(scale: number) {
    const b = new Ent(this.ids++, 'boss', 0, 10, Math.max(1500, this.kit.estimate() * T.boss.seconds * scale)); b.r = T.boss.r; b.speed = T.boss.speed; b.face = Math.PI;
    this.boss = b; this.foes.push(b); Object.assign(this.bossAi, { phase: 1, step: 0, t: 1.6, busy: 0, chase: 0, owed: 0, run: null }); this.add(b);
  }
  private stepFoes() {
    const p = this.player, pace = this.hud.mode === 'learn' ? 0.5 + 0.05 * Math.min(8, this.hud.combo.streak) : 1, turnK = 1 - Math.exp(-9 * STEP);
    for (let i = 0; i < this.foes.length; i++) {
      const f = this.foes[i]; if (f.dead) continue;
      f.x += f.kx * STEP; f.z += f.kz * STEP; f.kx *= 0.88; f.kz *= 0.88;
      if (f.kind === 'boss') { this.stepBoss(f); continue; }
      // Melee foes peel onto a hound, arsonist or magus right next to them. Raging Spirits are ignored, as in the game.
      let t: Ent = p, td = Math.hypot(p.x - f.x, p.z - f.z); if (td > 1.6) for (const m of this.minions) if (!m.dead) { const d = Math.hypot(m.x - f.x, m.z - f.z); if (d < 2.2 && d < td) { t = m; td = d; } }
      const dx = (t.x - f.x) / (td || 1), dz = (t.z - f.z) / (td || 1), ranged = f.kind === 'foe_b', touch = f.r + t.r; let wx = dx, wz = dz;
      if (ranged) { const want = td > 9 ? 1 : td < 6 ? -0.8 : 0, s = f.slot > 0.5 ? 0.5 : -0.5; wx = dx * want - dz * s; wz = dz * want + dx * s; }
      else if (td > 3) { const s = (f.slot - 0.5) * 0.9; wx = dx - dz * s; wz = dz + dx * s; }
      if (f.wind > 0) {
        wx = wz = 0;
        if ((f.wind -= STEP) <= 0) { f.cd = ranged ? 2.6 + f.slot : 0.9; if (ranged) this.shoot({ skill: 'foe_bolt', x: f.x, z: f.z, dx, dz, speed: 7.5, left: 15, dmg: T.foeB.dmg, radius: 0.3, by: f, side: 'foe' }); else if (td < touch + 0.75) { if (t === p) this.hitPlayer(T.foeA.dmg); else this.hurtMinion(t, T.foeA.dmg); } }
      } else if ((f.cd -= STEP) <= 0 && (ranged ? td < 12 : td < touch + 0.45)) { f.wind = ranged ? T.foeB.release : 0.38; f.set(ranged ? 'cast' : 'attack', f.wind + 0.1); }
      else if (!ranged && td < touch + 0.25) wx = wz = 0;
      let sx = 0, sz = 0;                                              // separation: packs flow instead of stacking
      this.grid.near(f.x, f.z, 1.1, (j) => { if (j === i) return; const o = this.foes[j]; if (!o || o.dead) return; const ax = f.x - o.x, az = f.z - o.z, min = f.r + o.r + 0.18, d2 = ax * ax + az * az; if (d2 >= min * min) return; const d = Math.sqrt(d2), push = (min - d) / min; sx += (d > 1e-4 ? ax / d : f.slot - 0.5) * push; sz += (d > 1e-4 ? az / d : 0.5 - f.slot) * push; });
      const v = f.speed * pace; f.vx += (wx * v + sx * 7 - f.vx) * turnK; f.vz += (wz * v + sz * 7 - f.vz) * turnK; f.x += f.vx * STEP; f.z += f.vz * STEP; this.fence(f, 0.3);
      f.face = turn(f.face, Math.atan2(dx, dz), 8 * STEP); f.set(Math.hypot(f.vx, f.vz) > 0.5 ? 'move' : 'idle');
    }
  }
  /** The gaoler. His timings are those of the model's clips (T.boss.clip), so a hit always lands on the frame that shows it. */
  private stepBoss(b: Ent) {
    const p = this.player, ai = this.bossAi, C = T.boss.clip, dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz) || 1, run = ai.run;
    if (run) {
      const ex = run.to.x - b.x, ez = run.to.z - b.z, l = Math.hypot(ex, ez), go = C.chargeSpeed * STEP;
      if (l <= go) { b.x = run.to.x; b.z = run.to.z; ai.run = null; ai.busy = C.chargeEnd; b.held = 0; b.set('idle'); this.act('recover', C.chargeEnd); } else { b.x += (ex / l) * go; b.z += (ez / l) * go; }
      // His ram runs ahead of him: anyone on the line between his feet and the ram's tip is hit, once.
      if (!run.hit && segDist(p.x, p.z, b, { x: b.x + Math.sin(b.face) * C.ram, z: b.z + Math.cos(b.face) * C.ram }) < T.boss.lane + p.r * 0.5) run.hit = this.hitPlayer(T.boss.charge);
      return;
    }
    if (ai.busy > 0) { ai.busy -= STEP; return; }                       // rooted while a clip plays
    if (ai.phase === 1 && ai.owed > 0) return this.burstOpen(b);
    if (this.exposed > 0) { this.exposed -= STEP; b.set('idle'); if (this.exposed <= 0) { ai.t = 0.7; this.say('Dodge the white', true); } return; }
    const turnTo = Math.atan2(dx, dz), walk = () => { b.face = turn(b.face, turnTo, 5 * STEP); if (d < 3.4) return b.set('idle'); b.x += (dx / d) * b.speed * STEP; b.z += (dz / d) * b.speed * STEP; b.set('move'); this.fence(b, 1.2); };
    if ((ai.t -= STEP) > 0) return walk();
    if (ai.step >= (ai.phase === 2 ? 5 : 3)) { ai.step = 0; ai.chase = 0; this.exposed = T.boss.window; b.held = 0; b.set('idle'); this.act('exposed', T.boss.window); this.say(this.kit.curse && b.curse < 1 ? 'Curse it. Then burn it' : 'Now burn it', true); return; }
    let move = ai.step % 3; if (move && d > T.boss.near) { if ((ai.chase += STEP) < T.boss.patience) return walk(); move = 0; }     // you ran: he walks after you, then charges
    ai.step++; ai.chase = 0; ai.t = ai.phase === 2 ? 0.12 : 0.45; b.face = turnTo; b.held = 0;
    if (move === 0) {
      const len = Math.max(2.5, Math.min(12, d - 1)), to = { x: b.x + (dx / d) * len, z: b.z + (dz / d) * len }, m = Math.hypot(to.x, to.z), lim = this.size - 1.5; if (m > lim) { to.x *= lim / m; to.z *= lim / m; }
      const ux = to.x - b.x, uz = to.z - b.z, l = Math.hypot(ux, uz) || 1; b.face = Math.atan2(ux, uz); b.set('cast', C.chargeStart); ai.busy = C.chargeStart + 1; this.act('windup', C.chargeStart);
      this.warn(at(b), T.boss.lane, C.chargeStart, () => { ai.busy = 0; ai.run = { to, hit: false }; b.held = 0; b.set('command', 9); this.act('run', l / C.chargeSpeed); }, { x: to.x + (ux / l) * C.ram, z: to.z + (uz / l) * C.ram }, l / C.chargeSpeed); return;
    }
    const big = move === 2, spot = this.ram(b), r = big ? T.boss.ringRadius : T.boss.slamRadius; b.set('attack', C.slam); ai.busy = C.slam; this.act(big ? 'ring' : 'slam', C.slam);
    this.warn(spot, r, C.slamHit, () => { if (Math.hypot(this.player.x - spot.x, this.player.z - spot.z) < r) this.hitPlayer(big ? T.boss.ring : T.boss.slam); if (big) this.shards(b, spot, ai.phase === 2 ? 18 : 14); });
  }
  /** Tells the renderer what he starts now and for how long. Only 'exposed' can be cut short, and only by 'phase'. */
  private act(act: Extract<ArenaEvent, { t: 'boss' }>['act'], time: number) { this.emit({ t: 'boss', act, time }); }
  /** Where the ram meets the floor: ahead of him, a little to his right. */
  private ram(b: Ent): Vec2 { const C = T.boss.clip, s = Math.sin(b.face), c = Math.cos(b.face); return { x: b.x + s * C.ramAhead - c * C.ramRight, z: b.z + c * C.ramAhead + s * C.ramRight }; }
  private shards(b: Ent, from: Vec2, n: number) { for (let i = 0; i < n; i++) { const a = (i / n) * 6.28318 + this.time; this.shoot({ skill: 'foe_ring', x: from.x, z: from.z, dx: Math.sin(a), dz: Math.cos(a), speed: 7, left: 20, dmg: T.boss.bolt, radius: 0.4, by: b, side: 'foe' }); } }
  /** Phase two starts only between attacks: his life holds at half until then, and the damage waiting is paid the moment it starts. */
  private burstOpen(b: Ent) {
    const ai = this.bossAi, C = T.boss.clip; ai.phase = 2; ai.step = 0; ai.chase = 0; ai.t = 0.4; ai.busy = C.phase; this.exposed = 0; b.held = 0; b.set('idle'); b.hp -= Math.min(ai.owed, b.maxHp * 0.12); ai.owed = 0; this.act('phase', C.phase);
    this.say('Faster now. Stay calm', true); if (this.hud.mode === 'boss') this.pack(8, 0.2);
    const spot = at(b); this.warn(spot, T.boss.ringRadius, C.phaseHit, () => { if (Math.hypot(this.player.x - spot.x, this.player.z - spot.z) < T.boss.ringRadius) this.hitPlayer(T.boss.ring); this.shards(b, spot, 18); });
  }
  private warn(p: Vec2, radius: number, time: number, hit: () => void, to?: Vec2, stay = 0) {
    const boss = this.boss, th = { at: p, to, radius, hits: this.time + time }; this.threat.push(th); this.emit({ t: 'telegraph', at: p, radius, time, shape: to ? 'line' : 'circle', ...(to ? { to, run: stay } : {}) });
    if (stay) this.after(time + stay, () => { const i = this.threat.indexOf(th); if (i >= 0) this.threat.splice(i, 1); });      // a charge keeps its lane dangerous while he runs
    this.after(time, () => { const i = this.threat.indexOf(th); if (!stay && i >= 0) this.threat.splice(i, 1); if (boss && !boss.dead) hit(); });
  }

  // ---------------------------------------------------------------- minions
  private perCast(n: number | undefined) { const s = this.kit.spirits; return s ? Math.min(num(n, 0), num(s.sim.count, 2)) : 0; }
  private spirit(tag: CastTag, x: number, z: number) {
    tag.spirits--; const s = this.kit.spirits; if (!s) return; const life = num(s.sim.duration, 5);
    if (this.skulls.length >= num(s.sim.limit, 10)) { let old = this.skulls[0]; for (const k of this.skulls) if (k.life < old.life) old = k; if (old) old.life = life; return; }
    const e = new Ent(this.ids++, 'skull', x + this.rand() - 0.5, z + this.rand() - 0.5, 1); e.life = life; e.speed = 9.5; e.r = 0.25; e.burning = 1; e.slot = this.rand(); this.skulls.push(e); this.add(e);
  }
  /** Spirits of Solerai: one per fire cast, untouchable, twelve seconds. At the cap the oldest is renewed. */
  private callBreather(by: Ent) {
    const s = this.kit.breathers; if (!s) return; const life = num(s.sim.duration, 12);
    for (let i = 0; i < num(s.sim.count, 1); i++) {
      if (this.breathers.length >= num(s.sim.limit, 6)) { let old = this.breathers[0]; for (const b of this.breathers) if (b.life < old.life) old = b; if (old) old.life = life; continue; }
      const a = this.rand() * 6.2832, e = new Ent(this.ids++, 'solerai', by.x + Math.sin(a) * 1.4, by.z + Math.cos(a) * 1.4, 1); e.life = life; e.speed = 6.5; e.r = 0.3; e.burning = 1; e.slot = this.rand(); e.cd = 0.3 + this.rand() * 0.7; this.fence(e, 0.4); e.px = e.x; e.pz = e.z; this.breathers.push(e); this.add(e);
    }
  }
  private stepBreathers() {
    const p = this.player, sk = this.kit.breathers; if (!sk) return; const reach = num(sk.sim.radius, 1.8), dmg = num(sk.sim.relDamage, 0.3) * this.base;
    this.breathers.forEach((b, i) => {
      b.life -= STEP; b.cd -= STEP; const t = this.nearest(b.x, b.z, 7, b.slot), a = this.time * 0.9 + (i / Math.max(1, this.breathers.length)) * 6.2832;
      if (t && Math.hypot(t.x - p.x, t.z - p.z) < T.breathLeash + t.r) {
        const dx = b.x - t.x, dz = b.z - t.z, l = Math.hypot(dx, dz) || 1, stand = t.r + reach * 0.6; this.go(b, t.x + (dx / l) * stand, t.z + (dz / l) * stand, 0.25); b.face = turn(b.face, Math.atan2(t.x - b.x, t.z - b.z), 12 * STEP);
        if (b.cd <= 0 && l < t.r + reach) {
          b.cd = T.breathEvery; b.face = Math.atan2(t.x - b.x, t.z - b.z); b.set('attack', 0.45);
          this.around(b.x, b.z, reach, (f, d) => { let off = Math.abs(Math.atan2(f.x - b.x, f.z - b.z) - b.face); if (off > Math.PI) off = 6.28318 - off; if (f === t || d < 0.3 || off < T.breathArc) this.hurt(f, dmg, false); });
        }
      } else this.go(b, p.x + Math.sin(a) * 2.6, p.z + Math.cos(a) * 2.6, 0.3);
      if (b.life <= 0) { b.dead = true; b.gone = 0; this.emit({ t: 'death', id: b.id, kind: 'solerai', at: at(b) }); }
    });
  }
  private addMinion(kind: 'hound' | 'arsonist' | 'magus', slot: number) {
    const a = slot * 2.1 + (kind === 'hound' ? 0.6 : kind === 'arsonist' ? 3.4 : 5), p = this.player, m = new Ent(this.ids++, kind, p.x + Math.sin(a) * 2, p.z + Math.cos(a) * 2, kind === 'magus' ? 60 : 30);
    m.slot = slot; m.speed = kind === 'hound' ? 7.2 : 5; m.r = kind === 'magus' ? 0.6 : 0.42; m.cd = 0.6 + this.rand(); m.burning = 0.6; this.fence(m, 0.5); m.px = m.x; m.pz = m.z; this.minions.push(m); this.add(m);
  }
  private hurtMinion(m: Ent, n: number) { if (!m.dead && !m.dash && (m.hp -= n) <= 0) this.fall(m, 7); }
  private fall(m: Ent, back: number) { m.dead = true; m.hp = 0; m.gone = 0.6; m.set('die', 1); this.revive.push({ t: back, kind: m.kind, slot: m.slot }); this.emit({ t: 'death', id: m.id, kind: m.kind, at: at(m) }); }
  private nearest(x: number, z: number, reach: number, bias = 0): Ent | null { let b: Ent | null = null, bd = reach; for (const f of this.foes) if (!f.dead) { const d = Math.hypot(f.x - x, f.z - z) - f.r + bias * f.slot; if (d < bd) { bd = d; b = f; } } return b; }
  private go(m: Ent, x: number, z: number, stop: number, sp = m.speed) {
    const dx = x - m.x, dz = z - m.z, d = Math.hypot(dx, dz) || 1, v = d > stop ? sp : 0, k = 1 - Math.exp(-8 * STEP); m.vx += ((dx / d) * v - m.vx) * k; m.vz += ((dz / d) * v - m.vz) * k; m.x += m.vx * STEP; m.z += m.vz * STEP; this.fence(m, 0.4);
    if (Math.hypot(m.vx, m.vz) > 0.6) { m.face = turn(m.face, Math.atan2(m.vx, m.vz), 14 * STEP); m.set('move'); } else m.set('idle'); return d;
  }
  private stepMinions() {
    const p = this.player, base = this.base;
    for (const r of this.revive) if ((r.t -= STEP) <= 0) this.addMinion(r.kind as 'hound', r.slot); drop(this.revive, (r) => r.t <= 0);
    for (const s of this.skulls) {
      s.life -= STEP; s.cd -= STEP; if (!s.target || s.target.dead) s.target = this.nearest(s.x, s.z, 14, 4 * (s.slot + 0.2));
      const t = s.target, wob = Math.sin(this.time * 7 + s.slot * 30) * 0.5;
      if (t) { const d = this.go(s, t.x + wob, t.z - wob, 0.2); if (d < t.r + 0.8 && s.cd <= 0) { s.cd = 0.4; s.set('attack', 0.2); this.hurt(t, num(this.kit.spirits?.sim.relDamage, 0.12) * base, false); } }
      else { const a = this.time * 2.4 + s.slot * 6.28; this.go(s, p.x + Math.sin(a) * 2.2, p.z + Math.cos(a) * 2.2, 0.3); }
      if (s.life <= 0) { s.dead = true; s.gone = 0; this.emit({ t: 'death', id: s.id, kind: 'skull', at: at(s) }); }
    }
    for (const m of this.minions) {
      if (m.dead) continue; m.cd -= STEP; m.hp = Math.min(m.maxHp, m.hp + 2 * STEP);
      if (m.kind === 'hound') {
        const sk = this.kit.hounds!, r = num(sk.sim.radius, 2.5);
        if (m.dash) { m.life -= STEP; if (this.go(m, m.dash.x, m.dash.z, 0.1, 16) < 0.7 || m.life <= 0) { this.explode(at(m), r, num(sk.sim.relDamage, 2) * base, false, sk.id, false, 7, true); this.fall(m, num(sk.sim.cooldown, 6)); } continue; }
        const t = Math.hypot(m.x - p.x, m.z - p.z) < 9 ? this.nearest(m.x, m.z, 7, 2 * m.slot) : null;
        if (t) { if (this.go(m, t.x, t.z, t.r + 0.5) < t.r + 1 && m.cd <= 0) { m.cd = 0.8; m.set('attack', 0.35); this.hurt(t, 0.25 * base, false); } } else { const a = m.slot * 2.1 + p.face + 0.8; this.go(m, p.x + Math.sin(a) * 2.2, p.z + Math.cos(a) * 2.2, 0.5); }
        if ((m.wind -= STEP) <= 0) { m.wind = 0.5; this.around(m.x, m.z, r, (f) => { if (f.igniteT < 1) { f.igniteDps = Math.max(f.igniteT > 0 ? f.igniteDps : 0, 0.06 * base); f.igniteT = T.igniteTime; f.igniteYou = false; } }); }
        continue;
      }
      const magus = m.kind === 'magus', sk = (magus ? this.kit.magus : this.kit.throwers)!, a = p.face + Math.PI + (magus ? 0 : (m.slot - 1) * 0.8), back = magus ? 2.6 : 2.1;
      if (m.wind > 0) { if ((m.wind -= STEP) <= 0) this.minionShot(m, sk, magus); continue; }
      const t = m.cd <= 0 ? this.nearest(m.x, m.z, 12, 3 * this.rand()) : null;
      if (!t) { this.go(m, p.x + Math.sin(a) * back, p.z + Math.cos(a) * back, 0.6); continue; }
      m.target = t; m.wind = magus ? num(sk.sim.castTime, 1.6) / this.kit.castSpeed : 0.45; m.cd = magus ? Math.max(m.wind + 0.2, T.magusEvery) : m.wind + 1.7 + this.rand() * 0.6; m.face = Math.atan2(t.x - m.x, t.z - m.z); m.held = 0; m.set(magus ? 'cast' : 'attack', m.wind + 0.15);
      if (magus) this.emit({ t: 'cast', skill: this.kit.inside?.id ?? sk.id, at: at(m), to: at(t), time: m.wind, infused: false, by: m.id });
    }
  }
  private minionShot(m: Ent, sk: Skill, magus: boolean) {
    const t = m.target && !m.target.dead ? m.target : this.nearest(m.x, m.z, 13); if (!t) return; const dx = t.x - m.x, dz = t.z - m.z, l = Math.hypot(dx, dz) || 1;
    // The Magus casts one of our fire spells: we pay part of the mana, and it summons spirits within the caps.
    const spell = magus ? this.kit.inside : null; if (magus) this.hud.mana = Math.max(0, this.hud.mana - num(spell?.sim.mana, 12) * T.magusManaShare);
    const tag: CastTag = { spirits: magus ? this.perCast(spell?.sim.spawnsSpirits) : 0 }; if (magus && num(spell?.sim.spawnsSpirits, 0) > 0) this.callBreather(m);
    if (spell && roleOf(spell) === 'wall') { const near = Math.min(l, 10); this.raise(m, { x: m.x + (dx / l) * near, z: m.z + (dz / l) * near }, spell.sim, num(sk.sim.relDamage, 0.25) * this.base, false, tag); return; }
    this.shoot({ skill: sk.id, x: m.x, z: m.z, dx: dx / l, dz: dz / l, speed: magus ? 12 : 9, left: magus ? 14 : l, dmg: num(sk.sim.relDamage, magus ? 1 : 0.3) * this.base, radius: num(sk.sim.radius, magus ? num(spell?.sim.radius, 2) : 1.6), by: m, side: 'legion', lob: !magus, cast: tag });
  }

  // ---------------------------------------------------------------- spawning
  private pack(n: number, casters: number) {
    const a = this.rand() * 6.2832, cx = Math.sin(a) * (this.size - 2.5), cz = Math.cos(a) * (this.size - 2.5);
    for (let i = 0; i < n; i++) { const b = this.rand() * 6.2832, d = Math.sqrt(this.rand()) * 0.55 * Math.sqrt(n); this.spawnFoe(this.rand() < casters ? 'foe_b' : 'foe_a', cx + Math.sin(b) * d, cz + Math.cos(b) * d); }
  }
  private stepSpawns() {
    const h = this.hud, mode = h.mode, cap = this.kit.cap; if (this.ending || (this.spawnT -= STEP) > 0) return; this.spawnT = 0.25; let n = 0; for (const f of this.foes) if (!f.dead) n++;
    if (mode === 'boss') { if (this.boss && this.bossAi.phase === 2 && n < 4) { this.pack(6, 0); this.spawnT = 6; } return; }
    let want: number, size: number, casters = 0.14;
    if (mode === 'learn') { const s = Math.min(10, h.combo.streak); want = 8 + (s * (cap - 18)) / 14; size = 6 + s; casters = s < 2 ? 0 : 0.12; }
    else if (mode === 'free') { const u = Math.min(1, this.time / T.peak); want = 14 + (cap - 14) * u * (2 - u); size = 9 + 9 * u; casters = 0.08 + 0.1 * u; if (this.time >= this.nextWave) { this.nextWave += 20; this.emit({ t: 'wave', n: ++this.wave }); } }
    else {                                                             // showreel breathes: build up, flood, then a boss, forever
      const c = this.time % 100, lap = Math.floor(this.time / 100) + 1; want = this.boss || c >= 72 ? cap * 0.3 : c < 12 ? cap * 0.45 : cap * (0.55 + 0.45 * Math.sin(((c - 12) / 60) * Math.PI)); size = 14;
      if (this.time >= this.nextWave) { this.nextWave += 25; this.emit({ t: 'wave', n: ++this.wave }); }
      if (c >= 72 && !this.boss && this.bossAi.reel !== lap) { this.spawnBoss(0.28); this.bossAi.reel = lap; }
    }
    const k = Math.min(size, 80 - n); if (n < want && k >= 1) { this.pack(Math.round(k), casters); this.spawnT = mode === 'learn' ? 1.2 : n < want * 0.6 ? 0.45 : 1; }
  }

  // ---------------------------------------------------------------- coach and combo
  private say(msg: string, now = false, ok = true) { const m = this.hud.mode; if (m === 'showreel' || (!now && this.time - this.lastSay < (m === 'learn' ? 2.5 : 7))) return; this.lastSay = this.time; this.emit({ t: 'coach', step: this.hud.combo.index, ok, msg: words(msg) }); }
  /** Big spells that are wasted without an infusion. */
  private needsInfusion(s: Slot) { return !!this.kit.bomb && s.role !== 'projectile' && this.kit.spenders.includes(s); }
  /** Seconds left on your own Firestorm. */
  raining() { let t = 0; for (const s of this.storms) t = Math.max(t, s.life); return t; }
  /** The best key to press now: the current combo step, or whatever that step still needs. */
  nextSlot(): Slot | null {
    const k = this.kit, h = this.hud, s = k.steps[h.combo.index]?.slot; if (!s) return null; const seeded = this.remnants.length > 0 || this.foes.some((f) => f.seed > 0 && !f.dead);
    if (s.role === 'storm' && this.raining() > s.cast + T.stormGrace) {      // still raining: spare infusions become Comets, keep one for the next storm
      if (k.comet && h.infusions > (this.raining() > 3.5 ? 0 : 1)) return k.comet;
      return k.bomb && !seeded && h.infusions < 2 ? k.bomb : (k.wall ?? s);
    }
    if (k.bomb && s.sim.usesInfusion && h.infusions <= 0) return this.remnants.length ? s : seeded ? (k.shot ?? k.wall ?? k.bomb) : k.bomb;
    return s.role === 'hounds' && !this.freeHounds() ? (k.shot ?? k.wall ?? s) : s;
  }
  private coachNext() {
    const st = this.kit.steps[this.hud.combo.index]?.slot, n = this.nextSlot(), k = this.kit; if (!st || !n) return;
    const why = n === st ? k.steps[this.hud.combo.index].say : st.role === 'storm' && this.raining() > T.stormGrace ? (n === k.comet ? 'Storm is up. Spare into Comet' : n === k.bomb ? 'Storm is up. Bank a seed' : 'Storm is up. Raise walls')
      : n === k.bomb ? 'Need an infusion. Plant again' : st.role === 'hounds' ? 'Hound returning. Keep casting' : n === k.wall ? 'Burn it. Pop the seed' : 'Shoot it. Pop the seed';
    this.say(why, true);
  }
  private pressed(s: Slot, infused: boolean, left = 0) {
    const c = this.hud.combo, steps = this.kit.steps, st = steps[c.index], learn = this.hud.mode === 'learn';
    if (s.role === 'storm' && left > T.stormGrace) { this.spent.early++; c.streak = 0; this.say('Storm still up. Wait for it', true, false); return; }   // it replaced a storm that was still raining
    if (!st) return;
    if (st.slot === s && (infused || !this.kit.bomb || !s.sim.usesInfusion)) {
      this.lastGood = this.time; c.index++;
      if (c.index >= steps.length) { c.index = 0; c.streak++; this.hud.bestStreak = Math.max(this.hud.bestStreak, c.streak); if (learn) this.say(PRAISE[(c.streak - 1) % PRAISE.length], true); } else if (learn) this.coachNext();
    } else if (this.needsInfusion(s) && !infused) { c.streak = 0; this.say('No infusion. Seed first', learn, false); }
    else if (learn && !this.demonOn && this.needsInfusion(s) && s !== this.kit.comet) this.say(`Not yet. ${this.nextSlot()?.key ?? st.slot.key} first`, true, false);
  }
  /** Curses are for bosses: the step is skipped while there is no boss, or he is cursed already. */
  private skipCurse() { const c = this.hud.combo, st = this.kit.steps; if (st.length < 2 || st[c.index]?.slot.role !== 'curse') return; if (!this.boss || this.boss.curse > 1) c.index = (c.index + 1) % st.length; }
  private stepCoach() {
    this.skipCurse();
    const h = this.hud, c = h.combo, key = this.nextSlot()?.key ?? null, quiet = this.time - this.lastSay, sayOf = (r: Slot) => this.kit.steps.find((s) => s.slot === r)?.say;
    if (key !== c.next) { c.next = key; if (h.mode === 'learn' && quiet > 1.2) this.coachNext(); }
    if (h.mode === 'learn') { if (c.streak > 0 && this.time - this.lastGood > 18) { c.streak = 0; this.lastGood = this.time; this.say('Streak lost. Start again', true, false); } else if (quiet > 6) this.coachNext(); }
    else if (h.mode === 'free' && this.time - this.toldIdle > 9) {
      this.toldIdle = this.time; const big = this.kit.spenders[0];
      if (big && h.infusions > 0 && h.infusions >= h.maxInfusions) this.say(sayOf(big) ?? 'Spend an infusion'); else if (this.kit.bomb && !h.infusions && !this.foes.some((f) => f.seed > 0)) this.say(sayOf(this.kit.bomb) ?? 'Plant a seed'); else if (this.kit.wall && this.kit.spirits && !this.walls.length) this.say('Walls ignite and raise skulls');
    }
  }

  // ---------------------------------------------------------------- helpers
  private add(e: Ent) { this.entities.push(e); this.emit({ t: 'spawn', id: e.id, kind: e.kind, at: at(e) }); return e; }
  private fence(e: Ent, pad: number) { const m = Math.hypot(e.x, e.z), lim = this.size - pad; if (m > lim) { e.x *= lim / m; e.z *= lim / m; } }
  private sweep() {
    let any = false; for (const e of this.entities) if (e.dead && e !== this.player && (e.gone -= STEP) <= 0) any = true; if (!any) return;
    const out = (e: Ent) => e.dead && e !== this.player && e.gone <= 0; drop(this.entities, out); drop(this.foes, out); drop(this.minions, out); drop(this.skulls, out); drop(this.breathers, out);
  }
}
const PRAISE = ['Clean. Again', 'Nice. Faster now', 'Perfect loop', 'They all burn', 'You have got it', 'Unstoppable'];
const at = (e: Vec2): Vec2 => ({ x: e.x, z: e.z });
const turn = (a: number, b: number, k: number) => { let d = (b - a) % 6.283185; if (d > Math.PI) d -= 6.283185; if (d < -Math.PI) d += 6.283185; return a + d * Math.min(1, k); };
function drop<X>(a: X[], out: (x: X) => boolean) { let n = 0; for (let i = 0; i < a.length; i++) if (!out(a[i])) a[n++] = a[i]; a.length = n; }

export function createArena(data: BuildData): Sim { return new Sim(data); }
