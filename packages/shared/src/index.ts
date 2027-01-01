import {
  ABILITIES,
  ABILITY_METHODS,
  BACKGROUND_IDS,
  BLESSED_STRIKES,
  BRUTAL_STRIKES,
  WILD_SURGES,
  CLASS_CHOICES,
  CLASS_IDS,
  COMPANION_IDS,
  CUNNING_STRIKES,
  DAMAGE_TYPES,
  DEFENSIVE_TACTICS,
  DIVINE_ORDERS,
  ELEMENTAL_ADEPT_TYPES,
  ELEMENTAL_AFFINITIES,
  ENERGY_RESISTANCES,
  ENERGY_RESISTANCE_TYPES,
  ELEMENTAL_FURIES,
  FEATURE_COMMANDS,
  FIGHTING_STYLES,
  HUNTERS_PREY,
  INVOCATION_IDS,
  LAND_TYPES,
  MAGIC_INITIATE_LISTS,
  MAX_LEVEL,
  METAMAGIC_IDS,
  OPEN_HAND_TECHNIQUES,
  PLAIN_EPIC_BOONS,
  PLAIN_GENERAL_FEATS,
  PLAIN_ORIGIN_FEATS,
  TOUCHED_FEATS,
  ASKED_REACTIONS,
  AUTO_REACTIONS,
  DREADFUL_STRIKES,
  ELEMENTAL_MOVES,
  PSIONIC_STRIKES,
  BATTERING_ROOTS,
  MANEUVER_IDS,
  PRIMAL_ORDERS,
  SHIELD_BASHES,
  SIZES,
  SKILLS,
  SPECIES_IDS,
  ESCAPES,
  READY_TRIGGERS,
  STANDARD_ACTIONS,
  TACTICAL_MASTERIES,
  UNARMED_MODES,
  type Board,
  type BuildIssue,
  type Cell,
  type CharacterBuild,
  type CharacterSheet,
  type CharacterView,
  type CombatCommand,
  type CombatEvent,
  type ConditionId,
  type EffectId,
  type Gloom,
  type LastingArea,
  type PlacedLight,
  type RollHelp,
  type RollRequest,
  type Allegiance,
  type ReadyTrigger,
  type Size,
  type TurnOptions,
  type Zone,
  type ClassChoice,
} from '@dnd/rules-engine';
import { z } from 'zod';

/**
 * Wire protocol between the browser and the game server, plus the events that
 * make up the game log. Both sides validate with these schemas.
 *
 * What the server sends is built by the server from rules-engine values, so
 * those parts are typed (`z.custom`) rather than re-described field by field.
 * What a browser sends is checked in full before the server acts on it.
 */

/** Raised when a change means an old client can no longer talk to the server. */
export const PROTOCOL_VERSION = 3;

export * from './account.ts';
export * from './shop.ts';
import { NewPartySchema } from './account.ts';
import type { ShopView } from './shop.ts';

/** Which ability each skill uses, for clients that show or roll skills; and whether a player can ask to be asked before the engine uses something. */
export { SKILL_ABILITY, isAskedReaction } from '@dnd/rules-engine';

/**
 * Geometry of the battle map, for a client that draws ranges, areas and
 * cover before a command is sent: the distance between two creatures, the
 * squares an area covers as it is aimed (`shapeCells` with the `shape` of a
 * spell option's `area`), the direction of a Cone or a Line (`aim`), who
 * stands in them (`isIn`), the cover and the high ground between two
 * spaces, and the squares a teleport can land on (`landings` with the
 * `teleport` of a spell or feature option and the squares the other creatures
 * take up; send the chosen square as `at`).
 */
export { COVER_BONUS, aim, aimOf, canLand, coverBetween, coverFromPoint, feetBetween, feetToPoint, highGround, isIn, landings, shapeCells, shapeOrigin, squareOf } from '@dnd/rules-engine';
/** How a sum of money is kept and read; see `silver` of the table settings. */
export { coins, coinsText } from '@dnd/rules-engine';
export { COMPONENT_POUCH, SPELLBOOK, focusKinds, focusOf } from '@dnd/rules-engine';
/** A character of several classes, read one class at a time. */
export { classLine, classPart, classesOf, diceOf, sheetClasses, withPart } from '@dnd/rules-engine';
export type { CastingUse, LackingSpell, MissingMaterial } from '@dnd/rules-engine';

export type {
  Aim,
  AreaOption,
  AreaShape,
  AttackOption,
  AttackTarget,
  Board,
  BuildIssue,
  Cell,
  ReactionAsked,
  Cover,
  CharacterBuild,
  CharacterSheet,
  CharacterView,
  CombatCommand,
  CombatEvent,
  FeatureOption,
  HelpKind,
  HelpTarget,
  ReadyOption,
  ReadyTrigger,
  Gloom,
  ItemOption,
  LastingArea,
  Leap,
  PlacedLight,
  RollPreview,
  SpellOption,
  SpellSight,
  TurnOptions,
} from '@dnd/rules-engine';

export const RollModeSchema = z.enum(['normal', 'advantage', 'disadvantage']);

/**
 * A d20 the game waits for a player to roll. `kind` "save" and "check": the
 * die is rolled when the player says so. "inspiration": the roll in `failed`
 * did not succeed, and the player may spend Heroic Inspiration to roll again.
 * `bonuses` is everything added to the die. The DC is never part of it.
 */
export interface RollRequestView extends Omit<RollRequest, 'fallback' | 'by'> {
  characterName: string;
  /** Tells this question from every other one: an answer carries it, so that a second press never answers the question that came after. */
  askId: number;
  /** Whose move or turn the roll came up in. */
  actor?: string;
  /** An Initiative roll: the enemies the party sees as the fight begins. */
  foes?: FoeView[];
  /** Everybody rolls at the same time: the others the game still waits for. */
  others?: string[];
}

/** What a character could do with the Short Rest that waits for its player. */
export interface RestOffer {
  characterId: string;
  characterName: string;
  hp: number;
  hpMax: number;
  /** The sides of its Hit Point Die, what is added to each one spent, and how many are left. */
  hitDie: number;
  /** Of a character of several classes: the sides of each die left, in the order they are spent. */
  dice?: number[];
  perDie: number;
  hitDiceLeft: number;
  /** How many of them the game would spend. */
  hitDice: number;
  /** Arcane Recovery or Natural Recovery: the combined levels it can bring back, the spent slots by level, and what the game would choose. */
  recovery?: { feature: string; budget: number; spent: Array<{ level: number; count: number }>; slots: number[] };
}

/** A Short Rest that waits for its players: what this connection's characters may choose, and whom else it waits for. */
export interface RestAskedView {
  offers: RestOffer[];
  waiting: string[];
}

/**
 * Enemies of one kind as a fight begins, before there is a view of the fight:
 * the SRD monster index for art, the name the kind or the person goes by, and
 * how many of them. `look`: what the scenario says one of its people looks like.
 */
export interface FoeView {
  ref: string;
  name: string;
  count: number;
  look?: string;
}

const DiceTermRollSchema = z.object({
  count: z.number().int(),
  sides: z.number().int(),
  sign: z.union([z.literal(1), z.literal(-1)]),
  rolls: z.array(z.number().int()),
  subtotal: z.number().int(),
});

export const DiceRollResultSchema = z.object({
  expression: z.string(),
  terms: z.array(DiceTermRollSchema),
  modifier: z.number().int(),
  total: z.number().int(),
});

/* ------------------------------------------------------------------ */
/* Game log events                                                      */
/* ------------------------------------------------------------------ */

const eventBase = {
  /** Position in the event log. */
  seq: z.number().int(),
  /** ISO timestamp. */
  at: z.string(),
};

export const DiceRollEventSchema = z.object({
  ...eventBase,
  type: z.literal('dice_roll'),
  actor: z.string(),
  /** Rolled for somebody of the story in front of everyone: the story tells of it, as of a player's roll. */
  open: z.literal(true).optional(),
  reason: z.string().optional(),
  result: DiceRollResultSchema,
});

const ExtraDiceSchema = z.array(z.object({ label: z.string(), value: z.number().int() }));

const d20Fields = {
  characterId: z.string(),
  characterName: z.string(),
  ability: z.string(),
  reason: z.string().optional(),
  mode: RollModeSchema,
  rolls: z.array(z.number().int()),
  natural: z.number().int(),
  modifier: z.number().int(),
  /** Dice and bonuses on top of the modifier, such as Tactical Mind. */
  extra: ExtraDiceSchema.optional(),
  /** Why the roll had Advantage or Disadvantage, in rules terms. */
  advantage: z.array(z.string()).optional(),
  disadvantage: z.array(z.string()).optional(),
  total: z.number().int(),
  dc: z.number().int(),
  success: z.boolean(),
};

export const AbilityCheckEventSchema = z.object({
  ...eventBase,
  type: z.literal('ability_check'),
  ...d20Fields,
  skill: z.string().optional(),
  /** The tool the check was made with, by its index, such as "thieves-tools". */
  tool: z.string().optional(),
});

