import type { Ability, AbilityScores, Skill } from './abilities.ts';
import type { KnownSpell } from './character.ts';

/**
 * Reference data the rules engine reads but does not own: weapons, armor,
 * monsters and the catalogue of spells. The engine has no dependency on the
 * SRD files; whoever calls it passes a `Content` built from them (see
 * `@dnd/srd-data`). Classes, species, backgrounds and spell mechanics are code
 * inside the engine, because their effects have to be programmed one by one.
 *
 * Every `index` is the SRD index of the entry, for example "longsword".
 */

export const DAMAGE_TYPES = [
  'acid',
  'bludgeoning',
  'cold',
  'fire',
  'force',
  'lightning',
  'necrotic',
  'piercing',
  'poison',
  'psychic',
  'radiant',
  'slashing',
  'thunder',
] as const;
export type DamageType = (typeof DAMAGE_TYPES)[number];

export const CONDITIONS = [
  'blinded',
  'charmed',
  'deafened',
  'frightened',
  'grappled',
  'incapacitated',
  'invisible',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'stunned',
  'unconscious',
] as const;
export type ConditionId = (typeof CONDITIONS)[number];

export const SIZES = ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'] as const;
export type Size = (typeof SIZES)[number];

export const WEAPON_PROPERTIES = [
  'ammunition',
  'finesse',
  'heavy',
  'light',
  'loading',
  'reach',
  'thrown',
  'two-handed',
  'versatile',
] as const;
export type WeaponProperty = (typeof WEAPON_PROPERTIES)[number];

export const WEAPON_MASTERIES = ['cleave', 'graze', 'nick', 'push', 'sap', 'slow', 'topple', 'vex'] as const;
export type WeaponMastery = (typeof WEAPON_MASTERIES)[number];

/** Distances are in feet. */
export interface RangeBand {
  normal: number;
  long: number;
}

export interface WeaponDef {
  index: string;
  name: string;
  category: 'simple' | 'martial';
  /** True for Ranged weapons (bows, crossbows, slings). Thrown Melee weapons are false. */
  ranged: boolean;
  /** Dice only, without the ability modifier: "1d8". */
  damageDice: string;
  damageType: DamageType;
  /** Damage dice when a Versatile weapon is held in two hands. */
  versatileDice?: string;
  properties: readonly WeaponProperty[];
  mastery?: WeaponMastery;
  /** Range of a Ranged weapon, or throwing range of a Thrown weapon. */
  range?: RangeBand;
}

export interface ArmorDef {
  index: string;
  name: string;
  category: 'light' | 'medium' | 'heavy' | 'shield';
  /** Armor Class the armor gives; for a shield, the bonus (2). */
  baseAc: number;
  /** Whether the Dexterity modifier is added. */
  dexBonus: boolean;
  /** Cap on the Dexterity modifier (2 for Medium armor). */
  maxDexBonus?: number;
  strMinimum: number;
  stealthDisadvantage: boolean;
}

export interface DamageRoll {
  /** Dice with the flat bonus included: "1d6+2". */
  dice: string;
  type: DamageType;
}

/** When something a monster inflicts ends by itself: at the start or end of the monster's next turn, or of its target's. */
export type MonsterDuration = 'source-turn-start' | 'source-turn-end' | 'target-turn-start' | 'target-turn-end';

/** A condition a monster's attack or action gives. Without `until` or `repeat` it lasts until something removes it. */
export interface MonsterCondition {
  id: ConditionId;
  until?: MonsterDuration;
  /** The creature repeats the save at the end of each of its turns; a success ends the condition. */
  repeat?: boolean;
  /** "for 1 hour": hours the condition lasts, when it outlasts the fight. */
  hours?: number;
  /** Grappled: the DC of the check that escapes. */
  escapeDc?: number;
  /** Lasts as long as the grapple the same effect began. */
  withGrapple?: boolean;
  /** Damage at the start of each of the creature's turns while the condition lasts. */
  damage?: DamageRoll;
  /** A failed repeat of the save turns the condition into this one. */
  becomes?: ConditionId;
  endsOnDamage?: boolean;
  /** It holds only while the creature also has this other condition: "While Poisoned, the target also has the Unconscious condition". */
  rides?: ConditionId;
  /** Only when the save failed by this much or more. */
  by?: number;
}

/**
 * Short-lived handicaps the engine knows by name. `exposed`: the next attack
 * against the creature has Advantage. `sapped`: its own next attack has
 * Disadvantage. `burning`: 1d4 Fire damage at the start of its next turn.
 * `edge`: the monster's next attack against it has Advantage.
 */
