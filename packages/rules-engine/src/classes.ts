import type { Ability, Skill } from './abilities.ts';

/**
 * Classes and subclasses. The tables go to level 20 and a character goes to
 * MAX_LEVEL: a level is opened once every feature it brings has its rule. The tables are code rather than data
 * because every feature listed here has an effect programmed somewhere in the
 * engine. Feature ids follow the SRD names without the class prefix.
 */

export const CLASS_IDS = ['fighter', 'rogue', 'cleric', 'wizard', 'barbarian', 'monk', 'paladin', 'ranger', 'bard', 'druid', 'sorcerer', 'warlock'] as const;
export type ClassId = (typeof CLASS_IDS)[number];

/** Highest character level the engine supports so far. */
export const MAX_LEVEL = 20;
/** Experience Points needed to reach each level a character can have; index is the level. */
export const XP_FOR_LEVEL: readonly number[] = [
  0, 0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000,
].slice(0, MAX_LEVEL + 1);
/** The level at which every class chooses its subclass. */
export const SUBCLASS_LEVEL = 3;

export type ArmorTraining = 'light' | 'medium' | 'heavy' | 'shield';
/**
 * "martial-finesse-or-light" is the Rogue's rule: Martial weapons with Finesse
 * or Light. "martial-light" is the Monk's: Martial weapons with Light.
 */
export type WeaponTraining = 'simple' | 'martial' | 'martial-finesse-or-light' | 'martial-light';

export const FIGHTING_STYLES = [
  'archery',
  'defense',
  'great-weapon-fighting',
  'two-weapon-fighting',
  'dueling',
  'protection',
  'interception',
  'thrown-weapon-fighting',
  'unarmed-fighting',
] as const;
export type FightingStyle = (typeof FIGHTING_STYLES)[number];

export const DIVINE_ORDERS = ['protector', 'thaumaturge'] as const;
export type DivineOrder = (typeof DIVINE_ORDERS)[number];

/** Hunter level 3: what Hunter's Prey does. */
export const HUNTERS_PREY = ['colossus-slayer', 'horde-breaker'] as const;
export type HuntersPrey = (typeof HUNTERS_PREY)[number];

/** Hunter level 7: what Defensive Tactics does. */
export const DEFENSIVE_TACTICS = ['escape-the-horde', 'multiattack-defense'] as const;
export type DefensiveTactics = (typeof DEFENSIVE_TACTICS)[number];

/** Druid level 1: what Primal Order gives. */
export const PRIMAL_ORDERS = ['magician', 'warden'] as const;
export type PrimalOrder = (typeof PRIMAL_ORDERS)[number];

/** Druid level 7: what Elemental Fury does. */
export const ELEMENTAL_FURIES = ['potent-spellcasting', 'primal-strike'] as const;
export type ElementalFury = (typeof ELEMENTAL_FURIES)[number];

/** Circle of the Land: the land whose spells the Druid has prepared. */
export const LAND_TYPES = ['arid', 'polar', 'temperate', 'tropical'] as const;
export type LandType = (typeof LAND_TYPES)[number];

/** Spells of each land by Druid level, and the damage Nature's Ward resists at level 10. */
export const LANDS: Readonly<Record<LandType, { spells: Readonly<Record<number, readonly string[]>>; ward: 'fire' | 'cold' | 'lightning' | 'poison' }>> = {
  arid: { spells: { 3: ['blur', 'burning-hands', 'fire-bolt'], 5: ['fireball'], 7: ['blight'], 9: ['wall-of-stone'] }, ward: 'fire' },
  polar: { spells: { 3: ['fog-cloud', 'hold-person', 'ray-of-frost'], 5: ['sleet-storm'], 7: ['ice-storm'], 9: ['cone-of-cold'] }, ward: 'cold' },
  temperate: { spells: { 3: ['misty-step', 'shocking-grasp', 'sleep'], 5: ['lightning-bolt'], 7: ['freedom-of-movement'], 9: ['tree-stride'] }, ward: 'lightning' },
  tropical: { spells: { 3: ['acid-splash', 'ray-of-sickness', 'web'], 5: ['stinking-cloud'], 7: ['polymorph'], 9: ['insect-plague'] }, ward: 'poison' },
};

/** Draconic Sorcery level 6: the damage type of Elemental Affinity. */
export const ELEMENTAL_AFFINITIES = ['acid', 'cold', 'fire', 'lightning', 'poison'] as const;
export type ElementalAffinity = (typeof ELEMENTAL_AFFINITIES)[number];

/** Sorcerer: Metamagic options and what each costs in Sorcery Points. */
export const METAMAGIC = {
  'careful-spell': 1,
  'distant-spell': 1,
  'empowered-spell': 1,
  'extended-spell': 1,
  'heightened-spell': 2,
  'quickened-spell': 2,
  'seeking-spell': 1,
  'subtle-spell': 1,
  'transmuted-spell': 1,
  'twinned-spell': 1,
} as const;
export type MetamagicId = keyof typeof METAMAGIC;
export const METAMAGIC_IDS = Object.keys(METAMAGIC) as MetamagicId[];

/** Sorcery Points it takes to make a spell slot of each level, 1 to 5 (Font of Magic). */
export const SLOT_COST = [2, 3, 5, 6, 7] as const;

/**
 * Warlock: Eldritch Invocations. `minLevel` is the Warlock level
 * that can take it, `requires` another invocation, `spell` a spell the
 * invocation lets the Warlock cast without a slot, `cantrip` that it is bound
 * to one Warlock cantrip that deals damage, and `repeatable` that it can be
 * taken again for another cantrip or feat.
 */
export interface InvocationDef {
  minLevel: number;
  requires?: InvocationId;
  spell?: string;
  cantrip?: boolean;
  repeatable?: boolean;
}
export const INVOCATIONS = {
  'agonizing-blast': { minLevel: 2, cantrip: true, repeatable: true },
  'armor-of-shadows': { minLevel: 1, spell: 'mage-armor' },
  'ascendant-step': { minLevel: 5, spell: 'levitate' },
  'devils-sight': { minLevel: 2 },
  'devouring-blade': { minLevel: 12, requires: 'thirsting-blade' },
  'eldritch-mind': { minLevel: 1 },
  'eldritch-smite': { minLevel: 5, requires: 'pact-of-the-blade' },
  'eldritch-spear': { minLevel: 2, cantrip: true, repeatable: true },
  'fiendish-vigor': { minLevel: 2, spell: 'false-life' },
  'gaze-of-two-minds': { minLevel: 5 },
  'gift-of-the-depths': { minLevel: 5, spell: 'water-breathing' },
  'gift-of-the-protectors': { minLevel: 9, requires: 'pact-of-the-tome' },
  'investment-of-the-chain-master': { minLevel: 5, requires: 'pact-of-the-chain' },
  'lessons-of-the-first-ones': { minLevel: 2, repeatable: true },
  lifedrinker: { minLevel: 9, requires: 'pact-of-the-blade' },
  'mask-of-many-faces': { minLevel: 2, spell: 'disguise-self' },
  'master-of-myriad-forms': { minLevel: 5, spell: 'alter-self' },
  'misty-visions': { minLevel: 2, spell: 'silent-image' },
  'one-with-shadows': { minLevel: 5, spell: 'invisibility' },
  'otherworldly-leap': { minLevel: 2, spell: 'jump' },
  'pact-of-the-blade': { minLevel: 1 },
  'pact-of-the-chain': { minLevel: 1, spell: 'find-familiar' },
  'pact-of-the-tome': { minLevel: 1 },
  'repelling-blast': { minLevel: 2, cantrip: true, repeatable: true },
  'thirsting-blade': { minLevel: 5, requires: 'pact-of-the-blade' },
  'visions-of-distant-realms': { minLevel: 9, spell: 'arcane-eye' },
  'whispers-of-the-grave': { minLevel: 7, spell: 'speak-with-dead' },
  'witch-sight': { minLevel: 15 },
} as const satisfies Record<string, { minLevel: number; requires?: string; spell?: string; cantrip?: boolean; repeatable?: boolean }>;
export type InvocationId = keyof typeof INVOCATIONS;
export const INVOCATION_IDS = Object.keys(INVOCATIONS) as InvocationId[];

/**
 * Cantrips that deal damage, and how: with an attack roll or a saving throw.
 * Agonizing Blast and Eldritch Spear bind to any of them, Repelling Blast to
 * one that makes an attack roll.
 */
export const DAMAGE_CANTRIPS: Readonly<Record<string, 'attack' | 'save'>> = {
  'acid-splash': 'save',
  'chill-touch': 'attack',
  'eldritch-blast': 'attack',
  'fire-bolt': 'attack',
  'poison-spray': 'attack',
  'produce-flame': 'attack',
  'ray-of-frost': 'attack',
  'sacred-flame': 'save',
  'shocking-grasp': 'attack',
  'sorcerous-burst': 'attack',
  'starry-wisp': 'attack',
  'toll-the-dead': 'save',
  'vicious-mockery': 'save',
  'word-of-radiance': 'save',
};

/** Beasts with a Fly Speed: a Druid cannot take these forms before level 8. */
export const FLYING_BEASTS: readonly string[] = [
  'bat', 'blood-hawk', 'eagle', 'flying-snake', 'giant-bat', 'giant-wasp', 'hawk', 'owl', 'pteranodon', 'raven', 'vulture',
];
/** The Druid level from which Wild Shape forms can fly. */
export const FLYING_FORM_LEVEL = 8;

/** Damage types a Sorcerer can turn a spell's damage into with Transmuted Spell. */
export const TRANSMUTED_TYPES = ['acid', 'cold', 'fire', 'lightning', 'poison', 'thunder'] as const;

/** Damage types the Fiend's Fiendish Resilience can resist: any but Force. */
export const FIENDISH_RESILIENCE_TYPES = [
  'acid',
  'bludgeoning',
  'cold',
  'fire',
  'lightning',
  'necrotic',
  'piercing',
  'poison',
  'psychic',
  'radiant',
  'slashing',
  'thunder',
] as const;

