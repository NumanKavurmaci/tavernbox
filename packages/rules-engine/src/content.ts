import type { Ability, AbilityScores, Skill } from './abilities.ts';
import type { KnownSpell } from './character.ts';
import type { ClassId } from './classes.ts';
import type { Bonuses } from './modifiers.ts';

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

/** Special senses; a creature has each to a distance in feet. */
export const SENSES = ['darkvision', 'blindsight', 'tremorsense', 'truesight'] as const;
export type Sense = (typeof SENSES)[number];
export type Senses = Partial<Record<Sense, number>>;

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
  /** Ammunition: the index of what the weapon shoots, "arrows" for a bow. */
  ammunition?: string;
  /** A magic weapon: the index of the plain weapon it is made from. Its own `index` then names the magic item (see `weaponOf`). */
  base?: string;
  /** What the magic of a magic weapon adds, once it works for its wielder. */
  magic?: WeaponMagic;
}

/**
 * What a magic weapon does on a hit besides its bonus. It reads like the
 * effect of a monster's attack, with the tests only a weapon has.
 */
export interface WeaponRider extends MonsterEffect {
  /** Only on a hit made at range: a hammer that was thrown. */
  ranged?: boolean;
  /** Only when the d20 of the attack shows a 20. */
  natural20?: boolean;
  /** Dice the hit itself deals on top, so a Critical Hit doubles them; of the weapon's own damage type when `type` is left out. */
  extra?: { dice: string; type?: DamageType };
  /**
   * The wielder pays for it with charges of the weapon, named with the attack
   * and taken on a hit: `each` for one measure of the rider, whose `extra`
   * dice come once per measure, and no more than `most` charges on one hit
   * (Staff of Striking: 1 each, 3 at most).
   */
  paid?: { each: number; most: number };
  /** It works while the weapon has a charge left, and takes one when it slays (Nine Lives Stealer). */
  spends?: true;
}

/** The magic of a magic weapon. */
export interface WeaponMagic {
  /** Bonus to attack rolls and damage rolls made with it. */
  bonus?: number;
  /** Against creatures of these types the bonus is this one instead (Mace of Smiting). */
  versus?: { types: readonly string[]; bonus: number };
  /** The damage types it deals in place of the plain weapon's own; of several, each hit deals the one that hurts most. */
  deals?: readonly DamageType[];
  /** Resistance to these damage types does not lessen its damage (Vorpal Sword). */
  pierces?: readonly DamageType[];
  /** Properties the plain weapon lacks: a Longsword with Finesse, a Warhammer that is thrown. */
  properties?: readonly WeaponProperty[];
  /** The range that comes with a Thrown property it adds. */
  range?: RangeBand;
  /** Thrown, it flies back to the hand. */
  returns?: true;
  riders?: readonly WeaponRider[];
}

/** What kind of weapon it is, magic or not: "longsword". Rules about a kind of weapon ask this, never `index`. */
export const weaponKind = (weapon: Pick<WeaponDef, 'index' | 'base'>): string => weapon.base ?? weapon.index;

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
  /** Magic armor: the index of the plain armor it is made from (see `armorOf`). */
  base?: string;
}

/** A spell a magic item casts for whoever has it: at the spell's own casting time, without a slot. */
export interface ItemCast {
  spell: string;
  /** Charges of the item one casting takes. Without it the casting takes none: it is free, or counted by `daily`. */
  charges?: number;
  /** The charges one casting can take in all: each one over `charges` casts the spell a level higher (Wand of Fireballs: 3). */
  upTo?: number;
  /** The charges over the first only add to what the spell does: it stays at its own level (Necklace of Fireballs). */
  sameLevel?: true;
  /** How far the item takes the spell, in feet, where that is not the spell's own range. */
  range?: number;
  /** Castings from one dawn to the next, for an item that counts those instead of charges (Circlet of Blasting: 1). */
  daily?: number;
  /** The level it is cast at, when that is higher than the spell's own (Robe of Stars: Magic Missile at level 5). */
  level?: number;
  /** The item's own save DC and spell attack bonus; the caster's where the item names none. */
  dc?: number;
  attack?: number;
  /** It works on its bearer alone (Ring of Jumping). */
  self?: true;
}

/**
 * A spell that waits in a magic item: `level` is the slot it was cast into
 * the item with, and the numbers are those of the one who cast it there.
 */
