import {
  ABILITIES,
  ABILITY_NAMES,
  SKILLS,
  SKILL_ABILITY,
  abilityModifier,
  proficiencyBonus,
  type Ability,
  type AbilityScores,
  type Skill,
} from './abilities.ts';
import {
  BARBARIAN_SKILLS,
  FEATURE_IDS,
  BLESSED_STRIKES,
  CLASSES,
  DAMAGE_CANTRIPS,
  DEFENSIVE_TACTICS,
  DIVINE_ORDERS,
  ELEMENTAL_AFFINITIES,
  ELEMENTAL_FURIES,
  FIENDISH_RESILIENCE_TYPES,
  FIGHTING_STYLES,
  MUSICAL_INSTRUMENTS,
  FLYING_BEASTS,
  FLYING_FORM_LEVEL,
  HUNTERS_PREY,
  INVOCATIONS,
  LANDS,
  LAND_TYPES,
  MANEUVER_IDS,
  MAX_LEVEL,
  METAMAGIC,
  PRIMAL_ORDERS,
  SCHOLAR_SKILLS,
  SKILL_FEATURES,
  SUBCLASS_LEVEL,
  TOOL_FEATURES,
  SAVANT_SCHOOLS,
  psionicDice,
  COMPANION_IDS,
  type CompanionId,
  WIZARD_SPELLBOOK_PER_LEVEL,
  WIZARD_SPELLBOOK_START,
  XP_FOR_LEVEL,
  attacksPerAction,
  castingAt,
  classLevel,
  classSpells,
  combatSuperiority,
  expertiseCount,
  featSlots,
  featuresAtLevel,
  isClassId,
  subclassOf,
  subclassSpells,
  subclassTools,
  type ArmorTraining,
  type BlessedStrikes,
  type ClassId,
  type ClassLevel,
  type DefensiveTactics,
  type DivineOrder,
  type ElementalAffinity,
  type ElementalFury,
  type FeatureId,
  type FightingStyle,
  type HuntersPrey,
  type InventoryItem,
  type InvocationDef,
  type InvocationId,
  type LandType,
  type ManeuverId,
  type MetamagicId,
  type PrimalOrder,
  type WeaponTraining,
  TOOLS,
} from './classes.ts';
import { effectMods } from './combat/bonuses.ts';
import type { LackingSpell, PowerOption, StoreOption } from './combat/options.ts';
import type { RollPreview } from './combat/types.ts';
import { componentCost, dealsDamage, lastsLong, weaponKind, type ArmorDef, type ConditionId, type Content, type CurseId, type DamageType, type MagicItemDef, type MagicSlot, type Size, type SpellCost, type StoredSpell, type WeaponDef } from './content.ts';
import { COPY_GP_PER_LEVEL, COPY_MINUTES_PER_LEVEL, SPELL_SCROLL, scrollCheckDc, scrollOf, type Scroll } from './scrolls.ts';
import { WORN_ROOM, activeGear, armorOf, carriedWeapons, dropUnowned, gearLent, gearModifiers, gearUseKey, isGearCharge, attunementLimit, roomIn, type GearPower, type Lent, type SpellStore, gearSummary, inTheWay, itemKey, itemRef, itemTitle, magicShield, trainedFor, weaponOf } from './gear.ts';
import { itemUse } from './items.ts';
import { DEADLY_EXHAUSTION, changedScores, combine, exhausted, partsFor, totalOf, traitOf, type Modifiers, type Named } from './modifiers.ts';
import { title } from './names.ts';
import { CLASS_CHOICES, classPart, classesOf, hasSubclass, hitDiceOf, sheetClasses, withPart, type ClassPart, type SheetClass } from './class-parts.ts';
import { MULTICLASSING, MULTICLASS_SCORE, nextClasses, qualifiesFor, spellSlotsOf, type ClassOption } from './multiclass.ts';
import {
  BACKGROUNDS,
  backgroundPick,
  backgroundTool,
  MAGIC_INITIATE_LISTS,
  MENTAL_ABILITIES,
  ORIGIN_FEATS,
  LANGUAGE_CHOICES,
  SPECIES,
  STANDARD_LANGUAGES,
  languageName,
  findLineage,
  isBackgroundId,
  isSpeciesId,
  type BackgroundId,
  type MagicInitiateList,
  type MentalAbility,
  type OriginFeat,
  type SpeciesId,
  type SpeciesTrait,
} from './origins.ts';
import {
  CRAFTER_TOOLS,
  ELEMENTAL_ADEPT_TYPES,
  ENERGY_RESISTANCES,
  ENERGY_RESISTANCE_TYPES,
  EPIC_BOON_LEVEL,
  FAST_CRAFTING,
  FEAT_TOOLS,
  FEAT_SCORE_MAX,
  GENERAL_FEAT_DEFS,
  featScoreMax,
  featTools,
  featToolsIssue,
  isGeneralFeat,
  isPlainOriginFeat,
  type EnergyResistanceType,
  type FeatChoice,
  type FeatId,
  type GeneralFeatChoice,
  type LevelFeat,
} from './feats.ts';

/* ------------------------------------------------------------------ */
/* Build: the choices a player makes                                    */
/* ------------------------------------------------------------------ */


/** One Eldritch Invocation of a Warlock, with what that invocation asks the player to choose. */
export interface InvocationChoice {
  id: InvocationId;
  /** Agonizing Blast, Eldritch Spear, Repelling Blast: the cantrip it is bound to. */
  cantrip?: string;
  /** Lessons of the First Ones: the Origin feat. */
  feat?: FeatChoice;
  /** Pact of the Blade: the Melee weapon the Warlock conjures and bonds with. */
  weapon?: string;
  /** Pact of the Tome: three cantrips and two level 1 Ritual spells, from any class list. */
  tome?: { cantrips: string[]; rituals: string[] };
}

export const ABILITY_METHODS = ['standard-array', 'point-buy', 'rolled'] as const;
export type AbilityMethod = (typeof ABILITY_METHODS)[number];

export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const;
export const POINT_BUY_BUDGET = 27;
export const POINT_BUY_COST: Readonly<Record<number, number>> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };

/**
 * Everything a player chooses when making a character. A sheet is always
 * derived from a build, so levelling up means changing the build and deriving
 * again. Spell and weapon values are SRD indexes.
 */
export interface CharacterBuild {
  name: string;
  /** The class the character started in. */
  classId: ClassId;
  /** 1 to MAX_LEVEL: the level of the character, in all its classes together. */
  level: number;
  /**
   * The classes it took up later, in that order, each with the choices made
   * for it. The fields of this build that belong to a class (`CLASS_CHOICES`)
   * are those of the first one. Read the classes with `classesOf`.
   */
  classes?: ClassPart[];
  /** Chosen at level 3. The class's SRD subclass when left out. */
  subclassId?: string;
  speciesId: SpeciesId;
  /** SRD subspecies index, for species that have lineages. */
  lineage?: string;
  size?: Size;
  /** Elf (Keen Senses) and Human (Skillful) pick one skill. */
  speciesSkill?: Skill;
  /** The two standard languages the character speaks beside Common. Left out, its species decides. */
  languages?: string[];
  /** Spellcasting ability for species spells (Elf, Gnome, Tiefling). */
  speciesSpellAbility?: MentalAbility;
  backgroundId: BackgroundId;
  abilityMethod: AbilityMethod;
  /** Scores before the background's increases. */
  baseAbilities: AbilityScores;
  /** +2 and +1, or +1 three times, among the background's abilities. */
  backgroundIncreases: Partial<Record<Ability, number>>;
  classSkills: Skill[];
  /** Rogue: two skills, four from level 6. */
  expertise?: Skill[];
  /** Wizard level 2: the Scholar skill. */
  scholarSkill?: Skill;
  fightingStyle?: FightingStyle;
  /** Champion level 7: a second Fighting Style. */
  additionalFightingStyle?: FightingStyle;
  /** Weapon indexes whose mastery property the character can use. */
  weaponMasteries?: string[];
  divineOrder?: DivineOrder;
  /** Cleric level 7: Divine Strike or Potent Spellcasting. */
  blessedStrikes?: BlessedStrikes;
  /** Barbarian level 3, Primal Knowledge: one more skill from the Barbarian list. */
  primalSkill?: Skill;
  /** Hunter level 3: Colossus Slayer or Horde Breaker. */
  huntersPrey?: HuntersPrey;
  /** Beast Master: the Primal Companion at the Ranger's side. It can be changed after a Long Rest. */
  companion?: CompanionId;
  /** Hunter level 7: Escape the Horde or Multiattack Defense. */
  defensiveTactics?: DefensiveTactics;
  /** Skills a subclass feature adds: three with College of Lore's Bonus Proficiencies, one Fighter skill with a Battle Master's Student of War. */
  bonusSkills?: Skill[];
  /** Tools a subclass feature adds: one kind of Artisan's Tools with Student of War. */
  bonusTools?: string[];
  /** Battle Master: the maneuvers known. */
  maneuvers?: ManeuverId[];
  /** College of Lore level 6, Magical Discoveries: two spells from the Cleric, Druid or Wizard list, always prepared. */
  magicalDiscoveries?: string[];
  /** Druid level 1: Magician or Warden. */
  primalOrder?: PrimalOrder;
  /** Druid level 2: the Beast forms known for Wild Shape, as monster indexes. */
  wildShapeForms?: string[];
  /** Druid level 7: Potent Spellcasting or Primal Strike. */
  elementalFury?: ElementalFury;
  /** Circle of the Land level 3: the land whose spells are prepared. */
  landType?: LandType;
  /** Sorcerer level 2: the Metamagic options known. */
  metamagic?: MetamagicId[];
  /** Draconic Sorcery level 6: the damage type of Elemental Affinity. */
  elementalAffinity?: ElementalAffinity;
  /** Warlock: the Eldritch Invocations known. */
  invocations?: InvocationChoice[];
  /** Warlock level 11, Mystic Arcanum: one level 6 Warlock spell. */
  mysticArcanum?: string;
  /** Warlock levels 13, 15 and 17, Mystic Arcanum: one Warlock spell of level 7, then one of level 8, then one of level 9, in that order. */
  mysticArcana?: string[];
  /** Fiend Patron level 10: the damage type Fiendish Resilience resists. */
  fiendishResilience?: DamageType;
  /** Boon of Energy Resistance: the two damage types chosen anew after a Long Rest, in place of those taken with the feat. */
  energyResistances?: EnergyResistanceType[];
  /** Wizard level 18, Spell Mastery: a level 1 spell and a level 2 spell of the spellbook that take an action, in that order. */
  spellMastery?: string[];
  /** Wizard level 20, Signature Spells: two level 3 spells of the spellbook. */
  signatureSpells?: string[];
  /** One feat for each class level that grants one, in the order they were taken. */
  feats?: LevelFeat[];
  /** Class cantrips. */
  cantrips?: string[];
  /** Wizard: level 1+ spells in the spellbook. */
  spellbook?: string[];
  /**
   * Wizard: level 1+ spells copied into the spellbook from Spell Scrolls, on
   * top of those its levels wrote there (`spellbook`). Nobody chooses these
   * at creation or on a level-up: `copyScroll` adds them.
   */
  copiedSpells?: string[];
  /** Level 1+ spells prepared from the class list (Cleric) or the spellbook (Wizard). */
  preparedSpells?: string[];
  /** Choices for the background's Origin feat; required when the feat needs any. */
  backgroundFeat?: FeatChoice;
  /** Human: the extra Origin feat. */
  humanFeat?: FeatChoice;
  /**
   * Tool proficiencies the class lets the player pick: three Musical
   * Instruments for a Bard, one kind of Artisan's Tools or one Musical
   * Instrument for a Monk. Starting equipment "a" holds the first one.
   */
  classTools?: string[];
  /**
   * The tool picked for a background that has a choice: one kind of Artisan's
   * Tools, a Musical Instrument or a Gaming Set. The background's equipment
   * holds it. The first on the list when left out.
   */
  backgroundTool?: string;
  /** Class starting equipment option; "a" when left out. */
  kit?: 'a' | 'b' | 'c';
  /** Background equipment or its 50 GP; "kit" when left out. */
  backgroundKit?: 'kit' | 'gold';
  /** Free text for the GM: who the character is. */
  backstory?: string;
}

export interface BuildIssue {
  /** The build field the issue is about. */
  field: keyof CharacterBuild;
  /** For a choice of a class the character took up after its first: that class. */
  classId?: ClassId;
  code: string;
  message: string;
}

export class BuildError extends Error {
  constructor(readonly issues: BuildIssue[]) {
    super(`Invalid character: ${issues.map((issue) => issue.message).join('; ')}`);
    this.name = 'BuildError';
  }
}

/* ------------------------------------------------------------------ */
/* Sheet: everything that follows from a build                          */
/* ------------------------------------------------------------------ */

export interface KnownSpell {
  index: string;
  name: string;
  level: number;
  /** Ability used for this spell's attack rolls and save DC. */
  ability: Ability;
  source: 'class' | 'subclass' | 'species' | 'feat' | 'item';
  /** For a character of several classes: the class a spell of a class or a subclass belongs to. */
  of?: ClassId;
  /** Magic school index: "evocation". */
  school: string;
  castingTime: 'action' | 'bonus' | 'reaction' | 'minutes';
  concentration: boolean;
  ritual: boolean;
  /** The spell lasts ten minutes or more (see `lastsLong`). */
  lasts?: true;
  /** The d20 rolls the spell asks for: a spell attack roll, saving throws of its targets. */
  rolls?: Array<'attack' | 'save'>;
  /**
   * What its Material components cost a character who casts it as a spell of
   * its own. A spell from an item, a monster's innate spell and Divine
   * Intervention ask for no components and have none here.
   */
  components?: SpellCost;
  /** Its range is Self: nobody else is a target of it. */
  self?: true;
  /** A higher spell slot adds nothing to it. */
  flat?: true;
  /** The spell deals damage (see `dealsDamage`): Sanctuary keeps it from the creature it wards. */
  harms?: true;
  /** It has no Verbal component, or comes from an item: it can be cast where nothing sounds (Silence). */
  unspoken?: true;
  /** The components a feature of the character casts it without, out of "VSM"; see `waivedComponents`. */
  waives?: string;
  /** Resource that allows one casting without a spell slot. */
  freeCast?: string;
  /** A second way to cast it without a slot, from another source: spent before `freeCast` (Magic Initiate's Shield of Faith next to War God's Blessing). */
  spareCast?: string;
  /** The casting `freeCast` pays for needs no Concentration and lasts a minute (War God's Blessing). */
  freeUnbound?: boolean;
  /**
   * The spell can be cast without a slot as often as the character likes, on
   * anyone or only on itself (Warlock invocations). Send `free: true`.
   */
  atWill?: 'self' | 'any';
  /**
   * The character has the spell only as a Ritual: ten minutes longer, no slot,
   * at the spell's own level and never in a fight (Ritual Adept for a spellbook
   * spell that is not prepared, Pact of the Tome, Animal Speaker).
   */
  ritualOnly?: true;
  /**
   * A save DC or a spell attack bonus that is not the caster's own: the one
   * the magic item it is cast from has. `mod`: the spellcasting ability
   * modifier of the one who cast a spell into the item.
   */
  fixed?: { dc?: number; attack?: number; mod?: number };
  /** The range in feet, where the magic item it is cast from has one of its own. */
  range?: number;
}

/**
 * A spell a magic item casts for the character. It is paid with the item's
 * charges or its castings for the day, never with a spell slot; the `cast`
 * command names the item in `from`.
 */
export interface GearSpell extends KnownSpell {
  /** The bag key of the item. */
  from: string;
  /** What the item is called. */
  item: string;
  /** The resource that counts what the item has left; a casting without one is free. */
  pool?: string;
  /** What one casting at `castLevel` takes from `pool`. */
  cost: number;
  /** The level the item casts the spell at, and how many levels higher more charges take it, one each. */
  castLevel: number;
  higher: number;
  /** The charges over the first only add to what the spell does: it stays at `castLevel`. */
  sameLevel?: true;
  /** It works on the bearer alone. */
  self?: true;
  /** It was cast into the item and waits there: casting it takes it out. */
  stored?: true;
  /**
   * It is read from a Spell Scroll: casting it takes one of the `count`
   * scrolls of the bag entry. `check`: the spell is above what the reader
   * casts, so an ability check against this DC comes first, with `skill`
   * where the reader is no spellcaster (a Thief with Use Magic Device); a
   * failure loses the scroll with nothing cast.
   */
  scroll?: { count: number; check?: number; skill?: Skill };
}

/** A spell that waits in a magic item, as the one the item works for casts it: at the level of the slot that put it there, with the numbers of its first caster. */
export function storedSpell(known: KnownSpell, kept: StoredSpell, from: string, item: string): GearSpell {
  const { index, name, level, school, castingTime, concentration, ritual, lasts, rolls } = known;
  return {
    index,
    name,
    level,
    ability: kept.ability,
    source: 'item',
    school,
    castingTime,
    concentration,
    ritual,
    ...(lasts ? { lasts } : {}),
    ...(rolls ? { rolls } : {}),
    fixed: { dc: kept.dc, attack: kept.attack, mod: kept.mod },
    from,
    item,
    cost: 0,
    castLevel: kept.level,
    higher: 0,
    stored: true,
  };
}

export interface SpellcastingSheet {
  ability: Ability;
  saveDc: number;
  attackBonus: number;
  /** Slots by spell level; index 0 is level 1. */
  slotsMax: number[];
  cantripsKnown: number;
  preparedCount: number;
  /**
   * A Warlock that casts with another class too: which of `slotsMax` are Pact
   * Magic. They are the first ones spent at their level, so a Short Rest
   * brings back as many of those spent there.
   */
  pact?: { level: number; slots: number };
}

export interface CharacterSheet {
  name: string;
  /** The class the character started in, as `className`, `subclassId` and `hitDie` are. */
  classId: ClassId;
  className: string;
  /** Every class of a character that has more than one, its first among them. Ask `levelIn`, `hasSubclass` and `sheetClasses`. */
  classes?: SheetClass[];
  /** Set from level 3. */
  subclassId?: string;
  subclassName?: string;
  level: number;
  speciesId: SpeciesId;
  lineage?: string;
  size: Size;
  backgroundId: BackgroundId;
  abilities: AbilityScores;
  abilityModifiers: AbilityScores;
  proficiencyBonus: number;
  savingThrowProficiencies: Ability[];
  savingThrows: AbilityScores;
  skillProficiencies: Skill[];
  skillExpertise: Skill[];
  /** Total modifier of each skill check. */
  skills: Record<Skill, number>;
  passivePerception: number;
  armorTraining: ArmorTraining[];
  weaponTraining: WeaponTraining[];
  tools: string[];
  /** What the character speaks and understands: Common, its two languages, and the secret tongue of its class. */
  languages: string[];
  features: FeatureId[];
  /** Origin and General feats; the Ability Score Improvement is already in the scores and not listed. */
  feats: FeatId[];
  /** The ability each General feat raised; some feats use it for a save DC or as a spellcasting ability. */
  featAbilities: Partial<Record<FeatId, Ability>>;
  /** Elemental Adept: damage types whose Resistance the character's spells ignore. */
  elementalAdept: DamageType[];
  /** Boon of Energy Resistance: the damage types it gives Resistance to, which Energy Redirection answers. */
  energyResistances?: DamageType[];
  traits: SpeciesTrait[];
  fightingStyles: FightingStyle[];
  weaponMasteries: string[];
  divineOrder?: DivineOrder;
  blessedStrikes?: BlessedStrikes;
  /** Attacks made with one Attack action: 1, 2 with Extra Attack, 3 with Two Extra Attacks. */
  attacksPerAction: number;
  hitDie: number;
  hpMax: number;
  speed: number;
  darkvision: number;
  initiativeBonus: number;
  resistances: DamageType[];
  /** Damage the character takes twice of (a cursed magic item). */
  vulnerabilities?: DamageType[];
  /** Damage the character takes none of (a magic item). */
  immunities?: DamageType[];
  /** A Swim Speed (a magic item): water does not slow the character. */
  swims?: true;
  /** Weapons the character is proficient with one by one, beside its training (a magic item): "longbow". */
  weaponProficiencies?: string[];
  conditionSaveAdvantage: ConditionId[];
  abilitySaveAdvantage: Ability[];
  sneakAttackDice: number;
  /** Damage Rage adds to Strength-based attacks; 0 for other classes. */
  rageDamage: number;
  /** Sides of the Monk's Martial Arts die; 0 for other classes. */
  martialArtsDie: number;
  /** Feet of Speed the Monk gains without armor or a shield. */
  unarmoredMovement: number;
  huntersPrey?: HuntersPrey;
  /** Beast Master: the Primal Companion at the Ranger's side. It can be changed after a Long Rest. */
  companion?: CompanionId;
  defensiveTactics?: DefensiveTactics;
  /** Sides of the Bardic Inspiration die; 0 for other classes. */
  inspirationDie: number;
  /** Battle Master: the maneuvers known, and the sides of a Superiority Die (0 without them). */
  maneuvers: ManeuverId[];
  superiorityDie: number;
  /** Soulknife: the sides of a Psionic Energy Die. */
  psionicDie?: number;
  primalOrder?: PrimalOrder;
  elementalFury?: ElementalFury;
  landType?: LandType;
  /** Druid: Beast forms known for Wild Shape, as monster indexes. */
  wildShapeForms: string[];
  /** Sorcerer: Metamagic options known. */
  metamagic: MetamagicId[];
  elementalAffinity?: ElementalAffinity;
  /** Warlock: Eldritch Invocations known. */
  invocations: InvocationChoice[];
  /** Pact of the Blade: the bonded weapon, which attacks with Charisma. */
  pactWeapon?: string;
  /** Attacks one Attack action makes with the pact weapon (Thirsting Blade, Devouring Blade); 0 without them. */
  pactAttacks: number;
  /** Conditions the character cannot get (Nature's Ward). */
  conditionImmunities: ConditionId[];
  spellcasting?: SpellcastingSheet;
  /** Cantrips, prepared spells and spells from species and feats. */
  spells: KnownSpell[];
  /** Wizard: every level 1+ spell in the spellbook. */
  spellbook: string[];
  /** Uses of each limited feature at full rest. */
  resourcesMax: Record<string, number>;
  /** The most charges and castings a day of the magic items in the bag, by the resource that counts them. Dawn brings them back, not a rest as such. */
  gearUses?: Record<string, number>;
  /** The spells the character's magic items cast for it. */
  gearSpells?: GearSpell[];
  /** What else the character's magic items do when it uses them. */
  gearPowers?: GearPower[];
  /** The items in the bag that hold spells cast into them, by the key of the bag entry. */
  gearStores?: Record<string, SpellStore>;
}

/** How each resource comes back on a Short Rest. Everything returns on a Long Rest. */
export const SHORT_REST_RECOVERY: Readonly<Record<string, number | 'all'>> = {
  'improve-fate': 'all',
  'second-wind': 1,
  'action-surge': 'all',
  'channel-divinity': 1,
  'adrenaline-rush': 'all',
  rage: 1,
  'relentless-rage': 'all',
  focus: 'all',
  'wild-shape': 1,
  'war-priest': 'all',
  'superiority-dice': 'all',
  'clairvoyant-combatant': 'all',
  'illusory-self': 'all',
  'psionic-dice': 1,
  'telekinetic-movement': 'all',
  'psi-powered-leap': 'all',
  'guarded-mind': 'all',
  'unbreakable-majesty': 'all',
  'stroke-of-luck': 'all',
  'signature-spell-1': 'all',
  'signature-spell-2': 'all',
};

/** Resources a feature of a higher level brings back on a Short Rest as well: [feature, resource]. */
const SHORT_REST_UPGRADES: ReadonlyArray<readonly [FeatureId, string]> = [
  ['font-of-inspiration', 'bardic-inspiration'],
  ['improved-warding-flare', 'warding-flare'],
];

/** How many classes of the character give it Channel Divinity. Their uses are one pool here, as many as both have. */
const channelers = (sheet: CharacterSheet): number => sheetClasses(sheet).filter((part) => (part.classId === 'cleric' && part.level >= 2) || (part.classId === 'paladin' && part.level >= 3)).length;

/** What comes back on a Short Rest for this character. */
export function shortRestRecovery(sheet: CharacterSheet): Readonly<Record<string, number | 'all'>> {
  const upgrades: Array<readonly [string, number | 'all']> = SHORT_REST_UPGRADES.filter(([feature]) => sheet.features.includes(feature)).map(([, id]) => [id, 'all'] as const);
  // A Cleric and Paladin has the Channel Divinity of both, and each brings a use back.
  const channels = channelers(sheet);
  if (channels > 1) upgrades.push(['channel-divinity', channels]);
  return upgrades.length > 0 ? { ...SHORT_REST_RECOVERY, ...Object.fromEntries(upgrades) } : SHORT_REST_RECOVERY;
}

/** Build choices a rest lets a character make again: the land of a Circle of the Land Druid, a Fiend Warlock's Fiendish Resilience. */
export const REST_CHOICES = ['landType', 'fiendishResilience', 'companion', 'weaponMasteries', 'energyResistances', 'spellMastery'] as const;
export type RestChoice = (typeof REST_CHOICES)[number];

/** How many times Relentless Rage can be tried between rests; each use raises its DC by 5. */
export const RELENTLESS_RAGE_USES = 5;

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);
const unique = <T>(values: readonly T[]): T[] => [...new Set(values)];
const hasDuplicates = (values: readonly unknown[]): boolean => new Set(values).size !== values.length;

const clampLevel = (level: number): number => Math.max(1, Math.min(MAX_LEVEL, Math.trunc(level) || 1));

/** The feats from class levels the character has reached; extra entries are ignored. */
function levelFeats(build: CharacterBuild): LevelFeat[] {
  if (!isClassId(build.classId)) return [];
  return classesOf(build).flatMap((part) => (part.feats ?? []).slice(0, featSlots(part.classId, clampLevel(part.level))));
}

/** Ability score increases a feat gives. */
function featIncreases(feat: LevelFeat): Partial<Record<Ability, number>> {
  if (feat.id === 'ability-score-improvement') return feat.increases ?? {};
  return isGeneralFeat(feat) && ABILITIES.includes(feat.ability) ? { [feat.ability]: 1 } : {};
}

/** Whether these are damage types a Boon of Energy Resistance can take: two of its list, and not one twice. */
const energyTypesFit = (types: readonly string[]): boolean =>
  types.length === ENERGY_RESISTANCES && new Set(types).size === types.length && types.every((type) => (ENERGY_RESISTANCE_TYPES as readonly string[]).includes(type));
const ENERGY_TYPES_ASKED = `Boon of Energy Resistance: choose ${ENERGY_RESISTANCES} different types of ${ENERGY_RESISTANCE_TYPES.join(', ')}`;

/** The General feats among the feats of the class levels, with their choices. */
function generalFeats(build: CharacterBuild): GeneralFeatChoice[] {
  return levelFeats(build).filter(isGeneralFeat);
}