export const FEATURE_IDS = [
  // Shared by several classes
  'spellcasting',
  'weapon-mastery',
  'fighting-style',
  'expertise',
  'extra-attack',
  'evasion',
  'channel-divinity',
  'unarmored-defense',
  // Fighter
  'second-wind',
  'action-surge',
  'tactical-mind',
  'tactical-shift',
  'indomitable',
  'studied-attacks',
  'tactical-master',
  'two-extra-attacks',
  // Champion
  'improved-critical',
  'superior-critical',
  'remarkable-athlete',
  'additional-fighting-style',
  'heroic-warrior',
  // Rogue
  'sneak-attack',
  'thieves-cant',
  'cunning-action',
  'steady-aim',
  'cunning-strike',
  'uncanny-dodge',
  'reliable-talent',
  'improved-cunning-strike',
  'devious-strikes',
  'slippery-mind',
  'use-magic-device',
  // Thief
  'fast-hands',
  'second-story-work',
  'supreme-sneak',
  // Cleric
  'divine-order',
  'sear-undead',
  'blessed-strikes',
  'divine-intervention',
  // Life Domain
  'disciple-of-life',
  'life-domain-spells',
  'preserve-life',
  'blessed-healer',
  // Wizard
  'ritual-adept',
  'arcane-recovery',
  'scholar',
  'memorize-spell',
  // Evoker
  'evocation-savant',
  'potent-cantrip',
  'sculpt-spells',
  'empowered-evocation',
  // Barbarian
  'rage',
  'danger-sense',
  'reckless-attack',
  'primal-knowledge',
  'fast-movement',
  'feral-instinct',
  'instinctive-pounce',
  'brutal-strike',
  'relentless-rage',
  'improved-brutal-strike',
  'persistent-rage',
  'intimidating-presence',
  // Path of the Berserker
  'frenzy',
  'mindless-rage',
  'retaliation',
  // Monk
  'martial-arts',
  'monks-focus',
  'unarmored-movement',
  'uncanny-metabolism',
  'deflect-attacks',
  'slow-fall',
  'stunning-strike',
  'empowered-strikes',
  'acrobatic-movement',
  'heightened-focus',
  'self-restoration',
  'deflect-energy',
  'disciplined-survivor',
  'perfect-focus',
  // Warrior of the Open Hand
  'open-hand-technique',
  'wholeness-of-body',
  'fleet-step',
  // Paladin
  'lay-on-hands',
  'paladins-smite',
  'faithful-steed',
  'aura-of-protection',
  'abjure-foes',
  'aura-of-courage',
  'radiant-strikes',
  // Oath of Devotion
  'oath-of-devotion-spells',
  'sacred-weapon',
  'aura-of-devotion',
  // Ranger
  'favored-enemy',
  'deft-explorer',
  'roving',
  'tireless',
  // Hunter
  'hunters-lore',
  'hunters-prey',
  'defensive-tactics',
  'superior-hunters-prey',
  // Bard
  'bardic-inspiration',
  'jack-of-all-trades',
  'font-of-inspiration',
  'countercharm',
  'magical-secrets',
  // College of Lore
  'bonus-proficiencies',
  'cutting-words',
  'magical-discoveries',
  // Druid
  'druidic',
  'primal-order',
  'wild-shape',
  'wild-companion',
  'wild-resurgence',
  'elemental-fury',
  // Circle of the Land
  'circle-of-the-land-spells',
  'lands-aid',
  'natural-recovery',
  'natures-ward',
  // Sorcerer
  'innate-sorcery',
  'font-of-magic',
  'metamagic',
  'sorcerous-restoration',
  'sorcery-incarnate',
  // Draconic Sorcery
  'draconic-resilience',
  'draconic-spells',
  'elemental-affinity',
  // Warlock
  'eldritch-invocations',
  'pact-magic',
  'magical-cunning',
  'contact-patron',
  'mystic-arcanum',
  // Fiend Patron
  'dark-ones-blessing',
  'fiend-spells',
  'dark-ones-own-luck',
  'fiendish-resilience',
  // Path of the Wild Heart, Path of the Zealot
  'rage-of-the-wilds',
  'animal-speaker',
  'nature-speaker',
  'divine-fury',
  'warrior-of-the-gods',
  'fanatical-focus',
  'zealous-presence',
  'rage-of-the-gods',
  'power-of-the-wilds',
  // Light Domain, War Domain
  'radiance-of-the-dawn',
  'warding-flare',
  'improved-warding-flare',
  'guided-strike',
  'war-priest',
  'war-gods-blessing',
  // Oath of Vengeance, Oath of the Ancients
  'vow-of-enmity',
  'relentless-avenger',
  'natures-wrath',
  'aura-of-warding',
  // Gloom Stalker
  'dread-ambusher',
  'umbral-sight',
  'iron-mind',
  'stalkers-flurry',
  // Assassin
  'assassinate',
  'infiltration-expertise',
  'envenom-weapons',
  'psychic-veil',
  'versatile-trickster',
  // Levels 17 to 20 of the Fighter, the Barbarian, the Rogue and the Monk, and of their subclasses
  'three-extra-attacks',
  'survivor',
  'ultimate-combat-superiority',
  'improved-war-magic',
  'improved-brutal-strike-2',
  'indomitable-might',
  'primal-champion',
  'elusive',
  'stroke-of-luck',
  'thiefs-reflexes',
  'death-strike',
  'spell-thief',
  'rend-mind',
  'superior-defense',
  'body-and-mind',
  'quivering-palm',
  'hand-of-ultimate-mercy',
  'cloak-of-shadows',
  'elemental-epitome',
  'aura-expansion',
  'holy-nimbus',
  'avenging-angel',
  'elder-champion',
  'precise-hunter',
  'feral-senses',
  'foe-slayer',
  'supreme-healing',
  'corona-of-light',
  'avatar-of-battle',
  'improved-duplicity',
  'greater-divine-intervention',
  'beast-spells',
  'archdruid',
  'superior-inspiration',
  'words-of-creation',
  'arcane-apotheosis',
  'dragon-companion',
  'umbral-form',
  'tamed-surge',
  'clockwork-cavalcade',
  'eldritch-master',
  'spell-mastery',
  'signature-spells',
  // Battle Master, Eldritch Knight
  'combat-superiority',
  'student-of-war',
  'improved-combat-superiority',
  'relentless',
  'war-magic',
  'eldritch-strike',
  'arcane-charge',
  // Levels 13 to 16 of the Paladin, the Ranger, the Cleric, the Druid and the Bard, and of their subclasses
  'restoring-touch',
  'smite-of-protection',
  'soul-of-vengeance',
  'undying-sentinel',
  'relentless-hunter',
  'natures-veil',
  'superior-hunters-defense',
  'share-spells',
  'shadowy-dodge',
  'improved-blessed-strikes',
  'improved-elemental-fury',
  'natures-sanctuary',
  'lunar-form',
  'oceanic-gift',
  'full-of-stars',
  'peerless-skill',
  'battle-magic',
  'unbreakable-majesty',
  'dragon-wings',
  'controlled-chaos',
  'trance-of-order',
  'shadow-walk',
  'hurl-through-hell',
  'bewitching-magic',
  'create-thrall',
  'searing-vengeance',
  'overchannel',
  'spell-resistance',
  'greater-portent',
  // Arcane Trickster
  'magical-ambush',
  // College of Valor, College of Glamour
  'combat-inspiration',
  'martial-training',
  'beguiling-magic',
  'mantle-of-inspiration',
  'mantle-of-majesty',
  // Warrior of Shadow, Warrior of the Elements
  'shadow-arts',
  'shadow-step',
  'improved-shadow-step',
  'elemental-attunement',
  'elemental-burst',
  'circle-forms',
  'improved-circle-forms',
  'moonlight-step',
  'wrath-of-the-sea',
  'aquatic-affinity',
  'stormborn',
  'restore-balance',
  'bastion-of-law',
  'steps-of-the-fey',
  'misty-escape',
  'beguiling-defenses',
  'awakened-mind',
  'psychic-spells',
  'clairvoyant-combatant',
  'eldritch-hex',
  'thought-shield',
  'primal-companion',
  'exceptional-training',
  'bestial-fury',
  'wild-magic-surge',
  'tides-of-chaos',
  'bend-luck',
  'abjuration-savant',
  'arcane-ward',
  'projected-ward',
  'divination-savant',
  'portent',
  'expert-divination',
  'invoke-duplicity',
  'tricksters-transposition',
  'power-of-shadow',
  'beasts-of-ill-omen',
  'healing-light',
  'radiant-soul',
  'celestial-resilience',
  'illusion-savant',
  'phantasmal-creatures',
  'illusory-self',
  'star-map',
  'starry-form',
  'cosmic-omen',
  'twinkling-constellations',
  'hand-of-harm',
  'hand-of-healing',
  'implements-of-mercy',
  'physicians-touch',
  'flurry-of-healing-and-harm',
  'psionic-power',
  'psychic-blades',
  'soul-blades',
  // Oath of Glory.
  'oath-of-glory-spells',
  'inspiring-smite',
  'peerless-athlete',
  'aura-of-alacrity',
  'glorious-defense',
  'living-legend',
  // Fey Wanderer.
  'dreadful-strikes',
  'otherworldly-glamour',
  'beguiling-twist',
  'fey-reinforcements',
  'misty-wanderer',
  // Psi Warrior: its Psionic Power is `psionic-power`, the dice it shares with the Soulknife.
  'telekinetic-adept',
  'psi-guarded-mind',
  'bulwark-of-force',
  'telekinetic-master',
  // Aberrant Sorcery.
  'psionic-spells',
  'psionic-sorcery',
  'psychic-defenses',
  'revelation-in-flesh',
  'warping-implosion',
  // Path of the World Tree.
  'vitality-of-the-tree',
  'branches-of-the-tree',
  'battering-roots',
  'travel-along-the-tree',
  // College of Dance.
  'dazzling-footwork',
  'inspiring-movement',
  'tandem-footwork',
  'leading-evasion',
] as const;
export type FeatureId = (typeof FEATURE_IDS)[number];

export interface InventoryItem {
  /** SRD equipment index; "found-" and a number for a thing of the story's own. */
  index: string;
  count: number;
  /** A magic item made from a plain piece of someone's choosing, such as a Weapon +1: the index of that piece ("longsword"). */
  base?: string;
  /** A thing the rule data does not know, found in the story: its name, what it is worth and anything worth remembering about it. */
  name?: string;
  gp?: number;
  note?: string;
}

export interface StartingKit {
  id: 'a' | 'b' | 'c';
  items: readonly InventoryItem[];
  gp: number;
  /** The kit also holds the first tool chosen with `classTools`. */
  chosenTool?: boolean;
}

export const MUSICAL_INSTRUMENTS = ['bagpipes', 'drum', 'dulcimer', 'flute', 'horn', 'lute', 'lyre', 'pan-flute', 'shawm', 'viol'] as const;

export const ARTISANS_TOOLS = [
  'alchemists-supplies',
  'brewers-supplies',
  'calligraphers-supplies',
  'carpenters-tools',
  'cartographer-tools',
  'cobblers-tools',
  'cooks-utensils',
  'glassblowers-tools',
  'jewelers-tools',
  'leatherworkers-tools',
  'masons-tools',
  'painters-supplies',
  'potters-tools',
  'smiths-tools',
  'tinkers-tools',
  'weavers-tools',
  'woodcarvers-tools',
] as const;

export const GAMING_SETS = ['dice', 'dragonchess', 'playing-cards', 'three-dragon-ante'] as const;

/** The tools that belong to no family. */
export const OTHER_TOOLS = ['disguise-kit', 'forgery-kit', 'herbalism-kit', 'navigators-tools', 'poisoners-kit', 'thieves-tools'] as const;

/** Every tool a character can be proficient with. */
export const TOOLS: readonly string[] = [...ARTISANS_TOOLS, ...GAMING_SETS, ...MUSICAL_INSTRUMENTS, ...OTHER_TOOLS];

