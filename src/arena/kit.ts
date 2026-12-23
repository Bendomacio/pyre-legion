import type { BuildData, Skill, SkillSim, Stage } from '../contracts/schema';
import { T } from './tuning';
/** What a skill does in the arena. Decided from the data, so an unknown id still gets a sensible behaviour. */
export type Role = 'wall' | 'seed' | 'projectile' | 'storm' | 'comet' | 'nova' | 'curse' | 'buff' | 'demon' | 'hounds' | 'spirits' | 'breathers' | 'thrower' | 'caster';
export function roleOf(s: Skill): Role {
  const k = `${s.id} ${s.asset ?? ''}`.toLowerCase(), m = s.sim ?? {};
  if (/raging_?spirit/.test(k)) return 'spirits';
  if (/solerai/.test(k)) return 'breathers';
  if (/hound/.test(k)) return 'hounds';
  if (/magus/.test(k)) return 'caster';
  if (/demon_?form/.test(k)) return 'demon';
  if (s.kind === 'minion') return 'thrower';
  if (m.makesInfusion) return 'seed';
  if (/wall/.test(k)) return 'wall';
  if (m.projectileSpeed) return 'projectile';
  if (m.impactInterval) return 'storm';
  if (/comet|meteor/.test(k)) return 'comet';
  if (s.kind === 'curse') return 'curse';
  if (s.kind === 'buff') return 'buff';
  return 'nova';
}
export interface Slot { key: string; skill: Skill; role: Role; sim: SkillSim; cast: number; mana: number; }
export const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
export const words = (s: string, max = 6) => s.trim().split(/\s+/).slice(0, max).join(' ');
const INSTANT: Role[] = ['hounds', 'demon', 'spirits', 'breathers', 'thrower', 'caster', 'buff'];