export const SavingThrowEventSchema = z.object({
  ...eventBase,
  type: z.literal('saving_throw'),
  ...d20Fields,
  /** What the save was about, applied as soon as it was rolled: damage taken and a condition that stays. */
  outcome: z
    .object({
      damage: z
        .object({
          /** The dice as rolled, before a halving success and Resistance. */
          rolled: z.number().int(),
          taken: z.number().int(),
          type: z.string().optional(),
          resisted: z.boolean(),
          hp: z.number().int(),
          down: z.boolean(),
          dead: z.boolean(),
        })
        .optional(),
      /** `ends`: with any rest, with a Long Rest, or only when cured. `applied` is false when the character is immune or already had it. */
      condition: z.object({ id: z.string(), ends: z.enum(['short', 'long', 'cure']), applied: z.boolean(), immune: z.boolean(), hours: z.number().int().optional() }).optional(),
      /** Conditions that came with it and hold while it does, such as Unconscious while Poisoned. */
      also: z.array(z.string()).optional(),
      /** Saves the effect asked for turn after turn, played out at once: `conditions` held for those rounds and are over. */
      played: z
        .object({ rounds: z.number().int(), failures: z.number().int(), damage: z.number().int(), conditions: z.array(z.string()), hp: z.number().int(), down: z.boolean(), dead: z.boolean() })
        .optional(),
      /** Exhaustion a failure gave: the level the character has now, and whether it was the sixth, which kills. */
      exhaustion: z.object({ level: z.number().int(), dead: z.boolean() }).optional(),
    })
    .optional(),
});

export const PlayerActionEventSchema = z.object({
  ...eventBase,
  type: z.literal('player_action'),
  actor: z.string(),
  /** The character the player speaks for, when they have picked one. */
  characterId: z.string().optional(),
  text: z.string(),
});

export const NarrationEventSchema = z.object({
  ...eventBase,
  type: z.literal('narration'),
  text: z.string(),
});

type Hidden<E, K extends PropertyKey> = E extends unknown ? Omit<E, K & keyof E> & Partial<Pick<E, K & keyof E>> : never;

/**
 * A fight event as the table may see it. An enemy's numbers stay with the
 * server: its Hit Points after damage or healing, its Armor Class when it is
 * attacked, and the d20 it rolled with its bonus. They are left out of the
 * event; the party's own are all there.
 */
export type SeenCombatEvent = Hidden<CombatEvent, 'hp' | 'hpMax' | 'armorClass' | 'roll'>;

/**
 * What one command did in a fight, or what a spell or feature did outside one.
 * `events` is the rules engine's record, without the enemies' numbers; `lines`
 * says the same in the game's language with the rules terms left in English,
 * ready to show in the log.
 */
export const CombatLogEventSchema = z.object({
  ...eventBase,
  type: z.literal('combat'),
  events: z.array(z.custom<SeenCombatEvent>((value) => typeof value === 'object' && value !== null)),
  lines: z.array(z.string()),
  /**
   * What the rules say of the spells cast here that are resolved in the story,
   * one line each. Written for the GM, so in English whatever the game's
   * language; there only when there is such a spell.
   */
  rules: z.array(z.string()).optional(),
});

/** Something that changed a character outside a fight: a rest, a level, loot, a trap. */
export const CharacterEventSchema = z.object({
  ...eventBase,
  type: z.literal('character'),
  kind: z.enum(['created', 'removed', 'level_up', 'short_rest', 'long_rest', 'damage', 'healing', 'xp', 'items', 'equip', 'spells', 'inspiration', 'condition']),
  characterId: z.string(),
  characterName: z.string(),
  /** One line in Turkish with the rules terms left in English. */
  text: z.string(),
  /** Hit Points regained or lost, Experience Points gained: the number the kind is about. */
  amount: z.number().int().optional(),
  /** How things changed hands: at a counter or between friends. Left out for what the story gave. */
  by: z.enum(['trade', 'hand']).optional(),
});

export const GameEventSchema = z.discriminatedUnion('type', [
  DiceRollEventSchema,
  AbilityCheckEventSchema,
  SavingThrowEventSchema,
  PlayerActionEventSchema,
  NarrationEventSchema,
  CombatLogEventSchema,
  CharacterEventSchema,
]);
export type GameEvent = z.infer<typeof GameEventSchema>;
export type DiceRollEvent = z.infer<typeof DiceRollEventSchema>;
export type AbilityCheckEvent = z.infer<typeof AbilityCheckEventSchema>;
export type SavingThrowEvent = z.infer<typeof SavingThrowEventSchema>;
export type CombatLogEvent = z.infer<typeof CombatLogEventSchema>;
export type CharacterEvent = z.infer<typeof CharacterEventSchema>;

/** An event before the log assigns its position and time. */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type NewGameEvent = DistributiveOmit<GameEvent, 'seq' | 'at'>;

/* ------------------------------------------------------------------ */
/* What a client sees of a fight                                        */
/* ------------------------------------------------------------------ */

/** How hurt a creature looks. Exact Hit Points are shown only for the party. */
export type Health = 'healthy' | 'wounded' | 'bloodied' | 'down' | 'dead';

/** Whose doing a condition or an effect is and how long it lasts, as far as the party can know. */
export interface StateView {
  id: ConditionId | EffectId;
  /** The creature it comes from. Left out for the bearer itself and for an enemy nobody of the party sees. */
  by?: string;
  /** It ends when this creature's turn has started or ended so many times. */
  until?: { at: 'start' | 'end'; of: string; turns: number };
  /** The spell ends with the Concentration of the one it comes from. */
  concentration?: true;
  /** The bearer repeats this saving throw at the end of its turns. */
  save?: (typeof ABILITIES)[number];
  /** Which of its faces a form has on: the constellation of a Starry Form. */
  choice?: string;
}

export interface CombatantView {
  id: string;
  name: string;
  side: Allegiance;
  kind: 'character' | 'monster';
  /** Character id, or the SRD monster index for art and descriptions. */
  ref: string;
  zone: string;
  /** Ids of the creatures this one is in melee with: on a map, those within 5 feet. */
  engaged: string[];
  /** On a map: the top-left square of the space the creature takes up. Left out for an enemy nobody of the party sees. */
  at?: Cell;
  /**
   * An enemy that nobody of the party sees right now: it is in the fight, and where it is, is not told (`at`, `feet` and
   * `engaged` are empty). At a table that shows such enemies as shadows (`unseenFoes`) the three are there all the same.
   */
  unseen?: true;
  size?: Size;
  /** What the scenario says one of its people looks like, when this is one of them. */
  look?: string;
  /** The creature that called this one into the fight, or that it follows: it is on that creature's side and plays right after it. */
  masterId?: string;
  /** The mount this creature rides: it stands on its mount's squares and goes where its mount goes. */
  riding?: string;
  /** The id of the creature that swallowed this one: it is inside it, on its square, out of reach of everything outside. */
  inside?: string;
  /** The id of the creature that dominates this one: while it does, this one is on that creature's `side` and fights for it. */
  swayedBy?: string;
  /** Feet from the creature whose turn it is. */
  feet?: number;
  initiative?: number;
  conditions: ConditionId[];
  effects: EffectId[];
  /** What is known about some of the `conditions` and `effects`; left out when there is nothing to tell. */
  states?: StateView[];
  health: Health;
  /** Spell the creature is concentrating on. */
  concentration?: string;
  /** What it holds back with the Ready action, and what it waits for. */
  readied?: { when: ReadyTrigger; name: string };
  /** Wild Shape: the Beast a Druid has turned into, as an SRD monster index and its name. */
  form?: { index: string; name: string };
  /** Turns of its own it still has to take outside the order: those Time Stop has left it, or a Thief's second turn of the first round. Left out when there is none. */
  turnsAhead?: number;
  /** Party members only, under water without a way to breathe there: the turns of held breath it has left. At 0 every turn's end gives it a level of Exhaustion. */
  breath?: number;
  /** Party members only. */
  hp?: number;
  hpMax?: number;
  tempHp?: number;
  /** Hit Points its Arcane Ward still has, which take damage before its own. Left out without a ward or when it is spent. */
  ward?: number;
  deathSaves?: { successes: number; failures: number };
  /** Party members only, at 0 Hit Points: it makes no more Death Saving Throws. */
  stable?: true;
  /** Told to the Game Master alone. */
  armorClass?: number;
}

export interface CombatView {
  round: number;
  /** Whose turn it is. */
  currentId: string;
  /** Initiative order. */
  order: string[];
  /** At a table that shares turns: the characters who could go now in place of the one whose turn it is (`step_in`). Left out when there are none. */
  mayStepIn?: string[];
  combatants: CombatantView[];
  /** The battle map, when the fight has one: its regions are the zones. */
  board?: Board;
  /** Areas that stay on the battle map: Wall of Fire on its squares, Spirit Guardians around its caster. Left out when there are none. */
  areas?: LastingArea[];
  /** The fight is under water: weapons are impeded, Fire damage is halved, and whoever cannot breathe there holds its breath (`CombatantView.breath`). */
  underwater?: true;
  /** The light of the place, where that is not Bright Light. */
  light?: Gloom;
  /** With `light`: the light on every square, one string for each row of the map and one digit for each square: 0 Bright Light, 1 Dim Light, 2 Darkness. */
  lit?: string[];
  /** The lights that burn in the fight: a Torch in a hand, a Light spell. Left out when there are none. */
  lights?: PlacedLight[];
  zones: Zone[];
  /** Pairs of neighbouring zone ids. */
  links: Array<[string, string]>;
  canHide: boolean;
  /** What the current combatant can do, when it is a party member's turn. */
  options?: TurnOptions;
}

