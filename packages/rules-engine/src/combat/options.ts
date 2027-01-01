import { levelIn } from '../class-parts.ts';
import { CARRIED } from './carried.ts';
import { IMPROVISED, PSYCHIC_BLADE, PSYCHIC_BLADE_OFFHAND, UNARMED, isMonkWeapon, type GearSpell, type ItemSource, type KnownSpell, type OutsideCast } from '../character.ts';
import { SHOT_WITH, isGearCharge, type MagicAmmo } from '../gear.ts';
import { REVELATIONS } from '../origins.ts';
import { CONSTELLATIONS, MANEUVERS, METAMAGIC, SLOT_COST, TRANSMUTED_TYPES, type FeatureId, type ManeuverId, type MetamagicId } from '../classes.ts';
import { SIZES, diceAt, weaponKind, type AreaShape, type DamageType, type MonsterAction, type RangeBand, type SpellDice } from '../content.ts';
import {
  all,
  ammoLeft,
  magicShots,
  ATTUNED_REACH,
  HURLED,
  freeCastLeft,
  freePool,
  psiWarrior,
  rootedReach,
  attackCover,
  attackExtra,
  runningBonus,
  attackModes,
  beyond,
  bonusActions,
  canReactNow,
  carries,
  castingBlocked,
  effect,
  effectiveSpeed,
  spellBreaker,
  has,
  hasFeature,
  hasInvocation,
  hasTrait,
  hostile,
  itemLevels,
  isActive,
  innateKey,
  innateReady,
  isIncapacitated,
  knowsManeuver,
  superiority,
  brutalStrikes,
  cunningStrikes,
  oneThing,
  lowestSlot,
  mod,
  profileOf,
  raging,
  resource,
  powerPaid,
  weaponCharges,
  attacksSwapped,
  flurryCost,
  threats,
  strongForm,
  unarmored,
  secondBlade,
  hasFeat,
  offhandFits,
  offhandKeepsModifier,
  weaponDamageBonus,
  enchanted,
  isSorcery,
  mayHarm,
  metamagicCost,
  present,
  reloading,
  spellNumbers,
  PRISMATIC_RAYS,
  wishPrayed,
  wishReady, pactSlot,
} from './core.ts';
import { aimOf, type Leap } from './areas.ts';
import { canHideAt, darkSquares, inShadow, inSightOfFeature, isHidden, sees, sought } from './sight.ts';
import { MOUNT_ACTIONS, callRoom, mountsFor, touchBearer } from './summons.ts';
import { OWN_AREA_FEET, REACH, adjacent, flying, clearTo, closeCosts, coverOf, distanceFeet, inMelee, legsOf, picksSquares, aroundWalls, rangeFeet, walkRisks, walkable, weaponReach, within } from './space.ts';
import { itemUse, type ItemCost } from '../items.ts';
import { BEWITCHING, againMark, BLINK_OWED, ILL_OMEN_COST, LEVELED, MENDED, QUICKENED, SPELL_ACTION, beastOf, beastReaches, escapesOf, takesGuest, slipsOut, BEAST_MOVES, BIDDEN, beastHelps, fallenBeast, featureArea, featureLeap, helpTargets, layOnHandsCures, orderedWeapon, overchannelDice, overchannels, sanctuaryLeap, seaDruid, seaGift, surgeOnly, wrestleDc } from './commands.ts';
import { LAMP_COST, lampAtHand, itemFits, itemRolls, itemTargets, litLamp, powerAction, powerFits, powerRolls, powerTargets, powersOf, storesInReach } from './items.ts';
import { boardArea, leapOf, specialReach, specialReady, specialRolls } from './monsters.ts';
import { TAMED_SURGES, type WildSurge } from './wild-magic.ts';
import { asked, lacking } from './casting-kit.ts';
import { bothHands, focusStowed, handsView, type HandsView } from './hands.ts';
import type { MissingMaterial } from '../spell-components.ts';
import { readyOptions, type ReadyOption } from './ready.ts';
import { LEAPS, SPELLS, runningBestowed, areaReach, inSightFor, sculpted, spellChoices, spiritForms, standing, metamagicFits, metamagicLimit, openChoices, storable, targetSpec, type SpellMechanics, type SpellTarget } from './spells/index.ts';
import {
  DREADFUL_STRIKES,
  ELEMENTAL_MOVES,
  ELEMENTAL_TYPES,
  type ElementalMove,
  FLESH_REVELATIONS,
  type PsionicStrike,
  type BatteringRoot,
  PSIONIC_STRIKES,
  BATTERING_ROOTS,
  RAGE_ANIMALS,
  RAGE_POWERS,
  CUNNING_COSTS,
  type DreadfulStrike,
  OPEN_HAND_TECHNIQUES,
  TACTICAL_MASTERIES,
  type BrutalStrike,
  type Combatant,
  type CunningStrike,
  type Encounter,
  type Escape,
  type RollPreview,
  type HelpKind,
  type FeatureCommand,
  type OpenHandTechnique,
  SHIELD_BASHES,
  type ShieldBash,
  type StandardAction,
  type TacticalMastery,
  type UnarmedMode,
  currentId,
} from './types.ts';

/** The `choice` a spell asks for, with what fits those it can reach. */
function choicesOf(mechanics: SpellMechanics | undefined, caster: Combatant, targets: readonly Combatant[]): { choices?: readonly string[] } {
  const choices = openChoices(mechanics, caster, targets);
  return choices ? { choices } : {};
}

/**
 * What the combatant whose turn it is can do right now, so a client can show
 * buttons without knowing the rules. It is a guide, not the referee:
 * `applyCommand` still checks every command.
 */

export interface AttackTarget {
  id: string;
  how: 'melee' | 'ranged';
  longRange: boolean;
  /** How the d20 would be rolled at this target as things stand; left out for a plain roll, and where it was not worked out. */
  mode?: 'advantage' | 'disadvantage';
  /** Why the roll would have Advantage, as the roll itself will name it: "high ground", "target Prone". Left out when nothing gives it. */
  advantage?: string[];
  /** Why the roll would have Disadvantage: "long range", "low ground". Left out when nothing gives it. */
  disadvantage?: string[];
  /** Cover the target has from where the attacker stands; its Armor Class is that much harder to beat. Left out without cover, and for a melee attack that begins with a walk. */
  cover?: 'half' | 'three-quarters';
}

/** The same about a spell aimed at a creature. */
export type SpellSight = Omit<AttackTarget, 'how' | 'longRange'>;

/** An area as the screen needs it to let the player aim: draw it with `shapeCells`. */
export interface AreaOption {
  shape: AreaShape;
  /** How far from the caster it can be set down, in feet; 0 for one that starts from the caster. */
  range: number;
  /** Set down on a point within range, or starting from the caster. */
  origin: 'point' | 'self';
  /** Whom it works on among those in it: everyone, or only the caster's enemies or allies. */
  who: 'all' | 'enemies' | 'allies';
  /** The caster picks this many of the creatures in the area: name them in `targets`. Without it the area works on everyone in it, friend or foe. */
  choose?: number;
  /** Sculpt Spells: this many of the caster's allies in the area come to no harm. */
  spares?: number;
  /** A choice of the spell that gives the area another shape: draw that one once it is picked (the box of Forcecage). */
  shapeOf?: Readonly<Record<string, AreaShape>>;
}

/**
 * What an attack is paid with. 'action' begins an Attack action (or uses the
 * extra action of Haste); 'attack' is one of the attacks an Attack action
 * already taken still owes, or part of it (Nick); 'free' costs nothing more
 * (Horde Breaker, Sudden Strike, a strike owed by Flurry of Blows).
 */
export type AttackCost = 'action' | 'bonus' | 'attack' | 'free';

/** Someone the Help action can be taken for now; send `{ type: 'help', targetId }`. */
export interface HelpTarget {
  id: string;
  /** 'distract': an ally's next attack on this enemy has Advantage. 'stabilize': a DC 10 Wisdom (Medicine) check for a dying friend. 'assist': Advantage on a held friend's next check to get free. */
  how: HelpKind;
}

/** An item of the pack the combatant can use now; send `{ type: 'item', item, targetId }`. */
/**
 * Something a magic item does for the one who uses it, other than a spell;
 * send `{ type: 'item', item, power }`, with `targets` where it has some, or
 * `at` / `toward` for its area on a battle map.
 */
export interface PowerOption {
  /** The key of the item's bag entry, and the id of the power. */
  item: string;
  power: string;
  /** "Wand of Paralysis"; with the power's own name after it where the item has several. */
  name: string;
  cost: 'action' | 'bonus';
  /** What the item has left, as for a spell cast from one: charges and what a use takes, or uses left today. Neither for a power that costs nothing. */
  charges?: { left: number; cost: number };
  daily?: { left: number };
  /** Those it could be used on. Left out for a power that works on its user. */
  targets?: string[];
  /** The most of them it takes; left out with an area, which catches whoever stands in it. */
  maxTargets?: number;
  /** How far it reaches, in feet. */
  range?: number;
  area?: AreaOption;
  rolls?: RollPreview;
}

/**
 * A special action of the form the creature is in: a dragon's breath, a
 * giant's storm. Send a "special" command with `action`, and `targets` or
 * `at` / `toward` for its area on a battle map. One that waits for its
 * Recharge or has no use left today is not offered.
 */
export interface SpecialOption {
  /** The action's name, which is also the value for the command's `action`. */
  action: string;
  cost: 'action' | 'bonus';
  /** Those it could be used on. */
  targets: string[];
  /** The most of them it takes; left out with an area, which catches whoever stands in it. */
  maxTargets?: number;
  /** How far it reaches, in feet. */
  range?: number;
  area?: AreaOption;
  rolls?: RollPreview;
  /** For an action that teleports the creature: send the square to land on as `at`, as for a spell (`landings`). */
  teleport?: Leap;
}

export interface ItemOption {
  item: string;
  name: string;
  /** How many are left in the pack. */
  count: number;
  cost: ItemCost;
  /** How far it reaches, in feet: a throw, or 5 for something handed to a friend. */
  range?: number;
  rolls?: RollPreview;
  /** Whom it can be used on, the user among them where that makes sense; send one as `targetId`. Left out when the user simply takes it. */
  targets?: string[];
  maxTargets?: 1;
  /** A Torch or a Lamp: whether it burns now. Using it lights it or puts it out. */
  lit?: boolean;
}

export interface AttackOption {
  /** Value for the command's `weapon`. */
  weapon: string;
  /** A magic weapon: the plain weapon it is made from, for its picture. */
  made?: string;
  name: string;
  cost: AttackCost;
  attackBonus: number;
  /** Damage as text: "1d8+3". */
  damage: string;
  damageType: DamageType;
  /** Melee: how far the attack reaches, in feet. */
  reach?: number;
  /** A Ranged weapon's range, or how far a Thrown weapon flies. */
  range?: RangeBand;
  /** Ammunition: the shots left for the weapon. At 0 it has no targets. Left out for a weapon that takes none, and where the table does not count. */
  ammo?: number;
  /** Loading: the weapon was shot in this Attack action and has no targets until the next action. */
  reloading?: true;
  /** True for the Light property's extra attack; send `extra: true`. */
  extra: boolean;
  /** The weapon is Versatile and can be swung two-handed for `twoHandedDamage`. */
  twoHandedDamage?: string;
  /** Both hands are free for it and it hits harder in them: the grip to offer first. Send `twoHanded` all the same. */
  bothHands?: true;
  /** Only the extra action of Haste is left for this attack; send `haste: true`. */
  haste: boolean;
  /** Unarmed Strike: what it can do instead of damage; send `unarmed`. */
  unarmedModes?: UnarmedMode[];
  /** Targets small enough to grapple or shove. */
  wrestleTargets?: string[];
  /** The DC of the save against a Grapple or a Shove. */
  wrestleDc?: number;
  /** Tactical Master: masteries that can replace the weapon's own; send `mastery`. */
  masteries?: TacticalMastery[];
  /** Barbarian: this can be the reckless first attack of the turn; send `reckless: true`. */
  reckless?: boolean;
  /**
   * Barbarian level 9: Brutal Strike effects; send `brutal`. It needs Reckless
   * Attack this turn (send `reckless: true` too if `reckless` is offered) and a
   * target the attack has no Disadvantage against (`brutalTargets`).
   */
  brutal?: BrutalStrike[];
  brutalTargets?: string[];
  /** Barbarian level 17: a Brutal Strike takes two different effects; send the second as `brutalAlso`. */
  brutalTwo?: true;
  /** Warrior of the Open Hand level 17: 4 Focus Points set Quivering Palm going if this Unarmed Strike hits; send `quivering: true`. */
  quivering?: true;
  /** A Finesse or Ranged weapon: a hit with it can be a Sneak Attack, and carry what `cunning` offers. */
  sneaky?: true;
  /** Soulknife level 17: Rend Mind if this Psychic Blade deals Sneak Attack damage; send `rend: true`. */
  rend?: true;
  /** An attack as a Bonus Action; send `bonus: true`. A Monk's Unarmed Strike (also one owed by Flurry of Blows), or a War Cleric's War Priest attack with any weapon. */
  bonus?: boolean;
  /** With `bonus`: 1 Focus Point makes it a Flurry of Blows; send `flurry: true`. */
  flurry?: boolean;
  /** Monk level 5: 1 Focus Point for a Stunning Strike if it hits; send `stunning: true`. Costs a second point together with `flurry`. */
  stunning?: boolean;
  /** Warrior of Mercy: Hand of Harm on this Unarmed Strike if it hits, once per turn; send `harm: true`. */
  harm?: boolean;
  /** Tavern Brawler, Crusher: a hit can push the target 5 feet away, once per turn; send `push: true`. */
  push?: boolean;
  /** Shield Master: a hit can bash the target with the Shield, once per turn; send `bash`. */
  bash?: ShieldBash[];
  /** Great Weapon Master: the Bonus Action attack after a Critical Hit or a kill; send `hew: true`. */
  hew?: boolean;
  /** Polearm Master: the Bonus Action attack with the other end of the weapon; send `pole: true`. */
  pole?: boolean;
  /** Open Hand Technique for a Flurry of Blows strike; send `technique`. */
  techniques?: OpenHandTechnique[];
  /** Spells that can be cast with the Bonus Action if the attack hits; send `onHit`. */
  onHit?: OnHitOption[];
  /** Hunter, Horde Breaker: the extra attack at another creature; send `horde: true`. */
  horde?: boolean;
  /** Warlock, Eldritch Smite: a Pact Magic slot can be spent if this attack hits; send `smite: true`. */
  smite?: boolean;
  /**
   * A magic weapon whose charges can be spent on a hit: those it has `left`,
   * the `most` one hit takes, what `each` measure costs and the dice it adds.
   * Send how many as `charges`; they are taken only if the attack hits.
   */
  charges?: { left: number; most: number; each: number; extra?: { dice: string; type?: DamageType } };
  /** Gloom Stalker, Dreadful Strike: what a use can do if this attack hits; send one as `dreadful`. */
  dreadful?: DreadfulStrike[];
  /**
   * Battle Master: maneuvers that can ride on this attack for a Superiority
   * Die; send one as `maneuver`. The die is spent only when the maneuver takes
   * effect: on a hit, or for Precision Attack on a miss it can turn around.
   * Maneuvering Attack can take an ally as `maneuverTarget`.
   */
  maneuvers?: ManeuverId[];
  /** Sweeping Attack: for each target it can follow, the other enemies next to that target; send one as `maneuverTarget`. */
  sweepTargets?: Record<string, string[]>;
  /** The attacker holds a College of Valor Bard's die: send `inspired: true` to add it to the damage of a hit. */
  inspired?: boolean;
  /** Elemental Attunement: where the strike can move a target that fails a Strength save; send one as `elemental`. */
  elemental?: ElementalMove[];
  /** Gloom Stalker, Sudden Strike: the attack a Dreadful Strike opened; send `sudden: true`. */
  sudden?: boolean;
  /** Psi Warrior, Psionic Strike: what a Psionic Energy Die can add to a hit on a target within 30 feet; send one as `psionic`. */
  psionic?: PsionicStrike[];
  /** Path of the World Tree, Battering Roots: the masteries the hit can add to the weapon's own; send one as `roots`. */
  roots?: BatteringRoot[];
  /** Psi Warrior, Telekinetic Master: the weapon can make the Bonus Action attack of a turn spent on Telekinesis; send `telekinetic: true`. */
  telekinetic?: boolean;
  targets: AttackTarget[];
}

export interface OnHitOption {
  spell: string;
  name: string;
  /** The spell's own level, whatever slot pays for it. */
  level: number;
  /** Slot levels the spell can be cast with right now. */
  slotLevels: number[];
  /** A casting without a slot is available; send `free: true`. */
  free: boolean;
  /** Only after a hit in melee: not for a thrown weapon. */
  melee: boolean;
  /** Only after a hit with a Ranged weapon. */
  ranged?: true;
  /** What the spell rolls at each slot level it can be cast with; 0 for the casting without a slot. */
  rolls?: Record<number, RollPreview>;
}

