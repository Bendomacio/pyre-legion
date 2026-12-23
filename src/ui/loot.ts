/** Loot Judge: reads an item copied from Path of Exile 2 and scores it with the rules in data.loot. Pure text in, plain data out. */
import type { GearSlot, LootRule } from '../contracts/schema';
import type { SavedItem } from './store';

export interface ItemLine { text: string; origin: 'explicit' | 'implicit' | 'rune' | 'enchant'; tier?: number }
export interface Item { cls: string; rarity: string; name: string; base: string; level: number; ilvl: number; lines: ItemLine[]; corrupted: boolean; unidentified: boolean; sockets: number }
export interface Match { line: number; label: string; value: number; factor: number; weight: number }
export type Verdict = 'vendor' | 'keep' | 'upgrade' | 'wear';
export interface Judgement { item: Item; slot: string | null; slotName: string; score: number; saved?: SavedItem; savedKey: string; verdict: Verdict; why: string; matches: Match[]; missing: string[] }
export type Parsed = { ok: true; item: Item } | { ok: false; error: string };

const MAX = 20_000;
/** Item class words as the game prints them -> slot ids the data may use, best first. */
const CLASS: [RegExp, string[]][] = [
  [/\bwands?\b/i, ['wand', 'weapon']], [/quarterstaves|quarterstaff/i, []], [/\bstaves|\bstaff/i, ['staff', 'weapon']],
  [/sceptres?/i, ['sceptre', 'offhand', 'weapon']], [/\bfoci\b|\bfocus/i, ['focus', 'offhand']], [/shields?|bucklers?/i, ['shield', 'offhand']],
  [/helm/i, ['helmet', 'helm']], [/body armou?r/i, ['body', 'body_armour', 'chest']], [/gloves/i, ['gloves']], [/boots/i, ['boots']],
  [/\bbelts?\b/i, ['belt']], [/amulets?/i, ['amulet']], [/\brings?\b/i, ['ring', 'rings', 'ring1']], [/jewels?/i, ['jewel', 'jewels']],
  [/charms?/i, ['charm', 'charms']], [/life flasks?/i, ['life_flask', 'flask', 'flasks']], [/mana flasks?/i, ['mana_flask', 'flask', 'flasks']], [/flasks?/i, ['flask', 'flasks']],
];
const SUFFIX = /\s*\((implicit|rune|augmented|desecrated|fractured|crafted|enchant|unmet)\)/gi;
const STATS = /^(physical|elemental|fire|cold|lightning|chaos) damage:|^(critical (hit|strike) chance|attacks per second|weapon range|armour|evasion( rating)?|energy shield|block chance|chance to block|spirit|quality.*|reload time|limited to|radius|currently has|stack size|requires|requirements|level|str|dex|int|intelligence|strength|dexterity|sockets|item level|note|charges|recovers|lasts|consumes)\b.*:?.*$/i;