export interface StoredSpell {
  spell: string;
  level: number;
  ability: Ability;
  /** The caster's modifier of that ability, save DC and spell attack bonus. */
  mod: number;
  dc: number;
  attack: number;
}

/** Where a magic item sits on its owner. Each place holds one item; hands hold two rings. */
export type MagicSlot = 'weapon' | 'armor' | 'shield' | 'ring' | 'cloak' | 'boots' | 'head' | 'hands' | 'neck' | 'waist' | 'body' | 'held' | 'none';

/**
 * What the rules engine knows about one magic item. The table is rule data
 * (`MAGIC_ITEMS`); the engine reads an entry and never asks for an item by
 * name.
 */
/** What a magic item does to whoever uses it. */
export interface ItemBoon {
  /** A Fly Speed of so many feet, for the rest of the fight. */
  fly?: number;
  /** Speed is doubled, and Opportunity Attacks against the creature have Disadvantage (Boots of Speed). */
  swift?: true;
  /** The Invisible condition, which an attack or a spell of its own does not end. */
  invisible?: true;
  /** One expended spell slot of this level or lower comes back: the highest there is (Pearl of Power). */
  slot?: number;
  /** Hit Points back: the dice (Periapt of Health). */
  heal?: string;
  /** What it does is told in the story: the rules take what the use costs, and the GM says what comes of it (Wand of Secrets). */
  told?: true;
  /**
   * Creatures of the rule data that come to fight for the user until the fight
   * is over: `count` of one stat block, or of the one a die picks when
   * `creatures` names several (a Bag of Tricks). Between fights the GM tells
   * what comes of it.
   */
  summon?: { creatures: readonly string[]; count?: number };
}

/**
 * Something a magic item does when its holder uses it, other than casting a
 * spell: an effect of its own. It is paid like a casting from the item, with
 * charges or by the day, or with nothing.
 */
export interface ItemPower {
  /** What a command names it by: "paralyze". */
  id: string;
  /** "Paralyzing ray"; an item with one power is used under its own name. */
  name: string;
  /**
   * An action or Bonus Action of the user's turn; or a Reaction the item
   * takes by itself, `when` a Dexterity save of its wearer has failed, to
   * make it a success (Ring of Evasion).
   */
  time: 'action' | 'bonus' | 'reaction';
  when?: 'dex-save-failed';
  charges?: number;
  daily?: number;
  /** What it does to others, in the shape of a monster's special action: whom it reaches, the save against it, the damage and what else befalls those who fail. */
  action?: Pick<MonsterAction, 'save' | 'target' | 'damage' | 'onSuccess' | 'effects'>;
  /** What it does to its user. */
  self?: ItemBoon;
}

export interface MagicItemDef {
  index: string;
  slot: MagicSlot;
  /**
   * The plain weapons or pieces of armor it can be made from. With one, the
   * item is always that ("trident"); with several, each one in a bag says
   * which it is in its own `base`. Without the list the item is a thing of
   * its own: a cloak, a ring, a wand.
   */
  bases?: readonly string[];
  /** "uncommon", "very-rare": for whoever shows the item. */
  rarity?: string;
  /**
   * The item does nothing for a creature that is not attuned to it. Some bind
   * only to certain classes, only to someone who casts spells, or only to
   * certain species; `orWith` names another item whose bond opens this one
   * to anybody (a Belt of Dwarvenkind for a Dwarven Thrower).
   */
  attunement?: true | { classes?: readonly ClassId[]; caster?: true; species?: readonly string[]; orWith?: string };
  /** What it gives all the time to the creature that wears it (or, for a thing that is not worn, carries it) and is attuned to it if it has to be. */
  mods?: Bonuses;
  /** A magic weapon: its bonus, and what else it does when it hits. */
  weapon?: WeaponMagic;
  /** A bag that holds more than it weighs: the pounds its owner carries in it without feeling them (Bag of Holding). */
  holds?: number;
  /** Magic ammunition: what it adds to the attack and damage rolls of the shot it is spent on. `bases` are the plain ammunition it comes as. */
  ammunition?: { bonus: number };
  /** The charges it holds, and the dice of those that come back at dawn; all of them come back when no dice are given. */
  charges?: { max: number; regain?: string };
  /** The spells cast from it. */
  casts?: readonly ItemCast[];
  /** What else its holder does with it. */
  powers?: readonly ItemPower[];
  /**
   * What makes the item magic is told in the story: the rules apply none of
   * it, and the GM plays it from the item's own text. A weapon or a shield
   * with this is still the piece it is made from.
   */
  narrative?: true;
  /**
   * The item is cursed. Nothing shows it until a creature is attuned to it;
   * from then on the bond does not end and the item does not come off, until
   * Remove Curse or the like breaks the bond (`cursedBonds`, `liftCurses`).
   */
  curse?: true;
  /** It holds spells that are cast into it, this many levels of them at a time, until the one it works for casts them (Ring of Spell Storing: 5). */
  stores?: number;
  /**
   * Magic armor that is unlike the plain piece it is made from: `light` has
   * no Strength requirement and no Disadvantage on Stealth (Mithral),
   * `trained` is worn without the training for it (Elven Chain).
   */
  armor?: { light?: true; trained?: true };
  /** It works only while its wearer has neither armor nor a Shield on (Bracers of Defense). */
  bare?: true;
}

