import { ABILITIES, type Ability, type Skill } from './abilities.ts';
import type { DamageType } from './content.ts';
import { MUSICAL_INSTRUMENTS } from './classes.ts';
import { MENTAL_ABILITIES, type MagicInitiateList, type MentalAbility, type OriginFeat } from './origins.ts';

/* ------------------------------------------------------------------ */
/* Origin feats                                                         */
/* ------------------------------------------------------------------ */

/** Origin feats that ask the player for nothing. */
export const PLAIN_ORIGIN_FEATS = ['alert', 'savage-attacker', 'lucky', 'tough', 'healer', 'tavern-brawler'] as const satisfies readonly OriginFeat[];
export type PlainOriginFeat = (typeof PLAIN_ORIGIN_FEATS)[number];

export const isPlainOriginFeat = (id: string): id is PlainOriginFeat => (PLAIN_ORIGIN_FEATS as readonly string[]).includes(id);

/** Choices a feat that trains gives: skills and tools for Skilled, Musical Instruments for a Musician, Artisan's Tools for a Crafter. */
export const FEAT_TOOLS = 3;

/**
 * Fast Crafting (Crafter): what each kind of Artisan's Tools makes after a
 * Long Rest, as equipment indexes. The feat trains three of these tools.
 */
export const FAST_CRAFTING = {
  'carpenters-tools': ['ladder', 'torch'],
  'leatherworkers-tools': ['case-crossbow-bolt', 'case-map-or-scroll', 'pouch'],
  'masons-tools': ['block-and-tackle'],
  'potters-tools': ['jug', 'lamp'],
  'smiths-tools': ['ball-bearings', 'bucket', 'caltrops', 'grappling-hook', 'pot-iron'],
  'tinkers-tools': ['bell', 'shovel', 'tinderbox'],
  'weavers-tools': ['basket', 'rope', 'net', 'tent'],
  'woodcarvers-tools': ['club', 'greatclub', 'quarterstaff'],
} as const satisfies Record<string, readonly string[]>;
export const CRAFTER_TOOLS = Object.keys(FAST_CRAFTING) as Array<keyof typeof FAST_CRAFTING>;

/** An Origin feat with what it asks the player to choose. */
export type FeatChoice =
  | { id: PlainOriginFeat }
  /** Three in all, in any mix. */
  | { id: 'skilled'; skills: Skill[]; tools?: string[] }
  /** Three Musical Instruments. */
  | { id: 'musician'; instruments: string[] }
  /** Three kinds of Artisan's Tools from the Fast Crafting table. */
  | { id: 'crafter'; tools: string[] }
  | {
      id: 'magic-initiate';
      list: MagicInitiateList;
      ability: MentalAbility;
      /** Two cantrips from the list. */
      cantrips: string[];
      /** One level 1 spell from the list. */
      spell: string;
    };

/** Origin feats that train three tools of the player's choice: where the tools come from, and how the engine names a bad choice. */
const TOOL_FEATS: Partial<Record<OriginFeat, { from: readonly string[]; code: string; message: string }>> = {
  musician: { from: MUSICAL_INSTRUMENTS, code: 'musician-instruments', message: `Musician gives ${FEAT_TOOLS} different Musical Instruments` },
  crafter: { from: CRAFTER_TOOLS, code: 'crafter-tools', message: `Crafter gives ${FEAT_TOOLS} different Artisan's Tools from the Fast Crafting table: ${CRAFTER_TOOLS.join(', ')}` },
};

const pickedTools = (feat: FeatChoice): string[] => (feat.id === 'musician' ? feat.instruments : feat.id === 'crafter' || feat.id === 'skilled' ? feat.tools : undefined) ?? [];

/** The tools an Origin feat trains. */
export const featTools = (feat: FeatChoice): string[] => pickedTools(feat).slice(0, FEAT_TOOLS);

/** What is wrong with the tools picked for a feat that trains three, if anything. */
export function featToolsIssue(feat: FeatChoice): { code: string; message: string } | undefined {
  const rule = TOOL_FEATS[feat.id];
  if (!rule) return undefined;
  const picked = pickedTools(feat);
  const fine = picked.length === FEAT_TOOLS && new Set(picked).size === picked.length && picked.every((index) => rule.from.includes(index));
  return fine ? undefined : { code: rule.code, message: rule.message };
}

/* ------------------------------------------------------------------ */
/* General feats                                                        */
/* ------------------------------------------------------------------ */