/** The scenario in play, as far as the players may know it. */
export interface ScenarioView {
  id: string;
  title: string;
  locationId: string;
  locationName: string;
  /** The kind of place, for picking a background picture: one of the scenario package's SCENE_TAGS. */
  scene: string;
  /** What the party has done so far. A server from before it was kept sends none. */
  journal?: ScenarioJournal;
  /** How much food and fuel is left, only in a scenario that counts them. */
  supplies?: { food: number; fuel: number };
}

/** What the party has done in a scenario, kept by the game itself. It holds nothing that has not happened. */
export interface ScenarioJournal {
  /** Oldest first. A fight is `won`, `lost`, `left` (ended without a winner) or `unwon` (fought, the result was not kept). */
  done: Array<{ kind: 'won' | 'lost' | 'left' | 'unwon' | 'fact' | 'place' | 'settled'; text: string; /** How often, when more than once. */ times?: number }>;
  /** The fights the scenario offers openly again and again, such as the gates of an arena, and whether each was won. */
  ready?: Array<{ name: string; won: boolean }>;
  /** People the story has named, the one heard of last first: what the players may know of them, and where they last came up. */
  people?: Array<{ name: string; text?: string; place?: string }>;
  /** What is still open: a promise, a debt, a question. The one written down last first. */
  matters?: Array<{ name: string; text: string }>;
  /** The scenario's clues the party has found, oldest first. */
  clues?: string[];
}

/** The time of day in the story: the game keeps a clock that rests and journeys move. */
export interface TimeView {
  /** The first day of a party is day 1. */
  day: number;
  hour: number;
  minute: number;
  part: 'night' | 'morning' | 'afternoon' | 'evening';
  /** Minutes until the party can begin a Long Rest again: sixteen hours lie between two, unless the table set no limit. Absent when it can now. */
  longRestIn?: number;
}

/** A scenario the party left before its end, and where it goes on. */
export interface ShelvedScenarioView {
  id: string;
  locationName: string;
  /** When the party left it, as an ISO time. */
  leftAt: string;
}

/* ------------------------------------------------------------------ */
/* Character builds, as a browser sends them                            */
/* ------------------------------------------------------------------ */

const index = z.string().min(1).max(64);
const SkillSchema = z.enum(SKILLS);
const AbilitySchema = z.enum(ABILITIES);
const MentalAbilitySchema = z.enum(['int', 'wis', 'cha']);
const score = z.number().int().min(1).max(30);
const increase = z.number().int().min(0).max(2).optional();

const originFeatOptions = [
  z.object({ id: z.literal('skilled'), skills: z.array(SkillSchema).max(3), tools: z.array(index).max(3).optional() }),
  z.object({ id: z.literal('musician'), instruments: z.array(index).max(3) }),
  z.object({ id: z.literal('crafter'), tools: z.array(index).max(3) }),
  z.object({
    id: z.literal('magic-initiate'),
    list: z.enum(MAGIC_INITIATE_LISTS),
    ability: MentalAbilitySchema,
    cantrips: z.array(index).max(2),
    spell: index,
  }),
  // One option per feat that asks for nothing, so that each option's id stays a literal.
  ...PLAIN_ORIGIN_FEATS.map((id) => z.object({ id: z.literal(id) })),
] as const;

export const FeatChoiceSchema = z.discriminatedUnion('id', originFeatOptions);

const abilityIncreases = z.object({ str: increase, dex: increase, con: increase, int: increase, wis: increase, cha: increase });

/** A feat taken at a class level: the Ability Score Improvement, a General feat or an Origin feat. */
export const LevelFeatSchema = z.discriminatedUnion('id', [
  z.object({ id: z.literal('ability-score-improvement'), increases: abilityIncreases }),
  z.object({ id: z.enum(PLAIN_GENERAL_FEATS), ability: AbilitySchema }),
  z.object({ id: z.enum(TOUCHED_FEATS), ability: AbilitySchema, spell: index }),
  z.object({ id: z.literal('elemental-adept'), ability: AbilitySchema, damageType: z.enum(ELEMENTAL_ADEPT_TYPES) }),
  z.object({ id: z.literal('skill-expert'), ability: AbilitySchema, skill: SkillSchema, expertise: SkillSchema }),
  // Epic Boons, for the feat of level 19.
  z.object({ id: z.enum(PLAIN_EPIC_BOONS), ability: AbilitySchema }),
  z.object({ id: z.literal('boon-of-energy-resistance'), ability: AbilitySchema, damageTypes: z.array(z.enum(ENERGY_RESISTANCE_TYPES)).max(ENERGY_RESISTANCES) }),
  z.object({ id: z.literal('boon-of-skill'), ability: AbilitySchema, expertise: SkillSchema }),
  ...originFeatOptions,
]);

const DamageTypeSchema = z.enum(DAMAGE_TYPES);
const MetamagicSchema = z.enum(METAMAGIC_IDS);

/** One Eldritch Invocation, with the choice that invocation asks for. */
export const InvocationChoiceSchema = z.object({
  id: z.enum(INVOCATION_IDS),
  cantrip: index.optional(),
  feat: FeatChoiceSchema.optional(),
  weapon: index.optional(),
  tome: z.object({ cantrips: z.array(index).max(3), rituals: z.array(index).max(2) }).optional(),
});

const buildShape = {
  name: z.string().trim().max(40),
  classId: z.enum(CLASS_IDS),
  level: z.number().int().min(1).max(MAX_LEVEL),
  subclassId: index.optional(),
  speciesId: z.enum(SPECIES_IDS),
  lineage: index.optional(),
  size: z.enum(SIZES).optional(),
  speciesSkill: SkillSchema.optional(),
  languages: z.array(index).max(4).optional(),
  speciesSpellAbility: MentalAbilitySchema.optional(),
  backgroundId: z.enum(BACKGROUND_IDS),
  abilityMethod: z.enum(ABILITY_METHODS),
  baseAbilities: z.object({ str: score, dex: score, con: score, int: score, wis: score, cha: score }),
  backgroundIncreases: abilityIncreases,
  classSkills: z.array(SkillSchema).max(6),
  expertise: z.array(SkillSchema).max(4).optional(),
  scholarSkill: SkillSchema.optional(),
  fightingStyle: z.enum(FIGHTING_STYLES).optional(),
  additionalFightingStyle: z.enum(FIGHTING_STYLES).optional(),
  weaponMasteries: z.array(index).max(6).optional(),
  divineOrder: z.enum(DIVINE_ORDERS).optional(),
  blessedStrikes: z.enum(BLESSED_STRIKES).optional(),
  primalSkill: SkillSchema.optional(),
  huntersPrey: z.enum(HUNTERS_PREY).optional(),
  companion: z.enum(COMPANION_IDS).optional(),
  defensiveTactics: z.enum(DEFENSIVE_TACTICS).optional(),
  bonusSkills: z.array(SkillSchema).max(3).optional(),
  bonusTools: z.array(index).max(3).optional(),
  maneuvers: z.array(z.enum(MANEUVER_IDS)).max(9).optional(),
  magicalDiscoveries: z.array(index).max(2).optional(),
  primalOrder: z.enum(PRIMAL_ORDERS).optional(),
  wildShapeForms: z.array(index).max(8).optional(),
  elementalFury: z.enum(ELEMENTAL_FURIES).optional(),
  landType: z.enum(LAND_TYPES).optional(),
  metamagic: z.array(MetamagicSchema).max(6).optional(),
  elementalAffinity: z.enum(ELEMENTAL_AFFINITIES).optional(),
  invocations: z.array(InvocationChoiceSchema).max(10).optional(),
  mysticArcanum: index.optional(),
  mysticArcana: z.array(index).max(3).optional(),
  spellMastery: z.array(index).max(2).optional(),
  signatureSpells: z.array(index).max(2).optional(),
  fiendishResilience: DamageTypeSchema.optional(),
  energyResistances: z.array(z.enum(ENERGY_RESISTANCE_TYPES)).max(ENERGY_RESISTANCES).optional(),
  feats: z.array(LevelFeatSchema).max(8).optional(),
  cantrips: z.array(index).max(8).optional(),
  spellbook: z.array(index).max(60).optional(),
  preparedSpells: z.array(index).max(30).optional(),
  backgroundFeat: FeatChoiceSchema.optional(),
  humanFeat: FeatChoiceSchema.optional(),
  classTools: z.array(index).max(3).optional(),
  kit: z.enum(['a', 'b', 'c']).optional(),
  backgroundTool: index.optional(),
  backgroundKit: z.enum(['kit', 'gold']).optional(),
  backstory: z.string().max(600).optional(),
};

/** A class taken up after the first, with the choices made in it (`CLASS_CHOICES` of the rules engine). */
type PartField = 'classId' | 'level' | Exclude<ClassChoice, 'copiedSpells'>;
const ClassPartSchema = z
  .object(buildShape)
  // What was copied off scrolls is the game's to say, as in the first class.
  .pick(Object.fromEntries(['classId', 'level', ...CLASS_CHOICES.filter((field) => field !== 'copiedSpells')].map((field) => [field, true])) as { [Field in PartField]: true })
  .partial()
  .required({ classId: true, level: true });
const classes = z.array(ClassPartSchema).max(CLASS_IDS.length - 1).optional();

/** A finished build. The rules engine still decides whether it is legal. */
export const CharacterBuildSchema = z.object({ ...buildShape, classes });