export interface ClassLevel {
  /** Class features gained at this level. Subclass features are listed on the subclass. */
  features: readonly FeatureId[];
  cantrips?: number;
  /** Number of level 1+ spells the character can have prepared. */
  preparedSpells?: number;
  /** Spell slots by spell level, starting at level 1, without trailing zeros. */
  spellSlots?: readonly number[];
  sneakAttackDice?: number;
  secondWindUses?: number;
  channelDivinityUses?: number;
  /** How many kinds of weapon the character can use the mastery property of. */
  weaponMasteries?: number;
  /** Barbarian: uses of Rage, and the damage it adds. */
  rages?: number;
  rageDamage?: number;
  /** Monk: sides of the Martial Arts die, Focus Points, and feet of Unarmored Movement. */
  martialArtsDie?: number;
  focusPoints?: number;
  unarmoredMovement?: number;
  /** Ranger: castings of Hunter's Mark without a spell slot. */
  favoredEnemy?: number;
  /** Bard: sides of the Bardic Inspiration die. */
  inspirationDie?: number;
  /** Druid: uses of Wild Shape, how many Beast forms are known, and their highest Challenge Rating. */
  wildShapes?: number;
  wildShapeForms?: number;
  wildShapeCr?: number;
  /** Sorcerer: Sorcery Points, and how many Metamagic options are known. */
  sorceryPoints?: number;
  metamagic?: number;
  /** Warlock: how many Eldritch Invocations are known. */
  invocations?: number;
}

/** The spellcasting columns of a class level, or of a level of a subclass that casts spells. */
export interface CastingLevel {
  cantrips: number;
  /** Number of level 1+ spells the character can have prepared. */
  preparedSpells: number;
  /** Spell slots by spell level, starting at level 1, without trailing zeros. */
  spellSlots: readonly number[];
}

/** How a character casts its own spells at some level: a caster class, or a subclass that casts (Eldritch Knight, Arcane Trickster). */
export interface Casting extends CastingLevel {
  ability: Ability;
  /** The class whose spell list the cantrips and prepared spells come from. */
  list: ClassId;
  preparation?: 'long-rest-one' | 'level-up';
}

export interface SubclassDef {
  id: string;
  name: string;
  /** Prefix of the subclass's feature indexes in the SRD data ("life" in "life-preserve-life"). */
  srdPrefix: string;
  /** Features by the class level that grants them. */
  features: Readonly<Record<number, readonly FeatureId[]>>;
  /** Spells that are always prepared, by the class level that grants them. */
  spells?: Readonly<Record<number, readonly string[]>>;
  /**
   * Features of the data the table above already covers, by level and by what
   * follows the prefix in their index: the spell list itself, a tool
   * proficiency, and features for the hours between fights, which the Game
   * Master tells rather than the engine.
   */
  passive?: Readonly<Record<number, readonly string[]>>;
  /** Tool proficiencies the subclass gives, by level. */
  tools?: Readonly<Record<number, readonly string[]>>;
  /** Armor and weapon training on top of the class's (College of Valor). */
  training?: { armor: readonly ArmorTraining[]; weapons: readonly WeaponTraining[] };
  /** Spellcasting of a subclass whose class casts none: its ability, its list and a row for each class level. */
  casting?: Pick<Casting, 'ability' | 'list' | 'preparation'> & { levels: readonly CastingLevel[] };
  /** Subclass spells a resource casts without a spell slot: spell index to resource (Steps of the Fey for Misty Step). */
  freeCasts?: Readonly<Record<string, string>>;
  /** The ability for the subclass's `spells` when neither the class nor `casting` gives one (a Monk's Minor Illusion). */
  spellAbility?: Ability;
}

export interface ClassDef {
  id: ClassId;
  name: string;
  hitDie: number;
  savingThrows: readonly [Ability, Ability];
  skillChoices: { choose: number; from: readonly Skill[] };
  armorTraining: readonly ArmorTraining[];
  weaponTraining: readonly WeaponTraining[];
  /** Weapon Mastery takes Melee weapons only (Barbarian). */
  meleeMastery?: true;
  tools: readonly string[];
  /** Tool proficiencies the player picks, with `classTools`: three Musical Instruments for a Bard, one tool for a Monk. */
  toolChoices?: { choose: number; from: readonly string[] };
  spellcastingAbility?: Ability;
  /** Levels that grant a feat (the Ability Score Improvement feature). */
  featLevels: readonly number[];
  /** Skills with Expertise by level: [level, total]. */
  expertise?: ReadonlyArray<readonly [number, number]>;
  /**
   * Spells the class itself keeps prepared, by class level. Each has one casting
   * without a slot, except for the classes in `plainClassSpells`.
   */
  spells?: Readonly<Record<number, readonly string[]>>;
  /** The class spells are simply always prepared: no casting without a slot (Druid's Speak with Animals). */
  plainClassSpells?: boolean;
  /** Pact Magic: every slot has the same level, and a Short Rest brings them all back. */
  pactMagic?: boolean;
  /** Half of its levels, rounded up, count towards the spell slots of a character of several casting classes. */
  halfCaster?: true;
  /**
   * When prepared spells can change: all of them after a Long Rest (the
   * default), one after a Long Rest, or only on gaining a level.
   */
  preparation?: Casting['preparation'];
  /** From this level the prepared spells can also come from these other class lists (Bard's Magical Secrets). */
  secrets?: { level: number; lists: readonly string[] };
  /** The first subclass is the one from the SRD and the default for characters made before there was a choice. */
  subclasses: readonly SubclassDef[];
  kits: readonly StartingKit[];
  /** Index 0 is level 1. */
  levels: readonly ClassLevel[];
}

/** Spell slots of a full caster (Cleric, Wizard) by class level. */
export const FULL_CASTER_SLOTS: ReadonlyArray<readonly number[]> = [
  [2],
  [3],
  [4, 2],
  [4, 3],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1],
];
/** Prepared spells of the Bard, the Cleric and the Druid by class level. */
const FULL_CASTER_PREPARED = [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22] as const;
/** Prepared spells of the Wizard by class level: the same to level 12, more after it. */
const WIZARD_PREPARED = [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 18, 19, 21, 22, 23, 24, 25] as const;

/** Builds the rows of a class, one for each level a character can have, from its features and the columns of its table. */
function rows(
  features: ReadonlyArray<readonly FeatureId[]>,
  column: (level: number) => Omit<ClassLevel, 'features'>,
): ClassLevel[] {
  return Array.from({ length: MAX_LEVEL }, (_, index) => ({ features: features[index] ?? [], ...column(index + 1) }));
}

/** Spell slots of a half caster (Paladin, Ranger) by class level. */
const HALF_CASTER_SLOTS: ReadonlyArray<readonly number[]> = [
  [2],
  [2],
  [3],
  [3],
  [4, 2],
  [4, 2],
  [4, 3],
  [4, 3],
  [4, 3, 2],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2],
];
/** Prepared spells of the Paladin and the Ranger by class level. */
const HALF_CASTER_PREPARED = [2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15] as const;

const halfCaster = (level: number): Omit<ClassLevel, 'features'> => ({
  cantrips: 0,
  preparedSpells: HALF_CASTER_PREPARED[level - 1]!,
  spellSlots: HALF_CASTER_SLOTS[level - 1]!,
});

const fullCaster = (level: number): Omit<ClassLevel, 'features'> => ({
  cantrips: level >= 10 ? 5 : level >= 4 ? 4 : 3,
  preparedSpells: FULL_CASTER_PREPARED[level - 1]!,
  spellSlots: FULL_CASTER_SLOTS[level - 1]!,
});

/** Spell slots of the Warlock by class level: all of one level. */
const PACT_SLOTS: ReadonlyArray<readonly number[]> = [
  [1],
  [2],
  [0, 2],
  [0, 2],
  [0, 0, 2],
  [0, 0, 2],
  [0, 0, 0, 2],
  [0, 0, 0, 2],
  [0, 0, 0, 0, 2],
  [0, 0, 0, 0, 2],
  [0, 0, 0, 0, 3],
  [0, 0, 0, 0, 3],
  [0, 0, 0, 0, 3],
  [0, 0, 0, 0, 3],
  [0, 0, 0, 0, 3],
  [0, 0, 0, 0, 3],
  [0, 0, 0, 0, 4],
  [0, 0, 0, 0, 4],
  [0, 0, 0, 0, 4],
  [0, 0, 0, 0, 4],
];
const PACT_PREPARED = [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15] as const;
const INVOCATIONS_KNOWN = [1, 3, 3, 3, 5, 5, 6, 6, 7, 7, 7, 8, 8, 8, 9, 9, 9, 10, 10, 10] as const;
/** Prepared spells of the Sorcerer by class level. */
const SORCERER_PREPARED = [2, 4, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22] as const;

/** Every skill: the Bard's list, and what College of Lore's Bonus Proficiencies choose from. */
export const ALL_SKILLS: readonly Skill[] = [
  'acrobatics',
  'animal-handling',
  'arcana',
  'athletics',
  'deception',
  'history',
  'insight',
  'intimidation',
  'investigation',
  'medicine',
  'nature',
  'perception',
  'performance',
  'persuasion',
  'religion',
  'sleight-of-hand',
  'stealth',
  'survival',
];

/** The Fighter's skill list, also what Student of War chooses from. */
export const FIGHTER_SKILLS: readonly Skill[] = [
  'acrobatics',
  'animal-handling',
  'athletics',
  'history',
  'insight',
  'intimidation',
  'persuasion',
  'perception',
  'survival',
];

/**
 * A subclass with a third of a caster's magic: slots and prepared spells by
 * class level, two cantrips of its own and a third at level 10.
 */
const THIRD_CASTER_SLOTS: ReadonlyArray<readonly number[]> = [
  [],
  [],
  [2],
  [3],
  [3],
  [3],
  [4, 2],
  [4, 2],
  [4, 2],
  [4, 3],
  [4, 3],
  [4, 3],
  [4, 3, 2],
  [4, 3, 2],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 1],
];
const THIRD_CASTER_PREPARED = [0, 0, 3, 4, 4, 4, 5, 6, 6, 7, 8, 8, 9, 10, 10, 11, 11, 11, 12, 13] as const;
const thirdCaster = (ability: Ability, list: ClassId): NonNullable<SubclassDef['casting']> => ({
  ability,
  list,
  preparation: 'level-up',
  levels: THIRD_CASTER_SLOTS.map((spellSlots, index) => ({
    cantrips: index + 1 >= 10 ? 3 : index + 1 >= SUBCLASS_LEVEL ? 2 : 0,
    preparedSpells: THIRD_CASTER_PREPARED[index]!,
    spellSlots,
  })),
});

/**
 * Battle Master maneuvers and when each is used: with an attack that hits or
 * misses, as a Bonus Action, freely on the Fighter's turn, in place of one
 * attack, as a Reaction the engine takes, or in the story, where the Game
 * Master rolls the die.
 */