/** General feats whose only choice is the ability they raise by 1. */
export const PLAIN_GENERAL_FEATS = [
  'grappler',
  'great-weapon-master',
  'polearm-master',
  'sentinel',
  'sharpshooter',
  'crossbow-expert',
  'dual-wielder',
  'defensive-duelist',
  'shield-master',
  'crusher',
  'piercer',
  'slasher',
  'war-caster',
  'telekinetic',
  'resilient',
  'heavy-armor-master',
  'mage-slayer',
  'inspiring-leader',
  'speedy',
] as const;
export type PlainGeneralFeat = (typeof PLAIN_GENERAL_FEATS)[number];

/** Feats that add a set spell and a level 1 spell of the player's choice. */
export const TOUCHED_FEATS = ['fey-touched', 'shadow-touched'] as const;
export type TouchedFeat = (typeof TOUCHED_FEATS)[number];

export const GENERAL_FEATS = ['ability-score-improvement', ...PLAIN_GENERAL_FEATS, ...TOUCHED_FEATS, 'elemental-adept', 'skill-expert'] as const;
export type GeneralFeat = (typeof GENERAL_FEATS)[number];

/** Epic Boons whose only choice is the ability they raise by 1. */
export const PLAIN_EPIC_BOONS = [
  'boon-of-combat-prowess',
  'boon-of-dimensional-travel',
  'boon-of-fate',
  'boon-of-fortitude',
  'boon-of-irresistible-offense',
  'boon-of-recovery',
  'boon-of-speed',
  'boon-of-spell-recall',
  'boon-of-the-night-spirit',
  'boon-of-truesight',
] as const;
export type PlainEpicBoon = (typeof PLAIN_EPIC_BOONS)[number];

/** The Epic Boon feats: a class level of 19 or higher can take one, and what it adds to an ability score can pass 20. */
export const EPIC_BOONS = [...PLAIN_EPIC_BOONS, 'boon-of-energy-resistance', 'boon-of-skill'] as const;
export type EpicBoon = (typeof EPIC_BOONS)[number];
export const EPIC_BOON_LEVEL = 19;
/** How high a feat takes an ability score, and how high an Epic Boon does. */
export const FEAT_SCORE_MAX = 20;
export const EPIC_SCORE_MAX = 30;

/** A General feat other than the Ability Score Improvement, or an Epic Boon: a feat that raises one ability by 1 and adds something of its own. */
export type TakenGeneralFeat = Exclude<GeneralFeat, 'ability-score-improvement'> | EpicBoon;
export type FeatId = OriginFeat | GeneralFeat | EpicBoon;

/** Damage types Elemental Adept can master. */
export const ELEMENTAL_ADEPT_TYPES = ['acid', 'cold', 'fire', 'lightning', 'thunder'] as const satisfies readonly DamageType[];
export type ElementalAdeptType = (typeof ELEMENTAL_ADEPT_TYPES)[number];

/** Damage types the Boon of Energy Resistance protects against; it takes two of them. */
export const ENERGY_RESISTANCE_TYPES = ['acid', 'cold', 'fire', 'lightning', 'necrotic', 'poison', 'psychic', 'radiant', 'thunder'] as const satisfies readonly DamageType[];
export type EnergyResistanceType = (typeof ENERGY_RESISTANCE_TYPES)[number];
export const ENERGY_RESISTANCES = 2;

/** A General feat or an Epic Boon with what it asks the player to choose; `ability` is the score it raises by 1. */
export type GeneralFeatChoice =
  /** Resilient: the ability is also the saving throw the character becomes proficient in. */
  | { id: PlainGeneralFeat; ability: Ability }
  | { id: PlainEpicBoon; ability: Ability }
  /** Two damage types to have Resistance to. */
  | { id: 'boon-of-energy-resistance'; ability: Ability; damageTypes: EnergyResistanceType[] }
  /** Proficiency in every skill, and Expertise in one that has none yet. */
  | { id: 'boon-of-skill'; ability: Ability; expertise: Skill }
  /** One level 1 spell of the feat's schools. */
  | { id: TouchedFeat; ability: Ability; spell: string }
  | { id: 'elemental-adept'; ability: Ability; damageType: ElementalAdeptType }
  /** A skill to become proficient in, and a proficient skill to gain Expertise in. */
  | { id: 'skill-expert'; ability: Ability; skill: Skill; expertise: Skill };

/**
 * A feat taken at a class level that grants one (level 4, 8, 12 and the extra
 * levels of the Fighter and the Rogue): the Ability Score Improvement, a
 * General feat, or an Origin feat.
 */