/** What came off scrolls into the spellbook: told for a preview, never taken from a build that is sent. */
const copiedSpells = z.array(index).max(300).optional();

/** A build in progress, for previews: only class, species and background are required. */
export const CharacterDraftSchema = z
  .object({ ...buildShape, copiedSpells, classes: z.array(ClassPartSchema.extend({ copiedSpells })).max(CLASS_IDS.length - 1).optional() })
  .partial().required({ classId: true, speciesId: true, backgroundId: true });

/** The build fields a level-up may change. `classId`: the class the level is taken in, which is the first one without it. */
export const LevelUpChoicesSchema = z
  .object(buildShape)
  .pick({
    classId: true,
    classSkills: true,
    classTools: true,
    divineOrder: true,
    primalOrder: true,
    subclassId: true,
    feats: true,
    expertise: true,
    scholarSkill: true,
    fightingStyle: true,
    additionalFightingStyle: true,
    blessedStrikes: true,
    primalSkill: true,
    huntersPrey: true,
    companion: true,
    defensiveTactics: true,
    bonusSkills: true,
    bonusTools: true,
    maneuvers: true,
    magicalDiscoveries: true,
    wildShapeForms: true,
    elementalFury: true,
    landType: true,
    metamagic: true,
    elementalAffinity: true,
    invocations: true,
    mysticArcanum: true,
    mysticArcana: true,
    spellMastery: true,
    signatureSpells: true,
    fiendishResilience: true,
    weaponMasteries: true,
    cantrips: true,
    spellbook: true,
    preparedSpells: true,
  })
  .partial();

/** Reply to a build preview or a rejected build. */
export interface BuildPreview {
  sheet: CharacterSheet;
  issues: BuildIssue[];
}

/* ------------------------------------------------------------------ */
/* Combat commands, as a browser sends them                             */
/* ------------------------------------------------------------------ */

const id = z.string().min(1).max(64);
/** A thing in a bag: its index, or for a magic item made from a plain piece both ("weapon-1:longsword"). */
const itemKey = z.string().min(1).max(130);
const targets = z.array(id).max(12).optional();
/** A point on the battle map in squares; halves are the middle of a square, and a direction may point off the map. */
const point = z.object({ x: z.number().min(-999).max(999), y: z.number().min(-999).max(999) });

export const CombatCommandSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('attack'),
    actorId: id,
    targetId: id,
    weapon: z.string().min(1).max(64),
    twoHanded: z.boolean().optional(),
    thrown: z.boolean().optional(),
    extra: z.boolean().optional(),
    ancestry: z.boolean().optional(),
    unarmed: z.enum(UNARMED_MODES).optional(),
    mastery: z.enum(TACTICAL_MASTERIES).optional(),
    cunning: z.array(z.enum(CUNNING_STRIKES)).max(2).optional(),
    haste: z.boolean().optional(),
    nonlethal: z.boolean().optional(),
    reckless: z.boolean().optional(),
    brutal: z.enum(BRUTAL_STRIKES).optional(),
    brutalAlso: z.enum(BRUTAL_STRIKES).optional(),
    quivering: z.boolean().optional(),
    rend: z.boolean().optional(),
    bonus: z.boolean().optional(),
    flurry: z.boolean().optional(),
    stunning: z.boolean().optional(),
    harm: z.boolean().optional(),
    push: z.boolean().optional(),
    bash: z.enum(SHIELD_BASHES).optional(),
    hew: z.boolean().optional(),
    pole: z.boolean().optional(),
    technique: z.enum(OPEN_HAND_TECHNIQUES).optional(),
    onHit: z
      .object({ spell: index, slotLevel: z.number().int().min(1).max(9).optional(), free: z.boolean().optional() })
      .optional(),
    horde: z.boolean().optional(),
    smite: z.boolean().optional(),
    // Charges of a magic weapon to spend if the attack hits.
    charges: z.number().int().min(1).max(9).optional(),
    dreadful: z.enum(DREADFUL_STRIKES).optional(),
    sudden: z.boolean().optional(),
    maneuver: z.enum(MANEUVER_IDS).optional(),
    maneuverTarget: id.optional(),
    inspired: z.boolean().optional(),
    elemental: z.enum(ELEMENTAL_MOVES).optional(),
    psionic: z.enum(PSIONIC_STRIKES).optional(),
    roots: z.enum(BATTERING_ROOTS).optional(),
    telekinetic: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('cast'),
    actorId: id,
    spell: index,
    slotLevel: z.number().int().min(1).max(9).optional(),
    free: z.boolean().optional(),
    pay: z.literal('points').optional(),
    // Cast from a magic item: the key of its bag entry.
    from: itemKey.optional(),
    // Cast into an item that holds spells: the key of its bag entry, and who carries it when that is not the caster.
    into: z.object({ key: itemKey, holder: id.optional() }).optional(),
    metamagic: z.array(MetamagicSchema).max(3).optional(),
    transmute: DamageTypeSchema.optional(),
    targets,
    choice: z.string().max(32).optional(),
    divine: z.boolean().optional(),
    // Wish duplicates the spell (`SpellOption.wish`).
    wish: z.boolean().optional(),
    // An Evoker's Overchannel (`SpellOption.overchannel`).
    overchannel: z.boolean().optional(),
    // A Wild Magic Sorcerer's Tamed Surge: the table entry to call (`TurnOptions.surges`).
    surge: z.enum(WILD_SURGES).optional(),
    // An area on a battle map: the point it is set down on and the point it runs toward (see `Aim`).
    at: point.optional(),
    toward: point.optional(),
  }),
  // To a square (`to`), or as far toward a creature as the movement goes.
  z.object({ type: z.literal('move'), actorId: id, to: z.object({ x: z.number().int().min(0).max(999), y: z.number().int().min(0).max(999) }).optional(), toward: id.optional() }),
  z.object({ type: z.literal('stand'), actorId: id }),
  z.object({ type: z.literal('escape'), actorId: id, from: z.enum(ESCAPES).optional() }),
  // `power`, `targets`, `at` and `toward` are for a power of a magic item, whose `item` is the key of its bag entry.
  z.object({ type: z.literal('item'), actorId: id, item: itemKey, targetId: id.optional(), power: id.optional(), targets, at: point.optional(), toward: point.optional() }),
  // A special action of the form the creature is in (`specials`): its name, and whom or where it is aimed.
  z.object({ type: z.literal('special'), actorId: id, action: z.string().min(1).max(60), targets: z.array(id).max(12), at: point.optional(), toward: point.optional() }),
  // A monster's Multiattack at one of `multiattack`: the Game Master's, for an enemy they play.
  z.object({ type: z.literal('multiattack'), actorId: id, targetId: id, targets: z.array(id).max(12).optional() }),
  z.object({ type: z.literal('help'), actorId: id, targetId: id }),
  // The Ready action: one of `ready`, and what it waits for.
  z.object({
    type: z.literal('ready'),
    actorId: id,
    when: z.enum(READY_TRIGGERS),
    weapon: z.string().min(1).max(64).optional(),
    thrown: z.boolean().optional(),
    spell: index.optional(),
    slotLevel: z.number().int().min(1).max(9).optional(),
    choice: z.string().max(32).optional(),
  }),
  // Getting on one of `mounts`, and off the mount one rides.
  z.object({ type: z.literal('mount'), actorId: id, targetId: id }),
  z.object({ type: z.literal('dismount'), actorId: id }),
  // Letting go of the spell in `drops`.
  z.object({ type: z.literal('drop_concentration'), actorId: id }),
  z.object({
    type: z.literal('action'),
    actorId: id,
    action: z.enum(STANDARD_ACTIONS),
    // The mount the actor rides takes the action (`riding.actions`).
    mount: z.boolean().optional(),
    bonus: z.boolean().optional(),
    haste: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('feature'),
    actorId: id,
    feature: z.enum(FEATURE_COMMANDS),
    maneuver: z.enum(MANEUVER_IDS).optional(),
    targets,
    amounts: z.array(z.number().int().min(0).max(999)).max(12).optional(),
    choice: z.string().max(32).optional(),
    // A feature with an area on a battle map (Breath Weapon, Elemental Burst): how it is aimed.
    at: point.optional(),
    toward: point.optional(),
  }),
  /** At a table that shares turns, one of `CombatView.mayStepIn`: this character goes now, and the friend whose turn it is goes on after it. */
  z.object({ type: z.literal('step_in'), actorId: id }),
  z.object({ type: z.literal('end_turn'), actorId: id }),
]);

/* ------------------------------------------------------------------ */
/* Messages                                                             */
/* ------------------------------------------------------------------ */

export const MAX_ACTION_LENGTH = 500;
/** At a table with a player as its GM nobody pays for the words: a player may write at more length. */
export const MAX_ACTION_LENGTH_HUMAN_GM = 1000;
/** What a player in the Game Master's seat can tell at once. */
export const MAX_NARRATION_LENGTH = 4000;

/**
 * A picture the Game Master puts on the table for everyone: one of the game's own scenes by its tag, or a picture
 * from the web by its https address. It stays until the GM takes it away.
 */