export interface SpellOption {
  spell: string;
  /** Features of the character that change what the spell does, such as Foe Slayer for Hunter's Mark. */
  grown?: FeatureId[];
  name: string;
  level: number;
  /** 'free': what a running spell does once a turn without an action (`again`). */
  time: 'action' | 'bonus' | 'free';
  /** Slot levels the spell can be cast with right now; empty for cantrips. */
  slotLevels: number[];
  /** A casting without a slot is available: a free casting with limited uses, or an invocation's casting at will. Send `free: true`. */
  free: boolean;
  /** What the casting without a slot takes instead, where that also pays for other things: War God's Blessing a Channel Divinity, Shadow Arts a Focus Point. */
  freePool?: 'channel-divinity' | 'focus';
  /** The casting without a slot works on the caster alone (Armor of Shadows and other invocations). */
  freeSelf?: boolean;
  /** The spell is running and this is its repeatable action: no slot is spent. */
  again?: boolean;
  /** Sorcerer: Metamagic options that can be used on this casting; send `metamagic`. See `TurnOptions.metamagic` for the limits. */
  metamagic?: MetamagicId[];
  /** With Distant Spell among them: the targets in reach when it is used. */
  distantTargets?: string[];
  /** The action is spent: the spell can only be cast with Quickened Spell, as a Bonus Action. */
  quickenedOnly?: boolean;
  /** Bewitching Magic: right after an Enchantment or Illusion spell this casting takes no Bonus Action and no use. Send `free: true`. */
  costless?: true;
  /**
   * Evoker level 14, Overchannel: with a slot of level 5 or lower the damage dice can show their highest faces; send `overchannel: true`.
   * `backlash`: the Necrotic damage it then costs the Wizard for each level of the slot; left out while it costs nothing.
   */
  overchannel?: { backlash?: string };
  /** Wild Magic Sorcery level 18, Tamed Surge: cast with a slot, this spell can call an entry of `TurnOptions.surges`; send `surge`. */
  surge?: true;
  /** Aberrant Sorcery, Psionic Sorcery: so many Sorcery Points pay for the spell in place of a slot, and it then takes no words or gestures; send `pay: 'points'`. */
  points?: number;
  /** Misty Wanderer: a willing creature within 5 feet that can come along; send one as the only entry of `targets`. */
  guests?: string[];
  /** Divine Intervention casts it without a slot; send `divine: true`. */
  divine?: boolean;
  /**
   * Wish duplicates it: send `wish: true`. Without `divine` the Wish takes the caster's slot of level 9; with it, a
   * Cleric of level 20 casts the Wish through Divine Intervention, which then stays away for 2d4 Long Rests.
   */
  wish?: true;
  /** Out of a monster's stat block: it takes no slot; `left` is how often it can still be cast today, where the stat block counts. */
  innate?: { left?: number };
  /** No engine mechanics: the GM decides the outcome. */
  narrative: boolean;
  concentration: boolean;
  target?: SpellTarget;
  choices?: readonly string[];
  /**
   * Creatures the spell could be aimed at from here. For an area on a battle
   * map: those it could catch, one way of aiming it or another.
   */
  targets: string[];
  /** On a battle map, for a spell with an area: its shape and how it is aimed. Send `at`, `toward` or both with the cast (see `Aim`). */
  area?: AreaOption;
  /**
   * What stands between the caster and each target, for those where something
   * does: how the d20 of a spell attack would be rolled and why, and the cover
   * that helps the target's Armor Class or its Dexterity save.
   */
  sights?: SpellSight[];
  /** How far the spell reaches, in feet; 5 for Touch. Left out for a spell on the caster alone or one that starts from the caster. */
  range?: number;
  /** What a casting rolls, by the slot level spent; 0 for a cantrip and for a casting without a slot. From the rule data: riders of class features are not in it. */
  rolls?: Record<number, RollPreview>;
  /** For a spell that teleports its caster: send the square to land on as `at`. `landings` lists the squares it can be. */
  teleport?: Leap;
  /** For a spell that calls a creature: the command may name a free square for it as `at`, this far away at most; without one it appears beside its caster. */
  calls?: Leap;
  /**
   * Cast from a magic item (`TurnOptions.itemSpells`): send `from` with the
   * cast. `slotLevels` are then the levels the item can cast it at with the
   * charges it has left, where it gives a choice; `level` is its lowest.
   */
  from?: ItemSource;
}

/** Features that change what another one does: whoever has them is shown their words with those of the first. */
const GROWN_BY: Readonly<Partial<Record<FeatureCommand, readonly FeatureId[]>>> = {
  'steady-aim': ['infiltration-expertise'],
  'second-wind': ['tactical-shift'],
  rage: ['rage-of-the-wilds', 'persistent-rage'],
  'lay-on-hands': ['restoring-touch'],
  portent: ['greater-portent'],
  'hand-of-healing': ['physicians-touch', 'flurry-of-healing-and-harm'],
  'wrath-of-the-sea': ['aquatic-affinity', 'stormborn'],
  'bardic-inspiration': ['combat-inspiration'],
  'patient-defense': ['heightened-focus'],
  'step-of-the-wind': ['heightened-focus'],
  'starry-form': ['twinkling-constellations'],
  'invoke-duplicity': ['improved-duplicity'],
};
/** The features of the character that change this one, as an option carries them. */
const grown = (actor: Combatant, by: readonly FeatureId[] | undefined): { grown?: FeatureId[] } => {
  const has = by?.filter((id) => hasFeature(actor, id)) ?? [];
  return has.length > 0 ? { grown: has } : {};
};

export interface FeatureOption {
  feature: FeatureCommand;
  /** Features of the character that change what this one does, such as Tactical Shift for Second Wind. */
  grown?: FeatureId[];
  /** With `feature: 'maneuver'`: which one; send it as `maneuver`. */
  maneuver?: ManeuverId;
  /** Commander's Strike: the ally who attacks. Send it as the first target, followed by one of `targets`. */
  ally?: string;
  /** 'action' is one attack of the Attack action for Commander's Strike; 'free' is 5 feet of movement for Bait and Switch. */
  cost: 'action' | 'bonus' | 'free';
  /** Uses left, when the feature has a limit. */
  uses?: number;
  targets?: string[];
  /** How far the feature reaches, in feet, where it has targets. */
  range?: number;
  /** On a battle map, for a feature with an area: its shape and how it is aimed. Send `at`, `toward` or both; whoever stands in it is caught, and `targets` lists those it could catch. */
  area?: AreaOption;
  /** The same where the choice changes the shape (Breath Weapon: "cone" or "line"). */
  areas?: Record<string, AreaOption>;
  rolls?: RollPreview;
  /** The most targets the feature takes: 1 for a single target, more for Abjure Foes. Left out when it takes any number of those listed. */
  maxTargets?: number;
  choices?: readonly string[];
  /**
   * For a feature that teleports the character, or sets its illusion down
   * (Invoke Duplicity): send the square as `at`. `landings` lists the squares
   * it can be.
   */
  teleport?: Leap;
}

/** Why something of a turn that a player may look for is not offered now. */
export interface Withheld {
  /** One spell slot a turn, and it is spent; or a spell was Quickened, and only cantrips can follow it. */
  slots?: 'spent' | 'quickened';
  /** The action that is left came from Action Surge, and is no Magic action. */
  magic?: 'surge';
  /** No spell at all, by the code of the refusal. */
  casting?: 'raging' | 'befuddled' | 'antimagic' | 'silenced' | 'wild-shaped';
  /** An enemy is next to it, or watches it, or the scene has nowhere to hide. */
  hide?: 'near' | 'seen' | 'barred';
  /** Nobody is there whom it could be for. */
  help?: 'nobody';
  search?: 'nobody';
  /** Spells whose Material components cost more than the character has: `gp` is what they are worth. */
  unpaid?: Array<{ spell: string; name: string; level: number; time: 'action' | 'bonus'; gp: number }>;
  /** At a table with the spell components rule: the spells it cannot cast for want of a focus, a component or a free hand. */
  lacking?: Array<LackingSpell & { time: 'action' | 'bonus' }>;
}

/** A spell the character knows and cannot cast for want of its components. */
export interface LackingSpell {
  spell: string;
  name: string;
  level: number;
  /** 'no-focus': neither a Spellcasting Focus nor a Component Pouch. 'no-material': what is in `needs`. 'no-hand': both hands are taken. */
  code: LackingCode;
  needs?: MissingMaterial[];
  /** With 'no-hand': a hand is empty, but the turn has no time left to take the focus out of the pack. */
  stowed?: true;
}
const LACKING = ['no-focus', 'no-material', 'no-hand'] as const;
export type LackingCode = (typeof LACKING)[number];

/** Why a spell of the character's own waits for its components, if that is what keeps it; nothing at a table without the rule. */
function lackingSpell(enc: Encounter, actor: Combatant, known: KnownSpell): LackingSpell | undefined {
  if (!actor.kit) return undefined;
  const code = LACKING.find((entry) => entry === castingBlocked(enc, actor, known)?.code);
  if (!code) return undefined;
  const need = code === 'no-material' ? asked(actor, known) : undefined;
  return { spell: known.index, name: known.name, level: known.level, code, ...(need ? { needs: lacking(actor, need) } : {}), ...(code === 'no-hand' && focusStowed(enc, actor) ? { stowed: true as const } : {}) };
}

/** Outside a fight: the spells of the character's own that wait for their components. */
export function lackingOutside(enc: Encounter, casterId: string): LackingSpell[] {
  const actor = enc.combatants[casterId];
  return (actor?.sheet?.spells ?? []).flatMap((known) => lackingSpell(enc, actor!, known) ?? []);
}

export interface TurnOptions {
  combatantId: string;
  /** What the character holds; only at a table with the spell components rule. */
  hands?: HandsView;
  canAct: boolean;
  actions: number;
  bonusAction: boolean;
  reaction: boolean;
  movement: number;
  /** Feet of movement this turn gave in all: what is left and what was spent. */
  movementMax: number;
  /** Attacks still owed by the Attack action already taken (Extra Attack). */
  attacksLeft: number;
  /** The extra action of Haste is unused: one weapon attack, Dash, Disengage or Hide. */
  hasteAction: boolean;
  standardActions: Array<{ action: StandardAction; bonus: boolean; haste?: boolean }>;
  /** Held by something an action can get the combatant out of. */
  canEscape: boolean;
  /** What that is; send one as the escape command's `from`. */
  escapes?: Escape[];
  /** Those of `escapes` that take 5 feet of movement and no action (Wormlike Movement). */
  slips?: Escape[];
  /** The Help action: whom it can be taken for now, and what it does for each. Costs an action. Left out when there is nobody. */
  help?: HelpTarget[];
  /** The Ready action, at a table that plays with it: what can be held back (the `ready` command). Costs an action. Left out when there is nothing. */
  ready?: ReadyOption[];
  /** Creatures the combatant can get on now (the `mount` command): half its Speed. Left out when there is none. */
  mounts?: string[];
  /** The spell the combatant concentrates on: a `drop_concentration` command ends it, with no action. Left out when there is none. */
  drops?: string;
  /**
   * On a mount: which one, what its own action can still go to (an `action`
   * command with `mount: true`), and whether the rider has the movement to get
   * off (the `dismount` command, half its Speed). `movement`, `movementMax`
   * and `steps` are then the mount's.
   */
  riding?: { on: string; actions: Array<(typeof MOUNT_ACTIONS)[number]>; dismount: boolean };
  /** Cunning Strike effects the Rogue can add to a Sneak Attack, and how many at once. */
  cunning?: { effects: CunningStrike[]; limit: number; dice?: number; costs?: Partial<Record<CunningStrike, number>> };
  /**
   * Sorcerer: Sorcery Points left, the cost of each known option, how many
   * options one spell takes (Empowered Spell and Seeking Spell come on top),
   * and the damage types Transmuted Spell can turn a spell into (send `transmute`).
   * `free`: Arcane Apotheosis pays for the dearest option of the next spell this turn.
   */
  metamagic?: { points: number; costs: Partial<Record<MetamagicId, number>>; limit: number; transmute: readonly DamageType[]; free?: true };
  /** Wild Magic Sorcery, Tamed Surge: the entries of the Wild Magic Surge table a Sorcerer spell cast with a slot can call this turn (send `surge` with the cast). */
  surges?: readonly WildSurge[];
  /** What is not offered though the action for it is there, and why. Left out when there is nothing to say. */
  withheld?: Withheld;
  canStand: boolean;
  /**
   * In a fight: every square the creature can walk to and stop on this turn,
   * as `[x, y, feet]` with the movement it costs, nearest first. A walk is a
   * "move" command with `to`, and an attack walks up to its target by itself.
   */
  steps?: Array<[number, number, number]>;
  /**
   * Those of the `steps` whose way draws an Opportunity Attack, as `[x, y, ids]` with the enemies that would make
   * one: the creature walks out of their reach, they see it and have their Reaction. Left out when no square has any.
   */
  risks?: Array<[number, number, string[]]>;
  attacks: AttackOption[];
  spells: SpellOption[];
  /** The spells the character's magic items can cast now, each with the item in `from`. Left out when there are none. */
  itemSpells?: SpellOption[];
  features: FeatureOption[];
  /** Potions, flasks and the like from the pack. */
  items: ItemOption[];
  /** What the character's magic items can do now, apart from the spells they cast. Left out when there is nothing. */
  powers?: PowerOption[];
  /** In a form that has special actions: those it can use now. Left out when there is none. */
  specials?: SpecialOption[];
  /** A monster with a Multiattack: those it can be made at now (a `multiattack` command's `targetId`). Left out when it has none, or no action. */
  multiattack?: string[];
  /** How many attacks it makes: a `multiattack` command can name a target for each, in order. */
  multiattacks?: number;
  /** The items within reach a spell of the character's own can be cast into, to wait there. Left out when there is none with room, or no slot for it. */
  storing?: StoreOption[];
}

/**
 * An item that holds spells and has room: who carries it, the key of its bag
 * entry, and the levels of spells it can still take. A `cast` command names
 * it in `into`; `levels` are the slots the caster has for it now.
 */
export interface StoreOption {
  holder: string;
  key: string;
  name: string;
  room: number;
  levels: number[];
}

/**
 * Where a caster can put a spell of its own to wait: the items in reach that
 * have room for the lowest slot it could spend on one. `can`: the spells it
 * has the time for now; every one of them when no fight is on.
 */
export function storeOptions(enc: Encounter, actor: Combatant, can: (known: KnownSpell) => boolean = () => true): StoreOption[] {
  const levels = [...new Set((actor.sheet?.spells ?? []).filter((known) => storable(known) && !castingBlocked(enc, actor, known) && can(known)).flatMap((known) => payable(actor, known)))].sort((a, b) => a - b);
  if (levels.length === 0) return [];
  return storesInReach(enc, actor).flatMap((entry): StoreOption[] => {
    const fit = levels.filter((level) => level <= entry.room);
    return fit.length > 0 ? [{ holder: entry.holder.id, key: entry.key, name: entry.store.item, room: entry.room, levels: fit }] : [];
  });
}

const signed = (dice: string, modifier: number): string =>
  modifier === 0 ? dice : `${dice}${modifier > 0 ? '+' : ''}${modifier}`;

/** How the d20 is rolled when these are the reasons for Advantage and for Disadvantage. */
const rollMode = (modes: { advantage: string[]; disadvantage: string[] }): { mode?: 'advantage' | 'disadvantage' } =>
  modes.advantage.length > 0 === modes.disadvantage.length > 0 ? {} : { mode: modes.advantage.length > 0 ? 'advantage' : 'disadvantage' };

/** What the screen shows about an attack before it is made: how the d20 would be rolled and why, and the target's cover. */
function sighted<T extends SpellSight>(enc: Encounter, actor: Combatant, t: T, spec: Parameters<typeof attackModes>[3], walks: boolean): T {
  const target = enc.combatants[t.id]!;
  const modes = attackModes(enc, actor, target, spec);
  // An attack that begins with a walk is made from another square: its cover is not known yet.
  const cover = walks ? 'none' : attackCover(enc, actor, target, spec);
  return {
    ...t,
    ...rollMode(modes),
    ...(modes.advantage.length > 0 ? { advantage: modes.advantage } : {}),
    ...(modes.disadvantage.length > 0 ? { disadvantage: modes.disadvantage } : {}),
    ...(cover === 'half' || cover === 'three-quarters' ? { cover } : {}),
  };
}

/** A spell's area as the screen aims it; nothing without a battle map or a shape. */
function areaOf(enc: Encounter, target: SpellTarget | undefined, spares = 0): { area?: AreaOption } {
  if (!enc.board || target?.type !== 'area' || !target.shape) return {};
  const point = aimOf(target.shape).at;
  return {
    area: {
      shape: target.shape,
      range: point && target.range !== 'self' ? target.range : 0,
      origin: point ? 'point' : 'self',
      who: target.spares ? 'enemies' : 'all',
      ...(target.choose ? { choose: target.max } : {}),
      ...(spares > 0 ? { spares } : {}),
      ...(target.shapeOf ? { shapeOf: target.shapeOf } : {}),
    },
  };
}

/**
 * What stands between the caster and the targets of a spell aimed at
 * creatures: the reasons a spell attack has Advantage or Disadvantage, and
 * cover against an attack or a Dexterity save.
 */
function spellSights(enc: Encounter, actor: Combatant, known: KnownSpell, target: SpellTarget | undefined, targets: readonly string[], walks: (c: Combatant) => boolean): { sights?: SpellSight[] } {
  const mechanics = SPELLS[known.index];
  if (!enc.board || target?.type !== 'creatures' || !mechanics || mechanics.weapon) return {};
  const attacks = known.rolls?.includes('attack') === true;
  const dodges = !attacks && !mechanics.noCover && (actor.spellDice?.[known.index] ?? UNLISTED_DICE[known.index])?.save?.ability === 'dex';
  if (!attacks && !dodges) return {};
  const melee = target.range === 'touch';
  const spec = { melee, spell: true, ...(melee ? {} : { range: { normal: target.range as number, long: target.range as number } }), ...(isSorcery(actor, known) ? { sorcery: true } : {}) };
  const sights = [...new Set(targets)].flatMap((id): SpellSight[] => {
    const c = enc.combatants[id]!;
    if (c.id === actor.id) return [];
    const cover = attacks ? 'none' : coverOf(enc, actor, c);
    const sight: SpellSight = attacks ? sighted(enc, actor, { id }, spec, melee && walks(c)) : { id, ...(cover === 'half' || cover === 'three-quarters' ? { cover } : {}) };
    return Object.keys(sight).length > 1 ? [sight] : [];
  });
  return sights.length > 0 ? { sights } : {};
}

/** How far a spell with these targets reaches, as the `range` of its option. */
function reachOf(target: SpellTarget | undefined): { range?: number } {
  if (!target || target.type === 'self' || target.range === 'self') return {};
  return { range: target.range === 'touch' ? 5 : target.range };
}

/** How far the features that pick their targets by a plain distance reach, in feet. */
const FEATURE_FEET = {
  'bastion-of-law': 30,
  'awakened-mind': 30,
  'natures-wrath': 15,
  'abjure-foes': 60,
  'bardic-inspiration': 60,
  'mantle-of-inspiration': 60,
  'beguiling-magic': 60,
  'starry-form': 60,
  'hand-of-healing': 5,
  'hand-of-ultimate-mercy': 5,
  'clockwork-cavalcade': 30,
  'beasts-of-ill-omen': 90,
  'healing-light': 60,
  'battle-medic': 5,
  'telekinetic-shove': 30,
  'spiritual-weapon': 60,
} satisfies Partial<Record<FeatureCommand, number>>;

