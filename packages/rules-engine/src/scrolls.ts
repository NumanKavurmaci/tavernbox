import type { InventoryItem } from './classes.ts';
import type { Content } from './content.ts';

/**
 * Spell Scrolls. A scroll in a bag is the magic item "spell-scroll" with the
 * spell written on it as its `base`: "spell-scroll:fireball". What the level
 * of that spell decides (rarity, save DC, attack bonus, worth) is read here,
 * so that nothing else has to know the table.
 */

/** Why the check of a scroll above its reader is rolled: the reason the log and the dice show. */
export const READ_SCROLL = 'Read a Spell Scroll';
/** The index every Spell Scroll in a bag has. */
export const SPELL_SCROLL = 'spell-scroll';

/** "Spell Scroll" of the rules: save DC and spell attack bonus by the level of the spell, cantrip first. */
const NUMBERS: ReadonlyArray<readonly [dc: number, attack: number]> = [[13, 5], [13, 5], [13, 5], [15, 7], [15, 7], [17, 9], [17, 9], [18, 10], [18, 10], [19, 11]];
const RARITIES = ['common', 'common', 'uncommon', 'uncommon', 'rare', 'rare', 'very-rare', 'very-rare', 'very-rare', 'legendary'] as const;

/** A Spell Scroll as the rules read it. */
export interface Scroll {
  /** The index of the spell written on it. */
  spell: string;
  /** "Fireball". */
  name: string;
  level: number;
  rarity: (typeof RARITIES)[number];
  /** The scroll's own save DC and spell attack bonus. */
  dc: number;
  attack: number;
  /** The classes whose spell list has the spell: only they can read it. */
  classes: readonly string[];
}

/** The Spell Scroll a bag entry is; nothing for anything else, and for a scroll that names no spell of the rules. */
export function scrollOf(item: Pick<InventoryItem, 'index' | 'base'>, content: Content): Scroll | undefined {
  if (item.index !== SPELL_SCROLL || item.base === undefined) return undefined;
  const spell = content.spell(item.base);
  const numbers = spell ? NUMBERS[spell.level] : undefined;
  if (!spell || !numbers) return undefined;
  return { spell: spell.index, name: spell.name, level: spell.level, rarity: RARITIES[spell.level]!, dc: numbers[0], attack: numbers[1], classes: spell.classes };
}

/** What a class that reads a scroll above its own spells has to roll: an ability check with its spellcasting ability. */
export const scrollCheckDc = (level: number): number => 10 + level;

/** Copying a spell into a spellbook: two hours and 50 GP for each level of the spell. */
export const COPY_MINUTES_PER_LEVEL = 120;
export const COPY_GP_PER_LEVEL = 50;