export const ShownPictureSchema = z
  .object({
    scene: z.string().regex(/^[a-z0-9-]{1,60}$/).optional(),
    url: z.string().max(500).regex(/^https:\/\/[^\s"'<>]+$/).optional(),
    caption: z.string().trim().max(200).optional(),
  })
  .refine((picture) => (picture.scene === undefined) !== (picture.url === undefined), { message: 'A scene or an address, one of the two' });
export type ShownPicture = z.infer<typeof ShownPictureSchema>;

/** How many notes a Game Master keeps at one table, and how long one may be. */
export const GM_NOTES_MOST = 1000;
export const GM_NOTE_LENGTH = 4000;
export const GM_NOTE_KINDS = ['note', 'person', 'place'] as const;

/** A note of the Game Master's own: a thought, somebody the party met, a place. It stays with the table and is shown to whoever holds the seat. */
export const GmNoteSchema = z.object({
  id: z.number().int().min(1),
  kind: z.enum(GM_NOTE_KINDS),
  title: z.string().trim().max(80),
  text: z.string().max(GM_NOTE_LENGTH),
  /** Marked to come back to. */
  later: z.boolean().optional(),
});
export type GmNote = z.infer<typeof GmNoteSchema>;

/** A monster in the Game Master's list: its index for the tools, its Challenge Rating and its Experience Points. */
export interface GmMonster {
  index: string;
  name: string;
  cr: number;
  xp: number;
  /** Its creature type, in lower case: "undead". */
  type: string;
}

/** What the Game Master may look for in what has happened. */
export const GM_SEARCH_KINDS = ['all', 'story', 'players', 'dice', 'fight', 'characters'] as const;
export type GmSearchKind = (typeof GM_SEARCH_KINDS)[number];

/** One thing that happened, as the Game Master's search shows it. */
export interface GmFoundLine {
  seq: number;
  at: string;
  kind: Exclude<GmSearchKind, 'all'>;
  text: string;
}

export const ClientMessageSchema = z.discriminatedUnion('type', [
  /** The first message of a connection: who the player is and which party's table to sit at. */
  z.object({
    type: z.literal('hello'),
    /** The session token from signing in. */
    token: z.string().min(1).max(100),
    partyId: id,
    /** The character this player speaks for. */
    characterId: id.optional(),
  }),
  /** Asks whether the server still hears this connection. It answers "pong" to this connection alone, also while the GM works. */
  z.object({ type: z.literal('ping') }),
  /** Pick the character this player speaks for, or let go of it with null. */
  z.object({ type: z.literal('claim'), characterId: id.nullable() }),
  z.object({
    type: z.literal('roll'),
    expression: z.string().min(1).max(60),
    reason: z.string().max(80).optional(),
  }),
  /**
   * What a character does, in the player's words. `cast`: a spell those words
   * speak of, cast by the character the connection plays before the GM reads
   * them. If the rules refuse the casting, nothing of the message is taken.
   */
  z.object({
    type: z.literal('action'),
    text: z.string().trim().min(1).max(MAX_ACTION_LENGTH_HUMAN_GM),
    cast: z
      .object({ spell: index, slotLevel: z.number().int().min(1).max(9).optional(), free: z.boolean().optional(), from: itemKey.optional(), targets, choice: z.string().max(32).optional() })
      .optional(),
  }),
  /** A move in a fight, or a spell or feature used outside one. */
  z.object({ type: z.literal('command'), command: CombatCommandSchema }),
  /**
   * The answer to the roll the game waits for. A saving throw or a check is
   * rolled whatever `accept` says; for Heroic Inspiration it says whether to
   * spend it and roll again.
   */
  z.object({ type: z.literal('answer_roll'), characterId: id, accept: z.boolean(), askId: z.number().int().optional() }),
  /**
   * What a character does with the Short Rest a "rest_asked" offered: how many
   * Hit Point Dice it spends, and the levels of the spell slots Arcane
   * Recovery or Natural Recovery brings back, for example [1, 1] or [2].
   */
  z.object({ type: z.literal('short_rest'), characterId: id, hitDice: z.number().int().min(0).max(20), slots: z.array(z.number().int().min(1).max(9)).max(20) }),
  /**
   * Casts a spell on the roll the game waits for, before it is rolled: one of
   * those the "roll_request" offered this connection under `help`.
   * `characterId` is the caster. The roll is then asked for again, with the
   * spell's die among its bonuses. `for` is the character that rolls, where
   * several are asked at the same time.
   */
  z.object({ type: z.literal('help_roll'), characterId: id, spell: z.string().min(1).max(60), slotLevel: z.number().int().min(1).max(9).optional(), for: id.optional() }),
  /**
   * `replaces` is a dead character the sender may play: it leaves the party and the new one takes its place and
   * its Experience Points, so the player levels it up to where the dead one stood. Refused unless the table's
   * `fallen` setting lets a new character in, or nobody in the party is left alive.
   */
  /** Rolls 4d6 six times for a new character of this player. The scores come back as `ability_rolls`. */
  z.object({ type: z.literal('roll_abilities') }),
  z.object({ type: z.literal('create_character'), build: CharacterBuildSchema, replaces: id.optional() }),
  z.object({ type: z.literal('remove_character'), characterId: id }),
  z.object({ type: z.literal('level_up'), characterId: id, choices: LevelUpChoicesSchema }),
  /**
   * The full new list of prepared spells. Allowed while the character's view
   * has `spellChange`: after a Long Rest, or one spell after a Short Rest
   * with Memorize Spell. `classId`: whose spells, for a character of several classes.
   */
  z.object({ type: z.literal('prepare_spells'), characterId: id, spells: z.array(index).max(30), classId: z.enum(CLASS_IDS).optional() }),
  /**
   * A build choice a rest opened again. Allowed for the fields in the
   * character view's `restChoices`: a Circle of the Land Druid's land after a
   * Long Rest, a Fiend Warlock's Fiendish Resilience after any rest, the
   * whole Weapon Mastery list with one weapon swapped after a Long Rest, the
   * two damage types of a Boon of Energy Resistance after a Long Rest, and the
   * two Spell Mastery spells with one of them replaced after a Long Rest.
   */
  z.object({
    type: z.literal('rest_choice'),
    characterId: id,
    choices: z.object(buildShape).pick({ landType: true, fiendishResilience: true, companion: true, weaponMasteries: true, energyResistances: true, spellMastery: true }).partial(),
  }),
  /**
   * Fast Crafting: the item a Crafter makes after a Long Rest. Allowed for
   * the items in the character view's `crafting.options`.
   */
  z.object({ type: z.literal('craft'), characterId: id, item: index }),
  /**
   * A Wizard copies the spell of a Spell Scroll in its bag into its
   * spellbook. Allowed for a scroll whose view has `magic.scroll.copy`
   * without a `bar`. The game asks for the Intelligence (Arcana) check that
   * decides it; the scroll, the coins and the hours are spent either way.
   */
  z.object({ type: z.literal('copy_scroll'), characterId: id, item: itemKey }),
  z.object({
    type: z.literal('equip'),
    characterId: id,
    /** Armor to wear, by its `key` in the bag, or null to take armor off. */
    armor: itemKey.nullable().optional(),
    shield: z.boolean().optional(),
    /** Anything that is worn, by its `key` in the bag: armor, a shield, or a magic item whose view says `worn`. With `on`: put it on (true) or take it off (false). */
    item: itemKey.optional(),
    on: z.boolean().optional(),
  }),
  /**
   * Bind the character to a magic item that asks for Attunement, or end the
   * bond. At a table that plays Attunement by the book the bond forms over
   * the next Short Rest. Not in a fight.
   */
  z.object({ type: z.literal('attune'), characterId: id, item: itemKey, on: z.boolean() }),
  /**
   * Buy from the seller whose wares are laid out ("shop"): `item` is the
   * ware's `key`, `count` how many purchases (one without it). The rules take
   * the listed price. Not in a fight.
   */
  z.object({ type: z.literal('buy'), characterId: id, item: itemKey, count: z.number().int().min(1).max(99).optional() }),
  /**
   * Sell to that seller: `item` is the `key` of the bag entry, `count` how
   * many pieces (one without it). The rules pay what the shop's `offers` say.
   */
  z.object({ type: z.literal('sell'), characterId: id, item: itemKey, count: z.number().int().min(1).max(999).optional() }),
  /**
   * Hand something from the bag to another character of the party: `item` is
   * the `key` of the bag entry, `to` who gets it, `count` how many pieces (one
   * without it). What is worn or attuned stays while it is the last one. Not in
   * a fight.
   */
  z.object({ type: z.literal('give'), characterId: id, item: itemKey, to: id, count: z.number().int().min(1).max(999).optional() }),
  /** `gp`: whole Gold Pieces; its tenths are Silver Pieces, where the table counts them. Hand coins to another character of the party, or with null split them evenly among everybody alive, the giver included. Not in a fight. */
  z.object({ type: z.literal('give_gold'), characterId: id, to: id.nullable(), gp: z.number().min(0.1).max(1_000_000) }),
  /**
   * Start a scenario at its opening scene, or go back to free play with null.
   * Characters are kept, and so is the place in the scenario that is left:
   * `resume` goes back to one of those, without it the scenario starts anew.
   */
  z.object({ type: z.literal('start_scenario'), id: id.nullable(), resume: z.boolean().optional() }),
  /**
   * Before a scenario above the party's level: give each living character below
   * its lowest level the Experience Points for that level. The players level up
   * themselves, and `start_scenario` follows when they are ready.
   */
  z.object({ type: z.literal('raise_party'), scenarioId: id }),
  z.object({
    type: z.literal('settings'),
    characterId: id,
    settings: z
      .object({
        autoOpportunityAttack: z.boolean(),
        autoShield: z.boolean(),
        autoTacticalMind: z.boolean(),
        autoInspiration: z.boolean(),
        autoIndomitable: z.boolean(),
        autoUncannyDodge: z.boolean(),
        autoDeflectAttacks: z.boolean(),
        autoRetaliation: z.boolean(),
        autoCuttingWords: z.boolean(),
        autoDarkOnesLuck: z.boolean(),
        autoHellishRebuke: z.boolean(),
        /** Only with the spell components rule: end the turn with a hand empty instead of a weapon in it. */
        emptyHand: z.boolean(),
        /** One switch per feature the engine uses by itself; only the ones named change. */
        reactions: z.partialRecord(z.enum(AUTO_REACTIONS), z.boolean()),
        /** What the player wants to be asked about each time (`roll_request` of the kind `reaction`), of what is switched on; only the ones named change. */
        ask: z.partialRecord(z.enum(ASKED_REACTIONS), z.boolean()),
      })
      .partial(),
  }),
  /**
   * From the player in the Game Master's seat: one of the GM's actions, by the name and with the fields the AI's
   * tools have. `id` comes back with the result. `force` goes through what the game only warned about.
   */
  z.object({ type: z.literal('gm_action'), id: z.number().int().min(0), name: z.string().min(1).max(40), args: z.record(z.string(), z.unknown()), force: z.boolean().optional() }),
  /** The GM tells the story in writing, and may offer the players up to four next steps. Either may be left out, not both. */
  z.object({ type: z.literal('gm_narrate'), text: z.string().trim().max(MAX_NARRATION_LENGTH), suggestions: z.array(z.string().trim().min(1).max(120)).max(8).optional(), /** The entries of the inbox this answers; without them it answers every one. */ answers: z.array(z.number().int()).max(50).optional() }),
  /** The GM has dealt with what waited in the inbox: these entries, or all of them when none is named. */
  /** A note from the Game Master that only one member of the table is shown. */
  z.object({ type: z.literal('gm_note'), to: z.string().min(1).max(40), text: z.string().trim().min(1).max(1000) }),
  /** The Game Master leaves the rest of the enemy's turn that is waiting to the game. */
  z.object({ type: z.literal('gm_auto') }),
  /** The Game Master puts a picture on the table for everyone, or takes it away with null. */
  z.object({ type: z.literal('gm_show'), picture: ShownPictureSchema.nullable() }),
  /** The Game Master's own notes, all of them: the list replaces the one kept. */
  z.object({ type: z.literal('gm_notes'), notes: z.array(GmNoteSchema).max(GM_NOTES_MOST) }),
  /** The Game Master looks through everything that has happened at the table; the answer is `gm_found` with this id. Without `text`, everything of `kind`. */
  z.object({ type: z.literal('gm_search'), id: z.number().int().min(0), text: z.string().trim().max(80), kind: z.enum(GM_SEARCH_KINDS), before: z.number().int().min(1).optional() }),
  /** Stops the AI's turn that is running, where the table allows it (`gmCancel`). */
  z.object({ type: z.literal('gm_stop') }),
  /** While the party's actions are being collected: takes this player's back to change it, or lets the GM begin with those there are. */
  z.object({ type: z.literal('round'), do: z.enum(['retract', 'proceed']) }),
  /** The Game Master is writing what happens next; sent again every few seconds for as long as they write. */
  z.object({ type: z.literal('gm_typing') }),
  z.object({ type: z.literal('gm_done'), ids: z.array(z.number().int()).max(50).optional() }),
  /** Hands the Game Master's seat to a member of the table by username, or to the AI. `summary` tells whoever takes over what happened so far. */
  z.object({ type: z.literal('gm_seat'), to: z.union([z.object({ username: z.string().min(1).max(100) }), z.literal('ai')]), summary: z.string().trim().max(MAX_NARRATION_LENGTH).optional() }),
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;

/** Machine-readable reasons in an error message. */
export const ERROR_CODES = [
  'bad-message',
  'gm-busy',
  'dice-syntax',
  'rule',
  'invalid-build',
  'not-your-character',
  'in-combat',
  'unknown-character',
  'gm-failed',
  /** The GM's turn was stopped: by a player, or by the table's time limit. */
  'gm-stopped',
  /** The table has used up what it allows the AI for a day. */
  'gm-limit',
  /** Only the player in the Game Master's seat may do that. */
  'not-gm',
  /** The session is over: sign in again. The server closes the connection. */
  'auth',
  /** The player is not a member of the party. The server closes the connection. */
  'no-party',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** The party a table belongs to, and who of its members is connected. */
export interface TableView {
  id: string;
  name: string;
  /** The username of the one who set the table up and may change its settings. */
  founder: string;
  /** `away`: the connection dropped, and the place is kept for a while; such a member still counts as online. */
  members: Array<{ username: string; online: boolean; away?: true }>;
  /** The username of the player in the Game Master's seat; left out where the AI is the GM. */
  gm?: string;
}

/** Whether a user decides how the table plays: its settings and its scenario. The GM where a player is one, and otherwise whoever set the table up. */
export const mayRule = (table: Pick<TableView, 'founder' | 'gm'>, username: string): boolean => username === (table.gm ?? table.founder);

/**
 * The reason a browser closes its connection with (code 1000) when its player
 * leaves the table on purpose. Any other closing is a dropped connection: the
 * player keeps the place and the character for a few minutes.
 */
export const LEFT_TABLE = 'left';

/** The party's actions as they are collected, for one player. */
export interface RoundView {
  /** What was said so far, by the character who does it, in the order it came. */
  said: Array<{ characterId: string; text: string }>;
  /** How many players the GM waits for in all. */
  total: number;
  /** What this player sent; null as long as there is nothing. */
  mine: string | null;
  /** Whether it can still be changed: a spell cast with it has happened. */
  fixed?: true;
  /** When the GM begins with what there is. */
  until: number;
}

/* ------------------------------ a player as Game Master ------------------------------ */

/** One thing that waits for the Game Master: what a player did, a fight that ended, a spell only the story can answer, a scenario that opened. */
export interface GmInboxItem {
  id: number;
  kind: 'action' | 'fight' | 'spell' | 'scenario';
  /** Who did it, and with which character, for a player's action. */
  actor?: string;
  characterId?: string;
  text?: string;
}

/** An encounter of the scenario as it would be started for this party right now. */
export interface GmEncounterNow {
  creatures: Array<{ monster: string; name: string; count: number }>;
  /** What its creatures are worth, and how hard that is for this party. */
  xp?: number;
  difficulty?: string;
}

/** The scenario as its Game Master reads it: the file itself, secrets included, in the game's language. */
export interface GmScenario {
  /** The scenario as packages/scenarios describes it. */
  scenario: unknown;
  /** By encounter id. */
  encounters: Record<string, GmEncounterNow>;
}

/** What only the Game Master is told about where the game stands. */
export interface GmState {
  /** With a scenario on: where the party is and what has come true. */
  scenario: {
    locationId: string;
    flags: string[];
    clocks: Record<string, number>;
    rewards: string[];
    /** Rewards whose flag or place has come and that wait for the GM's hand. */
    due?: string[];
    /** Clues the party has found. */
    clues?: string[];
    /** Encounters already started, and those of them the party won. */
    fought: string[];
    won: string[];
    chronicle: unknown[];
  } | null;
  /** Finds that wait for their player's answer. */
  finds: Array<{ id: string; what: string; place: string }>;
  /** Poisons that have not shown yet. */
  poisons: Array<{ characterName: string; source: string }>;
  /** What a fight may be worth for this party. */
  budget: { low: number; moderate: number; high: number } | null;
  /** In a fight: the Experience Points its enemies are worth together, as a fight won to the end would pay. */
  fightXp?: number;
  /** The notes written for one player's eyes, oldest first. */
  sentNotes?: Array<{ to: string; text: string }>;
  /** In a fight: the enemies' last attack rolls with their bonus, which the table's log leaves out. */
  foeRolls?: string[];
  /** Dead characters the story may bring back. */
  raisable: string[];
  /** Each character's Passive Perception, by character id: what it notices without a roll. */
  passive?: Record<string, number>;
  /** In a fight, with an enemy up that the GM plays: the spells it could cast now, each aimed as the game would aim it. */
  foeSpells?: Array<{ index: string; name: string; cost: 'action' | 'bonus'; targets: string[]; /** The GM may name whom it is for. */ pick?: boolean }>;
  /** In a fight: the legendary enemies, the Legendary Actions each has left, and the GM's word on them ('' is none; unset, the game chooses). */
  legendary?: Array<{ id: string; name: string; left: number; options: string[]; wish?: string }>;
  /** The GM's actions on offer now, by name. */
  actions: string[];
}

/* ------------------------------ table settings ------------------------------ */

/**
 * What a table decides for itself. Whoever founded the party changes it; a
 * change made during a fight counts from the end of that fight.
 */
export const TableSettingsSchema = z.object({
  /** A lost fight: 'rescue' leaves the fallen Stable for someone to find; 'deadly' has them roll their Death Saving Throws to the end. */
  defeat: z.enum(['rescue', 'deadly']),
  /**
   * How the player of a dead character plays on: with a new character that takes its place, by waiting for a way
   * the story offers to raise it at a price, or by choosing between the two.
   */
  fallen: z.enum(['new-character', 'quest', 'both']),
  /**
   * The character of a player who leaves the party or is taken out of it: 'with-player' goes with them, after the
   * fight if there is one; 'stays' belongs to nobody from then on, for the others to play; 'ask' leaves it to whoever
   * leaves or takes them out, each time.
   */
  leavers: z.enum(['with-player', 'stays', 'ask']),
  /** How the GM tells the story. */
  tone: z.enum(['family', 'normal', 'dark']),
  /** Heroic Inspiration one character can hold at a time. */
  heroicInspirationLimit: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  /** The d20s the players roll themselves; the rest are rolled for them at once. */
  playerRolls: z.enum(['all', 'saves-and-checks', 'none']),
  /** How long a player has to roll before the game does; null waits for as long as the player is at the table. */
  rollTimeoutSeconds: z.union([z.literal(60), z.literal(120), z.null()]),
  /** The ways of setting ability scores a new character may use. */
  abilityMethods: z.array(z.enum(ABILITY_METHODS)).min(1),
  /** How often a player may roll 4d6 for the scores of one new character, and then takes one of the rolls; null sets no limit. */
  abilityRolls: z.union([z.literal(1), z.literal(3), z.null()]),
  /** The level a new character comes in at, by the Experience Points for it: its player still levels it up one level at a time. 'scenario' is the lowest level the scenario being played is for. */
  startingLevel: z.union([z.literal('scenario'), z.number().int().min(1).max(20)]),
  /** Standing 10 feet or more above a target gives a ranged attack Advantage, and below it Disadvantage. */
  highGround: z.boolean(),
  /** Characters whose turns follow each other, with no enemy between, take them in any order they like. Not in the rulebook; off unless the table asks for it. */
  sharedTurns: z.boolean(),
  /** The Ready action: one attack or one spell held back until something happens, and let go with the Reaction. In the rulebook; off unless the table asks for it. */
  readyAction: z.boolean(),
  /** A character may take a new level in another class. In the rulebook, and on unless the table says no; whoever has several classes already keeps them and goes on in them. */
  multiclass: z.boolean(),
  /** How often the party may search for things between two rests. */
  finds: z.enum(['few', 'normal', 'many']),
  /** Attunement to a magic item: 'short-rest' has the bond form over the next Short Rest, as the rulebook does; 'anytime' has it at once, outside a fight. */
  attunement: z.enum(['short-rest', 'anytime']),
  /** Time between two Long Rests: 'daily' has sixteen hours lie between them, as the rulebook does; 'anytime' lets the next one begin at once. */
  longRests: z.enum(['daily', 'anytime']),
  /** Ammunition: 'tracked' counts every arrow and bolt and gives half of them back after a fight, as the rulebook does; 'free' never runs out. */
  ammunition: z.enum(['tracked', 'free']),
  /** How many creatures one character can keep called into a fight at a time: null sets no limit, as the rulebook does; 4 keeps a crowd of them from slowing the game. */
  controlledLimit: z.union([z.literal(4), z.null()]),
  /** Food and water are counted: at each midnight of the game's clock a character eats one Rations (or a Goodberry) and needs a Waterskin, or risks Exhaustion. Off unless the table asks for it. */
  provisions: z.boolean(),
  /** Carrying Capacity is counted: a character carries its Strength times 15 in pounds, and what would go over is refused. Off unless the table asks for it. */
  encumbrance: z.boolean(),
  /** Spells ask for their components: a Spellcasting Focus or a Component Pouch, the priced Material components themselves instead of gold, and a free hand in a fight. Off unless the table asks for it. */
  spellComponents: z.boolean(),
  /**
   * An enemy that nobody of the party sees: 'hidden' leaves it off the map, as the rulebook does (the players know that
   * it is there, and not where); 'shadow' shows where it is, as a shadow. What may be aimed at it is the same either way.
   */
  unseenFoes: z.enum(['hidden', 'shadow']),
  /** What every gain of Experience Points is multiplied by: those of a fight, of a scenario's reward and the ones the GM awards. 1 is the rulebook's pace. */
  xpMultiplier: z.union([z.literal(0.5), z.literal(1), z.literal(1.5), z.literal(2), z.literal(3)]),
  /** How fast the screens play: 'standard' gives every animation and sound its time; 'fast' cuts them short, for testing and for those who like a quick game. */
  gameSpeed: z.enum(['standard', 'fast']),
  /** What enemies let out in a fight: 'speech' has those who can speak say things and the rest growl; 'sounds' has all of them only growl and scream; 'off' keeps them quiet. */
  voices: z.enum(['speech', 'sounds', 'off']),
  /**
   * Who the Game Master is: the AI, or one of the players, who then sits at the table without a character. The seat
   * itself changes hands at the table (`gm_seat`), never through the settings form.
   */
  gm: z.enum(['ai', 'player']),
  /**
   * At a table whose Game Master is a player: who plays the enemies in a fight. 'gm' stops at each enemy's turn for
   * the Game Master to play it; 'server' has the game play them, as it does at an AI's table.
   */
  enemies: z.enum(['gm', 'server']),
  /** Silver Pieces are counted too, 10 to a Gold Piece: prices and purses go by tenths of one. Otherwise everything costs whole Gold Pieces. */
  silver: z.boolean(),
  /**
   * At an AI's table with more than one player: what they want to do outside a fight is collected before the GM answers
   * it all at once. The seconds it waits for those who have said nothing yet; null answers each player at once.
   */
  gatherActions: z.union([z.literal(60), z.literal(120), z.literal(300), z.null()]),
  /** How many seconds the AI may take for one turn before it is stopped; null lets it finish. */
  gmTurnLimit: z.union([z.literal(60), z.literal(120), z.literal(300), z.null()]),
  /** Any player at the table may stop the AI's turn that is running. */
  gmCancel: z.boolean(),
  /** US dollars the AI may cost in one day by list prices. No new turn begins once it is reached; null sets no limit. */
  gmSpendLimit: z.union([z.literal(1), z.literal(5), z.literal(10), z.literal(25), z.null()]),
  /** How many turns the AI may take in one day; null sets no limit. */
  gmTurnsPerDay: z.union([z.literal(50), z.literal(100), z.literal(200), z.null()]),
});
export type TableSettings = z.infer<typeof TableSettingsSchema>;

/** The game as it is played when nobody chose otherwise. */
export const DEFAULT_TABLE_SETTINGS: TableSettings = {
  defeat: 'rescue',
  fallen: 'both',
  leavers: 'with-player',
  tone: 'normal',
  heroicInspirationLimit: 1,
  playerRolls: 'all',
  rollTimeoutSeconds: 120,
  abilityMethods: [...ABILITY_METHODS],
  abilityRolls: null,
  startingLevel: 1,
  highGround: true,
  sharedTurns: false,
  readyAction: false,
  multiclass: true,
  finds: 'normal',
  attunement: 'short-rest',
  longRests: 'daily',
  ammunition: 'tracked',
  controlledLimit: null,
  unseenFoes: 'hidden',
  provisions: false,
  encumbrance: false,
  spellComponents: false,
  xpMultiplier: 1,
  gameSpeed: 'standard',
  voices: 'speech',
  gm: 'ai',
  enemies: 'gm',
  silver: false,
  gatherActions: null,
  gmTurnLimit: null,
  gmCancel: false,
  gmSpendLimit: null,
  gmTurnsPerDay: null,
};

/** The settings a table saved, with the defaults for whatever it did not: a table from before a setting existed plays as it always did. */
export function tableSettings(saved: unknown): TableSettings {
  const fields = saved && typeof saved === 'object' ? (saved as Record<string, unknown>) : {};
  const shape = TableSettingsSchema.shape;
  const read = <K extends keyof TableSettings>(key: K): TableSettings[K] => {
    const parsed = shape[key].safeParse(fields[key]);
    return (parsed.success ? parsed.data : DEFAULT_TABLE_SETTINGS[key]) as TableSettings[K];
  };
  return {
    defeat: read('defeat'),
    fallen: read('fallen'),
    leavers: read('leavers'),
    tone: read('tone'),
    heroicInspirationLimit: read('heroicInspirationLimit'),
    playerRolls: read('playerRolls'),
    rollTimeoutSeconds: read('rollTimeoutSeconds'),
    abilityMethods: read('abilityMethods'),
    abilityRolls: read('abilityRolls'),
    startingLevel: read('startingLevel'),
    highGround: read('highGround'),
    sharedTurns: read('sharedTurns'),
    readyAction: read('readyAction'),
    multiclass: read('multiclass'),
    finds: read('finds'),
    attunement: read('attunement'),
    longRests: read('longRests'),
    ammunition: read('ammunition'),
    controlledLimit: read('controlledLimit'),
    unseenFoes: read('unseenFoes'),
    provisions: read('provisions'),
    encumbrance: read('encumbrance'),
    spellComponents: read('spellComponents'),
    xpMultiplier: read('xpMultiplier'),
    gameSpeed: read('gameSpeed'),
    voices: read('voices'),
    gm: read('gm'),
    enemies: read('enemies'),
    silver: read('silver'),
    gatherActions: read('gatherActions'),
    gmTurnLimit: read('gmTurnLimit'),
    gmCancel: read('gmCancel'),
    gmSpendLimit: read('gmSpendLimit'),
    gmTurnsPerDay: read('gmTurnsPerDay'),
  };
}

/** What founding a table takes: its name, and its settings where the founder chose any. */
export const NewTableSchema = NewPartySchema.extend({ settings: TableSettingsSchema.optional() });

/** The settings in force, and those that take their place when the fight going on ends. */
export interface TableSettingsView {
  current: TableSettings;
  pending: TableSettings | null;
}

/**
 * What only the one who plays a character is told about it: what it has left
 * to spend. At the table the players say such things to each other; the game
 * does not show them. What a class gives at most stays on the sheet for all.
 */
export const OWN_EYES_ONLY = ['slots', 'resources', 'portent', 'casts', 'lacking', 'itemCasts', 'itemPowers', 'charges', 'stored', 'storing'] as const;
type OwnEyesOnly = (typeof OWN_EYES_ONLY)[number];

/** A character as a connection is sent it: with what it has left only when that connection may play it. */
export type SeenCharacter = Omit<CharacterView, OwnEyesOnly> & Partial<Pick<CharacterView, OwnEyesOnly>>;

/** A character as someone who does not play it sees it. */
export function asOthersSee(view: CharacterView): SeenCharacter {
  const seen: SeenCharacter = { ...view };
  for (const field of OWN_EYES_ONLY) delete seen[field];
  return seen;
}

/** A fight as someone sees it who does not play the creature whose turn it is: its options would say what it has left. */
export function asOnlookersSee(combat: CombatView): CombatView {
  const { options: _options, ...seen } = combat;
  return seen;
}

const typed = <T>() => z.custom<T>((value) => typeof value === 'object' && value !== null);

export const ServerMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('welcome'),
    protocol: z.number().int(),
    name: z.string(),
    /** The character this connection speaks for. */
    characterId: z.string().nullable(),
    history: z.array(GameEventSchema),
    gmBusy: z.boolean(),
    party: z.array(typed<SeenCharacter>()),
    /** Who speaks for which character: character id to player name. */
    claims: z.record(z.string(), z.string()),
    /** Whom each character belongs to: character id to username. */
    owners: z.record(z.string(), z.string()),
    table: typed<TableView>(),
    combat: typed<CombatView>().nullable(),
    /** What the GM last offered as next steps. */
    /** What this player could do next. */
    suggestions: z.array(z.string()),
    /** How many of them, the first ones, are for this player's character alone. */
    ownSuggestions: z.number().int().optional(),
    scenario: typed<ScenarioView>().nullable(),
    /** The scenarios the party left and can go back to, the one left last first. */
    shelved: typed<ShelvedScenarioView[]>().optional(),
    /** The language the game is played in. */
    language: z.enum(['tr', 'en']).optional(),
    /** The roll the game waits for, if any, and when it is made without the player (milliseconds since 1970). */
    roll: typed<RollRequestView>().nullable().optional(),
    rollDeadline: z.number().optional(),
    /** As `help` of "roll_request". */
    rollHelp: typed<RollHelp[]>().optional(),
    /** What the table decided for itself. */
    settings: typed<TableSettingsView>().optional(),
    /** The seller whose wares are laid out, if any. */
    shop: typed<ShopView>().nullable().optional(),
    /** The time of day in the story. A server from before the clock sends none. */
    time: typed<TimeView>().optional(),
  }),
  /** The scenario in play or the party's place in it changed. */
  z.object({ type: z.literal('scenario'), scenario: typed<ScenarioView>().nullable(), shelved: typed<ShelvedScenarioView[]>().optional() }),
  z.object({ type: z.literal('event'), event: GameEventSchema }),
  /** The party after any change to a character. */
  z.object({
    type: z.literal('party'),
    party: z.array(typed<SeenCharacter>()),
    claims: z.record(z.string(), z.string()),
    owners: z.record(z.string(), z.string()),
    /** The character this connection speaks for. */
    characterId: z.string().nullable(),
  }),
  /** The answer to "ping". */
  z.object({ type: z.literal('pong') }),
  /** Someone joined the party, came to the table or left it. */
  z.object({ type: z.literal('table'), table: typed<TableView>() }),
  /** The fight after any change; null when there is none. */
  z.object({ type: z.literal('combat'), combat: typed<CombatView>().nullable() }),
  /**
   * The game waits for a player to roll, or with null no longer does. Everyone
   * hears it; the character's player answers with "answer_roll". At `deadline`
   * (milliseconds since 1970) the roll is made without them. `help`: the
   * spells the characters this connection may play could cast on the roll
   * before it is made ("help_roll"); there only while there are any.
   */
  z.object({ type: z.literal('roll_request'), request: typed<RollRequestView>().nullable(), deadline: z.number().optional(), help: typed<RollHelp[]>().optional() }),
  /**
   * The party takes a Short Rest and the players choose what their characters
   * do with it ("short_rest"), all at the same time; null once it is over. At
   * `deadline` (milliseconds since 1970) the game chooses for whoever has not.
   */
  z.object({ type: z.literal('rest_asked'), rest: typed<RestAskedView>().nullable(), deadline: z.number().optional() }),
  /**
   * A seller laid out wares, something about them changed (a purchase, a
   * sale, a new price), or with null the party has left the seller.
   */
  z.object({ type: z.literal('shop'), shop: typed<ShopView>().nullable() }),
  /** Time went by in the story. */
  z.object({ type: z.literal('time'), time: typed<TimeView>() }),
  /** The table's settings changed, or a change waits for the fight to end. */
  z.object({ type: z.literal('settings'), current: TableSettingsSchema, pending: TableSettingsSchema.nullable() }),
  /** The GM started or finished working on a turn. `turn` counts GM turns. */
  z.object({ type: z.literal('gm_status'), busy: z.boolean(), turn: z.number().int().optional() }),
  /** What the party wants to do is being collected for one answer of the GM (`gatherActions`); null when nothing waits. */
  z.object({ type: z.literal('round'), round: typed<RoundView>().nullable() }),
  /** A player in the Game Master's seat is writing. Nobody is held up by it; it lapses by itself after a few seconds. */
  z.object({ type: z.literal('gm_writing') }),
  /** A piece of narration that is still being written. */
  z.object({ type: z.literal('narration_delta'), text: z.string(), turn: z.number().int().optional() }),
  /** Two to four next steps the GM offers the players. Empty clears them. */
  /** What this player could do next. The first `own` of them are for their character alone; no other player is sent those. */
  z.object({ type: z.literal('suggestions'), actions: z.array(z.string()), own: z.number().int().optional() }),
  z.object({
    type: z.literal('error'),
    message: z.string(),
    code: z.enum(ERROR_CODES).optional(),
    /** With code "invalid-build": what is wrong with the build. */
    issues: z.array(typed<BuildIssue>()).optional(),
  }),
  /** To one player: every set of scores rolled for the character they are making, oldest first. */
  z.object({ type: z.literal('ability_rolls'), sets: z.array(z.array(z.number().int())) }),
  /** To the Game Master alone: the scenario being played with everything its notes hold, once on sitting down and whenever it changes. */
  z.object({ type: z.literal('gm_scenario'), scenario: typed<GmScenario>().nullable() }),
  /** To the Game Master alone, once on sitting down: every action a GM can take, with its fields as a JSON Schema to draw a form from. */
  z.object({ type: z.literal('gm_forms'), forms: z.array(z.object({ name: z.string(), fields: z.unknown() })) }),
  /** To the Game Master alone: where the game stands behind the screen. */
  z.object({ type: z.literal('gm_state'), state: typed<GmState>() }),
  /** To the Game Master alone: what at the table waits for the GM's answer. */
  z.object({ type: z.literal('gm_inbox'), inbox: typed<GmInboxItem[]>() }),
  /** To the Game Master alone: how the action with this id went. `warning` asks whether to go through with it all the same (`force`). */
  /** A note for this player's eyes alone, from the Game Master. It is not kept: a player who is away does not get it. */
  z.object({ type: z.literal('secret_note'), from: z.string(), text: z.string() }),
  /** For one member, as they sit down: the notes a GM wrote for their eyes alone, oldest first. */
  z.object({ type: z.literal('secret_notes'), notes: z.array(z.object({ from: z.string(), text: z.string() })) }),
  /** To everyone: the picture on the table, or null once it is taken away. */
  z.object({ type: z.literal('shown'), picture: ShownPictureSchema.nullable() }),
  /** To the Game Master alone, once: every monster of the game to choose from, with what it is worth. */
  z.object({ type: z.literal('gm_monsters'), monsters: typed<GmMonster[]>() }),
  /** To the Game Master alone: the notes kept for the seat. */
  z.object({ type: z.literal('gm_notes'), notes: z.array(GmNoteSchema) }),
  /** To the Game Master alone: what the search found, newest first. `more` when there is more, older than the last line: ask again with its `seq` as `before`. */
  z.object({ type: z.literal('gm_found'), id: z.number().int(), lines: typed<GmFoundLine[]>(), more: z.boolean() }),
  /** `told`: for a player in the GM's seat, what the action wrote to the log, in the game's language; `text` is what an AI GM is told of it. */
  z.object({ type: z.literal('gm_result'), id: z.number().int(), ok: z.boolean(), text: z.string(), warning: z.boolean().optional(), told: z.array(z.string()).optional() }),
]);
export type ServerMessage = z.infer<typeof ServerMessageSchema>;