export const MANEUVERS = {
  ambush: 'narrative',
  'bait-and-switch': 'free',
  'commanders-strike': 'attack',
  'commanding-presence': 'narrative',
  'disarming-attack': 'hit',
  'distracting-strike': 'hit',
  'evasive-footwork': 'bonus',
  'feinting-attack': 'bonus',
  'goading-attack': 'hit',
  'lunging-attack': 'bonus',
  'maneuvering-attack': 'hit',
  'menacing-attack': 'hit',
  parry: 'reaction',
  'precision-attack': 'miss',
  'pushing-attack': 'hit',
  rally: 'bonus',
  riposte: 'reaction',
  'sweeping-attack': 'hit',
  'tactical-assessment': 'narrative',
  'trip-attack': 'hit',
} as const;
export type ManeuverId = keyof typeof MANEUVERS;
export const MANEUVER_IDS = Object.keys(MANEUVERS) as ManeuverId[];

/** Combat Superiority by Fighter level: maneuvers known, Superiority Dice and the sides of one. */
export const combatSuperiority = (level: number): { maneuvers: number; dice: number; die: number } => ({
  maneuvers: level >= 15 ? 9 : level >= 10 ? 7 : level >= 7 ? 5 : 3,
  dice: level >= 15 ? 6 : level >= 7 ? 5 : 4,
  die: level >= 18 ? 12 : level >= 10 ? 10 : 8,
});

/** The Barbarian's skill list, also what Primal Knowledge chooses from. */
export const BARBARIAN_SKILLS: readonly Skill[] = ['animal-handling', 'athletics', 'intimidation', 'nature', 'perception', 'survival'];

