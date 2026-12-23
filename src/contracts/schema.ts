/** Data contract for the whole guide. OWNER: lead. The lead writes src/data/build.json; everyone else only reads it. */
export type SkillId = string; export type StageId = string;
export type Heat = 'you' | 'legion' | 'support' | 'defence';           // drives colour coding everywhere
export interface Stat { label: string; value: string; }
export interface Source { label: string; url: string; }
export interface SkillSim {                                             // numbers the arena uses; real 1.0 values unless noted
  castTime?: number; mana?: number; cooldown?: number; radius?: number; duration?: number; count?: number; limit?: number;
  projectileSpeed?: number; impactInterval?: number; relDamage?: number;
  makesInfusion?: boolean; usesInfusion?: boolean; spawnsSpirits?: number; infused?: { radius?: number; relDamage?: number; note?: string };
}
export interface Skill {
  id: SkillId; name: string; heat: Heat; kind: 'spell'|'minion'|'command'|'buff'|'curse'|'meta'|'ascendancy';
  key: string | null; gemLevel: number; charLevel: number; spirit?: number;
  hook: string;          // <= 8 words. What it IS, in plain words
  use: string;           // <= 16 words. When to press it
  numbers: Stat[];       // max 4
  asset: string;         // vfx/model id the world shows, e.g. 'flame_wall'
  sim: SkillSim; source: Source[];
}
export interface Support { id: string; name: string; tier: number; charLevel: number; why: string; /* <= 10 words */ }
export interface BarSlot { key: string; skill: SkillId; supports: string[]; }
export interface ComboStep { key: string; skill: SkillId; say: string; /* <= 6 words */ command?: boolean; }
export interface GearAim { slot: string; aim: string; /* <= 10 words */ }
export interface Stage {
  id: StageId; from: number; to: number; act: string; title: string;     // title <= 4 words
  mantra: string;        // <= 9 words, the one thing to remember
  now: string[];         // 2-5 do-this-now items, <= 12 words each
  watch: string[];       // 0-2 dangers, <= 12 words each
  bar: BarSlot[]; combo: ComboStep[];
  spirit: { total: number; used: { skill: SkillId; cost: number; count?: number }[] };  // cost is the total for all of them
  legion?: { skill: SkillId; supports: string[]; inside?: SkillId }[];     // keyless helpers: their supports; `inside` = the spell socketed in the Demon Magus (always gem level 1)
  gear: GearAim[]; treeOrder: number[];                                   // node ids gained in this stage, in order
  ascendancy: number[];
  power: { pack: number; boss: number; defence: number; minions: number };  // 0-100, from the build engine
  computed?: Stat[];                                                     // PoB numbers with assumptions
  pob?: string;
}
/** An optional trade in the ascendancy. `sim` patches the arena and world while it is on. */
export interface Swap { id: string; ask: string; icon: SkillId; from: number; drop: number[]; take: number[]; gains: string; loses: string; sim?: Record<SkillId, Partial<SkillSim>>; }
export interface CampaignReward { id: string; act: number; zone: string; name: string; how: string; reward: string; pick?: string; must: boolean; level?: number; }
export interface Boss { id: string; act: number; zone: string; name: string; dodge: string; answer: string; level?: number; }
export interface GearSlot { id: string; name: string; bases: { level: number; name: string }[]; affixes: { text: string; weight: number; good?: string }[]; runes: string[]; uniques: { name: string; why: string; tier: 'early'|'mid'|'luxury' }[]; }
export interface LootRule { slots: string[]; pattern: string; label: string; weight: number; good: number; great: number; perfect: number; }
export interface BuildData {
  meta: { name: string; tagline: string; klass: string; ascendancy: string; patch: string; checked: string; provisional: boolean; };
  skills: Skill[]; supports: Support[]; stages: Stage[];
  rewards: CampaignReward[]; bosses: Boss[]; gear: GearSlot[]; loot: LootRule[];
  buildFile?: { filename: string; content: string; howto: string } | null;
  troubleshooting: { symptom: string; fix: string }[];
  sources: Source[];
  swaps?: Swap[];
}