/** The level 20 features that raise two ability scores by 4, and how high they can take them. */
const CAPSTONE_SCORES: ReadonlyArray<readonly [FeatureId, readonly Ability[]]> = [
  ['primal-champion', ['str', 'con']],
  ['body-and-mind', ['dex', 'wis']],
];
const CAPSTONE_SCORE_MAX = 25;

/** Boon of Fortitude: Hit Points on top of the maximum. Boon of Speed: feet on top of the Speed. Boon of Recovery: the d10s of Recover Vitality. */
const FORTIFIED_HEALTH = 40;
const QUICKNESS_FEET = 30;
export const VITALITY_DICE = 10;

function finalAbilities(build: CharacterBuild): AbilityScores {
  const scores = { ...build.baseAbilities };
  for (const ability of ABILITIES) {
    const base = Number.isInteger(scores[ability]) ? scores[ability] : 10;
    const bonus = build.backgroundIncreases?.[ability] ?? 0;
    scores[ability] = Math.max(1, Math.min(FEAT_SCORE_MAX, base + (Number.isInteger(bonus) ? bonus : 0)));
  }
  for (const feat of levelFeats(build)) {
    // An Epic Boon takes a score past 20.
    const most = featScoreMax(feat);
    for (const ability of ABILITIES) {
      const bonus = featIncreases(feat)[ability] ?? 0;
      if (Number.isInteger(bonus)) scores[ability] = Math.max(1, Math.min(most, scores[ability] + bonus));
    }
  }
  // Primal Champion and Body and Mind: four more in two scores, past 20 and up to 25.
  const features = classesOf(build).flatMap((part) => featuresAtLevel(part.classId, clampLevel(part.level)));
  for (const [feature, raised] of CAPSTONE_SCORES) {
    if (features.includes(feature)) for (const ability of raised) scores[ability] = Math.min(CAPSTONE_SCORE_MAX, scores[ability] + 4);
  }
  return scores;
}

const isOriginFeat = (feat: LevelFeat): feat is FeatChoice => (ORIGIN_FEATS as readonly string[]).includes(feat.id);

/** Origin feats from the background and the species. */
function originFeats(build: CharacterBuild): FeatChoice[] {
  const background = BACKGROUNDS[build.backgroundId];
  const fromBackground: FeatChoice | undefined =
    build.backgroundFeat?.id === background.feat
      ? build.backgroundFeat
      : isPlainOriginFeat(background.feat)
        ? { id: background.feat }
        : undefined;
  const fromSpecies = SPECIES[build.speciesId].extraOriginFeat ? build.humanFeat : undefined;
  return [fromBackground, fromSpecies].filter((feat): feat is FeatChoice => feat !== undefined);
}

/** The invocations a Warlock of this level knows; extra entries are ignored. */
function knownInvocations(build: CharacterBuild): InvocationChoice[] {
  const warlock = classesOf(build).find((part) => part.classId === 'warlock');
  if (!warlock) return [];
  const count = classLevel('warlock', clampLevel(warlock.level)).invocations ?? 0;
  return (warlock.invocations ?? []).filter((entry) => entry && Object.hasOwn(INVOCATIONS, entry.id)).slice(0, count);
}

/** Origin feats from Lessons of the First Ones. */
function invocationFeats(build: CharacterBuild): FeatChoice[] {
  return knownInvocations(build).flatMap((entry) => (entry.id === 'lessons-of-the-first-ones' && entry.feat ? [entry.feat] : []));
}

/** Every feat with choices of its own: the Origin feats, then those taken at class levels and with invocations. */
function featChoices(build: CharacterBuild): FeatChoice[] {
  return [...originFeats(build), ...levelFeats(build).filter(isOriginFeat), ...invocationFeats(build)];
}

/** Invocation spells the Warlock casts on itself only. */
const SELF_INVOCATIONS: readonly InvocationId[] = ['armor-of-shadows', 'ascendant-step', 'fiendish-vigor', 'one-with-shadows', 'otherworldly-leap'];

/** Class lists Magical Discoveries and Pact of the Tome can draw from. */
const DISCOVERY_LISTS: readonly string[] = ['cleric', 'druid', 'wizard'];

/** What the character's features let the player add to `bonusSkills` or `bonusTools`, if anything. */
function bonusChoice<T>(table: Partial<Record<FeatureId, { choose: number; from: readonly T[] }>>, features: readonly FeatureId[]): { feature: FeatureId; choose: number; from: readonly T[] } | undefined {
  const feature = features.find((id) => table[id] !== undefined);
  return feature ? { feature, ...table[feature]! } : undefined;
}

function proficientSkills(build: CharacterBuild): Skill[] {
  const feats = featChoices(build);
  return unique([
    ...BACKGROUNDS[build.backgroundId].skills,
    ...(build.classSkills ?? []),
    ...(build.speciesSkill && SPECIES[build.speciesId].skillChoice ? [build.speciesSkill] : []),
    ...classesOf(build).flatMap((part, at) => [
      ...(at > 0 ? (part.classSkills ?? []).slice(0, MULTICLASSING[part.classId].skills?.choose ?? 0) : []),
      ...(part.primalSkill && part.classId === 'barbarian' && clampLevel(part.level) >= 3 ? [part.primalSkill] : []),
      ...(part.bonusSkills ?? []).slice(0, bonusChoice(SKILL_FEATURES, featuresAtLevel(part.classId, clampLevel(part.level), part.subclassId))?.choose ?? 0),
    ]),
    ...feats.flatMap((feat) => (feat.id === 'skilled' ? (feat.skills ?? []) : [])),
    ...generalFeats(build).flatMap((feat) => (feat.id === 'skill-expert' ? [feat.skill] : [])),
    // Boon of Skill, All-Around Adept: every skill.
    ...(generalFeats(build).some((feat) => feat.id === 'boon-of-skill') ? SKILLS : []),
  ]).filter((skill) => (SKILLS as readonly string[]).includes(skill));
}

/** Highest spell level a class has slots for at a level; 0 for non-casters. */
/** The level of the spell a Warlock picks as its Mystic Arcanum at level 11: above what its slots reach. */
export const MYSTIC_ARCANUM_LEVEL = 6;
/**
 * Overchannel: how often an Evoker can use it between Long Rests. The resource
 * counts down from here: the first use is safe, and each one after it burns
 * the Wizard with one d12 more for each level of the slot (2d12, 3d12, ...).
 */
export const OVERCHANNEL_USES = 5;
/** The levels of the spells a Warlock of this level has picked as further arcana: level 7 at Warlock level 13, 8 at 15, 9 at 17. */
/** Spell Mastery: the levels of the two spells, in the order they are chosen. */
export const MASTERED_LEVELS: readonly number[] = [1, 2];
/** Signature Spells: how many, and their level. */
export const SIGNATURE_SPELLS = 2;
export const SIGNATURE_LEVEL = 3;
export const mysticArcanaLevels = (level: number): number[] => [7, 8, 9].filter((spell) => level >= 2 * spell - 1);

export function maxSpellLevel(classId: ClassId, level: number, subclassId?: string): number {
  const slots = castingAt(classId, level, subclassId)?.spellSlots ?? [];
  let highest = 0;
  slots.forEach((count, index) => {
    if (count > 0) highest = index + 1;
  });
  return highest;
}

/** Features that give spells cast only as Rituals, and the ability that casts them. */
const RITUAL_FEATURES: Partial<Record<FeatureId, { ability: Ability; spells: readonly string[] }>> = {
  'animal-speaker': { ability: 'wis', spells: ['beast-sense', 'speak-with-animals'] },
  'nature-speaker': { ability: 'wis', spells: ['commune-with-nature'] },
};

/** Wizard levels at which Evocation Savant adds spells to the spellbook, and how many. */
const SAVANT_GAINS: ReadonlyArray<readonly [number, number]> = [
  [3, 2],
  [5, 1],
  [7, 1],
  [9, 1],
  [11, 1],
];

/** Spells a Savant feature (Evocation, Abjuration...) has added between two Wizard levels, both included. */
export function savantSpells(from: number, to: number): number {
  return sum(SAVANT_GAINS.filter(([at]) => at >= from && at <= to).map(([, count]) => count));
}

/** Level 1+ spells that entered a Wizard's spellbook between two levels, both included. */
function spellbookGains(from: number, to: number, withSavant: boolean): number {
  const fromLevels = (from <= 1 ? WIZARD_SPELLBOOK_START : 0) + WIZARD_SPELLBOOK_PER_LEVEL * (to - Math.max(from, 2) + 1);
  return Math.max(0, fromLevels) + (withSavant ? savantSpells(from, to) : 0);
}

/** How many level 1+ spells a Wizard's spellbook holds at a level, Evocation Savant included. */
export function spellbookSize(level: number, withSavant = true): number {
  return spellbookGains(1, level, withSavant);
}

/**
 * Derives the sheet from a build. It is tolerant of unfinished builds, so the
 * creation screen can show the sheet filling in while the player is choosing;
 * `validateBuild` says what is still missing or wrong.
 */
/** A spell of the rule data as a character has it: what the data says of it, with the ability it is cast with. */
function spellAs(index: string, ability: Ability, source: KnownSpell['source'], content: Content): KnownSpell {
  const info = content.spell(index);
  const rolls = [...(info?.attack ? (['attack'] as const) : []), ...(info?.save ? (['save'] as const) : [])];
  // A magic item casts its spells without components.
  const components = source === 'item' ? undefined : componentCost(info?.material);
  return {
    index,
    name: info?.name ?? index,
    level: info?.level ?? 0,
    ability,
    source,
    school: info?.school ?? '',
    castingTime: info?.castingTime ?? 'action',
    concentration: info?.concentration ?? false,
    ritual: info?.ritual ?? false,
    ...(lastsLong(info?.duration) ? { lasts: true as const } : {}),
    ...(rolls.length > 0 ? { rolls } : {}),
    ...(components ? { components } : {}),
    ...(info?.range === 'Self' ? { self: true as const } : {}),
    ...(info?.description !== undefined && info.level > 0 && !info.higherLevel && !/higher/i.test(info.description) ? { flat: true as const } : {}),
    ...(dealsDamage(info) ? { harms: true as const } : {}),
    ...(source === 'item' || (info?.components && !info.components.includes('V')) ? { unspoken: true as const } : {}),
  };
}

/**
 * The components a feature lets its owner cast a spell without: Shadow Arts and
 * Telekinetic Master need none at all, the Mage Hand of the Telekinetic feat no
 * words and no gestures, nor do the Warlock enchantments and illusions of
 * Psychic Spells, and an Illusionist's illusions need no words.
 */
function waivedComponents(spell: KnownSpell, features: readonly FeatureId[], telekinetic: boolean, illusionist: boolean): string {
  if (spell.source === 'subclass' && spell.index === 'darkness' && features.includes('shadow-arts') && spell.freeCast === 'focus') return 'VSM';
  if (spell.source === 'subclass' && spell.freeCast === 'telekinetic-master') return 'VSM';
  if (telekinetic && spell.index === 'mage-hand') return 'VS';
  const ofWarlock = (spell.source === 'class' || spell.source === 'subclass') && (spell.of ?? 'warlock') === 'warlock';
  if (features.includes('psychic-spells') && ofWarlock && /^(enchantment|illusion)$/i.test(spell.school)) return 'VS';
  return illusionist && /^illusion$/i.test(spell.school) ? 'V' : '';
}

/**
 * How a build reads Spell Scrolls, if it can, one entry for each way: the spell list a scroll has to
 * be on, the ability it is read with, and the highest spell level it reads
 * without a check. A Thief with Use Magic Device reads any scroll with
 * Intelligence: a cantrip or a level 1 spell reliably, anything higher with
 * an Intelligence (Arcana) check.
 */
function scrollReaders(build: CharacterBuild, features: readonly FeatureId[]): ScrollReader[] {
  const casters = classesOf(build).flatMap((part): ScrollReader[] => {
    const casting = castingAt(part.classId, clampLevel(part.level), part.subclassId);
    return casting ? [{ list: casting.list, ability: casting.ability, top: maxSpellLevel(part.classId, part.level, part.subclassId) }] : [];
  });
  if (!features.includes('use-magic-device')) return casters;
  const thief: ScrollReader = { any: true, ability: 'int', top: Math.max(1, ...casters.map((caster) => caster.top)), skill: 'arcana' };
  // A Thief reads every scroll as one; what another of its classes reads, it reads as that class.
  return build.classes?.length ? [...casters, thief] : [thief];
}

interface ScrollReader {
  list?: ClassId;
  any?: true;
  ability: Ability;
  top: number;
  skill?: Skill;
}

/** Every level 1+ spell in a Wizard's spellbook: what its levels wrote there, and what it copied in from scrolls. */
export const spellbookOf = (build: CharacterBuild): string[] => {
  const wizard = classesOf(build).find((part) => part.classId === 'wizard');
  return wizard ? [...(wizard.spellbook ?? []), ...(wizard.copiedSpells ?? [])] : [];
};

/** Fast Movement (Barbarian) and Roving (Ranger): 10 feet each, in no armor heavier than Medium. */
export const quickFeet = (features: readonly FeatureId[]): number => (['fast-movement', 'roving'] as const).filter((feature) => features.includes(feature)).length * 10;

/**
 * The sheet a build makes. `gear`: what reaches the character from outside
 * and changes the sheet itself (an ability score, a Resistance); `sheetOf`
 * passes what the character's magic items give.
 */