export const CLASSES: Record<ClassId, ClassDef> = {
  fighter: {
    id: 'fighter',
    name: 'Fighter',
    hitDie: 10,
    savingThrows: ['str', 'con'],
    skillChoices: { choose: 2, from: FIGHTER_SKILLS },
    armorTraining: ['light', 'medium', 'heavy', 'shield'],
    weaponTraining: ['simple', 'martial'],
    tools: [],
    featLevels: [4, 6, 8, 12, 14, 16, 19],
    subclasses: [
      {
        id: 'champion',
        name: 'Champion',
        srdPrefix: 'champion',
        features: { 3: ['improved-critical', 'remarkable-athlete'], 7: ['additional-fighting-style'], 10: ['heroic-warrior'], 15: ['superior-critical'], 18: ['survivor'] },
      },
      {
        id: 'battle-master',
        name: 'Battle Master',
        srdPrefix: 'battle-master',
        features: { 3: ['combat-superiority', 'student-of-war'], 10: ['improved-combat-superiority'], 15: ['relentless'], 18: ['ultimate-combat-superiority'] },
        passive: { 7: ['know-your-enemy'] },
      },
      {
        id: 'eldritch-knight',
        name: 'Eldritch Knight',
        srdPrefix: 'eldritch-knight',
        features: { 7: ['war-magic'], 10: ['eldritch-strike'], 15: ['arcane-charge'], 18: ['improved-war-magic'] },
        passive: { 3: ['spellcasting', 'war-bond'] },
        casting: thirdCaster('int', 'wizard'),
      },
      {
        id: 'psi-warrior',
        name: 'Psi Warrior',
        srdPrefix: 'psi-warrior',
        features: { 3: ['psionic-power'], 7: ['telekinetic-adept'], 10: ['psi-guarded-mind'], 15: ['bulwark-of-force'], 18: ['telekinetic-master'] },
        // Telekinetic Master: Telekinesis, cast with Intelligence and without a spell slot.
        spells: { 18: ['telekinesis'] },
        freeCasts: { telekinesis: 'telekinetic-master' },
        spellAbility: 'int',
      },
    ],
    kits: [
      {
        id: 'a',
        items: [
          { index: 'chain-mail', count: 1 },
          { index: 'greatsword', count: 1 },
          { index: 'flail', count: 1 },
          { index: 'javelin', count: 8 },
          { index: 'dungeoneer-pack', count: 1 },
        ],
        gp: 4,
      },
      {
        id: 'b',
        items: [
          { index: 'studded-leather-armor', count: 1 },
          { index: 'scimitar', count: 1 },
          { index: 'shortsword', count: 1 },
          { index: 'longbow', count: 1 },
          { index: 'arrows', count: 20 },
          { index: 'quiver', count: 1 },
          { index: 'dungeoneer-pack', count: 1 },
        ],
        gp: 11,
      },
      { id: 'c', items: [], gp: 155 },
    ],
    levels: rows(
      [
        ['fighting-style', 'second-wind', 'weapon-mastery'],
        ['action-surge', 'tactical-mind'],
        [],
        [],
        ['extra-attack', 'tactical-shift'],
        [],
        [],
        [],
        ['indomitable', 'tactical-master'],
        [],
        ['two-extra-attacks'],
        [],
        ['studied-attacks'],
        [],
        [],
        [],
        [],
        [],
        [],
        ['three-extra-attacks'],
      ],
      (level) => ({
        secondWindUses: level >= 10 ? 4 : level >= 4 ? 3 : 2,
        weaponMasteries: level >= 16 ? 6 : level >= 10 ? 5 : level >= 4 ? 4 : 3,
      }),
    ),
  },
  rogue: {
    id: 'rogue',
    name: 'Rogue',
    hitDie: 8,
    savingThrows: ['dex', 'int'],
    skillChoices: {
      choose: 4,
      from: [
        'acrobatics',
        'athletics',
        'deception',
        'insight',
        'intimidation',
        'investigation',
        'perception',
        'persuasion',
        'sleight-of-hand',
        'stealth',
      ],
    },
    armorTraining: ['light'],
    weaponTraining: ['simple', 'martial-finesse-or-light'],
    tools: ['thieves-tools'],
    featLevels: [4, 8, 10, 12, 16, 19],
    expertise: [
      [1, 2],
      [6, 4],
    ],
    subclasses: [
      {
        id: 'thief',
        name: 'Thief',
        srdPrefix: 'thief',
        features: { 3: ['fast-hands', 'second-story-work'], 9: ['supreme-sneak'], 13: ['use-magic-device'], 17: ['thiefs-reflexes'] },
      },
      {
        id: 'assassin',
        name: 'Assassin',
        srdPrefix: 'assassin',
        features: { 3: ['assassinate'], 9: ['infiltration-expertise'], 13: ['envenom-weapons'], 17: ['death-strike'] },
        passive: { 3: ['assassins-tools'] },
        tools: { 3: ['disguise-kit', 'poisoners-kit'] },
      },
      {
        id: 'soulknife',
        name: 'Soulknife',
        srdPrefix: 'soulknife',
        features: { 3: ['psionic-power', 'psychic-blades'], 9: ['soul-blades'], 13: ['psychic-veil'], 17: ['rend-mind'] },
      },
      {
        id: 'arcane-trickster',
        name: 'Arcane Trickster',
        srdPrefix: 'arcane-trickster',
        features: { 9: ['magical-ambush'], 13: ['versatile-trickster'], 17: ['spell-thief'] },
        passive: { 3: ['spellcasting', 'mage-hand-legerdemain'] },
        spells: { 3: ['mage-hand'] },
        casting: thirdCaster('int', 'wizard'),
      },
    ],
    kits: [
      {
        id: 'a',
        items: [
          { index: 'leather-armor', count: 1 },
          { index: 'dagger', count: 2 },
          { index: 'shortsword', count: 1 },
          { index: 'shortbow', count: 1 },
          { index: 'arrows', count: 20 },
          { index: 'quiver', count: 1 },
          { index: 'thieves-tools', count: 1 },
          { index: 'burglars-pack', count: 1 },
        ],
        gp: 8,
      },
      { id: 'b', items: [], gp: 100 },
    ],
    levels: rows(
      [
        ['expertise', 'sneak-attack', 'thieves-cant', 'weapon-mastery'],
        ['cunning-action'],
        ['steady-aim'],
        [],
        ['cunning-strike', 'uncanny-dodge'],
        [],
        ['evasion', 'reliable-talent'],
        [],
        [],
        [],
        ['improved-cunning-strike'],
        [],
        [],
        ['devious-strikes'],
        ['slippery-mind'],
        [],
        [],
        ['elusive'],
        [],
        ['stroke-of-luck'],
      ],
      (level) => ({ sneakAttackDice: Math.ceil(level / 2), weaponMasteries: 2 }),
    ),
  },
  cleric: {
    id: 'cleric',
    name: 'Cleric',
    hitDie: 8,
    savingThrows: ['wis', 'cha'],
    skillChoices: { choose: 2, from: ['history', 'insight', 'medicine', 'persuasion', 'religion'] },
    armorTraining: ['light', 'medium', 'shield'],
    weaponTraining: ['simple'],
    tools: [],
    spellcastingAbility: 'wis',
    featLevels: [4, 8, 12, 16, 19],
    subclasses: [
      {
        id: 'life-domain',
        name: 'Life Domain',
        srdPrefix: 'life',
        features: { 3: ['disciple-of-life', 'life-domain-spells', 'preserve-life'], 6: ['blessed-healer'], 17: ['supreme-healing'] },
        spells: {
          3: ['aid', 'bless', 'cure-wounds', 'lesser-restoration'],
          5: ['mass-healing-word', 'revivify'],
          7: ['aura-of-life', 'death-ward'],
          9: ['greater-restoration', 'mass-cure-wounds'],
        },
      },
      {
        id: 'trickery-domain',
        name: 'Trickery Domain',
        srdPrefix: 'trickery',
        features: { 3: ['invoke-duplicity'], 6: ['tricksters-transposition'], 17: ['improved-duplicity'] },
        passive: { 3: ['domain-spells', 'blessing-of-the-trickster'] },
        spells: {
          3: ['charm-person', 'disguise-self', 'invisibility', 'pass-without-trace'],
          5: ['hypnotic-pattern', 'nondetection'],
          7: ['confusion', 'dimension-door'],
          9: ['dominate-person', 'modify-memory'],
        },
      },
      {
        id: 'light-domain',
        name: 'Light Domain',
        srdPrefix: 'light',
        features: { 3: ['radiance-of-the-dawn', 'warding-flare'], 6: ['improved-warding-flare'], 17: ['corona-of-light'] },
        passive: { 3: ['domain-spells'] },
        spells: {
          3: ['burning-hands', 'faerie-fire', 'scorching-ray', 'see-invisibility'],
          5: ['daylight', 'fireball'],
          7: ['arcane-eye', 'wall-of-fire'],
          9: ['flame-strike', 'scrying'],
        },
      },
      {
        id: 'war-domain',
        name: 'War Domain',
        srdPrefix: 'war',
        features: { 3: ['guided-strike', 'war-priest'], 6: ['war-gods-blessing'], 17: ['avatar-of-battle'] },
        passive: { 3: ['domain-spells'] },
        spells: {
          3: ['guiding-bolt', 'magic-weapon', 'shield-of-faith', 'spiritual-weapon'],
          5: ['crusaders-mantle', 'spirit-guardians'],
          7: ['fire-shield', 'freedom-of-movement'],
          9: ['hold-monster', 'steel-wind-strike'],
        },
      },
    ],
    kits: [
      {
        id: 'a',
        items: [
          { index: 'chain-shirt', count: 1 },
          { index: 'shield', count: 1 },
          { index: 'mace', count: 1 },
          { index: 'amulet', count: 1 },
          { index: 'priests-pack', count: 1 },
        ],
        gp: 7,
      },
      { id: 'b', items: [], gp: 110 },
    ],
    levels: rows(
      [
        ['spellcasting', 'divine-order'],
        ['channel-divinity'],
        [],
        [],
        ['sear-undead'],
        [],
        ['blessed-strikes'],
        [],
        [],
        ['divine-intervention'],
        [],
        [],
        [],
        ['improved-blessed-strikes'],
        [],
        [],
        [],
        [],
        [],
        ['greater-divine-intervention'],
      ],
      (level) => ({ ...fullCaster(level), ...(level >= 2 ? { channelDivinityUses: level >= 18 ? 4 : level >= 6 ? 3 : 2 } : {}) }),
    ),
  },
  wizard: {
    id: 'wizard',
    name: 'Wizard',
    hitDie: 6,
    savingThrows: ['int', 'wis'],
    skillChoices: {
      choose: 2,
      from: ['arcana', 'history', 'insight', 'investigation', 'medicine', 'nature', 'religion'],
    },
    armorTraining: [],
    weaponTraining: ['simple'],
    tools: [],
    spellcastingAbility: 'int',
    featLevels: [4, 8, 12, 16, 19],
    subclasses: [
      {
        id: 'evoker',
        name: 'Evoker',
        srdPrefix: 'evoker',
        features: { 3: ['evocation-savant', 'potent-cantrip'], 6: ['sculpt-spells'], 10: ['empowered-evocation'], 14: ['overchannel'] },
      },
      {
        id: 'abjurer',
        name: 'Abjurer',
        srdPrefix: 'abjurer',
        features: { 3: ['abjuration-savant', 'arcane-ward'], 6: ['projected-ward'], 14: ['spell-resistance'] },
        // Counterspell and Dispel Magic have no mechanics of their own: Spell Breaker is the Game Master's to apply.
        passive: { 10: ['spell-breaker'] },
        spells: { 10: ['counterspell', 'dispel-magic'] },
      },
      {
        id: 'illusionist',
        name: 'Illusionist',
        srdPrefix: 'illusionist',
        features: { 3: ['illusion-savant'], 6: ['phantasmal-creatures'], 10: ['illusory-self'] },
        // Longer, silent illusions, the two-in-one Minor Illusion and the object made real are the Game Master's to tell.
        passive: { 3: ['improved-illusions'], 14: ['illusory-reality'] },
        spells: { 3: ['minor-illusion'], 6: ['summon-beast', 'summon-fey'] },
        freeCasts: { 'summon-beast': 'free-cast:summon-beast', 'summon-fey': 'free-cast:summon-fey' },
      },
      {
        id: 'diviner',
        name: 'Diviner',
        srdPrefix: 'diviner',
        features: { 3: ['divination-savant', 'portent'], 6: ['expert-divination'], 14: ['greater-portent'] },
        passive: { 10: ['the-third-eye'] },
      },
    ],
    kits: [
      {
        id: 'a',
        items: [
          { index: 'dagger', count: 2 },
          { index: 'quarterstaff', count: 1 },
          { index: 'robe', count: 1 },
          { index: 'spellbook', count: 1 },
          { index: 'scholars-pack', count: 1 },
        ],
        gp: 5,
      },
      { id: 'b', items: [], gp: 55 },
    ],
    levels: rows(
      [['spellcasting', 'ritual-adept', 'arcane-recovery'], ['scholar'], [], [], ['memorize-spell'], [], [], [], [], [], [], [], [], [], [], [], [], ['spell-mastery'], [], ['signature-spells']],
      (level) => ({ ...fullCaster(level), preparedSpells: WIZARD_PREPARED[level - 1]! }),
    ),
  },
  barbarian: {
    id: 'barbarian',
    name: 'Barbarian',
    hitDie: 12,
    savingThrows: ['str', 'con'],
    skillChoices: { choose: 2, from: BARBARIAN_SKILLS },
    armorTraining: ['light', 'medium', 'shield'],
    weaponTraining: ['simple', 'martial'],
    meleeMastery: true,
    tools: [],
    featLevels: [4, 8, 12, 16, 19],
    subclasses: [
      {
        id: 'path-of-the-berserker',
        name: 'Path of the Berserker',
        srdPrefix: 'berserker',
        features: { 3: ['frenzy'], 6: ['mindless-rage'], 10: ['retaliation'], 14: ['intimidating-presence'] },
      },
      {
        id: 'path-of-the-wild-heart',
        name: 'Path of the Wild Heart',
        srdPrefix: 'wild-heart',
        features: { 3: ['rage-of-the-wilds', 'animal-speaker'], 10: ['nature-speaker'], 14: ['power-of-the-wilds'] },
        passive: { 6: ['aspect-of-the-wilds'] },
      },
      {
        id: 'path-of-the-zealot',
        name: 'Path of the Zealot',
        srdPrefix: 'zealot',
        features: { 3: ['divine-fury', 'warrior-of-the-gods'], 6: ['fanatical-focus'], 10: ['zealous-presence'], 14: ['rage-of-the-gods'] },
      },
      {
        id: 'path-of-the-world-tree',
        name: 'Path of the World Tree',
        srdPrefix: 'world-tree',
        features: { 3: ['vitality-of-the-tree'], 6: ['branches-of-the-tree'], 10: ['battering-roots'], 14: ['travel-along-the-tree'] },
      },
    ],
    kits: [
      {
        id: 'a',
        items: [
          { index: 'greataxe', count: 1 },
          { index: 'handaxe', count: 4 },
          { index: 'explorers-pack', count: 1 },
        ],
        gp: 15,
      },
      { id: 'b', items: [], gp: 75 },
    ],
    levels: rows(
      [
        ['rage', 'unarmored-defense', 'weapon-mastery'],
        ['danger-sense', 'reckless-attack'],
        ['primal-knowledge'],
        [],
        ['extra-attack', 'fast-movement'],
        [],
        ['feral-instinct', 'instinctive-pounce'],
        [],
        ['brutal-strike'],
        [],
        ['relentless-rage'],
        [],
        ['improved-brutal-strike'],
        [],
        ['persistent-rage'],
        [],
        ['improved-brutal-strike-2'],
        ['indomitable-might'],
        [],
        ['primal-champion'],
      ],
      (level) => ({
        rages: level >= 17 ? 6 : level >= 12 ? 5 : level >= 6 ? 4 : level >= 3 ? 3 : 2,
        rageDamage: level >= 16 ? 4 : level >= 9 ? 3 : 2,
        weaponMasteries: level >= 10 ? 4 : level >= 4 ? 3 : 2,
      }),
    ),
  },
  monk: {
    id: 'monk',
    name: 'Monk',
    hitDie: 8,
    savingThrows: ['str', 'dex'],
    skillChoices: { choose: 2, from: ['acrobatics', 'athletics', 'history', 'insight', 'religion', 'stealth'] },
    armorTraining: [],
    weaponTraining: ['simple', 'martial-light'],
    tools: [],
    toolChoices: { choose: 1, from: [...ARTISANS_TOOLS, ...MUSICAL_INSTRUMENTS] },
    featLevels: [4, 8, 12, 16, 19],
    subclasses: [
      {
        id: 'warrior-of-the-open-hand',
        name: 'Warrior of the Open Hand',
        srdPrefix: 'open-hand',
        features: { 3: ['open-hand-technique'], 6: ['wholeness-of-body'], 11: ['fleet-step'], 17: ['quivering-palm'] },
      },
      {
        id: 'warrior-of-shadow',
        name: 'Warrior of Shadow',
        srdPrefix: 'shadow',
        features: { 3: ['shadow-arts'], 6: ['shadow-step'], 11: ['improved-shadow-step'], 17: ['cloak-of-shadows'] },
        spells: { 3: ['minor-illusion'] },
        spellAbility: 'wis',
      },
      {
        id: 'warrior-of-mercy',
        name: 'Warrior of Mercy',
        srdPrefix: 'mercy',
        features: { 3: ['hand-of-harm', 'hand-of-healing', 'implements-of-mercy'], 6: ['physicians-touch'], 11: ['flurry-of-healing-and-harm'], 17: ['hand-of-ultimate-mercy'] },
        tools: { 3: ['herbalism-kit'] },
      },
      {
        id: 'warrior-of-the-elements',
        name: 'Warrior of the Elements',
        srdPrefix: 'elements',
        features: { 3: ['elemental-attunement'], 6: ['elemental-burst'], 17: ['elemental-epitome'] },
        passive: { 3: ['manipulate-elements'], 11: ['stride-of-the-elements'] },
        spells: { 3: ['elementalism'] },
        spellAbility: 'wis',
      },
    ],
    kits: [
      {
        id: 'a',
        items: [
          { index: 'spear', count: 1 },
          { index: 'dagger', count: 5 },
          { index: 'explorers-pack', count: 1 },
        ],
        gp: 11,
        chosenTool: true,
      },
      { id: 'b', items: [], gp: 50 },
    ],
    levels: rows(
      [
        ['martial-arts', 'unarmored-defense'],
        ['monks-focus', 'unarmored-movement', 'uncanny-metabolism'],
        ['deflect-attacks'],
        ['slow-fall'],
        ['extra-attack', 'stunning-strike'],
        ['empowered-strikes'],
        ['evasion'],
        [],
        ['acrobatic-movement'],
        ['heightened-focus', 'self-restoration'],
        [],
        [],
        ['deflect-energy'],
        ['disciplined-survivor'],
        ['perfect-focus'],
        [],
        [],
        ['superior-defense'],
        [],
        ['body-and-mind'],
      ],
      (level) => ({
        martialArtsDie: level >= 17 ? 12 : level >= 11 ? 10 : level >= 5 ? 8 : 6,
        focusPoints: level >= 2 ? level : 0,
        unarmoredMovement: level >= 18 ? 30 : level >= 14 ? 25 : level >= 10 ? 20 : level >= 6 ? 15 : level >= 2 ? 10 : 0,
      }),
    ),
  },
  paladin: {
    id: 'paladin',
    name: 'Paladin',
    hitDie: 10,
    savingThrows: ['wis', 'cha'],
    skillChoices: { choose: 2, from: ['athletics', 'insight', 'intimidation', 'medicine', 'persuasion', 'religion'] },
    armorTraining: ['light', 'medium', 'heavy', 'shield'],
    weaponTraining: ['simple', 'martial'],
    tools: [],
    spellcastingAbility: 'cha',
    halfCaster: true,
    preparation: 'long-rest-one',
    featLevels: [4, 8, 12, 16, 19],
    spells: { 2: ['divine-smite'], 5: ['find-steed'] },
    subclasses: [
      {
        id: 'oath-of-devotion',
        name: 'Oath of Devotion',
        srdPrefix: 'devotion',
        features: { 3: ['oath-of-devotion-spells', 'sacred-weapon'], 7: ['aura-of-devotion'], 15: ['smite-of-protection'], 20: ['holy-nimbus'] },
        spells: {
          3: ['protection-from-evil-and-good', 'shield-of-faith'],
          5: ['aid', 'zone-of-truth'],
          9: ['beacon-of-hope', 'dispel-magic'],
          13: ['freedom-of-movement', 'guardian-of-faith'],
          17: ['commune', 'flame-strike'],
        },
      },
      {
        id: 'oath-of-vengeance',
        name: 'Oath of Vengeance',
        srdPrefix: 'vengeance',
        features: { 3: ['vow-of-enmity'], 7: ['relentless-avenger'], 15: ['soul-of-vengeance'], 20: ['avenging-angel'] },
        passive: { 3: ['oath-of-vengeance-spells'] },
        spells: { 3: ['bane', 'hunters-mark'], 5: ['hold-person', 'misty-step'], 9: ['haste', 'protection-from-energy'], 13: ['banishment', 'dimension-door'], 17: ['hold-monster', 'scrying'] },
      },
      {
        id: 'oath-of-the-ancients',
        name: 'Oath of the Ancients',
        srdPrefix: 'ancients',
        features: { 3: ['natures-wrath'], 7: ['aura-of-warding'], 15: ['undying-sentinel'], 20: ['elder-champion'] },
        passive: { 3: ['oath-of-the-ancients-spells'] },
        spells: { 3: ['ensnaring-strike', 'speak-with-animals'], 5: ['misty-step', 'moonbeam'], 9: ['plant-growth', 'protection-from-energy'], 13: ['ice-storm', 'stoneskin'], 17: ['commune-with-nature', 'tree-stride'] },
      },
      {
        id: 'oath-of-glory',
        name: 'Oath of Glory',
        srdPrefix: 'glory',
        features: { 3: ['oath-of-glory-spells', 'inspiring-smite', 'peerless-athlete'], 7: ['aura-of-alacrity'], 15: ['glorious-defense'], 20: ['living-legend'] },
        spells: {
          3: ['guiding-bolt', 'heroism'],
          5: ['enhance-ability', 'magic-weapon'],
          9: ['haste', 'protection-from-energy'],
          13: ['compulsion', 'freedom-of-movement'],
          17: ['legend-lore', 'yolandes-regal-presence'],
        },
      },
    ],
    kits: [
      {
        id: 'a',
        items: [
          { index: 'chain-mail', count: 1 },
          { index: 'shield', count: 1 },
          { index: 'longsword', count: 1 },
          { index: 'javelin', count: 6 },
          { index: 'amulet', count: 1 },
          { index: 'priests-pack', count: 1 },
        ],
        gp: 9,
      },
      { id: 'b', items: [], gp: 150 },
    ],
    levels: rows(
      [
        ['lay-on-hands', 'spellcasting', 'weapon-mastery'],
        ['fighting-style', 'paladins-smite'],
        ['channel-divinity'],
        [],
        ['extra-attack', 'faithful-steed'],
        ['aura-of-protection'],
        [],
        [],
        ['abjure-foes'],
        ['aura-of-courage'],
        ['radiant-strikes'],
        [],
        [],
        ['restoring-touch'],
        [],
        [],
        [],
        ['aura-expansion'],
        [],
        [],
      ],
      (level) => ({
        ...halfCaster(level),
        weaponMasteries: 2,
        ...(level >= 3 ? { channelDivinityUses: level >= 11 ? 3 : 2 } : {}),
      }),
    ),
  },
  ranger: {
    id: 'ranger',
    name: 'Ranger',
    hitDie: 10,
    savingThrows: ['str', 'dex'],
    skillChoices: {
      choose: 3,
      from: ['animal-handling', 'athletics', 'insight', 'investigation', 'nature', 'perception', 'stealth', 'survival'],
    },
    armorTraining: ['light', 'medium', 'shield'],
    weaponTraining: ['simple', 'martial'],
    tools: [],
    spellcastingAbility: 'wis',
    halfCaster: true,
    preparation: 'long-rest-one',
    featLevels: [4, 8, 12, 16, 19],
    expertise: [
      [2, 1],
      [9, 3],
    ],
    spells: { 1: ['hunters-mark'] },
    subclasses: [
      {
        id: 'hunter',
        name: 'Hunter',
        srdPrefix: 'hunter',
        features: { 3: ['hunters-lore', 'hunters-prey'], 7: ['defensive-tactics'], 11: ['superior-hunters-prey'], 15: ['superior-hunters-defense'] },
      },
      {
        id: 'beast-master',
        name: 'Beast Master',
        srdPrefix: 'beast-master',
        features: { 3: ['primal-companion'], 7: ['exceptional-training'], 11: ['bestial-fury'], 15: ['share-spells'] },
      },
      {
        id: 'gloom-stalker',
        name: 'Gloom Stalker',
        srdPrefix: 'gloom-stalker',
        features: { 3: ['dread-ambusher', 'umbral-sight'], 7: ['iron-mind'], 11: ['stalkers-flurry'], 15: ['shadowy-dodge'] },
        passive: { 3: ['spells'] },
        spells: { 3: ['disguise-self'], 5: ['rope-trick'], 9: ['fear'], 13: ['greater-invisibility'], 17: ['seeming'] },
      },
      {
        id: 'fey-wanderer',
        name: 'Fey Wanderer',
        srdPrefix: 'fey-wanderer',
        features: { 3: ['dreadful-strikes', 'otherworldly-glamour'], 7: ['beguiling-twist'], 11: ['fey-reinforcements'], 15: ['misty-wanderer'] },
        passive: { 3: ['fey-wanderer-spells'] },
        spells: { 3: ['charm-person'], 5: ['misty-step'], 9: ['summon-fey'], 13: ['dimension-door'], 17: ['mislead'] },
        freeCasts: { 'summon-fey': 'fey-reinforcements', 'misty-step': 'misty-wanderer' },
      },
    ],
    kits: [
      {
        id: 'a',
        items: [
          { index: 'studded-leather-armor', count: 1 },
          { index: 'scimitar', count: 1 },
          { index: 'shortsword', count: 1 },
          { index: 'longbow', count: 1 },
          { index: 'arrows', count: 20 },
          { index: 'quiver', count: 1 },
          { index: 'sprig-of-mistletoe', count: 1 },
          { index: 'explorers-pack', count: 1 },
        ],
        gp: 7,
      },
      { id: 'b', items: [], gp: 150 },
    ],
    levels: rows(
      [
        ['spellcasting', 'favored-enemy', 'weapon-mastery'],
        ['deft-explorer', 'fighting-style'],
        [],
        [],
        ['extra-attack'],
        ['roving'],
        [],
        [],
        ['expertise'],
        ['tireless'],
        [],
        [],
        ['relentless-hunter'],
        ['natures-veil'],
        [],
        [],
        ['precise-hunter'],
        ['feral-senses'],
        [],
        ['foe-slayer'],
      ],
      (level) => ({
        ...halfCaster(level),
        weaponMasteries: 2,
        favoredEnemy: level >= 17 ? 6 : level >= 13 ? 5 : level >= 9 ? 4 : level >= 5 ? 3 : 2,
      }),
    ),
  },
  bard: {
    id: 'bard',
    name: 'Bard',
    hitDie: 8,
    savingThrows: ['dex', 'cha'],
    skillChoices: { choose: 3, from: ALL_SKILLS },
    armorTraining: ['light'],
    weaponTraining: ['simple'],
    tools: [],
    toolChoices: { choose: 3, from: MUSICAL_INSTRUMENTS },
    spellcastingAbility: 'cha',
    preparation: 'level-up',
    // Words of Creation: the two Power Words are always prepared.
    spells: { 20: ['power-word-heal', 'power-word-kill'] },
    plainClassSpells: true,
    secrets: { level: 10, lists: ['cleric', 'druid', 'wizard'] },
    featLevels: [4, 8, 12, 16, 19],
    expertise: [
      [2, 2],
      [9, 4],
    ],
    subclasses: [
      {
        id: 'college-of-lore',
        name: 'College of Lore',
        srdPrefix: 'lore',
        features: { 3: ['bonus-proficiencies', 'cutting-words'], 6: ['magical-discoveries'], 14: ['peerless-skill'] },
      },
      {
        id: 'college-of-valor',
        name: 'College of Valor',
        srdPrefix: 'valor',
        features: { 3: ['combat-inspiration', 'martial-training'], 6: ['extra-attack'], 14: ['battle-magic'] },
        training: { armor: ['medium', 'shield'], weapons: ['martial'] },
      },
      {
        id: 'college-of-glamour',
        name: 'College of Glamour',
        srdPrefix: 'glamour',
        features: { 3: ['beguiling-magic', 'mantle-of-inspiration'], 6: ['mantle-of-majesty'], 14: ['unbreakable-majesty'] },
        spells: { 3: ['charm-person', 'mirror-image'], 6: ['command'] },
      },
      {
        id: 'college-of-dance',
        name: 'College of Dance',
        srdPrefix: 'dance',
        features: { 3: ['dazzling-footwork'], 6: ['inspiring-movement', 'tandem-footwork'], 14: ['leading-evasion'] },
      },
    ],
    kits: [
      {
        id: 'a',
        items: [
          { index: 'leather-armor', count: 1 },
          { index: 'dagger', count: 2 },
          { index: 'entertainers-pack', count: 1 },
        ],
        gp: 19,
        chosenTool: true,
      },
      { id: 'b', items: [], gp: 90 },
    ],
    levels: rows(
      [
        ['bardic-inspiration', 'spellcasting'],
        ['expertise', 'jack-of-all-trades'],
        [],
        [],
        ['font-of-inspiration'],
        [],
        ['countercharm'],
        [],
        [],
        ['magical-secrets'],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        ['superior-inspiration'],
        [],
        ['words-of-creation'],
      ],
      (level) => ({
        ...fullCaster(level),
        cantrips: level >= 10 ? 4 : level >= 4 ? 3 : 2,
        inspirationDie: level >= 15 ? 12 : level >= 10 ? 10 : level >= 5 ? 8 : 6,
      }),
    ),
  },
  druid: {
    id: 'druid',
    name: 'Druid',
    hitDie: 8,
    savingThrows: ['int', 'wis'],
    skillChoices: { choose: 2, from: ['arcana', 'animal-handling', 'insight', 'medicine', 'nature', 'perception', 'religion', 'survival'] },
    armorTraining: ['light', 'shield'],
    weaponTraining: ['simple'],
    tools: ['herbalism-kit'],
    spellcastingAbility: 'wis',
    featLevels: [4, 8, 12, 16, 19],
    spells: { 1: ['speak-with-animals'] },
    plainClassSpells: true,
    subclasses: [
      {
        id: 'circle-of-the-land',
        name: 'Circle of the Land',
        srdPrefix: 'land',
        // The circle's spells depend on the land the Druid chose: see LANDS.
        features: { 3: ['circle-of-the-land-spells', 'lands-aid'], 6: ['natural-recovery'], 10: ['natures-ward'], 14: ['natures-sanctuary'] },
      },
      {
        id: 'circle-of-the-moon',
        name: 'Circle of the Moon',
        srdPrefix: 'moon',
        features: { 3: ['circle-forms'], 6: ['improved-circle-forms'], 10: ['moonlight-step'], 14: ['lunar-form'] },
        passive: { 3: ['circle-of-the-moon-spells'] },
        spells: { 3: ['cure-wounds', 'moonbeam', 'starry-wisp'], 5: ['conjure-animals'], 7: ['fount-of-moonlight'], 9: ['mass-cure-wounds'] },
      },
      {
        id: 'circle-of-the-stars',
        name: 'Circle of the Stars',
        srdPrefix: 'stars',
        features: { 3: ['star-map', 'starry-form'], 6: ['cosmic-omen'], 10: ['twinkling-constellations'], 14: ['full-of-stars'] },
        spells: { 3: ['guidance', 'guiding-bolt'] },
        freeCasts: { 'guiding-bolt': 'star-map' },
      },
      {
        id: 'circle-of-the-sea',
        name: 'Circle of the Sea',
        srdPrefix: 'sea',
        features: { 3: ['wrath-of-the-sea'], 6: ['aquatic-affinity'], 10: ['stormborn'], 14: ['oceanic-gift'] },
        passive: { 3: ['circle-of-the-sea-spells'] },
        spells: {
          3: ['fog-cloud', 'gust-of-wind', 'ray-of-frost', 'shatter', 'thunderwave'],
          5: ['lightning-bolt', 'water-breathing'],
          7: ['control-water', 'ice-storm'],
          9: ['conjure-elemental', 'hold-monster'],
        },
      },
    ],
    kits: [
      {
        id: 'a',
        items: [
          { index: 'leather-armor', count: 1 },
          { index: 'shield', count: 1 },
          { index: 'sickle', count: 1 },
          { index: 'quarterstaff', count: 1 },
          { index: 'explorers-pack', count: 1 },
          { index: 'herbalism-kit', count: 1 },
        ],
        gp: 9,
      },
      { id: 'b', items: [], gp: 50 },
    ],
    levels: rows(
      [
        ['druidic', 'primal-order', 'spellcasting'],
        ['wild-shape', 'wild-companion'],
        [],
        [],
        ['wild-resurgence'],
        [],
        ['elemental-fury'],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        ['improved-elemental-fury'],
        [],
        [],
        ['beast-spells'],
        [],
        ['archdruid'],
      ],
      (level) => ({
        ...fullCaster(level),
        cantrips: level >= 10 ? 4 : level >= 4 ? 3 : 2,
        ...(level >= 2
          ? { wildShapes: level >= 17 ? 4 : level >= 6 ? 3 : 2, wildShapeForms: level >= 8 ? 8 : level >= 4 ? 6 : 4, wildShapeCr: level >= 8 ? 1 : level >= 4 ? 0.5 : 0.25 }
          : {}),
      }),
    ),
  },
  sorcerer: {
    id: 'sorcerer',
    name: 'Sorcerer',
    hitDie: 6,
    savingThrows: ['con', 'cha'],
    skillChoices: { choose: 2, from: ['arcana', 'deception', 'insight', 'intimidation', 'persuasion', 'religion'] },
    armorTraining: [],
    weaponTraining: ['simple'],
    tools: [],
    spellcastingAbility: 'cha',
    preparation: 'level-up',
    featLevels: [4, 8, 12, 16, 19],
    subclasses: [
      {
        id: 'draconic-sorcery',
        name: 'Draconic Sorcery',
        srdPrefix: 'draconic-sorcery',
        features: { 3: ['draconic-resilience', 'draconic-spells'], 6: ['elemental-affinity'], 14: ['dragon-wings'], 18: ['dragon-companion'] },
        spells: {
          3: ['alter-self', 'chromatic-orb', 'command', 'dragons-breath'],
          5: ['fear', 'fly'],
          7: ['arcane-eye', 'charm-monster'],
          9: ['legend-lore', 'summon-dragon'],
        },
      },
      {
        id: 'shadow-sorcery',
        name: 'Shadow Sorcery',
        srdPrefix: 'shadow-sorcery',
        features: { 3: ['power-of-shadow'], 6: ['beasts-of-ill-omen'], 14: ['shadow-walk'], 18: ['umbral-form'] },
        passive: { 3: ['shadow-spells'] },
        spells: {
          3: ['bane', 'darkness', 'inflict-wounds', 'pass-without-trace'],
          5: ['hunger-of-hadar', 'nondetection'],
          7: ['greater-invisibility', 'phantasmal-killer'],
          9: ['contagion', 'creation'],
        },
      },
      {
        id: 'wild-magic-sorcery',
        name: 'Wild Magic Sorcery',
        srdPrefix: 'wild-magic',
        features: { 3: ['wild-magic-surge', 'tides-of-chaos'], 6: ['bend-luck'], 14: ['controlled-chaos'], 18: ['tamed-surge'] },
      },
      {
        id: 'clockwork-sorcery',
        name: 'Clockwork Sorcery',
        srdPrefix: 'clockwork-sorcery',
        features: { 3: ['restore-balance'], 6: ['bastion-of-law'], 14: ['trance-of-order'], 18: ['clockwork-cavalcade'] },
        passive: { 3: ['clockwork-spells'] },
        spells: {
          3: ['aid', 'alarm', 'lesser-restoration', 'protection-from-evil-and-good'],
          5: ['dispel-magic', 'protection-from-energy'],
          7: ['freedom-of-movement', 'summon-construct'],
          9: ['greater-restoration', 'wall-of-force'],
        },
      },
      {
        id: 'aberrant-sorcery',
        name: 'Aberrant Sorcery',
        srdPrefix: 'aberrant-sorcery',
        features: { 3: ['psionic-spells'], 6: ['psionic-sorcery', 'psychic-defenses'], 14: ['revelation-in-flesh'], 18: ['warping-implosion'] },
        passive: { 3: ['telepathic-speech'] },
        spells: {
          3: ['arms-of-hadar', 'calm-emotions', 'detect-thoughts', 'dissonant-whispers', 'mind-sliver'],
          5: ['hunger-of-hadar', 'sending'],
          7: ['black-tentacles', 'summon-aberration'],
          9: ['telepathic-bond', 'telekinesis'],
        },
      },
    ],
    kits: [
      {
        id: 'a',
        items: [
          { index: 'spear', count: 1 },
          { index: 'dagger', count: 2 },
          { index: 'crystal', count: 1 },
          { index: 'dungeoneer-pack', count: 1 },
        ],
        gp: 28,
      },
      { id: 'b', items: [], gp: 50 },
    ],
    levels: rows(
      [
        ['innate-sorcery', 'spellcasting'],
        ['font-of-magic', 'metamagic'],
        [],
        [],
        ['sorcerous-restoration'],
        [],
        ['sorcery-incarnate'],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        ['arcane-apotheosis'],
      ],
      (level) => ({
        cantrips: level >= 10 ? 6 : level >= 4 ? 5 : 4,
        preparedSpells: SORCERER_PREPARED[level - 1]!,
        spellSlots: FULL_CASTER_SLOTS[level - 1]!,
        ...(level >= 2 ? { sorceryPoints: level, metamagic: level >= 17 ? 6 : level >= 10 ? 4 : 2 } : {}),
      }),
    ),
  },
  warlock: {
    id: 'warlock',
    name: 'Warlock',
    hitDie: 8,
    savingThrows: ['wis', 'cha'],
    skillChoices: { choose: 2, from: ['arcana', 'deception', 'history', 'intimidation', 'investigation', 'nature', 'religion'] },
    armorTraining: ['light'],
    weaponTraining: ['simple'],
    tools: [],
    spellcastingAbility: 'cha',
    preparation: 'level-up',
    pactMagic: true,
    featLevels: [4, 8, 12, 16, 19],
    spells: { 9: ['contact-other-plane'] },
    subclasses: [
      {
        id: 'fiend-patron',
        name: 'Fiend Patron',
        srdPrefix: 'fiend-patron',
        features: { 3: ['dark-ones-blessing', 'fiend-spells'], 6: ['dark-ones-own-luck'], 10: ['fiendish-resilience'], 14: ['hurl-through-hell'] },
        spells: {
          3: ['burning-hands', 'command', 'scorching-ray', 'suggestion'],
          5: ['fireball', 'stinking-cloud'],
          7: ['fire-shield', 'wall-of-fire'],
          9: ['geas', 'insect-plague'],
        },
      },
      {
        id: 'celestial-patron',
        name: 'Celestial Patron',
        srdPrefix: 'celestial-patron',
        features: { 3: ['healing-light'], 6: ['radiant-soul'], 10: ['celestial-resilience'], 14: ['searing-vengeance'] },
        passive: { 3: ['celestial-spells'] },
        spells: {
          3: ['aid', 'cure-wounds', 'guiding-bolt', 'lesser-restoration', 'light', 'sacred-flame'],
          5: ['daylight', 'revivify'],
          7: ['guardian-of-faith', 'wall-of-fire'],
          9: ['greater-restoration', 'summon-celestial'],
        },
      },
      {
        id: 'archfey-patron',
        name: 'Archfey Patron',
        srdPrefix: 'archfey-patron',
        features: { 3: ['steps-of-the-fey'], 6: ['misty-escape'], 10: ['beguiling-defenses'], 14: ['bewitching-magic'] },
        freeCasts: { 'misty-step': 'steps-of-the-fey' },
        passive: { 3: ['archfey-spells'] },
        spells: {
          3: ['calm-emotions', 'faerie-fire', 'misty-step', 'phantasmal-force', 'sleep'],
          5: ['blink', 'plant-growth'],
          7: ['dominate-beast', 'greater-invisibility'],
          9: ['dominate-person', 'seeming'],
        },
      },
      {
        id: 'great-old-one-patron',
        name: 'Great Old One Patron',
        srdPrefix: 'great-old-one-patron',
        features: { 3: ['awakened-mind', 'psychic-spells'], 6: ['clairvoyant-combatant'], 10: ['eldritch-hex', 'thought-shield'], 14: ['create-thrall'] },
        passive: { 3: ['great-old-one-spells'] },
        spells: {
          3: ['detect-thoughts', 'dissonant-whispers', 'hideous-laughter', 'phantasmal-force'],
          5: ['clairvoyance', 'hunger-of-hadar'],
          7: ['confusion', 'summon-aberration'],
          9: ['modify-memory', 'telekinesis'],
          10: ['hex'],
        },
      },
    ],
    kits: [
      {
        id: 'a',
        items: [
          { index: 'leather-armor', count: 1 },
          { index: 'sickle', count: 1 },
          { index: 'dagger', count: 2 },
          { index: 'orb', count: 1 },
          { index: 'book', count: 1 },
          { index: 'scholars-pack', count: 1 },
        ],
        gp: 15,
      },
      { id: 'b', items: [], gp: 100 },
    ],
    levels: rows(
      [
        ['eldritch-invocations', 'pact-magic'],
        ['magical-cunning'],
        [],
        [],
        [],
        [],
        [],
        [],
        ['contact-patron'],
        [],
        ['mystic-arcanum'],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        ['eldritch-master'],
      ],
      (level) => ({
        cantrips: level >= 10 ? 4 : level >= 4 ? 3 : 2,
        preparedSpells: PACT_PREPARED[level - 1]!,
        spellSlots: PACT_SLOTS[level - 1]!,
        invocations: INVOCATIONS_KNOWN[level - 1]!,
      }),
    ),
  },
};