/** Dice the rule data does not list because the spell divides them: those of one dart. */
const UNLISTED_DICE: Readonly<Record<string, SpellDice>> = {
  'magic-missile': { damage: { type: 'force', bySlotLevel: { 1: '1d4+1' } } },
};
/** Spells that deal the dice the rule data lists once for each of several damage types: the preview shows them all. */
const EVERY_TYPE: Readonly<Record<string, readonly DamageType[]>> = { 'flame-strike': ['fire', 'radiant'], 'meteor-swarm': ['fire', 'bludgeoning'], 'prismatic-wall': PRISMATIC_RAYS };
/** Spells whose listed damage is not what a creature takes (Earthquake's is for structures): the preview shows the save alone. */
const SAVE_ONLY: ReadonlySet<string> = new Set(['earthquake']);

/**
 * What a casting of the spell rolls at each of these slot levels (0: without a
 * slot), from the dice of the rule data and the caster's own numbers.
 */
function spellRolls(actor: Combatant, known: KnownSpell, slots: readonly number[]): { rolls?: Record<number, RollPreview> } {
  const listed = actor.spellDice?.[known.index] ?? UNLISTED_DICE[known.index];
  const dice = listed && SAVE_ONLY.has(known.index) ? { save: listed.save } : listed;
  const attacks = known.rolls?.includes('attack') === true;
  if (!dice && !attacks) return {};
  const numbers = spellNumbers(actor, known);
  const tidy = (text: string): string => text.replace(/\s+/g, '');
  const cantrip = diceAt(dice?.damage?.byCharacterLevel, Math.max(1, actor.level));
  const rolls: Record<number, RollPreview> = {};
  for (const slot of slots) {
    const level = slot === 0 ? known.level : slot;
    const damage = diceAt(dice?.damage?.bySlotLevel, level) ?? cantrip;
    const healing = diceAt(dice?.healing, level);
    const preview: RollPreview = {
      ...(attacks ? { attack: numbers.attackBonus + attackExtra(actor, { spell: true }) } : {}),
      ...(dice?.save ? { save: { ability: dice.save.ability, dc: numbers.dc, ...(dice.save.half ? { half: true } : {}) } } : {}),
      ...(damage ? { damage: (EVERY_TYPE[known.index] ?? [dice?.damage?.type]).map((type) => ({ dice: tidy(damage), ...(type ? { type } : {}) })) } : {}),
      // "2d8 + MOD": the spellcasting ability modifier is added.
      ...(healing ? { healing: signed(tidy(healing.replace(/\+\s*MOD$/, '')), healing.endsWith('MOD') ? numbers.abilityModifier : 0) } : {}),
    };
    if (Object.keys(preview).length > 0) rolls[slot] = preview;
  }
  return Object.keys(rolls).length > 0 ? { rolls } : {};
}

/** The rule data gives the spell damage to deal. */
const harms = (actor: Combatant, known: KnownSpell): boolean => (actor.spellDice?.[known.index] ?? UNLISTED_DICE[known.index])?.damage !== undefined;

/** The slot levels a caster can pay for a spell with right now; none for a cantrip. */
function payable(actor: Combatant, known: KnownSpell): number[] {
  if (known.level === 0 || known.ritualOnly) return [];
  return (actor.slots ?? []).flatMap((left, index) => (left > 0 && index + 1 >= known.level ? [index + 1] : []));
}

/**
 * The spells a character can cast when no fight is on, each with how: what
 * pays for it, and for the few the rules engine applies out there, whom it
 * can be cast on and whom it would do something for. `enc` is the party in an
 * encounter without turns. One who is down casts nothing.
 */
export function outsideCasts(enc: Encounter, casterId: string, of: 'own' | 'items' = 'own'): OutsideCast[] {
  const actor = enc.combatants[casterId];
  if (!actor || actor.dead || actor.hp <= 0 || isIncapacitated(actor)) return [];
  const casts: OutsideCast[] = [];
  for (const known of of === 'items' ? onceEach(actor.sheet?.gearSpells ?? []) : (actor.sheet?.spells ?? [])) {
    const lent = lentBy(actor, known);
    const mechanics = SPELLS[known.index];
    // What answers a blow or rides on one has no moment outside a fight.
    if (castingBlocked(enc, actor, known) || (mechanics?.time ?? known.castingTime) === 'reaction' || mechanics?.onHit || mechanics?.weapon) continue;
    // An item that has nothing left casts nothing.
    if (lent && lent.levels.length === 0) continue;
    const slotLevels = lent ? lent.choice : mechanics?.outside ? payable(actor, known) : payable(actor, known).slice(0, known.flat ? 1 : undefined);
    // A Ritual takes ten minutes longer and no slot: what a fight has no time for, the road has.
    const ritual = !lent && known.level > 0 && known.ritual;
    const selfOnly = lent ? lent.spell.self === true : known.atWill === 'self' && slotLevels.length === 0 && !ritual;
    const free =
      lent !== undefined ? lent.choice.length === 0 :
      known.level === 0 ||
      ritual ||
      (known.atWill !== undefined && (known.atWill !== 'self' || !mechanics?.fits || mechanics.fits(actor))) ||
      freeCastLeft(actor, known);
    const applied = mechanics?.outside ? mechanics : undefined;
    // A spell that is still at work when a fight begins: whom it is cast on and with which choice is settled now.
    const aimed = applied ?? (CARRIED.has(known.index) ? mechanics : undefined);
    const spec = aimed ? (selfOnly ? ({ type: 'self' } as const) : targetSpec(actor, known, aimed)) : undefined;
    const ids = spec?.type === 'creatures' ? spellTargets(enc, actor, spec) : [];
    casts.push({
      spell: known.index,
      slotLevels,
      ...(free ? { free } : {}),
      ...(ritual ? { ritual } : {}),
      ...(free && known.atWill === 'self' && !ritual ? { freeSelf: true as const } : {}),
      ...(applied ? {} : { narrative: true as const }),
      ...(mechanics && !applied && !mechanics.leap && (!known.lasts || harms(actor, known)) ? { fightOnly: true as const } : {}),
      ...(aimed && spec?.type === 'creatures'
        ? {
            targets: {
              ids,
              useful: ids.filter((id) => (!aimed.fits || aimed.fits(enc.combatants[id]!)) && (aimed.outside?.(enc.combatants[id]!) ?? true)),
              max: spec.count,
              ...(spec.perSlot ? { perSlot: spec.perSlot } : {}),
            },
          }
        : {}),
      ...choicesOf(aimed, actor, ids.map((id) => enc.combatants[id]!)),
      ...(applied ? spellRolls(actor, lent?.shown ?? known, [...(free ? [0] : []), ...slotLevels]) : {}),
      ...(lent ? { from: lent.from } : {}),
    });
  }
  return casts;
}

/**
 * Spells cast on someone who is about to make a d20 Test outside a fight, and
 * what they add to that one roll. In a fight the same spells run as effects.
 */
export const ROLL_AIDS: Readonly<Record<string, { roll: 'check' | 'save'; dice: string }>> = {
  guidance: { roll: 'check', dice: '1d4' },
  bless: { roll: 'save', dice: '1d4' },
};

/** A spell a character could cast now to help with a roll someone is about to make. */
export interface RollHelp {
  casterId: string;
  spell: string;
  name: string;
  /** The slots it can be cast with; none for a cantrip. */
  slotLevels: number[];
  /** What it adds to the roll. */
  dice: string;
}

/**
 * Who in the party could help with a check or a save that is about to be
 * rolled, with which spell. A spell helps a roll once: `given` are those
 * already cast on it.
 */
export function rollHelp(enc: Encounter, roll: 'check' | 'save', given: readonly string[] = []): RollHelp[] {
  return Object.values(enc.combatants).flatMap((caster) =>
    outsideCasts(enc, caster.id).flatMap((cast) => {
      const aid = ROLL_AIDS[cast.spell];
      if (!aid || aid.roll !== roll || given.includes(cast.spell) || (!cast.free && cast.slotLevels.length === 0)) return [];
      const name = caster.sheet?.spells.find((known) => known.index === cast.spell)?.name ?? cast.spell;
      return [{ casterId: caster.id, spell: cast.spell, name, slotLevels: cast.slotLevels, dice: `+${aid.dice}` }];
    }),
  );
}

/**
 * A spell of a magic item, as a list of castings shows it. `levels`: those the
 * item can cast it at with what it has left; `choice`: the same where the
 * item gives a choice of them, which a casting then names in the place of a
 * slot level. `shown`: the spell at the item's own level, for what it rolls.
 */
/** What an item has left for a casting or a use paid from `pool`: charges, or uses of the day. */
const leftIn = (actor: Combatant, pool: string | undefined, cost: number): Pick<ItemSource, 'charges' | 'daily'> =>
  pool === undefined ? {} : isGearCharge(pool) ? { charges: { left: resource(actor, pool), cost } } : { daily: { left: resource(actor, pool) } };

/** How a special action is aimed, for the option that offers it: at up to so many of those in reach, or as an area. */
function specialAim(enc: Encounter, actor: Combatant, action: MonsterAction): Pick<SpecialOption, 'maxTargets' | 'range' | 'area'> {
  const spec = boardArea(enc, actor, action);
  return { ...(spec ? areaOf(enc, spec) : { maxTargets: action.target.max }), ...(typeof action.target.range === 'number' ? { range: action.target.range } : {}) };
}

/**
 * The special actions of the form the creature is in that it can use now:
 * those it can pay the action for (`pays`), that are ready and reach someone.
 */
function specialOptions(enc: Encounter, actor: Combatant, pays: Readonly<Record<'action' | 'bonus', boolean>>): SpecialOption[] {
  if (!actor.form && actor.sheet) return [];
  return (actor.actions ?? []).flatMap((action): SpecialOption[] => {
    if ((action.time !== 'action' && action.time !== 'bonus') || !pays[action.time] || !specialReady(actor, action)) return [];
    // A Teleport of the form: offered with its reach, for the square to be picked (not to a creature that sees none from inside another).
    const leap = leapOf(action);
    if (leap) return enc.board && !actor.inside ? [{ action: action.name, cost: action.time, targets: [], teleport: leap }] : [];
    const targets = specialReach(enc, actor, action).map((c) => c.id);
    if (targets.length === 0) return [];
    const rolls = specialRolls(action);
    return [{ action: action.name, cost: action.time, targets, ...specialAim(enc, actor, action), ...(rolls ? { rolls } : {}) }];
  });
}

/**
 * The powers of the creature's magic items it can use now: those it can pay
 * the action for (`pays`), that have a charge left and would do something.
 */
export function powerOptions(enc: Encounter, actor: Combatant, pays: Readonly<Record<'action' | 'bonus', boolean>>): PowerOption[] {
  return powersOf(actor).flatMap((power): PowerOption[] => {
    if (!pays[power.time as 'action' | 'bonus'] || !powerPaid(actor, power) || !powerFits(enc, actor, power)) return [];
    const action = powerAction(power);
    const targets = powerTargets(enc, actor, power)?.map((c) => c.id);
    const rolls = powerRolls(power);
    return [
      {
        item: power.from,
        power: power.id,
        name: power.title,
        cost: power.time as 'action' | 'bonus',
        ...leftIn(actor, power.pool, power.cost),
        ...(targets && action ? { targets, ...specialAim(enc, actor, action) } : {}),
        ...(rolls ? { rolls } : {}),
      },
    ];
  });
}

/** Two castings of one spell at one level that wait in the same item are one thing to choose. */
const onceEach = (spells: readonly GearSpell[]): GearSpell[] =>
  spells.filter((spell, at) => !spell.stored || spells.findIndex((other) => other.stored && other.from === spell.from && other.index === spell.index && other.castLevel === spell.castLevel) === at);

function lentBy(actor: Combatant, known: KnownSpell): { spell: GearSpell; levels: number[]; choice: number[]; shown: KnownSpell; from: ItemSource } | undefined {
  if (!('from' in known)) return undefined;
  const spell = known as GearSpell;
  const levels = itemLevels(actor, spell);
  return {
    spell,
    levels,
    choice: spell.higher > 0 ? levels : [],
    shown: { ...known, level: spell.castLevel },
    from: { key: spell.from, name: spell.item, level: spell.castLevel, ...leftIn(actor, spell.pool, spell.cost), ...(spell.sameLevel ? { sameLevel: true as const } : {}), ...(spell.stored ? { stored: true as const } : {}), ...(spell.scroll ? { scroll: { left: spell.scroll.count - (actor.read?.[spell.from] ?? 0), ...(spell.scroll.check !== undefined ? { check: spell.scroll.check } : {}) } } : {}) },
  };
}

/**
 * `reach` says which creatures in the zone the caster can step next to: a touch
 * spell aimed at an enemy needs that step, as a melee attack does.
 */
/** Whom each area could catch, by its shape and range: many spells share one, and a list of options works it out once. */
type AreaMemo = Map<string, Combatant[]>;

function spellTargets(
  enc: Encounter,
  actor: Combatant,
  spec: SpellTarget | undefined,
  fits?: (target: Combatant) => boolean,
  reach?: (target: Combatant) => boolean,
  areas?: AreaMemo,
): string[] {
  if (!spec) return all(enc).filter((c) => !c.dead).map((c) => c.id);
  if (spec.type === 'self') return [actor.id];
  const raising = spec.type === 'creatures' && spec.dead === true;
  // On a battle map an area reaches those some way of aiming it would catch.
  const key = areas && spec.type === 'area' ? JSON.stringify([spec.shape, spec.range]) : undefined;
  const caught = enc.board && spec.type === 'area' && spec.shape ? ((key && areas!.get(key)) ?? areaReach(enc, actor, spec)) : undefined;
  if (key && caught) areas!.set(key, caught);
  return all(enc)
    .filter((c) => {
      if (c.dead !== raising || c.gone || beyond(c) || (fits && !fits(c))) return false;
      // What is aimed at an enemy is meant to harm it.
      if (spec.type !== 'area' && !raising && hostile(actor, c) && (c.subdued || mayHarm(enc, actor, c) !== undefined)) return false;
      if (spec.type === 'area') {
        if (caught) return caught.includes(c);
        // Without a battle map 15 feet stands for the cone, cube or emanation that starts from the caster.
        if (spec.range === 'self') return within(enc, c, actor, OWN_AREA_FEET) && c.id !== actor.id && (!spec.adjacent || adjacent(enc, actor, c)) && clearTo(enc, actor, c);
        return rangeFeet(enc, actor, c) <= spec.range;
      }
      if (spec.other && c.id === actor.id) return false;
      if (spec.who === 'ally' && hostile(actor, c)) return false;
      if (spec.who === 'enemy' && !hostile(actor, c)) return false;
      if (spec.range !== 'touch') return distanceFeet(enc, actor, c) <= spec.range && clearTo(enc, actor, c) && inSightFor(enc, actor, c, spec);
      return (within(enc, c, actor, 5) && (!reach || !hostile(actor, c) || reach(c))) || touchBearer(enc, actor, c) !== undefined;
    })
    .map((c) => c.id);
}

