import type { Ability, Skill } from './abilities.ts';
import { ARTISANS_TOOLS, GAMING_SETS, MUSICAL_INSTRUMENTS, type InventoryItem } from './classes.ts';
import type { ConditionId, DamageType, Size } from './content.ts';

/**
 * Species, backgrounds and origin feats of the SRD 5.2.1, with the other
 * backgrounds of the 2024 Player's Handbook. Like the classes, they are code:
 * each trait named here is applied somewhere in the engine. Lineage ids are
 * the SRD subspecies indexes.
 */

export const SPECIES_IDS = [
  'aasimar',
  'dragonborn',
  'dwarf',
  'elf',
  'gnome',
  'goliath',
  'halfling',
  'human',
  'orc',
  'tiefling',
] as const;
export type SpeciesId = (typeof SPECIES_IDS)[number];

/**
 * The languages of the rules. A character speaks Common and two of the
 * standard ones it chose; the rare ones come with a class or with the story.
 */
export const LANGUAGES = {
  common: { name: 'Common' },
  'common-sign-language': { name: 'Common Sign Language' },
  draconic: { name: 'Draconic' },
  dwarvish: { name: 'Dwarvish' },
  elvish: { name: 'Elvish' },
  giant: { name: 'Giant' },
  gnomish: { name: 'Gnomish' },
  goblin: { name: 'Goblin' },
  halfling: { name: 'Halfling' },
  orc: { name: 'Orc' },
  abyssal: { name: 'Abyssal', rare: true },
  celestial: { name: 'Celestial', rare: true },
  'deep-speech': { name: 'Deep Speech', rare: true },
  druidic: { name: 'Druidic', rare: true },
  infernal: { name: 'Infernal', rare: true },
  primordial: { name: 'Primordial', rare: true },
  sylvan: { name: 'Sylvan', rare: true },
  'thieves-cant': { name: "Thieves' Cant", rare: true },
  undercommon: { name: 'Undercommon', rare: true },
} as const satisfies Record<string, { name: string; rare?: true }>;
export type LanguageId = keyof typeof LANGUAGES;
export const LANGUAGE_IDS = Object.keys(LANGUAGES) as LanguageId[];
/** What a new character chooses from: every standard language but Common, which it has anyway. */
export const STANDARD_LANGUAGES: readonly LanguageId[] = LANGUAGE_IDS.filter((id) => id !== 'common' && !('rare' in LANGUAGES[id]));
/** How many of them it chooses. */
export const LANGUAGE_CHOICES = 2;
export const languageName = (id: string): string => (LANGUAGES as Record<string, { name: string }>)[id]?.name ?? id;

export const BACKGROUND_IDS = [
  'acolyte',
  'criminal',
  'sage',
  'soldier',
  'artisan',
  'charlatan',
  'entertainer',
  'farmer',
  'guard',
  'guide',
  'hermit',
  'merchant',
  'noble',
  'sailor',
  'scribe',
  'wayfarer',
] as const;
export type BackgroundId = (typeof BACKGROUND_IDS)[number];

export const ORIGIN_FEATS = ['alert', 'magic-initiate', 'savage-attacker', 'skilled', 'lucky', 'tough', 'healer', 'musician', 'tavern-brawler', 'crafter'] as const;
export type OriginFeat = (typeof ORIGIN_FEATS)[number];

/** Spell lists Magic Initiate can draw from. */
export const MAGIC_INITIATE_LISTS = ['cleric', 'druid', 'wizard'] as const;
export type MagicInitiateList = (typeof MAGIC_INITIATE_LISTS)[number];

export type MentalAbility = 'int' | 'wis' | 'cha';
export const MENTAL_ABILITIES: readonly MentalAbility[] = ['int', 'wis', 'cha'];

export const SPECIES_TRAITS = [
  'breath-weapon',
  'dwarven-resilience',
  'dwarven-toughness',
  'fey-ancestry',
  'trance',
  'gnomish-cunning',
  'brave',
  'luck',
  'resourceful',
  'adrenaline-rush',
  'relentless-endurance',
  'clouds-jaunt',
  'fires-burn',
  'frosts-chill',
  'hills-tumble',
  'stones-endurance',
  'storms-thunder',
  'draconic-flight',
  'large-form',
  'powerful-build',
  'halfling-nimbleness',
  'naturally-stealthy',
  'stonecunning',
  'celestial-resistance',
  'healing-hands',
  'light-bearer',
  'celestial-revelation',
] as const;
export type SpeciesTrait = (typeof SPECIES_TRAITS)[number];