export const MONSTER_MARKS = ['no-reactions', 'slowed', 'sapped', 'exposed', 'no-healing', 'burning', 'edge'] as const;
export type MonsterMark = (typeof MONSTER_MARKS)[number];

/** What an attack or a special action does to a creature besides its plain damage. */
export interface MonsterEffect {
  /** Only creatures of this size or smaller. */
  maxSize?: Size;
  /** Only when the monster came at the target this turn ("moved 20+ feet straight toward it"). */
  charge?: boolean;
  /** Creature types it does nothing to: "undead". */
  notTypes?: readonly string[];
  /** A saving throw that avoids all of it. A special action has its own save and leaves this out. */
  save?: { ability: Ability; dc: number };
  damage?: readonly DamageRoll[];
  conditions?: readonly MonsterCondition[];
  /** Push the creature out of melee, or pull it into melee with the monster. */
  move?: 'push' | 'pull';
  /** Feet of the push or the pull on a battle map. A pull without it brings the creature all the way. */
  distance?: number;
  /** Without `until`, a mark lasts to the end of the creature's next turn. */
  marks?: ReadonlyArray<{ id: MonsterMark; until?: MonsterDuration }>;
  /** The creature's Hit Point maximum drops by the damage it just took from the attack or action. */
  drain?: boolean;
}

/** Damage an attack deals only sometimes: on top of its own, or in place of its first roll. */
export interface ConditionalDamage {
  when: 'advantage' | 'bloodied' | 'target-bloodied' | 'grappling' | 'charge';
  damage: DamageRoll;
  replaces?: boolean;
}

export interface MonsterAttack {
  name: string;
  kind: 'melee' | 'ranged';
  attackBonus: number;
  /** Melee reach in feet (5 when the stat block does not say). */
  reach?: number;
  range?: RangeBand;
  /** Damage dealt on every hit. Conditional extra damage does not belong here. */
  damage: readonly DamageRoll[];
  conditional?: readonly ConditionalDamage[];
  /** What a hit does besides damage: conditions, pushes, saves. */
  effects?: readonly MonsterEffect[];
}

/**
 * The shape of an area on a battle map. `feet` is the radius of a Sphere or a
 * Cylinder (both are a "sphere" here: the map is flat), the side of a Cube, the
 * length of a Cone or a Line, and how far an Emanation reaches from its creature.
 */
export interface AreaShape {
  kind: 'sphere' | 'cube' | 'cone' | 'line' | 'emanation';
  feet: number;
  /** A Line's width; 5 feet when left out. */
  width?: number;
  /** It starts from the creature that makes it. A Cone and an Emanation always do; a Line or a Cube may, and a Sphere never does. */
  own?: boolean;
}

/**
 * A special action that is not an attack roll: a breath weapon, a gaze, an
 * aura, a burst when the monster dies. With a `save`, creatures that fail take
 * the damage and the effects; without one, everyone it reaches does.
 */
export interface MonsterAction {
  name: string;
  /** An action or Bonus Action of its turn, or something that happens by itself at the end of its turn or when it dies. */
  time: 'action' | 'bonus' | 'turn-end' | 'death';
  save?: { ability: Ability; dc: number };
  /**
   * Up to `max` enemies in one zone: the monster's own, or one within `range`
   * feet. `adjacent`: only creatures in melee with the monster. `needs`: only
   * creatures the monster holds in a grapple, or that have the condition.
   */
  target: {
    max: number;
    range: number | 'self';
    adjacent?: boolean;
    needs?: 'grappled' | 'frightened';
    maxSize?: Size;
    notTypes?: readonly string[];
    /** The area's shape: on a battle map it is laid as the monster aims it and catches whoever stands in it, and `max` no longer counts. */
    shape?: AreaShape;
  };
  damage?: readonly DamageRoll[];
  /** A creature that fails the save with this many Hit Points or fewer drops to 0 instead of taking the damage. */
  dropsAtOrBelow?: number;
  onSuccess: 'half' | 'none';
  effects?: readonly MonsterEffect[];
  /** Recharge: after a use, a d6 at the start of each of its turns brings it back on this number or higher. */
  recharge?: number;
  perDay?: number;
  /** How Multiattack uses it: along with its attacks, or in place of one of them. */
  multiattack?: 'adds' | 'replaces';
}