/** Everything one stage of the build can do: bar, combo, permanent minions, and the pools that follow from them. */
export class Kit {
  slots: Slot[] = []; byKey = new Map<string, Slot>(); steps: { slot: Slot; say: string }[] = [];
  spirits: Skill | null = null; hounds: Skill | null = null; throwers: Skill | null = null; magus: Skill | null = null; breathers: Skill | null = null;
  /** The spell socketed in the Demon Magus, and how many Arsonists this stage affords. */
  inside: Skill | null = null; throwerCount = 0;
  curseDelay: number; castSpeed: number; mul: number; cap: number; maxMana: number; manaRegen: number;
  bomb: Slot | null; wall: Slot | null; shot: Slot | null; hound: Slot | null; demon: Slot | null; curse: Slot | null; storm: Slot | null; comet: Slot | null; spenders: Slot[];
  constructor(data: BuildData, stage: Stage) {
    const pack = Math.max(0, Math.min(100, num(stage.power?.pack, 50)));
    this.castSpeed = T.castSpeed((num(stage.from, 1) + num(stage.to, 1)) / 2); this.mul = 1 + pack / 100; this.cap = Math.min(80, Math.round(T.capBase + (T.capPack * pack) / 97));
    for (const b of stage.bar ?? []) {
      const skill = data.skills.find((s) => s.id === b.skill); if (!skill) continue; const sim = skill.sim ?? {}, role = roleOf(skill);
      const slot: Slot = { key: b.key, skill, role, sim, cast: Math.max(0, num(sim.castTime, INSTANT.includes(role) ? 0 : 0.8)) / this.castSpeed, mana: Math.max(0, num(sim.mana, 0)) };
      this.slots.push(slot); this.byKey.set(b.key.toLowerCase(), slot);
    }
    // A minion or aura exists if it is on the bar or reserved this stage. If no stage ever lists it, fall back to its level.
    const tracked = new Set(data.stages.flatMap((s) => [...(s.spirit?.used ?? []).map((u) => u.skill), ...(s.legion ?? []).map((l) => l.skill), ...(s.bar ?? []).map((b) => b.skill)]));
    const here = new Set([...(stage.spirit?.used ?? []).map((u) => u.skill), ...(stage.legion ?? []).map((l) => l.skill), ...this.slots.map((s) => s.skill.id)]);
    for (const s of data.skills) {
      if (!here.has(s.id) && (tracked.has(s.id) || s.heat !== 'legion' || num(s.charLevel, 1) > stage.to)) continue;
      const r = roleOf(s), skill: Skill = s.sim ? s : { ...s, sim: {} };
      if (r === 'spirits') this.spirits ??= skill; else if (r === 'breathers') this.breathers ??= skill; else if (r === 'hounds') this.hounds ??= skill; else if (r === 'thrower') this.throwers ??= skill; else if (r === 'caster') this.magus ??= skill;
    }
    if (this.magus) { const id = stage.legion?.find((l) => l.skill === this.magus!.id)?.inside; this.inside = data.skills.find((s) => s.id === id) ?? null; }
    if (this.throwers) this.throwerCount = num(stage.spirit?.used.find((u) => u.skill === this.throwers!.id)?.count, num(this.throwers.sim.count, 2));
    const of = (r: Role) => this.slots.find((s) => s.role === r) ?? null;
    this.bomb = of('seed'); this.wall = of('wall'); this.shot = of('projectile'); this.hound = of('hounds'); this.demon = of('demon'); this.curse = of('curse'); this.storm = of('storm'); this.comet = of('comet');
    this.curseDelay = num(parseFloat(this.curse?.skill.numbers?.find((n) => /takes hold/i.test(n.label))?.value ?? ''), T.curseDelay);
    const spend = this.slots.filter((s) => s.sim.usesInfusion), big = spend.filter((s) => s.role !== 'projectile'); this.spenders = big.length ? big : spend;
    for (const c of stage.combo ?? []) { const slot = this.slots.find((s) => s.skill.id === c.skill); if (slot) this.steps.push({ slot, say: words(c.say || slot.skill.name) }); }
    if (!this.steps.length) for (const s of this.slots) this.steps.push({ slot: s, say: words(s.skill.name) });
    this.maxMana = Math.round(Math.max(T.manaMin, this.slots.reduce((a, s) => a + s.mana, 0) * (this.storm ? T.lateFactor : T.manaFactor), 2.2 * Math.max(0, ...this.slots.map((s) => s.mana)))); this.manaRegen = this.regen();
  }
  /** One good six second loop: how often each key is pressed. Sizes both the mana pool and the boss, so they follow the data. */
  private loop(): Map<Slot, number> {
    const m = new Map<Slot, number>(), late = !!this.storm; if (this.wall) m.set(this.wall, 2); if (this.bomb) m.set(this.bomb, late ? 2.3 : 1.6); if (this.curse) m.set(this.curse, 0.7);
    for (const s of this.slots) if (s.role === 'storm' || s.role === 'comet' || s.role === 'nova') m.set(s, s.role === 'comet' ? 1.3 : 1);
    if (this.shot) { let busy = 0; for (const [s, n] of m) busy += s.cast * n; m.set(this.shot, Math.max(0, 6 - busy) / Math.max(0.2, this.shot.cast + 0.1)); }
    return m;
  }
  /** Mana per second: a little less than the loop wants, so waste is felt but the wall is always affordable. */
  private regen() { let n = 0; for (const [s, k] of this.loop()) n += (s.mana * k) / 6; if (this.magus) n += (num(this.inside?.sim.mana, 12) * T.magusManaShare) / T.magusEvery; return Math.max(12, n * (this.storm ? T.lateCover : T.manaCover)); }
  /** Rough damage per second of this stage's loop against the boss. */
  estimate(): number {
    let rel = 0; const inf = (s: Slot) => num(s.sim.infused?.relDamage, num(s.sim.relDamage, 1));
    for (const [s, n] of this.loop()) {
      if (s.role === 'wall') rel += num(s.sim.relDamage, 0.3) * 4 * n * 0.5;
      else if (s.role === 'storm') {
        const twice = /doubl/i.test(s.sim.infused?.note ?? ''), per = twice && inf(s) < 3 * num(s.sim.relDamage, 1) ? 2 * inf(s) : inf(s);
        rel += per * (Math.min(6, num(s.sim.duration, 6)) / num(s.sim.impactInterval, 0.2)) * Math.min(1, ((T.boltRadius + T.boss.r) / num(s.sim.infused?.radius, num(s.sim.radius, 3))) ** 2) * T.est.storm;
      } else if (s.role !== 'curse') rel += inf(s) * n * (s.role === 'projectile' ? T.est.shot : 1);
    }
    let dps = rel / 6;
    if (this.spirits) dps += num(this.spirits.sim.limit, 10) * num(this.spirits.sim.relDamage, 0.12) * T.est.skulls;
    if (this.breathers) dps += num(this.breathers.sim.limit, 6) * num(this.breathers.sim.relDamage, 0.3) * T.est.breath;
    if (this.hounds) dps += num(this.hounds.sim.limit, 1) * (num(this.hounds.sim.relDamage, 2) / 9 + 0.15);
    if (this.throwers) dps += (this.throwerCount * num(this.throwers.sim.relDamage, 0.3)) / 2.4;
    if (this.magus) dps += num(this.magus.sim.relDamage, 0.3) * T.est.magusWall;
    return dps * T.baseHit * this.mul * (this.curse ? 1 + (T.curseMul - 1) * T.est.curse : 1);
  }
}