/** Drop roll ranges "52(50-60)", tag markup "[A|B]", trailing notes and thousands commas so the rules see plain wording. */
export function cleanLine(s: string): string {
  return s.replace(/\[([^\]|]*)\|([^\]]*)\]/g, '$2').replace(/\[([^\]]*)\]/g, '$1').replace(/(\d)\([^)]*\d[^)]*\)/g, '$1')
    .replace(SUFFIX, '').replace(/\s+[\u2014\u2013\uFFFD-]\s*Unscalable Value$/i, '').replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/\s+/g, ' ').trim();
}
export function parseItem(raw: string): Parsed {
  const text = raw.slice(0, MAX).replace(/\r\n?/g, '\n').replace(/[\u200B-\u200F\u2060\uFEFF]/g, '').trim();
  if (!text) return { ok: false, error: 'Nothing pasted yet' };
  const lines = text.split('\n').map(l => l.trim());
  const ri = lines.findIndex(l => /^Rarity:/i.test(l));
  if (ri < 0) return { ok: false, error: 'That is not a copied item' };
  const cls = (lines.find(l => /^Item Class:/i.test(l)) ?? '').replace(/^Item Class:\s*/i, '');
  const rarity = lines[ri]!.replace(/^Rarity:\s*/i, '').toLowerCase();
  const end = lines.findIndex((l, i) => i > ri && /^-{4,}$/.test(l));
  const head = lines.slice(ri + 1, end < 0 ? undefined : end).filter(Boolean);
  if (!head.length) return { ok: false, error: 'The item has no name' };
  const base = cleanLine(head[1] ?? head[0]!), name = cleanLine(head[0]!);
  const item: Item = { cls, rarity, name, base, level: 0, ilvl: 0, lines: [], corrupted: false, unidentified: false, sockets: 0 };
  const sections: string[][] = [[]];
  for (const l of end < 0 ? [] : lines.slice(end + 1)) { if (/^-{4,}$/.test(l)) sections.push([]); else if (l) sections[sections.length - 1]!.push(l); }
  let tier: number | undefined, implicit = false;
  const modSections = sections.map(sec => {
    const mods: ItemLine[] = [];
    for (const l of sec) {
      let m: RegExpMatchArray | null;
      if ((m = l.match(/^Requires:?\s*Level\s*(\d+)/i)) || (m = l.match(/^Level:\s*(\d+)/i))) { item.level = Number(m[1]); continue; }
      if ((m = l.match(/^Item Level:\s*(\d+)/i))) { item.ilvl = Number(m[1]); continue; }
      if ((m = l.match(/^Sockets:\s*(.+)/i))) { item.sockets = m[1]!.split(/\s+/).filter(Boolean).length; continue; }
      if (/^(Corrupted|Mirrored|Sanctified|Split)$/i.test(l)) { if (/^Corrupted$/i.test(l)) item.corrupted = true; continue; }
      if (/^Unidentified$/i.test(l)) { item.unidentified = true; continue; }
      if (l.startsWith('{')) { const t = l.match(/Tier:\s*(\d+)/i); tier = t ? Number(t[1]) : undefined; implicit = /implicit/i.test(l); continue; }
      const origin: ItemLine['origin'] = /\(rune\)/i.test(l) ? 'rune' : /\(enchant\)/i.test(l) ? 'enchant' : /\(implicit\)/i.test(l) || implicit ? 'implicit' : 'explicit';
      const c = cleanLine(l);
      if (!c || STATS.test(c) || /^\(.*\)$/.test(c)) continue;
      mods.push({ text: c, origin, tier });
    }
    tier = undefined; implicit = false;
    return mods;
  });
  // Flavour text and usage notes have no numbers; keep only lines that could be a modifier.
  for (const sec of modSections) for (const l of sec) if (/\d/.test(l.text) || l.origin !== 'explicit') item.lines.push(l);
  return { ok: true, item };
}

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z]/g, '');
export function slotFor(item: Item, rules: LootRule[], gear: GearSlot[]): string | null {
  const have = [...new Set([...rules.flatMap(r => r.slots), ...gear.map(g => g.id)])];
  const hit = CLASS.find(([re]) => re.test(item.cls)) ?? (item.cls ? undefined : CLASS.find(([re]) => re.test(item.base)));
  if (!hit) return null;
  for (const want of hit[1]) { const f = have.find(x => norm(x) === norm(want)); if (f) return f; }
  return null;
}
const compiled = new WeakMap<LootRule, RegExp | null>();
function re(rule: LootRule): RegExp | null {
  let r = compiled.get(rule);
  if (r === undefined) { try { r = new RegExp(rule.pattern, 'i'); } catch { r = null; } compiled.set(rule, r); }
  return r;
}
/** Rolls grow with item level, so a level 10 ring is judged against level 10 rolls, not endgame ones. */
export const levelScale = (level: number): number => Math.min(1, 0.4 + 0.6 * level / 65);
function factor(v: number, r: LootRule, k: number): number {
  const t = (x: number) => x <= 6 ? Math.max(1, Math.round(x * k)) : x * k, good = t(r.good), great = t(r.great), perfect = t(r.perfect);
  if (v >= perfect) return 1;
  if (v >= great) return 0.8 + 0.2 * (v - great) / Math.max(1e-6, perfect - great);
  if (v >= good) return 0.6 + 0.2 * (v - good) / Math.max(1e-6, great - good);
  return Math.max(0.1, 0.5 * v / Math.max(1e-6, good));
}
/** An item holds six modifiers, so 100 means the best six rules for that slot, all perfect. */
export function rate(texts: string[], slot: string | null, rules: LootRule[], level: number): { score: number; matches: Match[]; missing: string[] } {
  const mine = slot ? rules.filter(r => r.slots.some(s => norm(s) === norm(slot))) : [], k = levelScale(level), matches: Match[] = [], total = new Map<LootRule, number>();
  texts.forEach((text, line) => {
    for (const r of mine) {
      const m = re(r)?.exec(text); if (!m) continue;
      const nums = m.slice(1).filter(x => x !== undefined).map(Number).filter(Number.isFinite);
      const v = !nums.length ? r.perfect : /^adds/i.test(text) && nums.length > 1 ? (nums[0]! + nums[1]!) / 2 : nums[0]!;
      const sum = (total.get(r) ?? 0) + v; total.set(r, sum);
      matches.push({ line, label: r.label, value: v, factor: factor(sum, r, k), weight: r.weight }); break;
    }
  });
  let got = 0; for (const [r, v] of total) got += r.weight * factor(v, r, k);
  const best = mine.map(r => r.weight).sort((a, b) => b - a).slice(0, 6).reduce((a, b) => a + b, 0);
  return { score: best ? Math.round(Math.min(100, 100 * got / best)) : 0, matches,
    missing: mine.filter(r => !total.has(r)).sort((a, b) => b.weight - a.weight).map(r => r.label).filter((l, i, a) => a.indexOf(l) === i).slice(0, 3) };
}
export function judge(item: Item, rules: LootRule[], gear: GearSlot[], saved: Record<string, SavedItem>, level: number): Judgement {
  const slot = slotFor(item, rules, gear), used = !!slot && rules.some(r => r.slots.some(s => norm(s) === norm(slot)));
  const slotName = gear.find(g => g.id === slot)?.name ?? slot ?? item.cls, { score, matches, missing } = rate(item.lines.map(l => l.text), slot, rules, level);
  const keys = slot && norm(slot).startsWith('ring') ? [`${slot}#1`, `${slot}#2`] : [slot ?? ''];
  // What you wear is scored again at today's level, so old gear fades as you grow.
  const now = (k: string): number => saved[k] ? rate(saved[k]!.mods, slot, rules, level).score : -1;
  const savedKey = keys.sort((a, b) => now(a) - now(b))[0]!, cur = saved[savedKey] ? { ...saved[savedKey]!, score: now(savedKey) } : undefined, early = item.level > level;
  let verdict: Verdict, why: string;
  if (item.unidentified) { verdict = 'keep'; why = 'Identify it, then paste again'; }
  else if (!used) { verdict = 'vendor'; why = 'This build does not use it'; }
  else if (score < 14) { verdict = 'vendor'; why = matches.length ? 'Rolls are too weak' : 'Nothing here helps you'; }
  else if (early) { verdict = !cur || score > cur.score ? 'keep' : 'vendor'; why = verdict === 'keep' ? `Wear it at level ${item.level}` : `Your saved item wins by ${cur!.score - score}`; }
  else if (!cur) { verdict = score >= 25 ? 'wear' : 'keep'; why = score >= 25 ? 'No saved item in this slot' : 'Fine until something better drops'; }
  else if (score >= cur.score + 8) { verdict = 'wear'; why = `Beats your saved item by ${score - cur.score}`; }
  else if (score > cur.score) { verdict = 'upgrade'; why = `Slightly better, by ${score - cur.score}`; }
  else { verdict = score >= 50 ? 'keep' : 'vendor'; why = score === cur.score ? 'Same as your saved item' : `Your saved item wins by ${cur.score - score}`; }
  return { item, slot, slotName, score, saved: cur, savedKey, verdict, why, matches, missing };
}
/** Shorter wording for bars and chips; the full line stays in the tooltip. */
export function shortMod(s: string): string {
  return s.replace(/\(\d[^)]*\)/g, '').replace(/ and \+?#%? (to |increased )?(maximum )?/g, ' + ').replace(/#%?/g, '').replace(/\s+/g, ' ').replace(/^\s*\+?%?\s*/, '').replace(/^(to )?Level of all (.+?) Skills$/i, '$2 levels').replace(/^Gain (of )?Damage as Extra /i, 'Extra ')
    .replace(/^Allies in your Presence (deal|have) /i, 'Allies: ').replace(/Critical Hit Chance/i, 'crit chance').replace(/^Chance for Spell Skills (to )?fire additional Projectiles$/i, 'Extra Projectiles')
    .replace(/^(to|increased)\s+/i, '').replace(/\s+/g, ' ').trim().replace(/^[a-z]/, c => c.toUpperCase());
}
export const looksLikeItem = (s: string): boolean => /^\s*(Item Class:|Rarity:)/i.test(s) && /Rarity:/i.test(s.slice(0, 400));
export const toSaved = (j: Judgement): SavedItem => ({ name: j.item.name, base: j.item.base, score: j.score, mods: j.item.lines.map(l => l.text).slice(0, 16), at: Date.now() });