/**
 * The species traits of the rules that are no entry above, and where they are
 * instead: in the species or lineage table as a number, a skill, a feat or a
 * spell, or waiting for the stage of the plan that gives them something to act on.
 */
export const SPECIES_TRAITS_ELSEWHERE: Readonly<Record<string, 'table' | 'later'>> = {
  'draconic-ancestry': 'table',
  'elven-lineage': 'table',
  'fiendish-legacy': 'table',
  'giant-ancestry': 'table',
  'gnomish-lineage': 'table',
  'high-elf-cantrip-versatility': 'table',
  'keen-senses': 'table',
  'otherworldly-presence': 'table',
  skillful: 'table',
  versatile: 'table',
  'wood-elf-speed-increase': 'table',
};

export interface LineageDef {
  id: string;
  name: string;
  /** Replaces the species Speed. */
  speed?: number;
  darkvision?: number;
  resistances?: readonly DamageType[];
  /** Breath Weapon damage type (Dragonborn). */
  breathDamage?: DamageType;
  /** Cantrips known from level 1. */
  cantrips?: readonly string[];
  /** Spell always prepared from level 1, cast without a slot as many times as the Proficiency Bonus per Long Rest. */
  spell?: string;
  /** Spell always prepared from level 3, castable once per Long Rest without a slot. */
  level3Spell?: string;
  traits?: readonly SpeciesTrait[];
}

export interface SpeciesDef {
  id: SpeciesId;
  name: string;
  sizes: readonly Size[];
  speed: number;
  darkvision: number;
  traits: readonly SpeciesTrait[];
  /** Traits that come with a character level. */
  later?: Readonly<Partial<Record<number, readonly SpeciesTrait[]>>>;
  resistances?: readonly DamageType[];
  /** Advantage on saving throws to avoid or end these conditions. */
  conditionSaveAdvantage?: readonly ConditionId[];
  /** Advantage on saving throws with these abilities. */
  abilitySaveAdvantage?: readonly Ability[];
  /** The character picks one skill proficiency from this list. */
  skillChoice?: readonly Skill[] | 'any';
  /** Humans pick an extra Origin feat. */
  extraOriginFeat?: boolean;
  /** Cantrip every member knows. */
  cantrip?: string;
  /** The ability the species casts its spells with, where the player has no say in it. */
  spellAbility?: MentalAbility;
  /** Species spells are cast with Intelligence, Wisdom or Charisma, chosen at creation. */
  needsSpellAbility?: boolean;
  lineages?: readonly LineageDef[];
  lineageLabel?: string;
  /** What a character made before languages were chosen speaks beside Common. */
  languages: readonly [LanguageId, LanguageId];
}

const DRAGON_ANCESTORS: ReadonlyArray<[string, DamageType]> = [
  ['black', 'acid'],
  ['blue', 'lightning'],
  ['brass', 'fire'],
  ['bronze', 'lightning'],
  ['copper', 'acid'],
  ['gold', 'fire'],
  ['green', 'poison'],
  ['red', 'fire'],
  ['silver', 'cold'],
  ['white', 'cold'],
];

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** The three shapes of an Aasimar's Celestial Revelation; the Aasimar picks one each time it transforms. */
export const REVELATIONS = ['heavenly-wings', 'inner-radiance', 'necrotic-shroud'] as const;
export type Revelation = (typeof REVELATIONS)[number];