export interface DamageRoll {
  /** Dice with the flat bonus included: "1d6+2". */
  dice: string;
  type: DamageType;
}

/** When something a monster inflicts ends by itself: at the start or end of the monster's next turn, or of its target's. A minute counts by the monster's turns. */
export type MonsterDuration = 'source-turn-start' | 'source-turn-end' | 'target-turn-start' | 'target-turn-end' | 'minute';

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
 * `edge`: the monster's next attack against it has Advantage. `halted`: its
 * Speed is 0. `weakened`: Disadvantage on Strength-based D20 Tests, and a die
 * (`value`: its sides) off every damage roll.
 */
/** The curses the rules follow on a creature (`CURSES` says what each does). Any other curse is the GM's to tell. */
export const CURSE_IDS = ['mummy-rot', 'lycanthropy', 'restless'] as const;
export type CurseId = (typeof CURSE_IDS)[number];

export const MONSTER_MARKS = ['no-reactions', 'slowed', 'sapped', 'exposed', 'no-healing', 'burning', 'edge', 'halted', 'weakened'] as const;
export type MonsterMark = (typeof MONSTER_MARKS)[number];

/**
 * Swallow: the creature is inside the monster, Blinded and Restrained, with
 * Total Cover between it and everything outside, and the monster's insides
 * eat at it turn after turn.
 */
export interface Swallow {
  /** Creatures the monster holds inside it at a time. */
  max: number;
  /** What a swallowed creature takes on each of the monster's turns. */
  damage: readonly DamageRoll[];
  /** When it takes it: at the start or at the end of the monster's turn. */
  at: 'start' | 'end';
  /** Damage from inside in a single turn that makes the monster save (Constitution) or bring up everything it swallowed. */
  out?: { damage: number; dc: number };
  /** Giant Frog: the damage comes once, at the end of its next turn, and what lives through it is brought up. */
  once?: true;
  /** An attack the monster cannot make while its mouth is full: "Bite". */
  bars?: string;
  /** Kraken: whoever is inside it is Restrained and not Blinded. */
  sighted?: true;
}