export function deriveSheet(build: CharacterBuild, content: Content, gear: Modifiers = {}, lent: Partial<Lent> = {}): CharacterSheet {
  const parts = classesOf(build).map((own) => {
    const level = clampLevel(own.level);
    return {
      own,
      level,
      cls: CLASSES[own.classId],
      row: classLevel(own.classId, level),
      subclass: level >= SUBCLASS_LEVEL ? subclassOf(own.classId, own.subclassId) : undefined,
      features: featuresAtLevel(own.classId, level, own.subclassId),
      casting: castingAt(own.classId, level, own.subclassId),
    };
  });
  const first = parts[0]!;
  const several = parts.length > 1;
  const { cls, subclass } = first;
  const species = SPECIES[build.speciesId];
  const lineage = findLineage(build.speciesId, build.lineage);
  const level = clampLevel(build.level);
  const abilities = changedScores(finalAbilities(build), gear.scores);
  const mods = Object.fromEntries(ABILITIES.map((a) => [a, abilityModifier(abilities[a])])) as AbilityScores;
  const pb = proficiencyBonus(level);
  const features = several ? unique(parts.flatMap((part) => part.features)) : first.features;
  /** The class that gives a feature: its table row, its level and the choices made for it. */
  const via = (feature: FeatureId) => parts.find((part) => part.features.includes(feature)) ?? first;
  /** The class a choice was made for, or the first one. */
  const partIn = (classId: ClassId) => parts.find((part) => part.own.classId === classId);
  const feats = featChoices(build);
  const featIds = unique<FeatId>([
    ...originFeats(build).map((feat) => feat.id),
    ...levelFeats(build).flatMap((feat) => (feat.id === 'ability-score-improvement' ? [] : [feat.id])),
    ...invocationFeats(build).map((feat) => feat.id),
  ]);
  const grown = Object.entries(species.later ?? {}).flatMap(([from, gained]) => (level >= Number(from) ? (gained ?? []) : []));
  const traits = unique([...species.traits, ...(lineage?.traits ?? []), ...grown]);
  const general = generalFeats(build);

  // Implements of Mercy: Insight and Medicine come with the subclass.
  const skillProficiencies = unique([...proficientSkills(build), ...(features.includes('implements-of-mercy') ? (['insight', 'medicine'] as const) : [])]);
  const skillExpertise = unique([
    ...parts.flatMap(({ own, level: reached }) => (own.expertise ?? []).slice(0, expertiseCount(own.classId, reached))),
    ...(features.includes('scholar') && via('scholar').own.scholarSkill ? [via('scholar').own.scholarSkill!] : []),
    ...general.flatMap((feat) => (feat.id === 'skill-expert' || feat.id === 'boon-of-skill' ? [feat.expertise] : [])),
  ]).filter((skill) => skillProficiencies.includes(skill));

  const divineOrder = partIn('cleric')?.own.divineOrder;
  const primalOrder = partIn('druid')?.own.primalOrder;
  const invocations = knownInvocations(build);
  const skills = {} as Record<Skill, number>;
  for (const skill of SKILLS) {
    let bonus = mods[SKILL_ABILITY[skill]];
    if (skillProficiencies.includes(skill)) bonus += skillExpertise.includes(skill) ? pb * 2 : pb;
    // Jack of All Trades: half the Proficiency Bonus on checks with skills the Bard is not proficient in.
    else if (features.includes('jack-of-all-trades')) bonus += Math.floor(pb / 2);
    // Magician: Wisdom modifier (minimum +1) on Intelligence (Arcana or Nature) checks.
    if (primalOrder === 'magician' && (skill === 'arcana' || skill === 'nature')) bonus += Math.max(1, mods.wis);
    // Thaumaturge: Wisdom modifier (minimum +1) on Intelligence (Arcana or Religion) checks.
    if (divineOrder === 'thaumaturge' && (skill === 'arcana' || skill === 'religion')) bonus += Math.max(1, mods.wis);
    // Otherworldly Glamour: Wisdom modifier (minimum +1) on every Charisma check.
    if (features.includes('otherworldly-glamour') && SKILL_ABILITY[skill] === 'cha') bonus += Math.max(1, mods.wis);
    skills[skill] = bonus;
  }

  // Iron Mind: Wisdom saving throws on top of the class's own two.
  // Slippery Mind: Wisdom and Charisma. Disciplined Survivor: every saving throw.
  // Resilient: the saving throw of the ability the feat raised.
  const savingThrowProficiencies: Ability[] = unique([
    ...cls.savingThrows,
    ...(features.includes('iron-mind') ? (['wis'] as const) : []),
    ...(features.includes('slippery-mind') ? (['wis', 'cha'] as const) : []),
    ...(features.includes('disciplined-survivor') ? ABILITIES : []),
    ...general.flatMap((feat) => (feat.id === 'resilient' ? [feat.ability] : [])),
  ]);
  const savingThrows = {} as AbilityScores;
  for (const ability of ABILITIES) {
    savingThrows[ability] = mods[ability] + (savingThrowProficiencies.includes(ability) ? pb : 0);
  }

  // A class taken up later gives only some of its training.
  const armorTraining: ArmorTraining[] = parts.flatMap((part, at) => [...(at === 0 ? part.cls : { armorTraining: MULTICLASSING[part.own.classId].armor }).armorTraining, ...(part.subclass?.training?.armor ?? [])]);
  const weaponTraining: WeaponTraining[] = parts.flatMap((part, at) => [...(at === 0 ? part.cls : { weaponTraining: MULTICLASSING[part.own.classId].weapons }).weaponTraining, ...(part.subclass?.training?.weapons ?? [])]);
  if (divineOrder === 'protector') {
    armorTraining.push('heavy');
    weaponTraining.push('martial');
  }
  if (primalOrder === 'warden') {
    armorTraining.push('medium');
    weaponTraining.push('martial');
  }

  let hpMax = Math.max(1, cls.hitDie + mods.con);
  parts.forEach((part, at) => {
    hpMax += (at === 0 ? part.level - 1 : part.level) * Math.max(1, part.cls.hitDie / 2 + 1 + mods.con);
  });
  if (traits.includes('dwarven-toughness')) hpMax += level;
  // Draconic Resilience: 3 Hit Points at Sorcerer level 3 and 1 more with every level after.
  if (features.includes('draconic-resilience')) hpMax += via('draconic-resilience').level;
  // Tough: 2 Hit Points for every level.
  if (featIds.includes('tough')) hpMax += 2 * level;
  // Boon of Fortitude, Fortified Health.
  if (featIds.includes('boon-of-fortitude')) hpMax += FORTIFIED_HEALTH;

  const spells: KnownSpell[] = [];
  /** For a character of several classes: the class the spells being added belong to. */
  let owner: ClassId | undefined;
  const addSpell = (
    index: string,
    ability: Ability,
    source: KnownSpell['source'],
    freeCast?: string,
    extra: { atWill?: 'self' | 'any'; ritualOnly?: true } = {},
  ) => {
    const known = spells.find((spell) => spell.index === index);
    if (known) {
      // A spell the character already has gains the ways to cast it without a slot.
      if (freeCast && !known.freeCast) known.freeCast = freeCast;
      else if (freeCast && freeCast !== known.freeCast && !known.spareCast) known.spareCast = freeCast;
      if (extra.atWill && !known.atWill) known.atWill = extra.atWill;
      // A spell two of its classes prepare is cast as the one that casts it better.
      if (owner && known.of && mods[ability] > mods[known.ability]) Object.assign(known, { ability, source, of: owner });
      return;
    }
    spells.push({
      ...spellAs(index, ability, source, content),
      ...(owner ? { of: owner } : {}),
      ...(extra.ritualOnly ? { castingTime: 'minutes' as const } : {}),
      ...(freeCast ? { freeCast } : {}),
      ...(extra.atWill ? { atWill: extra.atWill } : {}),
      ...(extra.ritualOnly ? { ritualOnly: true as const } : {}),
    });
  };
  /** A spell the character casts only as a Ritual. One the character has some other way stays as it is. */
  const addRitual = (index: string, ability: Ability, source: KnownSpell['source']) => addSpell(index, ability, source, undefined, { ritualOnly: true });

  // A casting a later feature of the subclass pays for waits for that feature: Summon Fey comes at level 9, Fey Reinforcements at 11.
  const freeCastOf = (source: string | undefined): string | undefined => (source !== undefined && (FEATURE_IDS as readonly string[]).includes(source) && !features.includes(source as FeatureId) ? undefined : source);
  const castings: Array<{ classId: ClassId } & NonNullable<SheetClass['spellcasting']>> = [];
  for (const part of parts) {
    const { own, casting } = part;
    owner = several ? own.classId : undefined;
    // A subclass of a class without magic still casts its own few spells: a Monk's Minor Illusion.
    const subclassAbility = casting?.ability ?? part.subclass?.spellAbility;
    if (subclassAbility) {
      // Some come with castings of their own: Steps of the Fey for Misty Step, Phantasmal Creatures for its two summons.
      for (const index of subclassSpells(own.classId, part.level, own.subclassId)) addSpell(index, subclassAbility, 'subclass', freeCastOf(part.subclass?.freeCasts?.[index]));
      // Fey Reinforcements: the Summon Fey of the day that takes no slot asks no Concentration either, and lasts a minute.
      const fey = part.features.includes('fey-reinforcements') ? spells.find((spell) => spell.index === 'summon-fey') : undefined;
      if (fey) fey.freeUnbound = true;
      // Shadow Arts: Darkness for 1 Focus Point.
      if (part.features.includes('shadow-arts')) addSpell('darkness', subclassAbility, 'subclass', 'focus');
    }
    if (casting) {
      const ability = casting.ability;
      castings.push({
        classId: own.classId,
        ability,
        saveDc: 8 + pb + mods[ability],
        attackBonus: pb + mods[ability],
        cantripsKnown: casting.cantrips + (own.divineOrder === 'thaumaturge' || own.primalOrder === 'magician' ? 1 : 0),
        preparedCount: casting.preparedSpells,
      });
      for (const index of own.cantrips ?? []) addSpell(index, ability, 'class');
      for (const index of own.preparedSpells ?? []) addSpell(index, ability, 'class');
      // War God's Blessing: Channel Divinity casts these two without a slot and without Concentration.
      if (part.features.includes('war-gods-blessing')) {
        for (const index of ['shield-of-faith', 'spiritual-weapon']) {
          addSpell(index, ability, 'subclass', 'channel-divinity');
          spells.find((spell) => spell.index === index)!.freeUnbound = true;
        }
      }
      // Divine Smite, Find Steed, Hunter's Mark and Contact Other Plane are always prepared and have castings without a slot.
      for (const index of classSpells(own.classId, part.level)) addSpell(index, ability, 'class', part.cls.plainClassSpells ? undefined : `free-cast:${index}`);
      // Circle of the Land: the spells of the chosen land; Natural Recovery casts one of them without a slot.
      if (part.features.includes('circle-of-the-land-spells') && own.landType && Object.hasOwn(LANDS, own.landType)) {
        for (const [at, list] of Object.entries(LANDS[own.landType].spells)) {
          if (Number(at) > part.level) continue;
          for (const index of list) {
            const leveled = (content.spell(index)?.level ?? 0) > 0;
            addSpell(index, ability, 'subclass', leveled && part.features.includes('natural-recovery') ? 'natural-recovery' : undefined);
          }
        }
      }
      if (part.features.includes('magical-discoveries')) {
        for (const index of (own.magicalDiscoveries ?? []).slice(0, 2)) addSpell(index, ability, 'subclass');
      }
      // Spell Mastery: cast at their own level as often as the Wizard likes. Signature Spells: each once between rests without a slot.
      if (part.features.includes('spell-mastery')) for (const index of (own.spellMastery ?? []).slice(0, MASTERED_LEVELS.length)) addSpell(index, ability, 'class', undefined, { atWill: 'any' });
      if (part.features.includes('signature-spells')) (own.signatureSpells ?? []).slice(0, SIGNATURE_SPELLS).forEach((index, at) => addSpell(index, ability, 'class', `signature-spell-${at + 1}`));
      // Dragon Companion: Summon Dragon asks for no Material component, and one casting a day asks for no slot and no Concentration.
      if (part.features.includes('dragon-companion')) {
        addSpell('summon-dragon', ability, 'subclass', 'free-cast:summon-dragon');
        const dragon = spells.find((spell) => spell.index === 'summon-dragon')!;
        dragon.freeUnbound = true;
        delete dragon.components;
      }
      if (part.features.includes('mystic-arcanum')) {
        const arcana = [own.mysticArcanum, ...(own.mysticArcana ?? []).slice(0, mysticArcanaLevels(part.level).length)];
        for (const index of arcana) if (index) addSpell(index, ability, 'class', `free-cast:${index}`);
      }
      for (const entry of own.classId === 'warlock' ? invocations : []) {
        const def: InvocationDef = INVOCATIONS[entry.id];
        if (def.spell) {
          // Gift of the Depths casts Water Breathing once per Long Rest; the others cast their spell at will.
          if (entry.id === 'gift-of-the-depths') addSpell(def.spell, ability, 'class', `free-cast:${def.spell}`);
          else addSpell(def.spell, ability, 'class', undefined, { atWill: SELF_INVOCATIONS.includes(entry.id) ? 'self' : 'any' });
        }
        if (entry.id === 'pact-of-the-tome') {
          for (const index of (entry.tome?.cantrips ?? []).slice(0, 3)) addSpell(index, ability, 'class');
          for (const index of (entry.tome?.rituals ?? []).slice(0, 2)) addRitual(index, ability, 'class');
        }
      }
    }
  }
  owner = undefined;
  // Several casting classes: their slots are one pool. What is no spell of a class (a magic item's) takes the best ability of theirs.
  const best = castings.reduce<(typeof castings)[number] | undefined>((top, entry) => (top && mods[top.ability] >= mods[entry.ability] ? top : entry), undefined);
  const { slots: slotsMax, pact } = several ? spellSlotsOf(parts.map((part) => part.own)) : { slots: [...(first.casting?.spellSlots ?? [])], pact: undefined };
  const spellcasting: SpellcastingSheet | undefined = best && {
    ability: best.ability,
    saveDc: best.saveDc,
    attackBonus: best.attackBonus,
    slotsMax,
    cantripsKnown: sum(castings.map((entry) => entry.cantripsKnown)),
    preparedCount: sum(castings.map((entry) => entry.preparedCount)),
    ...(pact ? { pact } : {}),
  };

  const speciesAbility: Ability = species.spellAbility ?? build.speciesSpellAbility ?? 'int';
  if (species.cantrip) addSpell(species.cantrip, speciesAbility, 'species');
  for (const cantrip of lineage?.cantrips ?? []) addSpell(cantrip, speciesAbility, 'species');
  if (lineage?.spell) addSpell(lineage.spell, speciesAbility, 'species', `free-cast:${lineage.spell}`);
  if (lineage?.level3Spell && level >= 3) {
    addSpell(lineage.level3Spell, speciesAbility, 'species', `free-cast:${lineage.level3Spell}`);
  }
  for (const feat of feats) {
    if (feat.id !== 'magic-initiate') continue;
    for (const index of feat.cantrips ?? []) addSpell(index, feat.ability, 'feat');
    if (feat.spell) addSpell(feat.spell, feat.ability, 'feat', `free-cast:${feat.spell}`);
  }
  // Fey-Touched, Shadow-Touched, Telekinetic: spells cast with the ability the feat raised.
  for (const feat of general) {
    const def = GENERAL_FEAT_DEFS[feat.id];
    if (def.cantrip) addSpell(def.cantrip, feat.ability, 'feat');
    if (!def.magic) continue;
    addSpell(def.magic.spell, feat.ability, 'feat', `free-cast:${def.magic.spell}`);
    if ('spell' in feat && feat.spell) addSpell(feat.spell, feat.ability, 'feat', `free-cast:${feat.spell}`);
  }
  // Rituals come last, so that a spell the character also has prepared, or from a feat, is cast the usual way too.
  // Ritual Adept: a Ritual spell in the spellbook needs no preparing.
  if (features.includes('ritual-adept')) {
    if (several) owner = 'wizard';
    for (const index of spellbookOf(build)) if (content.spell(index)?.ritual) addRitual(index, 'int', 'class');
  }
  for (const [feature, grant] of Object.entries(RITUAL_FEATURES)) {
    if (several) owner = via(feature as FeatureId).own.classId;
    if (features.includes(feature as FeatureId)) for (const index of grant.spells) addRitual(index, grant.ability, 'subclass');
  }

  const illusionist = parts.some(({ own, level: reached }) => own.subclassId === 'illusionist' && reached >= 3);
  for (const spell of spells) {
    const waives = waivedComponents(spell, features, general.some((feat) => feat.id === 'telekinetic'), illusionist);
    if (waives) Object.assign(spell, { waives, ...(waives.includes('V') ? { unspoken: true } : {}) });
  }

  // What the character's magic items cast for it, with its own spellcasting ability (Intelligence for one who casts no spells of its own).
  const gearSpells = (lent.casts ?? []).flatMap((cast): GearSpell[] => {
    if (!content.spell(cast.spell)) return [];
    const known = spellAs(cast.spell, spellcasting?.ability ?? 'int', 'item', content);
    const fixed = { ...(cast.dc !== undefined ? { dc: cast.dc } : {}), ...(cast.attack !== undefined ? { attack: cast.attack } : {}) };
    return [
      {
        ...known,
        ...(Object.keys(fixed).length > 0 ? { fixed } : {}),
        from: cast.from,
        item: cast.item,
        ...(cast.pool ? { pool: cast.pool } : {}),
        cost: cast.charges ?? (cast.daily !== undefined ? 1 : 0),
        castLevel: cast.level ?? known.level,
        higher: cast.upTo !== undefined ? cast.upTo - (cast.charges ?? 0) : 0,
        ...(cast.sameLevel ? { sameLevel: true as const } : {}),
        ...(cast.range !== undefined ? { range: cast.range } : {}),
        ...(cast.self ? { self: true as const } : {}),
      },
    ];
  });
  for (const { from, item, spell } of lent.kept ?? []) {
    if (content.spell(spell.spell)) gearSpells.push(storedSpell(spellAs(spell.spell, spell.ability, 'item', content), spell, from, item));
  }
  // Spell Scrolls: a spell of the character's own spell list is read off the scroll, with the scroll's numbers.
  const readers = scrollReaders(build, features);
  for (const { from, item, scroll, count } of lent.scrolls ?? []) {
    // Of its ways to read it, the one that reads it without a check, or the one that is best at the check.
    const reads = readers.filter((reader) => reader.any || scroll.classes.includes(reader.list!)).sort((x, y) => Number(scroll.level > x.top) - Number(scroll.level > y.top) || mods[y.ability] - mods[x.ability])[0];
    if (!reads) continue;
    const hard = scroll.level > reads.top;
    gearSpells.push({
      ...spellAs(scroll.spell, reads.ability, 'item', content),
      fixed: { dc: scroll.dc, attack: scroll.attack },
      from,
      item,
      cost: 0,
      castLevel: scroll.level,
      higher: 0,
      scroll: { count, ...(hard ? { check: scrollCheckDc(scroll.level), ...(reads.skill ? { skill: reads.skill } : {}) } : {}) },
    });
  }
  const resourcesMax: Record<string, number> = {};
  if (features.includes('second-wind')) resourcesMax['second-wind'] = via('second-wind').row.secondWindUses ?? 2;
  if (features.includes('action-surge')) resourcesMax['action-surge'] = via('action-surge').level >= 17 ? 2 : 1;
  if (features.includes('channel-divinity')) resourcesMax['channel-divinity'] = sum(parts.filter((part) => part.features.includes('channel-divinity')).map((part) => part.row.channelDivinityUses ?? 2));
  if (features.includes('arcane-recovery')) resourcesMax['arcane-recovery'] = 1;
  if (features.includes('indomitable')) resourcesMax['indomitable'] = via('indomitable').level >= 17 ? 3 : via('indomitable').level >= 13 ? 2 : 1;
  if (features.includes('divine-intervention')) resourcesMax['divine-intervention'] = 1;
  if (traits.includes('adrenaline-rush')) resourcesMax['adrenaline-rush'] = pb;
  if (traits.includes('breath-weapon')) resourcesMax['breath-weapon'] = pb;
  if (traits.includes('stonecunning')) resourcesMax['stonecunning'] = pb;
  if (traits.includes('relentless-endurance')) resourcesMax['relentless-endurance'] = 1;
  for (const once of ['draconic-flight', 'large-form', 'healing-hands', 'celestial-revelation'] as const) if (traits.includes(once)) resourcesMax[once] = 1;
  if (lineage && species.id === 'goliath') resourcesMax['giant-ancestry'] = pb;
  if (lineage?.spell) resourcesMax[`free-cast:${lineage.spell}`] = pb;
  for (const spell of spells) for (const pool of [spell.freeCast, spell.spareCast]) if (pool) resourcesMax[pool] ??= 1;
  if (features.includes('favored-enemy')) resourcesMax['free-cast:hunters-mark'] = via('favored-enemy').row.favoredEnemy ?? 2;
  if (features.includes('rage')) resourcesMax['rage'] = via('rage').row.rages ?? 2;
  if (features.includes('relentless-rage')) resourcesMax['relentless-rage'] = RELENTLESS_RAGE_USES;
  if (features.includes('monks-focus')) resourcesMax['focus'] = via('monks-focus').row.focusPoints ?? via('monks-focus').level;
  if (features.includes('uncanny-metabolism')) resourcesMax['uncanny-metabolism'] = 1;
  if (features.includes('wholeness-of-body')) resourcesMax['wholeness-of-body'] = Math.max(1, mods.wis);
  if (features.includes('lay-on-hands')) resourcesMax['lay-on-hands'] = 5 * via('lay-on-hands').level;
  if (features.includes('tireless')) resourcesMax['tireless'] = Math.max(1, mods.wis);
  if (features.includes('bardic-inspiration')) resourcesMax['bardic-inspiration'] = Math.max(1, mods.cha);
  if (features.includes('wild-shape')) resourcesMax['wild-shape'] = via('wild-shape').row.wildShapes ?? 2;
  if (features.includes('wild-resurgence')) resourcesMax['wild-resurgence'] = 1;
  if (features.includes('natural-recovery')) resourcesMax['natural-recovery-rest'] = 1;
  if (features.includes('innate-sorcery')) resourcesMax['innate-sorcery'] = 2;
  if (features.includes('font-of-magic')) resourcesMax['sorcery-points'] = via('font-of-magic').row.sorceryPoints ?? via('font-of-magic').level;
  if (features.includes('sorcerous-restoration')) resourcesMax['sorcerous-restoration'] = 1;
  if (features.includes('magical-cunning')) resourcesMax['magical-cunning'] = 1;
  if (features.includes('dark-ones-own-luck')) resourcesMax['dark-ones-own-luck'] = Math.max(1, mods.cha);
  if (features.includes('warrior-of-the-gods')) resourcesMax['warrior-of-the-gods'] = via('warrior-of-the-gods').level >= 17 ? 7 : via('warrior-of-the-gods').level >= 12 ? 6 : via('warrior-of-the-gods').level >= 6 ? 5 : 4;
  if (features.includes('zealous-presence')) resourcesMax['zealous-presence'] = 1;
  // Once each per Long Rest (Unbreakable Majesty and Stroke of Luck: per Short Rest): the uses a Rage or a Psionic Energy Die buys back are bought in the fight.
  for (const once of ['intimidating-presence', 'rage-of-the-gods', 'persistent-rage', 'psychic-veil', 'undying-sentinel', 'unbreakable-majesty', 'dragon-wings', 'trance-of-order', 'hurl-through-hell', 'searing-vengeance', 'stroke-of-luck', 'rend-mind', 'hand-of-ultimate-mercy', 'spell-thief', 'holy-nimbus', 'avenging-angel', 'elder-champion', 'umbral-form', 'tamed-surge', 'clockwork-cavalcade'] as const) {
    if (features.includes(once)) resourcesMax[once] = 1;
  }
  for (const feature of ['warding-flare', 'war-priest', 'dread-ambusher', 'star-map', 'cosmic-omen', 'flurry-of-healing-and-harm', 'natures-veil', 'corona-of-light'] as const) {
    if (features.includes(feature)) resourcesMax[feature] = Math.max(1, mods.wis);
  }
  // Archdruid, Nature Magician: uses of Wild Shape become a spell slot, once per Long Rest.
  if (features.includes('archdruid')) resourcesMax['nature-magician'] = 1;
  if (features.includes('overchannel')) resourcesMax['overchannel'] = OVERCHANNEL_USES;
  const superiority = features.includes('combat-superiority') ? combatSuperiority(via('combat-superiority').level) : undefined;
  if (superiority) resourcesMax['superiority-dice'] = superiority.dice;
  for (const feature of ['beguiling-magic', 'mantle-of-majesty', 'beguiling-defenses', 'clairvoyant-combatant'] as const) if (features.includes(feature)) resourcesMax[feature] = 1;
  if (features.includes('tides-of-chaos')) resourcesMax['tides-of-chaos'] = 1;
  if (featIds.includes('lucky')) resourcesMax['luck-points'] = pb;
  if (featIds.includes('mage-slayer')) resourcesMax['guarded-mind'] = 1;
  // Epic Boons: Improve Fate once a fight or a rest, Last Stand once a Long Rest, and the ten d10s of Recover Vitality.
  if (featIds.includes('boon-of-fate')) resourcesMax['improve-fate'] = 1;
  if (featIds.includes('boon-of-recovery')) Object.assign(resourcesMax, { 'last-stand': 1, 'recover-vitality': VITALITY_DICE });
  // A Psi Warrior and Soulknife has the dice of both, as one pool.
  const psionics = parts.filter((part) => part.features.includes('psionic-power')).map((part) => psionicDice(part.level));
  const psionic = psionics.length > 0 ? { dice: sum(psionics.map((pool) => pool.dice)), sides: Math.max(...psionics.map((pool) => pool.sides)) } : undefined;
  if (psionic) resourcesMax['psionic-dice'] = psionic.dice;
  // Psi Warrior: Telekinetic Movement and Psi-Powered Leap once a rest, Bulwark of Force once a Long Rest; a die buys each again.
  if (psionic && parts.some((part) => part.own.subclassId === 'psi-warrior')) resourcesMax['telekinetic-movement'] = 1;
  if (features.includes('telekinetic-adept')) resourcesMax['psi-powered-leap'] = 1;
  for (const once of ['bulwark-of-force', 'living-legend', 'warping-implosion'] as const) if (features.includes(once)) resourcesMax[once] = 1;
  if (features.includes('glorious-defense')) resourcesMax['glorious-defense'] = Math.max(1, mods.cha);
  if (features.includes('misty-wanderer')) resourcesMax['misty-wanderer'] = Math.max(1, mods.wis);
  if (features.includes('fey-reinforcements')) resourcesMax['fey-reinforcements'] = 1;
  for (const feature of ['power-of-shadow', 'illusory-self'] as const) if (features.includes(feature)) resourcesMax[feature] = 1;
  // Phantasmal Creatures: each of the two summons once a day without a slot.
  if (features.includes('phantasmal-creatures')) for (const index of ['summon-beast', 'summon-fey']) resourcesMax[`free-cast:${index}`] = 1;
  // Healing Light: a pool of d6s, 1 + the Warlock level.
  if (features.includes('healing-light')) resourcesMax['healing-light'] = 1 + via('healing-light').level;
  // Arcane Ward: Hit Points of its own, twice the Wizard level + the Intelligence modifier.
  if (features.includes('arcane-ward')) resourcesMax['arcane-ward'] = 2 * via('arcane-ward').level + Math.max(0, mods.int);
  // Uses that follow an ability modifier, at least one.
  if (features.includes('moonlight-step')) resourcesMax['moonlight-step'] = Math.max(1, mods.wis);
  for (const feature of ['restore-balance', 'steps-of-the-fey'] as const) if (features.includes(feature)) resourcesMax[feature] = Math.max(1, mods.cha);

  const { landType } = via('circle-of-the-land-spells').own;
  const fiendishResilience = features.includes('fiendish-resilience') ? via('fiendish-resilience').own.fiendishResilience : undefined;
  const elementalAffinity = features.includes('elemental-affinity') ? via('elemental-affinity').own.elementalAffinity : undefined;
  const blade = invocations.find((entry) => entry.id === 'pact-of-the-blade');
  const has = (id: InvocationId): boolean => invocations.some((entry) => entry.id === id);
  const energyResistances = general.flatMap((feat): DamageType[] => (feat.id === 'boon-of-energy-resistance' ? (build.energyResistances ?? feat.damageTypes ?? []).slice(0, ENERGY_RESISTANCES) : []));
  const resistances = unique<DamageType>([
    ...(species.resistances ?? []),
    ...(lineage?.resistances ?? []),
    ...(elementalAffinity ? [elementalAffinity] : []),
    ...(features.includes('natures-ward') && landType && Object.hasOwn(LANDS, landType) ? [LANDS[landType].ward] : []),
    ...(fiendishResilience ? [fiendishResilience] : []),
    ...(features.includes('thought-shield') || features.includes('psi-guarded-mind') || features.includes('psychic-defenses') ? (['psychic'] as const) : []),
    ...(features.includes('radiant-soul') ? (['radiant'] as const) : []),
    ...energyResistances,
    ...(gear.resistances ?? []),
  ]);

  return {
    name: build.name,
    classId: build.classId,
    className: cls.name,
    ...(subclass ? { subclassId: subclass.id, subclassName: subclass.name } : {}),
    ...(several
      ? {
          classes: parts.map((part): SheetClass => {
            const own = castings.find((entry) => entry.classId === part.own.classId);
            const { classId: _classId, ...how } = own ?? {};
            return {
              classId: part.own.classId,
              className: part.cls.name,
              level: part.level,
              hitDie: part.cls.hitDie,
              ...(part.subclass ? { subclassId: part.subclass.id, subclassName: part.subclass.name } : {}),
              ...(own ? { spellcasting: how as NonNullable<SheetClass['spellcasting']> } : {}),
            };
          }),
        }
      : {}),
    level,
    speciesId: build.speciesId,
    ...(lineage ? { lineage: lineage.id } : {}),
    size: build.size && species.sizes.includes(build.size) ? build.size : species.sizes[0]!,
    backgroundId: build.backgroundId,
    abilities,
    abilityModifiers: mods,
    proficiencyBonus: pb,
    savingThrowProficiencies,
    savingThrows,
    skillProficiencies,
    skillExpertise,
    skills,
    passivePerception: 10 + skills.perception,
    armorTraining: several ? unique(armorTraining) : armorTraining,
    weaponTraining: several ? unique(weaponTraining).filter((training) => training === 'simple' || training === 'martial' || !weaponTraining.includes('martial')) : weaponTraining,
    languages: unique([
      'common',
      ...(build.languages?.length ? build.languages.slice(0, LANGUAGE_CHOICES) : SPECIES[build.speciesId].languages),
      ...(['thieves-cant', 'druidic'] as const).filter((tongue) => features.includes(tongue)),
    ]),
    tools: unique([
      ...cls.tools,
      backgroundTool(BACKGROUNDS[build.backgroundId], build.backgroundTool),
      ...parts.flatMap((part, at) => {
        const choices = at === 0 ? cls.toolChoices : MULTICLASSING[part.own.classId].toolChoices;
        return [
          ...(at > 0 ? (MULTICLASSING[part.own.classId].tools ?? []) : []),
          ...(choices ? (part.own.classTools ?? []).slice(0, choices.choose) : []),
          ...subclassTools(part.own.classId, part.level, part.own.subclassId),
          ...(part.own.bonusTools ?? []).slice(0, bonusChoice(TOOL_FEATURES, part.features)?.choose ?? 0),
        ];
      }),
      ...feats.flatMap(featTools),
    ]),
    features,
    feats: featIds,
    traits,
    fightingStyles: unique([
      ...parts.flatMap((part) => (part.features.includes('fighting-style') && part.own.fightingStyle ? [part.own.fightingStyle] : [])),
      ...parts.flatMap((part) => (part.features.includes('additional-fighting-style') && part.own.additionalFightingStyle ? [part.own.additionalFightingStyle] : [])),
    ]),
    // A Soulknife can always use the mastery of its Psychic Blades.
    weaponMasteries: [...parts.flatMap((part) => (part.own.weaponMasteries ?? []).slice(0, part.row.weaponMasteries ?? 0)), ...(features.includes('psychic-blades') ? [PSYCHIC_BLADE.index] : [])],
    ...(divineOrder ? { divineOrder } : {}),
    ...(features.includes('blessed-strikes') && via('blessed-strikes').own.blessedStrikes ? { blessedStrikes: via('blessed-strikes').own.blessedStrikes } : {}),
    attacksPerAction: attacksPerAction(features),
    hitDie: cls.hitDie,
    hpMax,
    // Fast Movement and Roving work without Heavy armor: `walkingSpeed` takes them off in it.
    speed: (lineage?.speed ?? species.speed) + quickFeet(features) + (features.includes('aura-of-alacrity') ? 10 : 0) + (featIds.includes('speedy') ? 10 : 0) + (featIds.includes('boon-of-speed') ? QUICKNESS_FEET : 0),
    featAbilities: Object.fromEntries(general.map((feat) => [feat.id, feat.ability])),
    elementalAdept: unique(general.flatMap((feat) => (feat.id === 'elemental-adept' ? [feat.damageType] : []))),
    ...(energyResistances.length > 0 ? { energyResistances } : {}),
    // Umbral Sight and Shadow Arts: 60 feet of Darkvision, or 60 feet more. Eyes of the Dark (Power of Shadow): 120 feet, whatever the species has.
    darkvision: Math.max((lineage?.darkvision ?? species.darkvision) + (features.includes('umbral-sight') || features.includes('shadow-arts') ? 60 : 0), features.includes('power-of-shadow') ? 120 : 0) + totalOf(gear.darkvision),
    // Dread Ambusher adds the Wisdom modifier.
    initiativeBonus: mods.dex + (featIds.includes('alert') ? pb : 0) + (features.includes('dread-ambusher') ? Math.max(0, mods.wis) : 0),
    resistances,
    ...(gear.vulnerabilities?.length ? { vulnerabilities: [...gear.vulnerabilities] } : {}),
    ...(gear.immunities?.length ? { immunities: [...gear.immunities] } : {}),
    ...(gear.swims ? { swims: true as const } : {}),
    ...(Object.keys(lent.uses ?? {}).length > 0 ? { gearUses: { ...lent.uses } } : {}),
    ...(gearSpells.length > 0 ? { gearSpells } : {}),
    ...(lent.powers?.length ? { gearPowers: lent.powers } : {}),
    ...(Object.keys(lent.stores ?? {}).length > 0 ? { gearStores: { ...lent.stores } } : {}),
    ...(gear.weapons?.some((boon) => boon.proficient) ? { weaponProficiencies: unique(gear.weapons.flatMap((boon) => (boon.proficient ? boon.kinds : []))) } : {}),
    // Beguiling Twist and Psychic Defenses: Advantage against Charmed and Frightened.
    conditionSaveAdvantage: unique<ConditionId>([...(species.conditionSaveAdvantage ?? []), ...(features.includes('beguiling-twist') || features.includes('psychic-defenses') ? (['charmed', 'frightened'] as const) : [])]),
    abilitySaveAdvantage: [...(species.abilitySaveAdvantage ?? [])],
    sneakAttackDice: partIn('rogue')?.row.sneakAttackDice ?? 0,
    rageDamage: features.includes('rage') ? (via('rage').row.rageDamage ?? 2) : 0,
    martialArtsDie: features.includes('martial-arts') ? (via('martial-arts').row.martialArtsDie ?? 6) : 0,
    unarmoredMovement: features.includes('unarmored-movement') ? (via('unarmored-movement').row.unarmoredMovement ?? 10) : 0,
    ...(features.includes('hunters-prey') && via('hunters-prey').own.huntersPrey ? { huntersPrey: via('hunters-prey').own.huntersPrey } : {}),
    ...(features.includes('primal-companion') ? { companion: via('primal-companion').own.companion ?? COMPANION_IDS[0]! } : {}),
    ...(features.includes('defensive-tactics') && via('defensive-tactics').own.defensiveTactics ? { defensiveTactics: via('defensive-tactics').own.defensiveTactics } : {}),
    inspirationDie: features.includes('bardic-inspiration') ? (via('bardic-inspiration').row.inspirationDie ?? 6) : 0,
    maneuvers: superiority ? (via('combat-superiority').own.maneuvers ?? []).filter((id) => MANEUVER_IDS.includes(id)).slice(0, superiority.maneuvers) : [],
    superiorityDie: superiority?.die ?? 0,
    ...(psionic ? { psionicDie: psionic.sides } : {}),
    ...(primalOrder ? { primalOrder } : {}),
    ...(features.includes('elemental-fury') && via('elemental-fury').own.elementalFury ? { elementalFury: via('elemental-fury').own.elementalFury } : {}),
    ...(features.includes('circle-of-the-land-spells') && landType ? { landType } : {}),
    wildShapeForms: features.includes('wild-shape') ? (via('wild-shape').own.wildShapeForms ?? []).slice(0, via('wild-shape').row.wildShapeForms ?? 0) : [],
    metamagic: features.includes('metamagic') ? (via('metamagic').own.metamagic ?? []).slice(0, via('metamagic').row.metamagic ?? 0) : [],
    ...(elementalAffinity ? { elementalAffinity } : {}),
    invocations,
    ...(blade?.weapon ? { pactWeapon: blade.weapon } : {}),
    pactAttacks: blade ? (has('devouring-blade') ? 3 : has('thirsting-blade') ? 2 : 0) : 0,
    conditionImmunities: unique<ConditionId>([
      ...(features.includes('natures-ward') ? (['poisoned'] as const) : []),
      ...(features.includes('beguiling-defenses') ? (['charmed'] as const) : []),
      ...(gear.conditionImmunities ?? []),
    ]),
    ...(spellcasting ? { spellcasting } : {}),
    spells,
    spellbook: spellbookOf(build),
    resourcesMax,
  };
}

/* ------------------------------------------------------------------ */
/* Validation                                                           */
/* ------------------------------------------------------------------ */

export function isProficientWithWeapon(training: readonly WeaponTraining[], weapon: WeaponDef): boolean {
  if (weapon.category === 'simple') return training.includes('simple');
  if (training.includes('martial')) return true;
  if (training.includes('martial-light') && weapon.properties.includes('light')) return true;
  return (
    training.includes('martial-finesse-or-light') &&
    (weapon.properties.includes('finesse') || weapon.properties.includes('light'))
  );
}

/** Monk weapons: Simple Melee weapons and Martial Melee weapons with the Light property. */
export function isMonkWeapon(weapon: WeaponDef): boolean {
  // An Improvised Weapon is no Simple weapon, whatever its line in the table says.
  return !weapon.ranged && weapon.index !== IMPROVISED.index && (weapon.category === 'simple' || weapon.properties.includes('light'));
}

function validateAbilities(build: CharacterBuild, issue: (field: keyof CharacterBuild, code: string, message: string) => void) {
  const base = build.baseAbilities;
  if (!base || ABILITIES.some((ability) => !Number.isInteger(base[ability]))) {
    return issue('baseAbilities', 'abilities-missing', 'Every ability needs a whole-number score');
  }
  const scores = ABILITIES.map((ability) => base[ability]);
  if (build.abilityMethod === 'standard-array') {
    if ([...scores].sort((a, b) => b - a).join() !== STANDARD_ARRAY.join()) {
      issue('baseAbilities', 'not-standard-array', `Scores must be ${STANDARD_ARRAY.join(', ')} in any order`);
    }
  } else if (build.abilityMethod === 'point-buy') {
    if (scores.some((score) => POINT_BUY_COST[score] === undefined)) {
      issue('baseAbilities', 'point-buy-range', 'Point-buy scores must be 8 to 15');
    } else if (sum(scores.map((score) => POINT_BUY_COST[score]!)) > POINT_BUY_BUDGET) {
      issue('baseAbilities', 'point-buy-budget', `Scores cost more than ${POINT_BUY_BUDGET} points`);
    }
  } else if (build.abilityMethod === 'rolled') {
    if (scores.some((score) => score < 3 || score > 18)) {
      issue('baseAbilities', 'rolled-range', 'Rolled scores must be 3 to 18');
    }
  } else {
    issue('abilityMethod', 'method', `Ability method must be one of ${ABILITY_METHODS.join(', ')}`);
  }

  const background = BACKGROUNDS[build.backgroundId];
  const increases = Object.entries(build.backgroundIncreases ?? {}).filter(([, value]) => value !== 0);
  const pattern = increases.map(([, value]) => value).sort((a, b) => (b ?? 0) - (a ?? 0)).join();
  if (increases.some(([ability]) => !(background.abilities as readonly string[]).includes(ability))) {
    issue('backgroundIncreases', 'increase-ability', `${background.name} raises only ${background.abilities.join(', ')}`);
  } else if (pattern !== '2,1' && pattern !== '1,1,1') {
    issue('backgroundIncreases', 'increase-pattern', 'Raise one ability by 2 and another by 1, or three abilities by 1');
  } else if (increases.some(([ability, value]) => base[ability as Ability] + (value ?? 0) > 20)) {
    issue('backgroundIncreases', 'increase-cap', 'An ability score cannot go above 20');
  }
}