export const SPECIES: Record<SpeciesId, SpeciesDef> = {
  // The Aasimar is in the Player's Handbook and not in the SRD: its record is in the data-extra folder of the rules data.
  aasimar: {
    id: 'aasimar',
    name: 'Aasimar',
    languages: ['elvish', 'dwarvish'],
    sizes: ['medium', 'small'],
    speed: 30,
    darkvision: 60,
    traits: ['celestial-resistance', 'healing-hands', 'light-bearer'],
    later: { 3: ['celestial-revelation'] },
    resistances: ['necrotic', 'radiant'],
    cantrip: 'light',
    spellAbility: 'cha',
  },
  dragonborn: {
    id: 'dragonborn',
    name: 'Dragonborn',
    languages: ['draconic', 'giant'],
    sizes: ['medium'],
    speed: 30,
    darkvision: 60,
    traits: ['breath-weapon'],
    later: { 5: ['draconic-flight'] },
    lineageLabel: 'Draconic Ancestor',
    lineages: DRAGON_ANCESTORS.map(([color, damage]) => ({
      id: `draconic-ancestor-${color}`,
      name: capitalize(color),
      breathDamage: damage,
      resistances: [damage],
    })),
  },
  dwarf: {
    id: 'dwarf',
    name: 'Dwarf',
    languages: ['dwarvish', 'giant'],
    sizes: ['medium'],
    speed: 30,
    darkvision: 120,
    traits: ['dwarven-resilience', 'dwarven-toughness', 'stonecunning'],
    resistances: ['poison'],
    conditionSaveAdvantage: ['poisoned'],
  },
  elf: {
    id: 'elf',
    name: 'Elf',
    languages: ['elvish', 'halfling'],
    sizes: ['medium'],
    speed: 30,
    darkvision: 60,
    traits: ['fey-ancestry', 'trance'],
    conditionSaveAdvantage: ['charmed'],
    skillChoice: ['insight', 'perception', 'survival'],
    needsSpellAbility: true,
    lineageLabel: 'Elven Lineage',
    lineages: [
      { id: 'elven-lineage-drow', name: 'Drow', darkvision: 120, cantrips: ['dancing-lights'], level3Spell: 'faerie-fire' },
      { id: 'elven-lineage-high-elf', name: 'High Elf', cantrips: ['prestidigitation'], level3Spell: 'detect-magic' },
      { id: 'elven-lineage-wood-elf', name: 'Wood Elf', speed: 35, cantrips: ['druidcraft'], level3Spell: 'longstrider' },
    ],
  },
  gnome: {
    id: 'gnome',
    name: 'Gnome',
    languages: ['gnomish', 'dwarvish'],
    sizes: ['small'],
    speed: 30,
    darkvision: 60,
    traits: ['gnomish-cunning'],
    abilitySaveAdvantage: ['int', 'wis', 'cha'],
    needsSpellAbility: true,
    lineageLabel: 'Gnomish Lineage',
    lineages: [
      { id: 'gnomish-lineage-forest-gnome', name: 'Forest Gnome', cantrips: ['minor-illusion'], spell: 'speak-with-animals' },
      { id: 'gnomish-lineage-rock-gnome', name: 'Rock Gnome', cantrips: ['mending', 'prestidigitation'] },
    ],
  },
  goliath: {
    id: 'goliath',
    name: 'Goliath',
    languages: ['giant', 'dwarvish'],
    sizes: ['medium'],
    speed: 35,
    darkvision: 0,
    traits: ['powerful-build'],
    later: { 5: ['large-form'] },
    lineageLabel: 'Giant Ancestry',
    lineages: [
      { id: 'giant-ancestry-clouds-jaunt', name: "Cloud's Jaunt", traits: ['clouds-jaunt'] },
      { id: 'giant-ancestry-fires-burn', name: "Fire's Burn", traits: ['fires-burn'] },
      { id: 'giant-ancestry-frosts-chill', name: "Frost's Chill", traits: ['frosts-chill'] },
      { id: 'giant-ancestry-hills-tumble', name: "Hill's Tumble", traits: ['hills-tumble'] },
      { id: 'giant-ancestry-stones-endurance', name: "Stone's Endurance", traits: ['stones-endurance'] },
      { id: 'giant-ancestry-storms-thunder', name: "Storm's Thunder", traits: ['storms-thunder'] },
    ],
  },
  halfling: {
    id: 'halfling',
    name: 'Halfling',
    languages: ['halfling', 'gnomish'],
    sizes: ['small'],
    speed: 30,
    darkvision: 0,
    traits: ['brave', 'luck', 'halfling-nimbleness', 'naturally-stealthy'],
    conditionSaveAdvantage: ['frightened'],
  },
  human: {
    id: 'human',
    name: 'Human',
    languages: ['dwarvish', 'elvish'],
    sizes: ['medium', 'small'],
    speed: 30,
    darkvision: 0,
    traits: ['resourceful'],
    skillChoice: 'any',
    extraOriginFeat: true,
  },
  orc: {
    id: 'orc',
    name: 'Orc',
    languages: ['orc', 'goblin'],
    sizes: ['medium'],
    speed: 30,
    darkvision: 120,
    traits: ['adrenaline-rush', 'relentless-endurance'],
  },
  tiefling: {
    id: 'tiefling',
    name: 'Tiefling',
    languages: ['draconic', 'elvish'],
    sizes: ['medium', 'small'],
    speed: 30,
    darkvision: 60,
    traits: [],
    cantrip: 'thaumaturgy',
    needsSpellAbility: true,
    lineageLabel: 'Fiendish Legacy',
    lineages: [
      {
        id: 'fiendish-legacy-abyssal',
        name: 'Abyssal',
        resistances: ['poison'],
        cantrips: ['poison-spray'],
        level3Spell: 'ray-of-sickness',
      },
      {
        id: 'fiendish-legacy-chthonic',
        name: 'Chthonic',
        resistances: ['necrotic'],
        cantrips: ['chill-touch'],
        level3Spell: 'false-life',
      },
      {
        id: 'fiendish-legacy-infernal',
        name: 'Infernal',
        resistances: ['fire'],
        cantrips: ['fire-bolt'],
        level3Spell: 'hellish-rebuke',
      },
    ],
  },
};