/** Skills the Wizard's Scholar feature can give Expertise in. */
export const SCHOLAR_SKILLS: readonly Skill[] = ['arcana', 'history', 'investigation', 'medicine', 'nature', 'religion'];

/** Level 1 spells in a new Wizard's spellbook, and how many each later level adds. */
export const WIZARD_SPELLBOOK_START = 6;
export const WIZARD_SPELLBOOK_PER_LEVEL = 2;

export const BLESSED_STRIKES = ['divine-strike', 'potent-spellcasting'] as const;
export type BlessedStrikes = (typeof BLESSED_STRIKES)[number];

export function isClassId(value: string): value is ClassId {
  return (CLASS_IDS as readonly string[]).includes(value);
}

/** The class table row for a level, which must be 1 to MAX_LEVEL. */
export function classLevel(classId: ClassId, level: number): ClassLevel {
  const row = CLASSES[classId].levels[level - 1];
  if (!row) throw new RangeError(`Level must be 1-${MAX_LEVEL}, got ${level}`);
  return row;
}

/** The subclass with this id, or the class's first one when the id is missing or unknown. */
export function subclassOf(classId: ClassId, subclassId?: string): SubclassDef {
  const { subclasses } = CLASSES[classId];
  return subclasses.find((entry) => entry.id === subclassId) ?? subclasses[0]!;
}