/** Stat block traits the engine plays. */
export interface MonsterPassives {
  /** Advantage on attacks against a creature that has one of the monster's allies next to it. */
  packTactics?: boolean;
  /** Advantage on attacks against a creature that is missing Hit Points. */
  bloodFrenzy?: boolean;
  /** While Bloodied: Advantage on attack rolls and saving throws. */
  bloodiedFrenzy?: boolean;
  /** Attack rolls against it have Disadvantage unless it is Incapacitated. */
  blurredForm?: boolean;
  /** Advantage on saving throws against spells. */
  magicResistance?: boolean;
  /** Failed saves it can turn into successes, per day. */
  legendaryResistance?: number;
  /** Hit Points regained at the start of each of its turns; damage of a listed type stops it for a turn. */
  regeneration?: { amount: number; stoppedBy?: readonly DamageType[] };
  /** Dropping to 0 Hit Points, a Constitution save (DC 5 + the damage) leaves it at 1; not against Radiant damage or a Critical Hit. */
  undeadFortitude?: boolean;
  /** Leaving melee draws no Opportunity Attacks. */
  flyby?: boolean;
  evasion?: boolean;
  /** Always has the Invisible condition. */
  invisible?: boolean;
  /** Reaction: this much Armor Class against a melee hit that it would turn; with `riposte`, a melee attack back when it does. */
  parry?: { bonus: number; riposte?: boolean };
  /** Damage of this type heals it instead. */
  absorbs?: DamageType;
}

export interface MonsterDef {
  index: string;
  name: string;
  size: Size;
  /** Creature type in lower case: "undead", "humanoid", "beast". */
  type: string;
  armorClass: number;
  hitPoints: number;
  /** Hit Dice expression, used when the GM wants rolled Hit Points: "3d6". */
  hitDice: string;
  /** Walking Speed in feet. */
  speed: number;
  /** Fly Speed and Swim Speed in feet, for a creature that has them. */
  fly?: number;
  swim?: number;
  abilities: AbilityScores;
  proficiencyBonus: number;
  /** Total saving throw bonuses for the saves the monster is proficient in. */
  savingThrows: Partial<Record<Ability, number>>;
  /** Total skill bonuses listed in the stat block. */
  skills: Partial<Record<Skill, number>>;
  resistances: readonly DamageType[];
  vulnerabilities: readonly DamageType[];
  immunities: readonly DamageType[];
  conditionImmunities: readonly ConditionId[];
  challengeRating: number;
  xp: number;
  attacks: readonly MonsterAttack[];
  /**
   * The Multiattack action: make `count` attacks, each with one of `options`
   * (attack names). "One Bite and one Claw" is two entries; "two attacks, using
   * Scimitar or Shortbow in any combination" is one entry with count 2.
   */
  multiattack?: ReadonlyArray<{ options: readonly string[]; count: number }>;
  /** Special actions that are not attack rolls. */
  actions?: readonly MonsterAction[];
  passives?: MonsterPassives;
  /** The spells of its Spellcasting and of the entries that cast one spell each. */
  spellcasting?: MonsterSpellcasting;
  legendary?: MonsterLegendary;
  /** Stat block text the engine does not model yet; the GM narrates around it. */
  notes?: readonly string[];
}

/** What the engine needs to know about any SRD spell, including those it has no mechanics for. */
export interface SpellInfo {
  index: string;
  name: string;
  /** 0 for cantrips. */
  level: number;
  /** Magic school index: "evocation". */
  school: string;
  /** Class indexes whose spell list has the spell. */
  classes: readonly string[];
  /** "minutes" covers every casting time longer than a turn. */
  castingTime: 'action' | 'bonus' | 'reaction' | 'minutes';
  ritual: boolean;
  concentration: boolean;
  /** Set when the spell makes a spell attack roll. */
  attack?: 'melee' | 'ranged';
  /** Set when the spell's targets make a saving throw. `onSuccess` says what a success does to the damage. */
  save?: { ability: Ability; onSuccess?: 'none' | 'half' | 'other' };
  /** Range in feet when the range is a plain distance. */
  rangeFeet?: number;
  damage?: {
    type?: DamageType;
    /** Dice by the slot level used to cast the spell. */
    bySlotLevel?: Record<number, string>;
    /** Cantrip dice by character level (1, 5, 11, 17). */
    byCharacterLevel?: Record<number, string>;
  };
  /** Healing dice by slot level. "MOD" stands for the spellcasting ability modifier. */
  healing?: Record<number, string>;
}

/** The dice the rule data gives a spell: what a roll preview of it is made from. */
export interface SpellDice {
  save?: { ability: Ability; half: boolean };
  damage?: NonNullable<SpellInfo['damage']>;
  healing?: Record<number, string>;
}

export function spellDice(info: SpellInfo | undefined): SpellDice | undefined {
  if (!info || (!info.save && !info.damage && !info.healing)) return undefined;
  return {
    ...(info.save ? { save: { ability: info.save.ability, half: info.save.onSuccess === 'half' } } : {}),
    ...(info.damage ? { damage: info.damage } : {}),
    ...(info.healing ? { healing: info.healing } : {}),
  };
}