export interface BackgroundDef {
  id: BackgroundId;
  name: string;
  /** The three abilities the background's score increases can go to. */
  abilities: readonly [Ability, Ability, Ability];
  feat: OriginFeat;
  /** Spell list fixed by the background when the feat is Magic Initiate. */
  magicInitiateList?: MagicInitiateList;
  skills: readonly [Skill, Skill];
  /** The tool proficiency, where the background names it. */
  tool?: string;
  /**
   * Tools the player picks one of, with `backgroundTool`. The kit holds the
   * one picked, and the character is proficient with it unless `tool` names
   * the proficiency (a Wayfarer's Gaming Set comes with no training).
   */
  toolChoice?: readonly string[];
  /** The kit, without the tool the player picks. */
  kit: { items: readonly InventoryItem[]; gp: number };
  /** Gold taken instead of the kit. */
  gold: number;
}

export const BACKGROUNDS: Record<BackgroundId, BackgroundDef> = {
  acolyte: {
    id: 'acolyte',
    name: 'Acolyte',
    abilities: ['int', 'wis', 'cha'],
    feat: 'magic-initiate',
    magicInitiateList: 'cleric',
    skills: ['insight', 'religion'],
    tool: 'calligraphers-supplies',
    kit: {
      items: [
        { index: 'calligraphers-supplies', count: 1 },
        { index: 'book', count: 1 },
        { index: 'amulet', count: 1 },
        { index: 'parchment', count: 10 },
        { index: 'robe', count: 1 },
      ],
      gp: 8,
    },
    gold: 50,
  },
  criminal: {
    id: 'criminal',
    name: 'Criminal',
    abilities: ['dex', 'con', 'int'],
    feat: 'alert',
    skills: ['sleight-of-hand', 'stealth'],
    tool: 'thieves-tools',
    kit: {
      items: [
        { index: 'dagger', count: 2 },
        { index: 'thieves-tools', count: 1 },
        { index: 'crowbar', count: 1 },
        { index: 'pouch', count: 2 },
        { index: 'clothes-travelers', count: 1 },
      ],
      gp: 16,
    },
    gold: 50,
  },
  sage: {
    id: 'sage',
    name: 'Sage',
    abilities: ['con', 'int', 'wis'],
    feat: 'magic-initiate',
    magicInitiateList: 'wizard',
    skills: ['arcana', 'history'],
    tool: 'calligraphers-supplies',
    kit: {
      items: [
        { index: 'quarterstaff', count: 1 },
        { index: 'calligraphers-supplies', count: 1 },
        { index: 'book', count: 1 },
        { index: 'parchment', count: 8 },
        { index: 'robe', count: 1 },
      ],
      gp: 8,
    },
    gold: 50,
  },
  soldier: {
    id: 'soldier',
    name: 'Soldier',
    abilities: ['str', 'dex', 'con'],
    feat: 'savage-attacker',
    skills: ['athletics', 'intimidation'],
    toolChoice: GAMING_SETS,
    kit: {
      items: [
        { index: 'spear', count: 1 },
        { index: 'shortbow', count: 1 },
        { index: 'arrows', count: 20 },
        { index: 'healers-kit', count: 1 },
        { index: 'quiver', count: 1 },
        { index: 'clothes-travelers', count: 1 },
      ],
      gp: 14,
    },
    gold: 50,
  },
  artisan: {
    id: 'artisan',
    name: 'Artisan',
    abilities: ['str', 'dex', 'int'],
    feat: 'crafter',
    skills: ['investigation', 'persuasion'],
    toolChoice: ARTISANS_TOOLS,
    kit: {
      items: [
        { index: 'pouch', count: 2 },
        { index: 'clothes-travelers', count: 1 },
      ],
      gp: 32,
    },
    gold: 50,
  },
  charlatan: {
    id: 'charlatan',
    name: 'Charlatan',
    abilities: ['dex', 'con', 'cha'],
    feat: 'skilled',
    skills: ['deception', 'sleight-of-hand'],
    tool: 'forgery-kit',
    kit: {
      items: [
        { index: 'forgery-kit', count: 1 },
        { index: 'costume', count: 1 },
        { index: 'clothes-fine', count: 1 },
      ],
      gp: 15,
    },
    gold: 50,
  },
  entertainer: {
    id: 'entertainer',
    name: 'Entertainer',
    abilities: ['str', 'dex', 'cha'],
    feat: 'musician',
    skills: ['acrobatics', 'performance'],
    toolChoice: MUSICAL_INSTRUMENTS,
    kit: {
      items: [
        { index: 'costume', count: 2 },
        { index: 'mirror', count: 1 },
        { index: 'perfume', count: 1 },
        { index: 'clothes-travelers', count: 1 },
      ],
      gp: 11,
    },
    gold: 50,
  },
  farmer: {
    id: 'farmer',
    name: 'Farmer',
    abilities: ['str', 'con', 'wis'],
    feat: 'tough',
    skills: ['animal-handling', 'nature'],
    tool: 'carpenters-tools',
    kit: {
      items: [
        { index: 'sickle', count: 1 },
        { index: 'carpenters-tools', count: 1 },
        { index: 'healers-kit', count: 1 },
        { index: 'pot-iron', count: 1 },
        { index: 'shovel', count: 1 },
        { index: 'clothes-travelers', count: 1 },
      ],
      gp: 30,
    },
    gold: 50,
  },
  guard: {
    id: 'guard',
    name: 'Guard',
    abilities: ['str', 'int', 'wis'],
    feat: 'alert',
    skills: ['athletics', 'perception'],
    toolChoice: GAMING_SETS,
    kit: {
      items: [
        { index: 'spear', count: 1 },
        { index: 'light-crossbow', count: 1 },
        { index: 'bolts', count: 20 },
        { index: 'lantern-hooded', count: 1 },
        { index: 'manacles', count: 1 },
        { index: 'quiver', count: 1 },
        { index: 'clothes-travelers', count: 1 },
      ],
      gp: 12,
    },
    gold: 50,
  },
  guide: {
    id: 'guide',
    name: 'Guide',
    abilities: ['dex', 'con', 'wis'],
    feat: 'magic-initiate',
    magicInitiateList: 'druid',
    skills: ['stealth', 'survival'],
    tool: 'cartographer-tools',
    kit: {
      items: [
        { index: 'shortbow', count: 1 },
        { index: 'arrows', count: 20 },
        { index: 'cartographer-tools', count: 1 },
        { index: 'bedroll', count: 1 },
        { index: 'quiver', count: 1 },
        { index: 'tent', count: 1 },
        { index: 'clothes-travelers', count: 1 },
      ],
      gp: 3,
    },
    gold: 50,
  },
  hermit: {
    id: 'hermit',
    name: 'Hermit',
    abilities: ['con', 'wis', 'cha'],
    feat: 'healer',
    skills: ['medicine', 'religion'],
    tool: 'herbalism-kit',
    kit: {
      items: [
        { index: 'quarterstaff', count: 1 },
        { index: 'herbalism-kit', count: 1 },
        { index: 'bedroll', count: 1 },
        { index: 'book', count: 1 },
        { index: 'lamp', count: 1 },
        { index: 'oil', count: 3 },
        { index: 'clothes-travelers', count: 1 },
      ],
      gp: 16,
    },
    gold: 50,
  },
  merchant: {
    id: 'merchant',
    name: 'Merchant',
    abilities: ['con', 'int', 'cha'],
    feat: 'lucky',
    skills: ['animal-handling', 'persuasion'],
    tool: 'navigators-tools',
    kit: {
      items: [
        { index: 'navigators-tools', count: 1 },
        { index: 'pouch', count: 2 },
        { index: 'clothes-travelers', count: 1 },
      ],
      gp: 22,
    },
    gold: 50,
  },
  noble: {
    id: 'noble',
    name: 'Noble',
    abilities: ['str', 'int', 'cha'],
    feat: 'skilled',
    skills: ['history', 'persuasion'],
    toolChoice: GAMING_SETS,
    kit: {
      items: [
        { index: 'clothes-fine', count: 1 },
        { index: 'perfume', count: 1 },
      ],
      gp: 29,
    },
    gold: 50,
  },
  sailor: {
    id: 'sailor',
    name: 'Sailor',
    abilities: ['str', 'dex', 'wis'],
    feat: 'tavern-brawler',
    skills: ['acrobatics', 'perception'],
    tool: 'navigators-tools',
    kit: {
      items: [
        { index: 'dagger', count: 1 },
        { index: 'navigators-tools', count: 1 },
        { index: 'rope', count: 1 },
        { index: 'clothes-travelers', count: 1 },
      ],
      gp: 20,
    },
    gold: 50,
  },
  scribe: {
    id: 'scribe',
    name: 'Scribe',
    abilities: ['dex', 'int', 'wis'],
    feat: 'skilled',
    skills: ['investigation', 'perception'],
    tool: 'calligraphers-supplies',
    kit: {
      items: [
        { index: 'calligraphers-supplies', count: 1 },
        { index: 'clothes-fine', count: 1 },
        { index: 'lamp', count: 1 },
        { index: 'oil', count: 3 },
        { index: 'parchment', count: 12 },
      ],
      gp: 23,
    },
    gold: 50,
  },
  wayfarer: {
    id: 'wayfarer',
    name: 'Wayfarer',
    abilities: ['dex', 'wis', 'cha'],
    feat: 'lucky',
    skills: ['insight', 'stealth'],
    tool: 'thieves-tools',
    toolChoice: GAMING_SETS,
    kit: {
      items: [
        { index: 'dagger', count: 2 },
        { index: 'thieves-tools', count: 1 },
        { index: 'bedroll', count: 1 },
        { index: 'pouch', count: 2 },
        { index: 'clothes-travelers', count: 1 },
      ],
      gp: 16,
    },
    gold: 50,
  },
};

/**
 * The tool picked for a background that has a choice. A build that names
 * none has the first on the list, as characters made before there was a
 * choice do.
 */
export function backgroundPick(background: BackgroundDef, picked: string | undefined): string | undefined {
  const from = background.toolChoice;
  return from && (picked !== undefined && from.includes(picked) ? picked : from[0]);
}

/** The tool the background trains: the one it names, or the one picked. */
export function backgroundTool(background: BackgroundDef, picked: string | undefined): string {
  return background.tool ?? backgroundPick(background, picked)!;
}

export function isSpeciesId(value: string): value is SpeciesId {
  return (SPECIES_IDS as readonly string[]).includes(value);
}

export function isBackgroundId(value: string): value is BackgroundId {
  return (BACKGROUND_IDS as readonly string[]).includes(value);
}

export function findLineage(speciesId: SpeciesId, lineageId: string | undefined): LineageDef | undefined {
  return SPECIES[speciesId].lineages?.find((lineage) => lineage.id === lineageId);
}
