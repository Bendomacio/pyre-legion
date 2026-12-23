/** Which fire a node burns with. Only the node's own stat text decides:
 *  crimson if it helps minions, orange-gold if it helps your spells, both colours if it does both, dim gold for everything else. */
export type Flame = 'legion' | 'spell' | 'both' | 'plain';
export const FLAME_RULE = {
  legion: /\b(minions?|companions?|undead|skelet(?:on|al)\w*|hounds?|offerings?|raging spirits?|reviv(?:e|ing)|demon magus|corpses?)\b/i,
  spell: /\b(spells?|cast(?:s|ing)?|fire|ignit(?:e|es|ed|ing)|flammability|burning|infusions?|remnants?|area of effect|elemental damage|mana)\b/i,
} as const;
export function classify(stats: readonly string[]): Flame {
  // Judge line by line: "Minions deal 10% increased Fire Damage" is a minion line, not a spell line.
  let legion = false, spell = false;
  for (const line of stats) if (FLAME_RULE.legion.test(line)) legion = true; else if (FLAME_RULE.spell.test(line)) spell = true;
  return legion && spell ? 'both' : legion ? 'legion' : spell ? 'spell' : 'plain';
}
/** 0 = orange-gold, 1 = crimson, 0.5 = split. */
export const crimson = (f: Flame): number => (f === 'legion' ? 1 : f === 'both' ? 0.5 : 0);