export type LevelFeat =
  | {
      id: 'ability-score-improvement';
      /** +2 to one ability or +1 to two. */
      increases: Partial<Record<Ability, number>>;
    }
  | GeneralFeatChoice
  | FeatChoice;

/** What a General feat asks of the character before it can be taken. */
export interface GeneralFeatDef {
  /** The abilities the feat can raise by 1. */
  abilities: readonly Ability[];
  /** One of these scores must be 13 or higher. */
  minimum?: readonly Ability[];
  /** Training or a feature the character must have. */
  requires?: 'shield' | 'heavy-armor' | 'spellcasting';
  /** An Epic Boon: for the feat of a class level of 19 or higher, and its increase takes the score as high as 30. */
  epic?: true;
  /** Can be taken again, each time with another choice. */
  repeatable?: true;
  /** A spell the feat always keeps prepared and casts once a day without a slot, and the schools of the level 1 spell the player adds to it. */
  magic?: { spell: string; schools: readonly string[] };
  /** A cantrip the feat teaches. */
  cantrip?: string;
}

const STR_DEX = ['str', 'dex'] as const;

export const GENERAL_FEAT_DEFS: Readonly<Record<TakenGeneralFeat, GeneralFeatDef>> = {
  grappler: { abilities: STR_DEX, minimum: STR_DEX },
  'great-weapon-master': { abilities: ['str'], minimum: ['str'] },
  'polearm-master': { abilities: STR_DEX, minimum: STR_DEX },
  sentinel: { abilities: STR_DEX, minimum: STR_DEX },
  sharpshooter: { abilities: ['dex'], minimum: ['dex'] },
  'crossbow-expert': { abilities: ['dex'], minimum: ['dex'] },
  'dual-wielder': { abilities: STR_DEX, minimum: STR_DEX },
  'defensive-duelist': { abilities: ['dex'], minimum: ['dex'] },
  'shield-master': { abilities: ['str'], requires: 'shield' },
  crusher: { abilities: ['str', 'con'] },
  piercer: { abilities: STR_DEX },
  slasher: { abilities: STR_DEX },
  'war-caster': { abilities: MENTAL_ABILITIES, requires: 'spellcasting' },
  telekinetic: { abilities: MENTAL_ABILITIES, cantrip: 'mage-hand' },
  resilient: { abilities: ABILITIES },
  'heavy-armor-master': { abilities: ['str', 'con'], requires: 'heavy-armor' },
  'mage-slayer': { abilities: STR_DEX },
  'inspiring-leader': { abilities: ['wis', 'cha'], minimum: ['wis', 'cha'] },
  speedy: { abilities: ['dex', 'con'], minimum: ['dex', 'con'] },
  'fey-touched': { abilities: MENTAL_ABILITIES, magic: { spell: 'misty-step', schools: ['divination', 'enchantment'] } },
  'shadow-touched': { abilities: MENTAL_ABILITIES, magic: { spell: 'invisibility', schools: ['illusion', 'necromancy'] } },
  'elemental-adept': { abilities: MENTAL_ABILITIES, requires: 'spellcasting', repeatable: true },
  'skill-expert': { abilities: ABILITIES },
  'boon-of-combat-prowess': { abilities: ABILITIES, epic: true },
  'boon-of-dimensional-travel': { abilities: ABILITIES, epic: true },
  'boon-of-fate': { abilities: ABILITIES, epic: true },
  'boon-of-fortitude': { abilities: ABILITIES, epic: true },
  'boon-of-irresistible-offense': { abilities: STR_DEX, epic: true },
  'boon-of-recovery': { abilities: ABILITIES, epic: true },
  'boon-of-speed': { abilities: ABILITIES, epic: true },
  'boon-of-spell-recall': { abilities: MENTAL_ABILITIES, requires: 'spellcasting', epic: true },
  'boon-of-the-night-spirit': { abilities: ABILITIES, epic: true },
  'boon-of-truesight': { abilities: ABILITIES, epic: true },
  'boon-of-energy-resistance': { abilities: ABILITIES, epic: true },
  'boon-of-skill': { abilities: ABILITIES, epic: true },
};

export const isGeneralFeat = (feat: LevelFeat): feat is GeneralFeatChoice => Object.hasOwn(GENERAL_FEAT_DEFS, feat.id);

/** How high this feat can take an ability score. */
export const featScoreMax = (feat: LevelFeat): number => (isGeneralFeat(feat) && GENERAL_FEAT_DEFS[feat.id].epic ? EPIC_SCORE_MAX : FEAT_SCORE_MAX);