interface FeatExpectation {
  /** The feat a background fixes. */
  id?: OriginFeat;
  /** The spell list a background fixes for Magic Initiate. */
  list?: MagicInitiateList;
  /** Lists earlier Magic Initiate feats already use. */
  usedLists?: readonly MagicInitiateList[];
  /** Feats the character already has; only Magic Initiate and Skilled can be taken again. */
  owned?: readonly FeatId[];
}

function validateFeat(
  feat: FeatChoice | undefined,
  field: 'backgroundFeat' | 'humanFeat' | 'feats' | 'invocations',
  expected: FeatExpectation,
  taken: { skills: Skill[]; spells: string[] },
  content: Content,
  issue: (field: keyof CharacterBuild, code: string, message: string) => void,
): void {
  if (!feat) {
    if (!expected.id || !isPlainOriginFeat(expected.id)) {
      issue(field, 'feat-missing', expected.id ? `Choose the options of ${expected.id}` : 'Choose an Origin feat');
    }
    return;
  }
  if (!(ORIGIN_FEATS as readonly string[]).includes(feat.id)) {
    return issue(field, 'feat-unknown', `Unknown Origin feat "${feat.id}"`);
  }
  if (expected.id && feat.id !== expected.id) {
    return issue(field, 'feat-mismatch', `The background gives ${expected.id}, not ${feat.id}`);
  }
  if (feat.id !== 'magic-initiate' && feat.id !== 'skilled' && expected.owned?.includes(feat.id)) {
    return issue(field, 'feat-repeat', `The character already has ${feat.id}`);
  }
  const tools = featToolsIssue(feat);
  if (tools) issue(field, tools.code, tools.message);
  if (feat.id === 'skilled') {
    const skills = feat.skills ?? [];
    const picked = [...skills, ...(feat.tools ?? [])];
    if (picked.length !== FEAT_TOOLS || hasDuplicates(picked) || (feat.tools ?? []).some((tool) => !TOOLS.includes(tool)) || skills.some((s) => !(SKILLS as readonly string[]).includes(s))) {
      issue(field, 'skilled-count', 'Skilled gives three different skills or tools');
    } else if (skills.some((skill) => taken.skills.includes(skill))) {
      issue(field, 'skilled-duplicate', 'Skilled must add skills the character is not proficient in yet');
    }
  }
  if (feat.id === 'magic-initiate') {
    if (!(MAGIC_INITIATE_LISTS as readonly string[]).includes(feat.list)) {
      return issue(field, 'initiate-list', `Magic Initiate list must be one of ${MAGIC_INITIATE_LISTS.join(', ')}`);
    }
    if (expected.list && feat.list !== expected.list) {
      issue(field, 'initiate-list', `The background's Magic Initiate uses the ${expected.list} list`);
    }
    if (expected.usedLists?.includes(feat.list)) {
      issue(field, 'initiate-repeat', 'Another Magic Initiate must use a different spell list');
    }
    if (!MENTAL_ABILITIES.includes(feat.ability)) {
      issue(field, 'initiate-ability', 'Magic Initiate uses Intelligence, Wisdom or Charisma');
    }
    const cantrips = feat.cantrips ?? [];
    const onList = (index: string, level: number) => {
      const info = content.spell(index);
      return info !== undefined && info.level === level && info.classes.includes(feat.list);
    };
    if (cantrips.length !== 2 || hasDuplicates(cantrips) || cantrips.some((index) => !onList(index, 0))) {
      issue(field, 'initiate-cantrips', `Magic Initiate gives two different ${feat.list} cantrips`);
    }
    if (!feat.spell || !onList(feat.spell, 1)) {
      issue(field, 'initiate-spell', `Magic Initiate gives one level 1 ${feat.list} spell`);
    }
    if ([...cantrips, feat.spell].some((index) => taken.spells.includes(index))) {
      issue(field, 'initiate-duplicate', 'Magic Initiate must add spells the character does not have yet');
    }
  }
}

/** The highest Challenge Rating a Druid's Wild Shape forms can have. */
export function wildShapeCr(level: number, subclassId?: string): number {
  // Circle Forms: a Moon Druid's forms go up to a Challenge Rating of a third of its level.
  const moon = level >= SUBCLASS_LEVEL && subclassOf('druid', subclassId).id === 'circle-of-the-moon';
  return Math.max(classLevel('druid', level).wildShapeCr ?? 0, moon ? Math.floor(level / 3) : 0);
}

/** Why a Druid of this level cannot take this Beast's form, if it cannot. */
export function wildShapeProblem(index: string, level: number, content: Content, subclassId?: string): string | undefined {
  const beast = content.monster(index);
  const highest = wildShapeCr(level, subclassId);
  if (!beast || beast.type !== 'beast') return `"${index}" is not a Beast`;
  if (beast.challengeRating > highest) return `${beast.name} has a Challenge Rating above ${highest}`;
  if (level < FLYING_FORM_LEVEL && FLYING_BEASTS.includes(index)) return `${beast.name} flies; flying forms come at Druid level ${FLYING_FORM_LEVEL}`;
  return undefined;
}

/** Spells the class and the subclass keep prepared, which are not part of `preparedSpells`. */
export function alwaysPreparedSpells(build: CharacterBuild, features: readonly FeatureId[] = featuresAtLevel(build.classId, build.level, build.subclassId)): string[] {
  if (build.classes?.length) return classesOf(build).flatMap((part) => alwaysPreparedSpells(part));
  const land = features.includes('circle-of-the-land-spells') && build.landType && Object.hasOwn(LANDS, build.landType) ? LANDS[build.landType] : undefined;
  return [
    ...subclassSpells(build.classId, build.level, build.subclassId),
    ...classSpells(build.classId, build.level),
    ...Object.entries(land?.spells ?? {}).flatMap(([at, list]) => (Number(at) <= build.level ? [...list] : [])),
  ];
}

function validateInvocations(
  build: CharacterBuild,
  content: Content,
  issue: (field: keyof CharacterBuild, code: string, message: string) => void,
): void {
  const list = build.invocations ?? [];
  const count = classLevel(build.classId, build.level).invocations ?? 0;
  if (list.length !== count) {
    return issue('invocations', 'invocation-count', count === 0 ? 'Only Warlocks know Eldritch Invocations' : `Choose ${count} Eldritch Invocation${count === 1 ? '' : 's'}`);
  }
  const seen = new Set<string>();
  for (const entry of list) {
    if (!entry || !Object.hasOwn(INVOCATIONS, entry.id)) {
      issue('invocations', 'invocation-unknown', `Unknown Eldritch Invocation "${entry?.id}"`);
      continue;
    }
    const def: InvocationDef = INVOCATIONS[entry.id];
    if (build.level < def.minLevel) issue('invocations', 'invocation-level', `${entry.id} needs Warlock level ${def.minLevel}`);
    if (def.requires && !list.some((other) => other.id === def.requires)) {
      issue('invocations', 'invocation-requires', `${entry.id} needs ${def.requires}`);
    }
    // A repeatable invocation can be taken again, each time for another cantrip or feat.
    const magic = entry.feat?.id === 'magic-initiate' ? `:${entry.feat.list}` : '';
    const key = def.repeatable ? `${entry.id}:${entry.cantrip ?? entry.feat?.id ?? ''}${magic}` : entry.id;
    if (seen.has(key)) issue('invocations', 'invocation-repeat', `${entry.id} is taken twice`);
    seen.add(key);
    if (def.cantrip) {
      const kind = entry.cantrip ? DAMAGE_CANTRIPS[entry.cantrip] : undefined;
      if (!entry.cantrip || !(build.cantrips ?? []).includes(entry.cantrip) || !kind || (entry.id === 'repelling-blast' && kind !== 'attack')) {
        issue('invocations', 'invocation-cantrip', `${entry.id} needs a Warlock cantrip the character knows that ${entry.id === 'repelling-blast' ? 'makes an attack roll' : 'deals damage'}`);
      }
    }
    if (entry.id === 'pact-of-the-blade') {
      const weapon = entry.weapon ? content.weapon(entry.weapon) : undefined;
      if (!weapon || weapon.ranged) issue('invocations', 'invocation-weapon', 'Pact of the Blade: choose a Simple or Martial Melee weapon');
    }
    if (entry.id === 'pact-of-the-tome') {
      const cantrips = entry.tome?.cantrips ?? [];
      const rituals = entry.tome?.rituals ?? [];
      const known = [...(build.cantrips ?? []), ...(build.preparedSpells ?? [])];
      if (cantrips.length !== 3 || hasDuplicates(cantrips) || cantrips.some((index) => content.spell(index)?.level !== 0)) {
        issue('invocations', 'invocation-tome', 'Pact of the Tome: choose three different cantrips');
      }
      if (rituals.length !== 2 || hasDuplicates(rituals) || rituals.some((index) => content.spell(index)?.level !== 1 || !content.spell(index)?.ritual)) {
        issue('invocations', 'invocation-tome', 'Pact of the Tome: choose two different level 1 spells with the Ritual tag');
      }
      if ([...cantrips, ...rituals].some((index) => known.includes(index))) {
        issue('invocations', 'invocation-tome', 'Pact of the Tome must add spells the character does not have yet');
      }
    }
  }
}

/** Lists what is missing or against the rules in a build. An empty list means it is playable. */
/** The cantrips a build has from its species. */
function speciesCantrips(build: CharacterBuild): string[] {
  const species = SPECIES[build.speciesId];
  const lineage = species?.lineages?.find((option) => option.id === build.lineage);
  return [...(species?.cantrip ? [species.cantrip] : []), ...(lineage?.cantrips ?? [])];
}

export function validateBuild(build: CharacterBuild, content: Content): BuildIssue[] {
  if (!build.classes?.length) return validateOne(build, content);
  const shape = classesIssues(build);
  if (shape.length > 0) return shape;
  // Each class on its own, and what an earlier one gave counts for the next.
  const taken: Taken = { skills: [], tools: [], expert: [], styles: [], feats: [], lists: [], spells: [], mastered: [] };
  const sheet = deriveSheet(build, content);
  return classesOf(build).flatMap((part, at) => validateOne(part, content, { whole: build, sheet, later: at > 0, taken }));
}

/** What is wrong with the classes of a build of several, before any of them is looked at. */
function classesIssues(build: CharacterBuild): BuildIssue[] {
  const later = build.classes ?? [];
  const issue = (code: string, message: string): BuildIssue[] => [{ field: 'classes', code, message }];
  const unknown = later.find((part) => !isClassId(part.classId));
  if (unknown) return issue('class-unknown', `Unknown class "${unknown.classId}"`);
  const ids = [build.classId, ...later.map((part) => part.classId)];
  if (hasDuplicates(ids)) return issue('class-twice', 'Each class of a character is listed once, with all its levels');
  if (!Number.isInteger(build.level) || build.level > MAX_LEVEL || later.some((part) => !Number.isInteger(part.level) || part.level < 1) || sum(later.map((part) => part.level)) >= build.level) {
    return issue('class-levels', `The levels of all classes add up to the level of the character, at most ${MAX_LEVEL}, with at least one in the first`);
  }
  if (!isClassId(build.classId) || !isSpeciesId(build.speciesId) || !isBackgroundId(build.backgroundId)) return [];
  const scores = finalAbilities(build);
  const short = ids.filter((classId) => !qualifiesFor(classId, scores));
  return short.flatMap((classId) => issue('multiclass-score', `${CLASSES[classId].name} as one of several classes needs ${primaryOf(classId)} ${MULTICLASS_SCORE} or higher`));
}

/** The primary abilities of a class in words: "Strength or Dexterity". */
const primaryOf = (classId: ClassId): string => MULTICLASSING[classId].primary.map((ability) => ABILITY_NAMES[ability]).join(MULTICLASSING[classId].either ? ' or ' : ' and ');

/** What the classes of a character looked at so far have given it. */
interface Taken {
  skills: Skill[];
  tools: string[];
  expert: Skill[];
  styles: FightingStyle[];
  feats: FeatId[];
  lists: MagicInitiateList[];
  spells: string[];
  /** Damage types of Elemental Adept. */
  mastered: string[];
  /** The ability scores with the feats so far. */
  scores?: AbilityScores;
}