/** Every class and subclass feature a character of this level has. */
export function featuresAtLevel(classId: ClassId, level: number, subclassId?: string): FeatureId[] {
  const features = CLASSES[classId].levels.slice(0, level).flatMap((row) => [...row.features]);
  if (level < SUBCLASS_LEVEL) return features;
  const subclass = subclassOf(classId, subclassId);
  for (const [at, list] of Object.entries(subclass.features)) {
    if (Number(at) <= level) features.push(...list);
  }
  return features;
}

/** Spells the subclass keeps prepared at this level. */
export function subclassSpells(classId: ClassId, level: number, subclassId?: string): string[] {
  if (level < SUBCLASS_LEVEL) return [];
  return Object.entries(subclassOf(classId, subclassId).spells ?? {}).flatMap(([at, list]) => (Number(at) <= level ? [...list] : []));
}

/** How the character casts spells of its own at this level, if it does: from its class, or from a subclass that casts. */
export function castingAt(classId: ClassId, level: number, subclassId?: string): Casting | undefined {
  const cls = CLASSES[classId];
  if (cls.spellcastingAbility) {
    const row = classLevel(classId, level);
    return {
      ability: cls.spellcastingAbility,
      list: classId,
      cantrips: row.cantrips ?? 0,
      preparedSpells: row.preparedSpells ?? 0,
      spellSlots: row.spellSlots ?? [],
      ...(cls.preparation ? { preparation: cls.preparation } : {}),
    };
  }
  const own = level >= SUBCLASS_LEVEL ? subclassOf(classId, subclassId).casting : undefined;
  const row = own?.levels[level - 1];
  if (!own || !row) return undefined;
  const { levels: _levels, ...how } = own;
  return { ...how, ...row };
}