/** What a monster does with one Legendary Action, right after another creature's turn. */
export interface LegendaryAction {
  name: string;
  /** "It can't take this action again until the start of its next turn." */
  once?: boolean;
  /** It makes one of these attacks; with `moves` it first goes up to its target. */
  attack?: readonly string[];
  moves?: boolean;
  /** It casts this spell of its stat block. */
  spell?: string;
  /** A saving-throw effect the Legendary Action has of its own. */
  special?: MonsterAction;
  /** It uses the special action of this name. */
  uses?: string;
}

export interface MonsterLegendary {
  /** Legendary Actions between two of its turns. */
  uses: number;
  actions: readonly LegendaryAction[];
}

/** One spell of a stat block, the way this monster casts it. */
export interface MonsterSpell {
  spell: KnownSpell;
  /** The level it is cast at. */
  level: number;
  /** Castings a day; absent when the monster casts it at will. */
  perDay?: number;
  /** The stat block entry whose daily uses the spell shares with the others under it: "Protective Magic". */
  pool?: string;
  /** Cast with a Bonus Action, as a Reaction or as a Legendary Action, where the stat block gives the spell an entry of that kind. */
  time?: 'bonus' | 'reaction' | 'legendary';
  /** How Multiattack works the spell in: besides its attacks, or in place of one of them. */
  multiattack?: 'adds' | 'replaces';
  /** The spell deals damage. One that does not is not worth casting turn after turn. */
  damages?: boolean;
}

/** A monster's magic: no spell slots, and the numbers the stat block prints. */
export interface MonsterSpellcasting {
  ability: Ability;
  dc: number;
  attackBonus: number;
  spells: readonly MonsterSpell[];
}

/**
 * What failing a saving throw outside a fight does to a character. One
 * description serves a trap the GM makes up, a poison of the rules and
 * anything else a save decides: the engine applies all of it.
 */
export interface SaveConsequence {
  /** Damage the failure deals; with `half`, a success deals half of it. */
  damage?: { dice: string; type?: DamageType; half?: boolean };
  /** A condition the failure gives. */
  condition?: ConditionId;
  /** How long the condition lasts, as a number or as dice ("4d6"); an hour without it. */
  hours?: number | string;
  /** Conditions that hold for as long as the first one does: "also Unconscious while Poisoned in this way". */
  also?: ReadonlyArray<{
    id: ConditionId;
    /** Only when the save failed by this much or more. */
    by?: number;
    /** It ends when the creature takes damage. */
    wakes?: boolean;
  }>;
  /** The creature's Speed is halved while the condition lasts. */
  slows?: boolean;
  /**
   * After a failure the save is made again and again: each turn for something
   * that is over within a minute, each day for something that lingers. A
   * failed repeat deals `damage`, of the type of the first damage; after
   * `successes` repeats that succeeded, it is over.
   */
  repeat?: { every: 'turn' | 'day'; successes: number; damage?: string };
  /** Nothing is felt, and no save is made, until midnight. Whatever ends the Poisoned condition before then undoes it. */
  delayed?: boolean;
}

/** A poison with its saving throw and what a failure does. */
export interface PoisonDef {
  index: string;
  name: string;
  ability: Ability;
  dc: number;
  onFail: SaveConsequence;
  /** The rule as written. */
  text: string;
}

export interface Content {
  weapon(index: string): WeaponDef | undefined;
  armor(index: string): ArmorDef | undefined;
  monster(index: string): MonsterDef | undefined;
  spell(index: string): SpellInfo | undefined;
  /** The name of any piece of equipment, for items that are neither a weapon nor armor. */
  itemName?(index: string): string | undefined;
  /** A poison by its index or its English name. */
  poison?(name: string): PoisonDef | undefined;
}

/** A `Content` over plain lists, for tests and for adapters that load everything up front. */
export function createContent(data: {
  weapons?: readonly WeaponDef[];
  armor?: readonly ArmorDef[];
  monsters?: readonly MonsterDef[];
  spells?: readonly SpellInfo[];
}): Content {
  const byIndex = <T extends { index: string }>(items: readonly T[] | undefined) =>
    new Map((items ?? []).map((item) => [item.index, item]));
  const weapons = byIndex(data.weapons);
  const armor = byIndex(data.armor);
  const monsters = byIndex(data.monsters);
  const spells = byIndex(data.spells);
  return {
    weapon: (index) => weapons.get(index),
    armor: (index) => armor.get(index),
    monster: (index) => monsters.get(index),
    spell: (index) => spells.get(index),
  };
}