/** Lists what is missing or against the rules in the build of one class. `among`: where it is one of several. */
function validateOne(build: CharacterBuild, content: Content, among?: { whole: CharacterBuild; sheet: CharacterSheet; later: boolean; taken: Taken }): BuildIssue[] {
  const issues: BuildIssue[] = [];
  const later = among?.later ?? false;
  const whole = among?.whole ?? build;
  const taken = among?.taken;
  const issue = (field: keyof CharacterBuild, code: string, message: string) => {
    // What is the character's own was looked at with its first class.
    if (later && !(CLASS_CHOICES as readonly string[]).includes(field)) return;
    issues.push({ field, ...(later ? { classId: build.classId } : {}), code, message });
  };
  /** A class taken up later gives only some of its starting proficiencies. */
  const given = later ? MULTICLASSING[build.classId] : undefined;

  if (!isClassId(build.classId)) issue('classId', 'class-unknown', `Unknown class "${build.classId}"`);
  if (!isSpeciesId(build.speciesId)) issue('speciesId', 'species-unknown', `Unknown species "${build.speciesId}"`);
  if (!isBackgroundId(build.backgroundId)) {
    issue('backgroundId', 'background-unknown', `Unknown background "${build.backgroundId}"`);
  }
  if (!Number.isInteger(build.level) || build.level < 1 || build.level > MAX_LEVEL) {
    issue('level', 'level-range', `Level must be 1 to ${MAX_LEVEL}`);
  }
  if (issues.length > 0) return issues;

  const name = (build.name ?? '').trim();
  if (name.length < 1 || name.length > 40) issue('name', 'name-length', 'The name must be 1 to 40 characters');

  const cls = CLASSES[build.classId];
  const species = SPECIES[build.speciesId];
  const background = BACKGROUNDS[build.backgroundId];
  const row = classLevel(build.classId, build.level);
  const features = featuresAtLevel(build.classId, build.level, build.subclassId);

  // Subclass. A build without one has the class's first subclass, as characters made before there was a choice do.
  if (build.subclassId !== undefined && !cls.subclasses.some((entry) => entry.id === build.subclassId)) {
    issue('subclassId', 'subclass-unknown', `${cls.name} subclasses: ${cls.subclasses.map((entry) => entry.id).join(', ')}`);
  }

  // Species
  if (build.size !== undefined && !species.sizes.includes(build.size)) {
    issue('size', 'size', `${species.name} can be ${species.sizes.join(' or ')}`);
  }
  if (species.lineages && !findLineage(build.speciesId, build.lineage)) {
    issue('lineage', 'lineage-missing', `Choose a ${species.lineageLabel ?? 'lineage'}`);
  }
  if (!species.lineages && build.lineage) issue('lineage', 'lineage-unused', `${species.name} has no lineages`);
  if (species.skillChoice) {
    const allowed: readonly string[] = species.skillChoice === 'any' ? SKILLS : species.skillChoice;
    if (!build.speciesSkill || !allowed.includes(build.speciesSkill)) {
      issue('speciesSkill', 'species-skill', `Choose a skill for ${species.name}`);
    }
  }
  const spoken = build.languages;
  if (spoken !== undefined && (spoken.length !== LANGUAGE_CHOICES || hasDuplicates(spoken) || spoken.some((id) => !(STANDARD_LANGUAGES as readonly string[]).includes(id)))) {
    issue('languages', 'languages', `Choose ${LANGUAGE_CHOICES} different languages beside Common: ${STANDARD_LANGUAGES.map(languageName).join(', ')}`);
  }
  if (species.needsSpellAbility && !MENTAL_ABILITIES.includes(build.speciesSpellAbility as MentalAbility)) {
    issue('speciesSpellAbility', 'species-ability', 'Choose Intelligence, Wisdom or Charisma for species spells');
  }

  validateAbilities(build, issue);

  // Skills
  const classSkills = build.classSkills ?? [];
  const skillChoices = given ? (given.skills ?? { choose: 0, from: [] }) : cls.skillChoices;
  if (
    classSkills.length !== skillChoices.choose ||
    hasDuplicates(classSkills) ||
    classSkills.some((skill) => !skillChoices.from.includes(skill))
  ) {
    issue('classSkills', 'class-skills', `Choose ${skillChoices.choose} different ${cls.name} skills`);
  }
  if (taken && classSkills.some((skill) => taken.skills.includes(skill))) issue('classSkills', 'skill-duplicate', 'The skill of a further class must be one the character does not have yet');
  const fixedSkills: Skill[] = [...background.skills, ...(taken?.skills ?? []), ...classSkills];
  if (classSkills.some((skill) => background.skills.includes(skill))) {
    issue('classSkills', 'skill-duplicate', `${background.name} already gives ${background.skills.join(' and ')}`);
  }
  if (build.speciesSkill && species.skillChoice) {
    if (fixedSkills.includes(build.speciesSkill)) {
      issue('speciesSkill', 'skill-duplicate', 'The species skill must be one the character does not have yet');
    }
    fixedSkills.push(build.speciesSkill);
  }

  // Class choices
  const proficient = proficientSkills(whole);
  const expertise = build.expertise ?? [];
  // A character of several classes can run out of skills for what two of them ask: it then chooses what is left.
  const free = (skills: readonly Skill[]): Skill[] => skills.filter((skill) => proficient.includes(skill) && !taken?.expert.includes(skill));
  const expertiseWanted = among ? Math.min(expertiseCount(build.classId, build.level), free(SKILLS).length) : expertiseCount(build.classId, build.level);
  if (expertiseWanted > 0) {
    if (expertise.length !== expertiseWanted || hasDuplicates(expertise) || expertise.some((skill) => !proficient.includes(skill) || taken?.expert.includes(skill))) {
      issue('expertise', 'expertise', `Choose Expertise in ${expertiseWanted} skills the character is proficient in`);
    }
  } else if (expertise.length > 0) {
    issue('expertise', 'expertise-unused', `${cls.name} has no Expertise choice at this level`);
  }
  if (build.classId === 'wizard' && build.level >= 2 && (!among || build.scholarSkill || SCHOLAR_SKILLS.some((skill) => proficient.includes(skill)))) {
    if (!build.scholarSkill || !SCHOLAR_SKILLS.includes(build.scholarSkill) || !proficient.includes(build.scholarSkill)) {
      issue('scholarSkill', 'scholar', `Scholar: choose one of ${SCHOLAR_SKILLS.join(', ')} that the character is proficient in`);
    }
  }
  if (features.includes('fighting-style') && !(FIGHTING_STYLES as readonly string[]).includes(build.fightingStyle ?? '')) {
    issue('fightingStyle', 'fighting-style', `Choose a Fighting Style: ${FIGHTING_STYLES.join(', ')}`);
  } else if (build.fightingStyle && taken?.styles.includes(build.fightingStyle)) {
    issue('fightingStyle', 'fighting-style', 'Choose a Fighting Style the character does not have yet');
  }
  if (features.includes('additional-fighting-style')) {
    const second = build.additionalFightingStyle;
    if (!second || !(FIGHTING_STYLES as readonly string[]).includes(second) || second === build.fightingStyle || taken?.styles.includes(second)) {
      issue('additionalFightingStyle', 'fighting-style', 'Choose a second, different Fighting Style');
    }
  } else if (build.additionalFightingStyle !== undefined) {
    issue('additionalFightingStyle', 'fighting-style-unused', 'There is no second Fighting Style at this level');
  }
  if (features.includes('blessed-strikes')) {
    if (!(BLESSED_STRIKES as readonly string[]).includes(build.blessedStrikes ?? '')) {
      issue('blessedStrikes', 'blessed-strikes', `Choose Blessed Strikes: ${BLESSED_STRIKES.join(' or ')}`);
    }
  } else if (build.blessedStrikes !== undefined) {
    issue('blessedStrikes', 'blessed-strikes-unused', 'Blessed Strikes comes at Cleric level 7');
  }
  if (build.classId === 'cleric' && !(DIVINE_ORDERS as readonly string[]).includes(build.divineOrder ?? '')) {
    issue('divineOrder', 'divine-order', `Choose a Divine Order: ${DIVINE_ORDERS.join(' or ')}`);
  }
  if (features.includes('primal-knowledge')) {
    const skill = build.primalSkill;
    const known = among !== undefined && !skill && BARBARIAN_SKILLS.every((one) => fixedSkills.includes(one));
    if (!known && (!skill || !BARBARIAN_SKILLS.includes(skill) || fixedSkills.includes(skill))) {
      issue('primalSkill', 'primal-knowledge', `Primal Knowledge: choose one more of ${BARBARIAN_SKILLS.join(', ')}`);
    }
  } else if (build.primalSkill !== undefined) {
    issue('primalSkill', 'primal-knowledge-unused', 'Primal Knowledge comes at Barbarian level 3');
  }
  if (features.includes('hunters-prey')) {
    if (!(HUNTERS_PREY as readonly string[]).includes(build.huntersPrey ?? '')) {
      issue('huntersPrey', 'hunters-prey', `Choose Hunter's Prey: ${HUNTERS_PREY.join(' or ')}`);
    }
  } else if (build.huntersPrey !== undefined) {
    issue('huntersPrey', 'hunters-prey-unused', "Hunter's Prey comes at Hunter level 3");
  }
  if (features.includes('primal-companion')) {
    if (!(COMPANION_IDS as readonly string[]).includes(build.companion ?? '')) issue('companion', 'primal-companion', `Choose the Primal Companion: ${COMPANION_IDS.join(', ')}`);
  } else if (build.companion !== undefined) {
    issue('companion', 'primal-companion-unused', 'A Primal Companion comes with the Beast Master subclass');
  }
  if (features.includes('defensive-tactics')) {
    if (!(DEFENSIVE_TACTICS as readonly string[]).includes(build.defensiveTactics ?? '')) {
      issue('defensiveTactics', 'defensive-tactics', `Choose Defensive Tactics: ${DEFENSIVE_TACTICS.join(' or ')}`);
    }
  } else if (build.defensiveTactics !== undefined) {
    issue('defensiveTactics', 'defensive-tactics-unused', 'Defensive Tactics comes at Hunter level 7');
  }

  const skillChoice = bonusChoice(SKILL_FEATURES, features);
  if (skillChoice) {
    const bonus = build.bonusSkills ?? [];
    if (bonus.length !== skillChoice.choose || hasDuplicates(bonus) || bonus.some((skill) => !skillChoice.from.includes(skill) || fixedSkills.includes(skill))) {
      const from = skillChoice.from.length === SKILLS.length ? '' : ` from ${skillChoice.from.join(', ')}`;
      issue('bonusSkills', skillChoice.feature, `Choose ${skillChoice.choose} skill${skillChoice.choose === 1 ? '' : 's'}${from} the character is not proficient in yet`);
    } else fixedSkills.push(...bonus);
  } else if (build.bonusSkills !== undefined) {
    issue('bonusSkills', 'bonus-skills-unused', 'No feature of this character adds skills of its choice');
  }
  const toolChoice = bonusChoice(TOOL_FEATURES, features);
  if (toolChoice) {
    const bonus = build.bonusTools ?? [];
    const known = [...(given ? (given.tools ?? []) : cls.tools), ...(taken?.tools ?? []), backgroundTool(background, build.backgroundTool), ...(build.classTools ?? [])];
    if (bonus.length !== toolChoice.choose || hasDuplicates(bonus) || bonus.some((tool) => !toolChoice.from.includes(tool) || known.includes(tool))) {
      issue('bonusTools', toolChoice.feature, `Choose ${toolChoice.choose} of these tools the character is not proficient with yet: ${toolChoice.from.join(', ')}`);
    }
  } else if (build.bonusTools !== undefined) {
    issue('bonusTools', 'bonus-tools-unused', 'No feature of this character adds a tool of its choice');
  }
  if (features.includes('combat-superiority')) {
    const known = build.maneuvers ?? [];
    const count = combatSuperiority(build.level).maneuvers;
    if (known.length !== count || hasDuplicates(known) || known.some((id) => !MANEUVER_IDS.includes(id))) {
      issue('maneuvers', 'maneuvers', `Choose ${count} different maneuvers`);
    }
  } else if (build.maneuvers !== undefined) {
    issue('maneuvers', 'maneuvers-unused', 'Maneuvers come with the Battle Master subclass');
  }
  /** A single choice a feature asks for: it must be one of the options with the feature, and absent without it. */
  const choice = (field: keyof CharacterBuild, needed: boolean, options: readonly string[], code: string, label: string): void => {
    const value = build[field] as string | undefined;
    if (needed) {
      if (value === undefined || !options.includes(value)) issue(field, code, `Choose ${label}: ${options.join(', ')}`);
    } else if (value !== undefined) issue(field, `${code}-unused`, `The character has no ${label}`);
  };
  choice('primalOrder', features.includes('primal-order'), PRIMAL_ORDERS, 'primal-order', 'Primal Order');
  choice('elementalFury', features.includes('elemental-fury'), ELEMENTAL_FURIES, 'elemental-fury', 'Elemental Fury');
  choice('landType', features.includes('circle-of-the-land-spells'), LAND_TYPES, 'land-type', 'Circle of the Land terrain');
  choice('elementalAffinity', features.includes('elemental-affinity'), ELEMENTAL_AFFINITIES, 'elemental-affinity', 'Elemental Affinity');
  choice('fiendishResilience', features.includes('fiendish-resilience'), FIENDISH_RESILIENCE_TYPES, 'fiendish-resilience', 'Fiendish Resilience');
  if (build.energyResistances) {
    if (!generalFeats(whole).some((feat) => feat.id === 'boon-of-energy-resistance')) issue('energyResistances', 'energy-resistance-unused', 'Only the Boon of Energy Resistance has damage types to choose again');
    else if (!energyTypesFit(build.energyResistances)) issue('energyResistances', 'feat-damage-type', ENERGY_TYPES_ASKED);
  }
  const forms = build.wildShapeForms ?? [];
  const formCount = row.wildShapeForms ?? 0;
  if (formCount === 0) {
    if (forms.length > 0) issue('wildShapeForms', 'wild-shape-unused', 'Wild Shape comes at Druid level 2');
  } else if (forms.length !== formCount || hasDuplicates(forms)) {
    issue('wildShapeForms', 'wild-shape-count', `Choose ${formCount} different Beast forms for Wild Shape`);
  } else {
    for (const index of forms) {
      const why = wildShapeProblem(index, build.level, content, build.subclassId);
      if (why) issue('wildShapeForms', 'wild-shape-form', why);
    }
  }
  const metamagic = build.metamagic ?? [];
  const metamagicCount = row.metamagic ?? 0;
  if (metamagic.length !== metamagicCount || hasDuplicates(metamagic) || metamagic.some((id) => !Object.hasOwn(METAMAGIC, id))) {
    issue('metamagic', 'metamagic', metamagicCount === 0 ? 'Metamagic comes at Sorcerer level 2' : `Choose ${metamagicCount} different Metamagic options`);
  }

  const masteries = build.weaponMasteries ?? [];
  const masteryCount = row.weaponMasteries ?? 0;
  if (masteryCount === 0) {
    if (masteries.length > 0) issue('weaponMasteries', 'mastery-unused', `${cls.name} has no Weapon Mastery`);
  } else if (masteries.length !== masteryCount || hasDuplicates(masteries)) {
    issue('weaponMasteries', 'mastery-count', `Choose ${masteryCount} different weapons for Weapon Mastery`);
  } else {
    for (const index of masteries) {
      const weapon = content.weapon(index);
      if (!weapon?.mastery) issue('weaponMasteries', 'mastery-weapon', `"${index}" is not a weapon with a mastery property`);
      else if (!isProficientWithWeapon(among?.sheet.weaponTraining ?? cls.weaponTraining, weapon)) {
        issue('weaponMasteries', 'mastery-proficiency', `${cls.name} is not proficient with ${weapon.name}`);
      } else if (cls.meleeMastery && weapon.ranged) {
        issue('weaponMasteries', 'mastery-ranged', `${cls.name} masters Melee weapons only: not ${weapon.name}`);
      }
    }
  }

  // Spells
  const cantrips = build.cantrips ?? [];
  const prepared = build.preparedSpells ?? [];
  const spellbook = build.spellbook ?? [];
  const casting = castingAt(build.classId, build.level, build.subclassId);
  if (!casting) {
    if (cantrips.length + prepared.length + spellbook.length > 0) {
      issue('cantrips', 'spells-unused', `${cls.name} does not cast spells`);
    }
  } else {
    const topLevel = maxSpellLevel(build.classId, build.level, build.subclassId);
    const listName = CLASSES[casting.list].name;
    // Magical Secrets opens other class lists for the prepared spells, but not for the cantrips.
    const lists: readonly string[] = [casting.list, ...(cls.secrets && build.level >= cls.secrets.level ? cls.secrets.lists : [])];
    const onList = (index: string) => content.spell(index)?.classes.includes(casting.list) ?? false;
    const canPrepare = (index: string) => content.spell(index)?.classes.some((id) => lists.includes(id)) ?? false;
    const levelOf = (index: string) => content.spell(index)?.level ?? -1;
    const cantripCount = casting.cantrips + (build.divineOrder === 'thaumaturge' || (build.classId === 'druid' && build.primalOrder === 'magician') ? 1 : 0);
    const granted = subclassSpells(build.classId, build.level, build.subclassId);
    if (cantrips.length !== cantripCount || hasDuplicates(cantrips) || cantrips.some((i) => !onList(i) || levelOf(i) !== 0 || granted.includes(i))) {
      issue('cantrips', 'cantrips', `Choose ${cantripCount} different ${listName} cantrips`);
    } else if (cantrips.some((index) => speciesCantrips(build).includes(index))) {
      issue('cantrips', 'cantrip-known', `The species already gives ${cantrips.filter((index) => speciesCantrips(build).includes(index)).join(', ')}: choose another cantrip`);
    }
    const leveled = (index: string) => canPrepare(index) && levelOf(index) >= 1 && levelOf(index) <= topLevel;
    if (build.classId === 'wizard') {
      // Evocation, Abjuration or Divination Savant: free spells of the subclass's school.
      const savantOf = features.find((feature) => SAVANT_SCHOOLS[feature] !== undefined);
      const evoker = savantOf !== undefined;
      const size = spellbookSize(build.level, evoker);
      if (spellbook.length !== size || hasDuplicates(spellbook) || spellbook.some((index) => !leveled(index))) {
        issue('spellbook', 'spellbook', `The spellbook holds ${size} different Wizard spells of level 1 to ${topLevel}`);
      } else {
        // A spell of some level can only have entered the book once the Wizard had slots of that level.
        for (let spellLevel = 2; spellLevel <= topLevel; spellLevel++) {
          const since = 2 * spellLevel - 1;
          const room = spellbookGains(since, build.level, evoker);
          if (spellbook.filter((index) => levelOf(index) >= spellLevel).length > room) {
            issue('spellbook', 'spellbook-level', `At most ${room} spellbook spells can be level ${spellLevel} or higher at this level`);
            break;
          }
        }
        const school = savantOf ? SAVANT_SCHOOLS[savantOf]! : '';
        const ofSchool = spellbook.filter((index) => content.spell(index)?.school === school).length;
        const savant = savantOf ? savantSpells(1, build.level) : 0;
        if (savantOf && ofSchool < savant) {
          issue('spellbook', savantOf, `The Savant feature adds ${savant} spells of the ${school} school to the spellbook`);
        }
      }
      const copied = build.copiedSpells ?? [];
      if (hasDuplicates(copied) || copied.some((index) => !canPrepare(index) || levelOf(index) < 1)) {
        issue('copiedSpells', 'copied-spells', 'What is copied into a spellbook is a Wizard spell of level 1 or higher, each one once');
      } else if (spellbook.some((index) => copied.includes(index))) {
        issue('spellbook', 'spellbook-copied', `The spellbook already holds ${spellbook.filter((index) => copied.includes(index)).join(', ')}, copied from a scroll: choose another spell`);
      }
      const book = spellbookOf(build);
      if (prepared.some((index) => !book.includes(index))) {
        issue('preparedSpells', 'prepared-spellbook', 'A Wizard prepares spells from the spellbook');
      }
    } else if (build.copiedSpells?.length) {
      issue('copiedSpells', 'copied-spells', 'Only a Wizard copies spells into a spellbook');
    }
    const alwaysPrepared = alwaysPreparedSpells(build, features);
    const count = casting.preparedSpells;
    if (prepared.length !== count || hasDuplicates(prepared) || prepared.some((index) => !leveled(index))) {
      issue('preparedSpells', 'prepared', `Prepare ${count} different ${listName} spells of level 1 to ${topLevel}`);
    } else if (prepared.some((index) => alwaysPrepared.includes(index))) {
      issue('preparedSpells', 'prepared-always', `${alwaysPrepared.join(', ')} are always prepared; choose other spells`);
    }
    if (features.includes('magical-discoveries')) {
      const found = build.magicalDiscoveries ?? [];
      const allowed = (index: string) =>
        (content.spell(index)?.classes.some((id) => DISCOVERY_LISTS.includes(id)) ?? false) && levelOf(index) <= topLevel;
      if (found.length !== 2 || hasDuplicates(found) || found.some((index) => !allowed(index))) {
        issue('magicalDiscoveries', 'magical-discoveries', `Magical Discoveries: choose two Cleric, Druid or Wizard spells of level ${topLevel} or lower`);
      } else if (found.some((index) => cantrips.includes(index) || prepared.includes(index))) {
        issue('magicalDiscoveries', 'magical-discoveries-duplicate', 'Magical Discoveries must add spells the character does not have yet');
      }
    } else if (build.magicalDiscoveries !== undefined) {
      issue('magicalDiscoveries', 'magical-discoveries-unused', 'Magical Discoveries come at College of Lore level 6');
    }
    if (features.includes('mystic-arcanum')) {
      if (!build.mysticArcanum || !onList(build.mysticArcanum) || levelOf(build.mysticArcanum) !== MYSTIC_ARCANUM_LEVEL) {
        issue('mysticArcanum', 'mystic-arcanum', `Mystic Arcanum: choose one level ${MYSTIC_ARCANUM_LEVEL} Warlock spell`);
      }
    } else if (build.mysticArcanum !== undefined) {
      issue('mysticArcanum', 'mystic-arcanum-unused', 'Mystic Arcanum comes at Warlock level 11');
    }
    const higher = features.includes('mystic-arcanum') ? mysticArcanaLevels(build.level) : [];
    const arcana = build.mysticArcana ?? [];
    if (arcana.length !== higher.length || higher.some((spellLevel, at) => !onList(arcana[at]!) || levelOf(arcana[at]!) !== spellLevel)) {
      issue('mysticArcana', higher.length > 0 ? 'mystic-arcana' : 'mystic-arcana-unused', higher.length > 0 ? `Mystic Arcanum: choose one Warlock spell of level ${higher.join(', then one of level ')}` : 'More arcana come at Warlock level 13');
    }
  }
  // Spell Mastery and Signature Spells: spells of the Wizard's own spellbook.
  const fromBook = (field: 'spellMastery' | 'signatureSpells', feature: FeatureId, levels: readonly number[], message: string): void => {
    const chosen = build[field] ?? [];
    if (!features.includes(feature)) {
      if (build[field] !== undefined) issue(field, `${feature}-unused`, `${CLASSES.wizard.name} level ${feature === 'spell-mastery' ? 18 : 20} brings this choice`);
      return;
    }
    const fits = (index: string, at: number): boolean => {
      const spell = content.spell(index);
      return spellbookOf(build).includes(index) && spell?.level === levels[at] && (field === 'signatureSpells' || spell?.castingTime === 'action');
    };
    if (chosen.length !== levels.length || new Set(chosen).size !== chosen.length || !chosen.every(fits)) issue(field, feature, message);
  };
  fromBook('spellMastery', 'spell-mastery', MASTERED_LEVELS, 'Spell Mastery: choose a level 1 spell and a level 2 spell of the spellbook that take an action to cast');
  fromBook('signatureSpells', 'signature-spells', Array(SIGNATURE_SPELLS).fill(SIGNATURE_LEVEL), `Signature Spells: choose ${SIGNATURE_SPELLS} different level ${SIGNATURE_LEVEL} spells of the spellbook`);
  validateInvocations(build, content, issue);

  // Feats
  const chosenSpells = [...cantrips, ...prepared, ...spellbook];
  const backgroundFeat = build.backgroundFeat;
  const owned: FeatId[] = [...(taken?.feats ?? [])];
  const usedLists: MagicInitiateList[] = [...(taken?.lists ?? [])];
  const takenSkills = [...fixedSkills];
  const takenSpells = [...(taken?.spells ?? []), ...chosenSpells];
  /** Damage types earlier Elemental Adept feats chose. */
  const mastered: string[] = [...(taken?.mastered ?? [])];
  const expert: Skill[] = [...(taken?.expert ?? []), ...(build.expertise ?? []), ...(build.scholarSkill ? [build.scholarSkill] : [])];
  const remember = (feat: LevelFeat | undefined): void => {
    if (!feat) return;
    owned.push(feat.id);
    if (feat.id === 'skilled') takenSkills.push(...(feat.skills ?? []));
    if (feat.id === 'skill-expert') takenSkills.push(feat.skill);
    if (feat.id === 'elemental-adept') mastered.push(feat.damageType);
    if ('spell' in feat && feat.id !== 'magic-initiate') takenSpells.push(feat.spell);
    if (feat.id === 'magic-initiate') {
      usedLists.push(feat.list);
      takenSpells.push(...(feat.cantrips ?? []), feat.spell);
    }
  };
  validateFeat(
    backgroundFeat,
    'backgroundFeat',
    { id: background.feat, ...(background.magicInitiateList ? { list: background.magicInitiateList } : {}) },
    { skills: takenSkills, spells: takenSpells },
    content,
    issue,
  );
  if (!later) remember(backgroundFeat ?? (isPlainOriginFeat(background.feat) ? { id: background.feat } : undefined));
  if (species.extraOriginFeat) {
    validateFeat(build.humanFeat, 'humanFeat', { usedLists, owned }, { skills: takenSkills, spells: takenSpells }, content, issue);
    if (!later) remember(build.humanFeat);
  } else if (build.humanFeat) {
    issue('humanFeat', 'feat-unused', `${species.name} gets no extra Origin feat`);
  }

  const slots = featSlots(build.classId, build.level);
  const feats = build.feats ?? [];
  const trained: readonly string[] = (among?.sheet ?? deriveSheet(build, content)).armorTraining;
  /** The ability scores the character had when it took its next feat. */
  const scores = taken?.scores ?? { ...build.baseAbilities };
  if (!taken?.scores) for (const ability of ABILITIES) scores[ability] = Math.min(FEAT_SCORE_MAX, (scores[ability] ?? 10) + (build.backgroundIncreases?.[ability] ?? 0));
  if (feats.length !== slots) {
    issue('feats', 'feat-count', slots === 0 ? 'Feats come at level 4' : `Choose ${slots} feat${slots === 1 ? '' : 's'}: one for each of levels ${cls.featLevels.filter((at) => at <= build.level).join(', ')}`);
  } else {
    // Feats are checked in the order they were taken, against the scores the character had then.
    for (const [slot, feat] of feats.entries()) {
      const most = featScoreMax(feat);
      if (feat.id === 'ability-score-improvement') {
        const entries = Object.entries(feat.increases ?? {}).filter(([, value]) => value !== 0);
        const pattern = entries.map(([, value]) => value).sort((x, y) => (y ?? 0) - (x ?? 0)).join();
        if (entries.some(([ability]) => !(ABILITIES as readonly string[]).includes(ability)) || (pattern !== '2' && pattern !== '1,1')) {
          issue('feats', 'asi-pattern', 'Ability Score Improvement raises one ability by 2 or two abilities by 1');
        } else if (entries.some(([ability, value]) => scores[ability as Ability] + (value ?? 0) > 20)) {
          issue('feats', 'asi-cap', 'A feat cannot raise an ability score above 20');
        }
      } else if (isGeneralFeat(feat)) {
        const def = GENERAL_FEAT_DEFS[feat.id];
        const names = (list: readonly Ability[]): string => list.map((ability) => ABILITY_NAMES[ability]).join(' or ');
        const lacks =
          def.requires === 'spellcasting'
            ? classesOf(whole).every((part) => castingAt(part.classId, part.level, part.subclassId) === undefined)
            : def.requires !== undefined && !trained.includes(def.requires === 'heavy-armor' ? 'heavy' : def.requires);
        const saves = [...CLASSES[whole.classId].savingThrows, ...((among?.sheet.features ?? features).includes('iron-mind') ? ['wis'] : [])];
        if (!def.abilities.includes(feat.ability)) issue('feats', 'feat-ability', `${feat.id} raises ${names(def.abilities)}`);
        else if (owned.includes(feat.id) && !def.repeatable) issue('feats', 'feat-repeat', `The character already has ${feat.id}`);
        else if (def.epic && (cls.featLevels[slot] ?? 0) < EPIC_BOON_LEVEL) issue('feats', 'feat-prerequisite', `${feat.id} is an Epic Boon: it is for the feat of level ${EPIC_BOON_LEVEL}`);
        else if (def.minimum && def.minimum.every((ability) => scores[ability] < 13)) issue('feats', 'feat-prerequisite', `${feat.id} needs ${names(def.minimum)} 13 or higher`);
        else if (lacks) issue('feats', 'feat-prerequisite', `${feat.id} needs ${def.requires === 'spellcasting' ? 'the Spellcasting or Pact Magic feature' : def.requires === 'shield' ? 'Shield training' : 'Heavy armor training'}`);
        else if (scores[feat.ability] + 1 > most) issue('feats', 'asi-cap', `${def.epic ? 'An Epic Boon' : 'A feat'} cannot raise an ability score above ${most}`);
        else if (feat.id === 'resilient' && (saves.includes(feat.ability) || owned.includes('resilient'))) issue('feats', 'feat-ability', 'Resilient raises an ability whose saving throws the character is not proficient in');
        else if (feat.id === 'elemental-adept' && (!(ELEMENTAL_ADEPT_TYPES as readonly string[]).includes(feat.damageType) || mastered.includes(feat.damageType))) {
          issue('feats', 'feat-damage-type', `Elemental Adept: choose ${ELEMENTAL_ADEPT_TYPES.join(', ')}, a type not chosen before`);
        } else if (feat.id === 'skill-expert') {
          if (!(SKILLS as readonly string[]).includes(feat.skill) || takenSkills.includes(feat.skill)) issue('feats', 'feat-skill', 'Skill Expert adds a skill the character is not proficient in yet');
          else if (![...proficient, feat.skill].includes(feat.expertise) || expert.includes(feat.expertise)) issue('feats', 'feat-expertise', 'Skill Expert gives Expertise in a proficient skill that has none yet');
          else expert.push(feat.expertise);
        } else if (feat.id === 'boon-of-energy-resistance') {
          if (!energyTypesFit(feat.damageTypes ?? [])) issue('feats', 'feat-damage-type', ENERGY_TYPES_ASKED);
        } else if (feat.id === 'boon-of-skill') {
          if (!(SKILLS as readonly string[]).includes(feat.expertise) || expert.includes(feat.expertise)) issue('feats', 'feat-expertise', 'Boon of Skill gives Expertise in a skill that has none yet');
          else expert.push(feat.expertise);
        } else if ('spell' in feat) {
          const info = content.spell(feat.spell);
          if (!info || info.level !== 1 || !def.magic!.schools.includes(info.school) || takenSpells.includes(feat.spell) || feat.spell === def.magic!.spell) {
            issue('feats', 'feat-spell', `${feat.id}: choose one level 1 ${def.magic!.schools.join(' or ')} spell the character does not have yet`);
          }
        }
      } else {
        validateFeat(feat, 'feats', { usedLists: [...usedLists], owned: [...owned] }, { skills: [...takenSkills], spells: [...takenSpells] }, content, issue);
      }
      for (const ability of ABILITIES) scores[ability] = Math.min(most, scores[ability] + (featIncreases(feat)[ability] ?? 0));
      remember(feat);
    }
  }
  for (const entry of build.classId === 'warlock' ? (build.invocations ?? []) : []) {
    if (entry.id !== 'lessons-of-the-first-ones') continue;
    validateFeat(entry.feat, 'invocations', { usedLists: [...usedLists], owned: [...owned] }, { skills: [...takenSkills], spells: [...takenSpells] }, content, issue);
    remember(entry.feat);
  }

  // Tools
  const tools = build.classTools ?? [];
  const toolChoices = given ? given.toolChoices : cls.toolChoices;
  if (!toolChoices) {
    if (build.classTools !== undefined) issue('classTools', 'class-tools-unused', `${cls.name} has no tool proficiency to choose`);
  } else if (
    tools.length !== toolChoices.choose ||
    hasDuplicates(tools) ||
    tools.some((tool) => !toolChoices.from.includes(tool) || cls.tools.includes(tool) || taken?.tools.includes(tool) || tool === backgroundTool(background, build.backgroundTool))
  ) {
    issue('classTools', 'class-tools', `Choose ${toolChoices.choose} different tool${toolChoices.choose === 1 ? '' : 's'} the character is not proficient with yet: ${toolChoices.from.join(', ')}`);
  }

  if (build.backgroundTool !== undefined && !background.toolChoice?.includes(build.backgroundTool)) {
    issue('backgroundTool', 'background-tool', background.toolChoice ? `${background.name} picks one of ${background.toolChoice.join(', ')}` : `${background.name} has no tool to choose`);
  }

  // Equipment
  if (build.kit !== undefined && !cls.kits.some((kit) => kit.id === build.kit)) {
    issue('kit', 'kit', `${cls.name} starting equipment is one of ${cls.kits.map((kit) => kit.id).join(', ')}`);
  }
  if (build.backgroundKit !== undefined && build.backgroundKit !== 'kit' && build.backgroundKit !== 'gold') {
    issue('backgroundKit', 'background-kit', 'Background equipment is "kit" or "gold"');
  }
  if (taken) {
    Object.assign(taken, { skills: takenSkills, expert, feats: owned, lists: usedLists, spells: takenSpells, mastered, scores });
    taken.tools.push(...(given ? (given.tools ?? []) : cls.tools), ...tools, ...(build.bonusTools ?? []), ...subclassTools(build.classId, build.level, build.subclassId));
    for (const style of [build.fightingStyle, build.additionalFightingStyle]) if (style) taken.styles.push(style);
  }
  return issues;
}

/* ------------------------------------------------------------------ */
/* Character: a build plus everything that changes during play          */
/* ------------------------------------------------------------------ */

/**
 * Effects that outlast an encounter. `endsAt` is the minute of the game's
 * clock one runs out at (`rest.ts`, `clocked`); one without it ends with the
 * next Long Rest.
 */
export type LongEffect = { endsAt?: number } & (
  | { id: 'mage-armor' }
  | { id: 'death-ward' }
  | { id: 'aid'; hpBonus: number }
  /** Heroes' Feast: the Hit Points it added to the maximum; its immunities are read from the effect (`EFFECT_BONUSES`). */
  | { id: 'heroes-feast'; hpBonus: number }
  /** A Bardic Inspiration die of `die` sides, kept for the next failed roll. */
  | { id: 'inspired'; die: number }
  /** Antitoxin: Advantage on saving throws against the Poisoned condition, until the next rest. */
  | { id: 'antitoxin' }
  /** Potion of Giant Strength: an hour with this Strength score, if it is higher than the character's own. */
  | { id: 'giant-strength'; score: number }
  /** The Darkvision spell: eight hours of seeing in the dark, 150 feet far (`sight.ts`). */
  | { id: 'darkvision' }
  /** The Water Breathing spell: a day of breathing under water. */
  | { id: 'water-breathing' }
  /** The Mind Blank spell: a day of Immunity to Psychic damage and to the Charmed condition (`EFFECT_BONUSES`). */
  | { id: 'mind-blank' }
  /** The Foresight spell: eight hours of Advantage on D20 Tests, and of Disadvantage on attacks against the creature (`EFFECT_BONUSES`). */
  | { id: 'foresight' }
  /** The Regenerate spell: an hour of Hit Points coming back. `counted` is the minute of the clock they are given up to (`timePasses`). */
  | { id: 'regenerate'; counted?: number }
);

/**
 * How long a condition stays on a character between fights. The game keeps no
 * clock, so a rest stands in for the hours: up to an hour ends with any rest,
 * up to eight with a Long Rest, and anything longer has to be cured.
 */
export type ConditionSpan = 'short' | 'long' | 'cure';

export function spanOf(hours: number): ConditionSpan {
  return hours <= 1 ? 'short' : hours <= 8 ? 'long' : 'cure';
}

const SPANS: readonly ConditionSpan[] = ['short', 'long', 'cure'];

/** A saving throw that is still to come: its ability, its DC and what failing it deals. */
export interface OwedSave {
  ability: Ability;
  dc: number;
  damage?: { dice: string; type?: DamageType; half?: boolean };
}

/** A condition a character carries between fights. */
export interface LastingCondition {
  id: ConditionId;
  /** What gave it, as the players know it. */
  source: string;
  ends: ConditionSpan;
  /** It holds only as long as the character also has this other condition: "Unconscious while Poisoned in this way". */
  rides?: ConditionId;
  /** It ends when the character takes damage. */
  wakes?: boolean;
  /** The character's Speed is halved while it lasts. */
  slows?: boolean;
  /** The save is made again with every day that passes: `left` more successes end the condition, a failure deals the damage. */
  daily?: OwedSave & { left: number };
  /** Nothing is felt yet: the save comes at midnight, unless the condition is ended first. Nobody sees it on the character until then. */
  latent?: OwedSave;
}

/** A curse on a creature, in a fight and between fights. */
export interface CurseState {
  id: CurseId;
  /** What laid it, as the players know it: "Mummy", "Werewolf". */
  source: string;
  /** Mummy Rot: the Hit Points it has taken off the maximum so far. */
  lost?: number;
}

/** What a curse does to the creature that bears it. */
interface CurseRule {
  name: string;
  /** The creature regains no Hit Points. */
  noHealing?: true;
  /** With every day that turns, the dice come off its Hit Point maximum. */
  wastes?: string;
  /** A Short Rest and a Long Rest give it nothing. */
  noRest?: true;
  /** What the rules do not play of it, for the Game Master to tell. */
  told?: string;
}

/**
 * The curses the rules follow. Each lasts until Remove Curse, Greater
 * Restoration or the Game Master lifts it (`liftCurses`, `uncurse`).
 */
export const CURSES: Readonly<Record<CurseId, CurseRule>> = {
  'mummy-rot': { name: 'Mummy Rot', noHealing: true, wastes: '3d6' },
  lycanthropy: { name: 'Lycanthropy', told: 'if it drops to 0 Hit Points it becomes a lycanthrope like the one that bit it, with 10 Hit Points and under your control' },
  restless: { name: 'Cursed Touch', noRest: true },
};

/** The Hit Points that curses have taken off the creature's maximum. */
export const wastedOf = (creature: { curses?: readonly CurseState[] }): number => (creature.curses ?? []).reduce((total, curse) => total + (curse.lost ?? 0), 0);

/** Whether a curse on the creature does this to it: "regains no Hit Points", "gains nothing from a rest". */
export const bears = (creature: { curses?: readonly CurseState[] }, what: 'noHealing' | 'noRest'): boolean => creature.curses?.some((curse) => CURSES[curse.id][what]) ?? false;

/** What a condition that lasts does to a character between fights. */
interface LastingRule {
  /** The character cannot act: no ability checks, no spells, no features. */
  helpless?: boolean;
  /** Disadvantage on ability checks. */
  hampers?: boolean;
  /** Saving throws with these abilities fail. */
  failSaves?: readonly Ability[];
}

const OUT_COLD: LastingRule = { helpless: true, failSaves: ['str', 'dex'] };

/**
 * The conditions the rules follow outside a fight, and what each does there.
 * Any other ends with the fight that gave it. Blinded, Charmed, Deafened and
 * Frightened are kept and shown, and what they mean for the story is the GM's
 * to tell.
 */
const LASTING_RULES: Partial<Record<ConditionId, LastingRule>> = {
  poisoned: { hampers: true },
  blinded: {},
  charmed: {},
  deafened: {},
  frightened: {},
  incapacitated: { helpless: true },
  paralyzed: OUT_COLD,
  petrified: OUT_COLD,
  stunned: OUT_COLD,
  unconscious: OUT_COLD,
};

export const LASTING_CONDITIONS = Object.keys(LASTING_RULES) as ConditionId[];

/**
 * Why the character cannot attempt anything outside a fight, when it cannot:
 * it is dead, at 0 Hit Points, or held by a condition that takes its actions.
 */
export function cannotAct(character: Pick<Character, 'conditions' | 'hp' | 'dead'>): string | undefined {
  if (character.dead) return 'dead';
  if (character.hp <= 0) return 'unconscious at 0 Hit Points';
  const [helpless] = conditionsThat(character, (rule) => rule.helpless);
  return helpless && title(helpless);
}

