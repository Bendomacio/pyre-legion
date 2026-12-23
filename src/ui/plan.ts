/** Reads the build data and answers "what is true at level N". Pure, so it can be tested without a page. */
import type { BuildData, BarSlot, CampaignReward, Boss, Heat, Skill, Stage, Support } from '../contracts/schema';
import { spentAt } from '../tree/plan';
import { lineId } from './store';

export interface Milestone { level: number; kind: 'stage' | 'skill' | 'ascendancy' | 'bonus'; id: string; name: string; heat?: Heat }
export interface SocketView { support: Support; lit: boolean }
export interface SlotView { slot: BarSlot; skill: Skill; lit: boolean; at: number; supports: SocketView[] }
/** A helper without a key: what it costs, how many, its gems, and the spell inside the Demon Magus. */
export interface AllyView { skill: Skill; lit: boolean; at: number; cost: number; count: number; supports: SocketView[]; inside: Skill | null }
export interface GemCut { level: number; name: string; kind: 'skill' | 'support' | 'spirit'; skill?: Skill; forSkill?: Skill }
export interface Change { from: number; to: number; stage?: Stage; skills: Skill[]; lost: Skill[]; gems: { support: Support; skill: Skill }[]; spirit: number; ascendancy: number; bonuses: CampaignReward[] }