/** `ask.risks`: also tell which squares of a walk draw an Opportunity Attack (`TurnOptions.risks`); only a screen asks for it. */
export function turnOptions(enc: Encounter, combatantId: string, ask: { risks?: boolean } = {}): TurnOptions {
  const actor = enc.combatants[combatantId];
  const empty: TurnOptions = {
    combatantId,
    canAct: false,
    actions: 0,
    bonusAction: false,
    reaction: false,
    movement: 0,
    movementMax: 0,
    attacksLeft: 0,
    hasteAction: false,
    standardActions: [],
    canEscape: false,
    canStand: false,
    attacks: [],
    spells: [],
    features: [],
    items: [],
  };
  if (!actor || enc.over || enc.mode !== 'combat' || currentId(enc) !== combatantId || isIncapacitated(actor)) {
    return { ...empty, reaction: actor !== undefined && !actor.reactionUsed && !isIncapacitated(actor) };
  }

  const turn = actor.turn;
  const speed = effectiveSpeed(actor);
  const prone = has(actor, 'prone');
  // Abjure Foes and a Daze leave a creature one thing per turn: move, an action or a Bonus Action.
  const abjured = oneThing(actor);
  const may = (kind: 'move' | 'action' | 'bonus'): boolean => !abjured || turn.limited === undefined || turn.limited === kind;
  // Mounted, the feet that carry the creature are its mount's.
  const legs = legsOf(enc, actor);
  // A Prone creature crawls: every foot costs it one more.
  const canMove = effectiveSpeed(legs) > 0 && may('move');
  /** Half its own Speed left: what standing up, getting on a mount and getting off one each take. */
  const halfLeft = speed > 0 && may('move') && turn.movement >= Math.ceil(speed / 2);
  const mounts = halfLeft ? mountsFor(enc, actor).map((c) => c.id) : [];
  // Under Slow a creature takes an action or a Bonus Action, not both.
  const slowed = effect(actor, 'slow') !== undefined;
  const hasAction = turn.actions > 0 && !(slowed && turn.bonusUsed) && may('action');
  // The extra action of Action Surge is anything but the Magic action.
  const hasMagic = hasAction && !surgeOnly(actor);
  // After a Quickened Spell no other spell of level 1 or higher is cast this turn.
  const cantripsOnly = turn.once.includes(QUICKENED);
  const hasBonus = !turn.bonusUsed && !(slowed && turn.actionTaken) && may('bonus');
  const canAttack = hasAction || turn.attacksLeft > 0;
  const hasteOnly = !canAttack && turn.hasteAction && may('action');
  const others = all(enc).filter((c) => c.id !== actor.id && present(c));
  // A creature that was knocked out and spared is not offered as a target: striking it now would kill it.
  const foes = others.filter((c) => hostile(actor, c) && !c.subdued && mayHarm(enc, actor, c) === undefined);

  // The step up to a creature that is near is part of the attack, so Abjure Foes does not forbid it.
  const stepUpCost = closeCosts(enc, actor);
  const meleeReach = (c: Combatant, reach?: number): boolean => {
    const cost = stepUpCost(c, reach);
    return cost === 0 || (cost < Infinity && effectiveSpeed(legs) > 0 && legs.turn.movement >= cost);
  };
  /** A target with what the screen shows about the roll at it. A melee attack from further than it reaches begins with a walk. */
  const seen = (t: AttackTarget, spec: Parameters<typeof attackModes>[3], reach?: number): AttackTarget =>
    sighted(enc, actor, t, spec, t.how === 'melee' && stepUpCost(enc.combatants[t.id]!, reach) > 0);
  const attuned = effect(actor, 'elemental-attunement') !== undefined;
  const canGoReckless = hasFeature(actor, 'reckless-attack') && turn.attacked.length === 0 && !effect(actor, 'reckless');
  const dice = resource(actor, 'superiority-dice');
  // Relentless: with no die left, a maneuver can still run on its d8 once a turn.
  const canManeuver = superiority(actor) !== undefined;
  const ridingManeuvers = canManeuver ? (actor.sheet?.maneuvers ?? []).filter((id) => MANEUVERS[id] === 'hit' || MANEUVERS[id] === 'miss') : [];
  const heldDie = enc.combatants[effect(actor, 'inspired')?.sourceId ?? ''];
  const offensive = heldDie !== undefined && hasFeature(heldDie, 'combat-inspiration');

  /** A fight is on a board, and offers the squares to walk to; outside one nobody stands anywhere. */
  const onBoard = enc.board !== undefined;
  // Whoever would take an Opportunity Attack as the creature walks off, as `opportunityAttacks` decides it then.
  const safe = effect(actor, 'disengage');
  // (A counted Disengage covers the feet it has left: `walkRisks` passes over those.)
  const careful = safe !== undefined && safe.value === undefined;
  const risks =
    ask.risks && onBoard && canMove && enc.mode === 'combat' && !actor.passives?.flyby
      ? walkRisks(
          enc,
          actor,
          (foe) =>
            sees(enc, foe, actor) &&
            (!careful || (hasFeat(foe, 'sentinel') && foe.settings?.reactions?.sentinel !== false)) &&
            !foe.reactionUsed &&
            !effect(foe, 'no-reactions') &&
            !effect(foe, 'no-opportunity') &&
            !effect(foe, 'time-stopped') &&
            !effect(foe, 'reeling') &&
            !effect(foe, 'slow') &&
            !effect(foe, 'confused') &&
            foe.settings?.autoOpportunityAttack !== false,
          safe?.value,
        )
      : [];

  const inTheOpen = !canHideAt(enc, actor);
  const beset = threats(enc, actor).length > 0;
  const canHide = !inTheOpen && !beset;
  const standardActions: TurnOptions['standardActions'] = [];
  if (hasAction) {
    standardActions.push({ action: 'dash', bonus: false }, { action: 'disengage', bonus: false }, { action: 'dodge', bonus: false });
    if (canHide) standardActions.push({ action: 'hide', bonus: false });
    // Looking for an enemy that hid: offered while one is hiding.
    if (sought(enc, actor).length > 0) standardActions.push({ action: 'search', bonus: false });
  } else if (turn.hasteAction && may('action')) {
    standardActions.push({ action: 'dash', bonus: false, haste: true }, { action: 'disengage', bonus: false, haste: true });
    if (canHide) standardActions.push({ action: 'hide', bonus: false, haste: true });
  }
  // Cunning Action, a Monk's Focus, Expeditious Retreat: standard actions as a Bonus Action.
  for (const action of hasBonus ? bonusActions(actor) : []) {
    if (action !== 'hide' || canHide) standardActions.push({ action, bonus: true });
  }

  /** `cost` is filled in at the end for every attack that does not say it. */
  const attacks: Array<Omit<AttackOption, 'cost'> & { cost?: AttackCost }> = [];
  // Creatures a carried weapon reaches, for True Strike.
  const armed = new Set<string>();
  /** How far the farthest of those weapons gets, for a spell that is cast with one (True Strike). */
  let armedReach = 0;
  const silenced = castingBlocked(enc, actor) !== undefined;
  // Monsters, and Druids in a Beast form.
  if (actor.attacks) {
    if (canAttack) {
      for (const attack of actor.attacks) {
        const targets = foes
          .flatMap((c): AttackTarget[] => {
            if (attack.kind === 'melee' && meleeReach(c, attack.reach)) return [{ id: c.id, how: 'melee', longRange: false }];
            const feet = rangeFeet(enc, actor, c);
            if (attack.range && feet <= attack.range.long && clearTo(enc, actor, c, 'missile')) return [{ id: c.id, how: 'ranged', longRange: feet > attack.range.normal }];
            return [];
          })
          .map((t) => seen(t, { melee: t.how === 'melee', ...(strongForm(actor) ? { ability: 'str' as const } : {}), ...(t.how === 'ranged' && attack.range ? { range: attack.range } : {}) }, attack.reach));
        attacks.push({
          weapon: attack.name,
          name: attack.name,
          attackBonus: attack.attackBonus + attackExtra(actor),
          damage: attack.damage.map((roll) => roll.dice).join(' + '),
          damageType: attack.damage[0]?.type ?? 'bludgeoning',
          ...(attack.kind === 'melee' ? { reach: attack.reach ?? REACH } : {}),
          ...(attack.range ? { range: attack.range } : {}),
          ...(canGoReckless && strongForm(actor) ? { reckless: true } : {}),
          extra: false,
          haste: false,
          targets,
        });
      }
    }
  } else if (actor.sheet) {
    const sheet = actor.sheet;
    const carried = (actor.weapons ?? []).filter((w) => w.count > 0);
    const lightExtra = turn.lightWeapon !== undefined && !turn.lightExtraUsed && !actor.hasShield;
    const focus = resource(actor, 'focus');
    const isReckless = effect(actor, 'reckless') !== undefined;
    // Spells cast on a hit need the Bonus Action after an action, which Slow and Abjure Foes rule out.
    const onHitSpells = (hasBonus && !slowed && !abjured && !silenced && !cantripsOnly ? sheet.spells : []).flatMap((known) => {
      const mechanics = SPELLS[known.index];
      if (!mechanics?.onHit) return [];
      const slotLevels = turn.slotSpent ? [] : (actor.slots ?? []).flatMap((left, index) => (left > 0 && index + 1 >= known.level ? [index + 1] : []));
      const free = freeCastLeft(actor, known);
      return slotLevels.length > 0 || free
        ? [
            {
              spell: known.index,
              name: known.name,
              level: known.level,
              slotLevels,
              free,
              melee: mechanics.onHit.melee,
              ...(mechanics.onHit.ranged ? { ranged: true as const } : {}),
              ...spellRolls(actor, known, [...(free ? [0] : []), ...slotLevels]),
            },
          ]
        : [];
    });
    // After what the character carries: whatever is at hand, and its fists.
    // A weapon that shoots is offered once more for each kind of magic ammunition there is for it.
    const loaded = carried.flatMap((w) => magicShots(actor, w.def).map((shots) => ({ def: w.def, count: w.count, shots })));
    const entries: Array<{ def: (typeof carried)[number]['def'] | typeof IMPROVISED | undefined; count: number; shots?: MagicAmmo & { count: number } }> = [...carried.map((w) => ({ def: w.def, count: w.count })), ...loaded, { def: IMPROVISED, count: 1 }, { def: undefined, count: 1 }];
    for (const { def, count, shots } of entries) {
      const props = def?.properties ?? [];
      if (props.includes('two-handed') && actor.hasShield) continue;
      const profile = profileOf(actor, def ?? UNARMED);
      // Ammunition: with none left the weapon is shown, and has nobody to shoot at.
      const ammo = shots ? shots.count : ammoLeft(actor, def);
      // What runs on the wielder now is in the numbers it is shown: Rage, Sacred Weapon, Magic Weapon.
      const running = runningBonus(actor, def, { melee: !def?.ranged, strong: profile.ability === 'str', ...(shots ? { shots: shots.bonus } : {}) });
      // Loading: shot once in the Attack action that is going on, the weapon waits for the next action.
      const spent = reloading(actor, def);
      const flies = (def?.ranged && ammo !== 0 && !spent) || props.includes('thrown') ? def?.range : undefined;
      /** The attack as `attackModes` wants it, at this target. */
      const specFor = (t: AttackTarget) => ({ melee: t.how === 'melee', ability: profile.ability, ...(def ? { weapon: def } : {}), ...(t.how === 'ranged' && def?.range ? { range: def.range } : {}) });
      // Elemental Attunement: an Unarmed Strike reaches 10 feet further.
      const reach = def ? weaponReach(props) + rootedReach(enc, actor, def) : attuned ? ATTUNED_REACH : REACH;
      const targets = foes
        .flatMap((c): AttackTarget[] => {
          const feet = distanceFeet(enc, actor, c);
          const thrown = flies && feet <= carries(enc, flies, def) && clearTo(enc, actor, c, 'missile') ? [{ id: c.id, how: 'ranged' as const, longRange: feet > flies.normal }] : [];
          // A weapon that can be thrown is thrown at whoever stands out of its reach: nobody walks up to a creature with a Javelin in hand unasked.
          if (!def?.ranged && meleeReach(c, reach) && (thrown.length === 0 || !props.includes('thrown') || stepUpCost(c, reach) === 0)) return [{ id: c.id, how: 'melee', longRange: false }];
          return thrown;
        })
        .map((t) => seen(t, specFor(t), reach));
      if (def && def !== IMPROVISED) {
        for (const target of targets) armed.add(target.id);
        armedReach = Math.max(armedReach, flies?.long ?? 0, def.ranged ? 0 : reach);
      }
      const sweeps = ridingManeuvers.includes('sweeping-attack')
        ? targets.flatMap((t): Array<[string, string[]]> => {
            const first = enc.combatants[t.id]!;
            const next = foes.filter((c) => c.id !== t.id && within(enc, c, first, 5) && isActive(c)).map((c) => c.id);
            return t.how === 'melee' && next.length > 0 ? [[t.id, next]] : [];
          })
        : [];
      const pact = def !== undefined && sheet.pactWeapon === weaponKind(def);
      // Thirsting Blade: the attacks it adds are made with the pact weapon.
      const pactTurn = turn.pactOnly === true && turn.attacksLeft > 0 && !pact;
      /** The damage as the weapon is mostly used, with what Fighting Styles and feats add; some of it only in the Attack action. */
      const styled = (twoHanded: boolean, attackAction: boolean): number => weaponDamageBonus(actor, def, { melee: !def?.ranged, twoHanded, extra: false, attackAction });
      const damageText = (attackAction: boolean) => ({
        damage: signed(profile.damageDice, profile.damageModifier + styled(false, attackAction) + running.damage),
        ...(def?.versatileDice && !actor.hasShield ? { twoHandedDamage: signed(profileOf(actor, def, true).damageDice, profile.damageModifier + styled(true, attackAction) + running.damage) } : {}),
      });
      const aside = damageText(false);
      // Crusher's push rides on any Bludgeoning hit; Tavern Brawler's and the Shield Bash only on hits of the Attack action.
      const canPush = !turn.once.includes('feat-push');
      const crushRider = canPush && profile.damageType === 'bludgeoning' && hasFeat(actor, 'crusher') ? { push: true } : {};
      const actionRiders = {
        ...(canPush && !def && hasFeat(actor, 'tavern-brawler') ? { push: true } : {}),
        ...(def && !def.ranged && actor.hasShield && hasFeat(actor, 'shield-master') && !turn.once.includes('shield-bash') ? { bash: [...SHIELD_BASHES] } : {}),
      };
      const option = {
        weapon: shots ? `${def!.index}${SHOT_WITH}${shots.key}` : (def?.index ?? UNARMED),
        ...(def?.base || shots ? { made: def!.base ?? def!.index } : {}),
        name: shots ? `${profile.name} (${shots.name})` : profile.name,
        attackBonus: profile.attackBonus + attackExtra(actor) + running.attack,
        ...damageText(true),
        ...(bothHands(enc, actor, def) ? { bothHands: true as const } : {}),
        damageType: profile.damageType,
        ...(def?.ranged ? {} : { reach }),
        ...(flies ? { range: flies } : {}),
        ...(ammo !== undefined ? { ammo } : {}),
        ...(spent ? { reloading: true as const } : {}),
        haste: false,
        ...(profile.mastery && hasFeature(actor, 'tactical-master') ? { masteries: [...TACTICAL_MASTERIES] } : {}),
        ...(canGoReckless ? { reckless: true } : {}),
        ...(sheet.sneakAttackDice > 0 && (def?.ranged || props.includes('finesse')) ? { sneaky: true as const } : {}),
        ...(hasFeature(actor, 'stunning-strike') && (!def || isMonkWeapon(def)) && !turn.stunUsed && focus > 0 ? { stunning: true } : {}),
        ...(hasFeature(actor, 'quivering-palm') && !def && focus >= 4 ? { quivering: true as const } : {}),
        ...(hasFeature(actor, 'rend-mind') && def?.index === PSYCHIC_BLADE.index && !turn.sneakAttackUsed && (resource(actor, 'rend-mind') > 0 || resource(actor, 'psionic-dice') >= 3) ? { rend: true as const } : {}),
        ...(hasFeature(actor, 'hand-of-harm') && !def && !turn.once.includes('hand-of-harm') && (focus > 0 || resource(actor, 'flurry-of-healing-and-harm') > 0) ? { harm: true } : {}),
        ...(pact && hasInvocation(actor, 'eldritch-smite') && !turn.smiteUsed && pactSlot(actor) !== undefined ? { smite: true } : {}),
        ...(weaponCharges(actor, def) ? { charges: weaponCharges(actor, def)! } : {}),
        ...(def && hasFeature(actor, 'dread-ambusher') && resource(actor, 'dread-ambusher') > 0 && !turn.once.includes('dreadful-strike')
          ? { dreadful: hasFeature(actor, 'stalkers-flurry') ? [...DREADFUL_STRIKES] : [DREADFUL_STRIKES[0]] }
          : {}),
        ...(ridingManeuvers.length > 0 ? { maneuvers: ridingManeuvers } : {}),
        ...(sweeps.length > 0 ? { sweepTargets: Object.fromEntries(sweeps) } : {}),
        ...(offensive ? { inspired: true } : {}),
        ...(!def && attuned ? { elemental: [...ELEMENTAL_MOVES] } : {}),
        ...(def && psiWarrior(actor) && resource(actor, 'psionic-dice') > 0 && !turn.once.includes('psionic-strike')
          ? { psionic: hasFeature(actor, 'telekinetic-adept') ? [...PSIONIC_STRIKES] : [PSIONIC_STRIKES[0]] }
          : {}),
        ...(def && profile.mastery && rootedReach(enc, actor, def) > 0 ? { roots: BATTERING_ROOTS.filter((id) => id !== def.mastery) } : {}),
        ...crushRider,
        targets,
      };
      // Brutal Strike: a Strength attack made recklessly, against a target it has no Disadvantage against.
      const brutal =
        hasFeature(actor, 'brutal-strike') && !turn.brutalUsed && profile.ability === 'str' && (isReckless || canGoReckless)
          ? {
              brutal: brutalStrikes(actor),
              ...(hasFeature(actor, 'improved-brutal-strike-2') ? { brutalTwo: true as const } : {}),
              brutalTargets: targets
                .filter((t) => attackModes(enc, actor, enc.combatants[t.id]!, { ...specFor(t), brutal: true }).disadvantage.length === 0)
                .map((t) => t.id),
            }
          : {};
      // Smites follow a melee hit; Ensnaring Strike any weapon hit.
      const spellsOnHit = onHitSpells.filter((entry) => (entry.melee ? !def?.ranged : entry.ranged ? def?.ranged === true : def !== undefined));
      const riders = { ...brutal, ...(spellsOnHit.length > 0 ? { onHit: spellsOnHit } : {}) };
      if ((canAttack && !pactTurn) || hasteOnly) {
        const wrestle = def
          ? {}
          : {
              unarmedModes: ['damage', 'grapple', 'shove-push', 'shove-prone'] as UnarmedMode[],
              wrestleDc: wrestleDc(actor),
              wrestleTargets: targets
                .filter((t) => t.how === 'melee' && meleeReach(enc.combatants[t.id]!) && SIZES.indexOf(enc.combatants[t.id]!.size) <= SIZES.indexOf(actor.size) + 1)
                .map((t) => t.id),
            };
        attacks.push({ ...option, ...riders, ...wrestle, ...actionRiders, extra: false, haste: hasteOnly });
      }
      // Martial Arts: an Unarmed Strike as a Bonus Action; Flurry of Blows makes it two or three.
      if (!def && hasFeature(actor, 'martial-arts') && unarmored(actor) && (turn.flurryLeft > 0 || hasBonus)) {
        const inFlurry = turn.flurryLeft > 0;
        const canFlurry = !inFlurry && hasFeature(actor, 'monks-focus') && focus >= flurryCost(actor);
        attacks.push({
          ...option,
          extra: false,
          bonus: true,
          ...(canFlurry ? { flurry: true } : {}),
          ...(hasFeature(actor, 'open-hand-technique') && (inFlurry || canFlurry) ? { techniques: [...OPEN_HAND_TECHNIQUES] } : {}),
        });
      }
      // War Priest: one attack with any weapon or an Unarmed Strike as a Bonus Action.
      if (hasBonus && hasFeature(actor, 'war-priest') && resource(actor, 'war-priest') > 0) attacks.push({ ...option, ...aside, extra: false, bonus: true });
      // Battle Magic: one attack with a weapon as a Bonus Action, after a spell that takes an action.
      if (def && hasBonus && hasFeature(actor, 'battle-magic') && turn.once.includes(SPELL_ACTION)) attacks.push({ ...option, ...aside, extra: false, bonus: true });
      // Sudden Strike: the same weapon again, at another creature next to the target of the Dreadful Strike.
      /** The targets within 5 feet of the creature an earlier attack struck. */
      const nextTo = (id: string): AttackTarget[] => {
        const first = enc.combatants[id];
        return first ? targets.filter((t) => t.id !== id && within(enc, enc.combatants[t.id]!, first, 5)) : [];
      };
      const sudden = turn.suddenFrom;
      if (def && sudden?.weapon === def.index) {
        const others = nextTo(sudden.target);
        if (others.length > 0) attacks.push({ ...option, ...aside, extra: false, sudden: true, targets: others });
      }
      // Horde Breaker: the same weapon again, at a creature next to the first target that has not been attacked this turn.
      const from = turn.hordeFrom;
      if (def && sheet.huntersPrey === 'horde-breaker' && !turn.hordeUsed && from?.weapon === def.index) {
        const others = nextTo(from.target).filter((t) => !turn.attacked.includes(t.id));
        if (others.length > 0) attacks.push({ ...option, ...aside, extra: false, horde: true, targets: others });
      }
      // Great Weapon Master's Hew and Polearm Master's Pole Strike: a Bonus Action attack with the weapon that earned it.
      const meleeTargets = targets.filter((t) => t.how === 'melee');
      if (def && hasBonus && meleeTargets.length > 0 && turn.hew === def.index) attacks.push({ ...option, ...aside, targets: meleeTargets, extra: false, hew: true });
      // Telekinetic Master: a weapon attack as a Bonus Action on a turn spent concentrating on Telekinesis.
      if (def && hasBonus && targets.length > 0 && hasFeature(actor, 'telekinetic-master') && actor.concentration === 'telekinesis') attacks.push({ ...option, ...aside, extra: false, telekinetic: true });
      if (def && hasBonus && meleeTargets.length > 0 && turn.pole === def.index) {
        attacks.push({
          ...option,
          ...(canPush && hasFeat(actor, 'crusher') ? { push: true } : {}),
          damage: signed('1d4', profile.damageModifier + styled(false, false) + running.damage),
          damageType: 'bludgeoning',
          targets: meleeTargets,
          extra: false,
          pole: true,
        });
      }
      const nick = def?.mastery === 'nick' && sheet.weaponMasteries.includes(weaponKind(def)) && !turn.nickUsed;
      if (
        def && lightExtra && offhandFits(actor, def) && (hasBonus || nick) &&
        (def.index !== turn.lightWeapon || count >= 2)
      ) {
        const second = secondBlade(actor, def);
        const offhand = offhandKeepsModifier(actor, def) ? profile.damageModifier : Math.min(0, profile.damageModifier);
        // Without Nick the extra attack is the Bonus Action, which leaves none for a spell cast on the hit.
        const first = carried.find((w) => w.def.index === turn.lightWeapon)?.def;
        const nickPays = !turn.nickUsed && [def, first].some((w) => w?.mastery === 'nick' && sheet.weaponMasteries.includes(weaponKind(w)));
        attacks.push({
          ...option,
          ...brutal,
          ...(nickPays && spellsOnHit.length > 0 ? { onHit: spellsOnHit } : {}),
          damage: signed(second ? PSYCHIC_BLADE_OFFHAND : profile.damageDice, offhand + running.damage),
          extra: true,
          cost: nickPays ? 'attack' : 'bonus',
        });
      }
    }
  }

  /** A teleport is offered with its reach; the player picks the square. Outside a fight there is nowhere to go. */
  const leapOf = (leap: Leap | undefined): { teleport?: Leap } => (enc.board && leap ? { teleport: { feet: leap.feet, sight: leap.sight, ...(leap.dark ? darkSquares(enc, actor, leap.feet) : {}) } } : {});
  const leaps = (feature: FeatureCommand): { teleport?: Leap } => leapOf(featureLeap(actor, feature));
  /** Swallowed, a creature sees no square to land on: a teleport that needs one is not offered (see canLandOn). */
  const inSight = <T extends { teleport?: Leap; calls?: Leap }>(list: T[]): T[] =>
    (!picksSquares(actor) ? list.filter((option) => !option.teleport?.sight) : list).map((option) =>
      // Telekinetic Movement sets a friend down, and not the one who has it.
      !enc.barriers?.length || ('feature' in option && option.feature === 'telekinetic-movement')
        ? option
        : { ...option, ...(option.teleport ? { teleport: aroundWalls(enc, actor, option.teleport) } : {}), ...(option.calls ? { calls: aroundWalls(enc, actor, option.calls) } : {}) },
    );
  /** The square a spell asks its caster to name: where it lands, or where what it calls appears. */
  const placing = (mechanics: SpellMechanics | undefined): { teleport?: Leap; calls?: Leap } => ({
    ...(mechanics?.leap ? leapOf(LEAPS[mechanics.leap]) : {}),
    ...(enc.board && mechanics?.calls ? { calls: standing(actor, mechanics.calls, mechanics.again) } : {}),
  });
  /** The table lets one creature keep only so many others called: with no room left, a spell that calls one more is not offered. */
  const full = (spell: string, mechanics: SpellMechanics | undefined): boolean => mechanics?.calls !== undefined && spiritForms(spell) !== undefined && callRoom(enc, actor) < 1;

  const touchReach = enc.mode === 'combat' ? meleeReach : undefined;
  const areas: AreaMemo = new Map();
  const spells: SpellOption[] = [];
  const points = resource(actor, 'sorcery-points');
  const tamed = hasFeature(actor, 'tamed-surge') && resource(actor, 'tamed-surge') > 0;
  // Arcane Apotheosis: one option costs nothing.
  const affordable = (actor.sheet?.metamagic ?? []).filter((id) => metamagicCost(enc, actor, [id]).cost <= points);
  // A raging Barbarian and a Druid in Beast form cast no spells; spells cast on a hit are offered with the attacks.
  // What a magic item casts is listed apart (`itemSpells`): its charges pay, and nothing of the caster's own changes it.
  const itemSpells: SpellOption[] = [];
  // (One that Divine Intervention or a Wish cast and that still runs is there for its repeated action.)
  for (const known of [...(actor.sheet?.spells ?? []), ...runningBestowed(actor), ...onceEach(actor.sheet?.gearSpells ?? [])]) {
    const mechanics = SPELLS[known.index];
    const again = mechanics?.again !== undefined && effect(actor, mechanics.again) !== undefined;
    if (castingBlocked(enc, actor, again ? { ...known, again: true } : known)) continue;
    const lent = lentBy(actor, known);
    const own = again ? (mechanics!.againTime ?? mechanics!.time) : known.index === 'dispel-magic' && !lent && hasBonus && spellBreaker(actor) ? 'bonus' : (mechanics?.time ?? known.castingTime);
    if (own === 'reaction' || own === 'minutes' || known.ritualOnly || mechanics?.onHit) continue;
    // Begun this turn: its repeated action waits for the next.
    if (again && mechanics?.later && turn.begun?.includes(known.index)) continue;
    if (again && ((mechanics?.againWhen && !mechanics.againWhen(actor)) || turn.once.includes(againMark(known.index)))) continue;
    // A spell for its caster alone that would do nothing for it now (Arcane Vigor with no Hit Point Dice left, or unhurt).
    if (!again && mechanics?.target.type === 'self' && mechanics.fits && !mechanics.fits(actor)) continue;
    if (cantripsOnly && !again && known.level > 0) continue;
    // Quickened Spell and another spell of level 1 or higher do not share a turn.
    const metamagic = again || lent
      ? []
      : affordable.filter((id) => metamagicFits(id, actor, known, mechanics) && (id !== 'quickened-spell' || (hasBonus && !turn.once.includes(LEVELED))));
    // War Magic: a cantrip can take the place of an attack the Attack action still owes. Improved War Magic: a spell of level 1 or 2, of two.
    const swapped = !lent && own === 'action' && !turn.pactOnly && may('action') ? attacksSwapped(actor, known.level) : 0;
    const forAttack = swapped > 0 && turn.attacksLeft >= swapped && !turn.once.includes(swapped === 2 ? 'spell-for-attacks' : 'cantrip-attack');
    const quickenedOnly = own === 'action' && !hasMagic && !forAttack && metamagic.includes('quickened-spell');
    // Bewitching Magic: the Misty Step that follows an Enchantment or Illusion spell asks for nothing.
    const bewitched = !lent && !again && known.index === 'misty-step' && turn.once.includes(BEWITCHING);
    // Elder Champion, Swift Spells: a spell that takes an action takes the Bonus Action while that is free.
    const swift = !lent && own === 'action' && hasBonus && effect(actor, 'elder-champion') !== undefined;
    if (!bewitched && !quickenedOnly && !forAttack && !swift && (own === 'free' ? isIncapacitated(actor) : own === 'bonus' ? !hasBonus : !hasMagic)) continue;
    // What a higher slot adds nothing to is offered at the lowest one alone.
    const slotLevels = again ? [] : lent ? lent.choice : turn.slotSpent ? [] : payable(actor, known).slice(0, !mechanics && known.flat ? 1 : undefined);
    // An invocation's casting, some of them on the Warlock alone. One with Shadows asks for Dim Light or Darkness: cover to hide in stands for it.
    const freeSelf = lent ? lent.spell.self === true : known.atWill === 'self';
    const atWill = !lent && known.atWill !== undefined && (known.index !== 'invisibility' || inShadow(enc, actor)) && (!freeSelf || !mechanics?.fits || mechanics.fits(actor));
    const free = !again && (lent ? lent.choice.length === 0 && lent.levels.length > 0 : bewitched || atWill || freeCastLeft(actor, known));
    const pool = freePool(actor, known);
    const burn = overchannelDice(actor);
    const overchannel = !lent && !again && overchannels(actor, known) && resource(actor, 'overchannel') > 0 && slotLevels.some((level) => level <= 5);
    // Psionic Sorcery: Sorcery Points equal to the level of a Psionic Spell pay in place of a slot.
    const psionic = !lent && !again && hasFeature(actor, 'psionic-sorcery') && known.source === 'subclass' && known.level >= 1 && points >= known.level;
    // Misty Wanderer: a willing creature within 5 feet can come along.
    const guests = takesGuest(actor, known.index) ? others.filter((c) => !hostile(actor, c) && isActive(c) && within(enc, c, actor, 5)).map((c) => c.id) : [];
    if ((known.level > 0 || lent) && slotLevels.length === 0 && !free && !again && !psionic) continue;
    if (full(known.index, mechanics)) continue;
    // With no slot to cast the spell on someone else, the Warlock is its only target; an item that works on its bearer alone has no other either.
    const selfOnly = freeSelf && (lent !== undefined || slotLevels.length === 0);
    const target: SpellTarget | undefined = selfOnly || (!mechanics && known.self) ? { type: 'self' } : mechanics ? targetSpec(actor, known, mechanics, { again }) : undefined;
    const fits = again && mechanics?.againFits ? (c: Combatant): boolean => mechanics.againFits!(c, actor, enc) : mechanics?.fits;
    const distant = mechanics && metamagic.includes('distant-spell') ? targetSpec(actor, known, mechanics, { distant: true }) : undefined;
    const targets = mechanics?.weapon ? [...armed] : spellTargets(enc, actor, target, fits, touchReach, areas);
    (lent ? itemSpells : spells).push({
      spell: known.index,
      name: known.name,
      level: lent?.spell.castLevel ?? known.level,
      time: quickenedOnly || swift ? 'bonus' : own,
      slotLevels,
      free,
      ...(free && !lent && !atWill && !bewitched && (pool === 'channel-divinity' || pool === 'focus') ? { freePool: pool } : {}),
      ...(lent ? { from: lent.from } : {}),
      ...((atWill || lent) && freeSelf && !again ? { freeSelf } : {}),
      ...(again ? { again: true } : {}),
      ...(metamagic.length > 0 ? { metamagic } : {}),
      ...(distant ? { distantTargets: spellTargets(enc, actor, distant, fits, touchReach, areas) } : {}),
      ...(quickenedOnly ? { quickenedOnly } : {}),
      ...(bewitched ? { costless: true as const } : {}),
      ...(psionic ? { points: known.level } : {}),
      ...(guests.length > 0 ? { guests } : {}),
      ...(overchannel ? { overchannel: burn > 0 ? { backlash: `${burn}d12` } : {} } : {}),
      ...(tamed && !lent && !again && isSorcery(actor, known) && slotLevels.length > 0 ? { surge: true as const } : {}),
      narrative: mechanics === undefined,
      concentration: known.concentration,
      ...(target ? { target } : {}),
      // True Strike picks the weapon itself: the hardest-hitting one that reaches the target.
      ...choicesOf(mechanics, actor, targets.map((id) => enc.combatants[id]!)),
      targets,
      ...areaOf(enc, target, sculpted(actor, known)),
      ...spellSights(enc, actor, known, target, targets, (c) => stepUpCost(c) > 0),
      ...placing(mechanics),
      ...(known.index === 'hunters-mark' ? grown(actor, ['foe-slayer']) : {}),
      ...(mechanics?.weapon ? { range: armedReach || REACH } : reachOf(target)),
      ...(again ? {} : spellRolls(actor, lent?.shown ?? known, known.level === 0 ? [0] : [...(free ? [0] : []), ...slotLevels])),
    });
  }
  /** A spell that is not the caster's own, cast as one Magic action and without a slot of its level: how it is offered. */
  const granted = (known: KnownSpell, how: Pick<SpellOption, 'divine' | 'wish'>): void => {
    const mechanics = SPELLS[known.index];
    // (A spell cast as an attack hits has no action of its own to be cast with.)
    if (known.castingTime === 'minutes' || mechanics?.onHit || full(known.index, mechanics)) return;
    const reached = spellTargets(enc, actor, mechanics?.target, mechanics?.fits, touchReach, areas);
    spells.push({
      spell: known.index,
      name: known.name,
      level: known.level,
      time: 'action',
      slotLevels: [],
      free: false,
      ...how,
      narrative: mechanics === undefined,
      concentration: known.concentration,
      ...(mechanics ? { target: mechanics.target } : {}),
      ...choicesOf(mechanics, actor, reached.map((id) => enc.combatants[id]!)),
      targets: reached,
      ...areaOf(enc, mechanics?.target),
      ...placing(mechanics),
      ...reachOf(mechanics?.target),
      // Cast without a slot, at the spell's own level.
      ...spellRolls(actor, known, [0]),
    });
  };
  // Divine Intervention: any Cleric spell of level 1 to 5, as one action and without a slot.
  const prayed = hasMagic && !cantripsOnly && !silenced && hasFeature(actor, 'divine-intervention') && resource(actor, 'divine-intervention') > 0 ? (actor.divineSpells ?? []) : [];
  for (const known of prayed) granted(known, { divine: true });
  // Wish: any other spell of level 1 to 8, for the slot of the Wish and nothing else.
  if (hasMagic && !cantripsOnly && !silenced && wishReady(actor) && !turn.slotSpent) for (const known of actor.wishSpells ?? []) granted(known, { wish: true });
  // Greater Divine Intervention: that Wish through the prayer, for what the prayer does not give by itself.
  if (hasMagic && !cantripsOnly && !silenced && wishPrayed(actor)) {
    for (const known of actor.wishSpells ?? []) if (!prayed.some((own) => own.index === known.index)) granted(known, { divine: true, wish: true });
  }

  let cunning: TurnOptions['cunning'];
  if (hasFeature(actor, 'cunning-strike')) {
    const hidden = isHidden(actor);
    const effects = cunningStrikes(actor).filter((id) => id !== 'stealth' || hidden);
    cunning = {
      effects,
      limit: Math.min(hasFeature(actor, 'improved-cunning-strike') ? 2 : 1, actor.sheet?.sneakAttackDice ?? 0),
      // Devious Strikes: the effects no longer cost one die each, so the screen is told what each takes and what there is to take from.
      ...(hasFeature(actor, 'devious-strikes') ? { dice: actor.sheet?.sneakAttackDice ?? 0, costs: Object.fromEntries(effects.map((id) => [id, CUNNING_COSTS[id]])) } : {}),
    };
  }

  const features: FeatureOption[] = [];
  const here = (feet: number, filter: (c: Combatant) => boolean): string[] =>
    all(enc).filter((c) => !c.dead && within(enc, c, actor, feet) && filter(c)).map((c) => c.id);
  const foesHere = (feet: number): string[] => here(feet, (c) => hostile(actor, c) && isActive(c) && present(c));
  /**
   * A feature with an area on a battle map: its shape, by choice where the
   * choice changes it, and those it could catch. Undefined without a map.
   */
  const swept = (feature: FeatureCommand, choices: readonly (string | undefined)[] = [undefined]): Pick<FeatureOption, 'targets' | 'area' | 'areas'> | undefined => {
    if (!enc.board) return undefined;
    const specs = choices.map((choice) => [choice, featureArea(feature, choice)!] as const);
    const shaped = specs.map(([choice, spec]) => [choice, areaOf(enc, spec).area!] as const);
    return {
      targets: [...new Set(specs.flatMap(([, spec]) => areaReach(enc, actor, spec)))].map((c) => c.id),
      ...(shaped.length === 1 ? { area: shaped[0]![1] } : { areas: Object.fromEntries(shaped) }),
    };
  };
  if (hasBonus && hasFeature(actor, 'second-wind') && resource(actor, 'second-wind') > 0) {
    features.push({ feature: 'second-wind', cost: 'bonus', uses: resource(actor, 'second-wind') });
  }
  if (hasFeature(actor, 'action-surge') && resource(actor, 'action-surge') > 0 && !turn.actionSurged) {
    features.push({ feature: 'action-surge', cost: 'free', uses: resource(actor, 'action-surge') });
  }
  // Arcane Charge: a teleport of 30 feet that goes with the Action Surge of this turn.
  if (enc.board && turn.actionSurged && hasFeature(actor, 'arcane-charge') && !turn.once.includes('arcane-charge')) {
    features.push({ feature: 'arcane-charge', cost: 'free', ...leaps('arcane-charge') });
  }
  if (hasBonus && hasFeature(actor, 'steady-aim') && !turn.moved) features.push({ feature: 'steady-aim', cost: 'bonus' });
  // Battle Master: the maneuvers that are commands of their own.
  if (canManeuver && actor.sheet?.maneuvers.length) {
    const knows = (id: ManeuverId): boolean => knowsManeuver(actor, id);
    const maneuver = (id: ManeuverId, cost: FeatureOption['cost'], rest: Partial<FeatureOption> = {}): void => {
      features.push({ feature: 'maneuver', maneuver: id, cost, uses: dice, ...rest });
    };
    const alliesHere = others.filter((c) => !hostile(actor, c) && within(enc, c, actor, 30) && isActive(c));
    if (hasBonus) {
      if (knows('evasive-footwork')) maneuver('evasive-footwork', 'bonus');
      if (knows('lunging-attack')) maneuver('lunging-attack', 'bonus');
      const reach = foes.filter((c) => isActive(c) && meleeReach(c)).map((c) => c.id);
      if (knows('feinting-attack') && reach.length > 0) maneuver('feinting-attack', 'bonus', { targets: reach, maxTargets: 1 });
      if (knows('rally') && alliesHere.length > 0) maneuver('rally', 'bonus', { targets: alliesHere.map((c) => c.id), maxTargets: 1 });
    }
    if (knows('bait-and-switch') && canMove && turn.movement >= 5) {
      const partners = alliesHere.filter((c) => within(enc, c, actor, 5) && !isIncapacitated(c)).map((c) => c.id);
      if (partners.length > 0) maneuver('bait-and-switch', 'free', { targets: partners, maxTargets: 1, choices: ['self', 'ally'] });
    }
    if (knows('commanders-strike') && canAttack) {
      // One entry for each ally with a Reaction: the enemies it can strike.
      for (const ally of others.filter((c) => !hostile(actor, c) && isActive(c) && canReactNow(c))) {
        const targets = foes.filter((c) => isActive(c) && orderedWeapon(enc, ally, c) !== undefined).map((c) => c.id);
        if (targets.length > 0) maneuver('commanders-strike', 'action', { ally: ally.id, targets, maxTargets: 1 });
      }
    }
  }
  // Monk subclasses
  if (hasBonus && hasFeature(actor, 'shadow-step')) {
    const leap = leaps('shadow-step').teleport;
    if (inShadow(enc, actor) && leap) features.push({ feature: 'shadow-step', cost: 'bonus', teleport: leap });
    // Improved Shadow Step: the square to land on, with the enemies the step could end next to for the Unarmed Strike it allows.
    const focus = resource(actor, 'focus');
    if (hasFeature(actor, 'improved-shadow-step') && focus > 0) {
      const leap = leapOf(featureLeap(actor, 'shadow-step', 'focus')).teleport;
      if (leap) {
        const targets = foes.filter((c) => isActive(c) && within(enc, actor, c, leap.feet + REACH)).map((c) => c.id);
        features.push({ feature: 'shadow-step', cost: 'bonus', uses: focus, choices: ['focus', ...(hasFeature(actor, 'stunning-strike') && !turn.stunUsed && focus > 1 && targets.length > 0 ? ['focus-stun'] : [])], teleport: leap, ...(targets.length > 0 ? { targets, maxTargets: 1 } : {}) });
      }
    }
  }
  // Druid, Sorcerer and Warlock subclasses
  if (hasBonus && hasFeature(actor, 'moonlight-step') && (resource(actor, 'moonlight-step') > 0 || lowestSlot(actor, 2) !== undefined)) {
    features.push({ feature: 'moonlight-step', cost: 'bonus', uses: resource(actor, 'moonlight-step'), ...leaps('moonlight-step') });
    // Lunar Form, Shared Moonlight: a willing creature within 10 feet comes along.
    const guests = hasFeature(actor, 'lunar-form') && enc.board ? here(10, (c) => c.id !== actor.id && !hostile(actor, c) && isActive(c)) : [];
    if (guests.length > 0) features.push({ feature: 'moonlight-step', cost: 'bonus', uses: resource(actor, 'moonlight-step'), ...leaps('moonlight-step'), targets: guests, maxTargets: 1 });
  }
  // Wrath of the Sea, around the Druid or around the creature its Oceanic Gift chose: that one strikes with it, with the Druid's numbers.
  const sea = hasBonus ? seaDruid(enc, actor) : undefined;
  if (sea) {
    const wide = hasFeature(sea, 'aquatic-affinity');
    const targets = foes.filter((c) => isActive(c) && (wide ? within(enc, c, actor, 10) : adjacent(enc, actor, c))).map((c) => c.id);
    const running = effect(actor, 'wrath-of-the-sea') !== undefined;
    const uses = resource(actor, 'wild-shape');
    if (running ? targets.length > 0 : uses > 0) {
      features.push({ feature: 'wrath-of-the-sea', cost: 'bonus', ...(sea === actor ? { uses } : {}), ...(targets.length > 0 ? { targets, maxTargets: 1 } : {}) });
    }
    const friends = uses > 0 && hasFeature(actor, 'oceanic-gift') ? here(60, (c) => c.id !== actor.id && !hostile(actor, c) && isActive(c)) : [];
    if (friends.length > 0) features.push({ feature: 'wrath-of-the-sea', cost: 'bonus', uses, targets: friends, maxTargets: 1, choices: uses >= 2 ? ['gift', 'both'] : ['gift'] });
  }
  if (hasMagic && hasFeature(actor, 'bastion-of-law') && points > 0) {
    const allies = all(enc).filter((c) => !hostile(actor, c) && !c.dead && within(enc, c, actor, FEATURE_FEET['bastion-of-law'])).map((c) => c.id);
    features.push({ feature: 'bastion-of-law', cost: 'action', uses: points, targets: allies, maxTargets: 1, choices: ['1', '2', '3', '4', '5'].slice(0, points) });
  }
  if (hasBonus && hasFeature(actor, 'awakened-mind')) {
    // Offered in a fight for what Clairvoyant Combatant adds to it; the telepathy itself is for the story.
    // Out of uses, a Pact Magic slot pays for it: choice 'slot'.
    const left = resource(actor, 'clairvoyant-combatant');
    const ready = hasFeature(actor, 'clairvoyant-combatant') && (left > 0 || pactSlot(actor) !== undefined);
    const targets = foes.filter((c) => isActive(c) && within(enc, c, actor, FEATURE_FEET['awakened-mind']) && !c.effects.some((e) => e.id === 'clairvoyant' && e.sourceId === actor.id)).map((c) => c.id);
    if (ready && targets.length > 0) features.push({ feature: 'awakened-mind', cost: 'bonus', uses: left, targets, maxTargets: 1, ...(left > 0 ? {} : { choices: ['slot'] }) });
  }
  if (hasFeature(actor, 'elemental-attunement') && !attuned && resource(actor, 'focus') > 0) {
    features.push({ feature: 'elemental-attunement', cost: 'free', uses: resource(actor, 'focus') });
  }
  // Elemental Epitome: the Resistance of an attuned Monk changes once on a turn.
  if (attuned && hasFeature(actor, 'elemental-epitome') && !turn.once.includes('elemental-epitome')) {
    features.push({ feature: 'elemental-epitome', cost: 'free', choices: ELEMENTAL_TYPES.filter((type) => type !== effect(actor, 'elemental-attunement')?.damageType) });
  }
  // The level 20 features of the oaths: once per Long Rest, and again for a spell slot of level 5.
  for (const feature of ['holy-nimbus', 'avenging-angel', 'elder-champion'] as const) {
    if (hasBonus && hasFeature(actor, feature) && !effect(actor, feature) && (resource(actor, feature) > 0 || (actor.slots?.[4] ?? 0) > 0)) features.push({ feature, cost: 'bonus', uses: resource(actor, feature) });
  }
  if (hasMagic && hasFeature(actor, 'corona-of-light') && !effect(actor, 'corona-of-light') && resource(actor, 'corona-of-light') > 0) {
    features.push({ feature: 'corona-of-light', cost: 'action', uses: resource(actor, 'corona-of-light') });
  }
  // Archdruid, Nature Magician: the choice is how many uses of Wild Shape become one spell slot of twice that level.
  if (hasFeature(actor, 'archdruid') && resource(actor, 'nature-magician') > 0 && resource(actor, 'wild-shape') > 0 && actor.slots) {
    const most = Math.min(resource(actor, 'wild-shape'), Math.floor(actor.slots.length / 2));
    if (most > 0) features.push({ feature: 'nature-magician', cost: 'free', uses: 1, choices: Array.from({ length: most }, (_, index) => String(index + 1)) });
  }
  // Umbral Form: taken on while Innate Sorcery is active; once per Long Rest, and again for Sorcery Points.
  if (hasFeature(actor, 'umbral-form') && effect(actor, 'innate-sorcery') && !effect(actor, 'umbral-form') && (resource(actor, 'umbral-form') > 0 || resource(actor, 'sorcery-points') >= 6)) {
    features.push({ feature: 'umbral-form', cost: 'free', uses: resource(actor, 'umbral-form') });
  }
  // Clockwork Cavalcade: the targets are the creatures in its reach a spell is at work on, for the spirits to end those spells.
  if (hasMagic && hasFeature(actor, 'clockwork-cavalcade') && (resource(actor, 'clockwork-cavalcade') > 0 || resource(actor, 'sorcery-points') >= 7)) {
    const near = all(enc).filter((c) => present(c) && within(enc, actor, c, FEATURE_FEET['clockwork-cavalcade']));
    const spelled = near.filter(enchanted).map((c) => c.id);
    if (spelled.length > 0 || near.some((c) => !hostile(actor, c) && !c.dead && c.hp < c.hpMax)) {
      features.push({ feature: 'clockwork-cavalcade', cost: 'action', uses: resource(actor, 'clockwork-cavalcade'), ...(spelled.length > 0 ? { targets: spelled } : {}) });
    }
  }
  if (hasFeature(actor, 'superior-defense') && !effect(actor, 'superior-defense') && resource(actor, 'focus') >= 3) {
    features.push({ feature: 'superior-defense', cost: 'free', uses: resource(actor, 'focus') });
  }
  if (hasMagic && hasFeature(actor, 'cloak-of-shadows') && !effect(actor, 'cloak-of-shadows') && resource(actor, 'focus') >= 3 && inShadow(enc, actor)) {
    features.push({ feature: 'cloak-of-shadows', cost: 'action', uses: resource(actor, 'focus') });
  }
  if (hasFeature(actor, 'quivering-palm') && !turn.once.includes('quivering-palm')) {
    // The vibrations end with an action, or with one attack of the Attack action: send choice 'attack'.
    const shaken = others.filter((c) => isActive(c) && c.effects.some((state) => state.id === 'quivering-palm' && state.sourceId === actor.id)).map((c) => c.id);
    if (shaken.length > 0 && hasAction) features.push({ feature: 'quivering-palm', cost: 'action', targets: shaken, maxTargets: 1 });
    if (shaken.length > 0 && turn.attacksLeft > 0 && !turn.pactOnly) features.push({ feature: 'quivering-palm', cost: 'free', targets: shaken, maxTargets: 1, choices: ['attack'] });
  }
  if (hasMagic && hasFeature(actor, 'hand-of-ultimate-mercy') && resource(actor, 'hand-of-ultimate-mercy') > 0 && resource(actor, 'focus') >= 5) {
    const fallen = all(enc).filter((c) => c.dead && !c.gone && c.creatureType !== 'undead' && !hostile(actor, c) && within(enc, c, actor, FEATURE_FEET['hand-of-ultimate-mercy'])).map((c) => c.id);
    if (fallen.length > 0) features.push({ feature: 'hand-of-ultimate-mercy', cost: 'action', uses: resource(actor, 'hand-of-ultimate-mercy'), targets: fallen, maxTargets: 1 });
  }
  if (hasMagic && hasFeature(actor, 'elemental-burst') && resource(actor, 'focus') >= 2) {
    const burst = swept('elemental-burst');
    if (burst?.targets?.length) features.push({ feature: 'elemental-burst', cost: 'action', uses: resource(actor, 'focus'), ...burst, choices: ELEMENTAL_TYPES });
  }
  if (hasMagic && actor.sheet !== undefined && levelIn(actor.sheet, 'cleric') >= 2 && resource(actor, 'channel-divinity') > 0) {
    const uses = resource(actor, 'channel-divinity');
    const sparked = here(30, (c) => c.id !== actor.id);
    if (sparked.length > 0) features.push({ feature: 'divine-spark', cost: 'action', uses, targets: sparked, maxTargets: 1, choices: ['heal', 'radiant', 'necrotic'] });
    const undead = here(30, (c) => c.creatureType === 'undead' && hostile(actor, c) && isActive(c));
    if (undead.length > 0) features.push({ feature: 'turn-undead', cost: 'action', uses, targets: undead });
    if (hasFeature(actor, 'preserve-life')) {
      const bloodied = here(30, (c) => !hostile(actor, c) && c.hp <= c.hpMax / 2);
      if (bloodied.length > 0) features.push({ feature: 'preserve-life', cost: 'action', uses, targets: bloodied });
    }
    if (hasFeature(actor, 'radiance-of-the-dawn') && foesHere(30).length > 0) features.push({ feature: 'radiance-of-the-dawn', cost: 'action', uses });
  }
  if (hasBonus && hasTrait(actor, 'adrenaline-rush') && resource(actor, 'adrenaline-rush') > 0) {
    features.push({ feature: 'adrenaline-rush', cost: 'bonus', uses: resource(actor, 'adrenaline-rush') });
  }
  if (hasAction && hasTrait(actor, 'breath-weapon') && resource(actor, 'breath-weapon') > 0) {
    features.push({
      feature: 'breath-weapon',
      cost: 'action',
      uses: resource(actor, 'breath-weapon'),
      // A 15-foot Cone or a 30-foot Line; without a battle map the creatures are named.
      ...(swept('breath-weapon', ['cone', 'line']) ?? { targets: here(30, (c) => c.id !== actor.id) }),
      choices: ['cone', 'line'],
    });
  }
  for (const once of ['draconic-flight', 'large-form', 'stonecunning'] as const) {
    const fits = once === 'draconic-flight' ? !flying(actor) : once === 'stonecunning' ? !effect(actor, 'stonecunning') : SIZES.indexOf(actor.size) < SIZES.indexOf('large');
    if (hasBonus && hasTrait(actor, once) && resource(actor, once) > 0 && fits) features.push({ feature: once, cost: 'bonus', uses: resource(actor, once) });
  }
  if (hasTrait(actor, 'healing-hands') && resource(actor, 'healing-hands') > 0 && hasMagic) {
    const hurt = here(5, (c) => !hostile(actor, c) && c.hp < c.hpMax);
    if (hurt.length > 0) features.push({ feature: 'healing-hands', cost: 'action', uses: resource(actor, 'healing-hands'), targets: hurt, maxTargets: 1 });
  }
  if (hasBonus && hasTrait(actor, 'celestial-revelation') && resource(actor, 'celestial-revelation') > 0 && !effect(actor, 'celestial-revelation')) {
    features.push({ feature: 'celestial-revelation', cost: 'bonus', uses: resource(actor, 'celestial-revelation'), choices: REVELATIONS });
  }
  if (hasBonus && hasTrait(actor, 'clouds-jaunt') && resource(actor, 'giant-ancestry') > 0) {
    features.push({ feature: 'clouds-jaunt', cost: 'bonus', uses: resource(actor, 'giant-ancestry'), ...leaps('clouds-jaunt') });
  }
  // A Persistent Rage needs no Bonus Action to go on.
  if (hasBonus && hasFeature(actor, 'rage') && (raging(actor) ? effect(actor, 'rage')!.until !== undefined : resource(actor, 'rage') > 0 && !actor.heavyArmor)) {
    // Rage of the Wilds: the animal is chosen as the Rage begins.
    const animals = hasFeature(actor, 'rage-of-the-wilds') && !raging(actor) ? { choices: RAGE_ANIMALS } : {};
    features.push({ feature: 'rage', cost: 'bonus', uses: resource(actor, 'rage'), ...animals });
  }
  if (hasBonus && effect(actor, 'rage')?.choice === 'eagle') features.push({ feature: 'rage-of-the-wilds', cost: 'bonus' });
  // Power of the Wilds: the second choice of a Rage, made once while it lasts.
  if (hasFeature(actor, 'power-of-the-wilds') && raging(actor) && effect(actor, 'rage')!.power === undefined) {
    features.push({ feature: 'power-of-the-wilds', cost: 'free', choices: RAGE_POWERS });
  }
  // Rage of the Gods: taken on the turn the Rage begins.
  if (hasFeature(actor, 'rage-of-the-gods') && turn.once.includes('rage') && resource(actor, 'rage-of-the-gods') > 0 && !effect(actor, 'rage-of-the-gods')) {
    features.push({ feature: 'rage-of-the-gods', cost: 'free', uses: resource(actor, 'rage-of-the-gods') });
  }
  if (hasBonus && hasFeature(actor, 'intimidating-presence') && (resource(actor, 'intimidating-presence') > 0 || resource(actor, 'rage') > 0) && foesHere(30).length > 0) {
    features.push({ feature: 'intimidating-presence', cost: 'bonus', uses: resource(actor, 'intimidating-presence'), targets: foesHere(30) });
  }
  if (hasBonus && hasFeature(actor, 'warrior-of-the-gods') && resource(actor, 'warrior-of-the-gods') > 0 && actor.hp < actor.hpMax) {
    const uses = resource(actor, 'warrior-of-the-gods');
    features.push({ feature: 'warrior-of-the-gods', cost: 'bonus', uses, choices: Array.from({ length: uses }, (_, index) => String(index + 1)) });
  }
  if (hasBonus && hasFeature(actor, 'zealous-presence') && (resource(actor, 'zealous-presence') > 0 || resource(actor, 'rage') > 0)) {
    features.push({ feature: 'zealous-presence', cost: 'bonus', uses: resource(actor, 'zealous-presence') });
  }
  if (hasBonus && hasFeature(actor, 'monks-focus') && resource(actor, 'focus') > 0) {
    const uses = resource(actor, 'focus');
    features.push({ feature: 'patient-defense', cost: 'bonus', uses }, { feature: 'step-of-the-wind', cost: 'bonus', uses });
  }
  if (hasBonus && hasFeature(actor, 'wholeness-of-body') && resource(actor, 'wholeness-of-body') > 0) {
    features.push({ feature: 'wholeness-of-body', cost: 'bonus', uses: resource(actor, 'wholeness-of-body') });
  }
  if (hasBonus && hasFeature(actor, 'lay-on-hands') && resource(actor, 'lay-on-hands') > 0) {
    const uses = resource(actor, 'lay-on-hands');
    const hurt = here(5, (c) => !hostile(actor, c) && c.hp < c.hpMax);
    if (hurt.length > 0) features.push({ feature: 'lay-on-hands', cost: 'bonus', uses, targets: hurt, maxTargets: 1, choices: ['heal'] });
    // 5 Hit Points of the pool take a condition off: Poisoned, and with Restoring Touch six more.
    for (const [choice, cured] of Object.entries(layOnHandsCures(actor))) {
      const suffering = uses >= 5 ? here(5, (c) => !hostile(actor, c) && cured.some((id) => has(c, id))) : [];
      if (suffering.length > 0) features.push({ feature: 'lay-on-hands', cost: 'bonus', uses, targets: suffering, maxTargets: 1, choices: [choice] });
    }
  }
  if (actor.sheet !== undefined && levelIn(actor.sheet, 'paladin') >= 3 && resource(actor, 'channel-divinity') > 0) {
    const uses = resource(actor, 'channel-divinity');
    if (hasBonus) features.push({ feature: 'divine-sense', cost: 'bonus', uses });
    if (hasFeature(actor, 'sacred-weapon') && !effect(actor, 'sacred-weapon')) features.push({ feature: 'sacred-weapon', cost: 'free', uses });
    if (hasFeature(actor, 'vow-of-enmity')) {
      const unsworn = foesHere(30).filter((id) => !enc.combatants[id]!.effects.some((e) => e.id === 'vow-of-enmity' && e.sourceId === actor.id));
      if (unsworn.length > 0) features.push({ feature: 'vow-of-enmity', cost: 'free', uses, targets: unsworn, maxTargets: 1 });
    }
    if (hasMagic && hasFeature(actor, 'natures-wrath') && foesHere(FEATURE_FEET['natures-wrath']).length > 0) features.push({ feature: 'natures-wrath', cost: 'action', uses, targets: foesHere(FEATURE_FEET['natures-wrath']) });
    if (hasMagic && hasFeature(actor, 'abjure-foes')) {
      const near = foes.filter((c) => distanceFeet(enc, actor, c) <= FEATURE_FEET['abjure-foes']).map((c) => c.id);
      if (near.length > 0) {
        features.push({ feature: 'abjure-foes', cost: 'action', uses, targets: near, maxTargets: Math.max(1, Math.floor((actor.abilities.cha - 10) / 2)) });
      }
    }
  }
  if (hasMagic && hasFeature(actor, 'tireless') && resource(actor, 'tireless') > 0) {
    features.push({ feature: 'tireless', cost: 'action', uses: resource(actor, 'tireless') });
  }
  const slotLevels = (actor.slots ?? []).flatMap((left, index) => (left > 0 ? [index + 1] : []));
  // Bard
  if (hasBonus && hasFeature(actor, 'bardic-inspiration') && resource(actor, 'bardic-inspiration') > 0) {
    const allies = others.filter((c) => !hostile(actor, c) && !effect(c, 'inspired') && distanceFeet(enc, actor, c) <= FEATURE_FEET['bardic-inspiration']).map((c) => c.id);
    if (allies.length > 0) features.push({ feature: 'bardic-inspiration', cost: 'bonus', uses: resource(actor, 'bardic-inspiration'), targets: allies, maxTargets: 1 });
  }
  if (hasBonus && hasFeature(actor, 'mantle-of-inspiration') && resource(actor, 'bardic-inspiration') > 0) {
    const allies = others.filter((c) => !hostile(actor, c) && distanceFeet(enc, actor, c) <= FEATURE_FEET['mantle-of-inspiration']).map((c) => c.id);
    if (allies.length > 0) features.push({ feature: 'mantle-of-inspiration', cost: 'bonus', uses: resource(actor, 'bardic-inspiration'), targets: allies, maxTargets: Math.max(1, mod(actor, 'cha')) });
  }
  if (turn.beguiling && hasFeature(actor, 'beguiling-magic') && resource(actor, 'beguiling-magic') + resource(actor, 'bardic-inspiration') > 0) {
    const targets = foes.filter((c) => isActive(c) && distanceFeet(enc, actor, c) <= FEATURE_FEET['beguiling-magic']).map((c) => c.id);
    if (targets.length > 0) features.push({ feature: 'beguiling-magic', cost: 'free', uses: resource(actor, 'beguiling-magic'), targets, maxTargets: 1, choices: ['charmed', 'frightened'] });
  }
  if (hasBonus && !silenced && hasFeature(actor, 'mantle-of-majesty')) {
    const known = actor.sheet?.spells.find((spell) => spell.index === 'command');
    const mechanics = SPELLS['command'];
    const ready = effect(actor, 'mantle-of-majesty') !== undefined || resource(actor, 'mantle-of-majesty') > 0 || lowestSlot(actor, 3) !== undefined;
    if (known && mechanics && ready) {
      const targets = spellTargets(enc, actor, targetSpec(actor, known, mechanics), mechanics.fits, touchReach);
      if (targets.length > 0) {
        features.push({ feature: 'mantle-of-majesty', cost: 'bonus', uses: resource(actor, 'mantle-of-majesty'), targets, maxTargets: 1, ...(spellChoices(mechanics, actor) ? { choices: spellChoices(mechanics, actor)! } : {}) });
      }
    }
  }
  if (
    hasFeature(actor, 'font-of-inspiration') && slotLevels.length > 0 &&
    resource(actor, 'bardic-inspiration') < (actor.sheet?.resourcesMax['bardic-inspiration'] ?? 0)
  ) {
    features.push({ feature: 'font-of-inspiration', cost: 'free', uses: resource(actor, 'bardic-inspiration'), choices: slotLevels.map(String) });
  }
  // Druid
  if (hasFeature(actor, 'wild-shape')) {
    const uses = resource(actor, 'wild-shape');
    const forms = uses > 0 ? (actor.forms ?? []).filter((form) => form.index !== actor.form?.index).map((form) => form.index) : [];
    const choices = [...forms, ...(effect(actor, 'wild-shape') ? ['revert'] : [])];
    if (hasBonus && choices.length > 0) features.push({ feature: 'wild-shape', cost: 'bonus', uses, choices });
    if (hasMagic && uses > 0 && !silenced && actor.familiars?.length) features.push({ feature: 'wild-companion', cost: 'action', uses, choices: actor.familiars.map((def) => def.index) });
    if (hasFeature(actor, 'wild-resurgence')) {
      const resurgence = uses > 0 ? (resource(actor, 'wild-resurgence') > 0 ? ['slot'] : []) : !turn.resurgenceUsed && slotLevels.length > 0 ? ['shape'] : [];
      if (resurgence.length > 0) features.push({ feature: 'wild-resurgence', cost: 'free', uses: resource(actor, 'wild-resurgence'), choices: resurgence });
    }
    if (hasMagic && uses > 0 && hasFeature(actor, 'lands-aid')) {
      // Aimed at a point within 60 feet: the enemies in the 10-foot Sphere are hurt, and one hurt ally in it is healed.
      const aid = swept('lands-aid');
      const worth = (c: Combatant): boolean => present(c) && (hostile(actor, c) ? isActive(c) : c.hp < c.hpMax);
      const targets = (aid?.targets ?? others.map((c) => c.id).concat(actor.id)).filter((id) => worth(enc.combatants[id]!));
      if (targets.length > 0) features.push({ feature: 'lands-aid', cost: 'action', uses, ...aid, targets });
    }
  }
  // Sorcerer
  if (
    hasBonus && hasFeature(actor, 'innate-sorcery') && !effect(actor, 'innate-sorcery') &&
    (resource(actor, 'innate-sorcery') > 0 || (hasFeature(actor, 'sorcery-incarnate') && points >= 2))
  ) {
    features.push({ feature: 'innate-sorcery', cost: 'bonus', uses: resource(actor, 'innate-sorcery') });
  }
  if (hasFeature(actor, 'font-of-magic')) {
    const slotsMax = actor.sheet?.spellcasting?.slotsMax ?? [];
    const toPoints = points < (actor.sheet?.resourcesMax['sorcery-points'] ?? 0) ? slotLevels.map((level) => `points-${level}`) : [];
    const toSlot = SLOT_COST.flatMap((cost, index) => (cost <= points && (slotsMax[index] ?? 0) > 0 ? [`slot-${index + 1}`] : []));
    if (toPoints.length > 0) features.push({ feature: 'font-of-magic', cost: 'free', uses: points, choices: toPoints });
    if (hasBonus && toSlot.length > 0) features.push({ feature: 'font-of-magic', cost: 'bonus', uses: points, choices: toSlot });
  }
  // Ranger, Sorcerer and Wizard subclasses
  if (hasFeature(actor, 'primal-companion')) {
    // The beast strikes whoever it gets to on its own movement, in its master's turn.
    const beast = beastOf(enc, actor);
    const targets = beast ? foes.filter((c) => isActive(c) && beastReaches(enc, beast, c)).map((c) => c.id) : [];
    const strikes = { feature: 'beasts-strike', targets, maxTargets: hasFeature(actor, 'bestial-fury') ? 2 : 1 } as const;
    if (targets.length > 0 && hasBonus) features.push({ ...strikes, cost: 'bonus' });
    // Or one attack of the Attack action: send choice 'attack'.
    if (targets.length > 0 && canAttack && !turn.pactOnly) features.push({ ...strikes, cost: 'action', choices: ['attack'] });
    // It walks in its master's turn as it likes: to a square it can reach.
    const squares = beast && enc.board ? walkable(enc, beast).map(([x, y]) => ({ x, y })) : [];
    if (beast && squares.length > 0) features.push({ feature: 'beast-walk', cost: 'free', targets: [beast.id], maxTargets: 1, teleport: { feet: beast.turn.movement, sight: false, only: squares } });
    if (beast && hasFeature(actor, 'exceptional-training') && beast.turn.once.includes(BIDDEN) && !beast.turn.bonusUsed) {
      const helped = beastHelps(enc, beast).map((c) => c.id);
      features.push({ feature: 'exceptional-training', cost: 'free', choices: BEAST_MOVES.filter((id) => id !== 'help' || helped.length > 0), ...(helped.length > 0 ? { targets: helped, maxTargets: 1 } : {}) });
    }
    const fallen = fallenBeast(enc, actor);
    if (fallen && hasMagic && slotLevels.length > 0) features.push({ feature: 'primal-companion', cost: 'action', targets: [fallen.id], maxTargets: 1 });
  }
  if (hasFeature(actor, 'starry-form')) {
    const form = effect(actor, 'starry-form');
    const inRange = foes.filter((c) => isActive(c) && distanceFeet(enc, actor, c) <= FEATURE_FEET['starry-form'] && clearTo(enc, actor, c)).map((c) => c.id);
    // Taking the form: the Archer shoots at once if a target is sent with it.
    if (!form && hasBonus && resource(actor, 'wild-shape') > 0) {
      features.push({ feature: 'starry-form', cost: 'bonus', uses: resource(actor, 'wild-shape'), choices: CONSTELLATIONS, ...(inRange.length > 0 ? { targets: inRange, maxTargets: 1 } : {}) });
    }
    if (form?.choice === 'archer' && hasBonus && inRange.length > 0) features.push({ feature: 'starry-form', cost: 'bonus', targets: inRange, maxTargets: 1 });
    // Another constellation: for nothing from level 10 on, and before that by taking the form on anew.
    if (form && !hasFeature(actor, 'twinkling-constellations') && hasBonus && resource(actor, 'wild-shape') > 0) {
      features.push({ feature: 'starry-form', cost: 'bonus', uses: resource(actor, 'wild-shape'), choices: CONSTELLATIONS.filter((id) => id !== form.choice), ...(form.choice !== 'archer' && inRange.length > 0 ? { targets: inRange, maxTargets: 1 } : {}) });
    }
    if (form && hasFeature(actor, 'twinkling-constellations') && !turn.once.includes('constellation')) {
      features.push({ feature: 'starry-form', cost: 'free', choices: CONSTELLATIONS.filter((id) => id !== form.choice) });
    }
  }
  if (hasFeature(actor, 'hand-of-healing')) {
    const hurt = [actor, ...others].filter((c) => !hostile(actor, c) && !c.dead && (c.hp < c.hpMax || (hasFeature(actor, 'physicians-touch') && MENDED.some((id) => has(c, id)))) && within(enc, c, actor, FEATURE_FEET['hand-of-healing'])).map((c) => c.id);
    if (hurt.length > 0 && hasMagic && resource(actor, 'focus') > 0) features.push({ feature: 'hand-of-healing', cost: 'action', uses: resource(actor, 'focus'), targets: hurt, maxTargets: 1 });
    // In place of a strike of Flurry of Blows, under way or begun with this: send choice 'flurry'.
    const spare = resource(actor, 'flurry-of-healing-and-harm') > 0 || !turn.once.includes('healing-flurry');
    const begins = turn.flurryLeft < 1;
    if (hurt.length > 0 && spare && (!begins || (hasBonus && hasFeature(actor, 'monks-focus') && resource(actor, 'focus') > 0))) {
      features.push({ feature: 'hand-of-healing', cost: begins ? 'bonus' : 'free', targets: hurt, maxTargets: 1, choices: ['flurry'] });
    }
  }
  if (hasBonus && hasFeature(actor, 'soul-blades') && resource(actor, 'psionic-dice') > 0) {
    if (enc.board) features.push({ feature: 'psychic-teleportation', cost: 'bonus', uses: resource(actor, 'psionic-dice'), ...leaps('psychic-teleportation') });
  }
  // Nature's Veil: Invisible until the end of the Ranger's next turn.
  if (hasBonus && hasFeature(actor, 'natures-veil') && resource(actor, 'natures-veil') > 0 && !has(actor, 'invisible')) {
    features.push({ feature: 'natures-veil', cost: 'bonus', uses: resource(actor, 'natures-veil') });
  }
  // Nature's Sanctuary: a Magic action and a use of Wild Shape set the Cube down; a Bonus Action moves it.
  if (hasFeature(actor, 'natures-sanctuary') && enc.board) {
    const standing = effect(actor, 'natures-sanctuary') !== undefined;
    if (standing ? hasBonus : hasMagic && resource(actor, 'wild-shape') > 0) {
      features.push({ feature: 'natures-sanctuary', cost: standing ? 'bonus' : 'action', uses: resource(actor, 'wild-shape'), teleport: sanctuaryLeap(actor) });
    }
  }
  // Unbreakable Majesty: for a minute, whoever hits the Bard first on a turn saves or misses.
  if (hasBonus && hasFeature(actor, 'unbreakable-majesty') && resource(actor, 'unbreakable-majesty') > 0 && !effect(actor, 'unbreakable-majesty')) {
    features.push({ feature: 'unbreakable-majesty', cost: 'bonus', uses: resource(actor, 'unbreakable-majesty') });
  }
  // Dragon Wings and Trance of Order: once a day each, or for Sorcery Points.
  for (const [feature, price] of [['dragon-wings', 3], ['trance-of-order', 5]] as const) {
    if (hasBonus && hasFeature(actor, feature) && !effect(actor, feature) && (resource(actor, feature) > 0 || resource(actor, 'sorcery-points') >= price)) {
      features.push({ feature, cost: 'bonus', uses: resource(actor, feature) });
    }
  }
  // Shadow Walk: out of the dark and into it, 120 feet away at most.
  if (hasBonus && hasFeature(actor, 'shadow-walk') && inShadow(enc, actor)) {
    const leap = leaps('shadow-walk').teleport;
    if (leap) features.push({ feature: 'shadow-walk', cost: 'bonus', teleport: leap });
  }
  // Hurl Through Hell: called on before the attack whose hit is to carry it; a Pact Magic slot buys a spent use back.
  if (hasFeature(actor, 'hurl-through-hell') && !turn.once.includes('hurl-through-hell') && !turn.once.includes(HURLED) && (resource(actor, 'hurl-through-hell') > 0 || pactSlot(actor) !== undefined)) {
    features.push({ feature: 'hurl-through-hell', cost: 'free', uses: resource(actor, 'hurl-through-hell') });
  }
  // Psychic Veil: a Magic action for the Invisible condition, once a day or for a Psionic Energy Die.
  if (hasMagic && hasFeature(actor, 'psychic-veil') && !has(actor, 'invisible') && (resource(actor, 'psychic-veil') > 0 || resource(actor, 'psionic-dice') > 0)) {
    features.push({ feature: 'psychic-veil', cost: 'action', uses: resource(actor, 'psychic-veil') });
  }
  if (hasBonus && hasFeature(actor, 'invoke-duplicity') && enc.board) {
    const running = effect(actor, 'invoke-duplicity');
    const uses = resource(actor, 'channel-divinity');
    if (running || uses > 0) {
      // The illusion appears on a square within 30 feet of the Cleric, and later moves up to 30 feet from where it stands.
      const teleport: Leap = { ...LEAPS.near, ...(running?.at ? { from: running.at } : {}) };
      features.push({ feature: 'invoke-duplicity', cost: 'bonus', uses, teleport });
      // Trickster's Transposition: choice 'swap' sends the Cleric there and leaves the illusion where the Cleric stood.
      if (hasFeature(actor, 'tricksters-transposition')) features.push({ feature: 'invoke-duplicity', cost: 'bonus', uses, teleport, choices: ['swap'] });
    }
  }
  if (hasBonus && hasFeature(actor, 'beasts-of-ill-omen') && points >= ILL_OMEN_COST) {
    const targets = foes.filter((c) => isActive(c) && distanceFeet(enc, actor, c) <= FEATURE_FEET['beasts-of-ill-omen'] && !c.effects.some((e) => e.id === 'ill-omen' && e.sourceId === actor.id)).map((c) => c.id);
    if (targets.length > 0) features.push({ feature: 'beasts-of-ill-omen', cost: 'bonus', uses: points, targets, maxTargets: 1 });
  }
  if (hasBonus && hasFeature(actor, 'healing-light') && resource(actor, 'healing-light') > 0) {
    const most = Math.min(resource(actor, 'healing-light'), Math.max(1, mod(actor, 'cha')));
    const hurt = [actor, ...others].filter((c) => !hostile(actor, c) && !c.dead && c.hp < c.hpMax && distanceFeet(enc, actor, c) <= FEATURE_FEET['healing-light']).map((c) => c.id);
    if (hurt.length > 0) features.push({ feature: 'healing-light', cost: 'bonus', uses: resource(actor, 'healing-light'), targets: hurt, maxTargets: 1, choices: Array.from({ length: most }, (_, index) => String(index + 1)) });
  }
  if (hasFeature(actor, 'illusory-self') && resource(actor, 'illusory-self') < 1) {
    const levels = (actor.slots ?? []).flatMap((left, index) => (left > 0 && index >= 1 ? [String(index + 1)] : []));
    if (levels.length > 0) features.push({ feature: 'illusory-self', cost: 'free', uses: 0, choices: levels });
  }
  if (hasFeature(actor, 'tides-of-chaos') && resource(actor, 'tides-of-chaos') > 0) features.push({ feature: 'tides-of-chaos', cost: 'free', uses: 1 });
  // Lucky: a Luck Point for Advantage on the next d20.
  if (hasFeat(actor, 'lucky') && resource(actor, 'luck-points') > 0 && !effect(actor, 'lucky')) features.push({ feature: 'lucky', cost: 'free', uses: resource(actor, 'luck-points') });
  // Epic Boons: Blink Steps after the Attack action or a spell's action, Merge with Shadows in Dim Light or Darkness, the d10s of Recover Vitality.
  if (enc.board && hasFeat(actor, 'boon-of-dimensional-travel') && turn.once.includes(BLINK_OWED)) features.push({ feature: 'blink-steps', cost: 'free', ...leaps('blink-steps') });
  if (hasBonus && hasFeat(actor, 'boon-of-the-night-spirit') && !effect(actor, 'merge-with-shadows') && inShadow(enc, actor)) features.push({ feature: 'merge-with-shadows', cost: 'bonus' });
  if (hasBonus && hasFeat(actor, 'boon-of-recovery') && resource(actor, 'recover-vitality') > 0 && actor.hp < actor.hpMax) {
    const left = resource(actor, 'recover-vitality');
    features.push({ feature: 'recover-vitality', cost: 'bonus', uses: left, choices: Array.from({ length: left }, (_, index) => String(index + 1)) });
  }
  // Healer, Battle Medic: a wounded friend next to the character spends a Hit Point Die.
  if (hasAction && hasFeat(actor, 'healer') && actor.gear?.includes('healers-kit')) {
    const tended = [actor, ...others].filter((c) => !hostile(actor, c) && within(enc, c, actor, FEATURE_FEET['battle-medic']) && c.hp < c.hpMax && c.sheet !== undefined && (c.hitDice ?? 0) > 0).map((c) => c.id);
    if (tended.length > 0) features.push({ feature: 'battle-medic', cost: 'action', targets: tended, maxTargets: 1 });
  }
  // Telekinetic: enemies within 30 feet can be drawn in or thrown back; a friend in melee can be pulled out of it.
  if (hasBonus && hasFeat(actor, 'telekinetic')) {
    const near = others.filter((c) => within(enc, c, actor, FEATURE_FEET['telekinetic-shove']));
    const shoved = near.filter((c) => hostile(actor, c)).map((c) => c.id);
    const freed = near.filter((c) => !hostile(actor, c) && inMelee(enc, c)).map((c) => c.id);
    if (shoved.length > 0) features.push({ feature: 'telekinetic-shove', cost: 'bonus', targets: shoved, maxTargets: 1, choices: ['toward', 'away'] });
    if (freed.length > 0) features.push({ feature: 'telekinetic-shove', cost: 'bonus', targets: freed, maxTargets: 1, choices: ['away'] });
  }
  if (hasBonus && hasFeature(actor, 'arcane-ward') && resource(actor, 'arcane-ward') < (actor.sheet?.resourcesMax['arcane-ward'] ?? 0)) {
    const levels = (actor.slots ?? []).flatMap((left, index) => (left > 0 ? [String(index + 1)] : []));
    if (levels.length > 0) features.push({ feature: 'arcane-ward', cost: 'bonus', uses: resource(actor, 'arcane-ward'), choices: levels });
  }
  // Oath of Glory.
  const friendsWithin = (feet: number): string[] => [actor, ...others].filter((c) => !hostile(actor, c) && !c.dead && within(enc, c, actor, feet)).map((c) => c.id);
  if (hasFeature(actor, 'inspiring-smite') && turn.once.includes('divine-smite') && resource(actor, 'channel-divinity') > 0) {
    features.push({ feature: 'inspiring-smite', cost: 'free', uses: resource(actor, 'channel-divinity'), targets: friendsWithin(30), maxTargets: friendsWithin(30).length });
  }
  if (hasBonus && hasFeature(actor, 'peerless-athlete') && !effect(actor, 'peerless-athlete') && resource(actor, 'channel-divinity') > 0) {
    features.push({ feature: 'peerless-athlete', cost: 'bonus', uses: resource(actor, 'channel-divinity') });
  }
  if (hasBonus && hasFeature(actor, 'living-legend') && !effect(actor, 'living-legend') && (resource(actor, 'living-legend') > 0 || (actor.slots?.[4] ?? 0) > 0)) {
    features.push({ feature: 'living-legend', cost: 'bonus', uses: resource(actor, 'living-legend') });
  }
  // Psi Warrior: what a spent use costs is a Psionic Energy Die.
  const psiDice = resource(actor, 'psionic-dice');
  if (psiWarrior(actor)) {
    const moved = others.filter((c) => !hostile(actor, c) && isActive(c) && within(enc, c, actor, 30) && sees(enc, actor, c)).map((c) => c.id);
    if (hasMagic && enc.board && moved.length > 0 && (resource(actor, 'telekinetic-movement') > 0 || psiDice > 0)) {
      features.push({ feature: 'telekinetic-movement', cost: 'action', uses: resource(actor, 'telekinetic-movement'), targets: moved, maxTargets: 1, ...leaps('telekinetic-movement') });
    }
    if (hasBonus && hasFeature(actor, 'telekinetic-adept') && !effect(actor, 'psi-leap') && (resource(actor, 'psi-powered-leap') > 0 || psiDice > 0)) {
      features.push({ feature: 'psi-powered-leap', cost: 'bonus', uses: resource(actor, 'psi-powered-leap') });
    }
    if (hasBonus && hasFeature(actor, 'bulwark-of-force') && (resource(actor, 'bulwark-of-force') > 0 || psiDice > 0)) {
      features.push({ feature: 'bulwark-of-force', cost: 'bonus', uses: resource(actor, 'bulwark-of-force'), targets: friendsWithin(30), maxTargets: Math.max(1, mod(actor, 'int')) });
    }
  }
  // Aberrant Sorcery.
  if (hasBonus && hasFeature(actor, 'revelation-in-flesh') && points > 0) {
    features.push({ feature: 'revelation-in-flesh', cost: 'bonus', uses: points, choices: [...FLESH_REVELATIONS] });
  }
  if (hasMagic && hasFeature(actor, 'warping-implosion') && (resource(actor, 'warping-implosion') > 0 || points >= 5)) {
    features.push({ feature: 'warping-implosion', cost: 'action', uses: resource(actor, 'warping-implosion'), ...leaps('warping-implosion') });
  }
  // Path of the World Tree: the step is part of entering the Rage on the turn it began, and a Bonus Action after that.
  if (enc.board && hasFeature(actor, 'travel-along-the-tree') && effect(actor, 'rage')) {
    const entering = turn.once.includes('rage') && !turn.once.includes('tree-step');
    if (entering || hasBonus) {
      const cost = entering ? ('free' as const) : ('bonus' as const);
      features.push({ feature: 'travel-along-the-tree', cost, ...leaps('travel-along-the-tree') });
      if (!effect(actor, 'tree-travel')) {
        const guests = others.filter((c) => !hostile(actor, c) && isActive(c) && within(enc, c, actor, 10)).map((c) => c.id);
        features.push({ feature: 'travel-along-the-tree', cost, choices: ['far'], ...leapOf(featureLeap(actor, 'travel-along-the-tree', 'far')), ...(guests.length > 0 ? { targets: guests, maxTargets: 6 } : {}) });
      }
    }
  }
  if (hasFeature(actor, 'portent') && (actor.portent?.length ?? 0) > 0 && !turn.once.includes('portent')) {
    // Any creature's next d20: the Diviner's own, a friend's or an enemy's. The choice is the foretelling roll.
    features.push({ feature: 'portent', cost: 'free', uses: actor.portent!.length, targets: [actor.id, ...others.filter(isActive).map((c) => c.id)], maxTargets: 1, choices: [...new Set(actor.portent)].map(String) });
  }
  if (hasMagic && effect(actor, 'dragons-breath')) {
    const breath = swept('dragons-breath');
    const caught = breath?.targets ?? here(15, (c) => hostile(actor, c));
    if (caught.length > 0) features.push({ feature: 'dragons-breath', cost: 'action', ...(breath ?? { targets: caught, maxTargets: 2 }) });
  }
  if (hasBonus && effect(actor, 'spiritual-weapon')) {
    features.push({
      feature: 'spiritual-weapon',
      cost: 'bonus',
      targets: foes.filter((c) => distanceFeet(enc, actor, c) <= FEATURE_FEET['spiritual-weapon']).map((c) => c.id),
      maxTargets: 1,
    });
  }

  const slips = escapesOf(actor).filter((from) => slipsOut(actor, from));
  const escapes = escapesOf(actor).filter((from) => hasAction || slips.includes(from));
  const help = hasAction ? helpTargets(enc, actor) : [];
  const held = hasAction ? readyOptions(enc, actor).filter((option) => option.kind === 'attack' || (hasMagic && !(cantripsOnly && option.level > 0))) : [];
  /** What an attack costs when the place that offers it did not say. */
  const attackCost = (attack: Omit<AttackOption, 'cost'>): AttackCost =>
    attack.horde || attack.sudden || (attack.bonus && turn.flurryLeft > 0) ? 'free' : attack.bonus || attack.hew || attack.pole || attack.telekinetic ? 'bonus' : turn.attacksLeft > 0 && !attack.haste ? 'attack' : 'action';
  // Items: what is in the pack, can be paid for now, and has someone to use it on.
  const pays: Record<ItemCost, boolean> = { action: hasAction, bonus: hasBonus, attack: canAttack && !turn.pactOnly };
  const items: ItemOption[] = actor.form
    ? []
    : Object.entries(actor.items ?? {}).flatMap(([item, count]): ItemOption[] => {
        const use = itemUse(item);
        if (!use || count < 1 || !pays[use.cost]) return [];
        const targets = itemTargets(enc, actor, item)?.map((c) => c.id);
        if (targets ? targets.length === 0 : !itemFits(actor, item)) return [];
        const rolls = itemRolls(actor, item);
        const range = use.aim === 'throw' ? use.feet : targets ? 5 : undefined;
        return [{ item, name: use.name, count, cost: use.cost, ...(targets ? { targets, maxTargets: 1 as const } : {}), ...(range ? { range } : {}), ...(rolls ? { rolls } : {}) }];
      });
  // The light in the pack, to light or to put out.
  if (actor.lamp && lampAtHand(enc, actor) && pays[LAMP_COST]) items.push({ item: actor.lamp.item, name: actor.lamp.name, count: 1, cost: LAMP_COST, lit: litLamp(enc, actor) !== undefined });
  const powers = powerOptions(enc, actor, pays);
  const specials = specialOptions(enc, actor, pays);
  // A monster's own spells, for whoever plays it: no slots, the level and the daily uses of its stat block.
  for (const entry of actor.spellcasting?.spells ?? []) {
    const { spell: known, level } = entry;
    const mechanics = SPELLS[known.index];
    if (entry.time === 'reaction' || entry.time === 'legendary' || !mechanics || mechanics.onHit || mechanics.weapon || castingBlocked(enc, actor, known)) continue;
    const again = mechanics.again !== undefined && effect(actor, mechanics.again) !== undefined;
    const time = again ? (mechanics.againTime ?? mechanics.time) : (entry.time ?? mechanics.time);
    if (time !== 'action' && time !== 'bonus') continue;
    if ((!again && !innateReady(actor, entry)) || (again && mechanics.later && turn.begun?.includes(known.index)) || !pays[time] || full(known.index, mechanics)) continue;
    const spec = targetSpec(actor, known, mechanics, { again });
    // Its darts and rays are those of the level the stat block casts it at.
    const target: SpellTarget = spec.type === 'creatures' ? { ...spec, count: spec.count + (spec.perSlot ?? 0) * (level - known.level) } : spec;
    const targets = spellTargets(enc, actor, target, again && mechanics.againFits ? (c) => mechanics.againFits!(c, actor, enc) : mechanics.fits, touchReach, areas);
    const left = entry.perDay === undefined ? undefined : resource(actor, innateKey(entry));
    spells.push({
      spell: known.index,
      name: known.name,
      level,
      time,
      slotLevels: [],
      free: false,
      innate: left === undefined ? {} : { left },
      ...(again ? { again: true } : {}),
      narrative: false,
      concentration: known.concentration,
      target,
      ...choicesOf(mechanics, actor, targets.map((id) => enc.combatants[id]!)),
      targets,
      ...areaOf(enc, target),
      ...spellSights(enc, actor, known, target, targets, (c) => stepUpCost(c) > 0),
      ...placing(mechanics),
      ...reachOf(target),
      ...(again ? {} : spellRolls(actor, { ...known, level }, [0])),
    });
  }
  // A monster's Multiattack takes the action whole, at one of those an attack of its reaches.
  const multi = !actor.sheet && actor.multiattack?.length && hasAction ? [...new Set(attacks.flatMap((attack) => attack.targets.map((target) => target.id)))] : [];
  const storing = actor.form || turn.slotSpent || cantripsOnly ? [] : storeOptions(enc, actor, (known) => { const time = SPELLS[known.index]?.time ?? known.castingTime; return time === 'bonus' ? hasBonus : time === 'action' && hasMagic; });

  const barred = castingBlocked(enc, actor)?.code as Withheld['casting'];
  const unpaid = barred ? [] : (actor.sheet?.spells ?? []).flatMap((known) => {
    const time = SPELLS[known.index]?.time ?? known.castingTime;
    return known.components && !known.ritualOnly && (time === 'action' || time === 'bonus') && castingBlocked(enc, actor, known)?.code === 'no-components' ? [{ spell: known.index, name: known.name, level: known.level, time, gp: known.components.gp }] : [];
  });
  const waiting = barred || !actor.kit ? [] : (actor.sheet?.spells ?? []).flatMap((known) => {
    const time = SPELLS[known.index]?.time ?? known.castingTime;
    // A spell at work goes on without its components.
    const again = SPELLS[known.index]?.again;
    if (known.ritualOnly || (time !== 'action' && time !== 'bonus') || (again !== undefined && effect(actor, again))) return [];
    const short = lackingSpell(enc, actor, known);
    return short ? [{ ...short, time }] : [];
  });
  const withheld: Withheld = {
    ...(waiting.length > 0 ? { lacking: waiting } : {}),
    ...(unpaid.length > 0 ? { unpaid } : {}),
    ...(cantripsOnly ? { slots: 'quickened' as const } : turn.slotSpent && actor.slots?.some((left) => left > 0) ? { slots: 'spent' as const } : {}),
    ...(hasAction && !hasMagic ? { magic: 'surge' as const } : {}),
    ...(barred && actor.sheet?.spells.length ? { casting: barred } : {}),
    ...(hasAction && !canHide ? { hide: beset ? ('near' as const) : enc.noHiding ? ('barred' as const) : ('seen' as const) } : {}),
    ...(hasAction && help.length === 0 ? { help: 'nobody' as const } : {}),
    ...(hasAction && sought(enc, actor).length === 0 ? { search: 'nobody' as const } : {}),
  };

  const hands = handsView(enc, actor);

  return {
    combatantId,
    ...(hands ? { hands } : {}),
    canAct: true,
    actions: turn.actions,
    bonusAction: hasBonus,
    reaction: !actor.reactionUsed,
    movement: legs.turn.movement,
    movementMax: legs.turn.movement + (legs.turn.walked ?? 0),
    attacksLeft: turn.attacksLeft,
    hasteAction: turn.hasteAction,
    standardActions,
    canEscape: escapes.length > 0,
    ...(escapes.length > 0 ? { escapes } : {}),
    ...(slips.length > 0 ? { slips } : {}),
    ...(help.length > 0 ? { help } : {}),
    ...(held.length > 0 ? { ready: held } : {}),
    ...(mounts.length > 0 ? { mounts } : {}),
    ...(actor.concentration ? { drops: actor.concentration } : {}),
    ...(legs !== actor ? { riding: { on: legs.id, actions: legs.turn.actions > 0 && !isIncapacitated(legs) ? [...MOUNT_ACTIONS] : [], dismount: halfLeft } } : {}),
    ...(cunning ? { cunning } : {}),
    ...(actor.sheet?.metamagic.length
      ? { metamagic: { points, costs: Object.fromEntries(actor.sheet.metamagic.map((id) => [id, METAMAGIC[id]])), limit: metamagicLimit(actor), transmute: TRANSMUTED_TYPES, ...(metamagicCost(enc, actor, actor.sheet.metamagic).waived ? { free: true as const } : {}) } }
      : {}),
    ...(hasFeature(actor, 'tamed-surge') && resource(actor, 'tamed-surge') > 0 ? { surges: TAMED_SURGES } : {}),
    ...(Object.keys(withheld).length > 0 ? { withheld } : {}),
    canStand: prone && halfLeft,
    ...(onBoard ? { steps: canMove ? walkable(enc, actor) : [] } : {}),
    ...(risks.length > 0 ? { risks } : {}),
    attacks: attacks.map((attack) => ({ ...attack, cost: attack.cost ?? attackCost(attack) })),
    spells: inSight(spells),
    ...(inSight(itemSpells).length > 0 ? { itemSpells: inSight(itemSpells) } : {}),
    ...(powers.length > 0 ? { powers } : {}),
    ...(specials.length > 0 ? { specials: specials.map((option) => (option.teleport ? { ...option, teleport: aroundWalls(enc, actor, option.teleport) } : option)) } : {}),
    ...(multi.length > 0 ? { multiattack: multi, multiattacks: actor.multiattack!.reduce((sum, entry) => sum + entry.count, 0) } : {}),
    ...(storing.length > 0 ? { storing } : {}),
    // A feature that picks its targets by a plain distance says how far it reaches.
    features: inSight(features).flatMap((option) => {
      const seen = option.targets?.filter((id) => inSightOfFeature(enc, actor, option.feature, enc.combatants[id]!));
      if (seen === undefined || seen.length === option.targets!.length) return [option];
      return seen.length > 0 ? [{ ...option, targets: seen }] : [];
    }).map((option) => {
      const range = (FEATURE_FEET as Partial<Record<FeatureCommand, number>>)[option.feature];
      const known = { ...option, ...grown(actor, GROWN_BY[option.feature]) };
      return range !== undefined && option.targets ? { ...known, range } : known;
    }),
    items,
  };
}