/** The lasting conditions the character feels: one that is still latent is not among them. */
export const feltConditions = (character: Pick<Character, 'conditions'>): LastingCondition[] => (character.conditions ?? []).filter((condition) => !condition.latent);

/** The felt conditions for which `rule` holds: "cannot act", "Disadvantage on checks", "fails this save". */
export function conditionsThat(character: Pick<Character, 'conditions'>, rule: (rule: LastingRule) => boolean | undefined): ConditionId[] {
  return feltConditions(character).filter((condition) => rule(LASTING_RULES[condition.id] ?? {})).map((condition) => condition.id);
}

/**
 * The conditions that are left when those that match end. One that rides on
 * another goes with it. The same rule serves a character between fights and a
 * creature in one.
 */
export function conditionsLeft<T extends { id: ConditionId; rides?: ConditionId; latent?: unknown }>(conditions: readonly T[], match: (condition: T) => boolean): T[] {
  const left = conditions.filter((condition) => !match(condition));
  return left.filter((entry) => entry.rides === undefined || left.some((lead) => lead.id === entry.rides && !lead.latent));
}

/**
 * Puts a lasting condition on the character. The same condition does not
 * stack: the one that lasts longer stays. Returns false when nothing changed,
 * because the character is immune or already has it for as long.
 */
export function afflict(character: Character, sheet: CharacterSheet, condition: LastingCondition): boolean {
  if (!LASTING_CONDITIONS.includes(condition.id) || sheet.conditionImmunities.includes(condition.id)) return false;
  // What is still latent is a matter of its own: it neither replaces what is felt nor is replaced by it.
  const held = character.conditions?.find((entry) => entry.id === condition.id && Boolean(entry.latent) === Boolean(condition.latent));
  if (held && SPANS.indexOf(held.ends) >= SPANS.indexOf(condition.ends)) return false;
  character.conditions = [...(character.conditions ?? []).filter((entry) => entry !== held), { ...condition }];
  return true;
}

/** Ends the lasting conditions that match, and those that held only while they did. Returns the ones that ended. */
export function relieve(character: Character, match: (condition: LastingCondition) => boolean): LastingCondition[] {
  const before = character.conditions ?? [];
  const left = conditionsLeft(before, match);
  if (left.length > 0) character.conditions = left;
  else delete character.conditions;
  return before.filter((condition) => !left.includes(condition));
}

/**
 * Subclass features the engine uses by itself: a Light Cleric's Warding Flare,
 * a War Cleric's Guided Strike, a Zealot's Fanatical Focus, a Battle Master's
 * Parry and Riposte, and the Defense of College of Valor's Combat Inspiration,
 * which the creature holding the die decides.
 */
export const AUTO_REACTIONS = ['warding-flare', 'guided-strike', 'fanatical-focus', 'parry', 'riposte', 'combat-inspiration', 'restore-balance', 'beguiling-defenses', 'bend-luck', 'projected-ward', 'illusory-self', 'cosmic-omen', 'lucky', 'protection', 'interception', 'defensive-duelist', 'guarded-mind', 'sentinel', 'reactive-strike', 'interpose-shield', 'feather-fall', 'counterspell', 'disciplined-survivor', 'shadowy-dodge', 'superior-hunters-defense', 'peerless-skill', 'searing-vengeance', 'stroke-of-luck', 'spell-thief', 'improve-fate', 'energy-redirection', 'glorious-defense', 'beguiling-twist', 'protective-field', 'psi-guarded-mind', 'vitality-of-the-tree', 'branches-of-the-tree', 'inspiring-movement', 'tandem-footwork'] as const;
export type AutoReaction = (typeof AUTO_REACTIONS)[number];

/**
 * Of what the engine uses by itself, what a player can ask to be asked about
 * first: all that spends a Reaction, a spell slot or a use of something on
 * another creature's move or on a die that failed.
 */
export const ASKED_REACTIONS = [
  'autoOpportunityAttack', 'autoShield', 'autoTacticalMind', 'autoIndomitable', 'autoUncannyDodge', 'autoDeflectAttacks', 'autoRetaliation', 'autoCuttingWords', 'autoDarkOnesLuck', 'autoHellishRebuke',
  'warding-flare', 'guided-strike', 'fanatical-focus', 'parry', 'riposte', 'combat-inspiration', 'beguiling-defenses', 'bend-luck', 'projected-ward', 'illusory-self', 'cosmic-omen', 'lucky', 'protection',
  'interception', 'defensive-duelist', 'guarded-mind', 'sentinel', 'reactive-strike', 'interpose-shield', 'feather-fall', 'counterspell', 'disciplined-survivor', 'shadowy-dodge', 'superior-hunters-defense',
  'peerless-skill', 'searing-vengeance', 'stroke-of-luck', 'spell-thief', 'improve-fate', 'energy-redirection', 'glorious-defense', 'protective-field', 'inspiring-movement',
] as const satisfies ReadonlyArray<AutoSetting | AutoReaction>;
export type AskedReaction = (typeof ASKED_REACTIONS)[number];

export interface CharacterSettings {
  /** Take Opportunity Attacks without asking. */
  autoOpportunityAttack: boolean;
  /** Cast Shield as a Reaction when it turns a hit into a miss. */
  autoShield: boolean;
  /** Fighter: add Tactical Mind's 1d10 to a failed ability check when it can turn the result. */
  autoTacticalMind: boolean;
  /** Spend Heroic Inspiration to reroll a missed attack or a failed save in a fight. On unless set to false. */
  autoInspiration?: boolean;
  /** Fighter: reroll a failed saving throw with Indomitable. On unless set to false. */
  autoIndomitable?: boolean;
  /** Rogue: halve the damage of a heavy hit with Uncanny Dodge. On unless set to false. */
  autoUncannyDodge?: boolean;
  /** Monk: reduce the damage of a hit with Deflect Attacks. On unless set to false. */
  autoDeflectAttacks?: boolean;
  /** Berserker: answer damage from a creature within 5 feet with Retaliation. On unless set to false. */
  autoRetaliation?: boolean;
  /** Bard: weaken an enemy's attack that would barely hit with Cutting Words. On unless set to false. */
  autoCuttingWords?: boolean;
  /** Fiend Warlock: add Dark One's Own Luck to a failed save or check it can turn. On unless set to false. */
  autoDarkOnesLuck?: boolean;
  /** At a table with the spell components rule: end the turn with a hand empty for a Reaction spell, and not with the weapon in it. Where it is not set, the class decides (`keepsHandEmpty`). */
  emptyHand?: boolean;
  /** Answer damage with Hellish Rebuke when the spell is prepared. On unless set to false. */
  autoHellishRebuke?: boolean;
  /** The other features the engine uses for the character when they would change the outcome. Each is on unless set to false. */
  reactions?: Partial<Record<AutoReaction, boolean>>;
  /** What is used only once its player has said so, where a player is there to say it. It has to be on as well. */
  ask?: Partial<Record<AskedReaction, boolean>>;
}

export type AutoSetting = Exclude<keyof CharacterSettings, 'reactions' | 'ask' | 'emptyHand'>;

/** What a character needs before an automatic means anything for it. `true`: every character has it. */
type AutoSource =
  | true
  /** `subclass`: only on that subclass, for a feature two subclasses share (Psionic Power). */
  | { feature: FeatureId; subclass?: string }
  | { feat: FeatId }
  | { style: FightingStyle }
  | { maneuver: ManeuverId }
  | { spell: string }
  /** Someone in the party has the feature: the die an ally hands out is spent by whoever holds it. */
  | { partyFeature: FeatureId };

const AUTO_SOURCES: Record<AutoSetting | AutoReaction, AutoSource> = {
  autoOpportunityAttack: true,
  autoShield: { spell: 'shield' },
  autoTacticalMind: { feature: 'tactical-mind' },
  autoInspiration: true,
  autoIndomitable: { feature: 'indomitable' },
  autoUncannyDodge: { feature: 'uncanny-dodge' },
  autoDeflectAttacks: { feature: 'deflect-attacks' },
  autoRetaliation: { feature: 'retaliation' },
  autoCuttingWords: { feature: 'cutting-words' },
  autoDarkOnesLuck: { feature: 'dark-ones-own-luck' },
  autoHellishRebuke: { spell: 'hellish-rebuke' },
  'warding-flare': { feature: 'warding-flare' },
  'guided-strike': { feature: 'guided-strike' },
  'fanatical-focus': { feature: 'fanatical-focus' },
  parry: { maneuver: 'parry' },
  riposte: { maneuver: 'riposte' },
  'combat-inspiration': { partyFeature: 'combat-inspiration' },
  'restore-balance': { feature: 'restore-balance' },
  'beguiling-defenses': { feature: 'beguiling-defenses' },
  'bend-luck': { feature: 'bend-luck' },
  'projected-ward': { feature: 'projected-ward' },
  'illusory-self': { feature: 'illusory-self' },
  'cosmic-omen': { feature: 'cosmic-omen' },
  lucky: { feat: 'lucky' },
  protection: { style: 'protection' },
  interception: { style: 'interception' },
  'defensive-duelist': { feat: 'defensive-duelist' },
  'guarded-mind': { feat: 'mage-slayer' },
  sentinel: { feat: 'sentinel' },
  'reactive-strike': { feat: 'polearm-master' },
  'interpose-shield': { feat: 'shield-master' },
  'feather-fall': { spell: 'feather-fall' },
  counterspell: { spell: 'counterspell' },
  'disciplined-survivor': { feature: 'disciplined-survivor' },
  'shadowy-dodge': { feature: 'shadowy-dodge' },
  'superior-hunters-defense': { feature: 'superior-hunters-defense' },
  'peerless-skill': { feature: 'peerless-skill' },
  'searing-vengeance': { feature: 'searing-vengeance' },
  'improve-fate': { feat: 'boon-of-fate' },
  'energy-redirection': { feat: 'boon-of-energy-resistance' },
  'glorious-defense': { feature: 'glorious-defense' },
  'beguiling-twist': { feature: 'beguiling-twist' },
  'protective-field': { feature: 'psionic-power', subclass: 'psi-warrior' },
  'psi-guarded-mind': { feature: 'psi-guarded-mind' },
  'vitality-of-the-tree': { feature: 'vitality-of-the-tree' },
  'branches-of-the-tree': { feature: 'branches-of-the-tree' },
  'inspiring-movement': { feature: 'inspiring-movement' },
  'tandem-footwork': { feature: 'tandem-footwork' },
  'stroke-of-luck': { feature: 'stroke-of-luck' },
  'spell-thief': { feature: 'spell-thief' },
};

export interface AutomaticView {
  /** A field of `CharacterSettings`, or a key of its `reactions`. */
  id: AutoSetting | AutoReaction;
  on: boolean;
  /** Whether its player is asked each time; absent where nothing can be asked. */
  ask?: boolean;
}

/**
 * What takes a Reaction and nothing else. All the rest spends a spell slot, a
 * die or a use that comes back only with a rest, so its player is asked
 * unless they say otherwise.
 */
const FREE_REACTIONS: ReadonlySet<AskedReaction> = new Set<AskedReaction>([
  'autoOpportunityAttack', 'autoUncannyDodge', 'autoDeflectAttacks', 'autoRetaliation', 'protection', 'interception', 'defensive-duelist',
  'sentinel', 'reactive-strike', 'interpose-shield', 'shadowy-dodge', 'superior-hunters-defense', 'energy-redirection',
]);

/** Whether the character's player is asked before the engine uses it. */
export const asksFirst = (settings: Pick<CharacterSettings, 'ask'> | undefined, id: AskedReaction): boolean => settings?.ask?.[id] ?? !FREE_REACTIONS.has(id);

export const isAskedReaction = (id: string): id is AskedReaction => (ASKED_REACTIONS as readonly string[]).includes(id);

const isAutoReaction = (id: string): id is AutoReaction => (AUTO_REACTIONS as readonly string[]).includes(id);

/**
 * The automatics this character can actually use, with the default worked in.
 * `party` holds the sheets of everyone at the table, the character included.
 */
export function automatics(sheet: CharacterSheet, settings: CharacterSettings, party: readonly CharacterSheet[] = [sheet]): AutomaticView[] {
  const has = (source: AutoSource): boolean => {
    if (source === true) return true;
    if ('feature' in source) return sheet.features.includes(source.feature) && (source.subclass === undefined || hasSubclass(sheet, source.subclass));
    if ('feat' in source) return sheet.feats.includes(source.feat);
    if ('style' in source) return sheet.fightingStyles.includes(source.style);
    if ('maneuver' in source) return sheet.maneuvers.includes(source.maneuver);
    if ('spell' in source) return sheet.spells.some((spell) => spell.index === source.spell);
    return party.some((member) => member.features.includes(source.partyFeature));
  };
  const ids = Object.keys(AUTO_SOURCES) as Array<AutoSetting | AutoReaction>;
  return ids
    .filter((id) => has(AUTO_SOURCES[id]))
    .map((id) => ({ id, on: (isAutoReaction(id) ? settings.reactions?.[id] : settings[id]) !== false, ...(isAskedReaction(id) ? { ask: asksFirst(settings, id) } : {}) }));
}

/** The creatures that stay with a character between fights: one of each kind at most. */
export const COMPANION_KINDS = ['familiar', 'steed', 'primal', 'undead'] as const;
export type CompanionKind = (typeof COMPANION_KINDS)[number];

/** A creature that stays with a character between fights, as the character's record keeps it. */
export interface CompanionState {
  kind: CompanionKind;
  /** What its master calls it, where the Game Master gave it a name. */
  name?: string;
  /** What it is: the Beast whose form a familiar has (a monster index), the creature type of an Otherworldly Steed, which Primal Companion a Beast Master has, the monster a raised corpse is. */
  form: string;
  /** Which one, where a character can keep several of a kind (the undead of Animate Dead and Create Undead). */
  nth?: number;
  /** The slot level of the spell that called it, for a creature whose stat block grows with that (a steed). */
  level?: number;
  /** The Hit Points it has left; left out while it is unhurt. A Primal Companion at 0 is dead until its Ranger's next Long Rest. */
  hp?: number;
  /** It disappears when its master finishes a Long Rest: the familiar of Wild Companion, and the undead a spell raised for a day. */
  untilRest?: true;
  /** Its master cast the spell again to keep control of it: it stays through the next Long Rest, once. */
  renewed?: true;
  /** The minute of the game's clock it is gone at, where a clock runs (`rest.ts`, `clocked`): then the Long Rest leaves it be. */
  endsAt?: number;
}

/** A spell cast between fights that goes on: one its caster concentrates on, or one that runs by the clock (`combat/carried.ts`). */
export interface RunningSpell {
  spell: string;
  name: string;
  slotLevel: number;
  /** Characters of the party it was cast on; none where it is for the story. */
  targets: string[];
  /** What was chosen with it, such as the form of Polymorph. */
  choice?: string;
  concentration?: true;
  /** The minute of the game's clock it is over at. */
  endsAt: number;
}

/** A companion as the player is shown it on the character's sheet. */
export interface CompanionView extends CompanionState {
  name: string;
  hp: number;
  hpMax: number;
}

export interface Character {
  id: string;
  build: CharacterBuild;
  xp: number;
  hp: number;
  tempHp: number;
  hitDiceSpent: number;
  /** Expended spell slots; index 0 is level 1. */
  slotsUsed: number[];
  resourcesUsed: Record<string, number>;
  /** A spent resource that the next Long Rest does not give back: the Long Rests it still takes, by resource (Greater Divine Intervention). */
  waits?: Record<string, number>;
  inventory: InventoryItem[];
  gp: number;
  /**
   * What the character has on: the key of its armor, whether it carries a
   * shield, and the keys of the magic items it wears (a magic shield among
   * them).
   */
  equipped: { armor?: string; shield: boolean; worn?: string[] };
  /** The keys of the magic items the character is attuned to, as many as `attunementLimit` allows. */
  attuned?: string[];
  /** Bonds that are still forming: the next Short Rest or Long Rest completes them. */
  attuning?: string[];
  /** The spells that wait in the character's magic items, by the key of the bag entry (Ring of Spell Storing). */
  stored?: Record<string, StoredSpell[]>;
  deathSaves: { successes: number; failures: number };
  dead: boolean;
  /** Heroic Inspiration the character holds; the table's rules cap it (`TableRules`). */
  heroicInspiration: number;
  /** Dice from the last Long Rest: a Diviner's Portent d20s that are not used yet, a Stars Druid's Cosmic Omen (one d6: even is Weal, odd is Woe). */
  portent?: number[];
  longEffects: LongEffect[];
  /** Conditions that stay between fights, such as Poisoned from a trap. */
  conditions?: LastingCondition[];
  /** Levels of Exhaustion, 1 to 6; the sixth kills. Changed through `exhaust` only. */
  exhaustion?: number;
  /**
   * Where the table counts provisions: the days in a row that ended without
   * food, and whether the last one ended without water. No Exhaustion leaves
   * over a Long Rest while either is set (`rest.ts`, `turnOfDay`).
   */
  hunger?: number;
  thirst?: true;
  /** The curses on the character, until Remove Curse or the like lifts them (`CURSES`). */
  curses?: CurseState[];
  /** The familiar and the steed that spells called to the character's side; they are in its fights, and gone once they drop to 0 Hit Points. */
  companions?: CompanionState[];
  /** The character's own spells that go on between fights. */
  running?: RunningSpell[];
  settings: CharacterSettings;
  /**
   * A rest lets the character change prepared spells once: all of them after
   * a Long Rest, one after a Short Rest (Memorize Spell). Gone once used, or
   * once the character spends a spell slot.
   */
  spellChange?: 'all' | 'one';
  /** Of a character of several classes: those that have changed theirs since. */
  spellChanged?: ClassId[];
  /** Build choices the last rest opened again; each is gone once made. */
  restChoices?: RestChoice[];
  /**
   * Fast Crafting (Crafter): `open` from a Long Rest until the character
   * makes its item, and `item` is what it made, which falls apart at its
   * next Long Rest.
   */
  crafting?: { open?: true; item?: string };
}

export function addItems(inventory: InventoryItem[], items: readonly InventoryItem[]): void {
  for (const item of items) {
    const existing = inventory.find((entry) => itemKey(entry) === itemKey(item));
    if (existing) existing.count += item.count;
    else inventory.push({ ...item });
  }
}

/** What armor, or the lack of it, gives: the armor's own number and as much Dexterity as it lets through; 10 or Mage Armor's 13 and Dexterity without one. */
function armorParts(armor: ArmorDef | undefined, dexMod: number, mageArmor: boolean): Named[] {
  const dexterity = (value: number): Named => ({ label: ABILITY_NAMES.dex, value });
  if (!armor) return [mageArmor ? { label: 'Mage Armor', value: 13 } : { label: 'Base', value: 10 }, dexterity(dexMod)];
  return [{ label: armor.name, value: armor.baseAc }, ...(armor.dexBonus ? [dexterity(Math.min(dexMod, armor.maxDexBonus ?? Infinity))] : [])];
}
const armorAc = (armor: ArmorDef | undefined, dexMod: number, mageArmor: boolean): number => totalOf(armorParts(armor, dexMod, mageArmor));

/** Where an Armor Class comes from: the parts add up to it. `feature` is the feature whose way of reckoning gave it, when one did. */
export interface ArmorClassFrom {
  feature?: FeatureId;
  parts: Named[];
}

/** The features that work only on a character without armor, and what else each one minds: the Barbarian's Unarmored Defense goes with a Shield, the Monk's does not. */
const UNARMORED_FEATURES = ['unarmored-defense', 'draconic-resilience', 'martial-arts', 'unarmored-movement', 'dazzling-footwork'] as const satisfies readonly FeatureId[];
type UnarmoredFeature = (typeof UNARMORED_FEATURES)[number];
/** Whose Unarmored Defense the character has: of a Barbarian and Monk, that of the class it took first. */
export const unarmoredDefenseOf = (sheet: CharacterSheet): ClassId | undefined => sheetClasses(sheet).find((part) => part.classId === 'barbarian' || part.classId === 'monk')?.classId;
const mindsShield = (sheet: CharacterSheet, feature: UnarmoredFeature): boolean => (feature === 'unarmored-defense' ? unarmoredDefenseOf(sheet) === 'monk' : feature !== 'draconic-resilience');
/** What the character wears that keeps the feature from working. */
function blockers(sheet: CharacterSheet, equipped: Character['equipped'], feature: UnarmoredFeature): Array<'armor' | 'shield'> {
  return [...(equipped.armor ? (['armor'] as const) : []), ...(equipped.shield && mindsShield(sheet, feature) ? (['shield'] as const) : [])];
}
/** The ability an unarmored way of reckoning Armor Class adds to Dexterity. */
const UNARMORED_AC: ReadonlyArray<{ feature: 'unarmored-defense' | 'draconic-resilience' | 'dazzling-footwork'; classId?: string; ability: Ability }> = [
  { feature: 'unarmored-defense', classId: 'barbarian', ability: 'con' },
  { feature: 'unarmored-defense', classId: 'monk', ability: 'wis' },
  { feature: 'draconic-resilience', ability: 'cha' },
  { feature: 'dazzling-footwork', ability: 'cha' },
];

/**
 * Armor Class from the sheet, what is worn, and lasting effects such as Mage
 * Armor, part by part. Without armor a feature's own reckoning (Unarmored
 * Defense, Draconic Resilience) stands when it gives at least as much as 10 or
 * Mage Armor plus Dexterity.
 */
export function armorClassFrom(sheet: CharacterSheet, equipped: Character['equipped'], content: Content, longEffects: readonly LongEffect[] = []): ArmorClassFrom {
  const armor = equipped.armor ? armorOf(equipped.armor, content) : undefined;
  const mods = sheet.abilityModifiers;
  let from: ArmorClassFrom = { parts: armorParts(armor, mods.dex, longEffects.some((effect) => effect.id === 'mage-armor')) };
  for (const { feature, classId, ability } of UNARMORED_AC) {
    if (!sheet.features.includes(feature) || (classId !== undefined && unarmoredDefenseOf(sheet) !== classId) || blockers(sheet, equipped, feature).length > 0) continue;
    const own: ArmorClassFrom = { feature, parts: [...armorParts(undefined, mods.dex, false), { label: ABILITY_NAMES[ability], value: mods[ability] }] };
    if (totalOf(own.parts) >= totalOf(from.parts)) from = own;
  }
  if (equipped.shield) from.parts.push({ label: 'Shield', value: content.armor('shield')?.baseAc ?? 2 });
  if (armor && sheet.fightingStyles.includes('defense')) from.parts.push({ label: 'Defense', value: 1 });
  return { ...from, parts: from.parts.filter((part) => part.value !== 0) };
}

/** Armor Class from the sheet, what is worn, and lasting effects such as Mage Armor. */
export function armorClass(sheet: CharacterSheet, equipped: Character['equipped'], content: Content, longEffects: readonly LongEffect[] = []): number {
  return totalOf(armorClassFrom(sheet, equipped, content, longEffects).parts);
}

/** A feature that asks for no armor, on a character that has it: whether it is at work, and what is worn that stops it. */
export interface UnarmoredFeatureView {
  feature: FeatureId;
  /** At work right now. False with nothing in `blockedBy` means another reckoning gives a higher Armor Class (Mage Armor). */
  on: boolean;
  blockedBy?: Array<'armor' | 'shield'>;
}

function unarmoredFeatures(sheet: CharacterSheet, equipped: Character['equipped'], from: ArmorClassFrom): UnarmoredFeatureView[] {
  return UNARMORED_FEATURES.filter((feature) => sheet.features.includes(feature)).map((feature) => {
    const blockedBy = blockers(sheet, equipped, feature);
    const reckons = UNARMORED_AC.some((entry) => entry.feature === feature);
    return { feature, on: blockedBy.length === 0 && (!reckons || from.feature === feature), ...(blockedBy.length > 0 ? { blockedBy } : {}) };
  });
}

/** Speed after armor: Heavy armor slows a character below its Strength requirement by 10 feet, unless something it wears (`mods`) strides on. */
export function walkingSpeed(sheet: CharacterSheet, equipped: Character['equipped'], content: Content, mods?: Modifiers): number {
  const armor = equipped.armor ? armorOf(equipped.armor, content) : undefined;
  const tooHeavy = armor !== undefined && armor.strMinimum > sheet.abilities.str && !traitOf(mods, 'striding');
  const unarmored = armor === undefined && !equipped.shield ? sheet.unarmoredMovement : 0;
  return Math.max(0, sheet.speed + unarmored - (tooHeavy ? 10 : 0) - (armor?.category === 'heavy' ? quickFeet(sheet.features) : 0));
}

/** Maximum Hit Points, including the bonus from Aid. */
export function hitPointMaximum(sheet: CharacterSheet, longEffects: readonly LongEffect[]): number {
  return sheet.hpMax + sum(longEffects.map((effect) => ('hpBonus' in effect ? effect.hpBonus : 0)));
}

/** Picks the best armor the character is trained in, and a shield if there is one and both hands allow. */
function autoEquip(sheet: CharacterSheet, inventory: readonly InventoryItem[], content: Content): Character['equipped'] {
  let best: ArmorDef | undefined;
  let hasShield = false;
  for (const item of inventory) {
    const armor = armorOf(item, content);
    if (!armor) continue;
    if (armor.category === 'shield') hasShield = sheet.armorTraining.includes('shield');
    else if (
      sheet.armorTraining.includes(armor.category) &&
      armorAc(armor, sheet.abilityModifiers.dex, false) > armorAc(best, sheet.abilityModifiers.dex, false)
    ) {
      best = armor;
    }
  }
  return { ...(best ? { armor: best.index } : {}), shield: hasShield };
}

/**
 * What reaches a character's numbers from outside its build, summed up
 * (modifiers.ts). Each source adds its part here and nowhere else: gear that
 * is worn, lasting states that wear the character down.
 */
export function characterModifiers(character: Character, content: Content): Modifiers {
  return exhausted(gearModifiers(character, content), character.exhaustion);
}

/**
 * Adds levels of Exhaustion to the character, or takes them off with a
 * negative number. The sixth level kills. Returns the level it has now.
 */
export function exhaust(character: Character, levels: number): number {
  const level = Math.max(0, Math.min(DEADLY_EXHAUSTION, (character.exhaustion ?? 0) + levels));
  if (level > 0) character.exhaustion = level;
  else delete character.exhaustion;
  if (level >= DEADLY_EXHAUSTION) {
    character.hp = 0;
    character.dead = true;
  }
  return level;
}

/**
 * The sheet of a character as it stands: what its build gives, with what it
 * wears and suffers. Whoever has the character asks here; `deriveSheet` is for
 * a build that is nobody's yet (creation, validation, a level-up being tried).
 */
export function sheetOf(character: Character, content: Content): CharacterSheet {
  const gear = gearModifiers(character, content);
  // What lasts the day reaches the sheet too: the immunities of Heroes' Feast hold on the road as in a fight.
  const lasting = effectMods(character.longEffects);
  return deriveSheet(character.build, content, lasting.length > 0 ? combine([gear, ...lasting]) : gear, gearLent(character, content));
}

