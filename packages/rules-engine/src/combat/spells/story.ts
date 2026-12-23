/**
 * Spells whose work is done in the story: the engine counts what they cost
 * (the slot, Concentration, the Material components) and the GM tells what
 * comes of them. A record here says so on purpose, and gives the GM the rule
 * in one line at the moment the spell is cast, so that nothing is made up
 * where the rules speak.
 */
import { componentCost, type SpellInfo } from '../../content.ts';

export interface UtilitySpell {
  /**
   * What the rules say the spell does, in a line or two, for the one who tells
   * the story. In English with the game's terms as the rules spell them, as the
   * rest of what the GM is told. How long it lasts, Concentration and what its
   * components are worth are not repeated here: `spellRule` reads them from the
   * rule data.
   */
  rule: string;
}

/** Every spell that is resolved in the story on purpose, by SRD index. */
export const UTILITY_SPELLS: Readonly<Record<string, UtilitySpell>> = {
  augury: {
    rule: 'The caster asks about a course of action it plans to take within the next 30 minutes, and you answer with one omen: Weal (good results), Woe (bad), Weal and woe (both) or Indifference (neither). Each casting after the first before a Long Rest has a cumulative 25 percent chance of no answer.',
  },
  'comprehend-languages': {
    rule: 'The caster understands the literal meaning of any language it hears or sees signed, and of writing whose surface it touches (about 1 minute a page). It decodes no symbols or secret messages, and gives the caster no words of its own in that language.',
  },
  'detect-magic': {
    rule: 'The caster senses magical effects within 30 ft of itself. With a Magic action it sees a faint aura around each visible creature or object there that bears magic, and learns the school of an effect a spell made. 1 ft of stone, dirt or wood, 1 inch of metal or a thin sheet of lead blocks it.',
  },
  identify: {
    rule: 'Touching one object through the casting, the caster learns the properties of a magic item and how to use them, whether it needs Attunement, how many charges it has, and which spells affect it. Touching a creature instead tells which ongoing spells affect it.',
  },
  'locate-object': {
    rule: 'The caster names an object it has seen within 30 ft at least once, or a kind of object, and senses the direction to it while it is within 1,000 ft, and the direction it moves in. Any thickness of lead in the way blocks it.',
  },
  scrying: {
    rule: 'The caster names a creature on the same plane, which makes a Wisdom saving throw against the spell: +5 if the caster only heard of it, -5 if it knows it well, and -2, -4 or -10 with a likeness, a possession or a part of its body. On a failure an Invisible sensor stays within 10 ft of the creature and the caster sees and hears through it; on a success nothing happens and the spell cannot be tried on that creature for 24 hours. A place the caster has seen can be named instead: the sensor stays there.',
  },
  'speak-with-animals': {
    rule: 'The caster understands Beasts and talks with them, and can use the Influence action on them. A Beast can at the least tell of nearby places and monsters and of what it perceived in the past day.',
  },
  'speak-with-dead': {
    rule: 'A corpse within 10 ft that has a mouth answers up to five questions. It knows only what it knew in life, answers briefly, cryptically or with repetition, and owes no truth to an enemy; it learns nothing new and cannot guess at the future. The spell fails on what was Undead when it died, and on a corpse it was cast on within the past 10 days.',
  },
  // No climbing in the engine: where a wall or a ceiling can be walked is the GM's to tell.
  'spider-climb': {
    rule: 'One willing creature touched walks up walls and across ceilings with its hands free, and has a Climb Speed equal to its Speed. With a level 3+ slot, one more creature for each level above 2.',
  },
  // A level 5 spell of the Ranger alone: no character of the levels the game plays (1 to 12) has a slot for it.
  'swift-quiver': {
    rule: 'When the spell is cast, and as a Bonus Action on each later turn until it ends, the caster makes two attacks with a weapon that shoots Arrows or Bolts. The spell supplies the ammunition, which is spent as it is shot.',
  },
};

/**
 * The line the GM reads when a spell of the story is cast: its name, how long
 * it lasts and what it asks for (from the rule data), and what it does (from
 * `UTILITY_SPELLS`). Undefined for a spell that has no record there.
 */
export function spellRule(spell: SpellInfo): string | undefined {
  const record = UTILITY_SPELLS[spell.index];
  if (!record) return undefined;
  const cost = componentCost(spell.material);
  const terms = [
    ...(spell.concentration ? ['Concentration'] : []),
    ...(spell.duration && !/^instantaneous$/i.test(spell.duration) ? [spell.duration] : []),
    ...(cost ? [`Material components worth ${cost.gp} GP${cost.spent ? (cost.spent === cost.gp ? ', consumed' : `, ${cost.spent} GP of them consumed`) : ''}`] : []),
  ];
  return `${spell.name}${terms.length > 0 ? ` (${terms.join(', ')})` : ''}: ${record.rule}`;
}