/** What an attack or a special action does to a creature besides its plain damage. */
export interface MonsterEffect {
  /** Only creatures of this size or smaller. */
  maxSize?: Size;
  /** Only when the monster came at the target this turn ("moved 20+ feet straight toward it"). */
  charge?: boolean;
  /** Creature types it does nothing to: "undead". */
  notTypes?: readonly string[];
  /** Only creatures of these types: "giant". */
  types?: readonly string[];
  /** Only a creature that has this many Hit Points or fewer when the effect comes to it. */
  hpAtMost?: number;
  /** Only a creature that has this condition already: "If the target is Poisoned, it is Paralyzed". */
  needs?: ConditionId;
  /** A saving throw that avoids all of it. A special action has its own save and leaves this out. */
  save?: { ability: Ability; dc: number };
  damage?: readonly DamageRoll[];
  /** Whoever dealt `damage` gains what the creature took of it as Temporary Hit Points. */
  leech?: boolean;
  /** The creature dies. One that has Legendary Resistance left and made no save against this spends a use and lives. */
  slays?: boolean;
  conditions?: readonly MonsterCondition[];
  /** What a creature that made the save has instead. */
  saved?: readonly MonsterCondition[];
  /** Push the creature out of melee, or pull it into melee with the monster. */
  move?: 'push' | 'pull';
  /** Feet of the push or the pull on a battle map. A pull without it brings the creature all the way. */
  distance?: number;
  /** Without `until`, a mark lasts to the end of the creature's next turn; with `repeat`, until the creature makes the save at the end of one of its turns. */
  marks?: ReadonlyArray<{ id: MonsterMark; until?: MonsterDuration; repeat?: boolean; value?: number }>;
  /** Levels of Exhaustion the creature gains. */
  exhaustion?: number;
  /** The creature loses its Concentration. */
  unfocuses?: boolean;
  /** The creature's Hit Point maximum drops by the damage it just took from the attack or action. */
  drain?: boolean;
  /** The creature is cursed, until Remove Curse or the like lifts it. */
  curse?: CurseId;
  /** The monster swallows the creature. */
  swallow?: Swallow;
  /**
   * The creature's turn goes by a d8: most of the time it does nothing, and on a 7 or an 8 it makes one melee attack
   * against a creature next to it, picked at random. For a `presence`, which comes to a creature as its turn starts.
   */
  addles?: boolean;
  /**
   * The creature is Charmed by the monster and fights for it. `hurt`: it repeats the save whenever it takes damage.
   * `possession`: the monster goes into the creature and is nowhere to be found until that body drops to 0 Hit Points.
   */
  dominates?: { hurt?: true; possession?: true };
  /**
   * A song that draws the creature in (a harpy's Luring Song): Charmed and Incapacitated while the monster concentrates
   * on it, and on its turn it walks toward the monster. It repeats the save at the end of each of its turns and when
   * something other than the monster hurts it.
   */
  lures?: true;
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
  /** Other damage types the attack can deal in place of its own: each hit deals whichever gets through best. */
  types?: readonly DamageType[];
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
  /**
   * An action or Bonus Action of its turn, or something that happens by itself: at the end of its turn, when it dies,
   * or (`presence`) to each creature that starts its turn in reach of it while the monster is not Incapacitated.
   */
  time: 'action' | 'bonus' | 'turn-end' | 'death' | 'presence';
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
    /** 'sees': only a creature the monster can see. 'seen': only one that can see the monster (a ghost's visage). */
    sight?: 'sees' | 'seen';
    maxSize?: Size;
    notTypes?: readonly string[];
    /** Only creatures of these types: "humanoid". */
    types?: readonly string[];
    /** The area's shape: on a battle map it is laid as the monster aims it and catches whoever stands in it, and `max` no longer counts. */
    shape?: AreaShape;
    /** "Each creature of its choice": the area leaves the user's own side alone. */
    spares?: boolean;
  };
  damage?: readonly DamageRoll[];
  /** A creature that fails the save with this many Hit Points or fewer drops to 0 instead of taking the damage; with `slays`, it dies. */
  dropsAtOrBelow?: number;
  slays?: boolean;
  /** A creature that makes the save against a `presence` is immune to it from then on. */
  inures?: boolean;
  /**
   * The monster teleports up to so many feet, to a free square it can see. What the action does to creatures happens
   * around the space it left, or with `strikes: 'after'` around the one it lands on; with neither damage nor effects
   * the teleport is all there is to it.
   */
  leap?: { feet: number; strikes?: 'after' };
  /**
   * The monster throws the creature the action is used on to a free square within so many feet of itself. One enemy
   * of the monster that it lands next to is caught in the action with it.
   */
  fling?: { feet: number };
  onSuccess: 'half' | 'none';
  effects?: readonly MonsterEffect[];
  /** Recharge: after a use, a d6 at the start of each of its turns brings it back on this number or higher. */
  recharge?: number;
  perDay?: number;
  /** Ready only once the action of this name is used up: a sphinx's roars come in their order. */
  after?: string;
  /** How Multiattack uses it: along with its attacks, as the one of several that suits the moment ("uses X, Y, or Z"), or in place of one of the attacks. */
  multiattack?: 'adds' | 'either' | 'replaces';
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
  /** One Reaction on every turn of the fight, not one a round. */
  reactive?: boolean;
  /** Reflective Carapace: a Magic Missile or a spell with a ranged attack roll does nothing to it, and one time in six turns on its caster. */
  reflective?: boolean;
  /** Reaction: this much Armor Class against a melee hit that it would turn; with `riposte`, a melee attack back when it does. */
  parry?: { bonus: number; riposte?: boolean };
  /** Damage of this type heals it instead. */
  absorbs?: DamageType;
  /** In sunlight: Disadvantage on attack rolls and ability checks (Sunlight Sensitivity), or on every D20 Test (Sunlight Weakness). */
  sunlight?: 'sensitivity' | 'weakness';
  /** Its Darkvision sees through the Darkness a spell makes. */
  unimpeded?: boolean;
  /** Heated Body: a creature that hits it with a melee attack takes this damage. */
  heated?: DamageRoll;
  /** Standard actions it takes as a Bonus Action: a goblin's Nimble Escape, a spy's Cunning Action. */
  bonusActions?: ReadonlyArray<'dash' | 'disengage' | 'hide'>;
  /**
   * Reaction to a hit by an attack roll (a Mummy Lord's Whirlwind of Sand): this much Armor Class against it, and when
   * the attack is over a teleport of up to so many feet. Each enemy within 5 feet of where it lands has the condition
   * until the end of the monster's next turn.
   */
  whirl?: { name: string; bonus: number; feet: number; condition?: ConditionId };
  /**
   * Reaction to an enemy that ends its turn within so many feet and in sight (a Nalfeshnee's Pursuit): the monster
   * teleports to within `within` feet of it.
   */
  pursuit?: { name: string; feet: number; within: number };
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
  /** The Initiative bonus of the stat block, where it is more than the Dexterity modifier. */
  initiative?: number;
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
  /** For a stat block with a lair: the Experience Points it is worth there, where it also has one more Legendary Resistance and one more Legendary Action. */
  lairXp?: number;
  /** The special senses of its stat block, in feet. */
  senses?: Senses;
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
  /** As the rules word it: "Instantaneous", "up to 1 minute", "8 hours". */
  duration?: string;
  /** As the rules word it: "Action", "1 minute", "8 hours". */
  castingTimeText?: string;
  /** As the rules word it: "Self", "Touch", "60 feet". */
  range?: string;
  /** What a higher spell slot adds, where one adds anything. */
  higherLevel?: string;
  description?: string;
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
  /** The Material component as the rules word it, when the spell has one: "a diamond worth 300+ GP, which the spell consumes". */
  material?: string;
  /** Its components: Verbal, Somatic, Material. Where the data does not say, the spell is taken to be spoken. */
  components?: readonly ('V' | 'S' | 'M')[];
}