/** After a change of what the character wears or is bound to: Hit Points above a maximum that fell are gone. */
function fitHitPoints(character: Character, content: Content): void {
  character.hp = Math.min(character.hp, hitPointMaximum(sheetOf(character, content), character.longEffects));
}

/** Creates a ready-to-play character from a valid build. Throws BuildError otherwise. */
/** What the Assassin's Tools of a Rogue are; they go into the pack with the subclass. */
export const ASSASSINS_TOOLS = ['disguise-kit', 'poisoners-kit'] as const;
const assassinsTools = (build: CharacterBuild): Array<{ index: string; count: number }> => (classesOf(build).some((part) => part.subclassId === 'assassin') ? ASSASSINS_TOOLS.map((index) => ({ index, count: 1 })) : []);

export function createCharacter(id: string, build: CharacterBuild, content: Content): Character {
  const issues = validateBuild(build, content);
  if (issues.length > 0) throw new BuildError(issues);
  const sheet = deriveSheet(build, content);
  const cls = CLASSES[build.classId];
  const background = BACKGROUNDS[build.backgroundId];
  const kit = cls.kits.find((option) => option.id === (build.kit ?? 'a'))!;
  const inventory: InventoryItem[] = [];
  addItems(inventory, kit.items);
  if (kit.chosenTool && build.classTools?.[0]) addItems(inventory, [{ index: build.classTools[0], count: 1 }]);
  addItems(inventory, assassinsTools(build));
  let gp = kit.gp;
  if ((build.backgroundKit ?? 'kit') === 'kit') {
    addItems(inventory, background.kit.items);
    const picked = backgroundPick(background, build.backgroundTool);
    if (picked) addItems(inventory, [{ index: picked, count: 1 }]);
    gp += background.kit.gp;
  } else {
    gp += background.gold;
  }
  return {
    id,
    build: structuredClone(build),
    xp: XP_FOR_LEVEL[sheet.level] ?? 0,
    hp: sheet.hpMax,
    tempHp: 0,
    hitDiceSpent: 0,
    slotsUsed: [],
    resourcesUsed: {},
    inventory,
    gp,
    equipped: autoEquip(sheet, inventory, content),
    deathSaves: { successes: 0, failures: 0 },
    dead: false,
    heroicInspiration: 0,
    longEffects: [],
    settings: {
      autoOpportunityAttack: true,
      autoShield: true,
      autoTacticalMind: true,
      autoInspiration: true,
      autoIndomitable: true,
      autoUncannyDodge: true,
      autoDeflectAttacks: true,
      autoRetaliation: true,
      autoCuttingWords: true,
      autoDarkOnesLuck: true,
      autoHellishRebuke: true,
    },
  };
}

export class CharacterError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'CharacterError';
  }
}

/**
 * Puts on a thing from the bag, or takes it off: armor, a shield, or a magic
 * item that is worn. The one door for everything a character has on. Changes
 * the character in place.
 */
export function wear(character: Character, key: string, on: boolean, content: Content): void {
  holdFast(character, parted(character, key, on, content), content);
  putOn(character, key, on, content);
  fitHitPoints(character, content);
}

/** The cursed items the character is attuned to: none of them is let go of until the curse is broken (`liftCurses`). */
export const cursedBonds = (character: Pick<Character, 'attuned'>, content: Content): string[] =>
  (character.attuned ?? []).filter((key) => content.magicItem?.(itemRef(key).index)?.curse);

/** What the character would have on no longer after putting this on or taking it off: the thing itself, or the armor or the shield it takes the place of. */
function parted(character: Character, key: string, on: boolean, content: Content): string | undefined {
  if (!on) return key;
  const armor = armorOf(key, content);
  if (!armor) return undefined;
  const worn = armor.category === 'shield' ? magicShield(character, content) : character.equipped.armor;
  return worn === key ? undefined : worn;
}

/** Refuses to part the character from a cursed item it is attuned to. */
function holdFast(character: Character, key: string | undefined, content: Content): void {
  if (key === undefined || !cursedBonds(character, content).includes(key)) return;
  const name = itemTitle(key, content);
  throw new CharacterError('cursed', `${name} is cursed: ${character.build.name} cannot take it off or end the bond with it until Remove Curse or the like breaks the curse`);
}

/**
 * Lifts what curses the character: the curses it bears, and the bond with
 * every cursed item it is attuned to (the item keeps its curse, and can now
 * be taken off and given away). Changes the character in place; returns the
 * names of what was lifted, empty when nothing was.
 */
export function liftCurses(character: Character, content: Content): string[] {
  const bonds = cursedBonds(character, content);
  const lifted = [...(character.curses ?? []).map((curse) => CURSES[curse.id].name), ...bonds.map((key) => itemTitle(key, content))];
  delete character.curses;
  if (bonds.length > 0) {
    const left = (character.attuned ?? []).filter((key) => !bonds.includes(key));
    if (left.length > 0) character.attuned = left;
    else delete character.attuned;
    fitHitPoints(character, content);
  }
  return lifted;
}

function putOn(character: Character, key: string, on: boolean, content: Content): void {
  const { equipped } = character;
  const name = itemTitle(key, content);
  if (on && !character.inventory.some((item) => itemKey(item) === key && item.count > 0)) throw new CharacterError('not-owned', `${name} is not in the inventory`);
  const armor = armorOf(key, content);
  const magic = content.magicItem?.(itemRef(key).index);
  const worn = (equipped.worn ?? []).filter((other) => other !== key);
  const slotOf = (other: string): MagicSlot | undefined => content.magicItem?.(itemRef(other).index)?.slot;
  const keep = (keys: string[]): void => {
    if (keys.length > 0) equipped.worn = keys;
    else delete equipped.worn;
  };
  if (armor) {
    const training = armor.category === 'shield' ? 'shields' : `${armor.category} armor`;
    if (on && !trainedFor(sheetOf(character, content).armorTraining, key, armor, content)) throw new CharacterError('no-training', `${character.build.name} has no training with ${training}`);
    if (armor.category === 'shield') {
      // One shield at a time: the plain one, or the magic one that is named among what is worn.
      const others = worn.filter((other) => slotOf(other) !== 'shield');
      if (on) keep(magic ? [...others, key] : others);
      else if (magicShield(character, content) === (magic ? key : undefined)) keep(others);
      else return;
      equipped.shield = on;
    } else if (on) equipped.armor = key;
    else if (equipped.armor === key) delete equipped.armor;
    return;
  }
  const room = magic ? WORN_ROOM[magic.slot] : undefined;
  if (!magic || !room) throw new CharacterError('not-worn', `${name} is not something to put on`);
  if (on) {
    const there = inTheWay(character, key, content);
    if (there.length > 0) throw new CharacterError('no-room', `${character.build.name} already wears ${there.map((other) => itemTitle(other, content)).join(' and ')}: take ${room > 1 ? 'one' : 'it'} off first`);
    worn.push(key);
  }
  keep(worn);
}

/** Wears armor or a shield from the inventory, or takes it off: the message players have always sent. */
export function equip(character: Character, change: { armor?: string | null; shield?: boolean }, content: Content): void {
  if (change.armor === null) {
    holdFast(character, character.equipped.armor, content);
    delete character.equipped.armor;
  } else if (change.armor !== undefined) {
    if (armorOf(change.armor, content)?.category === 'shield' || !armorOf(change.armor, content)) throw new CharacterError('not-armor', `"${change.armor}" is not armor`);
    wear(character, change.armor, true, content);
  }
  if (change.shield === true) wear(character, 'shield', true, content);
  else if (change.shield === false) wear(character, magicShield(character, content) ?? 'shield', false, content);
}

/** Why the item will not bind to the character, when it binds only to some; the bond with the item it names in `orWith` opens it to anybody. */
function bondBar(character: Character, sheet: CharacterSheet, need: NonNullable<MagicItemDef['attunement']>, content: Content): { code: string; whom: string } | undefined {
  if (need === true) return undefined;
  if (need.orWith !== undefined && character.attuned?.some((key) => itemRef(key).index === need.orWith)) return undefined;
  const orWith = need.orWith ? `, or to someone attuned to a ${content.itemName?.(need.orWith) ?? title(need.orWith)}` : '';
  if (need.classes && !sheetClasses(sheet).some((part) => need.classes!.includes(part.classId))) return { code: 'wrong-class', whom: `a ${need.classes.map(title).join(' or a ')}${orWith}` };
  if (need.species && !need.species.includes(sheet.speciesId)) return { code: 'wrong-species', whom: `a ${need.species.map(title).join(' or a ')}${orWith}` };
  if (need.caster && !sheet.spellcasting) return { code: 'no-spellcasting', whom: `someone who casts spells${orWith}` };
  return undefined;
}

/**
 * Binds the character to a magic item that asks for Attunement, or ends the
 * bond. With `when` "rest" the bond forms over the next Short Rest, as the
 * rulebook has it; ending one takes no time here.
 */
export function attune(character: Character, key: string, on: boolean, content: Content, when: 'now' | 'rest' = 'now'): void {
  const others = (keys: string[] | undefined): string[] => (keys ?? []).filter((other) => other !== key);
  const set = (field: 'attuned' | 'attuning', keys: string[]): void => {
    if (keys.length > 0) character[field] = keys;
    else delete character[field];
  };
  const attuned = others(character.attuned);
  const attuning = others(character.attuning);
  if (!on) holdFast(character, key, content);
  if (on) {
    const name = itemTitle(key, content);
    const index = itemRef(key).index;
    const need = content.magicItem?.(index)?.attunement;
    if (!character.inventory.some((item) => itemKey(item) === key && item.count > 0)) throw new CharacterError('not-owned', `${name} is not in the inventory`);
    if (!need) throw new CharacterError('no-attunement', `${name} needs no Attunement`);
    const barred = bondBar(character, sheetOf(character, content), need, content);
    if (barred) throw new CharacterError(barred.code, `${name} binds only to ${barred.whom}`);
    if ([...attuned, ...attuning].some((other) => itemRef(other).index === index)) throw new CharacterError('same-item', `${character.build.name} is already attuned to another ${content.itemName?.(index) ?? index}`);
    const limit = attunementLimit(sheetOf(character, content).features);
    if (attuned.length + attuning.length >= limit) throw new CharacterError('attunement-full', `${character.build.name} is attuned to ${limit} magic items already: end one bond first`);
    // A bond that stands is not made again.
    if (character.attuned?.includes(key)) return;
    (when === 'rest' ? attuning : attuned).push(key);
  }
  set('attuned', attuned);
  set('attuning', attuning);
  fitHitPoints(character, content);
}

/** After things left the bag: what is gone is neither worn nor bound any longer, what it had spent is forgotten, and the numbers follow. */
export function settleGear(character: Character, content: Content): void {
  dropUnowned(character, content);
  for (const id of Object.keys(character.resourcesUsed)) {
    const key = gearUseKey(id);
    if (key !== undefined && !character.inventory.some((item) => item.count > 0 && itemKey(item) === key)) delete character.resourcesUsed[id];
  }
  for (const key of Object.keys(character.stored ?? {})) {
    if (!character.inventory.some((item) => item.count > 0 && itemKey(item) === key)) delete character.stored![key];
  }
  if (character.stored && Object.keys(character.stored).length === 0) delete character.stored;
  fitHitPoints(character, content);
}

/**
 * The charges a magic item has spent go with it to its new owner, and so do
 * the spells that wait in it. For an item that has left the giver's bag
 * altogether, before `settleGear` forgets what it had spent.
 */
export function passUses(giver: Character, taker: Character, key: string): void {
  if (giver.inventory.some((item) => item.count > 0 && itemKey(item) === key)) return;
  for (const [id, used] of Object.entries(giver.resourcesUsed)) {
    if (gearUseKey(id) !== key) continue;
    taker.resourcesUsed[id] = (taker.resourcesUsed[id] ?? 0) + used;
    delete giver.resourcesUsed[id];
  }
  const kept = giver.stored?.[key];
  if (kept?.length) (taker.stored ??= {})[key] = [...(taker.stored[key] ?? []), ...kept];
  delete giver.stored?.[key];
}

/** An item that holds spells, as its owner's screen shows it. */
export interface StoredView {
  name: string;
  max: number;
  room: number;
  spells: Array<{ spell: string; name: string; level: number }>;
}

export function storedView(store: SpellStore, kept: readonly StoredSpell[] | undefined, content: Content): StoredView {
  return {
    name: store.item,
    max: store.max,
    room: roomIn(store, kept),
    spells: (kept ?? []).map((spell) => ({ spell: spell.spell, name: content.spell(spell.spell)?.name ?? title(spell.spell), level: spell.level })),
  };
}

/** A rest completes the bonds that were forming, and says with which items. */
export function settleAttunement(character: Character): string[] {
  const formed = character.attuning ?? [];
  if (formed.length > 0) character.attuned = [...(character.attuned ?? []), ...formed];
  delete character.attuning;
  return formed;
}

/**
 * A thing as it goes into this character's bag. A magic item that can be made
 * from several plain pieces has to say which: where the giver does not, it is
 * the kind of weapon the character fights with, or of armor it wears.
 *
 * `orElse`: for a gift that must not fail (a reward that is written down), the
 * companions whose kit decides where the character's own does not; where
 * nobody's does, the item is the first piece it can be made from.
 */
export function asCarried<T extends Pick<InventoryItem, 'index' | 'base'>>(character: Character, item: T, content: Content, orElse?: { companions: readonly Character[] }): T {
  // A Spell Scroll is the scroll of one spell, and says which.
  if (item.index === SPELL_SCROLL) {
    if (item.base === undefined) throw new CharacterError('needs-base', 'A Spell Scroll bears one spell: name its index in "base" (for example "magic-missile")');
    if (!scrollOf(item, content)) throw new CharacterError('bad-base', `"${item.base}" is not a spell of the rules: a Spell Scroll bears a spell by its index, such as "magic-missile"`);
    return item;
  }
  const bases = content.magicItem?.(item.index)?.bases;
  const { base: _given, ...bare } = item;
  if (!bases || bases.length === 1) {
    if (item.base !== undefined && item.base !== bases?.[0]) throw new CharacterError('no-base', `"${item.index}" is not made from another piece: leave "base" out`);
    return bare as T;
  }
  const name = content.itemName?.(item.index) ?? item.index;
  if (item.base !== undefined) {
    if (!bases.includes(item.base)) throw new CharacterError('bad-base', `${name} cannot be made from "${item.base}": choose one of ${bases.join(', ')}`);
    return item;
  }
  // What someone wears comes before what is only in the bag.
  const kinds = [character, ...(orElse?.companions ?? [])].flatMap((owner) =>
    [...(owner.equipped.armor ? [armorOf(owner.equipped.armor, content)] : []), ...owner.inventory.map((carried) => weaponOf(carried, content) ?? armorOf(carried, content))].flatMap((piece) =>
      // Magic ammunition is what a weapon someone carries shoots.
      piece ? [piece.base ?? piece.index, ...('ammunition' in piece && piece.ammunition ? [piece.ammunition] : [])] : [],
    ),
  );
  const base = kinds.find((kind) => bases.includes(kind)) ?? (orElse ? bases[0] : undefined);
  if (!base) throw new CharacterError('needs-base', `${name} is made from a plain piece: say which in "base" (${bases.slice(0, 6).join(', ')}${bases.length > 6 ? ', ...' : ''})`);
  return { ...item, base };
}

export function canLevelUp(character: Character): boolean {
  const next = character.build.level + 1;
  return !character.dead && next <= MAX_LEVEL && character.xp >= (XP_FOR_LEVEL[next] ?? Infinity);
}

/** Rules the game did not always check: a character that broke one of them before it did goes on as it is. */
const GRANDFATHERED: readonly string[] = ['mastery-ranged', 'cantrip-known'];

/**
 * Raises the character one level. `choices` carries the build fields the new
 * level changes, for example a longer spellbook or the Scholar skill. Its
 * `classId` says which class the level is in, where that is not the first
 * one; the choices are then those of that class. A class the character does
 * not have yet is taken up with it (`nextClasses`).
 */
export function levelUp(character: Character, choices: Partial<CharacterBuild>, content: Content): Character {
  if (character.build.level >= MAX_LEVEL) {
    throw new CharacterError('max-level', `Level ${MAX_LEVEL} is the highest level supported so far`);
  }
  const { classId = character.build.classId, speciesId, lineage, backgroundId, baseAbilities, abilityMethod, backgroundIncreases, level, classes, subclassId, ...allowed } = choices;
  if (!isClassId(classId)) throw new BuildError([{ field: 'classId', code: 'class-unknown', message: `Unknown class "${classId as string}"` }]);
  /** The class that gains the level, as it was and as it becomes. */
  const was = classPart(character.build, classId);
  const next = was.level + 1;
  const risen: CharacterBuild = {
    ...was,
    ...allowed,
    // The subclass is chosen once, on reaching its level.
    ...(next === SUBCLASS_LEVEL && subclassId !== undefined ? { subclassId } : {}),
    level: next,
  };
  const build = withPart(character.build, risen);
  // What a character made under looser rules already had does not hold it back from its next level.
  const old = validateBuild(character.build, content);
  const issues = validateBuild(build, content).filter(({ field, code }) => !(GRANDFATHERED.includes(code) && old.some((issue) => issue.field === field && issue.code === code)));
  // A level adds spells to the spellbook; it never takes one out.
  if ((was.spellbook ?? []).some((index) => !(risen.spellbook ?? []).includes(index))) {
    issues.push({ field: 'spellbook', code: 'spellbook-kept', message: 'The spellbook keeps every spell it already holds' });
  }
  if (issues.length > 0) throw new BuildError(issues);
  const before = sheetOf(character, content);
  const after = sheetOf({ ...character, build }, content);
  const inventory = structuredClone(character.inventory);
  if (next === SUBCLASS_LEVEL) addItems(inventory, assassinsTools(risen).filter(({ index }) => !inventory.some((item) => item.index === index && item.count > 0)));
  return {
    ...structuredClone(character),
    inventory,
    build: structuredClone(build),
    hp: character.hp + (after.hpMax - before.hpMax),
    xp: Math.max(character.xp, XP_FOR_LEVEL[build.level] ?? 0),
  };
}

/**
 * Which build fields a level-up asks the player about. At level 3 the other
 * fields depend on the subclass: pass the build with the `subclassId` being
 * considered to see them; without one they are those of the class's first subclass.
 * `classId`: the class the level is in, the first one when left out.
 */
export function levelUpChoices(whole: CharacterBuild, classId: ClassId = whole.classId): Array<keyof CharacterBuild> {
  if (whole.level >= MAX_LEVEL || !isClassId(classId)) return [];
  const build = classPart(whole, classId);
  const next = build.level + 1;
  const fresh = build.level === 0;
  const cls = CLASSES[build.classId];
  const before: Partial<ClassLevel> = fresh ? {} : classLevel(build.classId, build.level);
  const after = classLevel(build.classId, next);
  const gained = featuresAtLevel(build.classId, next, build.subclassId).filter(
    (feature) => !featuresAtLevel(build.classId, build.level, build.subclassId).includes(feature),
  );
  const fields: Array<keyof CharacterBuild> = [];
  // A class taken up now asks for what it gives a character that already has one.
  if (fresh) {
    if (MULTICLASSING[build.classId].skills) fields.push('classSkills');
    if (MULTICLASSING[build.classId].toolChoices) fields.push('classTools');
    if (gained.includes('divine-order')) fields.push('divineOrder');
    if (gained.includes('primal-order')) fields.push('primalOrder');
  }
  if (next === SUBCLASS_LEVEL && cls.subclasses.length > 1) fields.push('subclassId');
  if (cls.featLevels.includes(next)) fields.push('feats');
  if (expertiseCount(build.classId, next) > expertiseCount(build.classId, build.level)) fields.push('expertise');
  if ((after.weaponMasteries ?? 0) > (before.weaponMasteries ?? 0)) fields.push('weaponMasteries');
  if (gained.includes('fighting-style')) fields.push('fightingStyle');
  if (gained.includes('primal-knowledge')) fields.push('primalSkill');
  if (gained.includes('hunters-prey')) fields.push('huntersPrey');
  if (gained.includes('primal-companion')) fields.push('companion');
  if (gained.includes('defensive-tactics')) fields.push('defensiveTactics');
  if (gained.includes('scholar')) fields.push('scholarSkill');
  if (gained.includes('additional-fighting-style')) fields.push('additionalFightingStyle');
  if (gained.includes('blessed-strikes')) fields.push('blessedStrikes');
  if (bonusChoice(SKILL_FEATURES, gained)) fields.push('bonusSkills');
  if (bonusChoice(TOOL_FEATURES, gained)) fields.push('bonusTools');
  // A Battle Master learns maneuvers at levels 3, 7 and 10, and can swap one then.
  if (featuresAtLevel(build.classId, next, build.subclassId).includes('combat-superiority') && combatSuperiority(next).maneuvers > (build.level >= SUBCLASS_LEVEL ? combatSuperiority(build.level).maneuvers : 0)) fields.push('maneuvers');
  if (gained.includes('elemental-fury')) fields.push('elementalFury');
  if (gained.includes('circle-of-the-land-spells')) fields.push('landType');
  if (gained.includes('elemental-affinity')) fields.push('elementalAffinity');
  if (gained.includes('fiendish-resilience')) fields.push('fiendishResilience');
  if (gained.includes('magical-discoveries')) fields.push('magicalDiscoveries');
  if (gained.includes('mystic-arcanum')) fields.push('mysticArcanum');
  if (gained.includes('spell-mastery')) fields.push('spellMastery');
  if (gained.includes('signature-spells')) fields.push('signatureSpells');
  if (build.classId === 'warlock' && mysticArcanaLevels(next).length > mysticArcanaLevels(build.level).length) fields.push('mysticArcana');
  // More forms, or stronger ones: a Moon Druid's Challenge Rating limit rises at levels 3, 6, 9 and 12.
  const stronger = build.classId === 'druid' && (after.wildShapeForms ?? 0) > 0 && wildShapeCr(next, build.subclassId) > wildShapeCr(build.level, build.subclassId);
  if ((after.wildShapeForms ?? 0) > (before.wildShapeForms ?? 0) || stronger) fields.push('wildShapeForms');
  if ((after.metamagic ?? 0) > (before.metamagic ?? 0)) fields.push('metamagic');
  // A Warlock can also swap one invocation at every level.
  if (after.invocations !== undefined) fields.push('invocations');
  const magic = castingAt(build.classId, next, build.subclassId);
  if ((magic?.cantrips ?? 0) > (fresh ? 0 : (castingAt(build.classId, build.level, build.subclassId)?.cantrips ?? 0))) fields.push('cantrips');
  if (build.classId === 'wizard') fields.push('spellbook');
  if (magic) fields.push('preparedSpells');
  return fields;
}

/** A class the next level can be in, with the build fields it asks the player about. */
export interface LevelUpClass extends ClassOption {
  fields: Array<keyof CharacterBuild>;
}

/** What the character's next level can be in, for a table that lets a character take several classes. */
export const levelUpClasses = (character: Character): LevelUpClass[] =>
  nextClasses(character.build, finalAbilities(character.build)).map((option) => ({ ...option, fields: levelUpChoices(character.build, option.classId) }));

/* ------------------------------------------------------------------ */
/* Weapon attacks                                                       */
/* ------------------------------------------------------------------ */

export interface WeaponAttack {
  /** The weapon's index (for a magic weapon its key in the bag: "weapon-1:longsword"), or "unarmed". */
  weapon: string;
  /** A magic weapon: the plain weapon it is made from, for its picture. */
  made?: string;
  name: string;
  ability: Ability;
  attackBonus: number;
  /** Damage dice without the modifier. */
  damageDice: string;
  damageModifier: number;
  damageType: DamageType;
  proficient: boolean;
  /** True when the character can use the weapon's mastery property. */
  mastery: boolean;
}

export const UNARMED = 'unarmed';
/** A Soulknife's Psychic Blade: a weapon of the mind, always at hand, one for each hand. */
export const PSYCHIC_BLADE: WeaponDef = {
  index: 'psychic-blade',
  name: 'Psychic Blade',
  category: 'simple',
  ranged: false,
  damageDice: '1d6',
  damageType: 'psychic',
  properties: ['finesse', 'thrown', 'light'],
  mastery: 'vex',
  range: { normal: 60, long: 120 },
};
/**
 * An Improvised Weapon: a chair leg, a bottle, a stone. Something is always
 * at hand, so nobody carries it: an attack names it as it names `UNARMED`.
 * Only a Tavern Brawler is trained with it.
 */
export const IMPROVISED: WeaponDef = {
  index: 'improvised-weapon',
  name: 'Improvised Weapon',
  category: 'simple',
  ranged: false,
  damageDice: '1d4',
  damageType: 'bludgeoning',
  properties: ['thrown'],
  range: { normal: 20, long: 60 },
};
/** The second blade, thrown or thrust with a Bonus Action, has a smaller die. */
export const PSYCHIC_BLADE_OFFHAND = '1d4';
/** Weapons the Shillelagh cantrip works on. */
export const SHILLELAGH_WEAPONS: readonly string[] = ['club', 'quarterstaff'];

/** Average of a plain dice expression such as "1d8" or "2d6". */
function averageOf(dice: string): number {
  const match = /^(\d+)d(\d+)$/.exec(dice);
  return match ? (Number(match[1]) * (Number(match[2]) + 1)) / 2 : Number(dice) || 0;
}

/** Attack and damage numbers for one way of using a weapon. */
/**
 * The damage of an Unarmed Strike: 1, or the biggest die the character has for
 * it: Martial Arts, Unarmed Fighting (a d8 without a Shield in hand, else a d6)
 * or Tavern Brawler's d4. A Bard of the College of Dance rolls the Bardic
 * Inspiration die.
 */
function unarmedDice(sheet: CharacterSheet, martialArts: boolean, shield: boolean, dancing = false): string {
  const sides = Math.max(
    dancing ? sheet.inspirationDie : 0,
    martialArts ? sheet.martialArtsDie : 0,
    sheet.fightingStyles.includes('unarmed-fighting') ? (shield ? 6 : 8) : 0,
    sheet.feats.includes('tavern-brawler') ? 4 : 0,
  );
  return sides > 0 ? `1d${sides}` : '1';
}