/** The school of magic each Savant feature adds spells of to a Wizard's spellbook. */
export const SAVANT_SCHOOLS: Partial<Record<FeatureId, string>> = {
  'evocation-savant': 'evocation',
  'abjuration-savant': 'abjuration',
  'divination-savant': 'divination',
  'illusion-savant': 'illusion',
};

/** Circle of the Stars: the constellations of the Starry Form. */
export const CONSTELLATIONS = ['archer', 'chalice', 'dragon'] as const;
export type Constellation = (typeof CONSTELLATIONS)[number];

/** A Soulknife's Psionic Energy Dice at a Rogue level: how many, and the sides of one. */
export function psionicDice(level: number): { dice: number; sides: number } {
  return { dice: level >= 17 ? 12 : level >= 13 ? 10 : level >= 9 ? 8 : level >= 5 ? 6 : 4, sides: level >= 17 ? 12 : level >= 11 ? 10 : level >= 5 ? 8 : 6 };
}

export const COMPANION_IDS = ['land', 'sea', 'sky'] as const;
export type CompanionId = (typeof COMPANION_IDS)[number];

/**
 * A Beast Master's Primal Companion, as its stat block has it. `hp`: its Hit
 * Points for each Ranger level, and as many again on top. `abilities`: in the
 * order of a stat block. `dice`, `bonus` and `types`: its Beast's Strike, which
 * adds the Ranger's Wisdom modifier and deals whichever type gets through best.
 */
export interface PrimalBeast {
  name: string;
  size: 'small' | 'medium';
  hp: number;
  speed: number;
  swim?: number;
  fly?: number;
  abilities: readonly [number, number, number, number, number, number];
  dice: string;
  bonus: number;
  types: readonly ('bludgeoning' | 'piercing' | 'slashing')[];
  flies: boolean;
}

export const COMPANIONS: Record<CompanionId, PrimalBeast> = {
  land: { name: 'Beast of the Land', size: 'medium', hp: 5, speed: 40, abilities: [14, 14, 15, 8, 14, 11], dice: '1d8', bonus: 2, types: ['bludgeoning', 'piercing', 'slashing'], flies: false },
  sea: { name: 'Beast of the Sea', size: 'medium', hp: 5, speed: 5, swim: 60, abilities: [14, 14, 15, 8, 14, 11], dice: '1d6', bonus: 2, types: ['bludgeoning', 'piercing'], flies: false },
  sky: { name: 'Beast of the Sky', size: 'small', hp: 4, speed: 10, fly: 60, abilities: [6, 16, 13, 8, 14, 11], dice: '1d4', bonus: 3, types: ['slashing'], flies: true },
};

/** Features that add skills of the player's choice, kept in the build's `bonusSkills`. */
export const SKILL_FEATURES: Partial<Record<FeatureId, { choose: number; from: readonly Skill[] }>> = {
  'bonus-proficiencies': { choose: 3, from: ALL_SKILLS },
  'student-of-war': { choose: 1, from: FIGHTER_SKILLS },
  'otherworldly-glamour': { choose: 1, from: ['deception', 'performance', 'persuasion'] },
};

/** Features that add tools of the player's choice, kept in the build's `bonusTools`. */
export const TOOL_FEATURES: Partial<Record<FeatureId, { choose: number; from: readonly string[] }>> = {
  'student-of-war': { choose: 1, from: ARTISANS_TOOLS },
};

/** Tool proficiencies the subclass gives at this level. */
export function subclassTools(classId: ClassId, level: number, subclassId?: string): string[] {
  if (level < SUBCLASS_LEVEL) return [];
  return Object.entries(subclassOf(classId, subclassId).tools ?? {}).flatMap(([at, list]) => (Number(at) <= level ? [...list] : []));
}

/** Spells the class itself keeps prepared at this level: Divine Smite, Find Steed, Hunter's Mark. */
export function classSpells(classId: ClassId, level: number): string[] {
  return Object.entries(CLASSES[classId].spells ?? {}).flatMap(([at, list]) => (Number(at) <= level ? [...list] : []));
}

/** How many feats from class levels a character of this level has chosen. */
export function featSlots(classId: ClassId, level: number): number {
  return CLASSES[classId].featLevels.filter((at) => at <= level).length;
}

/** How many skills the class gives Expertise in at this level. */
export function expertiseCount(classId: ClassId, level: number): number {
  let count = 0;
  for (const [at, total] of CLASSES[classId].expertise ?? []) if (at <= level) count = total;
  return count;
}

/** Attacks made with one Attack action. */
export function attacksPerAction(features: readonly FeatureId[]): number {
  return features.includes('three-extra-attacks') ? 4 : features.includes('two-extra-attacks') ? 3 : features.includes('extra-attack') ? 2 : 1;
}

/** The level a character with this many Experience Points can be, capped at MAX_LEVEL. */
export function levelForXp(xp: number): number {
  let level = 1;
  for (let next = 2; next <= MAX_LEVEL; next++) {
    if (xp >= XP_FOR_LEVEL[next]!) level = next;
  }
  return level;
}

export interface ImplementedFeature {
  classId: ClassId;
  /** Set for subclass features. */
  subclassId?: string;
  level: number;
  /** Left out for what a subclass lists as `passive`. */
  feature?: FeatureId;
  /** Index of the feature in the SRD data: "fighter-second-wind", "life-preserve-life". */
  srdIndex: string;
}

/** Engine ids that differ from the SRD index after the class or subclass prefix. */
const SRD_SUFFIX: Partial<Record<FeatureId, string>> = {
  'life-domain-spells': 'domain-spells',
  'open-hand-technique': 'technique',
  'improved-brutal-strike': 'improved-brutal-strike-1',
  // Mage Slayer has a Guarded Mind of its own in the engine.
  'psi-guarded-mind': 'guarded-mind',
};


/**
 * Every class and subclass feature a character can have, with the level that
 * grants it: what the tables hold above MAX_LEVEL is not open yet. The data
 * package checks its descriptions against this list.
 */
export function implementedFeatures(): ImplementedFeature[] {
  const list: ImplementedFeature[] = [];
  for (const classId of CLASS_IDS) {
    const cls = CLASSES[classId];
    cls.levels.forEach((row, index) => {
      for (const feature of row.features) {
        list.push({ classId, level: index + 1, feature, srdIndex: `${classId}-${SRD_SUFFIX[feature] ?? feature}` });
      }
    });
    for (const subclass of cls.subclasses) {
      for (const [at, features] of Object.entries(subclass.features)) {
        if (Number(at) > MAX_LEVEL) continue;
        for (const feature of features) {
          list.push({ classId, subclassId: subclass.id, level: Number(at), feature, srdIndex: `${subclass.srdPrefix}-${SRD_SUFFIX[feature] ?? feature}` });
        }
      }
      for (const [at, suffixes] of Object.entries(subclass.passive ?? {})) {
        if (Number(at) > MAX_LEVEL) continue;
        for (const suffix of suffixes) list.push({ classId, subclassId: subclass.id, level: Number(at), srdIndex: `${subclass.srdPrefix}-${suffix}` });
      }
    }
  }
  return list;
}