/**
 * What a spell's Material components cost. Gold stands in for the things
 * themselves: nobody looks for a diamond in the pack.
 */
export interface SpellCost {
  /** What the priced components are worth together, in GP: the caster's purse must hold as much. */
  gp: number;
  /** The part of it that each casting uses up. */
  spent?: number;
  /** All of it is asked for each of the spell's targets (Astral Projection). */
  each?: true;
}

/** What the components cost for so many targets: the same for any number, but where each of them needs its own. */
export const costFor = (cost: SpellCost | undefined, targets: number): SpellCost | undefined =>
  cost?.each && targets > 1 ? { ...cost, gp: cost.gp * targets, ...(cost.spent ? { spent: cost.spent * targets } : {}) } : cost;

const COMPONENT_COUNTS: Readonly<Record<string, number>> = { pair: 2, two: 2, three: 3, four: 4 };

/**
 * The price of a spell's Material components, read off their wording: every
 * "worth 100+ GP" counts, as many times as the wording says where it prices
 * them "each", and what the spell "consumes" is spent. A Holy Symbol has no
 * price here: whoever casts with one carries it.
 */
export function componentCost(material: string | undefined): SpellCost | undefined {
  if (!material) return undefined;
  const priced = [...material.matchAll(/([\d,]+)\+ GP( each)?/g)];
  let gp = 0;
  let spent = 0;
  priced.forEach((match, n) => {
    const from = n === 0 ? 0 : priced[n - 1]!.index + priced[n - 1]![0].length;
    const before = material.slice(from, match.index);
    const after = material.slice(match.index + match[0].length, priced[n + 1]?.index ?? material.length);
    if (/holy symbol/i.test(before)) return;
    const count = match[2] ? (Object.entries(COMPONENT_COUNTS).find(([word]) => new RegExp(`\\b${word}\\b`, 'i').test(before))?.[1] ?? 1) : 1;
    const worth = Number(match[1]!.replaceAll(',', '')) * count;
    gp += worth;
    if (/\bconsumes\b/.test(after)) spent += worth;
  });
  // "All of which the spell consumes" is said once, after the last of them, and is true of every one.
  if (/\ball of which the spell consumes\b/i.test(material)) spent = gp;
  return gp > 0 ? { gp, ...(spent > 0 ? { spent } : {}), ...(/^for each of the spell's targets\b/i.test(material) ? { each: true as const } : {}) } : undefined;
}

const SPAN_MINUTES = { round: 0.1, minute: 1, hour: 60, day: 1440 } as const;

/** The minutes a duration or a casting time takes as the rules word it, or undefined where it names none. */
export function spanMinutes(text: string | undefined): number | undefined {
  const span = /(\d+) (round|minute|hour|day)/i.exec(text ?? '');
  return span ? Number(span[1]) * SPAN_MINUTES[span[2]!.toLowerCase() as keyof typeof SPAN_MINUTES] : undefined;
}

/** How long a casting keeps its caster outside a fight: nothing for one of a turn, and ten minutes more for a Ritual. */
export const castingMinutes = (info: SpellInfo | undefined, ritual = false): number =>
  (info?.castingTime === 'minutes' ? (spanMinutes(/^\d/.test(info.castingTimeText ?? '') ? info.castingTimeText : undefined) ?? 0) : 0) + (ritual ? 10 : 0);

/** A spell its rules give ten minutes or more: one for the road as much as for a fight. One without an end is among them. */
export function lastsLong(duration: string | undefined): boolean {
  if (!duration || /instantaneous/i.test(duration)) return false;
  return (spanMinutes(duration) ?? Infinity) >= 10;
}

/** Spells that deal damage though the rule data lists no dice for them, because the caster divides them among its targets. */
const DIVIDED_DAMAGE: readonly string[] = ['magic-missile'];

/** The spell is one that deals damage: what Sanctuary keeps from the creature it wards. */
export const dealsDamage = (info: SpellInfo | undefined): boolean => info !== undefined && (info.damage !== undefined || DIVIDED_DAMAGE.includes(info.index));

/** The dice the rule data gives a spell: what a roll preview of it is made from. */
export interface SpellDice {
  save?: { ability: Ability; half: boolean };
  damage?: NonNullable<SpellInfo['damage']>;
  healing?: Record<number, string>;
}

/** The entry of a table of dice by level for this level: a table lists only the levels at which the dice change. */
export const diceAt = (table: Record<number, string> | undefined, level: number): string | undefined =>
  table?.[Math.max(...Object.keys(table).map(Number).filter((listed) => listed <= level))];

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
  /** It makes one of these attacks; with `leap` it first teleports up to its target, from up to so many feet away. */
  attack?: readonly string[];
  leap?: number;
  /**
   * It may move as part of the action, as far as its Speed takes it or half of that, and nobody strikes at it on the
   * way: up to its target before an attack or a special action, wherever it likes after a spell on itself.
   */
  moves?: boolean | 'half';
  /** It casts this spell of its stat block: at its enemies, or with `own` on itself. */
  spell?: string;
  own?: boolean;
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
  /** Levels of Exhaustion the failure gives: a forced march, a night in the cold. */
  exhaustion?: number;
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
  /** What a magic item does, where the engine knows it. */
  magicItem?(index: string): MagicItemDef | undefined;
  /** What the rules need to know of a piece of adventuring gear. */
  gear?(index: string): GearDef | undefined;
}

export interface GearDef {
  /** What one of it weighs, in pounds: one arrow, not the bundle it is sold in. */
  weight: number;
  /** What an equipment pack holds. */
  contents?: ReadonlyArray<{ index: string; count: number }>;
}

/** A `Content` over plain lists, for tests and for adapters that load everything up front. */
export function createContent(data: {
  weapons?: readonly WeaponDef[];
  armor?: readonly ArmorDef[];
  monsters?: readonly MonsterDef[];
  spells?: readonly SpellInfo[];
  magicItems?: readonly MagicItemDef[];
}): Content {
  const byIndex = <T extends { index: string }>(items: readonly T[] | undefined) =>
    new Map((items ?? []).map((item) => [item.index, item]));
  const weapons = byIndex(data.weapons);
  const armor = byIndex(data.armor);
  const monsters = byIndex(data.monsters);
  const spells = byIndex(data.spells);
  const magicItems = byIndex(data.magicItems);
  return {
    weapon: (index) => weapons.get(index),
    armor: (index) => armor.get(index),
    monster: (index) => monsters.get(index),
    spell: (index) => spells.get(index),
    magicItem: (index) => magicItems.get(index),
  };
}