export function weaponAttack(
  sheet: CharacterSheet,
  weapon: WeaponDef | typeof UNARMED,
  options: {
    twoHanded?: boolean;
    /** The character wears no armor and carries no shield, so the Monk's Martial Arts applies. */
    unarmored?: boolean;
    /** The Shillelagh cantrip is on the character's Club or Quarterstaff. */
    shillelagh?: boolean;
    /** The character holds a Shield (Unarmed Fighting has a smaller die then). */
    shield?: boolean;
  } = {},
): WeaponAttack {
  const mods = sheet.abilityModifiers;
  const pb = sheet.proficiencyBonus;
  // Martial Arts: Dexterity instead of Strength, and the Martial Arts die instead of a smaller damage die.
  const martialArts = sheet.martialArtsDie > 0 && options.unarmored === true;
  // Dazzling Footwork, Bardic Damage: the same for a dancing Bard's Unarmed Strike, with the Bardic Inspiration die.
  const dancing = sheet.features.includes('dazzling-footwork') && options.unarmored === true;
  const nimble: Ability = (martialArts || dancing) && mods.dex > mods.str ? 'dex' : 'str';
  if (weapon === UNARMED) {
    return {
      weapon: UNARMED,
      name: 'Unarmed Strike',
      ability: nimble,
      attackBonus: mods[nimble] + pb,
      damageDice: unarmedDice(sheet, martialArts, options.shield === true, dancing),
      damageModifier: mods[nimble],
      damageType: 'bludgeoning',
      proficient: true,
      mastery: false,
    };
  }
  let ability: Ability = weapon.ranged ? 'dex' : 'str';
  if (weapon.properties.includes('finesse') && mods.dex > mods.str) ability = 'dex';
  if (martialArts && isMonkWeapon(weapon)) ability = nimble;
  // Pact of the Blade: proficiency with the bonded weapon, and Charisma in place of Strength or Dexterity.
  const pact = sheet.pactWeapon === weaponKind(weapon);
  if (pact && mods.cha > mods[ability]) ability = 'cha';
  const shillelagh = options.shillelagh === true && !weapon.ranged && SHILLELAGH_WEAPONS.includes(weaponKind(weapon));
  // The ability of whoever gave the spell: a Wizard's Intelligence does nothing for a Shillelagh its Druid levels know.
  const branch = sheet.spells.find((spell) => spell.index === 'shillelagh')?.ability ?? sheet.spellcasting?.ability;
  if (shillelagh && branch && mods[branch] > mods[ability]) ability = branch;
  const proficient =
    weapon.index === IMPROVISED.index
      ? sheet.feats.includes('tavern-brawler')
      : pact || isProficientWithWeapon(sheet.weaponTraining, weapon) || (sheet.weaponProficiencies?.includes(weaponKind(weapon)) ?? false);
  const archery = sheet.fightingStyles.includes('archery') && weapon.ranged ? 2 : 0;
  const twoHanded = options.twoHanded === true && weapon.versatileDice !== undefined;
  let damageDice = twoHanded ? weapon.versatileDice! : weapon.damageDice;
  if (martialArts && isMonkWeapon(weapon) && averageOf(`1d${sheet.martialArtsDie}`) > averageOf(damageDice)) {
    damageDice = `1d${sheet.martialArtsDie}`;
  }
  if (shillelagh) damageDice = `1d${sheet.level >= 11 ? 12 : sheet.level >= 5 ? 10 : 8}`;
  return {
    weapon: weapon.index,
    ...(weapon.base ? { made: weapon.base } : {}),
    name: weapon.name,
    ability,
    attackBonus: mods[ability] + (proficient ? pb : 0) + archery + (weapon.magic?.bonus ?? 0),
    damageDice,
    damageModifier: mods[ability],
    damageType: weapon.damageType,
    proficient,
    mastery: weapon.mastery !== undefined && sheet.weaponMasteries.includes(weaponKind(weapon)),
  };
}

/* ------------------------------------------------------------------ */
/* View: the full computed sheet a client shows                         */
/* ------------------------------------------------------------------ */

export interface CharacterView {
  id: string;
  /** The choices the sheet is derived from: what a level-up or a change of prepared spells starts from. */
  build: CharacterBuild;
  /** With `canLevelUp`: the build fields the next level asks the player about. */
  levelUpFields?: Array<keyof CharacterBuild>;
  /** With `canLevelUp`, at a table that lets a character take several classes: what the next level can be in, each with the build fields it asks about. */
  levelUpClasses?: LevelUpClass[];
  sheet: CharacterSheet;
  armorClass: number;
  /** Where `armorClass` comes from: the parts add up to it. */
  armorClassFrom?: ArmorClassFrom;
  /** The character's features that work only without armor, when it has any. */
  unarmored?: UnarmoredFeatureView[];
  speed: number;
  hp: number;
  hpMax: number;
  tempHp: number;
  hitDiceLeft: number;
  /** Of a character of several classes: the sides of each Hit Point Die it has left, in the order they are spent. */
  hitDice?: number[];
  /** Remaining spell slots; index 0 is level 1. */
  slots: number[];
  /** Remaining uses of each limited feature. */
  resources: Record<string, number>;
  /** Of those that are spent: the Long Rests one takes to come back, where the next one is not enough. */
  waits?: Record<string, number>;
  attacks: WeaponAttack[];
  inventory: InventoryView[];
  gp: number;
  equipped: Character['equipped'];
  /** The keys of the magic items the character is attuned to, those whose bond the next rest completes, and how many bonds one character can hold. */
  attunement: { attuned: string[]; forming: string[]; limit: number };
  xp: number;
  /** Experience Points needed for the next level, when there is one. */
  xpForNextLevel?: number;
  canLevelUp: boolean;
  deathSaves: Character['deathSaves'];
  dead: boolean;
  /** Levels of Exhaustion the character has; not there without any. */
  exhaustion?: number;
  /** Days in a row without food, and a last day without water; not there where the character ate and drank, or the table does not count. */
  hunger?: number;
  thirst?: true;
  /** The curses on the character, each by its name and by what laid it; `lost` is what Mummy Rot has taken off the Hit Point maximum so far. Not there without any. */
  curses?: Array<CurseState & { name: string }>;
  /** Where the table counts Carrying Capacity: the pounds carried and the most the character can carry. Whoever shows the view adds it. */
  load?: { carried: number; capacity: number };
  heroicInspiration: number;
  portent?: number[];
  /** Outside a fight: the spells the character can cast, each with how. Filled in by `withUsesOutside`. */
  /** The creatures that stay with the character between fights; left out when it has none. */
  companions?: CompanionView[];
  casts?: OutsideCast[];
  /** Outside a fight, at a table with the spell components rule: the spells the character knows and cannot cast for want of their components. Filled in by `withUsesOutside`; in a fight the turn's options have the list. */
  lacking?: LackingSpell[];
  /** Outside a fight: the spells the character's magic items can cast, each with the item in `from`. Filled in by `withUsesOutside`. */
  itemCasts?: OutsideCast[];
  /** Outside a fight: what else the character's magic items can do for it now (a Pearl of Power). Filled in by `withUsesOutside`. */
  itemPowers?: PowerOption[];
  /** The charges of the magic items in the bag that hold some, by the key of the bag entry. */
  charges?: Record<string, { left: number; max: number }>;
  /** The magic items in the bag that hold spells cast into them, by the key of the bag entry: the levels they hold in all, the room that is left, and the spells that wait there. */
  stored?: Record<string, StoredView>;
  /** Where the character could cast a spell of its own to have it wait: its items and those of its friends that have room. Filled in by `withUsesOutside`; in a fight the turn's options have the list. */
  storing?: StoreOption[];
  /** The spells that go on between fights, the character's own and those of others on it; `by` is who cast each. Not there without any. */
  running?: Array<RunningSpell & { by: string }>;
  longEffects: LongEffect[];
  /**
   * Outside a fight: the conditions the character feels, each with what ends
   * it. A poison that still waits is not among them, and no saving throw DC
   * is. In a fight the combat view has them.
   */
  conditions?: Array<Pick<LastingCondition, 'id' | 'source' | 'ends' | 'rides' | 'wakes' | 'slows'>>;
  settings: CharacterSettings;
  /** The settings that mean something for this character, each with its current state. */
  automatic: AutomaticView[];
  /** At a table with the spell components rule, for whoever casts: whether a turn ends with a hand empty, with the default of the class worked in (`withComponentUses`). */
  emptyHand?: boolean;
  /** The character may change prepared spells now: all of them, or one. */
  spellChange?: 'all' | 'one';
  /** Of a character of several classes that may: whose spells can be changed, and how many. */
  spellChanges?: Array<{ classId: ClassId; how: 'all' | 'one' }>;
  /** Build choices the last rest opened again. */
  restChoices?: RestChoice[];
  /** Fast Crafting: what the character can make now, and the item it made after its last Long Rest. */
  crafting?: { options?: string[]; item?: string };
}

export function remainingSlots(sheet: CharacterSheet, slotsUsed: readonly number[]): number[] {
  return (sheet.spellcasting?.slotsMax ?? []).map((max, index) => Math.max(0, max - (slotsUsed[index] ?? 0)));
}

export function remainingResources(sheet: CharacterSheet, used: Readonly<Record<string, number>>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(usesMax(sheet)).map(([id, max]) => [id, Math.max(0, max - (used[id] ?? 0))]),
  );
}

/** Everything the character counts down: the uses of its features and what its magic items hold. */
export const usesMax = (sheet: CharacterSheet): Readonly<Record<string, number>> => (sheet.gearUses ? { ...sheet.resourcesMax, ...sheet.gearUses } : sheet.resourcesMax);

/**
 * A spell as its caster can use it when no fight is on. The rules engine
 * applies a few of them out there: healing, what ends a condition, what lasts
 * the day. The rest are cast in the story: the slot is spent and the GM tells
 * what comes of it.
 */
export interface OutsideCast {
  spell: string;
  /** Slot levels that can pay for it right now; empty for a cantrip. */
  slotLevels: number[];
  /** It can be cast without a slot right now: a cantrip, a Ritual, a free casting, an invocation. Send `free: true`. */
  free?: true;
  /**
   * The casting without a slot is a Ritual: ten minutes longer, at the spell's
   * own level, on whom the spell likes. With no `slotLevels` it is the only way
   * the character casts it.
   */
  ritual?: true;
  /** The casting without a slot works on the caster alone (an invocation); with a slot the spell goes to whom it likes. */
  freeSelf?: true;
  /** The rules engine applies nothing: the GM tells what comes of it. */
  narrative?: true;
  /** Made for a fight: it deals damage or is over within a minute, and the engine applies nothing of it outside one. It can still be cast in the story. */
  fightOnly?: true;
  /**
   * For a spell the engine applies: whom it can be cast on (`ids`), whom of
   * them it would do something for right now (`useful`), and how many it
   * takes: `max`, and `perSlot` more for each slot level above its own.
   */
  targets?: { ids: string[]; useful: string[]; max: number; perSlot?: number };
  choices?: readonly string[];
  /** What a casting rolls, by the slot level spent; 0 for a casting without a slot. */
  rolls?: Record<number, RollPreview>;
  /** Cast from a magic item: send `from` with the cast, and one of `slotLevels` as the level where the item gives a choice of them. */
  from?: ItemSource;
}

/** The magic item a spell is cast from. */
export interface ItemSource {
  /** The key of its bag entry: what the `cast` command takes as `from`. */
  key: string;
  name: string;
  /** The level the item casts the spell at, where it gives no choice. */
  level: number;
  /** For an item with charges: those it has left, and what the casting takes at its lowest level; each level higher takes one more. */
  charges?: { left: number; cost: number };
  /** The charges over the lowest only add to what the spell does: whatever is chosen, it is cast at `level`. */
  sameLevel?: true;
  /** The spell was cast into the item and waits there: casting it takes it out. A command names `level` as its `slotLevel`, which tells two castings of one spell apart. */
  stored?: true;
  /** For a casting the item gives so many times between two dawns: those left today. */
  daily?: { left: number };
  /**
   * The item is a Spell Scroll: reading it uses up one of the `left` the
   * character has. `check`: the spell is above what the reader casts, and an
   * ability check against this DC decides whether it is cast at all.
   */
  scroll?: { left: number; check?: number };
}

/** A magic item in a bag, for whoever shows it. */
export interface MagicItemView {
  rarity?: string;
  slot: MagicSlot;
  /** The plain weapon or armor it is made from, for its picture: "longsword". */
  made?: string;
  /**
   * The item asks for Attunement: the character is 'attuned' to it, the bond
   * is 'forming' until the next rest, the item is 'open' to the character, or
   * it is 'barred' because it does not bind to someone like this character.
   */
  attunement?: 'attuned' | 'forming' | 'open' | 'barred';
  /** The item is worn (a ring, a cloak): `on` says whether it is, and the `equip` message with `item` changes that. */
  worn?: true;
  /** The magic works for the character right now. */
  active: boolean;
  /** What makes it magic is told in the story: the rules apply none of it. `summary` has what they do apply, if anything. */
  narrative?: true;
  /** The character is attuned to it and it turned out to be cursed: the bond does not end and the item does not come off until the curse is broken. Not there before. */
  cursed?: true;
  /** What it gives while it works, in the rulebook's words: "Armor Class +1". Empty when the rules engine applies nothing of it and the GM tells what it does. */
  summary: string[];
  /** The item is a Spell Scroll: what is on it, and what this character can do with it. */
  scroll?: ScrollView;
}

/** A Spell Scroll in a bag, for whoever shows it. */
export interface ScrollView {
  spell: string;
  level: number;
  /** The scroll's own save DC and spell attack bonus. */
  dc: number;
  attack: number;
  /** The character can read it: the spell is on its spell list. With `check`, an ability check against that DC comes first. */
  reads: boolean;
  check?: number;
  /**
   * For a Wizard, and a Wizard spell of level 1 or higher: what copying it
   * into the spellbook takes (the `copy_scroll` message does it), or in `bar`
   * why this Wizard cannot: 'known' (the spellbook has the spell), 'level'
   * (no spell slots of that level yet), 'gold'.
   */
  copy?: { gp: number; hours: number; dc: number; bar?: 'known' | 'level' | 'gold' };
}

/** What an item does for its bearer's spells, at a table with the spell components rule. */
export interface CastingUse {
  /** It stands in for Material components without a price: as a Spellcasting Focus of the bearer's, or as a Component Pouch. */
  focus?: true;
  /** The spells it is a priced Material component of, by index, and those among them the bearer knows. */
  spells?: string[];
  own?: string[];
}

export interface InventoryView extends InventoryItem {
  /** What names the item in the `equip` and `attune` messages: its index, or for a magic item made from a plain piece both ("weapon-1:longsword"). */
  key: string;
  name: string;
  /** With `wear`, and for a magic item that is worn: whether the character has it on. */
  on?: boolean;
  /** For a magic item that is worn and has no room: the keys of the worn items that have to come off first. Absent when it can go on. */
  inTheWay?: string[];
  magic?: MagicItemView;
  /** Armor and shields only. */
  armor?: Omit<ArmorDef, 'index' | 'name'>;
  /** Set when the character has the training to put the piece on. */
  wear?: 'armor' | 'shield';
  /** Set for an item that can be used outside a fight too: 'drink' is taken by the character or given to a companion, 'self' is for the character alone. */
  use?: 'drink' | 'self';
  /** With `use`, outside a fight: the party members the item would do something for right now, the character among them. Filled in by `withUsesOutside`. */
  drinkers?: string[];
  /** At a table with the spell components rule: what the item is good for when this character casts (`withComponentUses`). */
  casting?: CastingUse;
  /** With `wear`: the Armor Class the character has with the piece on. */
  armorClass?: number;
}

/** The Armor Class the character has with what it wears, magic included. */
const wornArmorClass = (character: Character, sheet: CharacterSheet, content: Content): number =>
  armorClass(sheet, character.equipped, content, character.longEffects) + totalOf(characterModifiers(character, content).ac);

/** The character as it would be with the thing on, for the numbers a bag shows beside a piece. */
function wearing(character: Character, key: string, content: Content): Character {
  const dressed = structuredClone(character);
  putOn(dressed, key, true, content);
  return dressed;
}

/** What copying the scroll's spell into this character's spellbook takes; nothing for one who keeps no spellbook, and for a spell no spellbook holds. */
export function scrollCopy(character: Character, scroll: Scroll): NonNullable<ScrollView['copy']> | undefined {
  const build = classesOf(character.build).find((part) => part.classId === 'wizard');
  if (!build || scroll.level < 1 || !scroll.classes.includes('wizard')) return undefined;
  const gp = scroll.level * COPY_GP_PER_LEVEL;
  const bar = spellbookOf(build).includes(scroll.spell) ? 'known' : scroll.level > maxSpellLevel(build.classId, build.level, build.subclassId) ? 'level' : character.gp < gp ? 'gold' : undefined;
  return { gp, hours: (scroll.level * COPY_MINUTES_PER_LEVEL) / 60, dc: scrollCheckDc(scroll.level), ...(bar ? { bar } : {}) };
}

function scrollView(character: Character, sheet: CharacterSheet, key: string, scroll: Scroll): ScrollView {
  const read = sheet.gearSpells?.find((spell) => spell.from === key && spell.scroll);
  const copy = scrollCopy(character, scroll);
  return { spell: scroll.spell, level: scroll.level, dc: scroll.dc, attack: scroll.attack, reads: read !== undefined, ...(read?.scroll?.check !== undefined ? { check: read.scroll.check } : {}), ...(copy ? { copy } : {}) };
}

/** How a magic item the rules use up is used, for its card: the potion that is drunk, the bead that is thrown. Nothing for one the story tells. */
function useLine(key: string): string[] {
  const use = itemUse(itemRef(key).index);
  if (!use || use.told) return [];
  const cost = use.cost === 'bonus' ? 'Bonus Action' : use.cost === 'attack' ? 'In place of an attack' : 'Action';
  return [`${cost}: ${use.aim === 'drink' ? 'drink it, or give it to a creature within 5 ft.' : use.aim === 'throw' ? `throw it up to ${use.feet ?? 20} ft.` : use.aim === 'tend' ? 'tend a creature within 5 ft.' : 'use it'}`];
}

function magicView(character: Character, sheet: CharacterSheet, key: string, def: MagicItemDef, active: boolean, made: string | undefined, content: Content): MagicItemView {
  const need = def.attunement;
  const scroll = scrollOf(itemRef(key), content);
  const fits = need === undefined || bondBar(character, sheet, need, content) === undefined;
  const bond = character.attuned?.includes(key) ? 'attuned' : character.attuning?.includes(key) ? 'forming' : fits ? 'open' : 'barred';
  return {
    ...(scroll ? { rarity: scroll.rarity } : def.rarity ? { rarity: def.rarity } : {}),
    slot: def.slot,
    ...(made ? { made } : {}),
    ...(scroll ? { scroll: scrollView(character, sheet, key, scroll) } : {}),
    ...(need ? { attunement: bond } : {}),
    ...(WORN_ROOM[def.slot] ? { worn: true } : {}),
    active,
    ...(def.narrative ? { narrative: true as const } : {}),
    ...(def.curse && bond === 'attuned' ? { cursed: true as const } : {}),
    summary: [...gearSummary(def), ...useLine(key)],
  };
}

function inventoryView(character: Character, sheet: CharacterSheet, content: Content): InventoryView[] {
  const active = new Set(activeGear(character, content).map((gear) => gear.key));
  const shield = magicShield(character, content);
  return character.inventory.map((item) => {
    const key = itemKey(item);
    const armor = armorOf(item, content);
    const weapon = weaponOf(item, content);
    const magic = content.magicItem?.(item.index);
    const view: InventoryView = { ...item, key, name: item.name ?? itemTitle(item, content) };
    const aim = itemUse(item.index)?.aim;
    if (aim === 'drink' || aim === 'self') view.use = aim;
    if (magic) {
      view.magic = magicView(character, sheet, key, magic, active.has(key), (weapon ?? armor)?.base, content);
      if (view.magic.worn) view.on = character.equipped.worn?.includes(key) ?? false;
      const blocking = inTheWay(character, key, content);
      if (blocking.length > 0) view.inTheWay = blocking;
    }
    if (!armor) return view;
    const { index: _index, name: _name, base: _base, ...details } = armor;
    view.armor = details;
    if (!trainedFor(sheet.armorTraining, key, armor, content)) return view;
    view.wear = armor.category === 'shield' ? 'shield' : 'armor';
    view.on = view.wear === 'armor' ? character.equipped.armor === key : character.equipped.shield && shield === (magic ? key : undefined);
    view.armorClass = wornArmorClass(wearing(character, key, content), sheet, content);
    return view;
  });
}

/** The sheet as a player reads it: the numbers of its saves, skills and Initiative with what the character's gear adds to each. */
function shownSheet(sheet: CharacterSheet, mods: Modifiers): CharacterSheet {
  if (Object.keys(mods).length === 0) return sheet;
  const more = (test: Parameters<typeof partsFor>[1]): number => totalOf(partsFor(mods, test));
  return {
    ...sheet,
    savingThrows: Object.fromEntries(ABILITIES.map((ability) => [ability, sheet.savingThrows[ability] + more({ on: 'save', ability })])) as AbilityScores,
    skills: Object.fromEntries(SKILLS.map((skill) => [skill, sheet.skills[skill] + more({ on: 'check', ability: SKILL_ABILITY[skill], skill })])) as Record<Skill, number>,
    passivePerception: sheet.passivePerception + more({ on: 'check', ability: 'wis', skill: 'perception' }),
    initiativeBonus: sheet.initiativeBonus + more({ on: 'initiative' }),
    ...(sheet.spellcasting
      ? { spellcasting: { ...sheet.spellcasting, saveDc: sheet.spellcasting.saveDc + totalOf(mods.spellDc), attackBonus: sheet.spellcasting.attackBonus + more({ on: 'attack', spell: true }) } }
      : {}),
  };
}

/**
 * Everything a client needs to show a character, with every number already worked out.
 * `party` is everyone at the table; without it the character stands alone.
 */
export function characterView(character: Character, content: Content, party: readonly Character[] = []): CharacterView {
  const sheet = sheetOf(character, content);
  const mods = characterModifiers(character, content);
  const unarmored = character.equipped.armor === undefined && !character.equipped.shield;
  const attacks: WeaponAttack[] = carriedWeapons(character, content).map((carried) => weaponAttack(sheet, carried.def, { unarmored }));
  // The pact weapon is conjured, so it is at hand even when it is not in the inventory.
  const pact = sheet.pactWeapon ? content.weapon(sheet.pactWeapon) : undefined;
  if (pact && !attacks.some((attack) => attack.weapon === pact.index)) attacks.push(weaponAttack(sheet, pact, { unarmored }));
  attacks.push(weaponAttack(sheet, UNARMED, { unarmored }));
  const next = XP_FOR_LEVEL[sheet.level + 1];
  const running = (party.some((member) => member.id === character.id) ? party : [character, ...party]).flatMap((caster) =>
    (caster.running ?? []).filter((spell) => caster.id === character.id || spell.targets.includes(character.id)).map((spell) => ({ ...structuredClone(spell), by: caster.id })),
  );
  const felt = feltConditions(character);
  const worn = armorClassFrom(sheet, character.equipped, content, character.longEffects);
  const from: ArmorClassFrom = { ...worn, parts: [...worn.parts, ...(mods.ac ?? []).filter((part) => part.value !== 0)] };
  const bare = unarmoredFeatures(sheet, character.equipped, worn);
  const stored = Object.entries(sheet.gearStores ?? {}).map(([key, store]) => [key, storedView(store, character.stored?.[key], content)] as const);
  const charges = Object.entries(sheet.gearUses ?? {}).flatMap(([id, max]) => (isGearCharge(id) ? [[gearUseKey(id)!, { left: Math.max(0, max - (character.resourcesUsed[id] ?? 0)), max }] as const] : []));
  return {
    id: character.id,
    build: structuredClone(character.build),
    ...(canLevelUp(character) ? { levelUpFields: levelUpChoices(character.build) } : {}),
    sheet: shownSheet(sheet, mods),
    armorClass: totalOf(from.parts),
    armorClassFrom: from,
    ...(bare.length > 0 ? { unarmored: bare } : {}),
    speed: Math.max(0, walkingSpeed(sheet, character.equipped, content, mods) + totalOf(mods.speed)),
    hp: character.hp,
    hpMax: Math.max(0, hitPointMaximum(sheet, character.longEffects) - wastedOf(character)),
    tempHp: character.tempHp,
    hitDiceLeft: Math.max(0, sheet.level - character.hitDiceSpent),
    ...(sheet.classes ? { hitDice: hitDiceOf(sheet).slice(character.hitDiceSpent) } : {}),
    slots: remainingSlots(sheet, character.slotsUsed),
    resources: remainingResources(sheet, character.resourcesUsed),
    ...(character.waits ? { waits: { ...character.waits } } : {}),
    attacks,
    inventory: inventoryView(character, sheet, content),
    gp: character.gp,
    equipped: { ...character.equipped },
    attunement: { attuned: [...(character.attuned ?? [])], forming: [...(character.attuning ?? [])], limit: attunementLimit(sheet.features) },
    xp: character.xp,
    ...(next !== undefined ? { xpForNextLevel: next } : {}),
    canLevelUp: canLevelUp(character),
    deathSaves: { ...character.deathSaves },
    dead: character.dead,
    heroicInspiration: Number(character.heroicInspiration),
    ...(character.portent?.length ? { portent: [...character.portent] } : {}),
    ...(charges.length > 0 ? { charges: Object.fromEntries(charges) } : {}),
    ...(stored.length > 0 ? { stored: Object.fromEntries(stored) } : {}),
    longEffects: character.longEffects.map((effect) => ({ ...effect })),
    ...(running.length > 0 ? { running } : {}),
    ...(character.exhaustion ? { exhaustion: character.exhaustion } : {}),
    ...(character.hunger ? { hunger: character.hunger } : {}),
    ...(character.thirst ? { thirst: character.thirst } : {}),
    ...(character.curses?.length ? { curses: character.curses.map((curse) => ({ ...curse, name: CURSES[curse.id].name })) } : {}),
    ...(felt.length > 0 ? { conditions: felt.map(({ id, source, ends, rides, wakes, slows }) => ({ id, source, ends, ...(rides ? { rides } : {}), ...(wakes ? { wakes } : {}), ...(slows ? { slows } : {}) })) } : {}),
    settings: { ...character.settings },
    automatic: automatics(
      sheet,
      character.settings,
      party.map((member) => (member.id === character.id ? sheet : sheetOf(member, content))).concat(party.some((member) => member.id === character.id) ? [] : [sheet]),
    ),
    ...(character.spellChange ? { spellChange: character.spellChange } : {}),
    ...(character.restChoices?.length ? { restChoices: [...character.restChoices] } : {}),
    ...(character.crafting ? { crafting: { ...(character.crafting.open ? { options: fastCraftingOptions(character, sheet) } : {}), ...(character.crafting.item ? { item: character.crafting.item } : {}) } } : {}),
  };
}

/**
 * Fast Crafting: what the character can make, with the Artisan's Tools from
 * the table that it is proficient with and carries.
 */
export function fastCraftingOptions(character: Character, sheet: CharacterSheet): string[] {
  return CRAFTER_TOOLS.filter((tool) => sheet.tools.includes(tool) && character.inventory.some((item) => item.index === tool && item.count > 0)).flatMap((tool) => [...FAST_CRAFTING[tool]]);
}