export class Plan {
  readonly skill = new Map<string, Skill>(); readonly support = new Map<string, Support>();
  readonly milestones: Milestone[];
  /** Level a skill first matters: its own requirement, or the stage that first uses it, whichever is later. */
  readonly unlock = new Map<string, number>();
  constructor(readonly data: BuildData) {
    for (const s of data.skills) this.skill.set(s.id, s);
    for (const s of data.supports) this.support.set(s.id, s);
    for (const st of data.stages) for (const id of [...st.bar.map(b => b.skill), ...st.spirit.used.map(u => u.skill), ...(st.legion ?? []).map(l => l.skill)]) {
      const sk = this.skill.get(id);
      if (sk && !this.unlock.has(id)) this.unlock.set(id, Math.max(st.from, sk.charLevel));
    }
    for (const s of data.skills) if (!this.unlock.has(s.id)) this.unlock.set(s.id, Math.max(1, s.charLevel));
    const m: Milestone[] = [];
    for (const st of data.stages) m.push({ level: st.from, kind: 'stage', id: st.id, name: st.title });
    for (const s of data.skills) m.push({ level: this.unlock.get(s.id) as number, kind: s.kind === 'ascendancy' ? 'ascendancy' : 'skill', id: s.id, name: s.name, heat: s.heat });
    for (const r of data.rewards) if (r.must && r.level) m.push({ level: r.level, kind: 'bonus', id: r.id, name: r.reward });
    this.milestones = m.filter(x => x.level >= 1 && x.level <= 100).sort((a, b) => a.level - b.level);
  }
  stage(level: number): Stage {
    const s = this.data.stages;
    return s.find(x => level >= x.from && level <= x.to) ?? [...s].reverse().find(x => level >= x.from) ?? s[0] as Stage;
  }
  private gems(ids: string[], level: number): SocketView[] { return ids.flatMap(id => { const support = this.support.get(id); return support ? [{ support, lit: level >= support.charLevel }] : []; }); }
  bar(level: number): SlotView[] {
    const out: SlotView[] = [];
    for (const slot of this.stage(level).bar) {
      const skill = this.skill.get(slot.skill); if (!skill) continue;
      const at = this.unlock.get(skill.id) ?? skill.charLevel, supports = this.gems(slot.supports, level);
      out.push({ slot, skill, lit: level >= at, at, supports });
    }
    return out;
  }
  /** Minions and buffs with no key. They fight on their own, so they sit apart from the bar. */
  always(level: number): AllyView[] {
    const st = this.stage(level), onBar = new Set(st.bar.map(b => b.skill)), cost = new Map(st.spirit.used.map(u => [u.skill, u])), held = new Map((st.legion ?? []).map(l => [l.skill, l]));
    return this.data.skills.filter(s => !onBar.has(s.id) && (cost.has(s.id) || held.has(s.id) || (s.key === null && s.heat === 'legion' && s.kind !== 'support' as string)))
      .map(skill => ({ skill, at: this.unlock.get(skill.id) as number, lit: level >= (this.unlock.get(skill.id) as number), cost: cost.get(skill.id)?.cost ?? 0, count: cost.get(skill.id)?.count ?? 1, supports: this.gems(held.get(skill.id)?.supports ?? [], level), inside: this.skill.get(held.get(skill.id)?.inside ?? '') ?? null }))
      .filter(x => x.lit || x.at <= st.to);
  }
  next(level: number, kinds?: Milestone['kind'][]): Milestone | undefined { return this.milestones.find(m => m.level > level && (!kinds || kinds.includes(m.kind))); }
  prev(level: number): Milestone | undefined { return [...this.milestones].reverse().find(m => m.level < level); }
  /** Everything that lands together on the next level that changes the bar. */
  nextUp(level: number): { level: number; items: Milestone[] } | undefined {
    const n = this.next(level, ['skill', 'ascendancy', 'stage']); if (!n) return;
    const same = this.milestones.filter(m => m.level === n.level && m.kind !== 'bonus'), skills = same.filter(m => m.kind !== 'stage');
    return { level: n.level, items: skills.length ? skills : same };
  }
  nextGem(level: number): GemCut | undefined {
    const c: GemCut[] = [];
    for (const [id, at] of this.unlock) { const s = this.skill.get(id) as Skill; if (at > level && s.kind !== 'ascendancy') c.push({ level: at, name: s.name, kind: s.spirit ? 'spirit' : 'skill', skill: s }); }
    for (const st of this.data.stages) if (st.to > level) for (const b of [...st.bar, ...(st.legion ?? [])]) for (const id of b.supports) {
      const s = this.support.get(id); if (!s) continue;
      const at = Math.max(st.from, s.charLevel, this.unlock.get(b.skill) ?? 1);
      const had = this.data.stages.some(o => o.from < st.from && [...o.bar, ...(o.legion ?? [])].some(x => x.skill === b.skill && x.supports.includes(id)));
      if (at > level && at <= st.to && !had) c.push({ level: at, name: s.name, kind: 'support', forSkill: this.skill.get(b.skill) });
    }
    return c.sort((a, b) => a.level - b.level || (a.kind === 'support' ? 1 : 0) - (b.kind === 'support' ? 1 : 0))[0];
  }
  change(from: number, to: number): Change | null {
    if (to <= from) return null;
    const a = this.stage(from), b = this.stage(to), bar = (l: number) => this.bar(l).filter(x => x.lit), both = (l: number) => [...bar(l), ...this.always(l).filter(x => x.lit)], was = new Set(bar(from).map(x => x.skill.id)), now = bar(to), helped = new Set(both(from).map(x => x.skill.id));
    const gemsWas = new Set(both(from).flatMap(x => x.supports.filter(s => s.lit).map(s => x.skill.id + s.support.id)));
    const skills = now.filter(x => !was.has(x.skill.id)).map(x => x.skill);
    for (const x of this.always(to)) if (x.lit && from < x.at) skills.push(x.skill);
    const nowIds = new Set(now.map(x => x.skill.id));
    const c: Change = { from, to, stage: a.id !== b.id ? b : undefined, skills, lost: [...was].filter(id => !nowIds.has(id)).map(id => this.skill.get(id) as Skill),
      gems: both(to).filter(x => helped.has(x.skill.id)).flatMap(x => x.supports.filter(s => s.lit && !gemsWas.has(x.skill.id + s.support.id)).map(s => ({ support: s.support, skill: x.skill }))),
      spirit: b.spirit.total - a.spirit.total, ascendancy: spentAt(this.data, to).ascendancy - spentAt(this.data, from).ascendancy,
      bonuses: this.data.rewards.filter(r => r.must && r.level && r.level > from && r.level <= to) };
    return c.stage || c.ascendancy || c.skills.length || c.gems.length || c.bonuses.length ? c : null;
  }
  /** Bonuses the player has walked past without ticking. */
  missing(level: number, done: Record<string, 1>): CampaignReward[] { return this.data.rewards.filter(r => r.must && !done[r.id] && (r.level ?? 1) <= level); }
  nextBonus(level: number, done: Record<string, 1>): CampaignReward | undefined {
    return this.missing(level, done)[0] ?? this.data.rewards.filter(r => r.must && !done[r.id]).sort((a, b) => (a.level ?? 1) - (b.level ?? 1))[0];
  }
  boss(level: number): Boss | undefined {
    const b = [...this.data.bosses].sort((x, y) => (x.level ?? 1) - (y.level ?? 1));
    const last = b[b.length - 1];   // the list ends with the campaign: in maps an old boss would only mislead
    return b.find(x => (x.level ?? 1) >= level) ?? (last && level <= (last.level ?? 1) + 4 ? last : undefined);
  }
  todo(level: number, done: Record<string, 1>): { id: string; text: string; done: boolean }[] {
    const st = this.stage(level); return st.now.map(text => { const id = lineId(st.id, text); return { id, text, done: !!done[id] }; });
  }
}
export const words = (s: string): number => s.trim().split(/\s+/).filter(w => /[\p{L}\d]/u.test(w)).length;
/** Take lines until the words budget is spent. Always returns at least one. */
export function within<T>(items: T[], text: (t: T) => string, budget: number, max: number): T[] {
  const out: T[] = []; let n = 0;
  for (const i of items) { const w = words(text(i)); if (out.length && (out.length >= max || n + w > budget)) break; out.push(i); n += w; }
  return out;
}
