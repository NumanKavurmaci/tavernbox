import { hitDiceOf, levelIn } from '../class-parts.ts';
import type { Ability } from '../abilities.ts';
import { IMPROVISED, OVERCHANNEL_USES, PSYCHIC_BLADE, PSYCHIC_BLADE_OFFHAND, SHILLELAGH_WEAPONS, UNARMED, isMonkWeapon, type GearSpell, type KnownSpell, type WeaponAttack } from '../character.ts';
import { SHOT_WITH, chargesOf, coins, isGearCharge, type MagicAmmo } from '../gear.ts';
import { CONSTELLATIONS, MANEUVERS, METAMAGIC, SLOT_COST, TRANSMUTED_TYPES, type FeatureId, type ManeuverId, type MetamagicId } from '../classes.ts';
import { SIZES, costFor, weaponKind, type ConditionId, type DamageType, type LegendaryAction, type MonsterAction, type MonsterAttack, type RangeBand, type Size, type WeaponDef, type WeaponRider } from '../content.ts';
import type { Decisions } from '../decisions.ts';
import { parseDice } from '../dice.ts';
import { title } from '../names.ts';
import { REVELATIONS, findLineage } from '../origins.ts';
import type { Rng } from '../rng.ts';
import {
  Halted,
  ATTUNED_REACH,
  freeCastLeft,
  freePool,
  PSIONIC_FEET,
  psiWarrior,
  revealed,
  rootWeapon,
  rootedReach,
  settleTwists,
  circled,
  endDuels,
  inSpellAura,
  vitalize,
  StepUp,
  addCondition,
  addEffect,
  all,
  ammoLeft,
  magicShots,
  applyDamage,
  armorClassOf,
  bestType,
  betterType,
  bonusActions,
  breakConcentration,
  burst,
  canReactNow,
  carries,
  suffocate,
  castingBlocked,
  closeIn,
  comeInReach,
  countered,
  evades,
  d20,
  deathSaveAdds,
  effect,
  effectiveSpeed,
  flee,
  forOneMinute,
  get,
  grantTempHp,
  grappledBy,
  has,
  hasFeature,
  hasInvocation,
  hasTrait,
  heal,
  hitRiders,
  HURLED,
  HURLING,
  whileCasting,
  rollHealing,
  exile,
  hostile,
  isActive,
  jolt,
  letGo,
  unveil,
  isIncapacitated,
  kill,
  mendWorst,
  resumeTime,
  forTenMinutes,
  touchesOthers,
  wearWalls,
  unseat,
  knowsManeuver,
  limitTo,
  loads,
  lowestSlot,
  mod,
  nullify,
  monkDc,
  profileOf,
  pruneGrapples,
  raging,
  removeConditions,
  removeEffects,
  oncePerTurn,
  resource,
  reveal,
  unhide,
  ready,
  reloading,
  rollAttack,
  checkRoll,
  rollCheck,
  rollDamage,
  rollSave,
  rollSuperiority,
  shove,
  draw,
  fall,
  bonusAgainst,
  sizeRank,
  shoot,
  shotInAction,
  spellSaveDc,
  oneThing,
  brutalStrikes,
  spendCharges,
  spendResource,
  superiority,
  spendSuperiority,
  startConcentration,
  attacksSwapped,
  auraFeet,
  brutalDice,
  dispel,
  metamagicCost,
  waive,
  CORONA_LIGHT,
  inHostileAura,
  markDice,
  flurryCost,
  revive,
  takeForm,
  threats,
  tickExpiries,
  strongForm,
  unarmored,
  untilEndOfNextTurn,
  untilEndOfTurn,
  untilStartOfNextTurn,
  endOn,
  mendWard,
  spellBreaker,
  type AttackOutcome,
  type Ctx,
  ridersOf,
  weaponCharges,
  secondBlade,
  autoOn,
  isAsked,
  wants,
  hasFeat,
  hasStyle,
  isPolearm,
  weaponDamageBonus,
  offhandFits,
  offhandKeepsModifier,
  innateSpell,
  itemLevels,
  spendInnate,
  LEGENDARY_ACTIONS,
  spendFeet,
  turnedAway,
  shielded,
  leaveSanctuary,
  strainBonds,
  stepUp,
  boardWalk,
  steady,
  playersRoll,
  testOf,
  foeOf,
  isSorcery,
  mayHarm,
  present,
  spellNumbers,
  GUST_FEET,
  swallowOf,
  freeThralls,
  bestowed,
  WISH,
  WISH_SLOT,
  wishPrayed,
  wishReady,
  runningBonus, classSaveDc, levelAs, pactLeft, pactSlot, spellOf,
} from './core.ts';
import { READ_SCROLL } from '../scrolls.ts';
import { modsOf } from './bonuses.ts';
import { useUp } from './casting-kit.ts';
import { bothHands, endHands, handsFor, inHand, noHandToSpare, settleHands, wield } from './hands.ts';
import { traitOf } from '../modifiers.ts';
import { itemUse, type ItemCost, type UsableItem } from '../items.ts';
import { LAMP_COST, lampAtHand, applyItem, itemFits, itemTargets, keepSpell, toggleLamp, powersOf, storesInReach, takeScroll, takeStored, usePower, type StoreInReach } from './items.ts';
import { CELL_FEET, type Cell, type Step } from './grid.ts';
import { squareOf, type Leap } from './areas.ts';
import {
  adjacent,
  REACH,
  clearEngagements,
  clearTo,
  closeCost,
  closeCosts,
  reachOf,
  areaCells,
  comers,
  coverFrom,
  coverOf,
  distanceFeet,
  footCost,
  engagePair,
  inEmanation,
  inHazard,
  inMelee,
  inReach,
  canLandOn,
  leavers,
  neighbours,
  placeOf,
  put,
  rangeFeet,
  ANY_WAY,
  landingBeside,
  routeBeside,
  routeFleeing,
  routeTo,
  routeToward,
  elsewhere,
  flying,
  settle,
  squareBeside,
  swapPlaces,
  untangle,
  weaponReach,
  within,
  acts,
  ANTIMAGIC_FEET,
  DUEL_FEET,
  SHELL_FEET,
  keptOut,
  sameSquare,
  legsOf,
  riderOf,
  seat,
  swallowedBy,
  arrive,
  blockAround,
} from './space.ts';
import { MOUNT_ACTIONS, companionOf, followersOf, keep, mountsFor, summon } from './summons.ts';
import { HIDE_DC, PASS_WITHOUT_TRACE, canHideAt, dimTo, inShadow, inSightOfFeature, isHidden, noticedBy, sees, sought, stealthOf, veiledSteps } from './sight.ts';
import {
  JOINING_METAMAGIC,
  METAMAGIC_ON_USE,
  SPELLS,
  storable,
  metamagicFits,
  metamagicLimit,
  resolveTargets,
  spiritualWeaponAttack,
  resolveArea,
  sparedTargets,
  spellChoices,
  targetSpec,
  teleport,
  LEAPS,
  type AreaSpec,
  prismaticLayers,
  stormOfVengeance,
  type CastContext,
  type SpellMechanics,
  type SpellMeta,
  runningBestowed,
} from './spells/index.ts';
import {
  applyMonsterEffects,
  findSpecial,
  leapSpot,
  legendarySpecial,
  reflected,
  runSpecial,
  monsterTurnEnd,
  monsterTurnStart,
  presences,
  pursuits,
  flingSpot,
  gulpOf,
  whirlAway,
  planCast,
  useSpecial,
  settleDeaths,
  specialReady,
  specialTargets,
  spellPlan,
  strikeDamage,
  heave,
} from './monsters.ts';
import { TAMED_SURGES, wildMagicSurge, type WildSurge } from './wild-magic.ts';
import {
  INCAPACITATING,
  ELEMENTAL_TYPES,
  ESCAPES,
  RuleError,
  type ConditionState,
  type EffectState,
  type Escape,
  type HelpKind,
  type BrutalStrike,
  type ElementalMove,
  FLESH_REVELATIONS,
  type PsionicStrike,
  type BatteringRoot,
  RAGE_ANIMALS,
  RAGE_POWERS,
  CUNNING_COSTS,
  type Aim,
  type CombatCommand,
  type FeatureCommand,
  type DreadfulStrike,
  type CombatEvent,
  type Combatant,
  type CommandResult,
  type CunningStrike,
  type DamagePart,
  type EffectId,
  type Encounter,
  type Hazard,
  type LastingArea,
  type OnHitSpell,
  type OpenHandTechnique,
  type ShieldBash,
  type Allegiance,
  type Side,
  type StandardAction,
  type TacticalMastery,
  type TurnState,
  type TurnUses,
  type UnarmedMode,
  currentId,
  type Expiry,
} from './types.ts';

/**
 * Turns, the action economy and every command a combatant can give. The one
 * entry point is `applyCommand`: it returns a new encounter and the events
 * that happened, or throws a RuleError and changes nothing.
 */

const largeOrSmaller = (c: Combatant): boolean => sizeRank(c.size) <= sizeRank('large');

/** Getting up from Prone takes half the creature's Speed. */
const standCost = (c: Combatant): number => Math.ceil(effectiveSpeed(c) / 2);

function standUp(ctx: Ctx, c: Combatant): void {
  spendFeet(c, standCost(c));
  removeConditions(ctx, c, (s) => s.id === 'prone');
  ctx.events.push({ type: 'action', combatantId: c.id, action: 'stand', bonus: false });
}

/**
 * Gives a creature its turn inside another's: a Ranger's beast in its
 * master's, a mount in its rider's. Once only until its own place in the
 * order has come: getting off a mount and on again gives it no second turn.
 * A mount that lies Prone gets up for its rider.
 */
function lend(ctx: Ctx, c: Combatant): void {
  if (c.turn.shared) return;
  c.turn = { ...freshTurn(c), shared: true };
  if (riderOf(ctx.enc, c) && has(c, 'prone') && effectiveSpeed(c) > 0) standUp(ctx, c);
}

export function freshTurn(c: Combatant): TurnState {
  return {
    actions: 1,
    attacksLeft: 0,
    actionTaken: false,
    bonusUsed: false,
    movement: effectiveSpeed(c),
    moved: false,
    lightExtraUsed: false,
    nickUsed: false,
    cleaveUsed: false,
    sneakAttackUsed: false,
    savageAttackerUsed: false,
    divineStrikeUsed: false,
    grabUsed: false,
    hasteAction: effect(c, 'haste') !== undefined,
    areaHit: false,
    slotSpent: false,
    actionSurged: false,
    attacked: [],
    brutalUsed: false,
    frenzyUsed: false,
    stunUsed: false,
    flurryLeft: 0,
    colossusUsed: false,
    hordeUsed: false,
    superiorPreyUsed: false,
    once: [],
  };
}

/* ------------------------------ action economy ------------------------------ */

const sumOf = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

/** Dash and Disengage in one: Step of the Wind, and the eagle of Rage of the Wilds. */
function dashAway(ctx: Ctx, actor: Combatant): void {
  addEffect(ctx, actor, { id: 'disengage', sourceId: actor.id, until: untilEndOfTurn(actor) });
  actor.turn.movement += effectiveSpeed(actor);
}

const inCombat = (ctx: Ctx): boolean => ctx.enc.mode === 'combat';

/** Why a Magic action is not to be had although an action is: the one that is left came from Action Surge. */
export const surgeOnly = (actor: Combatant): boolean => actor.turn.surging === true && actor.turn.actions < 2;

/** Takes one action of the turn. `magic`: it is the Magic action, which the extra action of an Action Surge cannot be. */
function spendAction(ctx: Ctx, actor: Combatant, magic = false): void {
  if (!inCombat(ctx)) return;
  if (actor.turn.actions < 1) throw new RuleError('no-action', `${actor.name} has no action left this turn`);
  if (effect(actor, 'slow') && actor.turn.bonusUsed) {
    throw new RuleError('slowed', `${actor.name} is under Slow and can take an action or a Bonus Action, not both`);
  }
  if (magic && surgeOnly(actor)) throw new RuleError('surge-magic', 'The extra action of Action Surge cannot be the Magic action');
  limitTo(actor, 'action');
  actor.turn.actions -= 1;
  // Whatever the surge can pay for, it pays for first.
  if (!magic) delete actor.turn.surging;
  actor.turn.actionTaken = true;
  surface(actor);
}

/**
 * Merge with Shadows ends right after its bearer takes an action, a Bonus
 * Action or a Reaction: what the command under way does is still done unseen,
 * and the shadows are gone when it is over (`value` 1 marks that).
 */
function surface(c: Combatant): void {
  const merged = effect(c, 'merge-with-shadows');
  if (merged) merged.value = 1;
}

/** Blink Steps: the Attack action or a spell's action was just taken, and the teleport that follows it is still owed. */
export const BLINK_OWED = 'blink-steps-owed';
const owe = (actor: Combatant, mark: string): void => void (actor.turn.once.includes(mark) || actor.turn.once.push(mark));

/** The mark, in `turn.once`, of the cantrip that took the place of an attack of the Attack action under way. */
const CANTRIP_ATTACK = 'cantrip-attack';
/** Improved War Magic: the same mark for the spell that took the place of two attacks. */
const SPELL_ATTACKS = 'spell-for-attacks';
/** Quivering Palm: the Focus Points that start the vibrations. */
const QUIVERING_PALM_FOCUS = 4;
/** Rend Mind: the Psionic Energy Dice that bring a spent use back. */
const REND_MIND_DICE = 3;
/** A spell of level 1 or higher was cast this turn, and a spell was Quickened this turn: the two rule each other out. */
export const LEVELED = 'leveled-spell';
export const QUICKENED = 'quickened-spell';
/** A running spell's free action has been taken this turn (`againTime: 'free'`). */
export const againMark = (spell: string): string => `again:${spell}`;
/** Battle Magic: a spell that takes an action was cast this turn, and the Bonus Action attack it earns is still owed. */
export const SPELL_ACTION = 'spell-action';

/**
 * One attack of the Attack action: Extra Attack gives more than one for the
 * same action. Thirsting Blade gives its extra attacks to the pact weapon only
 * (`pact`), and a Beast form with Multiattack makes all its attacks (`form`).
 */
function spendAttack(ctx: Ctx, actor: Combatant, how: { haste?: boolean; pact?: boolean } = {}): void {
  if (!inCombat(ctx)) return;
  if (actor.turn.attacksLeft > 0) {
    if (actor.turn.pactOnly && !how.pact) throw new RuleError('pact-weapon', `The attacks ${actor.name} has left this turn are for the pact weapon`);
    actor.turn.attacksLeft -= 1;
    return;
  }
  if (how.haste) return spendHaste(actor);
  spendAction(ctx, actor);
  // A new Attack action can give one of its attacks to a cantrip again.
  actor.turn.once = actor.turn.once.filter((id) => id !== CANTRIP_ATTACK && id !== SPELL_ATTACKS);
  if (hasFeat(actor, 'boon-of-dimensional-travel')) owe(actor, BLINK_OWED);
  const many = (actor.multiattack ?? []).reduce((total, entry) => total + entry.count, 0);
  // Wild Shape keeps the Extra Attack another class gives, and the Beast's Multiattack is no addition to it.
  const own = actor.form?.spell ? many : Math.max(actor.form ? many : 0, actor.sheet?.attacksPerAction ?? 1);
  const bladed = how.pact ? (actor.sheet?.pactAttacks ?? 0) : 0;
  // Slow allows only one attack with the Attack action.
  actor.turn.attacksLeft = effect(actor, 'slow') ? 0 : Math.max(1, own, bladed) - 1;
  actor.turn.pactOnly = bladed > own;
}

/** Next to the target already, or able to step up to it with the movement left. */
const canStepTo = (ctx: Ctx, actor: Combatant, target: Combatant, reach = REACH): boolean => {
  const cost = closeCost(ctx.enc, actor, target, reach);
  const legs = legsOf(ctx.enc, actor);
  return cost === 0 || (cost < Infinity && (!inCombat(ctx) || (effectiveSpeed(legs) > 0 && legs.turn.movement >= cost)));
};

/** The extra action of Haste: one weapon attack, Dash, Disengage or Hide. */
function spendHaste(actor: Combatant): void {
  if (!actor.turn.hasteAction) throw new RuleError('no-action', `${actor.name} has no Haste action left this turn`);
  limitTo(actor, 'action');
  actor.turn.hasteAction = false;
}

/**
 * Half the creature's Speed of extra movement that provokes no Opportunity
 * Attacks (Tactical Shift, Withdraw, Forceful Blow, Remarkable Athlete). Only
 * the next feet it walks are covered: the effect counts them down, and the
 * Disengage action, which covers the whole turn, has no count.
 */
function safeStep(ctx: Ctx, actor: Combatant): void {
  const feet = Math.floor(effectiveSpeed(actor) / 2);
  if (!inCombat(ctx) || feet === 0) return;
  actor.turn.movement += feet;
  const safe = effect(actor, 'disengage');
  if (safe && safe.value === undefined) return;
  addEffect(ctx, actor, { id: 'disengage', sourceId: actor.id, until: untilEndOfTurn(actor), value: feet + (safe?.value ?? 0) });
}

/** Why the combatant cannot take a Bonus Action right now, if it cannot. */
function bonusBlocked(ctx: Ctx, actor: Combatant): RuleError | undefined {
  if (!inCombat(ctx)) return undefined;
  if (actor.turn.bonusUsed) return new RuleError('no-bonus-action', `${actor.name} has already used a Bonus Action this turn`);
  if (effect(actor, 'slow') && actor.turn.actionTaken) {
    return new RuleError('slowed', `${actor.name} is under Slow and can take an action or a Bonus Action, not both`);
  }
  if (oneThing(actor) && actor.turn.limited && actor.turn.limited !== 'bonus') {
    return new RuleError('abjured', `${actor.name} does one thing this turn and has already done it`);
  }
  return undefined;
}

function spendBonus(ctx: Ctx, actor: Combatant, stepOfTheWind = false): void {
  if (!inCombat(ctx)) return;
  const blocked = bonusBlocked(ctx, actor);
  if (blocked) throw blocked;
  limitTo(actor, 'bonus');
  actor.turn.bonusUsed = true;
  surface(actor);
  // Fleet Step: any other Bonus Action also gives the Dash of Step of the Wind.
  if (!stepOfTheWind && hasFeature(actor, 'fleet-step')) actor.turn.movement += effectiveSpeed(actor);
}

function spendMovement(ctx: Ctx, actor: Combatant, feet: number, what: string): void {
  if (!inCombat(ctx)) return;
  if (effectiveSpeed(actor) === 0) throw new RuleError('no-movement', `${actor.name} cannot move right now`);
  if (actor.turn.movement < feet) {
    throw new RuleError('no-movement', `${actor.name} needs ${feet} feet of movement to ${what} and has ${actor.turn.movement}`);
  }
  limitTo(actor, 'move');
  spendFeet(actor, feet);
  actor.turn.moved = true;
}

/* ------------------------------ weapon attacks ------------------------------ */

/** Average result of a dice expression, used to pick the best attack. */
export function averageDamage(expression: string): number {
  const parsed = parseDice(expression);
  return parsed.terms.reduce((total, term) => total + (term.sign * term.count * (term.sides + 1)) / 2, parsed.modifier);
}

export interface Strike {
  def?: WeaponDef;
  /** The magic ammunition the shot is made with: its bonus is on the attack and the damage roll, and it is spent. */
  ammo?: MagicAmmo & { count: number; shot: number };
  profile: WeaponAttack;
  melee: boolean;
  twoHanded: boolean;
  /** The Light property's extra attack: no ability modifier on damage without Two-Weapon Fighting. */
  extra?: boolean;
  /** Cleave's second attack: no ability modifier, and it cannot Cleave again. */
  cleave?: boolean;
  opportunity?: boolean;
  ancestry?: boolean;
  /** Tactical Master: a mastery used in place of the weapon's own. */
  mastery?: TacticalMastery;
  /** Cunning Strike effects to buy if the attack deals Sneak Attack damage. */
  cunning?: readonly CunningStrike[];
  /** Part of the Attack action on the attacker's own turn (Grappler's Punch and Grab). */
  attackAction?: boolean;
  /** Brutal Strike: no Advantage from Reckless Attack, 1d10 more damage and an effect; from level 17, 2d10 and a second effect. */
  brutal?: BrutalStrike;
  brutalAlso?: BrutalStrike;
  /** Quivering Palm: spend 4 Focus Points to set up the vibrations if the Unarmed Strike hits. */
  quivering?: boolean;
  /** Rend Mind: stun the target if the Psychic Blade deals Sneak Attack damage. */
  rend?: boolean;
  /** Spend 1 Focus Point on a Stunning Strike if the attack hits. */
  stunning?: boolean;
  /** Hand of Harm: 1 Focus Point for Necrotic damage if the Unarmed Strike hits. */
  harm?: boolean;
  /** Tavern Brawler, Crusher: push the target away on a hit. */
  push?: boolean;
  /** Shield Master: bash the target with the Shield on a hit. */
  bash?: ShieldBash;
  /** Polearm Master: a strike with the other end of the weapon, a d4 of Bludgeoning damage. */
  pole?: boolean;
  /** A strike of Flurry of Blows, and what the Open Hand Technique adds to it. */
  flurry?: boolean;
  technique?: OpenHandTechnique;
  /** A spell cast with a Bonus Action if the attack hits. */
  onHit?: OnHit;
  /** Eldritch Smite: spend a Pact Magic slot if the pact weapon hits. */
  smite?: boolean;
  /** Charges of the magic weapon to spend if it hits. */
  charges?: number;
  /** The attack of the True Strike cantrip. */
  trueStrike?: boolean;
  /** Dreadful Strike: spend a use if the weapon hits. */
  dreadful?: DreadfulStrike;
  /** Battle Master: the maneuver riding on the attack, and its second creature. */
  maneuver?: ManeuverId;
  maneuverTarget?: Combatant;
  /** A Superiority Die spent before the attack and added to its damage: Riposte, Commander's Strike. */
  superiority?: { label: string; sides: number };
  /** Combat Inspiration: spend the die the attacker holds on the damage of a hit. */
  inspired?: boolean;
  /** Elemental Attunement: where the strike moves a target that fails its save. */
  elemental?: ElementalMove;
  /** Psionic Strike, and what its Telekinetic Thrust does. */
  psionic?: PsionicStrike;
  /** Battering Roots: the mastery added to the weapon's own. */
  roots?: BatteringRoot;
}

interface OnHit {
  known: KnownSpell;
  mechanics: SpellMechanics;
  /** Slot level to spend; 0 for the casting without a slot. */
  slotLevel: number;
}

/** Checks, before the attack is rolled, that the spell can ride on it; nothing is spent unless the attack hits. */
function readyOnHit(ctx: Ctx, actor: Combatant, wanted: OnHitSpell, weapon: WeaponDef | undefined, melee: boolean): OnHit {
  const known = actor.sheet?.spells.find((spell) => spell.index === wanted.spell);
  const mechanics = known ? SPELLS[known.index] : undefined;
  if (!known || !mechanics?.onHit) throw new RuleError('unknown-spell', `${actor.name} has no spell "${wanted.spell}" that is cast on a hit`);
  const silenced = castingBlocked(ctx.enc, actor, known);
  if (silenced) throw silenced;
  const { melee: close, ranged } = mechanics.onHit;
  if (close ? !melee : ranged ? !weapon?.ranged : !weapon) {
    throw new RuleError('wrong-attack', `${known.name} follows a hit with ${close ? 'a Melee weapon or an Unarmed Strike' : ranged ? 'a Ranged weapon' : 'a weapon'}`);
  }
  // The attack itself is an action, which decides the Bonus Action under Slow and Abjure Foes.
  const blocked =
    bonusBlocked(ctx, actor) ??
    (inCombat(ctx) && (effect(actor, 'slow') || oneThing(actor)) ? new RuleError('no-bonus-action', `${actor.name} cannot follow the attack with a Bonus Action`) : undefined);
  if (blocked) throw blocked;
  if (actor.turn.once.includes(QUICKENED)) throw new RuleError('quickened', 'After a Quickened Spell no other spell of level 1 or higher can be cast on the same turn');
  if (wanted.free) {
    if (!known.freeCast || resource(actor, freePool(actor, known)!) < 1) throw new RuleError('no-free-cast', `${known.name} has no casting without a slot left`);
    return { known, mechanics, slotLevel: 0 };
  }
  const slots = actor.slots ?? [];
  const level = wanted.slotLevel ?? slots.findIndex((count, i) => i + 1 >= known.level && count > 0) + 1;
  if (level < known.level || level > slots.length || (slots[level - 1] ?? 0) < 1) {
    throw new RuleError('no-slot', `${actor.name} has no spell slot of level ${level > 0 ? level : known.level} for ${known.name}`);
  }
  if (inCombat(ctx) && actor.turn.slotSpent) throw new RuleError('one-slot-per-turn', 'Only one spell slot can be spent per turn');
  return { known, mechanics, slotLevel: level };
}

/** Pays for the spell now that the attack has hit, and returns what its mechanics need. */
function payOnHit(ctx: Ctx, actor: Combatant, target: Combatant, onHit: OnHit): CastContext {
  const { known, slotLevel } = onHit;
  spendBonus(ctx, actor);
  handsFor(ctx.enc, actor, known);
  if (inCombat(ctx)) owe(actor, LEVELED);
  if (slotLevel === 0) spendResource(actor, freePool(actor, known)!, `${known.name} (free casting)`);
  else {
    actor.slots![slotLevel - 1]! -= 1;
    actor.turn.slotSpent = true;
  }
  const castLevel = slotLevel || known.level;
  ctx.events.push({ type: 'spell', casterId: actor.id, spell: known.index, name: known.name, slotLevel, targets: [target.id], narrative: false });
  return {
    ctx,
    caster: actor,
    spell: known,
    targets: [target],
    castLevel,
    up: castLevel - known.level,
    usedSlot: slotLevel > 0,
    state: { empowered: false },
    ...spellNumbers(actor, known),
  };
}

function allyNextTo(ctx: Ctx, actor: Combatant, target: Combatant): boolean {
  return neighbours(ctx.enc, target).some((other) => other.id !== actor.id && other.side === actor.side && !isIncapacitated(other));
}

/** The save DC of weapon masteries, Cunning Strike, grapples and shoves. */
const featDc = (actor: Combatant, ability: Ability): number => 8 + mod(actor, ability) + actor.proficiencyBonus;

/** Grapples and shoves use Strength; a Monk's Martial Arts lets Dexterity set the DC instead. */
export const wrestleDc = (actor: Combatant): number =>
  featDc(actor, (actor.sheet?.martialArtsDie ?? 0) > 0 && unarmored(actor) && mod(actor, 'dex') > mod(actor, 'str') ? 'dex' : 'str');

/** The Sneak Attack dice the Cunning Strike effects are paid for with. */
const cunningCost = (effects: readonly CunningStrike[]): number => sumOf(effects.map((id) => CUNNING_COSTS[id]));

/** Envenom Weapons: 2d6 Poison damage that Resistance does not lessen, whenever a save against an Assassin's poison fails. */
function envenom(ctx: Ctx, target: Combatant, state: Pick<ConditionState, 'id' | 'source' | 'sourceId'>): void {
  const rogue = state.sourceId ? ctx.enc.combatants[state.sourceId] : undefined;
  if (state.id !== 'poisoned' || state.source !== 'cunning-strike' || !rogue || !hasFeature(rogue, 'envenom-weapons') || target.dead) return;
  applyDamage(ctx, target, [rollDamage(ctx, { dice: '2d6', type: 'poison', label: 'Envenom Weapons' })], { source: 'Envenom Weapons', sourceId: rogue.id, pierces: ['poison'] });
}

/** Spends the one use of a feature, or pays for a spent one at once with so many of another resource: Sorcery Points, a use of Rage. */
function useOrBuy(actor: Combatant, id: string, name: string, pool: string, price: number): void {
  if (resource(actor, id) > 0) actor.resources![id]! -= 1;
  else if (resource(actor, pool) >= price) actor.resources![pool]! -= price;
  else throw new RuleError('no-uses', `${actor.name} has no ${name} left`);
}

/** Checks the Cunning Strike effects a Rogue asks for, before the attack is rolled. */
function checkCunning(actor: Combatant, wanted: readonly CunningStrike[]): void {
  if (wanted.length === 0) return;
  if (!hasFeature(actor, 'cunning-strike')) throw new RuleError('no-feature', `${actor.name} does not have Cunning Strike`);
  const limit = hasFeature(actor, 'improved-cunning-strike') ? 2 : 1;
  if (wanted.length > limit || new Set(wanted).size !== wanted.length) {
    throw new RuleError('too-many-effects', `${actor.name} can add ${limit} different Cunning Strike effect${limit === 1 ? '' : 's'} to a Sneak Attack`);
  }
  if (wanted.some((id) => CUNNING_COSTS[id] > 1) && !hasFeature(actor, 'devious-strikes')) throw new RuleError('no-feature', `${actor.name} does not have Devious Strikes`);
  if (cunningCost(wanted) > (actor.sheet?.sneakAttackDice ?? 0)) throw new RuleError('no-dice', 'Cunning Strike effects are paid for with Sneak Attack dice, and these cost more than there are');
  if (wanted.includes('poison') && !actor.gear?.includes('poisoners-kit')) {
    throw new RuleError('no-kit', "Cunning Strike's Poison needs a Poisoner's Kit");
  }
  if (wanted.includes('stealth') && !hasFeature(actor, 'supreme-sneak')) {
    throw new RuleError('no-feature', `${actor.name} does not have Supreme Sneak`);
  }
}

/** A grapple or shove attempt: the target saves with Strength or Dexterity, whichever is better for it. */
function resists(ctx: Ctx, actor: Combatant, target: Combatant, what: string): boolean {
  const ability: Ability = target.saveBonuses.dex > target.saveBonuses.str ? 'dex' : 'str';
  return rollSave(ctx, target, ability, wrestleDc(actor), { source: what, against: what === 'grapple' ? ['grappled'] : ['prone'] });
}

function tryGrapple(ctx: Ctx, actor: Combatant, target: Combatant): void {
  if (resists(ctx, actor, target, 'grapple')) return;
  if (addCondition(ctx, target, { id: 'grappled', source: 'grapple', sourceId: actor.id, escapeDc: wrestleDc(actor) })) settleHands(ctx.enc, actor);
}

/** An Unarmed Strike used to grapple or shove instead of dealing damage. */
function wrestle(ctx: Ctx, actor: Combatant, target: Combatant, mode: Exclude<UnarmedMode, 'damage'>): void {
  if (sizeRank(target.size) > sizeRank(actor.size) + 1) {
    throw new RuleError('too-big', `${target.name} is too big for ${actor.name} to ${mode === 'grapple' ? 'grapple' : 'shove'}`);
  }
  ctx.events.push({ type: 'feature', combatantId: actor.id, feature: mode === 'grapple' ? 'grapple' : 'shove', targets: [target.id] });
  reveal(ctx, actor);
  if (mode === 'grapple') return tryGrapple(ctx, actor, target);
  if (resists(ctx, actor, target, 'shove')) return;
  if (mode === 'shove-prone') addCondition(ctx, target, { id: 'prone', source: 'shove', sourceId: actor.id });
  else shove(ctx, target, actor, 5);
}

/** Damage types a pact weapon and Lifedrinker can deal in place of the weapon's own. */
const PACT_TYPES: readonly DamageType[] = ['necrotic', 'psychic', 'radiant'];

/**
 * Divine Strike and Primal Strike: once on each of the character's turns, a hit
 * with a weapon or with a Beast form's attack deals 1d8 more, of the type that
 * hurts the target most. Improved Blessed Strikes and Improved Elemental Fury
 * make it 2d8.
 */
function classStrike(ctx: Ctx, actor: Combatant, target: Combatant, critical: boolean): DamagePart[] {
  const sheet = actor.sheet;
  const ownTurn = !inCombat(ctx) || currentId(ctx.enc) === actor.id;
  if (!sheet || !ownTurn || actor.turn.divineStrikeUsed) return [];
  const strike: { label: string; types: readonly DamageType[]; improved: FeatureId } | undefined =
    sheet.blessedStrikes === 'divine-strike'
      ? { label: 'Divine Strike', types: ['radiant', 'necrotic'], improved: 'improved-blessed-strikes' }
      : sheet.elementalFury === 'primal-strike'
        ? { label: 'Primal Strike', types: ['cold', 'fire', 'lightning', 'thunder'], improved: 'improved-elemental-fury' }
        : undefined;
  if (!strike) return [];
  actor.turn.divineStrikeUsed = true;
  return [rollDamage(ctx, { dice: hasFeature(actor, strike.improved) ? '2d8' : '1d8', type: bestType(target, strike.types), label: strike.label, critical })];
}

/** Whether a weapon attack at this target is made in melee. Throws when the weapon cannot reach it at all. */
function strikesInMelee(ctx: Ctx, actor: Combatant, target: Combatant, def: WeaponDef | undefined, thrown = false, reach = weaponReach(def?.properties)): boolean {
  const props = def?.properties ?? [];
  if (def?.ranged) return false;
  if (thrown) {
    if (!props.includes('thrown')) throw new RuleError('not-thrown', `${def?.name ?? 'An Unarmed Strike'} cannot be thrown`);
    return false;
  }
  // A creature that cannot step up to its target throws the weapon instead, when the weapon allows it.
  if (closeCost(ctx.enc, actor, target, reach) < Infinity) return canStepTo(ctx, actor, target, reach) || !props.includes('thrown');
  if (props.includes('thrown')) return false;
  throw new RuleError('out-of-reach', `${target.name} is too far to reach this turn; walk nearer or use a ranged attack`);
}

/** "trip-attack" as it is written in the log: "Trip Attack". */

/** What a maneuver does to the creature it hit, after the damage. */
function maneuverRider(ctx: Ctx, actor: Combatant, target: Combatant, maneuver: ManeuverId): void {
  const dc = featDc(actor, mod(actor, 'str') >= mod(actor, 'dex') ? 'str' : 'dex');
  const fails = (ability: Ability, against?: ConditionId): boolean =>
    !rollSave(ctx, target, ability, dc, { source: maneuver, ...(against ? { against: [against] } : {}) });
  switch (maneuver) {
    case 'disarming-attack':
      // What the creature drops is the Game Master's to tell: the engine keeps no track of what monsters hold.
      fails('str');
      break;
    case 'distracting-strike':
      addEffect(ctx, target, { id: 'distracted', sourceId: actor.id, until: untilStartOfNextTurn(actor) });
      break;
    case 'goading-attack':
      if (fails('wis')) addEffect(ctx, target, { id: 'goaded', sourceId: actor.id, until: untilEndOfNextTurn(ctx, actor) });
      break;
    case 'menacing-attack':
      if (fails('wis', 'frightened')) addCondition(ctx, target, { id: 'frightened', source: maneuver, sourceId: actor.id, until: untilEndOfNextTurn(ctx, actor) });
      break;
    case 'pushing-attack':
      if (largeOrSmaller(target) && fails('str')) shove(ctx, target, actor, 15);
      break;
    case 'trip-attack':
      if (largeOrSmaller(target) && fails('str', 'prone')) addCondition(ctx, target, { id: 'prone', source: maneuver, sourceId: actor.id });
      break;
    default:
      break;
  }
}

/** One weapon attack by a character, with every class feature, feat and mastery that rides on it. */
function strike(ctx: Ctx, actor: Combatant, target: Combatant, s: Strike): AttackOutcome {
  const sheet = actor.sheet!;
  const { def, profile } = s;
  wield(ctx.enc, actor, def, { twoHanded: s.twoHanded, thrown: !s.melee && def?.ranged === false && def.properties.includes('thrown'), action: s.attackAction === true });
  const cunning = s.cunning ?? [];
  const hidden = isHidden(actor);
  const stealthy = cunning.includes('stealth') && hidden;
  const ownTurn = ctx.enc.mode !== 'combat' || currentId(ctx.enc) === actor.id;
  // Sacred Weapon blesses a Melee weapon; Magic Weapon any weapon.
  const sacred = def && s.melee ? effect(actor, 'sacred-weapon') : undefined;
  const strong = profile.ability === 'str';
  // Magic ammunition adds its bonus as a magic weapon does: the two do not add up, the better one counts.
  // Elemental Weapon: its bonus is for the attack roll; its dice come with the other spells on the strike.
  const running = runningBonus(actor, def, { melee: s.melee, strong, ...(s.ammo ? { shots: s.ammo.bonus } : {}) });
  const { enchanted, spelled } = running;
  const feint = target.effects.find((e) => e.id === 'feinted' && e.sourceId === actor.id);
  const attuned = !def && effect(actor, 'elemental-attunement') !== undefined;
  const superiorityDie = `1d${sheet.superiorityDie || 8}`;
  // Ammunition: the shot is spent, hit or miss.
  if (!s.melee) shoot(actor, def, s.ammo);
  let homed = false;
  const outcome = rollAttack(
    ctx,
    actor,
    target,
    {
      name: profile.name,
      melee: s.melee,
      bonus: profile.attackBonus + running.attack + bonusAgainst(def, target),
      ability: profile.ability,
      ...(s.brutal ? { brutal: true } : {}),
      critOn: hasFeature(actor, 'superior-critical') ? 18 : hasFeature(actor, 'improved-critical') ? 19 : 20,
      // Precision Attack: the die goes on a roll it can turn into a hit.
      // Homing Strikes: a Psionic Energy Die on a Psychic Blade that missed, spent only if it then hits.
      ...(def?.index === PSYCHIC_BLADE.index && hasFeature(actor, 'soul-blades') && resource(actor, 'psionic-dice') > 0
        ? {
            boost: (gap: number) => {
              const roll = gap <= (sheet.psionicDie ?? 6) ? ctx.rng.die(sheet.psionicDie ?? 6) : 0;
              if (roll < gap) return undefined;
              actor.resources!['psionic-dice']! -= 1;
              homed = true;
              ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'soul-blades', targets: [target.id] });
              return { label: 'Homing Strikes', value: roll };
            },
          }
        : {}),
      ...(s.maneuver === 'precision-attack'
        ? {
            boost: (gap: number) =>
              gap <= (superiority(actor) ?? 0)
                ? { label: 'Precision Attack', value: rollSuperiority(ctx, actor, 'precision-attack', [target.id]) }
                : undefined,
          }
        : {}),
      ...(def ? { weapon: def } : {}),
      ...(s.melee ? {} : { range: def?.range ?? { normal: 20, long: 60 } }),
    },
    { opportunity: s.opportunity ?? false, keepHidden: stealthy },
  );
  const mastery = profile.mastery ? (s.mastery ?? def?.mastery) : undefined;
  const source = { source: profile.name, sourceId: actor.id, attackRoll: true, melee: s.melee };
  // Something turned the attack after all (Shield): the die of Homing Strikes was not spent.
  if (homed && !outcome.hit) actor.resources!['psionic-dice']! += 1;
  // A feint is for the next attack, hit or miss.
  if (feint) removeEffects(ctx, target, (e) => e === feint);

  if (!outcome.hit) {
    if (stealthy) reveal(ctx, actor);
    // Graze: a miss still deals the ability modifier as damage.
    if (mastery === 'graze' && s.melee && profile.damageModifier > 0 && !outcome.lost) {
      const amount = profile.damageModifier;
      applyDamage(ctx, target, [{ label: 'Graze', dice: `${amount}`, rolls: [], total: amount, type: profile.damageType }], {
        source: profile.name,
        sourceId: actor.id,
      });
    }
    return outcome;
  }

  let modifier = profile.damageModifier;
  /** What adds to the damage without dice of its own, for the log. */
  const boosts: string[] = [];
  // The second Psychic Blade keeps the ability modifier and has a smaller die.
  const offBlade = s.extra === true && secondBlade(actor, def);
  if ((s.extra && !offhandKeepsModifier(actor, def)) || s.cleave) modifier = Math.min(0, modifier);
  modifier += weaponDamageBonus(actor, def, { melee: s.melee, twoHanded: s.twoHanded === true, extra: s.extra === true, attackAction: s.attackAction === true && ownTurn }, boosts);
  // Rage adds its damage to attacks that use Strength, with a weapon or an Unarmed Strike.
  if (raging(actor) && strong) {
    boosts.push('Rage');
  }
  modifier += running.damage + bonusAgainst(def, target);
  if (enchanted > 0) boosts.push(s.ammo && s.ammo.bonus >= spelled ? s.ammo.name : 'Magic Weapon');
  // Empowered Strikes and Sacred Weapon let the attacker pick the damage type that hurts more.
  let damageType: DamageType = s.pole ? 'bludgeoning' : profile.damageType;
  // A magic weapon that deals damage of several types deals the one that hurts this creature most.
  if (def?.magic?.deals && !s.pole) damageType = bestType(target, def.magic.deals);
  if (!def && hasFeature(actor, 'empowered-strikes')) damageType = betterType(target, damageType, 'force');
  if (sacred || s.trueStrike) damageType = betterType(target, damageType, 'radiant');
  // A pact weapon deals its own damage type or Necrotic, Psychic or Radiant.
  const pact = def !== undefined && sheet.pactWeapon === weaponKind(def);
  if (pact) damageType = bestType(target, [damageType, ...PACT_TYPES]);
  // Shillelagh: the wood strikes with Force where that hurts more.
  if (def && effect(actor, 'shillelagh') && SHILLELAGH_WEAPONS.includes(weaponKind(def))) damageType = bestType(target, [damageType, 'force']);
  // Elemental Attunement: an Unarmed Strike can deal Acid, Cold, Fire, Lightning or Thunder damage.
  if (attuned) damageType = bestType(target, [damageType, ...ELEMENTAL_TYPES]);
  const greatWeapon = sheet.fightingStyles.includes('great-weapon-fighting') && s.melee && s.twoHanded;
  const weaponDice = s.pole ? '1d4' : offBlade ? PSYCHIC_BLADE_OFFHAND : profile.damageDice;
  const savage = sheet.feats.includes('savage-attacker') && def !== undefined && !actor.turn.savageAttackerUsed;
  if (savage) actor.turn.savageAttackerUsed = true;

  const parts = [
    rollDamage(ctx, {
      dice: weaponDice,
      modifier,
      type: damageType,
      label: profile.name,
      critical: outcome.critical,
      ...(greatWeapon ? { minimumDie: 3 } : {}),
      ...(savage ? { rollTwice: true } : {}),
      ...(!def && hasFeat(actor, 'tavern-brawler') ? { rerollOnes: true } : {}),
    }),
  ];
  // Piercer: once per turn a low die of the weapon is rolled again, and a Critical Hit rolls one more.
  if (damageType === 'piercing' && hasFeat(actor, 'piercer')) {
    const main = parts[0]!;
    const sides = parseDice(weaponDice).terms[0]?.sides ?? 0;
    const low = Math.min(...main.rolls);
    if (main.rolls.length > 0 && low <= sides / 2 && oncePerTurn(actor, 'puncture')) {
      const again = ctx.rng.die(sides);
      main.rolls[main.rolls.indexOf(low)] = again;
      main.total += again - low;
    }
    if (outcome.critical && sides > 1) parts.push(rollDamage(ctx, { dice: `1d${sides}`, type: 'piercing', label: 'Piercer' }));
  }
  const extra = (dice: string, type: typeof damageType, label: string): void => {
    parts.push(rollDamage(ctx, { dice, type, label, critical: outcome.critical }));
  };

  spellsOnStrike(ctx, actor, parts, outcome.critical, { melee: s.melee, weapon: def !== undefined });
  // Frenzy: a raging Berserker who attacks recklessly adds Rage Damage d6s to the first Strength hit of its turn.
  if (hasFeature(actor, 'frenzy') && raging(actor) && effect(actor, 'reckless') && strong && ownTurn && !actor.turn.frenzyUsed) {
    actor.turn.frenzyUsed = true;
    extra(`${sheet.rageDamage}d6`, damageType, 'Frenzy');
  }
  if (s.brutal) extra(brutalDice(actor), damageType, 'Brutal Strike');
  // Elemental Epitome, Empowered Strikes: once a turn an attuned Monk's Unarmed Strike adds a Martial Arts die.
  if (attuned && hasFeature(actor, 'elemental-epitome') && oncePerTurn(actor, 'empowered-strikes')) extra(`1d${sheet.martialArtsDie || 6}`, damageType, 'Empowered Strikes');
  // Divine Fury: the first hit of each of a raging Zealot's turns burns with 1d6 plus half its level.
  if (hasFeature(actor, 'divine-fury') && raging(actor) && ownTurn && oncePerTurn(actor, 'divine-fury')) {
    parts.push(rollDamage(ctx, { dice: '1d6', modifier: Math.floor(levelAs(actor, 'barbarian') / 2), type: bestType(target, ['necrotic', 'radiant']), label: 'Divine Fury', critical: outcome.critical }));
  }
  // Superiority Dice: a maneuver that rides on the hit, and dice spent before it on a feint, a lunge, a Riposte.
  const maneuver = s.maneuver && MANEUVERS[s.maneuver] === 'hit' && superiority(actor) !== undefined ? s.maneuver : undefined;
  // The die of the maneuver that rides on this hit: the Fighter's own, or the d8 of Relentless.
  const maneuverDie = maneuver ? `1d${spendSuperiority(ctx, actor, maneuver, [target.id])}` : superiorityDie;
  if (maneuver && maneuver !== 'sweeping-attack') extra(maneuverDie, damageType, title(maneuver));
  if (feint) extra(superiorityDie, damageType, 'Feinting Attack');
  // (The lunge needs 5 feet of movement since the Dash it came with.)
  const lunge = s.melee && s.attackAction ? effect(actor, 'lunging') : undefined;
  if (lunge && (actor.turn.walked ?? 0) - (lunge.value ?? 0) >= 5) {
    removeEffects(ctx, actor, (e) => e === lunge);
    extra(superiorityDie, damageType, 'Lunging Attack');
  }
  if (s.superiority) extra(`1d${s.superiority.sides}`, damageType, s.superiority.label);
  // Combat Inspiration, Offense: the Bardic Inspiration die the attacker holds goes on the damage.
  // Ticked before the attack, or asked about once a turn as a hit lands.
  const held = s.inspired || offersInspiration(ctx, actor, target) ? effect(actor, 'inspired') : undefined;
  if (held) {
    removeEffects(ctx, actor, (e) => e === held);
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'combat-inspiration', targets: [target.id] });
    extra(`1d${held.value ?? 6}`, damageType, 'Combat Inspiration');
  }
  // Dreadful Strike: once per turn, a use for 2d6 Psychic damage, 2d8 with Stalker's Flurry.
  const dreadful = s.dreadful && def && resource(actor, 'dread-ambusher') > 0 && oncePerTurn(actor, 'dreadful-strike') ? s.dreadful : undefined;
  if (dreadful) {
    actor.resources!['dread-ambusher']! -= 1;
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'dreadful-strike', targets: [target.id] });
    extra(hasFeature(actor, 'stalkers-flurry') ? '2d8' : '2d6', 'psychic', 'Dreadful Strike');
  }
  // Hand of Harm: once per turn, 1 Focus Point for a Martial Arts die + Wisdom of Necrotic damage. With
  // Flurry of Healing and Harm, a strike of Flurry of Blows pays with one of its uses instead.
  const freeHarm = s.flurry === true && hasFeature(actor, 'flurry-of-healing-and-harm') && resource(actor, 'flurry-of-healing-and-harm') > 0;
  const harmed = s.harm === true && !def && (freeHarm || resource(actor, 'focus') > 0) && oncePerTurn(actor, 'hand-of-harm');
  if (harmed) {
    actor.resources![freeHarm ? 'flurry-of-healing-and-harm' : 'focus']! -= 1;
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'hand-of-harm', targets: [target.id] });
    parts.push(rollDamage(ctx, { dice: `1d${sheet.martialArtsDie || 6}`, modifier: Math.max(0, mod(actor, 'wis')), type: 'necrotic', label: 'Hand of Harm', critical: outcome.critical }));
  }
  // Colossus Slayer: once per turn, 1d8 more against a creature that is already hurt.
  if (sheet.huntersPrey === 'colossus-slayer' && def && target.hp < target.hpMax && !actor.turn.colossusUsed) {
    actor.turn.colossusUsed = true;
    extra('1d8', damageType, 'Colossus Slayer');
  }
  const marked = target.effects.some((e) => e.id === 'hunters-mark' && e.sourceId === actor.id);
  if (marked) extra(markDice(actor), 'force', "Hunter's Mark");
  // Dreadful Strikes: a Fey Wanderer's weapon adds Psychic damage, which a creature takes once on a turn.
  if (def && hasFeature(actor, 'dreadful-strikes') && oncePerTurn(target, 'dreadful-strikes')) extra(levelAs(actor, 'ranger') >= 11 ? '1d6' : '1d4', 'psychic', 'Dreadful Strikes');
  if (def && effect(actor, 'divine-favor')) extra('1d4', 'radiant', 'Divine Favor');
  // Basic Poison on the blade or the arrowhead: it is spent on the first hit that cuts or pierces.
  if (def && effect(actor, 'coated') && (damageType === 'piercing' || damageType === 'slashing')) {
    removeEffects(ctx, actor, (e) => e.id === 'coated');
    extra('1d4', 'poison', 'Poison');
  }
  // A magic weapon's own dice: the fire of a Flame Tongue, a Dragon Slayer's 3d6 against a Dragon.
  // Those the wielder pays for with the weapon's charges come once for each measure paid; one that spends by itself needs a charge to be there.
  const pool = def ? chargesOf(def.index) : '';
  let asked = s.charges ?? 0;
  const riders = ridersOf(def, target, { melee: s.melee, natural: outcome.natural }).flatMap((rider): WeaponRider[] => {
    if (rider.spends && resource(actor, pool) < 1) return [];
    const times = rider.paid ? Math.floor(Math.min(asked, rider.paid.most) / rider.paid.each) : 1;
    if (rider.paid) {
      asked -= times * rider.paid.each;
      actor.resources![pool] = resource(actor, pool) - times * rider.paid.each;
    }
    for (let n = 0; n < times; n += 1) if (rider.extra) extra(rider.extra.dice, rider.extra.type ?? damageType, profile.name);
    return times > 0 ? [rider] : [];
  });
  if (s.melee && hasFeature(actor, 'radiant-strikes')) extra('1d8', 'radiant', 'Radiant Strikes');
  if (s.trueStrike && actor.level >= 5) extra(`${actor.level >= 17 ? 3 : actor.level >= 11 ? 2 : 1}d6`, 'radiant', 'True Strike');
  parts.push(...hitRiders(ctx, actor, target, outcome.critical));
  // Lifedrinker: once per turn, the pact weapon deals 1d6 more.
  if (pact && hasInvocation(actor, 'lifedrinker') && !actor.turn.drinkUsed) {
    actor.turn.drinkUsed = true;
    extra('1d6', bestType(target, PACT_TYPES), 'Lifedrinker');
  }
  // Eldritch Smite: once per turn, a Pact Magic slot for 1d8 Force damage plus 1d8 per slot level, and the target falls Prone.
  const smiteSlot = s.smite && pact && !actor.turn.smiteUsed ? pactSlot(actor) : undefined;
  if (smiteSlot !== undefined) {
    actor.turn.smiteUsed = true;
    actor.slots![smiteSlot - 1]! -= 1;
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'eldritch-smite', targets: [target.id] });
    extra(`${1 + smiteSlot}d8`, 'force', 'Eldritch Smite');
  }
  // A spell cast on the hit: its damage is part of the attack's, so a Critical Hit doubles it.
  const spell = s.onHit ? payOnHit(ctx, actor, target, s.onHit) : undefined;
  const smite = spell ? s.onHit!.mechanics.onHit!.damage?.(spell) : undefined;
  if (smite) {
    if (s.onHit!.mechanics.onHit!.replaces) parts.length = 0;
    extra(smite.dice, smite.type, spell!.spell.name);
  }
  // Smite of Protection: Divine Smite leaves Half Cover in the Paladin's Aura of Protection until its next turn starts.
  // Inspiring Smite can follow the Divine Smite until the turn that is on ends.
  if (spell?.spell.index === 'divine-smite' && hasFeature(actor, 'inspiring-smite')) owe(actor, SMITTEN);
  if (spell?.spell.index === 'divine-smite' && hasFeature(actor, 'smite-of-protection')) {
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'smite-of-protection', targets: [] });
    addEffect(ctx, actor, { id: 'smite-of-protection', sourceId: actor.id, until: untilStartOfNextTurn(actor) });
  }
  const castOnHit = (): void => {
    if (spell) whileCasting(ctx, { by: actor.id, spell: spell.spell.index, level: spell.castLevel }, () => s.onHit!.mechanics.cast(spell));
  };

  // Sneak Attack: once per turn, with a Finesse or Ranged weapon, given Advantage or an ally next to the target.
  const sneaky = def !== undefined && (def.ranged || def.properties.includes('finesse'));
  let effects: readonly CunningStrike[] = [];
  let sneaked = false;
  if (
    sheet.sneakAttackDice > 0 && sneaky && !actor.turn.sneakAttackUsed && !outcome.disadvantage &&
    (outcome.advantage || allyNextTo(ctx, actor, target))
  ) {
    actor.turn.sneakAttackUsed = true;
    sneaked = true;
    // Cunning Strike: each effect is paid for with Sneak Attack dice, taken off before the roll.
    effects = cunning;
    const count = sheet.sneakAttackDice - cunningCost(effects);
    if (count > 0) {
      parts.push(rollDamage(ctx, { dice: `${count}d6`, type: profile.damageType, label: 'Sneak Attack', critical: outcome.critical }));
    }
    // Assassinate: in the first round, a Sneak Attack that hits adds the Rogue's level.
    if (hasFeature(actor, 'assassinate') && inCombat(ctx) && ctx.enc.round === 1) {
      parts.push({ label: 'Assassinate', dice: `${levelAs(actor, 'rogue')}`, rolls: [], total: levelAs(actor, 'rogue'), type: profile.damageType });
    }
  }
  if (stealthy && !effects.includes('stealth')) reveal(ctx, actor);

  if (def) parts.push(...classStrike(ctx, actor, target, outcome.critical));

  // Goliath on-hit boons.
  let chilled = false;
  let tumbled = false;
  if (s.ancestry && resource(actor, 'giant-ancestry') > 0) {
    if (hasTrait(actor, 'fires-burn')) {
      actor.resources!['giant-ancestry']! -= 1;
      parts.push(rollDamage(ctx, { dice: '1d10', type: 'fire', label: "Fire's Burn", critical: outcome.critical }));
    } else if (hasTrait(actor, 'frosts-chill')) {
      actor.resources!['giant-ancestry']! -= 1;
      parts.push(rollDamage(ctx, { dice: '1d6', type: 'cold', label: "Frost's Chill", critical: outcome.critical }));
      chilled = true;
    } else if (hasTrait(actor, 'hills-tumble') && largeOrSmaller(target)) {
      actor.resources!['giant-ancestry']! -= 1;
      tumbled = true;
    }
  }

  // Death Strike: in the first round an Assassin's Sneak Attack deals its damage twice over, unless the target makes a Constitution save.
  if (sneaked && hasFeature(actor, 'death-strike') && inCombat(ctx) && ctx.enc.round === 1 && !rollSave(ctx, target, 'con', featDc(actor, 'dex'), { source: 'death-strike' })) {
    parts.push(...parts.map((part) => ({ label: 'Death Strike', dice: `${part.total}`, rolls: [], total: part.total, type: part.type })));
  }
  // Boon of Irresistible Offense, Overwhelming Strike: a 20 on the d20 adds the score the boon raised, as damage of the attack's type.
  const mighty = outcome.natural === 20 ? sheet.featAbilities['boon-of-irresistible-offense'] : undefined;
  if (mighty) parts.push({ label: 'Overwhelming Strike', dice: `${actor.abilities[mighty]}`, rolls: [], total: actor.abilities[mighty], type: profile.damageType });
  const standing = target.hp > 0;
  const dealt = applyDamage(ctx, target, parts, { ...source, boosts, critical: outcome.critical, ...(def?.magic?.pierces ? { pierces: def.magic.pierces } : {}) });
  // What a magic weapon does besides damage: a Giant Slayer knocks a Giant down, a Mace of Disruption destroys what it leaves weak.
  if (riders.length > 0) applyMonsterEffects(ctx, actor, target, riders, { name: profile.name, dealt });
  if (target.dead && riders.some((rider) => rider.spends && rider.slays)) actor.resources![pool] = resource(actor, pool) - 1;
  // Psionic Strike: once on each of its turns, a Psi Warrior follows a weapon hit that dealt damage with a Psionic Energy Die of Force damage.
  const psionic = s.psionic !== undefined && def !== undefined && dealt > 0 && !target.dead && resource(actor, 'psionic-dice') > 0 && within(ctx.enc, actor, target, PSIONIC_FEET) && oncePerTurn(actor, 'psionic-strike');
  if (psionic) {
    actor.resources!['psionic-dice']! -= 1;
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'psionic-strike', targets: [target.id] });
    applyDamage(ctx, target, [rollDamage(ctx, { dice: `1d${sheet.psionicDie ?? 6}`, modifier: mod(actor, 'int'), type: 'force', label: 'Psionic Strike' })], { source: 'Psionic Strike', sourceId: actor.id });
  }
  // Great Weapon Master, Hew: a Critical Hit or a kill with a Melee weapon opens a Bonus Action attack with it.
  if (def && !def.ranged && s.melee && ownTurn && hasFeat(actor, 'great-weapon-master') && (outcome.critical || (standing && target.hp === 0))) actor.turn.hew = def.index;
  // Remarkable Athlete: right after a Critical Hit the Champion moves up to half its Speed past everyone's guard.
  if (outcome.critical && ownTurn && hasFeature(actor, 'remarkable-athlete') && inCombat(ctx)) {
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'remarkable-athlete', targets: [] });
    safeStep(ctx, actor);
  }
  // Crusher and Slasher: what a hit of their damage type leaves behind.
  if (damageType === 'bludgeoning' && outcome.critical && hasFeat(actor, 'crusher')) addEffect(ctx, target, { id: 'crusher', sourceId: actor.id, until: untilStartOfNextTurn(actor) });
  if (damageType === 'slashing' && hasFeat(actor, 'slasher')) {
    if (oncePerTurn(actor, 'hamstring')) addEffect(ctx, target, { id: 'hobbled', sourceId: actor.id, until: untilStartOfNextTurn(actor) });
    if (outcome.critical) addEffect(ctx, target, { id: 'slasher', sourceId: actor.id, until: untilStartOfNextTurn(actor) });
  }
  // Tavern Brawler and Crusher: once per turn the blow moves the creature 5 feet away.
  if (s.push && isActive(target) && sizeRank(target.size) <= sizeRank(actor.size) + 1 && oncePerTurn(actor, 'feat-push')) shove(ctx, target, actor, 5, !def && !s.pole && hasFeat(actor, 'tavern-brawler') ? 'Tavern Brawler' : 'Crusher');
  // Shield Master, Shield Bash: a Strength save, or the Shield pushes the creature away or knocks it down.
  if (s.bash && s.melee && isActive(target) && oncePerTurn(actor, 'shield-bash')) {
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'shield-bash', targets: [target.id] });
    if (!rollSave(ctx, target, 'str', featDc(actor, 'str'), { source: 'shield-bash', ...(s.bash === 'prone' ? { against: ['prone' as const] } : {}) })) {
      if (s.bash === 'prone') addCondition(ctx, target, { id: 'prone', source: 'shield-bash', sourceId: actor.id });
      else shove(ctx, target, actor, 5);
    }
  }
  const second = s.maneuverTarget;
  // Sweeping Attack: the die alone, to a second creature the same roll would hit.
  if (maneuver === 'sweeping-attack' && second && isActive(second) && outcome.total >= armorClassOf(second)) {
    applyDamage(ctx, second, [rollDamage(ctx, { dice: maneuverDie, type: damageType, label: 'Sweeping Attack' })], { source: 'Sweeping Attack', sourceId: actor.id });
  }
  // Maneuvering Attack: an ally uses its Reaction to step out of melee without drawing an Opportunity Attack.
  if (maneuver === 'maneuvering-attack' && second && canReactNow(second) && inMelee(ctx.enc, second)) {
    second.reactionUsed = true;
    clearEngagements(ctx.enc, second);
    ctx.events.push({ type: 'withdraw', combatantId: second.id, forced: false });
  }
  // Relentless Avenger: an Opportunity Attack that hits stops its target where it stands.
  if (s.opportunity && (hasFeature(actor, 'relentless-avenger') || hasFeat(actor, 'sentinel')) && !target.dead) {
    addEffect(ctx, target, { id: 'halted', sourceId: actor.id, until: { at: 'end', of: currentId(ctx.enc) ?? target.id, turns: 1 } });
  }
  // Stalker's Flurry: the Dreadful Strike frightens those around its target, or opens an attack at another of them.
  if (dreadful === 'mass-fear') {
    const dc = spellSaveDc(actor, 'ranger');
    for (const c of all(ctx.enc).filter((c) => hostile(actor, c) && isActive(c) && present(c) && within(ctx.enc, c, target, 10))) {
      if (!rollSave(ctx, c, 'wis', dc, { source: 'stalkers-flurry', against: ['frightened'] })) {
        addCondition(ctx, c, { id: 'frightened', source: 'stalkers-flurry', sourceId: actor.id, until: untilStartOfNextTurn(actor) });
      }
    }
  } else if (dreadful === 'sudden-strike') actor.turn.suddenFrom = { weapon: def!.index, target: target.id };

  // Superior Hunter's Prey: once per turn, the Hunter's Mark damage also strikes another enemy near the quarry.
  if (marked && hasFeature(actor, 'superior-hunters-prey') && !actor.turn.superiorPreyUsed) {
    const other = all(ctx.enc)
      .filter((c) => c.id !== target.id && foeOf(ctx.enc, actor, c) && within(ctx.enc, c, target, 30))
      .sort((a, b) => a.hp - b.hp)[0];
    if (other) {
      actor.turn.superiorPreyUsed = true;
      applyDamage(ctx, other, [rollDamage(ctx, { dice: markDice(actor), type: 'force', label: "Hunter's Mark" })], { source: "Hunter's Mark", sourceId: actor.id });
    }
  }

  // Cunning Strike effects happen right after the damage.
  if (effects.includes('withdraw')) safeStep(ctx, actor);
  // Forceful Blow pushes 15 feet and moves the Barbarian after its target, even when the blow kills.
  const brutal = (id: BrutalStrike): boolean => s.brutal === id || s.brutalAlso === id;
  if (brutal('forceful')) {
    if (!target.dead) shove(ctx, target, actor, 15, 'Forceful Blow');
    safeStep(ctx, actor);
  }
  if (target.dead) {
    if (s.onHit?.mechanics.onHit!.spreads) castOnHit();
    return outcome;
  }
  // Eldritch Strike: the next save against one of the Eldritch Knight's spells is made with Disadvantage.
  if (def && hasFeature(actor, 'eldritch-strike')) addEffect(ctx, target, { id: 'eldritch-strike', sourceId: actor.id, until: untilEndOfNextTurn(ctx, actor) });
  if (maneuver) maneuverRider(ctx, actor, target, maneuver);
  // Elemental Attunement: a Strength save, or the strike drags the target 10 feet closer or throws it back as far.
  if (attuned && s.elemental && !rollSave(ctx, target, 'str', monkDc(actor), { source: 'elemental-attunement' })) {
    if (s.elemental === 'away') shove(ctx, target, actor, 10);
    else draw(ctx, target, actor, 10);
  }
  castOnHit();
  // Telekinetic Thrust: the Psionic Strike knocks its target Prone or moves it 10 feet, unless it makes a Strength save.
  if (psionic && s.psionic !== 'strike' && isActive(target) && !rollSave(ctx, target, 'str', featDc(actor, 'int'), { source: 'telekinetic-thrust', ...(s.psionic === 'prone' ? { against: ['prone' as const] } : {}) })) {
    if (s.psionic === 'prone') addCondition(ctx, target, { id: 'prone', source: 'telekinetic-thrust', sourceId: actor.id });
    else shove(ctx, target, actor, 10, 'Telekinetic Thrust');
  }
  if (smiteSlot !== undefined && sizeRank(target.size) <= sizeRank('huge')) addCondition(ctx, target, { id: 'prone', source: 'eldritch-smite', sourceId: actor.id });
  if (brutal('hamstring')) addEffect(ctx, target, { id: 'hamstrung', sourceId: actor.id, until: untilStartOfNextTurn(actor) });
  // Improved Brutal Strike. Staggering Blow: no Opportunity Attacks, and the next save at a loss. Sundering Blow: the next attack roll of someone else has +5.
  if (brutal('staggering')) addEffect(ctx, target, { id: 'reeling', sourceId: actor.id, until: untilStartOfNextTurn(actor), value: 1 });
  if (brutal('sundering')) addEffect(ctx, target, { id: 'sundered', sourceId: actor.id, until: untilStartOfNextTurn(actor) });
  // Power of the Wilds, Ram: a melee hit of the raging Barbarian knocks a Large or smaller creature Prone.
  if (s.melee && effect(actor, 'rage')?.power === 'ram' && largeOrSmaller(target)) addCondition(ctx, target, { id: 'prone', source: 'power-of-the-wilds', sourceId: actor.id });
  // Physician's Touch: Hand of Harm also poisons until the end of the Monk's next turn.
  if (harmed && hasFeature(actor, 'physicians-touch') && isActive(target)) addCondition(ctx, target, { id: 'poisoned', source: 'hand-of-harm', sourceId: actor.id, until: untilEndOfNextTurn(ctx, actor) });
  // Stunning Strike: 1 Focus Point; the target is Stunned, or staggered if it saves.
  if (s.stunning && resource(actor, 'focus') > 0 && !actor.turn.stunUsed) {
    actor.turn.stunUsed = true;
    actor.resources!['focus']! -= 1;
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'stunning-strike', targets: [target.id] });
    if (rollSave(ctx, target, 'con', monkDc(actor), { source: 'stunning-strike', against: ['stunned'] })) {
      addEffect(ctx, target, { id: 'staggered', sourceId: actor.id, until: untilStartOfNextTurn(actor), value: 1 });
    } else {
      addCondition(ctx, target, { id: 'stunned', source: 'stunning-strike', sourceId: actor.id, until: untilStartOfNextTurn(actor) });
    }
  }
  // Quivering Palm: 4 Focus Points set the vibrations going, in one creature at a time.
  if (s.quivering && isActive(target) && resource(actor, 'focus') >= QUIVERING_PALM_FOCUS) {
    actor.resources!['focus']! -= QUIVERING_PALM_FOCUS;
    for (const other of all(ctx.enc)) removeEffects(ctx, other, (state) => state.id === 'quivering-palm' && state.sourceId === actor.id);
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'quivering-palm', targets: [target.id] });
    addEffect(ctx, target, { id: 'quivering-palm', sourceId: actor.id });
  }
  // Rend Mind: the Psychic Blade that dealt Sneak Attack damage stuns for a minute, with a save as each turn of the target ends.
  if (s.rend && sneaked && isActive(target)) {
    if (resource(actor, 'rend-mind') > 0) actor.resources!['rend-mind']! -= 1;
    else actor.resources!['psionic-dice']! -= REND_MIND_DICE;
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'rend-mind', targets: [target.id] });
    const dc = featDc(actor, 'dex');
    if (!rollSave(ctx, target, 'wis', dc, { source: 'rend-mind', against: ['stunned'] })) {
      addCondition(ctx, target, { id: 'stunned', source: 'rend-mind', sourceId: actor.id, save: { ability: 'wis', dc }, until: forOneMinute(actor) });
    }
  }
  // Open Hand Technique: a Flurry of Blows hit also addles, pushes or topples.
  if (s.flurry && s.technique && hasFeature(actor, 'open-hand-technique')) {
    if (s.technique === 'addle') addEffect(ctx, target, { id: 'no-opportunity', sourceId: actor.id, until: untilStartOfNextTurn(target) });
    else if (s.technique === 'push') {
      if (!rollSave(ctx, target, 'str', monkDc(actor), { source: 'open-hand-technique' })) shove(ctx, target, actor, 15);
    } else if (!rollSave(ctx, target, 'dex', monkDc(actor), { source: 'open-hand-technique', against: ['prone'] })) {
      addCondition(ctx, target, { id: 'prone', source: 'open-hand-technique', sourceId: actor.id });
    }
  }
  const cunningDc = featDc(actor, 'dex');
  if (effects.includes('poison') && !rollSave(ctx, target, 'con', cunningDc, { source: 'cunning-strike', against: ['poisoned'] })) {
    const poisoned = { id: 'poisoned', source: 'cunning-strike', sourceId: actor.id, save: { ability: 'con', dc: cunningDc }, until: forOneMinute(actor) } as const;
    addCondition(ctx, target, poisoned);
    envenom(ctx, target, poisoned);
  }
  const trip = (whom: Combatant): void => {
    if (largeOrSmaller(whom) && !rollSave(ctx, whom, 'dex', cunningDc, { source: 'cunning-strike', against: ['prone'] })) addCondition(ctx, whom, { id: 'prone', source: 'cunning-strike', sourceId: actor.id });
  };
  if (effects.includes('trip')) {
    trip(target);
    // Versatile Trickster: the Mage Hand trips a second creature, the closest other enemy within its 30 feet.
    const other = hasFeature(actor, 'versatile-trickster')
      ? all(ctx.enc)
          .filter((c) => c.id !== target.id && hostile(actor, c) && isActive(c) && present(c) && !has(c, 'prone') && within(ctx.enc, c, actor, 30))
          .sort((a, b) => distanceFeet(ctx.enc, actor, a) - distanceFeet(ctx.enc, actor, b))[0]
      : undefined;
    if (other) {
      ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'versatile-trickster', targets: [other.id] });
      trip(other);
    }
  }
  // Devious Strikes: Daze leaves one thing to do on the next turn, Knock Out puts to sleep until something hurts, Obscure blinds.
  if (effects.includes('daze') && !rollSave(ctx, target, 'con', cunningDc, { source: 'cunning-strike' })) {
    addEffect(ctx, target, { id: 'dazed', sourceId: actor.id, until: { at: 'end', of: target.id, turns: 1 } });
  }
  if (effects.includes('knock-out') && !rollSave(ctx, target, 'con', cunningDc, { source: 'cunning-strike', against: ['unconscious'] })) {
    addCondition(ctx, target, { id: 'unconscious', source: 'knock-out', sourceId: actor.id, save: { ability: 'con', dc: cunningDc }, endsOnDamage: true, until: forOneMinute(actor) });
  }
  if (effects.includes('obscure') && !rollSave(ctx, target, 'dex', cunningDc, { source: 'cunning-strike', against: ['blinded'] })) {
    addCondition(ctx, target, { id: 'blinded', source: 'obscure', sourceId: actor.id, until: { at: 'end', of: target.id, turns: 1 } });
  }

  if (dealt > 0 && chilled) addEffect(ctx, target, { id: 'slowed', sourceId: actor.id, until: untilStartOfNextTurn(actor) });
  if (dealt > 0 && tumbled) addCondition(ctx, target, { id: 'prone', source: 'hills-tumble', sourceId: actor.id });

  // Grappler, Punch and Grab: an Unarmed Strike of the Attack action that hits also grapples, once per turn.
  if (
    !def && s.attackAction && sheet.feats.includes('grappler') && !actor.turn.grabUsed &&
    sizeRank(target.size) <= sizeRank(actor.size) + 1 && !grappledBy(ctx.enc, actor).includes(target)
  ) {
    actor.turn.grabUsed = true;
    tryGrapple(ctx, actor, target);
  }

  applyMastery(ctx, actor, target, mastery, { dealt, profile, strike: s });
  // Battering Roots: on its own turn, a Heavy or Versatile Melee weapon also pushes or topples, besides the mastery it has.
  if (s.roots && s.roots !== mastery && !target.dead) {
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'battering-roots', targets: [target.id] });
    applyMastery(ctx, actor, target, s.roots, { dealt, profile, strike: s });
  }
  return outcome;
}

/** What a weapon's mastery does to the creature it hit. Graze, the one for a miss, is with the miss. */
function applyMastery(ctx: Ctx, actor: Combatant, target: Combatant, mastery: string | undefined, hit: { dealt: number; profile: Strike['profile']; strike: Strike }): void {
  const { dealt, profile, strike: s } = hit;
  switch (mastery) {
    case 'vex':
      if (dealt > 0) addEffect(ctx, target, { id: 'vexed', sourceId: actor.id, until: untilEndOfNextTurn(ctx, actor) });
      break;
    case 'sap':
      addEffect(ctx, target, { id: 'sapped', sourceId: actor.id, until: untilStartOfNextTurn(actor) });
      break;
    case 'slow':
      if (dealt > 0) addEffect(ctx, target, { id: 'slowed', sourceId: actor.id, until: untilStartOfNextTurn(actor) });
      break;
    case 'push':
      if (largeOrSmaller(target)) shove(ctx, target, actor, 10, 'Push');
      break;
    case 'topple': {
      const dc = featDc(actor, profile.ability);
      if (!rollSave(ctx, target, 'con', dc, { source: 'topple', against: ['prone'] })) {
        addCondition(ctx, target, { id: 'prone', source: 'topple', sourceId: actor.id });
      }
      break;
    }
    case 'cleave': {
      if (!s.melee || s.cleave || actor.turn.cleaveUsed) break;
      const second = threats(ctx.enc, actor)
        .filter((other) => other.id !== target.id && isActive(other) && within(ctx.enc, target, other, 5))
        .sort((a, b) => a.hp - b.hp)[0];
      if (!second) break;
      actor.turn.cleaveUsed = true;
      ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'cleave', targets: [second.id] });
      const { brutal: _brutal, onHit: _onHit, technique: _technique, smite: _smite, charges: _charges, trueStrike: _trueStrike, dreadful: _dreadful, maneuver: _maneuver, maneuverTarget: _second, superiority: _superiority, inspired: _inspired, elemental: _elemental, ...plain } = s;
      strike(ctx, actor, second, { ...plain, cleave: true, extra: false, ancestry: false, cunning: [], attackAction: false, stunning: false, flurry: false });
      break;
    }
    default:
      break;
  }
}

/** Loading: why a second shot in the same action is refused. */
const LOADS_ONCE = (def: WeaponDef): string => `${def.name} has the Loading property: one shot with it in an action. Use the attacks left with another weapon`;

/** Knocking Out is for melee attacks. */
const MELEE_SPARES = 'Only a melee attack can knock a creature out instead of killing it';

/** The enemies that were knocked out and are alive: who the party spared, as a fight ends. */
const sparedIn = (enc: Encounter): { spared?: string[] } => {
  const spared = all(enc).filter((c) => c.side === 'enemy' && c.subdued && !c.dead).map((c) => c.id);
  return spared.length > 0 ? { spared } : {};
};

function characterAttack(ctx: Ctx, actor: Combatant, target: Combatant, asked: Extract<CombatCommand, { type: 'attack' }>): void {
  const sheet = actor.sheet!;
  // "longbow|ammunition-1:arrows": the weapon, and the magic ammunition this shot is made with.
  const [weapon = asked.weapon, loaded] = asked.weapon.split(SHOT_WITH);
  const cmd = loaded === undefined ? asked : { ...asked, weapon };
  // An Improvised Weapon is whatever is at hand: nobody has to carry one.
  const carried = cmd.weapon === UNARMED ? undefined : cmd.weapon === IMPROVISED.index ? { def: IMPROVISED, count: 1 } : actor.weapons?.find((w) => w.def.index === cmd.weapon && w.count > 0);
  if (cmd.weapon !== UNARMED && !carried) throw new RuleError('no-weapon', `${actor.name} is not carrying "${cmd.weapon}"`);
  const def = carried?.def;
  const props = def?.properties ?? [];
  const unarmed: UnarmedMode = cmd.unarmed ?? 'damage';
  if (unarmed !== 'damage' && (def || cmd.extra)) throw new RuleError('not-unarmed', 'Only an Unarmed Strike can grapple or shove');

  // Elemental Attunement: an Unarmed Strike reaches 10 feet further.
  const attuned = !def && unarmed === 'damage' && effect(actor, 'elemental-attunement') !== undefined;
  const reach = attuned ? ATTUNED_REACH : weaponReach(def?.properties) + rootedReach(ctx.enc, actor, def);
  const melee = strikesInMelee(ctx, actor, target, def, cmd.thrown === true, reach);
  if (cmd.nonlethal && !melee) throw new RuleError('not-melee', MELEE_SPARES);
  const ammo = loaded === undefined ? undefined : magicShots(actor, def, loaded)[0];
  if (loaded !== undefined && (!ammo || melee)) throw new RuleError('no-ammunition', melee ? `${def?.name ?? 'An Unarmed Strike'} is not shot` : `${actor.name} has no "${loaded}" left for the ${def!.name}`);
  if (!melee && !ammo && ammoLeft(actor, def) === 0) throw new RuleError('no-ammunition', `${actor.name} has no ammunition left for the ${def!.name}`);

  const needsTwoHands = props.includes('two-handed') || (cmd.twoHanded === true && melee && def?.versatileDice !== undefined);
  if (needsTwoHands && actor.hasShield) {
    throw new RuleError('hands', `${def!.name} needs two hands, and ${actor.name} is holding a shield`);
  }
  // Both hands on the weapon: whoever one of them held is loose. Behind a Shield there is only the one hand, for the weapon or for the creature.
  if (needsTwoHands || noHandToSpare(ctx.enc, actor, def)) letGo(ctx, actor);
  const profile = profileOf(actor, def ?? UNARMED, needsTwoHands);
  const ownTurn = !inCombat(ctx) || currentId(ctx.enc) === actor.id;
  if (cmd.reckless) goReckless(ctx, actor);
  if (cmd.brutal !== undefined) {
    if (!hasFeature(actor, 'brutal-strike')) throw new RuleError('no-feature', `${actor.name} does not have Brutal Strike`);
    if (!effect(actor, 'reckless') || !ownTurn) throw new RuleError('not-reckless', 'A Brutal Strike gives up the Advantage of Reckless Attack, so attack recklessly first');
    if (profile.ability !== 'str' || unarmed !== 'damage') throw new RuleError('not-strength', 'A Brutal Strike is a Strength-based attack');
    if (actor.turn.brutalUsed) throw new RuleError('once-per-turn', 'Brutal Strike is once per turn');
    if (!brutalStrikes(actor).includes(cmd.brutal)) throw new RuleError('no-feature', `${actor.name} does not have Improved Brutal Strike`);
    actor.turn.brutalUsed = true;
  }
  if (cmd.brutalAlso !== undefined) {
    if (!hasFeature(actor, 'improved-brutal-strike-2') || cmd.brutal === undefined) throw new RuleError('no-feature', 'A second Brutal Strike effect comes at Barbarian level 17, with a Brutal Strike');
    if (cmd.brutalAlso === cmd.brutal || !brutalStrikes(actor).includes(cmd.brutalAlso)) throw new RuleError('invalid-choice', 'The two Brutal Strike effects are different ones');
  }
  if (cmd.quivering) {
    if (!hasFeature(actor, 'quivering-palm')) throw new RuleError('no-feature', `${actor.name} does not have Quivering Palm`);
    if (def || unarmed !== 'damage') throw new RuleError('not-unarmed', 'Quivering Palm rides on an Unarmed Strike that deals damage');
    if (resource(actor, 'focus') < QUIVERING_PALM_FOCUS) throw new RuleError('no-uses', `Quivering Palm takes ${QUIVERING_PALM_FOCUS} Focus Points`);
  }
  if (cmd.rend) {
    if (!hasFeature(actor, 'rend-mind')) throw new RuleError('no-feature', `${actor.name} does not have Rend Mind`);
    if (def?.index !== PSYCHIC_BLADE.index) throw new RuleError('not-psychic-blade', 'Rend Mind rides on the Sneak Attack of a Psychic Blade');
    if (resource(actor, 'rend-mind') < 1 && resource(actor, 'psionic-dice') < REND_MIND_DICE) throw new RuleError('no-uses', `Rend Mind is spent; ${REND_MIND_DICE} Psionic Energy Dice bring it back`);
  }
  if (cmd.stunning) {
    if (!hasFeature(actor, 'stunning-strike')) throw new RuleError('no-feature', `${actor.name} does not have Stunning Strike`);
    if (def && !isMonkWeapon(def)) throw new RuleError('not-monk-weapon', 'Stunning Strike needs a Monk weapon or an Unarmed Strike');
    if (unarmed !== 'damage') throw new RuleError('not-unarmed', 'A grapple or shove cannot be a Stunning Strike');
    if (actor.turn.stunUsed) throw new RuleError('once-per-turn', 'Stunning Strike is once per turn');
    if (resource(actor, 'focus') < 1) throw new RuleError('no-uses', `${actor.name} has no Focus Points left`);
  }
  if (cmd.harm) {
    if (!hasFeature(actor, 'hand-of-harm')) throw new RuleError('no-feature', `${actor.name} does not have Hand of Harm`);
    if (def || unarmed !== 'damage') throw new RuleError('not-unarmed', 'Hand of Harm rides on an Unarmed Strike that deals damage');
    if (actor.turn.once.includes('hand-of-harm')) throw new RuleError('once-per-turn', 'Hand of Harm is once per turn');
    if (resource(actor, 'focus') < 1 && resource(actor, 'flurry-of-healing-and-harm') < 1) throw new RuleError('no-uses', `${actor.name} has no Focus Points left`);
  }
  if (cmd.push) {
    const brawl = !def && unarmed === 'damage' && hasFeat(actor, 'tavern-brawler') && ownTurn && !cmd.bonus;
    const crush = (cmd.pole === true || profile.damageType === 'bludgeoning') && unarmed === 'damage' && hasFeat(actor, 'crusher');
    if (!brawl && !crush) throw new RuleError('no-feature', 'Only a Tavern Brawler\'s Unarmed Strike in the Attack action or a Crusher\'s Bludgeoning hit pushes its target');
    if (actor.turn.once.includes('feat-push')) throw new RuleError('once-per-turn', 'The push is once per turn');
  }
  if (cmd.bash) {
    if (!hasFeat(actor, 'shield-master') || !actor.hasShield) throw new RuleError('no-feature', `${actor.name} needs the Shield Master feat and a Shield in hand`);
    if (!def || def.ranged || cmd.extra || cmd.bonus || cmd.hew || cmd.pole || cmd.horde || cmd.sudden || !ownTurn) throw new RuleError('not-attack-action', 'Shield Bash rides on a Melee weapon hit of the Attack action');
    if (actor.turn.once.includes('shield-bash')) throw new RuleError('once-per-turn', 'Shield Bash is once per turn');
  }
  if (cmd.psionic) {
    if (!psiWarrior(actor) || !def || unarmed !== 'damage') throw new RuleError('no-feature', 'Psionic Strike rides on a weapon hit of a Psi Warrior');
    if (cmd.psionic !== 'strike' && !hasFeature(actor, 'telekinetic-adept')) throw new RuleError('no-feature', `${actor.name} does not have Telekinetic Thrust`);
    if (!ownTurn || actor.turn.once.includes('psionic-strike')) throw new RuleError('once-per-turn', 'Psionic Strike is once on each of your turns');
    if (resource(actor, 'psionic-dice') < 1) throw new RuleError('no-uses', `${actor.name} has no Psionic Energy Dice left`);
    if (!within(ctx.enc, actor, target, PSIONIC_FEET)) throw new RuleError('out-of-range', `Psionic Strike reaches ${PSIONIC_FEET} feet`);
  }
  if (cmd.roots) {
    if (!hasFeature(actor, 'battering-roots')) throw new RuleError('no-feature', `${actor.name} does not have Battering Roots`);
    if (!def || !melee || !ownTurn || !rootWeapon(def) || unarmed !== 'damage') throw new RuleError('not-root-weapon', 'Battering Roots is for a Heavy or Versatile Melee weapon on your own turn');
    if (!profile.mastery) throw new RuleError('no-mastery', `${actor.name} cannot use the mastery property of ${profile.name}`);
    if ((cmd.mastery ?? def.mastery) === cmd.roots) throw new RuleError('invalid-choice', 'Battering Roots adds a mastery the weapon is not already using');
  }
  if (cmd.flurry && !cmd.bonus) throw new RuleError('not-bonus', 'Flurry of Blows is made of Bonus Action Unarmed Strikes');
  if (cmd.technique !== undefined && !hasFeature(actor, 'open-hand-technique')) {
    throw new RuleError('no-feature', `${actor.name} does not have Open Hand Technique`);
  }
  if ([cmd.extra, cmd.bonus, cmd.horde, cmd.sudden, cmd.hew, cmd.pole, cmd.telekinetic].filter(Boolean).length > 1) throw new RuleError('one-kind', 'An attack is one kind of extra attack at most');
  /** An attack that follows a first one: the same weapon, at another creature within 5 feet of the first target. */
  const follows = (from: { weapon: string; target: string } | undefined, barred: readonly string[], name: string): void => {
    if (!def || !from || from.weapon !== def.index) throw new RuleError('no-first-attack', `${name} follows an attack made with the same weapon this turn`);
    const first = ctx.enc.combatants[from.target];
    if (barred.includes(target.id) || !first || !within(ctx.enc, target, first, 5)) throw new RuleError('invalid-target', `${name} strikes a different creature next to the first target`);
  };
  const pact = def !== undefined && sheet.pactWeapon === weaponKind(def);
  if (cmd.smite) {
    if (!hasInvocation(actor, 'eldritch-smite') || !pact) throw new RuleError('no-feature', 'Eldritch Smite rides on a hit with the pact weapon');
    if (unarmed !== 'damage') throw new RuleError('not-unarmed', 'A grapple or shove deals no hit to smite with');
    if (actor.turn.smiteUsed) throw new RuleError('once-per-turn', 'Eldritch Smite is once per turn');
    if (pactSlot(actor) === undefined) throw new RuleError('no-slot', `${actor.name} has no Pact Magic slot left`);
  }
  if (cmd.dreadful) {
    if (!hasFeature(actor, 'dread-ambusher') || !def || unarmed !== 'damage') throw new RuleError('no-feature', 'Dreadful Strike rides on a weapon hit of a Gloom Stalker');
    if (cmd.dreadful !== 'strike' && !hasFeature(actor, 'stalkers-flurry')) throw new RuleError('no-feature', `${actor.name} does not have Stalker's Flurry`);
    if (actor.turn.once.includes('dreadful-strike')) throw new RuleError('once-per-turn', 'Dreadful Strike is once per turn');
    if (resource(actor, 'dread-ambusher') < 1) throw new RuleError('no-uses', `${actor.name} has no Dreadful Strike left`);
  }
  if (cmd.maneuver) {
    const when = MANEUVERS[cmd.maneuver];
    if (!knowsManeuver(actor, cmd.maneuver) || (when !== 'hit' && when !== 'miss')) throw new RuleError('no-feature', `${actor.name} knows no maneuver "${cmd.maneuver}" that rides on an attack`);
    if (unarmed !== 'damage') throw new RuleError('not-unarmed', 'A grapple or shove takes no maneuver');
    if (superiority(actor) === undefined) throw new RuleError('no-uses', `${actor.name} has no Superiority Dice left`);
    if (cmd.maneuver === 'sweeping-attack' && !melee) throw new RuleError('not-melee', 'Sweeping Attack follows a melee hit');
  }
  const second = cmd.maneuverTarget !== undefined ? get(ctx.enc, cmd.maneuverTarget) : undefined;
  if (second) {
    const fits =
      cmd.maneuver === 'sweeping-attack'
        ? hostile(actor, second) && second.id !== target.id && within(ctx.enc, second, target, 5)
        : cmd.maneuver === 'maneuvering-attack' && !hostile(actor, second) && second.id !== actor.id;
    if (!fits || !isActive(second)) throw new RuleError('invalid-target', `${second.name} is not a creature that maneuver can reach`);
  } else if (cmd.maneuver === 'sweeping-attack') throw new RuleError('no-target', 'Sweeping Attack needs a second creature next to the target');
  if (cmd.inspired) {
    const bard = ctx.enc.combatants[effect(actor, 'inspired')?.sourceId ?? ''];
    if (!bard || !hasFeature(bard, 'combat-inspiration') || unarmed !== 'damage') throw new RuleError('no-feature', `${actor.name} holds no Bardic Inspiration die from a College of Valor Bard`);
  }
  if (cmd.elemental && (def || unarmed !== 'damage' || !effect(actor, 'elemental-attunement'))) throw new RuleError('no-feature', 'Only an Unarmed Strike under Elemental Attunement moves its target');
  const onHit = cmd.onHit && unarmed === 'damage' ? readyOnHit(ctx, actor, cmd.onHit, def, melee) : undefined;
  if (cmd.onHit && !onHit) throw new RuleError('not-unarmed', 'A grapple or shove deals no hit to cast a spell on');
  if (cmd.mastery !== undefined) {
    if (!hasFeature(actor, 'tactical-master')) throw new RuleError('no-feature', `${actor.name} does not have Tactical Master`);
    if (!profile.mastery) throw new RuleError('no-mastery', `${actor.name} cannot use the mastery property of ${profile.name}`);
  }
  checkCunning(actor, cmd.cunning ?? []);
  const charges = cmd.charges === undefined ? undefined : chargesAsked(actor, def, cmd.charges);

  let flurry = false;
  if (cmd.extra) {
    if (!def || !offhandFits(actor, def)) throw new RuleError('not-light', 'The extra attack needs a Light weapon');
    if (!actor.turn.lightWeapon) {
      throw new RuleError('no-light-attack', 'The extra attack follows an Attack action made with a Light weapon');
    }
    if (actor.turn.lightExtraUsed) throw new RuleError('extra-used', 'The extra attack of the Light property is once per turn');
    if (actor.hasShield) throw new RuleError('hands', `${actor.name} cannot fight with two weapons while holding a shield`);
    if (def.index === actor.turn.lightWeapon && carried!.count < 2) {
      throw new RuleError('same-weapon', 'The extra attack is made with a different Light weapon');
    }
    const first = actor.weapons?.find((w) => w.def.index === actor.turn.lightWeapon)?.def;
    const nick = [def, first].some((w) => w?.mastery === 'nick' && sheet.weaponMasteries.includes(weaponKind(w)));
    // Nick folds the extra attack into the Attack action instead of costing a Bonus Action.
    if (nick && !actor.turn.nickUsed) actor.turn.nickUsed = true;
    else spendBonus(ctx, actor);
    actor.turn.lightExtraUsed = true;
  } else if (cmd.bonus && hasFeature(actor, 'war-priest')) {
    // War Priest: one attack with a weapon or an Unarmed Strike as a Bonus Action.
    spendBonus(ctx, actor);
    spendResource(actor, 'war-priest', 'War Priest');
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'war-priest', targets: [target.id] });
  } else if (cmd.bonus && def && hasFeature(actor, 'battle-magic') && actor.turn.once.includes(SPELL_ACTION)) {
    // Battle Magic: one attack with a weapon as a Bonus Action, right after a spell that takes an action.
    spendBonus(ctx, actor);
    actor.turn.once = actor.turn.once.filter((id) => id !== SPELL_ACTION);
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'battle-magic', targets: [target.id] });
  } else if (cmd.bonus) {
    // Martial Arts: an Unarmed Strike as a Bonus Action. Flurry of Blows makes it two, or three with Heightened Focus.
    if (def || !hasFeature(actor, 'martial-arts') || !unarmored(actor)) {
      throw new RuleError('no-feature', 'The Bonus Action strike is an Unarmed Strike of a Monk without armor or a shield');
    }
    if (actor.turn.flurryLeft > 0) {
      actor.turn.flurryLeft -= 1;
      flurry = true;
    } else {
      if (cmd.flurry) {
        if (!hasFeature(actor, 'monks-focus')) throw new RuleError('no-feature', `${actor.name} does not have Flurry of Blows`);
        if (resource(actor, 'focus') < flurryCost(actor) + (cmd.stunning ? 1 : 0)) throw new RuleError('no-uses', `${actor.name} does not have the Focus Points for that`);
      }
      if (cmd.flurry) {
        beginFlurry(ctx, actor, target);
        flurry = true;
      } else {
        spendBonus(ctx, actor);
      }
    }
  } else if (cmd.hew || cmd.pole) {
    // Great Weapon Master's Hew and Polearm Master's Pole Strike: a Bonus Action attack with the weapon that earned it.
    const earned = cmd.hew ? actor.turn.hew : actor.turn.pole;
    if (!def || !melee || !ownTurn || earned !== def.index) {
      throw new RuleError('no-first-attack', cmd.hew ? 'Hew follows a Critical Hit or a kill with the same Melee weapon this turn' : 'Pole Strike follows an Attack action made with the same Quarterstaff, Spear or Heavy Reach weapon');
    }
    spendBonus(ctx, actor);
    if (cmd.hew) delete actor.turn.hew;
    else delete actor.turn.pole;
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: cmd.hew ? 'hew' : 'pole-strike', targets: [target.id] });
  } else if (cmd.telekinetic) {
    // Telekinetic Master: one weapon attack as a Bonus Action on each turn the Psi Warrior holds Telekinesis.
    if (!hasFeature(actor, 'telekinetic-master') || !def) throw new RuleError('no-feature', 'The Bonus Action attack of Telekinetic Master is a weapon attack of a Psi Warrior');
    if (!ownTurn || actor.concentration !== 'telekinesis') throw new RuleError('no-concentration', 'The attack is for a turn spent concentrating on Telekinesis');
    spendBonus(ctx, actor);
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'telekinetic-master', targets: [target.id] });
  } else if (cmd.horde) {
    // Horde Breaker: once per turn, the same weapon again at a different creature next to the first target.
    if (sheet.huntersPrey !== 'horde-breaker') throw new RuleError('no-feature', `${actor.name} does not have Horde Breaker`);
    if (!inCombat(ctx) || !ownTurn || actor.turn.hordeUsed) throw new RuleError('once-per-turn', 'Horde Breaker is once on each of your turns');
    follows(actor.turn.hordeFrom, actor.turn.attacked, 'Horde Breaker');
    // Loading: the attack is part of the action the weapon was already shot in.
    if (loads(actor, def) && actor.turn.loaded?.includes(def.index)) throw new RuleError('loading', LOADS_ONCE(def));
    actor.turn.hordeUsed = true;
  } else if (cmd.sudden) {
    // Sudden Strike: the attack a Dreadful Strike opened, at another creature next to its target.
    const from = actor.turn.suddenFrom;
    follows(from, from ? [from.target] : [], 'Sudden Strike');
    if (loads(actor, def) && actor.turn.loaded?.includes(def.index)) throw new RuleError('loading', LOADS_ONCE(def));
    delete actor.turn.suddenFrom;
  } else {
    // Loading: one shot with the weapon in an Attack action, however many attacks the action has.
    if (shotInAction(actor, def)) {
      if (reloading(actor, def)) throw new RuleError('loading', LOADS_ONCE(def));
      // Another action is there to take (Action Surge): the attacks left in this one are given up for it.
      actor.turn.attacksLeft = 0;
    }
    const begins = actor.turn.attacksLeft === 0;
    spendAttack(ctx, actor, { haste: cmd.haste === true, pact });
    if (begins) delete actor.turn.loaded;
    if (!melee && loads(actor, def)) (actor.turn.loaded ??= []).push(def.index);
    if (def && props.includes('light')) actor.turn.lightWeapon = def.index;
    if (def && melee && ownTurn && isPolearm(def) && hasFeat(actor, 'polearm-master')) actor.turn.pole = def.index;
  }
  if (cmd.technique !== undefined && !flurry) throw new RuleError('not-flurry', 'Open Hand Technique rides on a Flurry of Blows strike');

  if (melee) closeIn(ctx, actor, target, true, reach);
  if (unarmed !== 'damage') return wrestle(ctx, actor, target, unarmed);
  if (inCombat(ctx) && ownTurn) {
    actor.turn.attacked.push(target.id);
    if (def && !cmd.horde && !actor.turn.hordeFrom) actor.turn.hordeFrom = { weapon: def.index, target: target.id };
  }
  strike(ctx, actor, target, {
    ...(def ? { def } : {}),
    ...(ammo ? { ammo } : {}),
    profile,
    melee,
    twoHanded: needsTwoHands,
    extra: cmd.extra === true,
    ancestry: cmd.ancestry === true,
    attackAction: cmd.extra !== true && cmd.bonus !== true && cmd.horde !== true && cmd.sudden !== true && cmd.hew !== true && cmd.pole !== true && cmd.telekinetic !== true,
    flurry,
    ...(cmd.mastery ? { mastery: cmd.mastery } : {}),
    ...(cmd.cunning ? { cunning: cmd.cunning } : {}),
    ...(cmd.brutal ? { brutal: cmd.brutal } : {}),
    ...(cmd.brutalAlso ? { brutalAlso: cmd.brutalAlso } : {}),
    ...(cmd.quivering ? { quivering: true } : {}),
    ...(cmd.rend ? { rend: true } : {}),
    ...(cmd.stunning ? { stunning: true } : {}),
    ...(cmd.harm ? { harm: true } : {}),
    ...(cmd.push ? { push: true } : {}),
    ...(cmd.bash ? { bash: cmd.bash } : {}),
    ...(cmd.pole ? { pole: true } : {}),
    ...(cmd.technique ? { technique: cmd.technique } : {}),
    ...(onHit ? { onHit } : {}),
    ...(cmd.smite ? { smite: true } : {}),
    ...(charges ? { charges } : {}),
    ...(cmd.dreadful ? { dreadful: cmd.dreadful } : {}),
    ...(cmd.maneuver ? { maneuver: cmd.maneuver } : {}),
    ...(second ? { maneuverTarget: second } : {}),
    ...(cmd.inspired ? { inspired: true } : {}),
    ...(cmd.elemental ? { elemental: cmd.elemental } : {}),
    ...(cmd.psionic ? { psionic: cmd.psionic } : {}),
    ...(cmd.roots ? { roots: cmd.roots } : {}),
  });
}

/**
 * True Strike: one attack with a carried weapon, made with the spellcasting
 * ability when that is the better one. The weapon is the one named, or the
 * hardest-hitting one that reaches the target.
 */
function trueStrike(ctx: Ctx, actor: Combatant, target: Combatant, known: KnownSpell, weapon: string | undefined): void {
  const casting = spellNumbers(actor, known).abilityModifier;
  const usable = (actor.weapons ?? []).flatMap((carried): Strike[] => {
    const def = carried.def;
    const twoHanded = def.properties.includes('two-handed');
    if (!ready(actor, carried) || (weapon !== undefined && def.index !== weapon) || (twoHanded && actor.hasShield)) return [];
    let melee: boolean;
    try {
      melee = strikesInMelee(ctx, actor, target, def);
    } catch (error) {
      if (error instanceof RuleError) return [];
      throw error;
    }
    if (melee ? !canStepTo(ctx, actor, target, weaponReach(def.properties)) : distanceFeet(ctx.enc, actor, target) > (def.range ? carries(ctx.enc, def.range, def) : 60)) return [];
    const grip = twoHanded || (melee && bothHands(ctx.enc, actor, def));
    const own = profileOf(actor, def, grip);
    const gain = Math.max(0, casting - mod(actor, own.ability));
    const profile = gain > 0 ? { ...own, ability: known.ability, attackBonus: own.attackBonus + gain, damageModifier: own.damageModifier + gain } : own;
    return [{ def, profile, melee, twoHanded: grip, trueStrike: true }];
  });
  const score = (s: Strike): number => averageDamage(s.profile.damageDice) + s.profile.damageModifier + s.profile.attackBonus;
  const best = usable.sort((a, b) => score(b) - score(a))[0];
  if (!best) throw new RuleError('out-of-reach', `${actor.name} carries no weapon${weapon ? ` "${weapon}"` : ''} that reaches ${target.name}`);
  if (best.melee) closeIn(ctx, actor, target, true, weaponReach(best.def?.properties));
  if (best.twoHanded || noHandToSpare(ctx.enc, actor, best.def)) letGo(ctx, actor);
  ctx.events.push({ type: 'spell', casterId: actor.id, spell: known.index, name: known.name, slotLevel: 0, targets: [target.id], narrative: false });
  strike(ctx, actor, target, best);
}

const MANTLE_FEET = 30;

/**
 * What spells on the striker, or around it, do to a hit with a weapon, a limb
 * or an Unarmed Strike; `parts[0]` is the damage of the weapon itself.
 * Enlarge/Reduce: what grew with its wielder deals 1d4 more, what shrank 1d4
 * less and never less than 1. Crusader's Mantle: 1d4 Radiant for the caster
 * and its allies within 30 feet of it. Elemental Weapon: a d4 of its damage
 * type for each point of its bonus, on a hit with a weapon. Fount of
 * Moonlight: 2d6 Radiant on a melee hit.
 */
function spellsOnStrike(ctx: Ctx, actor: Combatant, parts: DamagePart[], critical: boolean, how: { melee: boolean; weapon: boolean }): void {
  const own = parts[0];
  if (!own) return;
  const elemental = how.weapon ? effect(actor, 'elemental-weapon') : undefined;
  if (elemental?.damageType) parts.push(rollDamage(ctx, { dice: `${elemental.value ?? 1}d4`, type: elemental.damageType, label: 'Elemental Weapon', critical }));
  if (how.melee && effect(actor, 'fount-of-moonlight')) parts.push(rollDamage(ctx, { dice: '2d6', type: 'radiant', label: 'Fount of Moonlight', critical }));
  if (effect(actor, 'enlarged')) parts.push(rollDamage(ctx, { dice: '1d4', type: own.type, label: 'Enlarge', critical }));
  if (effect(actor, 'reduced')) own.total = Math.max(1, own.total - ctx.rng.die(4));
  const mantled = all(ctx.enc).some((c) => effect(c, 'crusaders-mantle') && isActive(c) && !hostile(c, actor) && within(ctx.enc, c, actor, MANTLE_FEET));
  if (mantled) parts.push(rollDamage(ctx, { dice: '1d4', type: 'radiant', label: "Crusader's Mantle", critical }));
}

/* ------------------------------ monster attacks ------------------------------ */

/** Reckless Attack, decided on the first attack roll of the turn. */
function goReckless(ctx: Ctx, actor: Combatant): void {
  if (effect(actor, 'reckless')) return;
  if (!hasFeature(actor, 'reckless-attack')) throw new RuleError('no-feature', `${actor.name} does not have Reckless Attack`);
  if (!inCombat(ctx) || actor.turn.attacked.length > 0) {
    throw new RuleError('not-first-attack', 'Reckless Attack is decided on the first attack roll of the turn');
  }
  addEffect(ctx, actor, { id: 'reckless', sourceId: actor.id, until: untilStartOfNextTurn(actor) });
}

function monsterCanUse(ctx: Ctx, actor: Combatant, target: Combatant, attack: MonsterAttack): 'melee' | 'ranged' | undefined {
  if (attack.kind === 'melee' && canStepTo(ctx, actor, target, attack.reach)) return 'melee';
  if (attack.range && rangeFeet(ctx.enc, actor, target) <= attack.range.long && clearTo(ctx.enc, actor, target, 'missile')) return 'ranged';
  return undefined;
}

function monsterStrike(ctx: Ctx, actor: Combatant, target: Combatant, attack: MonsterAttack, opportunity = false): void {
  // Giant Frog, Giant Toad: no Bite with a creature in its mouth.
  if (swallowOf(actor)?.bars === attack.name && swallowedBy(ctx.enc, actor).some((c) => !c.dead)) {
    if (opportunity) return;
    throw new RuleError('mouth-full', `${actor.name} cannot use ${attack.name} while it has a creature swallowed`);
  }
  const how = opportunity ? 'melee' : monsterCanUse(ctx, actor, target, attack);
  if (!how) throw new RuleError('out-of-reach', `${target.name} is out of reach of ${actor.name}'s ${attack.name}`);
  if (how === 'melee' && !opportunity) closeIn(ctx, actor, target, true, attack.reach);
  const outcome = rollAttack(
    ctx,
    actor,
    target,
    { name: attack.name, melee: how === 'melee', bonus: attack.attackBonus, ...(strongForm(actor) ? { ability: 'str' as const } : {}), ...(how === 'ranged' && attack.range ? { range: attack.range } : {}) },
    { opportunity },
  );
  if (!outcome.hit) return;
  // The types the attack may deal in place of its own; Improved Circle Forms: a Moon Druid's Beast form deals Radiant
  // damage when that hurts more; Exceptional Training: a Beast Master's beast deals Force damage when that does.
  const master = actor.companion === 'primal' ? ctx.enc.combatants[actor.masterId ?? ''] : undefined;
  const others: DamageType[] = [...(attack.types ?? []), ...(actor.form && hasFeature(actor, 'improved-circle-forms') ? ['radiant' as const] : []), ...(master && hasFeature(master, 'exceptional-training') ? ['force' as const] : [])];
  const parts = strikeDamage(ctx.enc, actor, target, attack, outcome.advantage).map((roll) =>
    rollDamage(ctx, { dice: roll.dice, type: others.length > 0 ? bestType(target, [roll.type, ...others]) : roll.type, label: attack.name, critical: outcome.critical }),
  );
  spellsOnStrike(ctx, actor, parts, outcome.critical, { melee: how === 'melee', weapon: false });
  parts.push(...hitRiders(ctx, actor, target, outcome.critical));
  // A Druid in Beast form strikes with its claws as it would with a weapon.
  if (actor.form && !actor.form.spell) parts.push(...classStrike(ctx, actor, target, outcome.critical));
  // Lunar Form, Improved Lunar Radiance: once a turn, 2d10 Radiant damage more from a Wild Shape form's hit.
  if (actor.form && !actor.form.spell && hasFeature(actor, 'lunar-form') && oncePerTurn(actor, 'lunar-form')) {
    parts.push(rollDamage(ctx, { dice: '2d10', type: 'radiant', label: 'Lunar Radiance', critical: outcome.critical }));
  }
  const dealt = applyDamage(ctx, target, parts, { source: attack.name, sourceId: actor.id, critical: outcome.critical, attackRoll: true, melee: how === 'melee' });
  if (attack.effects) applyMonsterEffects(ctx, actor, target, attack.effects, { name: attack.name, dealt });
}

function findMonsterAttack(actor: Combatant, name: string): MonsterAttack {
  const attack = actor.attacks?.find((entry) => entry.name.toLowerCase() === name.toLowerCase());
  if (!attack) {
    throw new RuleError('no-attack', `${actor.name} has no attack "${name}". It has: ${(actor.attacks ?? []).map((a) => a.name).join(', ') || 'none'}`);
  }
  return attack;
}

/** Whether a Ranger's beast gets to a target this turn: on its 40 feet of walking, or on the 60 feet a flier covers. */
export const beastReaches = (enc: Encounter, beast: Combatant, target: Combatant): boolean => {
  const cost = closeCost(enc, beast, target, beast.attacks?.[0]?.reach);
  return cost === 0 || (cost <= beast.turn.movement && effectiveSpeed(beast) > 0);
};

/** The Primal Companion a Ranger can bid to act: in the fight, on its feet and able to act. */
export const beastOf = (enc: Encounter, ranger: Combatant): Combatant | undefined => {
  const beast = companionOf(enc, ranger, 'primal');
  return beast && isActive(beast) && !isIncapacitated(beast) ? beast : undefined;
};

/** What Exceptional Training has the beast do with its Bonus Action, and the mark of a turn in which it was bidden with one. */
export const BEAST_MOVES = ['dash', 'disengage', 'dodge', 'help'] as const;
export const BIDDEN = 'bidden';
/** The enemies the beast is near enough to, to distract them for its friends. */
export const beastHelps = (enc: Encounter, beast: Combatant): Combatant[] => all(enc).filter((c) => hostile(beast, c) && isActive(c) && present(c) && within(enc, beast, c, 5));

/** The slain beast of a Ranger who stands beside it and has not called it back yet. */
export const fallenBeast = (enc: Encounter, ranger: Combatant): Combatant | undefined =>
  effect(ranger, 'beast-returns') ? undefined : all(enc).find((c) => c.masterId === ranger.id && c.companion === 'primal' && c.dead && within(enc, ranger, c, 5));

/** The minute is over: the beast stands beside its Ranger again with all its Hit Points. */
function beastReturns(ctx: Ctx, ranger: Combatant): void {
  const due = effect(ranger, 'beast-returns');
  if (!due || ranger.dead || ctx.enc.round < (due.value ?? 0)) return;
  removeEffects(ctx, ranger, (state) => state === due);
  const beast = all(ctx.enc).find((c) => c.masterId === ranger.id && c.companion === 'primal');
  if (!beast) return;
  delete beast.gone;
  beast.dead = false;
  beast.hp = beast.hpMax;
  beast.conditions = [];
  beast.effects = [];
  arrive(ctx.enc, beast, ranger);
  ranger.companions = ranger.companions?.map((kept) => { const { hp: _slain, ...whole } = kept; return kept.kind === 'primal' ? whole : kept; });
  ctx.events.push({ type: 'summon', combatantId: ranger.id, creatureId: beast.id });
}

/** How far the creature's attacks carry: the longest range among those it shoots or throws. Undefined for one that only strikes in melee. */
export function shotRange(actor: Combatant): RangeBand | undefined {
  const bands = actor.attacks
    ? actor.attacks.flatMap((attack) => (attack.range ? [attack.range] : []))
    : (actor.weapons ?? []).flatMap((carried) => (ready(actor, carried) && (carried.def.ranged || carried.def.properties.includes('thrown')) ? [carried.def.range ?? { normal: REACH, long: REACH }] : []));
  return bands.sort((a, b) => b.long - a.long)[0];
}

/**
 * The enemy a creature would rather hit: one it is already fighting, else the
 * closest, else the weakest. On a battle map those it can strike or shoot from
 * where it stands come first, then those it can walk up to this turn, then
 * those a longer way leads to: a nearer enemy behind a wall, up a cliff or
 * held in the air waits.
 */
export function pickTarget(enc: Encounter, actor: Combatant, exclude?: string): Combatant | undefined {
  const candidates = all(enc).filter((c) => foeOf(enc, actor, c) && c.id !== exclude);
  const cost = closeCosts(enc, actor);
  const ever = closeCosts(enc, actor, ANY_WAY);
  const range = shotRange(actor)?.long ?? 0;
  /** Frightened of it: the creature will not walk up to this one, so anyone else it has to walk to comes first. */
  const dreads = (c: Combatant): boolean => actor.conditions.some((state) => state.id === 'frightened' && state.sourceId === c.id);
  const far = (c: Combatant): number => {
    const walk = cost(c, reachOf(actor));
    if (walk === 0 || (rangeFeet(enc, actor, c) <= range && clearTo(enc, actor, c))) return 0;
    return walk < Infinity ? 1 : dreads(c) ? 4 : ever(c, reachOf(actor)) < Infinity ? 2 : 3;
  };
  const score = (c: Combatant): number => 1e9 * far(c) + 1000 * distanceFeet(enc, actor, c) + c.hp;
  return candidates.sort((a, b) => score(a) - score(b))[0];
}

/**
 * What a special action is worth to a monster on these creatures: its average
 * damage and the conditions it gives, by head. A throw counts the enemy it
 * would land on, and one that swallows goes before everything.
 */
export function specialWorth(enc: Encounter, actor: Combatant, action: MonsterAction, targets: readonly Combatant[]): number {
  const damage = (action.damage ?? []).reduce((total, roll) => total + averageDamage(roll.dice), 0);
  const conditions = (action.effects ?? []).reduce((total, entry) => total + (entry.conditions?.length ?? 0), 0);
  const heads = targets.length + (action.fling && targets[0] && flingSpot(enc, actor, action, targets[0]).mark ? 1 : 0);
  return heads * (damage * 0.75 + conditions * 10) + (gulpOf(action) ? 1000 : 0);
}

function multiattack(ctx: Ctx, actor: Combatant, first: Combatant, wanted: readonly string[] = []): void {
  if (!actor.multiattack?.length) throw new RuleError('no-multiattack', `${actor.name} has no Multiattack`);
  spendAction(ctx, actor);
  let target: Combatant | undefined = first;
  let made = 0;
  /** Attacks of the routine come to so far, made or not. */
  let struck = 0;
  const limit = effect(actor, 'slow') ? 1 : Infinity;
  /** Uses the special actions that Multiattack works in this way, each of them or the one of them its sentence allows, when it is ready and has someone to use it on. */
  const specials = (how: NonNullable<MonsterAction['multiattack']>): number => {
    let used = 0;
    // (Ready as the routine starts: the roar that comes after this one waits for another turn.)
    const named = (actor.actions ?? []).filter((action) => action.multiattack === how && action.time === 'action' && specialReady(actor, action));
    // "... and uses Fling, Lightning Strike, or Swallow": one of them, the one worth most as the fight stands.
    const worth = (action: MonsterAction): number => specialWorth(ctx.enc, actor, action, specialTargets(ctx.enc, actor, action));
    const order = how === 'either' ? named.map((action) => ({ action, worth: worth(action) })).sort((a, b) => b.worth - a.worth).map((entry) => entry.action) : named;
    for (const action of order) {
      if (!isActive(actor) || made + used >= limit) continue;
      const caught = specialTargets(ctx.enc, actor, action);
      if (caught.length === 0) continue;
      try {
        useSpecial(ctx, actor, action, caught.map((c) => c.id));
        used += 1;
      } catch (error) {
        // It cannot get next to them: the attacks go on without it.
        if (!(error instanceof RuleError)) throw error;
      }
      if (how === 'replaces' || (how === 'either' && used > 0)) break;
    }
    return used;
  };
  /** "... a use of Spellcasting to cast ...": the first such spell that has someone to be cast at. */
  const spell = (how: NonNullable<MonsterAction['multiattack']>): number => {
    for (const entry of actor.spellcasting?.spells ?? []) {
      const plan = entry.multiattack === how && isActive(actor) && made < limit ? spellPlan(ctx.enc, actor, entry) : undefined;
      if (!plan) continue;
      cast(ctx, actor, planCast(actor, plan), 'multiattack');
      return 1;
    }
    return 0;
  };
  // "It can replace one attack with a use of ...": the special comes first and one attack is given up for it.
  let skip = specials('replaces') || spell('replaces');
  made += skip;
  for (const entry of actor.multiattack) {
    for (let i = 0; i < entry.count && made < limit; i++) {
      if (skip > 0) {
        skip -= 1;
        continue;
      }
      // The Game Master named whom this attack is for.
      const named = ctx.enc.combatants[wanted[struck] ?? ''];
      struck += 1;
      if (named && isActive(named) && hostile(actor, named)) target = named;
      if (!target || !isActive(target)) target = pickTarget(ctx.enc, actor);
      if (!target || !isActive(actor)) return;
      const usable = entry.options
        .map((name) => actor.attacks?.find((attack) => attack.name === name))
        .find((attack) => attack !== undefined && monsterCanUse(ctx, actor, target!, attack) !== undefined);
      if (!usable) continue;
      monsterStrike(ctx, actor, target, usable);
      made += 1;
    }
  }
  // "... and uses ...": after the attacks, on whoever they left in its grip.
  made += specials('adds') + specials('either') || spell('adds');
  if (made === 0) throw new RuleError('out-of-reach', `${first.name} is out of reach of ${actor.name}`);
}

/* ------------------------------ Legendary Actions ------------------------------ */

/** The move a Legendary Action allows: the way up to the monster's target, when its Speed (or half of it) gets it there. */
function legendaryWay(enc: Encounter, c: Combatant, option: LegendaryAction, target: Combatant | undefined): Step[] | undefined {
  if (!option.moves || !target || has(c, 'prone')) return undefined;
  const feet = option.moves === 'half' ? Math.floor(effectiveSpeed(c) / 10) * 5 : effectiveSpeed(c);
  return feet > 0 ? routeBeside(enc, c, target, feet) : undefined;
}

/** One attack of a Legendary Action. One that lets the monster move takes it to an enemy a short way off, or up to one that is near. */
function legendaryStrike(ctx: Ctx, c: Combatant, option: LegendaryAction): boolean {
  const target = pickTarget(ctx.enc, c);
  if (!target) return false;
  const usable = (): MonsterAttack | undefined =>
    (option.attack ?? []).map((name) => c.attacks?.find((attack) => attack.name === name)).find((attack) => attack !== undefined && monsterCanUse(ctx, c, target, attack) !== undefined);
  let attack = usable();
  // The move is a teleport when the stat block says so: to a square beside its target that it sees.
  const leap = option.leap !== undefined ? { feet: option.leap, sight: true } : undefined;
  const hop = !attack && leap ? landingBeside(ctx.enc, c, target, leap) : undefined;
  const way = !attack && !leap ? legendaryWay(ctx.enc, c, option, target) : undefined;
  if (!attack && !way && !hop) return false;
  ctx.events.push({ type: 'feature', combatantId: c.id, feature: option.name, targets: [target.id] });
  if (hop) teleport(ctx, c, hop, leap);
  if (way) walk(ctx, c, way, 'free');
  if (hop || way) attack = usable();
  if (attack) monsterStrike(ctx, c, target, attack);
  return true;
}

/** Takes the Legendary Action if it has someone to be used on. */
function takeLegendary(ctx: Ctx, c: Combatant, option: LegendaryAction): boolean {
  if (option.attack) return legendaryStrike(ctx, c, option);
  const special = legendarySpecial(c, option);
  if (special?.leap) {
    const spot = specialReady(c, special) ? leapSpot(ctx.enc, c, special, pickTarget(ctx.enc, c)) : undefined;
    if (spot) useSpecial(ctx, c, special, [], { at: spot });
    return spot !== undefined;
  }
  if (special) {
    const caught = specialReady(c, special) ? specialTargets(ctx.enc, c, special) : [];
    if (caught.length === 0) return false;
    // World-Shaking Movement: it goes up to its mark first, and the wave takes whoever is around it then.
    const way = legendaryWay(ctx.enc, c, option, pickTarget(ctx.enc, c));
    if (!way) useSpecial(ctx, c, special, caught.map((target) => target.id));
    else {
      walk(ctx, c, way, 'free');
      runSpecial(ctx, c, special, specialTargets(ctx.enc, c, special));
    }
    return true;
  }
  const entry = option.spell ? innateSpell(c, option.spell, 'legendary') : undefined;
  if (entry && option.own) {
    // Cloaked Flight: the spell is for itself, and it has no use for it while it has it or holds another.
    if (has(c, 'invisible') || c.concentration) return false;
    ctx.events.push({ type: 'feature', combatantId: c.id, feature: option.name, targets: [] });
    cast(ctx, c, { type: 'cast', actorId: c.id, spell: entry.spell.index, targets: [c.id] }, 'legendary');
    const way = legendaryWay(ctx.enc, c, option, pickTarget(ctx.enc, c));
    if (way && isActive(c)) walk(ctx, c, way, 'free');
    return true;
  }
  const plan = entry && spellPlan(ctx.enc, c, entry);
  if (!plan) return false;
  ctx.events.push({ type: 'feature', combatantId: c.id, feature: option.name, targets: [] });
  cast(ctx, c, planCast(c, plan), 'legendary');
  return true;
}

/**
 * Right after a creature's turn, every legendary monster but that creature may
 * take one Legendary Action. It prefers the ones it can take only once
 * between its turns, and falls back on an attack.
 */
function legendaryActions(ctx: Ctx, after: Combatant): void {
  for (const c of all(ctx.enc)) {
    if (!c.legendary || c.id === after.id || !isActive(c) || isIncapacitated(c) || effect(c, 'time-stopped') || resource(c, LEGENDARY_ACTIONS) < 1) continue;
    // The Game Master's word: none at all, or one before the others.
    if (c.legendaryWish === '') continue;
    const options = c.legendary.actions.filter((option) => !(option.once && c.legendaryTaken?.includes(option.name)));
    // (A teleport that takes it off its enemies waits until it has nothing else to do to them.)
    const flees = (entry: LegendaryAction): boolean => legendarySpecial(c, entry)?.leap !== undefined;
    const own = [...options.filter((entry) => !entry.attack && !flees(entry)), ...options.filter(flees), ...options.filter((entry) => entry.attack)];
    for (const option of [...own.filter((entry) => entry.name === c.legendaryWish), ...own.filter((entry) => entry.name !== c.legendaryWish)]) {
      const mark = ctx.events.length;
      try {
        if (!takeLegendary(ctx, c, option)) continue;
      } catch (error) {
        // It cannot be done after all, say because the monster cannot get next to its target: it tries the next one.
        if (!(error instanceof RuleError)) throw error;
        ctx.events.length = mark;
        continue;
      }
      c.resources![LEGENDARY_ACTIONS] = resource(c, LEGENDARY_ACTIONS) - 1;
      if (option.once) (c.legendaryTaken ??= []).push(option.name);
      break;
    }
  }
}

/* ------------------------------ opportunity attacks ------------------------------ */

/** The melee attack a character makes when it has no say in the matter: its hardest-hitting weapon, or a fist. */
/** The hardest-hitting of a character's weapons that pass `fits`; in melee, an Unarmed Strike when nothing beats it. */
function bestWeapon(enc: Encounter, c: Combatant, melee: boolean, fits: (def: WeaponDef) => boolean, fists = melee): Strike | undefined {
  const options: Array<{ def?: WeaponDef; profile: WeaponAttack; twoHanded: boolean }> = (c.weapons ?? [])
    .filter((w) => ready(c, w) && fits(w.def) && inHand(c, w.def) && !(w.def.properties.includes('two-handed') && c.hasShield))
    .map(({ def }) => {
      const twoHanded = def.properties.includes('two-handed') || (melee && bothHands(enc, c, def));
      return { def, profile: profileOf(c, def, twoHanded), twoHanded };
    });
  if (fists) options.push({ profile: profileOf(c, UNARMED), twoHanded: false });
  const score = (profile: WeaponAttack): number => averageDamage(profile.damageDice) + profile.damageModifier + profile.attackBonus;
  const best = options.sort((a, b) => score(b.profile) - score(a.profile))[0];
  return best && { ...(best.def ? { def: best.def } : {}), profile: best.profile, melee, twoHanded: best.twoHanded };
}

const bestMelee = (enc: Encounter, c: Combatant): Strike => bestWeapon(enc, c, true, (def) => !def.ranged)!;

/**
 * Commander's Strike: what an ally ordered to attack strikes with. A ranged or
 * thrown weapon when it has one in range and the target is not next to it,
 * otherwise its best melee attack at a target it can step up to. Undefined when
 * it cannot reach the target at all.
 */
export function orderedWeapon(enc: Encounter, ally: Combatant, target: Combatant): 'natural' | Strike | undefined {
  const reachable = closeCost(enc, ally, target) < Infinity;
  if (ally.attacks) return reachable && ally.attacks.some((attack) => attack.kind === 'melee') ? 'natural' : undefined;
  const feet = distanceFeet(enc, ally, target);
  const ranged = adjacent(enc, ally, target) || !clearTo(enc, ally, target)
    ? undefined
    : bestWeapon(enc, ally, false, (def) => (def.ranged || def.properties.includes('thrown')) && def.range !== undefined && carries(enc, def.range, def) >= feet);
  return ranged ?? (reachable ? bestMelee(enc, ally) : undefined);
}

/**
 * The melee attack a creature makes without choosing how: a monster's or a
 * Beast form's hardest-hitting natural attack, a character's best weapon.
 * Returns false when it has nothing to strike with.
 */
function reflexStrike(ctx: Ctx, attacker: Combatant, target: Combatant, opportunity = false, steps = false): boolean {
  // A strike made on the spot uses what reaches from there; one that may begin with a step up uses the best there is.
  const reaches = (reach?: number): boolean => steps || inReach(ctx.enc, attacker, target, reach);
  if (!attacker.attacks) {
    // What it carries that gets to the target from where it stands: a fist does only from 5 feet.
    const best = bestWeapon(ctx.enc, attacker, true, (def) => !def.ranged && reaches(weaponReach(def.properties)), reaches());
    if (best) strike(ctx, attacker, target, { ...best, opportunity });
    return best !== undefined;
  }
  const best = attacker.attacks
    .filter((attack) => attack.kind === 'melee' && reaches(attack.reach))
    .sort((a, b) => averageDamage(b.damage[0]?.dice ?? '0') - averageDamage(a.damage[0]?.dice ?? '0'))[0];
  if (best) monsterStrike(ctx, attacker, target, best, opportunity);
  return best !== undefined;
}

/** The Sea Druid whose Wrath of the Sea this creature can strike with: itself, or the Druid whose Oceanic Gift put the spray around it. */
export const seaDruid = (enc: Encounter, c: Combatant): Combatant | undefined => {
  const giver = enc.combatants[effect(c, 'wrath-of-the-sea')?.sourceId ?? ''];
  return giver && giver.id !== c.id ? giver : hasFeature(c, 'wrath-of-the-sea') ? c : undefined;
};
/** The creature a Druid's Oceanic Gift put its spray around. */
export const seaGift = (enc: Encounter, druid: Combatant): Combatant | undefined =>
  all(enc).find((c) => c.id !== druid.id && effect(c, 'wrath-of-the-sea')?.sourceId === druid.id);

/** Where Nature's Sanctuary can be set down: within 120 feet on ground the Druid sees, or up to 60 feet from where it stands. */
export const sanctuaryLeap = (druid: Combatant): Leap => {
  const at = effect(druid, 'natures-sanctuary')?.at;
  return at ? { feet: 60, sight: true, from: at, crowded: true } : { feet: 120, sight: true, crowded: true };
};

/** The conditions Lay on Hands takes off, by the choice that asks for it: Poisoned always, and six more with Restoring Touch. */
export const layOnHandsCures = (paladin: Combatant): Record<string, readonly ConditionId[]> => ({
  poison: ['poisoned'],
  ...(hasFeature(paladin, 'restoring-touch') ? { restore: ['blinded', 'charmed', 'deafened', 'frightened', 'paralyzed', 'stunned'] } : {}),
});

/**
 * Melee answers made with a Reaction: Berserkers hurt by a creature within 5
 * feet strike back (Retaliation), and Battle Masters strike a creature whose
 * melee attack missed them, with a Superiority Die on the damage (Riposte).
 */
function settleRetaliations(ctx: Ctx): void {
  whirlAway(ctx);
  settleDeaths(ctx);
  if (ctx.twists) settleTwists(ctx);
  watchReaches(ctx);
  for (let guard = 0; guard < 8 && ctx.retaliations?.length; guard++) {
    const queue = ctx.retaliations;
    ctx.retaliations = [];
    for (const { by, against, riposte, guardian, reach, parried, avenging, readied } of queue) {
      const answering = ctx.enc.combatants[by];
      const foe = ctx.enc.combatants[against];
      if (readied) {
        if (answering && foe) letGoAt(ctx, answering, foe);
        continue;
      }
      // A Reactive Strike is made from as far as the polearm reaches; the other answers from 5 feet.
      // Whoever was freed of a domination by the blow itself does not answer a friend for it.
      if (!answering || !foe || !hostile(answering, foe) || mayHarm(ctx.enc, answering, foe) !== undefined || !(reach || adjacent(ctx.enc, answering, foe))) continue;
      if (parried) {
        // A monster's Riposte: the parry already took its Reaction.
        if (isActive(answering) && !isIncapacitated(answering)) reflexStrike(ctx, answering, foe);
        continue;
      }
      if (!canReactNow(answering)) continue;
      if (riposte && (answering.attacks || superiority(answering) === undefined)) continue;
      const polearm = reach ? bestWeapon(ctx.enc, answering, true, (def) => isPolearm(def) && inReach(ctx.enc, answering, foe, weaponReach(def.properties))) : undefined;
      if (reach && !polearm?.def) continue;
      const asked = polearm ? 'reactive-strike' : guardian ? 'sentinel' : riposte ? 'riposte' : avenging ? undefined : 'autoRetaliation';
      if (asked && !wants(ctx, answering, asked, { when: polearm ? 'near' : riposte ? 'miss' : guardian ? 'hit' : 'hurt', by: foe, ...(riposte || asked === 'autoRetaliation' ? { target: answering } : {}) })) continue;
      answering.reactionUsed = true;
      if (polearm) {
        // Polearm Master, Reactive Strike.
        ctx.events.push({ type: 'feature', combatantId: answering.id, feature: 'reactive-strike', targets: [foe.id] });
        strike(ctx, answering, foe, polearm);
      } else if (guardian) {
        // Sentinel, Guardian: an Opportunity Attack.
        ctx.events.push({ type: 'feature', combatantId: answering.id, feature: 'sentinel', targets: [foe.id] });
        reflexStrike(ctx, answering, foe, true);
      } else if (riposte) {
        const sides = spendSuperiority(ctx, answering, 'riposte', [foe.id]);
        strike(ctx, answering, foe, { ...bestMelee(ctx.enc, answering), superiority: { label: 'Riposte', sides } });
      } else {
        ctx.events.push({ type: 'feature', combatantId: answering.id, feature: avenging ? 'soul-of-vengeance' : 'retaliation', targets: [foe.id] });
        reflexStrike(ctx, answering, foe);
      }
    }
    settleDeaths(ctx);
  }
}

/**
 * The Ready action, `near`: an enemy who has come where what is held back can
 * get to it. Called after every step of a walk, and whenever something else
 * may have moved somebody. In its own turn the creature only takes note of who
 * is there: what it walks up to itself has not come to it.
 */
function watchReaches(ctx: Ctx, mover?: Combatant): void {
  for (const c of all(ctx.enc)) {
    const held = c.readied;
    if (held?.when !== 'near' || ctx.enc.mode !== 'combat') continue;
    for (const foe of mover ? [mover] : all(ctx.enc)) {
      const there = readiedReaches(ctx.enc, c, foe, held);
      const before = held.past?.includes(foe.id) === true;
      if (there === before) continue;
      held.past = there ? [...(held.past ?? []), foe.id] : held.past!.filter((id) => id !== foe.id);
      if (there && !midTurn(ctx.enc, c) && letGoAt(ctx, c, foe)) break;
    }
  }
}

/** The weapon attack held back with the Ready action, as a strike. */
function readiedStrike(enc: Encounter, c: Combatant, held: Readied): Strike | undefined {
  if (held.weapon === 'unarmed') return bestWeapon(enc, c, true, () => false, true);
  const melee = !held.thrown && c.weapons?.find((w) => w.def.index === held.weapon)?.def.ranged === false;
  return bestWeapon(enc, c, melee, (def) => def.index === held.weapon, false);
}

/** How a spell held back is let go at an enemy: at it, and where the spell takes more at others within reach, on the area's best side. */
function readiedAim(enc: Encounter, c: Combatant, foe: Combatant, known: KnownSpell, held: Readied): Aim & { targets: string[] } | undefined {
  const spec = readiedSpec(c, known)!;
  const others = all(enc).filter((other) => other !== foe && readiedReaches(enc, c, other, held)).sort((a, b) => a.hp - b.hp);
  if (spec.type === 'area') {
    const worth = areaWorth(c, spec);
    const hit = aimArea(enc, c, spec, (caught) => (caught.includes(foe) ? 1000 + worth(caught) : 0));
    return hit && { ...hit.aim, targets: [foe, ...hit.targets.filter((target) => others.includes(target))].slice(0, spec.choose ? spec.max : undefined).map((target) => target.id) };
  }
  const count = spec.count + (spec.perSlot ?? 0) * Math.max(0, (held.level ?? 0) - known.level);
  return { targets: spec.repeat ? Array.from({ length: count }, () => foe.id) : [foe, ...others].slice(0, count).map((target) => target.id) };
}

/** Lets go of what the creature holds back with the Ready action, at the enemy that set it off. Returns whether it did: its player may let the moment pass. */
function letGoAt(ctx: Ctx, c: Combatant, foe: Combatant): boolean {
  const { enc } = ctx;
  const held = c.readied;
  if (!held || !canReactNow(c) || !readiedReaches(enc, c, foe, held)) return false;
  const known = held.spell === undefined ? undefined : c.sheet?.spells.find((spell) => spell.index === held.spell);
  const aimed = known && readiedAim(enc, c, foe, known, held);
  if (held.spell !== undefined && !aimed) return false;
  // Nothing to strike with any more (it was dropped or thrown): the moment passes, and the Reaction is kept.
  const weapon = known || c.attacks ? undefined : readiedStrike(enc, c, held);
  if (!known && !c.attacks && !weapon) return false;
  const spec = known && readiedSpec(c, known);
  const caught = spec?.type === 'area' && !spec.choose && !spec.spares && aimed ? (areaHit(enc, c, spec, aimed)?.targets ?? []).filter((target) => !hostile(c, target)) : [];
  if (ctx.decisions && c.kind === 'character' && c.side === 'party') {
    const when = held.when === 'attacks' ? 'attack' : held.when === 'casts' ? 'spell' : 'near';
    if (!askToReact(ctx.decisions, c.id, { id: 'ready', name: held.name, when, by: foe.name, ...(held.level ? { slot: held.level } : {}), ...(caught.length > 0 ? { caught: caught.map((target) => target.name) } : {}) })) return false;
  }
  delete c.readied;
  c.reactionUsed = true;
  ctx.events.push({ type: 'ready', combatantId: c.id, stage: 'taken', when: held.when, name: held.name, targetId: foe.id, ...(held.spell !== undefined ? { spell: held.spell, level: held.level ?? 0 } : {}) });
  if (known) {
    // Nothing of it was at work yet: the Concentration that held it goes over into the spell, or ends.
    if (c.concentration === known.index) delete c.concentration;
    cast(ctx, c, { type: 'cast', actorId: c.id, spell: known.index, ...aimed!, ...(held.level ? { slotLevel: held.level } : {}), ...(held.choice !== undefined ? { choice: held.choice } : {}) }, 'readied');
  } else if (c.attacks) {
    const attack = c.attacks.find((entry) => entry.name === held.weapon)!;
    monsterStrike(ctx, c, foe, attack);
  } else {
    strike(ctx, c, foe, weapon!);
  }
  return true;
}

/** The Ready action: one attack, or a spell that is cast now and held with Concentration, with everything it costs. */
function holdBack(ctx: Ctx, actor: Combatant, cmd: Extract<CombatCommand, { type: 'ready' }>): void {
  if (!ctx.enc.readyAction) throw new RuleError('no-ready', 'This table plays without the Ready action');
  if (!inCombat(ctx)) throw new RuleError('no-ready', 'The Ready action is for a fight');
  const option = readyOptions(ctx.enc, actor).find((entry) => (entry.kind === 'attack' ? entry.weapon === cmd.weapon && (entry.thrown ?? false) === (cmd.thrown ?? false) : entry.spell === cmd.spell && cmd.weapon === undefined));
  if (!option) throw new RuleError('invalid-option', `${actor.name} cannot hold "${cmd.weapon ?? cmd.spell ?? ''}" back with the Ready action`);
  if (option.kind === 'attack') {
    spendAction(ctx, actor);
    // The weapon is taken up now: what is struck with outside the turn is what the hands hold.
    const def = actor.weapons?.find((w) => w.def.index === option.weapon)?.def;
    if (def && !inHand(actor, def)) wield(ctx.enc, actor, def, { twoHanded: def.properties.includes('two-handed'), thrown: false, action: true });
    hold(ctx, actor, { when: cmd.when, weapon: option.weapon, ...(option.thrown ? { thrown: true } : {}), name: option.name });
    return;
  }
  const known = actor.sheet!.spells.find((spell) => spell.index === option.spell)!;
  if (cmd.choice !== undefined && !option.choices?.includes(cmd.choice)) throw new RuleError('invalid-choice', option.choices ? `${known.name} takes one of: ${option.choices.join(', ')}` : `${known.name} takes no choice`);
  if (known.level > 0 && actor.turn.once.includes(QUICKENED)) throw new RuleError('quickened', 'After a Quickened Spell no other spell of level 1 or higher can be cast on the same turn');
  const level = known.level === 0 ? 0 : (cmd.slotLevel ?? option.slotLevels[0]!);
  if (level > 0 && !option.slotLevels.includes(level)) throw new RuleError('no-slot', `${actor.name} has no spell slot of level ${level} or the level is too low for ${known.name}`);
  const casting = { source: known.source, name: known.name, index: known.index, ...(known.components ? { components: known.components } : {}), ...(known.unspoken ? { unspoken: true as const } : {}) };
  const silenced = castingBlocked(ctx.enc, actor, casting);
  if (silenced) throw silenced;
  handsFor(ctx.enc, actor, casting);
  spendAction(ctx, actor, true);
  if (level > 0) {
    actor.slots![level - 1]! -= 1;
    actor.turn.slotSpent = true;
    owe(actor, LEVELED);
  }
  leaveSanctuary(ctx, actor);
  hold(ctx, actor, { when: cmd.when, spell: known.index, level, ...(cmd.choice !== undefined ? { choice: cmd.choice } : {}), name: known.name });
  if (countered(ctx, actor, known, level)) {
    // Undone as it was cast: the slot comes back, as it does for any other spell.
    if (level > 0) {
      actor.slots![level - 1]! += 1;
      actor.turn.slotSpent = false;
    }
    // The Counterspell has told it all: nothing was waited for.
    delete actor.readied;
    if (actor.concentration === known.index) delete actor.concentration;
  } else {
    if (!actor.kit && known.components?.spent && actor.gp !== undefined) actor.gp = coins(actor.gp - known.components.spent);
    useUp(actor, known, { subtle: false, targets: 1 });
  }
  reveal(ctx, actor);
}

function hold(ctx: Ctx, actor: Combatant, held: Readied): void {
  loseReadied(ctx, actor);
  if (held.spell !== undefined) startConcentration(ctx, actor, held.spell);
  actor.readied = held;
  ctx.events.push({ type: 'ready', combatantId: actor.id, stage: 'set', when: held.when, name: held.name, ...(held.spell !== undefined ? { spell: held.spell, level: held.level ?? 0 } : {}) });
}

/** Opportunity Attacks on a creature that walks away: from every enemy that threatens it, or from those whose reach it leaves. */
function opportunityAttacks(ctx: Ctx, mover: Combatant, dragged: readonly Combatant[] = [], foes: readonly Combatant[] = threats(ctx.enc, mover)): void {
  if (mover.passives?.flyby) return;
  const careful = effect(mover, 'disengage') !== undefined;
  for (const foe of foes) {
    // An Opportunity Attack is for a creature its maker sees leaving.
    if (!sees(ctx.enc, foe, mover)) continue;
    // Sentinel, Guardian: the Disengage action does not keep its Opportunity Attack away.
    if (careful && !(hasFeat(foe, 'sentinel') && autoOn(foe, 'sentinel'))) continue;
    if (foe.reactionUsed || effect(foe, 'no-reactions') || effect(foe, 'no-opportunity') || effect(foe, 'time-stopped') || effect(foe, 'reeling') || effect(foe, 'slow') || effect(foe, 'confused') || dragged.includes(foe)) continue;
    if (foe.settings?.autoOpportunityAttack === false) continue;
    if (!wants(ctx, foe, 'autoOpportunityAttack', { when: 'leave', by: mover })) continue;
    if (reflexStrike(ctx, foe, mover, true)) foe.reactionUsed = true;
    if (!isActive(mover)) return;
  }
}

/** Blink: the lowest roll of the d6 that takes the caster to the Ethereal Plane. */
const BLINKS_FROM = 4;

/** The grapple, the net or the spell that holds a creature, if an action can get it out. */
const holdOf = (c: Combatant, from: Escape): ConditionState | undefined =>
  c.conditions.find((state) => state.escapeDc !== undefined && (from === 'net' ? state.id === 'restrained' && state.source === 'net' : from === 'bonds' ? state.id === 'restrained' && state.source !== 'net' : from === 'grapple' && state.id === 'grappled'));

/** What the creature could spend an action to get out of. The fire of a monster's attack goes out by itself; that of Alchemist's Fire does not. */
export const escapesOf = (c: Combatant): Escape[] =>
  ESCAPES.filter((from) =>
    from === 'burning' ? c.effects.some((state) => state.id === 'burning' && state.until === undefined) : from === 'gaseous-form' ? c.form?.spell === from : holdOf(c, from) !== undefined,
  );

/** Revelation in Flesh, Wormlike Movement: this hold gives way to 5 feet of movement. A grapple or a net leaves a Speed of 0, so what counts is what was walked before. */
export const slipsOut = (c: Combatant, from: Escape): boolean =>
  (from === 'grapple' || from === 'net') && revealed(c, 'worm') !== undefined && Math.max(c.turn.movement, c.speed - (c.turn.walked ?? 0)) >= 5;

/**
 * Whom the Help action can do something for right now, and what: distract an
 * enemy within 5 feet, try to stabilize a dying friend, or lend a hand to a
 * friend who is grappled or netted (the helper needs the skill it takes).
 */
export function helpTargets(enc: Encounter, actor: Combatant): Array<{ id: string; how: HelpKind }> {
  const skilled = (skill: 'athletics' | 'acrobatics'): boolean => actor.sheet?.skillProficiencies.includes(skill) ?? false;
  return all(enc).flatMap((c): Array<{ id: string; how: HelpKind }> => {
    if (c.id === actor.id || !present(c)) return [];
    if (hostile(actor, c)) return c.hp > 0 && adjacent(enc, actor, c) ? [{ id: c.id, how: 'distract' }] : [];
    if (!within(enc, actor, c, 5)) return [];
    if (c.hp === 0) return c.stable || c.kind !== 'character' ? [] : [{ id: c.id, how: 'stabilize' }];
    const lends = (holdOf(c, 'grapple') && (skilled('athletics') || skilled('acrobatics'))) || (holdOf(c, 'net') && skilled('athletics'));
    return lends ? [{ id: c.id, how: 'assist' }] : [];
  });
}

/** How an item is paid for. Outside a fight it costs nothing. */
function spendItemCost(ctx: Ctx, actor: Combatant, cost: ItemCost): void {
  if (cost === 'bonus') spendBonus(ctx, actor);
  else if (cost === 'attack') spendAttack(ctx, actor);
  else spendAction(ctx, actor);
}

/** Drinks, throws or otherwise uses an item from the pack. */
/**
 * The charges an attack asks its magic weapon to spend on a hit: checked
 * against what the weapon takes and has, before the d20 is rolled.
 */
function chargesAsked(actor: Combatant, def: WeaponDef | undefined, asked: number): number {
  const most = weaponCharges(actor, def);
  if (!most) throw new RuleError('invalid-option', `${def?.name ?? 'That'} has no charges to spend on a hit`);
  if (!Number.isInteger(asked) || asked < 1 || asked > most.most) {
    throw new RuleError('no-charges', `${def!.name} can spend ${most.most} charge${most.most === 1 ? '' : 's'} on this hit at most (${most.left} left)`);
  }
  return asked;
}

function useItem(ctx: Ctx, actor: Combatant, cmd: Extract<CombatCommand, { type: 'item' }>): void {
  // A power of a magic item: by its id, or the only one the item has.
  const powers = powersOf(actor).filter((power) => power.from === cmd.item);
  if (powers.length > 0) {
    const power = cmd.power === undefined && powers.length === 1 ? powers[0] : powers.find((entry) => entry.id === cmd.power);
    if (!power) throw new RuleError('unknown-item', `${powers[0]!.item} does ${powers.map((entry) => `"${entry.id}"`).join(' or ')}: name one as the power`);
    spendItemCost(ctx, actor, power.time === 'bonus' ? 'bonus' : 'action');
    usePower(ctx, actor, power, cmd.targets ?? (cmd.targetId ? [cmd.targetId] : []), { ...(cmd.at ? { at: cmd.at } : {}), ...(cmd.toward ? { toward: cmd.toward } : {}) });
    return;
  }
  // A Torch or a Lamp: lit, or put out.
  if (actor.lamp?.item === cmd.item && lampAtHand(ctx.enc, actor)) {
    spendItemCost(ctx, actor, LAMP_COST);
    ctx.events.push({ type: 'item', combatantId: actor.id, item: cmd.item, name: actor.lamp.name, targets: [], lit: toggleLamp(ctx.enc, actor) });
    return;
  }
  const use = itemUse(cmd.item);
  if (!use) throw new RuleError('unknown-item', `"${cmd.item}" is not something to use in a fight`);
  const left = actor.items?.[cmd.item] ?? 0;
  if (left < 1) throw new RuleError('no-item', `${actor.name} has no ${use.name}`);
  if (actor.form) throw new RuleError('wild-shape', `${actor.name} cannot use ${use.name} in ${actor.form.spell ? `the form of ${actor.form.name}` : 'a Beast form'}`);
  const choices = itemTargets(ctx.enc, actor, cmd.item);
  // What is used on its user alone goes to nobody else.
  const target = choices ? choices.find((c) => c.id === (cmd.targetId ?? actor.id)) : cmd.targetId === undefined || cmd.targetId === actor.id ? actor : undefined;
  if (!target || (!choices && !itemFits(actor, cmd.item))) {
    throw new RuleError('invalid-target', `${use.name} cannot be used on ${cmd.targetId ? (ctx.enc.combatants[cmd.targetId]?.name ?? cmd.targetId) : actor.name} right now`);
  }
  spendItemCost(ctx, actor, use.cost);
  if (!use.kept) actor.items![cmd.item] = left - 1;
  // Something thrown at an enemy gives the thrower away.
  if (use.aim === 'throw') reveal(ctx, actor);
  const event: Extract<CombatEvent, { type: 'item' }> = { type: 'item', combatantId: actor.id, item: cmd.item, name: use.name, targets: target.id === actor.id ? [] : [target.id] };
  ctx.events.push(event);
  const detail = applyItem(ctx, actor, target, cmd.item as UsableItem);
  if (detail) event.detail = detail;
  if (use.told) event.narrative = true;
}

/** The DC of the Wisdom (Medicine) check that stabilizes a dying creature with the Help action. */
export const STABILIZE_DC = 10;

/** How far Yolande's Regal Presence can push whoever fails its save. */
const PRESENCE_FEET = 10;

/**
 * Spells that surround their caster and hurt its enemies within so many feet:
 * `value` dice of so many `sides`, a Wisdom save for half. `topples`: whoever
 * fails also falls Prone and is pushed away.
 */
const EMANATIONS: ReadonlyArray<{ id: EffectId; name: string; type: DamageType; feet: number; sides: number; topples?: true }> = [
  { id: 'spirit-guardians', name: 'Spirit Guardians', type: 'radiant', feet: 15, sides: 8 },
  { id: 'woodland-beings', name: 'Conjure Woodland Beings', type: 'force', feet: 10, sides: 8 },
  { id: 'yolandes-regal-presence', name: "Yolande's Regal Presence", type: 'psychic', feet: 10, sides: 6, topples: true },
];

/**
 * The areas that stay on a battle map, for the screen: hazards on their
 * squares, and the emanations of spells and of monsters' auras around their
 * creatures. Empty without a map.
 */
export function lastingAreas(enc: Encounter): LastingArea[] {
  if (!enc.board) return [];
  const around = (c: Combatant, feet: number): Cell[] => areaCells(enc, c, { kind: 'emanation', feet }, {});
  const from = (c: Combatant): Pick<LastingArea, 'casterId' | 'side'> => ({ casterId: c.id, side: c.side });
  const hazards = (enc.hazards ?? []).flatMap((hazard): LastingArea[] => {
    const caster = enc.combatants[hazard.casterId];
    if (!caster || hazard.cells.length === 0) return [];
    return [{ source: hazard.spell, name: hazard.name, ...from(caster), cells: hazard.cells, who: hazard.who, ...(hazard.dice ? { damageType: hazard.type } : {}), ...(hazard.veil ? { veil: hazard.veil } : {}), ...(hazard.layers !== undefined ? { layers: hazard.layers } : {}) }];
  });
  const auras = all(enc).filter((c) => isActive(c) && c.at && present(c)).flatMap((c): LastingArea[] => [
    ...EMANATIONS.filter((aura) => effect(c, aura.id)).map((aura) => ({ source: aura.id, name: aura.name, ...from(c), cells: around(c, aura.feet), who: 'enemies' as const, damageType: aura.type })),
    ...(effect(c, 'antimagic-field') ? [{ source: 'antimagic-field', name: 'Antimagic Field', ...from(c), cells: around(c, ANTIMAGIC_FEET), who: 'all' as const }] : []),
    ...(c.actions ?? [])
      .filter((action) => (action.time === 'turn-end' || action.time === 'presence') && action.target.shape?.kind === 'emanation')
      .map((action) => ({ source: action.name, name: action.name, ...from(c), cells: around(c, action.target.shape!.feet), who: action.time === 'presence' ? ('enemies' as const) : ('all' as const), ...(action.damage?.[0] ? { damageType: action.damage[0].type } : {}) })),
  ]);
  // What stands on a square of its own: the illusion of Invoke Duplicity, the watchdog of Faithful Hound.
  const illusions = all(enc).flatMap((c) =>
    STANDING.flatMap(({ id, name, damageType, shelter }): LastingArea[] => {
      const at = effect(c, id)?.at;
      return at ? [{ source: id, name, ...from(c), cells: shelter ? blockAround(at) : [at], who: 'enemies', ...(damageType ? { damageType } : {}), ...(shelter ? { shelter } : {}) }] : [];
    }),
  );
  const walls = (enc.barriers ?? []).flatMap((barrier): LastingArea[] => {
    const caster = enc.combatants[barrier.casterId];
    return caster ? [{ source: barrier.spell, name: barrier.name, ...from(caster), cells: barrier.cells, who: 'all', wall: barrier.kind }] : [];
  });
  return [...hazards, ...auras, ...illusions, ...walls];
}

/** What the emanations around `caster` do to one enemy inside them. Returns true when there was one. */
function emanate(ctx: Ctx, caster: Combatant, c: Combatant): boolean {
  if (!hostile(caster, c) || !isActive(caster) || !isActive(c) || !present(c)) return false;
  let hit = false;
  for (const aura of EMANATIONS) {
    const state = effect(caster, aura.id);
    if (!state || c.dead || !inEmanation(ctx.enc, caster, c, aura.feet)) continue;
    hit = true;
    const saved = rollSave(ctx, c, 'wis', spellSaveDc(caster, caster.sheet?.spells.find((spell) => spell.index === aura.id)?.of), { source: aura.id });
    const part = rollDamage(ctx, { dice: `${state.value ?? 3}d${aura.sides}`, type: aura.type, label: aura.name });
    applyDamage(ctx, c, [part], { source: aura.name, sourceId: caster.id, halved: saved });
    if (aura.topples && !saved && !c.dead) {
      addCondition(ctx, c, { id: 'prone', source: aura.id, sourceId: caster.id });
      shove(ctx, c, caster, PRESENCE_FEET);
    }
  }
  return hit;
}

/** What a hazard does to a creature that failed its save, besides damage. */
function afflict(ctx: Ctx, c: Combatant, hazard: Hazard): void {
  const from = { source: hazard.spell, sourceId: hazard.casterId };
  if (hazard.causes === 'prone') addCondition(ctx, c, { id: 'prone', ...from });
  if (hazard.quake) breakConcentration(ctx, c);
  if (hazard.causes === 'restrained') {
    const lasting = ctx.enc.combatants[hazard.casterId]?.concentration === hazard.spell ? { concentrationOf: hazard.casterId } : {};
    // The spirit of Conjure Elemental holds on: the same save at the end of each turn, and its damage at the start of each.
    if (hazard.snares) addCondition(ctx, c, { id: 'restrained', ...from, ...lasting, save: { ability: hazard.save, dc: hazard.dc }, damage: { dice: hazard.snares.dice, type: hazard.type } });
    else addCondition(ctx, c, { id: 'restrained', ...from, ...lasting, escapeDc: hazard.dc });
  }
  // Prismatic Wall: the glare of it, for a minute.
  if (hazard.causes === 'blinded') addCondition(ctx, c, { id: 'blinded', ...from, until: forOneMinute(c) });
  if (hazard.causes === 'push') {
    const caster = ctx.enc.combatants[hazard.casterId];
    if (caster) shove(ctx, c, caster, GUST_FEET);
  }
  // Stinking Cloud: the creature spends this turn retching.
  if (hazard.causes === 'nausea') {
    addCondition(ctx, c, { id: 'poisoned', ...from, until: untilEndOfTurn(c) });
    addCondition(ctx, c, { id: 'incapacitated', ...from, until: untilEndOfTurn(c) });
  }
}

/**
 * Lasting areas: emanations around their caster, and hazards that fill a zone
 * or cover squares of the battle map. A creature meets them when it walks in
 * ("enter") and at the start or the end of its turn, whichever the hazard
 * says; walking in and ending the turn count once per turn together. `only`
 * narrows it to the areas a step has just taken the creature into.
 */
function areaEffects(ctx: Ctx, c: Combatant, when: 'start' | 'end' | 'enter', only?: { casters: readonly string[]; hazards: readonly Hazard[] }): void {
  if (!isActive(c) || !present(c)) return;
  const harms = (hazard: Hazard): Combatant | undefined => {
    const caster = ctx.enc.combatants[hazard.casterId];
    const reached = inHazard(c, hazard) && !(hazard.quake && flying(c));
    // A glare is nothing to walk into: it works on whoever starts a turn in it, and does nothing to an eye that sees nothing.
    const blind = hazard.causes === 'blinded' && (when !== 'start' || has(c, 'blinded'));
    return caster && acts(hazard) && reached && !blind && !c.dead && (hazard.who === 'all' || hostile(caster, c)) && !shielded(ctx.enc, caster, c, hazard.castLevel) ? caster : undefined;
  };
  /** Damage of a hazard that asks for no save. */
  const hurt = (hazard: Hazard, caster: Combatant, dice: string, type: DamageType): void => {
    applyDamage(ctx, c, [rollDamage(ctx, { dice, type, label: hazard.name })], { source: hazard.name, sourceId: caster.id });
  };
  for (const hazard of only ? only.hazards : (ctx.enc.hazards ?? [])) {
    const caster = harms(hazard);
    if (!caster) continue;
    // Thorns cut at every step, whatever else the turn has brought.
    if (when === 'enter' && hazard.perStep && !flying(c)) hurt(hazard, caster, hazard.dice, hazard.type);
    if (when === 'start' && hazard.chill) hurt(hazard, caster, hazard.chill.dice, hazard.chill.type);
  }
  if (when !== 'start' && c.turn.areaHit) return;
  let hit = false;
  if (when !== 'start') {
    for (const caster of all(ctx.enc)) if (!only || only.casters.includes(caster.id)) hit = emanate(ctx, caster, c) || hit;
  }
  for (const hazard of only ? only.hazards : (ctx.enc.hazards ?? [])) {
    const caster = harms(hazard);
    if (!caster || hazard.perStep || (hazard.endsOnly && when === 'enter')) continue;
    // A spirit that has its hands full reaches for nobody else.
    if (hazard.snares && all(ctx.enc).some((other) => other.conditions.some((state) => state.source === hazard.spell && state.sourceId === hazard.casterId))) continue;
    if (when !== 'enter' && (when === 'start') !== (hazard.atStart === true)) continue;
    // A creature the hazard already holds is not caught a second time; one that grinds goes on hurting it.
    const held = hazard.causes !== undefined && c.conditions.some((state) => state.source === hazard.spell && state.sourceId === hazard.casterId);
    if (held && !hazard.grinds) continue;
    hit = true;
    if (hazard.layers !== undefined) {
      prismaticLayers(ctx, c, hazard, caster);
      continue;
    }
    if (hazard.sure) {
      hurt(hazard, caster, hazard.dice, hazard.type);
      continue;
    }
    const against = hazard.causes === 'prone' || hazard.causes === 'restrained' || hazard.causes === 'blinded' ? { against: [hazard.causes] } : {};
    const saved = rollSave(ctx, c, hazard.save, hazard.dc, { source: hazard.spell, ...(held ? {} : against) });
    if (!saved && hazard.causes && !held) afflict(ctx, c, hazard);
    const nimble = evades(c, hazard.save);
    if (hazard.dice !== '' && !(saved && (nimble || hazard.saveNegates || circled(ctx, c)))) {
      const parts = [hazard, ...(hazard.also ? [hazard.also] : [])].map((roll) => rollDamage(ctx, { dice: roll.dice, type: roll.type, label: hazard.name }));
      const dealt = applyDamage(ctx, c, parts, { source: hazard.name, sourceId: caster.id, halved: saved || nimble });
      if (hazard.budget !== undefined) hazard.budget -= dealt;
    }
    if (hazard.shots !== undefined) hazard.shots -= 1;
    // What has a measure of damage to deal, or so many creatures to work on, is gone with the last of it.
    if ((hazard.budget ?? 1) <= 0 || (hazard.shots ?? 1) <= 0) ctx.enc.hazards = ctx.enc.hazards!.filter((entry) => entry !== hazard);
  }
  // Conjure Celestial: where its pillar sears the caster's enemies, its other light heals the caster's friends.
  if (when !== 'start') {
    for (const hazard of only ? only.hazards : (ctx.enc.hazards ?? [])) {
      const caster = ctx.enc.combatants[hazard.casterId];
      if (!hazard.mends || !caster || hostile(caster, c) || !inHazard(c, hazard) || c.hp >= c.hpMax) continue;
      hit = true;
      heal(ctx, c, rollHealing(ctx, c, hazard.mends.dice, hazard.name) + hazard.mends.modifier, { source: hazard.name, sourceId: caster.id });
    }
  }
  if (when !== 'start' && hit) c.turn.areaHit = true;
}

/**
 * What rolls away from its caster as each of the caster's turns starts
 * (Cloudkill): the area moves so many feet, straight away from the caster, and
 * works on whoever it comes over.
 */
function drift(ctx: Ctx, caster: Combatant): void {
  const { enc } = ctx;
  if (!enc.board || !caster.at) return;
  for (const hazard of [...(enc.hazards ?? [])]) {
    if (hazard.casterId !== caster.id || !hazard.drift) continue;
    const { at, shape, feet } = hazard.drift;
    const [dx, dy] = [at.x - (caster.at.x + 0.5), at.y - (caster.at.y + 0.5)];
    const far = Math.max(Math.abs(dx), Math.abs(dy));
    // Right over its caster it has no way to go.
    if (far === 0) continue;
    const steps = feet / CELL_FEET;
    const next = { x: at.x + Math.round((dx / far) * steps), y: at.y + Math.round((dy / far) * steps) };
    const outside = all(enc).filter((c) => !inHazard(c, hazard));
    hazard.drift = { at: next, shape, feet };
    hazard.cells = areaCells(enc, caster, shape, { at: next });
    for (const c of outside) {
      if (!inHazard(c, hazard)) continue;
      // It is met once a turn, and this is a new one.
      const met = c.turn.areaHit;
      c.turn.areaHit = false;
      areaEffects(ctx, c, 'enter', { casters: [], hazards: [hazard] });
      c.turn.areaHit = met;
    }
  }
}

/** Effects that stand on a square of the map, as the table is shown them. */
const STANDING: ReadonlyArray<{ id: EffectId; name: string; damageType?: DamageType; /** A Cube around the square, which shelters its side. */ shelter?: true }> = [
  { id: 'invoke-duplicity', name: 'Invoke Duplicity' },
  { id: 'faithful-hound', name: 'Faithful Hound', damageType: 'force' },
  { id: 'natures-sanctuary', name: "Nature's Sanctuary", shelter: true },
  { id: 'delayed-blast-fireball', name: 'Delayed Blast Fireball', damageType: 'fire' },
];

/** Faithful Hound: at the start of its caster's turn the watchdog bites one enemy within 5 feet of its square, the weakest of them. */
function houndBites(ctx: Ctx, caster: Combatant): void {
  const hound = effect(caster, 'faithful-hound');
  if (!hound?.at || caster.dead) return;
  const [bitten] = all(ctx.enc)
    .filter((c) => hostile(caster, c) && isActive(c) && present(c) && squareBeside(ctx.enc, c, hound.at!))
    .sort((a, b) => a.hp - b.hp);
  if (!bitten || rollSave(ctx, bitten, 'dex', hound.dc ?? 10, { source: 'faithful-hound' })) return;
  applyDamage(ctx, bitten, [rollDamage(ctx, { dice: '4d8', type: 'force', label: 'Faithful Hound' })], { source: 'Faithful Hound', sourceId: caster.id });
}

function startOfTurnEffects(ctx: Ctx, c: Combatant): void {
  monsterTurnStart(ctx, c);
  presences(ctx, c);
  // A creature a monster set alight burns for a moment longer.
  const burning = effect(c, 'burning');
  if (burning?.damage && !c.dead) {
    const part = rollDamage(ctx, { dice: burning.damage.dice, type: burning.damage.type, label: 'Burning' });
    applyDamage(ctx, c, [part], { source: 'Burning', ...(burning.sourceId ? { sourceId: burning.sourceId } : {}) });
  }
  // Storm of Vengeance: each turn its caster holds on to it, the storm does the next thing.
  const storm = effect(c, 'storm-of-vengeance');
  if (storm && isActive(c)) stormOfVengeance(ctx, c, storm);
  // Heat Metal's Disadvantage lasts until its caster's next turn.
  for (const other of all(ctx.enc)) {
    for (const state of other.effects) if (state.id === 'heated' && state.sourceId === c.id) state.value = 0;
  }
  // Maze: the creature in it looks for the way out, an Intelligence (Investigation) check; finding it ends the spell.
  const maze = effect(c, 'banished');
  if (maze?.dc !== undefined && !c.dead) {
    const modifier = c.sheet?.skills.investigation ?? c.skillBonuses?.investigation ?? mod(c, 'int');
    const proficient = c.sheet?.skillProficiencies.includes('investigation') ?? false;
    if (rollCheck(ctx, c, { name: 'investigation', modifier, dc: maze.dc, reason: 'Find the way out of the maze', proficient })) {
      removeConditions(ctx, c, (state) => state.id === 'incapacitated' && state.sourceId === maze.sourceId && state.concentrationOf === maze.concentrationOf);
      endOn(ctx, c, (state) => state === maze);
    }
  }
  // The violet ray of Prismatic Spray: whoever it blinded saves now, or is gone to another plane.
  for (const other of all(ctx.enc)) {
    const ray = other.effects.find((state) => state.id === 'prismatic-spray' && state.sourceId === c.id);
    if (!ray) continue;
    removeEffects(ctx, other, (state) => state === ray);
    if (!other.dead && !rollSave(ctx, other, 'wis', ray.dc ?? spellSaveDc(c), { source: 'prismatic-spray' })) exile(ctx, other, 'prismatic-spray');
  }
  drift(ctx, c);
  // Phantasmal Force: the phantasm goes for its victim.
  for (const other of all(ctx.enc)) {
    if (other.dead || !present(other) || !other.effects.some((state) => state.id === 'phantasmal-force' && state.sourceId === c.id)) continue;
    applyDamage(ctx, other, [rollDamage(ctx, { dice: '2d8', type: 'psychic', label: 'Phantasmal Force' })], { source: 'Phantasmal Force', sourceId: c.id });
  }
  areaEffects(ctx, c, 'start');
  houndBites(ctx, c);
  if (effect(c, 'aura-of-vitality') && isActive(c)) vitalize(ctx, c);
  // Holy Nimbus: an enemy that starts its turn in the Paladin's aura takes the Paladin's Charisma modifier plus its Proficiency Bonus in Radiant damage.
  const nimbus = c.dead ? undefined : inHostileAura(ctx.enc, c, 'holy-nimbus');
  if (nimbus) {
    const amount = Math.max(1, mod(nimbus, 'cha') + nimbus.proficiencyBonus);
    applyDamage(ctx, c, [{ label: 'Holy Nimbus', dice: String(amount), rolls: [], total: amount, type: 'radiant' }], { source: 'Holy Nimbus', sourceId: nimbus.id });
  }
  // Avenging Angel: and in the aura of that one a Wisdom save, or it is Frightened for a minute or until it is hurt.
  const angel = c.dead ? undefined : inHostileAura(ctx.enc, c, 'avenging-angel');
  if (angel && !c.conditions.some((state) => state.id === 'frightened' && state.source === 'avenging-angel') && !rollSave(ctx, c, 'wis', spellSaveDc(angel, 'paladin'), { source: 'avenging-angel', against: ['frightened'], from: angel.id })) {
    addCondition(ctx, c, { id: 'frightened', source: 'avenging-angel', sourceId: angel.id, endsOnDamage: true, until: forOneMinute(angel) });
  }
  // Elder Champion: 10 Hit Points as each turn of the Paladin starts.
  if (effect(c, 'elder-champion') && !c.dead && c.hp < c.hpMax) heal(ctx, c, ELDER_MENDS, { source: 'Elder Champion', sourceId: c.id });
  // Survivor, Heroic Rally: a Bloodied Champion on its feet has 5 + its Constitution modifier Hit Points back.
  if (hasFeature(c, 'survivor') && c.hp > 0 && c.hp <= Math.floor(c.hpMax / 2)) heal(ctx, c, Math.max(1, 5 + mod(c, 'con')), { source: 'Survivor', sourceId: c.id });
  // Regenerate: 1 Hit Point as each turn starts.
  if (effect(c, 'regenerate') && !c.dead && c.hp < c.hpMax) heal(ctx, c, 1, { source: 'Regenerate' });
  // Aura of Life: an ally at 0 Hit Points in the aura comes back with 1 Hit Point.
  if (c.hp === 0 && !c.dead && c.kind === 'character') {
    if (inSpellAura(ctx.enc, c, 'aura-of-life')) heal(ctx, c, 1, { source: 'Aura of Life' });
  }
  // Unarmed Fighting: 1d4 Bludgeoning damage to one creature the character holds in a grapple.
  const held = hasStyle(c, 'unarmed-fighting') && isActive(c) ? grappledBy(ctx.enc, c)[0] : undefined;
  if (held) applyDamage(ctx, held, [rollDamage(ctx, { dice: '1d4', type: 'bludgeoning', label: 'Unarmed Fighting' })], { source: 'Unarmed Fighting', sourceId: c.id });
  // Heroism: Temporary Hit Points at the start of each turn.
  const heroism = effect(c, 'heroism');
  if (heroism && isActive(c)) grantTempHp(ctx, c, heroism.value ?? 1, 'Heroism');
  // Searing Smite keeps burning; vines of an Ensnaring Strike keep cutting.
  const searing = effect(c, 'searing-smite');
  if (searing && !c.dead) {
    const part = rollDamage(ctx, { dice: `${searing.value ?? 1}d6`, type: 'fire', label: 'Searing Smite' });
    applyDamage(ctx, c, [part], { source: 'Searing Smite', ...(searing.sourceId ? { sourceId: searing.sourceId } : {}) });
    // The save comes right after the burn, before the creature does anything.
    if (!c.dead && searing.dc !== undefined && rollSave(ctx, c, 'con', searing.dc, { source: 'searing-smite' })) endOn(ctx, c, (state) => state === searing);
  }
  for (const state of [...c.conditions]) {
    if (!state.damage || c.dead || !c.conditions.includes(state)) continue;
    const label = state.label ?? state.source;
    const part = rollDamage(ctx, { dice: state.damage.dice, type: state.damage.type, label });
    applyDamage(ctx, c, [part], { source: label, ...(state.sourceId ? { sourceId: state.sourceId } : {}) });
  }
}

/* ------------------------------ walking on a board ------------------------------ */

/** The emanations a walker stands in and the enemies that stand in its own, as "caster>creature". */
function emanationsAround(ctx: Ctx, walker: Combatant): Set<string> {
  const pairs = new Set<string>();
  for (const aura of EMANATIONS) {
    for (const other of all(ctx.enc)) {
      if (!hostile(walker, other)) continue;
      if (effect(walker, aura.id) && inEmanation(ctx.enc, walker, other, aura.feet)) pairs.add(`${walker.id}>${other.id}`);
      if (effect(other, aura.id) && inEmanation(ctx.enc, other, walker, aura.feet)) pairs.add(`${other.id}>${walker.id}`);
    }
  }
  return pairs;
}


/** How a command aims its area on a battle map. */
const aimOfCommand = (cmd: Aim): Aim => ({ ...(cmd.at ? { at: cmd.at } : {}), ...(cmd.toward ? { toward: cmd.toward } : {}) });

/**
 * The area of a class feature or a species trait that has one, as the spells
 * describe theirs: without a battle map it catches up to `max` of those named.
 */
export function featureArea(feature: FeatureCommand, choice?: string): AreaSpec | undefined {
  switch (feature) {
    case 'breath-weapon':
      // A 15-foot Cone catches up to two creatures, a 30-foot Line one.
      return choice === 'line' ? { type: 'area', max: 1, range: 'self', shape: { kind: 'line', feet: 30, own: true } } : { type: 'area', max: 2, range: 'self', shape: { kind: 'cone', feet: 15 } };
    case 'dragons-breath':
      return { type: 'area', max: 2, range: 'self', shape: { kind: 'cone', feet: 15 } };
    case 'elemental-burst':
      return { type: 'area', max: 4, range: 120, shape: { kind: 'sphere', feet: 20 } };
    case 'lands-aid':
      return { type: 'area', max: 12, range: 60, shape: { kind: 'sphere', feet: 10 } };
    default:
      return undefined;
  }
}

/** What a step has just taken a creature into: emanations, as [caster, creature in it], and hazards. */
interface Entered {
  pairs: Array<[string, string]>;
  hazards: Hazard[];
}

/** Puts a creature on a square of the board and tells which emanations and hazards that took it into. */
function stepOnto(ctx: Ctx, c: Combatant, square: Cell): Entered {
  const before = emanationsAround(ctx, c);
  // A hazard that acts at every step is met again on each of its squares.
  const outside = (ctx.enc.hazards ?? []).filter((hazard) => hazard.perStep || !inHazard(c, hazard));
  put(ctx.enc, c, square);
  return {
    pairs: [...emanationsAround(ctx, c)].filter((pair) => !before.has(pair)).map((pair) => pair.split('>') as [string, string]),
    hazards: outside.filter((hazard) => inHazard(c, hazard)),
  };
}

/** The areas a creature has just come into act on it, and its own emanations on those it came near, once a turn each. */
function meet(ctx: Ctx, c: Combatant, entered: Entered): void {
  areaEffects(ctx, c, 'enter', { casters: entered.pairs.flatMap(([caster]) => (caster === c.id ? [] : [caster])), hazards: entered.hazards });
  for (const [caster, id] of entered.pairs) {
    const other = ctx.enc.combatants[id];
    if (caster === c.id && other && oncePerTurn(other, `emanated:${c.id}`)) emanate(ctx, c, other);
  }
}

/** How far the teleport of a class feature or a species trait takes its user. */
export function featureLeap(actor: Combatant, feature: FeatureCommand, choice?: string): Leap | undefined {
  switch (feature) {
    case 'travel-along-the-tree':
      return { ...LEAPS.near, feet: choice === 'far' ? 150 : 60 };
    case 'warping-implosion':
      return { ...LEAPS.near, feet: 120 };
    case 'telekinetic-movement':
      return { feet: PSIONIC_FEET, sight: false };
    case 'clouds-jaunt':
    case 'moonlight-step':
      return LEAPS.near;
    case 'shadow-step':
      return { ...LEAPS.near, feet: 60, ...(choice === 'focus' || choice === 'focus-stun' ? {} : { dark: true as const }) };
    case 'shadow-walk':
      return { ...LEAPS.near, feet: 120, dark: true };
    case 'arcane-charge':
    case 'blink-steps':
      return LEAPS.near;
    case 'psychic-teleportation':
      // 10 feet for each point of the Psionic Energy Die: the die counts as its middle roll.
      return { ...LEAPS.near, feet: 5 * (actor.sheet?.psionicDie ?? 6) };
    default:
      return undefined;
  }
}

/** Feet a creature has to cover on a board for its move to count as a charge. */
const CHARGE_FEET = 20;

/**
 * Walks a creature along a way on the board, square by square. An enemy whose
 * reach it leaves strikes before the step is taken, while the creature still
 * stands within reach; an emanation or a hazard it walks into acts as it
 * enters. What cuts the walk short leaves it on the square it had got to.
 * A 'free' walk costs no movement and draws no Opportunity Attacks; a
 * 'driven' one, made at another's bidding, costs none but draws them.
 * Returns whether the creature got to the end and can still act.
 *
 * The walk is told as "move" events with the squares in order. When something
 * happens on the way, the stretch walked so far is told before it.
 */
function walk(ctx: Ctx, actor: Combatant, path: readonly Step[], gait: 'own' | 'free' | 'driven' = 'own'): boolean {
  const { enc } = ctx;
  // A rider is walked by its mount, and has arrived when it is still in the saddle at the end.
  const legs = legsOf(enc, actor);
  if (legs !== actor) return walk(ctx, legs, path, gait) && actor.riding !== undefined && !isIncapacitated(actor);
  const held = grappledBy(enc, actor);
  const factor = footCost(enc, actor);
  const start = actor.at!;
  const origin = placeOf(actor);
  /** The part of the map the stretch being walked began in, and the one it has got to. */
  let from = origin;
  let reached = origin;
  let stretch: Cell[] = [];
  let trail = start;
  let feet = 0;
  const tell = (index = ctx.events.length): void => {
    const at = stretch[stretch.length - 1];
    if (!at) return;
    ctx.events.splice(index, 0, { type: 'move', combatantId: actor.id, from, to: reached, how: 'walk', at, path: stretch });
    from = reached;
    stretch = [];
  };
  /** Whatever this adds to the events happened after the stretch walked so far. */
  const then = (act: () => void): void => {
    const mark = ctx.events.length;
    act();
    if (ctx.events.length > mark) tell(mark);
  };
  // A creature that set out Prone is crawling; one that is thrown down on the way goes no further.
  const crawling = has(actor, 'prone');
  // Antilife Shell: those it keeps out as its caster sets off.
  const outside = keptOut(enc, actor);
  // Somebody holds an attack or a spell back until an enemy comes near.
  const onWatch = inCombat(ctx) && all(enc).some((c) => c.readied?.when === 'near');
  const stopped = (): boolean => !isActive(actor) || effectiveSpeed(actor) === 0 || (!crawling && has(actor, 'prone'));

  for (const step of path) {
    const here = actor.at!;
    if (gait !== 'free') {
      // A step covered by a counted Disengage (`safeStep`) uses up its feet; one that goes past them is on its own.
      const paid = (step.cost - feet) * factor;
      const safe = gait === 'own' ? effect(actor, 'disengage') : undefined;
      if (safe?.value !== undefined && safe.value < paid) removeEffects(ctx, actor, (state) => state === safe);
      const foes = leavers(enc, actor, here, step);
      if (foes.length > 0) then(() => opportunityAttacks(ctx, actor, held, foes));
      if (stopped() || !sameSquare(actor.at!, here)) break;
      if (safe?.value !== undefined) safe.value -= paid;
      if (gait === 'own' && inCombat(ctx)) spendFeet(actor, paid);
    }
    feet = step.cost;
    const entered = stepOnto(ctx, actor, step);
    if (gait !== 'free') for (const foe of comers(enc, actor, here, step)) comeInReach(ctx, actor, foe);
    trail = here;
    reached = placeOf(actor);
    stretch.push({ x: step.x, y: step.y });
    if (gait === 'own') then(() => destructiveStride(ctx, actor));
    if (onWatch) {
      then(() => watchReaches(ctx, actor));
      if (stopped() || !sameSquare(actor.at!, step)) break;
    }
    if (entered.pairs.length === 0 && entered.hazards.length === 0) continue;
    then(() => meet(ctx, actor, entered));
    if (stopped()) break;
  }

  const end = path[path.length - 1];
  const arrived = end === undefined || sameSquare(actor.at!, end);
  // Those it holds stood where it ends: they are dragged into the square it came from.
  const stoodAt = new Map(held.map((c) => [c.id, c.at!]));
  const mine = squaresOf(actor);
  for (const c of held) if (squaresOf(c).some((square) => mine.some((other) => sameSquare(square, other)))) arrive(enc, c, actor, trail);
  // Stopped on its way through someone else's square: it takes the nearest free one.
  if (!sameSquare(actor.at!, start) && settle(enc, actor)) {
    reached = placeOf(actor);
    stretch.push({ ...actor.at! });
  }
  tell();
  // The caster of an Antilife Shell has walked it over a creature it kept out: the spell ends.
  if (outside.some((c) => present(c) && within(enc, c, actor, SHELL_FEET))) endOn(ctx, actor, (state) => state.id === 'antilife-shell');
  if (!sameSquare(actor.at!, start)) {
    // Those it holds come along, into the squares it left.
    for (const c of held) {
      const stood = stoodAt.get(c.id)!;
      const was = placeOf(c);
      engagePair(enc, c, actor, trail);
      if (!sameSquare(c.at!, stood)) ctx.events.push({ type: 'move', combatantId: c.id, from: was, to: placeOf(c), how: 'walk', at: c.at!, path: [c.at!] });
    }
    if (gait === 'own' && inCombat(ctx)) {
      actor.turn.moved = true;
      // A run of 20 feet is enough of a charge.
      if (feet >= CHARGE_FEET) actor.turn.traveled = true;
    }
  }
  return arrived && !isIncapacitated(actor);
}

/** The walk a creature takes with its movement: it has to be on its feet and able to move. */
function walkAlong(ctx: Ctx, actor: Combatant, path: readonly Step[], what: string): boolean {
  spendMovement(ctx, legsOf(ctx.enc, actor), 0, what);
  return walk(ctx, actor, path);
}

boardWalk.beside = (ctx, actor, target, reach) => {
  const way = routeBeside(ctx.enc, actor, target, undefined, reach);
  return way !== undefined && walk(ctx, actor, way);
};

boardWalk.carry = (ctx, c, path, how, fell = 0, by) => {
  const mount = c.riding ? legsOf(ctx.enc, c) : undefined;
  let from = placeOf(c);
  let stretch: Cell[] = [];
  let stood = c.at;
  const tell = (): void => {
    if (stretch.length === 0) return;
    // Thrown through the air: the path holds only where it came down, and the event says how far that was.
    const flown = stood && how !== 'teleport' ? Math.max(Math.abs(stretch[0]!.x - stood.x), Math.abs(stretch[0]!.y - stood.y)) : 1;
    const feet = flown > 1 ? { feet: (flown + stretch.length - 1) * CELL_FEET } : {};
    ctx.events.push({ type: 'move', combatantId: c.id, from, to: placeOf(c), how, at: c.at!, path: stretch, ...(by ? { by } : {}), ...feet });
    from = placeOf(c);
    stood = c.at;
    stretch = [];
  };
  for (const square of path) {
    const entered = stepOnto(ctx, c, square);
    stretch.push({ x: square.x, y: square.y });
    if (entered.pairs.length === 0 && entered.hazards.length === 0) continue;
    // What it is moved through acts while it is there.
    tell();
    meet(ctx, c, entered);
    if (c.dead) return;
  }
  tell();
  // A rider that is moved leaves its mount where it stands.
  if (mount && !c.riding) ctx.events.push({ type: 'dismount', combatantId: c.id, mountId: mount.id, ...(c.at ? { at: c.at } : {}) });
  if (fell > 0) fall(ctx, c, fell);
  // A mount that is moved against its will may lose its rider.
  else if (how !== 'teleport') jolt(ctx, c);
};

boardWalk.flee = (ctx, c, from, { dash, unchased }) => {
  if (!isActive(c) || has(c, 'prone')) return;
  const way = routeFleeing(ctx.enc, c, from, effectiveSpeed(c) * (dash ? 2 : 1));
  if (way) walk(ctx, c, way, unchased ? 'free' : 'driven');
};

/** A move on a board: to a square, toward a creature, or toward a part of the map, as far as this turn's movement goes. */
function boardMove(ctx: Ctx, actor: Combatant, command: Extract<CombatCommand, { type: 'move' }>): void {
  const { enc } = ctx;
  let way: Step[] | undefined;
  if (command.to) {
    way = routeTo(enc, actor, command.to);
    if (!way) throw new RuleError('unreachable', `${actor.name} cannot get to that square this turn`);
  } else if (command.toward !== undefined) {
    const target = get(enc, command.toward);
    if (adjacent(enc, actor, target)) throw new RuleError('already-engaged', `${actor.name} is already next to ${target.name}`);
    way = routeToward(enc, actor, target);
  } else {
    throw new RuleError('no-aim', `${actor.name} walks to a square ("to") or toward a creature ("toward")`);
  }
  if (way.length === 0) throw new RuleError('no-movement', `${actor.name} cannot get any nearer this turn`);
  walkAlong(ctx, actor, way, 'move');
  // Aura of Alacrity: an ally that walks into the aura has its 10 feet at once.
  if (inCombat(ctx) && quicken(ctx, actor)) actor.turn.movement += 10;
}

/** Umbral Form: the Sorcery Points that bring it back. */
const UMBRAL_PRICE = 6;
/** Clockwork Cavalcade: the Sorcery Points that bring it back, how far its Cube reaches, the Hit Points the spirits share out, and the level of the spells they end. */
const CAVALCADE_PRICE = 7;
const CAVALCADE_FEET = 30;
const CAVALCADE_HEALS = 100;
const CAVALCADE_ENDS = 6;

/** Elder Champion: the Hit Points each turn of the Paladin starts with. */
const ELDER_MENDS = 10;
/** The spell slot that brings back a spent level 20 oath feature. */
const OATH_SLOT = 5;
/** Holy Nimbus and Avenging Angel last ten minutes. */

/** Elemental Epitome: the 20 feet Step of the Wind adds for an attuned Monk. */
const STRIDE_FEET = 20;
/** The Focus Points of the Monk's level 17 and 18 features. */
const SUPERIOR_DEFENSE_FOCUS = 3;
const CLOAK_FOCUS = 3;
const MERCY_FOCUS = 5;

/**
 * Destructive Stride: after Step of the Wind, each enemy the attuned Monk
 * comes within 5 feet of takes one roll of the Martial Arts die, once a turn,
 * of the element that hurts it most.
 */
function destructiveStride(ctx: Ctx, monk: Combatant): void {
  if (!effect(monk, 'destructive-stride') || !isActive(monk)) return;
  for (const foe of all(ctx.enc)) {
    if (!hostile(monk, foe) || !isActive(foe) || !present(foe) || !within(ctx.enc, foe, monk, 5) || !oncePerTurn(monk, `stride:${foe.id}`)) continue;
    const part = rollDamage(ctx, { dice: `1d${monk.sheet?.martialArtsDie || 6}`, type: bestType(foe, ELEMENTAL_TYPES), label: 'Destructive Stride' });
    applyDamage(ctx, foe, [part], { source: 'Destructive Stride', sourceId: monk.id });
  }
}

/** Crown of Madness, as it sits on the creature it charmed. */
const wearsCrown = (state: ConditionState): boolean => state.id === 'charmed' && state.source === 'crown-of-madness';

/**
 * Crown of Madness: before the creature moves, its action goes to a melee
 * attack against a creature its charmer picks, when one is in its reach. The
 * charmer picks an enemy of its own, the weakest first. Returns true when the
 * attack was made.
 */
function crowned(ctx: Ctx, c: Combatant): boolean {
  const crown = c.conditions.find(wearsCrown);
  const caster = crown?.sourceId ? ctx.enc.combatants[crown.sourceId] : undefined;
  if (!caster) return false;
  const victims = all(ctx.enc)
    .filter((other) => other.id !== c.id && isActive(other) && present(other) && hostile(caster, other) && mayHarm(ctx.enc, c, other) === undefined)
    .sort((a, b) => a.hp - b.hp);
  for (const victim of victims) {
    const before = ctx.events.length;
    if (!reflexStrike(ctx, c, victim)) continue;
    ctx.events.splice(before, 0, { type: 'feature', combatantId: c.id, feature: 'Crown of Madness', targets: [victim.id] });
    c.turn.actions = Math.max(0, c.turn.actions - 1);
    c.turn.actionTaken = true;
    return true;
  }
  return false;
}

/**
 * A creature that another's word or the dread of it drives, as its turn
 * starts: Command takes the whole turn, and so does the panic of an Eyebite,
 * which runs with a Dash; Compulsion takes the movement alone. Returns true
 * when nothing is left of the turn.
 */
function driven(ctx: Ctx, c: Combatant): boolean {
  const { enc } = ctx;
  const by = (id: string | undefined): Combatant | undefined => (id && enc.combatants[id] && present(enc.combatants[id]!) ? enc.combatants[id] : undefined);
  const order = effect(c, 'commanded');
  if (order) {
    const master = by(order.sourceId);
    ctx.events.push({ type: 'feature', combatantId: c.id, feature: `obeys-${order.choice ?? 'halt'}`, targets: [] });
    if (order.choice === 'grovel') addCondition(ctx, c, { id: 'prone', source: 'command', ...(order.sourceId ? { sourceId: order.sourceId } : {}) });
    if (order.choice === 'flee' && master) flee(ctx, c, master, { dash: true });
    if (order.choice === 'approach' && master && !has(c, 'prone')) {
      const way = adjacent(enc, c, master) ? [] : routeToward(enc, c, master);
      if (way.length > 0) walk(ctx, c, way, 'driven');
    }
    removeEffects(ctx, c, (state) => state === order);
    return true;
  }
  const panic = c.conditions.find((state) => state.id === 'frightened' && state.source === 'eyebite');
  const dreaded = by(panic?.sourceId);
  if (dreaded) {
    flee(ctx, c, dreaded, { dash: true });
    return true;
  }
  const compelled = c.conditions.find((state) => state.id === 'charmed' && state.source === 'compulsion');
  const compeller = by(compelled?.sourceId);
  if (compeller) {
    flee(ctx, c, compeller);
    c.turn.movement = 0;
  }
  return false;
}

/** Whoever a harpy's song has charmed walks to the singer on its turn, past enemies that strike at it on the way. */
function lured(ctx: Ctx, c: Combatant): void {
  const song = c.conditions.find((state) => state.lures);
  const singer = song?.sourceId ? ctx.enc.combatants[song.sourceId] : undefined;
  if (!singer || !present(singer) || c.hp <= 0 || !ctx.enc.board || adjacent(ctx.enc, c, singer)) return;
  if (has(c, 'prone') && effectiveSpeed(c) > 0) standUp(ctx, c);
  const way = routeToward(ctx.enc, c, singer);
  if (way.length > 0) walk(ctx, c, way, 'driven');
}

/**
 * A die at the start of the turn decides what the creature does: Confusion's
 * d10, or the d8 of whoever failed its save against a Gibbering Mouther as
 * the turn began. Returns true when the turn is lost.
 */
function bewildered(ctx: Ctx, c: Combatant): boolean {
  const babble = c.turn.addled === true;
  if (!babble && !effect(c, 'confused')) return false;
  const roll = ctx.rng.die(babble ? 8 : 10);
  // Confusion leaves the turn alone on a 9 or a 10; the d8 has no such face.
  if (roll >= 9) return false;
  // 7 or 8: one melee attack against a creature picked at random from those next to it. Lower: nothing at all.
  const near = neighbours(ctx.enc, c).filter(isActive);
  const victim = roll < 7 ? undefined : near.length > 1 ? near[ctx.rng.die(near.length) - 1] : near[0];
  // (The babble was told with the save against it.)
  if (!babble) ctx.events.push({ type: 'feature', combatantId: c.id, feature: 'confusion', targets: victim ? [victim.id] : [] });
  if (victim) reflexStrike(ctx, c, victim);
  return true;
}

/* ------------------------------ spells ------------------------------ */

/** Checks the Metamagic options a casting asks for. Nothing is paid yet. */
function readyMetamagic(enc: Encounter, actor: Combatant, cmd: Extract<CombatCommand, { type: 'cast' }>, known: KnownSpell, mechanics: SpellMechanics | undefined): MetamagicId[] {
  const wanted = [...new Set(cmd.metamagic ?? [])];
  if (wanted.length === 0) return wanted;
  for (const id of wanted) {
    if (!actor.sheet?.metamagic.includes(id)) throw new RuleError('no-feature', `${actor.name} does not know the Metamagic option "${id}"`);
    if (!metamagicFits(id, actor, known, mechanics)) throw new RuleError('invalid-metamagic', `"${id}" cannot be used on ${known.name}`);
  }
  const limit = metamagicLimit(actor);
  if (wanted.filter((id) => !JOINING_METAMAGIC.includes(id)).length > limit) {
    throw new RuleError('too-many-options', `${known.name} takes ${limit} Metamagic option${limit === 1 ? '' : 's'}, besides Empowered Spell and Seeking Spell`);
  }
  const { cost } = metamagicCost(enc, actor, wanted);
  if (resource(actor, 'sorcery-points') < cost) throw new RuleError('no-points', `${actor.name} needs ${cost} Sorcery Points for that`);
  if (wanted.includes('transmuted-spell') && !(TRANSMUTED_TYPES as readonly string[]).includes(cmd.transmute ?? '')) {
    throw new RuleError('invalid-choice', `Transmuted Spell takes one of: ${TRANSMUTED_TYPES.join(', ')}`);
  }
  return wanted;
}

/** Takes one spell slot for something other than casting a spell; the lowest there is when no level is asked for. */
function giveUpSlot(actor: Combatant, level?: number): number {
  const slot = level ?? lowestSlot(actor, 1);
  if (slot === undefined || !Number.isInteger(slot) || (actor.slots?.[slot - 1] ?? 0) < 1) {
    throw new RuleError('no-slot', `${actor.name} has no spell slot${level ? ` of level ${level}` : ''} to give up`);
  }
  actor.slots![slot - 1]! -= 1;
  return slot;
}

/**
 * Spell Thief: an Arcane Trickster that an enemy casts a spell of level 1 or
 * higher at takes its Reaction, and the caster makes an Intelligence save
 * against the Rogue's spell save DC: failing it, the spell does nothing to the
 * Rogue. A spell of a level the Rogue has slots for is stolen besides: the
 * Rogue has it prepared, its caster cannot cast it, and the feature is spent
 * until a Long Rest.
 */
function spellThief(ctx: Ctx, caster: Combatant, rogue: Combatant, known: KnownSpell): boolean {
  if (known.level < 1 || !hostile(caster, rogue) || !hasFeature(rogue, 'spell-thief') || resource(rogue, 'spell-thief') < 1 || !autoOn(rogue, 'spell-thief') || !canReactNow(rogue)) return false;
  if (!wants(ctx, rogue, 'spell-thief', { when: 'spell', by: caster, target: rogue })) return false;
  rogue.reactionUsed = true;
  ctx.events.push({ type: 'feature', combatantId: rogue.id, feature: 'spell-thief', targets: [caster.id] });
  if (rollSave(ctx, caster, 'int', spellSaveDc(rogue, 'rogue'), { source: 'spell-thief' })) return false;
  const sheet = rogue.sheet!;
  if (known.level > (rogue.slots?.length ?? 0)) return true;
  rogue.resources!['spell-thief']! -= 1;
  if (!sheet.spells.some((spell) => spell.index === known.index)) {
    const { index, name, level, school, castingTime, concentration, ritual, lasts, rolls, harms } = known;
    sheet.spells.push({ index, name, level, school, castingTime, concentration, ritual, ability: 'int', source: 'subclass', ...(lasts ? { lasts } : {}), ...(rolls ? { rolls } : {}), ...(harms ? { harms } : {}) });
    const dice = caster.spellDice?.[index];
    if (dice) rogue.spellDice = { ...rogue.spellDice, [index]: dice };
  }
  if (caster.spellcasting) caster.spellcasting.spells = caster.spellcasting.spells.filter((entry) => entry.spell.index !== known.index);
  else if (caster.sheet) caster.sheet.spells = caster.sheet.spells.filter((spell) => spell.index !== known.index);
  return true;
}

/** The item a spell is to be cast into. `plain`: the casting is one of the caster's own spells with a spell slot and nothing else to it. */
function storeNamed(ctx: Ctx, actor: Combatant, into: { key: string; holder?: string }, known: KnownSpell, plain: boolean): StoreInReach {
  if (!plain || !storable(known)) {
    throw new RuleError('invalid-option', `${known.name} cannot be cast into an item this way: it takes a spell of level 1 or higher of the caster's own, cast with a spell slot on its own turn`);
  }
  const holder = into.holder ?? actor.id;
  const store = storesInReach(ctx.enc, actor).find((entry) => entry.key === into.key && entry.holder.id === holder);
  if (!store) throw new RuleError('unknown-item', `${holder === actor.id ? actor.name : (ctx.enc.combatants[holder]?.name ?? holder)} has nothing within reach that holds spells by the key "${into.key}"`);
  return store;
}

/** Takes what a casting from a magic item costs, and returns the level it was paid for. */
function payFromItem(ctx: Ctx, actor: Combatant, lent: GearSpell, wanted: number | undefined): number {
  const level = wanted ?? lent.castLevel;
  if (!Number.isInteger(level) || level < lent.castLevel || level > lent.castLevel + lent.higher) {
    throw new RuleError('invalid-level', `${lent.item} casts ${lent.name} at level ${lent.castLevel}${lent.higher > 0 ? ` to ${lent.castLevel + lent.higher}` : ''}`);
  }
  if (lent.scroll && itemLevels(actor, lent).length === 0) throw new RuleError('no-scroll', `${actor.name} has no ${lent.item} left to read`);
  if (!itemLevels(actor, lent).includes(level)) {
    throw new RuleError('no-charges', isGearCharge(lent.pool!) ? `${lent.item} has ${resource(actor, lent.pool!)} charge${resource(actor, lent.pool!) === 1 ? '' : 's'} left: not enough for ${lent.name} at level ${level}` : `${lent.item} cannot cast ${lent.name} again before the next dawn`);
  }
  if (lent.pool) spendCharges(ctx, actor, lent.pool, lent.cost + level - lent.castLevel);
  return level;
}

/** What a turn holds after an Archfey Warlock's Enchantment or Illusion spell: a Misty Step that costs nothing (Bewitching Magic). */
export const BEWITCHING = 'bewitching-magic';

/** Overchannel fits the spell: an Evoker's own Wizard spell of level 1 or higher that deals damage. The slot it is cast with is the casting's to check. */
export const overchannels = (actor: Combatant, known: KnownSpell): boolean =>
  hasFeature(actor, 'overchannel') && known.source === 'class' && spellOf(known, 'wizard') && known.level >= 1 && known.level <= 5 && known.harms === true;

/** The d12s of Necrotic damage the next Overchannel costs the Wizard for each level of the slot: none the first time, then 2, 3, ... */
export const overchannelDice = (actor: Combatant): number => {
  const used = OVERCHANNEL_USES - resource(actor, 'overchannel');
  return used < 1 ? 0 : used + 1;
};

/**
 * Casts a spell. `during`: a monster casts it as part of its Multiattack or as
 * a Legendary Action, so the casting costs no action of its own. `readied`:
 * it was held back with the Ready action, which has paid for all of it, and is
 * let go now.
 */
function cast(ctx: Ctx, actor: Combatant, cmd: Extract<CombatCommand, { type: 'cast' }>, during?: 'multiattack' | 'legendary' | 'readied'): void {
  const divine = cmd.divine === true;
  if (divine && !hasFeature(actor, 'divine-intervention')) throw new RuleError('no-feature', `${actor.name} does not have Divine Intervention`);
  // Wish duplicates the spell: with its own slot, or through the Divine Intervention of a Cleric of level 20.
  const wish = cmd.wish === true;
  if (wish && !(divine ? wishPrayed(actor) : wishReady(actor))) {
    throw new RuleError('no-wish', divine ? `${actor.name} cannot cast Wish through Divine Intervention` : `${actor.name} needs Wish prepared and a spell slot of level ${WISH_SLOT} for it`);
  }
  // Either way the spell is not the caster's own: no components, no Metamagic, one Magic action.
  const granted = divine || wish;
  // A monster casts from its stat block: no spell slots, a count for the day where the block gives one.
  const innate = innateSpell(actor, cmd.spell, during === 'legendary' ? 'legendary' : 'turn');
  // A magic item casts with its own charges, at its own level, and with its own DC where it has one.
  // Of the spells that wait in an item, the level tells two castings of one spell apart.
  const lent = cmd.from !== undefined ? actor.sheet?.gearSpells?.find((spell) => spell.from === cmd.from && spell.index === cmd.spell && (!spell.stored || cmd.slotLevel === undefined || spell.castLevel === cmd.slotLevel)) : undefined;
  if (cmd.from !== undefined && !lent) throw new RuleError('unknown-spell', `${actor.name} has nothing that casts "${cmd.spell}" from "${cmd.from}"`);
  if (lent && (granted || cmd.metamagic?.length)) throw new RuleError('invalid-metamagic', `A spell cast from ${lent.item} is the item's own: nothing of the caster's changes it`);
  const known = lent
    ? lent
    : innate
    ? innate.spell
    : wish
    ? actor.wishSpells?.find((spell) => spell.index === cmd.spell)
    : divine
    ? (actor.divineSpells?.find((spell) => spell.index === cmd.spell) ?? actor.sheet?.spells.find((spell) => spell.index === cmd.spell && spell.source !== 'species' && spell.source !== 'feat' && spell.level >= 1 && spell.level <= 5))
    : (actor.sheet?.spells.find((spell) => spell.index === cmd.spell) ?? runningBestowed(actor).find((spell) => spell.index === cmd.spell));
  if (!known) {
    throw new RuleError('unknown-spell', wish ? `"${cmd.spell}" is not a spell Wish can duplicate` : divine ? `"${cmd.spell}" is not a Cleric spell of level 1 to 5` : `${actor.name} does not have "${cmd.spell}" prepared`);
  }
  const mechanics = SPELLS[known.index];
  // Divine Intervention and Wish ask for no Material components.
  // One that asks for them for every target is priced by their number, the caster among them (Astral Projection).
  const heads = Math.max(1, new Set([...(cmd.targets ?? []), ...(known.components?.each ? [actor.id] : [])]).size);
  const priced = granted ? undefined : costFor(known.components, heads);
  // Subtle Spell casts without the words; whether the Sorcerer can pay for it is checked with the rest of the Metamagic.
  // Psionic Sorcery: a Psionic Spell paid for with Sorcery Points takes no words and no gestures.
  const psionic = cmd.pay === 'points';
  if (psionic && !(hasFeature(actor, 'psionic-sorcery') && known.source === 'subclass' && known.level >= 1 && !cmd.free && !cmd.from && !granted && cmd.slotLevel === undefined)) {
    throw new RuleError('invalid-payment', 'Sorcery Points pay for a spell of level 1 or higher from Psionic Spells, at its own level');
  }
  const unspoken = known.unspoken || psionic || cmd.metamagic?.includes('subtle-spell');
  const way = { subtle: psionic || cmd.metamagic?.includes('subtle-spell') === true, targets: heads };
  const asks = granted ? undefined : { index: known.index };
  const casting = { source: known.source, name: known.name, ...asks, ...(priced ? { components: priced } : {}), ...(unspoken ? { unspoken: true as const } : {}), ...(mechanics?.again !== undefined && effect(actor, mechanics.again) ? { again: true as const } : {}) };
  const silenced = during === 'readied' ? undefined : castingBlocked(ctx.enc, actor, casting, way);
  if (silenced) throw silenced;
  if (during !== 'readied') handsFor(ctx.enc, actor, casting, way);
  if (mechanics?.onHit) throw new RuleError('on-hit', `${known.name} is cast when an attack hits: add it to the attack`);
  if ((mechanics?.time ?? known.castingTime) === 'reaction') {
    throw new RuleError('reaction', `${known.name} is a Reaction and cannot be cast on your turn`);
  }
  // A spell that is already running: this is its repeatable action, at the level it was cast with.
  // Cast into an item, it is a casting of its own and not the action of the one that runs.
  const running = !granted && !cmd.into && during !== 'readied' && mechanics?.again ? effect(actor, mechanics.again) : undefined;
  if (running && mechanics!.later && actor.turn.begun?.includes(known.index)) throw new RuleError('too-soon', `${known.name} can be repeated from ${actor.name}'s next turn on`);
  if (running && mechanics!.againWhen && !mechanics!.againWhen(actor)) throw new RuleError('walk-first', `${known.name} moves along once ${actor.name} has walked this turn`);
  if ((running || granted) && cmd.metamagic?.length) throw new RuleError('invalid-metamagic', 'Metamagic changes a spell as it is cast with the Sorcerer\'s own magic');
  const metamagic = readyMetamagic(ctx.enc, actor, cmd, known, mechanics);
  const using = (id: MetamagicId): boolean => metamagic.includes(id);
  // Divine Intervention and Wish cast the spell as part of one Magic action, whatever its casting time; Quickened Spell turns an action into a Bonus Action.
  const own = running ? (mechanics!.againTime ?? mechanics!.time) : during ? 'action' : (innate?.time ?? mechanics?.time ?? known.castingTime);
  // Spell Breaker: Dispel Magic takes the Bonus Action, while the Abjurer has one.
  const broken = known.index === 'dispel-magic' && !lent && spellBreaker(actor) && !actor.turn.bonusUsed && bonusBlocked(ctx, actor) === undefined;
  const time = granted ? 'action' : own === 'action' && (using('quickened-spell') || broken) ? 'bonus' : own;
  if ((time === 'minutes' || known.ritualOnly) && inCombat(ctx)) throw new RuleError('too-slow', `${known.name} takes too long to cast in combat`);
  // Quickened Spell and another spell of level 1 or higher do not share a turn, however that one is paid for.
  const leveled = known.level > 0 && !running && during !== 'readied' && inCombat(ctx);
  if (using('quickened-spell') && actor.turn.once.includes(LEVELED)) throw new RuleError('quickened', 'Quickened Spell cannot follow a spell of level 1 or higher on the same turn');
  if (leveled && actor.turn.once.includes(QUICKENED)) throw new RuleError('quickened', 'After a Quickened Spell no other spell of level 1 or higher can be cast on the same turn');

  // Cast into an item that holds spells: the slot is spent as ever, and the spell does nothing but wait there.
  const store = cmd.into ? storeNamed(ctx, actor, cmd.into, known, !lent && !innate && !granted && !running && !cmd.free && metamagic.length === 0) : undefined;

  // Bewitching Magic: the Misty Step that follows an Enchantment or Illusion spell is part of that spell's action, and costs nothing.
  const bewitched = cmd.free === true && known.index === 'misty-step' && actor.turn.once.includes(BEWITCHING) && !lent && !innate && !granted;
  let slot = 0;
  let ritual = false;
  let unbound = false;
  let castLevel = known.level;
  // What was paid for, where that is not the level of the spell: an item whose charges only add to what it does.
  let power: number | undefined;
  if (running) castLevel = running.value ?? known.level;
  else if (during === 'readied') castLevel = slot = cmd.slotLevel ?? 0;
  else if (divine) {
    spendResource(actor, 'divine-intervention', 'Divine Intervention');
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'divine-intervention', targets: [] });
    if (wish) {
      // Greater Divine Intervention: the Wish is granted, and no prayer is answered again for 2d4 Long Rests.
      const rests = ctx.rng.die(4) + ctx.rng.die(4);
      actor.waits = { ...actor.waits, 'divine-intervention': rests };
      ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'greater-divine-intervention', targets: [], roll: rests });
    }
  } else if (wish) {
    // The slot of the Wish is what the spell costs, and the spell comes as it is: at its own level.
    if (inCombat(ctx) && actor.turn.slotSpent) throw new RuleError('one-slot-per-turn', 'Only one spell slot can be spent per turn');
    actor.slots![WISH_SLOT - 1]! -= 1;
    actor.turn.slotSpent = true;
    slot = WISH_SLOT;
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: WISH, targets: [] });
  } else if (lent) {
    power = payFromItem(ctx, actor, lent, cmd.slotLevel);
    castLevel = lent.sameLevel ? lent.castLevel : power;
    if (lent.stored) takeStored(actor, lent);
    if (lent.scroll) takeScroll(actor, lent);
  } else if (innate) {
    spendInnate(actor, innate);
    castLevel = innate.level;
  } else if (known.level > 0) {
    if (cmd.free && known.atWill) {
      // An invocation's casting needs no slot. One with Shadows asks for Dim Light or Darkness: cover to hide in stands for it.
      if (known.index === 'invisibility' && !inShadow(ctx.enc, actor)) throw new RuleError('no-shadows', 'One with Shadows needs Dim Light or Darkness');
    } else if (cmd.free && known.ritual && !inCombat(ctx)) {
      // A Ritual: ten minutes longer, no slot, at the spell's own level. A fight has no time for it.
      ritual = true;
    } else if (bewitched) {
      actor.turn.once.splice(actor.turn.once.indexOf(BEWITCHING), 1);
    } else if (cmd.free) {
      if (!known.freeCast) throw new RuleError('no-free-cast', `${known.name} has no free casting`);
      // Telekinetic Master: a Psionic Energy Die pays once the casting of the day is spent.
      const pool = freePool(actor, known)!;
      unbound = known.freeUnbound === true && pool === known.freeCast;
      spendResource(actor, resource(actor, pool) < 1 && freeCastLeft(actor, known) ? 'psionic-dice' : pool, `${known.name} (free casting)`);
    } else if (psionic && !running) {
      if (resource(actor, 'sorcery-points') < known.level) throw new RuleError('no-uses', `${actor.name} needs ${known.level} Sorcery Points for ${known.name}`);
      actor.resources!['sorcery-points']! -= known.level;
      ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'psionic-sorcery', targets: [] });
    } else {
      if (known.ritualOnly) throw new RuleError('ritual-only', `${known.name} can be cast only as a Ritual`);
      const slots = actor.slots ?? [];
      const wanted = cmd.slotLevel ?? slots.findIndex((count, i) => i + 1 >= known.level && count > 0) + 1;
      if (wanted < known.level || wanted > slots.length || (slots[wanted - 1] ?? 0) < 1) {
        throw new RuleError('no-slot', `${actor.name} has no spell slot of level ${wanted > 0 ? wanted : known.level} or the level is too low for ${known.name}`);
      }
      if (inCombat(ctx) && actor.turn.slotSpent) {
        throw new RuleError('one-slot-per-turn', 'Only one spell slot can be spent per turn');
      }
      slots[wanted - 1]! -= 1;
      actor.turn.slotSpent = true;
      castLevel = slot = wanted;
    }
  }
  if (using('quickened-spell') && inCombat(ctx)) owe(actor, QUICKENED);
  if (leveled) owe(actor, LEVELED);
  // War Magic: a cantrip in place of one attack of the Attack action, once for each such action. Improved War Magic: a spell of level 1 or 2 in place of two.
  const swapped = time === 'action' && !granted && inCombat(ctx) ? attacksSwapped(actor, known.level) : 0;
  const swapMark = swapped === 2 ? SPELL_ATTACKS : CANTRIP_ATTACK;
  const forAttack = swapped > 0 && (actor.turn.attacksLeft === 0 || (actor.turn.attacksLeft >= swapped && !actor.turn.once.includes(swapMark) && !actor.turn.pactOnly));
  // Elder Champion, Swift Spells: a spell that takes an action takes the Bonus Action while that is free.
  const swift = time === 'action' && !lent && !during && inCombat(ctx) && effect(actor, 'elder-champion') !== undefined && !actor.turn.bonusUsed && bonusBlocked(ctx, actor) === undefined;
  if (during || bewitched) {
    // Multiattack, the Legendary Action or the spell before it has paid for it.
  } else if (time === 'free') {
    if (inCombat(ctx) && !oncePerTurn(actor, againMark(known.index))) throw new RuleError('once-per-turn', `${known.name} has moved this turn already`);
  } else if (time === 'bonus' || swift) spendBonus(ctx, actor);
  else if (forAttack) {
    spendAttack(ctx, actor);
    if (swapped === 2) actor.turn.attacksLeft = Math.max(0, actor.turn.attacksLeft - 1);
    actor.turn.once.push(swapMark);
  } else spendAction(ctx, actor, true);
  if (!during && time === 'action' && inCombat(ctx) && hasFeature(actor, 'battle-magic')) owe(actor, SPELL_ACTION);
  if (!during && time === 'action' && inCombat(ctx) && hasFeat(actor, 'boon-of-dimensional-travel')) owe(actor, BLINK_OWED);
  // A Spell Scroll above what its reader casts: an ability check decides whether the words hold. Failed, the spell is gone from the scroll and nothing is cast.
  if (lent?.scroll?.check !== undefined && !running) {
    const skill = lent.scroll.skill;
    const modifier = skill ? (actor.sheet?.skills[skill] ?? 0) : spellNumbers(actor, known).abilityModifier;
    const held = rollCheck(ctx, actor, { name: skill ?? known.ability, modifier, dc: lent.scroll.check, reason: READ_SCROLL, ...(skill ? { proficient: actor.sheet?.skillProficiencies.includes(skill) === true } : {}) });
    if (!held) {
      ctx.events.push({ type: 'scroll', combatantId: actor.id, item: lent.item, spell: known.name, lost: true });
      reveal(ctx, actor);
      return;
    }
  }
  // What the spell consumes of its Material components is paid from the purse; its repeated action costs nothing more.
  if (!running && during !== 'readied' && !actor.kit && priced?.spent && actor.gp !== undefined) actor.gp = coins(actor.gp - priced.spent);
  // At a table with the spell components rule the components themselves are used up, once the spell comes about: one that is countered keeps them, as it keeps its slot.
  const consume = (): void => { if (!running && !granted && during !== 'readied') useUp(actor, known, way); };
  // Beguiling Magic can follow an Enchantment or Illusion spell cast with a slot.
  const beguiles = slot > 0 && (known.school === 'enchantment' || known.school === 'illusion');
  if (beguiles && hasFeature(actor, 'beguiling-magic')) actor.turn.beguiling = true;
  // Bewitching Magic: and so can a Misty Step, when the spell took an action.
  if (beguiles && time === 'action' && !during && hasFeature(actor, 'bewitching-magic') && !actor.turn.once.includes(BEWITCHING)) actor.turn.once.push(BEWITCHING);
  // Overchannel: a Wizard spell that deals damage, cast with a slot of level 5 or lower.
  const overchannel = cmd.overchannel === true;
  if (overchannel && (!overchannels(actor, known) || slot < 1 || slot > 5 || resource(actor, 'overchannel') < 1)) {
    throw new RuleError('invalid-overchannel', `${actor.name} can Overchannel a Wizard spell that deals damage, cast with a spell slot of level 1 to 5`);
  }
  // Tamed Surge: a Sorcerer spell cast with a slot calls the entry of the Wild Magic Surge table its caster names.
  if (cmd.surge && (!hasFeature(actor, 'tamed-surge') || resource(actor, 'tamed-surge') < 1 || slot < 1 || !isSorcery(actor, known) || !TAMED_SURGES.includes(cmd.surge))) {
    throw new RuleError('invalid-surge', `${actor.name} can tame the surge of a Sorcerer spell cast with a spell slot once per Long Rest, with any entry of the table but the last`);
  }
  // Arcane Apotheosis: the dearest option costs nothing, once on each turn.
  const { waived } = metamagicCost(ctx.enc, actor, metamagic);
  if (waived) waive(actor);
  for (const id of metamagic) if (!METAMAGIC_ON_USE.includes(id) && id !== waived) actor.resources!['sorcery-points']! -= METAMAGIC[id];
  // Twinned Spell: one more target, as if the slot were a level higher.
  const up = (power ?? castLevel) - known.level + (using('twinned-spell') ? 1 : 0);
  const usedSlot = slot > 0;
  const event = {
    type: 'spell' as const,
    casterId: actor.id,
    spell: known.index,
    name: known.name,
    // A Wish has been told already: the spell it duplicates is not cast with the slot.
    slotLevel: wish ? 0 : slot,
    ...(ritual ? { ritual: true as const } : {}),
    ...(lent ? { item: { name: lent.item, level: castLevel, charges: lent.pool && isGearCharge(lent.pool) ? lent.cost + (power ?? castLevel) - lent.castLevel : 0 } } : {}),
    ...(metamagic.length > 0 ? { metamagic } : {}),
  };

  // The Ready action: what was held back until an enemy casts a spell.
  if (inCombat(ctx) && !running) for (const c of all(ctx.enc)) if (c.readied?.when === 'casts' && hostile(c, actor)) (ctx.retaliations ??= []).push({ by: c.id, against: actor.id, readied: true });

  /**
   * Counterspell: a casting with words or gestures that an enemy undoes comes
   * to nothing. What it took to cast is spent, except the spell slot.
   */
  const fizzled = (): boolean => {
    if (!inCombat(ctx) || running || during === 'readied' || divine || lent || psionic || using('subtle-spell') || !countered(ctx, actor, known, castLevel)) return false;
    if (slot > 0) {
      actor.slots![slot - 1]! += 1;
      actor.turn.slotSpent = false;
    }
    reveal(ctx, actor);
    return true;
  };

  if (store) {
    // The slot is the room the spell takes: an item that holds five levels takes no slot above the fifth.
    if (slot > store.room) throw new RuleError('no-room', `${store.store.item} has room for ${store.room} more level${store.room === 1 ? '' : 's'} of spells: not enough for ${known.name} at level ${slot}`);
    const { dc, attackBonus, abilityModifier } = spellNumbers(actor, known);
    consume();
    keepSpell(store, { spell: known.index, level: slot, ability: known.ability, mod: abilityModifier, dc, attack: attackBonus }, known, actor);
    ctx.events.push({ ...event, targets: [], narrative: false, into: { name: store.store.item, holder: store.holder.id } });
    afterSlotSpell(ctx, actor, known, slot, cmd.surge);
    reveal(ctx, actor);
    return;
  }

  // Some invocations cast their spell on the Warlock only, and some items on their bearer only.
  const selfOnly = lent ? lent.self === true : cmd.free === true && known.atWill === 'self';
  if (selfOnly && cmd.targets?.some((id) => id !== actor.id)) throw new RuleError('invalid-target', lent ? `${lent.item} casts ${known.name} on ${actor.name} alone` : `Without a spell slot, ${known.name} works on ${actor.name} alone`);
  const named = selfOnly ? [actor.id] : (cmd.targets ?? []);

  // Outside a fight a spell whose rules are all about one is cast in the story.
  if (!mechanics || (!inCombat(ctx) && !mechanics.outside)) {
    // No mechanics in the engine, or none for here: the slot is spent and the GM decides what happens.
    if (known.concentration) {
      breakConcentration(ctx, actor, !inCombat(ctx));
      actor.concentration = known.index;
    }
    // One that a fight will find at work is checked as it would be there.
    const lasting = mechanics && !inCombat(ctx) && CARRIED.has(known.index) ? mechanics : undefined;
    const taken = lasting ? spellChoices(lasting, actor) : undefined;
    const choice = taken && cmd.choice !== undefined ? cmd.choice : undefined;
    if (choice !== undefined && !taken!.includes(choice)) throw new RuleError('invalid-choice', `${known.name} takes one of: ${taken!.join(', ')}`);
    const weak = choice !== undefined && lasting!.choiceFits ? named.map((id) => get(ctx.enc, id)).find((target) => !lasting!.choiceFits!(choice, target, actor)) : undefined;
    if (weak) throw new RuleError('invalid-choice', `${weak.name} is too weak for that form: its Challenge Rating can be no higher than the target's own Challenge Rating or level`);
    ctx.events.push({ ...event, targets: named, narrative: true, ...(choice !== undefined ? { choice } : {}) });
    if (fizzled()) return;
    consume();
    wearWalls(ctx, actor, known.index, slot);
    leaveSanctuary(ctx, actor);
    afterSlotSpell(ctx, actor, known, slot, cmd.surge);
    reveal(ctx, actor);
    return;
  }
  if (mechanics.weapon) {
    const target = get(ctx.enc, cmd.targets?.[0] ?? '');
    if (!hostile(actor, target) || mayHarm(ctx.enc, actor, target) !== undefined) throw new RuleError('invalid-target', `${known.name} needs an enemy to strike`);
    return trueStrike(ctx, actor, target, known, cmd.choice);
  }

  const choices = spellChoices(mechanics, actor);
  if (choices && cmd.choice !== undefined && !choices.includes(cmd.choice)) {
    throw new RuleError('invalid-choice', `${known.name} takes one of: ${choices.join(', ')}`);
  }
  const spec = targetSpec(actor, known, mechanics, { again: running !== undefined, distant: using('distant-spell') });
  // On a battle map an area is laid where it is aimed and catches whoever stands in it.
  // (A choice of the spell may give the area another shape: the box of Forcecage.)
  const chosen = spec.type === 'area' && cmd.choice !== undefined ? spec.shapeOf?.[cmd.choice] : undefined;
  const laid = ctx.enc.board && spec.type === 'area' && spec.shape ? resolveArea(ctx, actor, known.name, chosen ? { ...spec, shape: chosen } : spec, named, aimOfCommand(cmd)) : undefined;
  const targets = laid ? laid.targets : resolveTargets(ctx, actor, known.name, spec, named, up);
  // Share Spells: a spell a Beast Master casts on itself alone works on its Primal Companion within 30 feet as well.
  const beast = hasFeature(actor, 'share-spells') && spec.type === 'creatures' && !known.harms && targets.length === 1 && targets[0] === actor ? companionOf(ctx.enc, actor, 'primal') : undefined;
  const sharing = beast && isActive(beast) && within(ctx.enc, actor, beast, 30) && (mechanics.fits?.(beast) ?? true) ? beast : undefined;
  const tooMuch = cmd.choice !== undefined && mechanics.choiceFits ? targets.find((target) => !mechanics.choiceFits!(cmd.choice!, target, actor)) : undefined;
  if (tooMuch) throw new RuleError('invalid-choice', `${tooMuch.name} is too weak for that form: its Challenge Rating can be no higher than the target's own Challenge Rating or level`);
  const unfit = running && mechanics.againFits ? targets.find((target) => !mechanics.againFits!(target, actor, ctx.enc)) : undefined;
  if (unfit) throw new RuleError('invalid-target', `${known.name} is not at work on ${unfit.name}`);
  ctx.events.push({ ...event, targets: [...new Set([...targets, ...(sharing ? [sharing] : [])].map((target) => target.id))], ...(laid ? { area: laid.cells } : {}), narrative: false });
  if (fizzled()) return;
  consume();
  // Whoever casts a spell has given up its own Sanctuary; a damaging spell aimed at a warded creature has to get past that ward.
  leaveSanctuary(ctx, actor);
  // Compelled Duel: a spell cast on another enemy ends the duel.
  endDuels(ctx, actor, targets.filter((target) => hostile(actor, target)));
  // Globe of Invulnerability: the spell does nothing to those it is cast at from outside their globe.
  for (const target of new Set(targets)) {
    if (shielded(ctx.enc, actor, target, castLevel)) ctx.events.push({ type: 'unaffected', targetId: target.id, by: 'spell', source: known.index });
  }
  const open = targets.filter((target) => !shielded(ctx.enc, actor, target, castLevel) && !spellThief(ctx, actor, target, known));
  const past = spec.type === 'creatures' && known.harms ? open.filter((target) => !turnedAway(ctx, actor, target)) : open;
  const reached = spec.type === 'creatures' && (mechanics.ranged || known.index === 'magic-missile') ? reflected(ctx, actor, past) : past;
  // Turned away from everyone it was aimed at, the spell is lost with what it cost.
  const lost = spec.type === 'creatures' && targets.length > 0 && reached.length === 0;
  const before = ctx.events.length;
  const worn = [...actor.conditions];
  const context: CastContext = {
    ctx,
    caster: actor,
    spell: known,
    targets: reached,
    castLevel,
    up,
    usedSlot,
    state: { empowered: false },
    ...spellNumbers(actor, known),
    ...(cmd.choice !== undefined ? { choice: cmd.choice } : {}),
    ...(cmd.at ? { at: cmd.at } : {}),
    ...(laid ? { area: laid.cells, aim: laid.aim } : {}),
    ...(mechanics.target.type === 'area' && mechanics.target.spares ? { spares: true } : {}),
    ...(running ? { again: true } : {}),
    ...(unbound && !known.atWill ? { unbound: true } : {}),
    ...(takesGuest(actor, known.index) && named.some((id) => id !== actor.id) ? { guests: willingNear(ctx, actor, named.filter((id) => id !== actor.id).map((id) => get(ctx.enc, id)), { feet: 5, most: 1 }, known.name) } : {}),
  };
  if (metamagic.length > 0) {
    const meta: SpellMeta = {};
    if (using('distant-spell')) meta.distant = true;
    if (using('careful-spell')) meta.careful = true;
    if (using('empowered-spell')) meta.empowered = true;
    if (using('seeking-spell')) meta.seeking = true;
    if (using('transmuted-spell')) meta.transmute = cmd.transmute!;
    if (waived) meta.waived = waived;
    context.meta = meta;
    // Heightened Spell: one target saves against the spell with Disadvantage: the enemy with the most Hit Points, never a friend.
    const pressed = reached.filter((target) => hostile(actor, target)).sort((a, b) => b.hp - a.hp || a.id.localeCompare(b.id))[0];
    if (using('heightened-spell') && pressed) {
      ctx.heightened = {
        targetId: pressed.id,
        source: known.index,
        pay: () => {
          if (waived === 'heightened-spell') return true;
          if (resource(actor, 'sorcery-points') < METAMAGIC['heightened-spell']) return false;
          actor.resources!['sorcery-points']! -= METAMAGIC['heightened-spell'];
          return true;
        },
      };
    }
  }
  const spared = sparedTargets(actor, known, reached, using('careful-spell'));
  if (spared.length > 0) ctx.spared = { source: known.index, ids: spared.map((target) => target.id) };
  // Cover is measured from the caster for a spell aimed at a creature or starting from the caster, and from its own origin for an area set down
  // elsewhere. A wall has no one point it comes from, and without a battle map nothing does.
  const origin = laid?.origin;
  const fromCaster = spec.type !== 'area' || (laid ? origin === undefined : spec.range === 'self');
  const cover = mechanics.noCover
    ? undefined
    : origin && spec.type === 'area' && spec.shape?.kind !== 'line'
      ? (target: Combatant) => coverFrom(ctx.enc, origin, target)
      : fromCaster
        ? (target: Combatant) => coverOf(ctx.enc, actor, target)
        : undefined;
  const ambush = hasFeature(actor, 'magical-ambush') && has(actor, 'invisible');
  if (!lost) {
    whileCasting(ctx, { by: actor.id, spell: known.index, level: castLevel, ambush, ...(cover ? { cover } : {}), ...(overchannel ? { maxed: true } : {}), ...(cmd.transmute ? { transmuted: true } : {}) }, () => {
      mechanics.cast(context);
      if (!sharing) return;
      // The same spell once more, on the beast: the Concentration it takes is the one already begun.
      delete actor.concentration;
      mechanics.cast({ ...context, targets: [sharing] });
    });
    // Everyone the spell was meant for saved: there is nothing to concentrate on.
    const cut = ctx.events.slice(before).filter((happened) => happened.type === 'save' && happened.source === known.index);
    if (!running && actor.concentration === known.index && cut.length > 0 && cut.every((happened) => happened.type === 'save' && happened.success) && !holdsOn(ctx.enc, actor)) breakConcentration(ctx, actor, true);
    // A Prismatic Wall of the other side may lose a layer to this spell.
    wearWalls(ctx, actor, known.index, castLevel, laid?.cells);
  }
  if (!running && mechanics.later) (actor.turn.begun ??= []).push(known.index);
  if (overchannel) {
    // The first use is safe. Each one after it burns the Wizard right after the casting: 2d12 Necrotic damage for each level of the slot, and a d12 more each time.
    const dice = overchannelDice(actor);
    actor.resources!['overchannel']! -= 1;
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'overchannel', targets: [] });
    if (dice > 0) applyDamage(ctx, actor, [rollDamage(ctx, { dice: `${dice * slot}d12`, type: 'necrotic', label: 'Overchannel' })], { source: 'Overchannel', sourceId: actor.id, unstoppable: true });
  }
  delete ctx.heightened;
  delete ctx.spared;
  // A spell that forced a save ends a Psychic Veil. And what its own casting did to the caster (the lethargy a Haste leaves) can cost it the new Concentration.
  if (ctx.events.slice(before).some((happened) => happened.type === 'save' && happened.combatantId !== actor.id)) unveil(ctx, actor);
  if (isIncapacitated(actor)) breakConcentration(ctx, actor);
  // Caught in its own spell (a Hypnotic Pattern laid over itself), the caster lost its Concentration while the spell was still at work:
  // what it did to the creatures that came after ends as well.
  const slip = ctx.events.findIndex((happened, i) => i >= before && happened.type === 'concentration' && happened.combatantId === actor.id && happened.spell === known.index && !happened.kept);
  if (slip >= 0 && !actor.concentration) {
    ctx.events.splice(slip, 1);
    actor.concentration = known.index;
    breakConcentration(ctx, actor);
  }
  // Extended Spell: Advantage on the saves that keep Concentration on it.
  if (using('extended-spell') && actor.concentration === known.index) {
    addEffect(ctx, actor, { id: 'extended-spell', sourceId: actor.id, concentrationOf: actor.id });
  }
  // Blessed Healer: a slot spell that heals someone else also heals the caster.
  const healedOthers = ctx.events.slice(before).some((event) => event.type === 'heal' && event.sourceId === actor.id && event.targetId !== actor.id);
  if (usedSlot && healedOthers && hasFeature(actor, 'blessed-healer')) {
    heal(ctx, actor, 2 + castLevel, { source: 'Blessed Healer', sourceId: actor.id });
  }
  // Improved Blessed Strikes, Potent Spellcasting: a Cleric cantrip that deals damage gives twice the Wisdom modifier in Temporary Hit Points
  // to the Cleric or a creature within 60 feet: whoever has fewer than that and is hurt the most.
  const vitality = 2 * Math.max(0, mod(actor, 'wis'));
  const stung = ctx.events.slice(before).some((event) => event.type === 'damage' && event.sourceId === actor.id && event.amount > 0);
  if (known.level === 0 && known.source === 'class' && spellOf(known, 'cleric') && stung && vitality > 0 && actor.sheet?.blessedStrikes === 'potent-spellcasting' && hasFeature(actor, 'improved-blessed-strikes')) {
    const needy = all(ctx.enc)
      .filter((c) => !hostile(actor, c) && isActive(c) && (c.tempHp ?? 0) < vitality && within(ctx.enc, actor, c, 60))
      .sort((a, b) => a.hp / a.hpMax - b.hp / b.hpMax)[0];
    if (needy) grantTempHp(ctx, needy, vitality, 'Potent Spellcasting');
  }
  // Starry Form, Chalice: a slot spell that heals also heals the most wounded friend within 30 feet, or the Druid.
  const healed = ctx.events.slice(before).some((event) => event.type === 'heal' && event.sourceId === actor.id);
  if (usedSlot && healed && effect(actor, 'starry-form')?.choice === 'chalice') {
    const wounded = all(ctx.enc)
      .filter((c) => !hostile(actor, c) && !c.dead && c.hp < c.hpMax && within(ctx.enc, c, actor, 30))
      .sort((a, b) => a.hp / a.hpMax - b.hp / b.hpMax)[0];
    if (wounded) heal(ctx, wounded, rollDamage(ctx, { dice: starDice(actor), modifier: Math.max(0, mod(actor, 'wis')), type: 'radiant', label: 'Chalice' }).total, { source: 'Starry Form', sourceId: actor.id });
  }
  afterSlotSpell(ctx, actor, known, slot, cmd.surge);
  // (An Invisibility the caster has just cast on itself is not ended by its own casting.)
  reveal(ctx, actor, worn);
}

/** What a subclass adds right after a spell cast with a spell slot, whether the engine plays the spell out or the Game Master does. */
function afterSlotSpell(ctx: Ctx, actor: Combatant, known: KnownSpell, slot: number, tamed?: WildSurge): void {
  if (slot < 1) return;
  // Arcane Ward: an Abjuration spell mends it.
  if (known.school === 'abjuration' && hasFeature(actor, 'arcane-ward')) mendWard(actor, slot);
  // Expert Divination: a Divination spell of level 2 or higher brings back a lower slot, of level 5 at most.
  if (slot >= 2 && known.school === 'divination' && hasFeature(actor, 'expert-divination') && regainSlot(actor, Math.min(slot - 1, 5)) !== undefined) {
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'expert-divination', targets: [] });
  }
  if (isSorcery(actor, known)) wildMagicSurge(ctx, actor, tamed);
  // Boon of Spell Recall, Free Casting: a d4 that shows the level of a slot of level 1 to 4 keeps the slot.
  if (slot <= FREE_CASTING_LEVELS && hasFeat(actor, 'boon-of-spell-recall') && ctx.rng.die(FREE_CASTING_LEVELS) === slot) {
    actor.slots![slot - 1]! += 1;
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'free-casting', targets: [] });
  }
}

/** Free Casting: the slot levels it can keep, and the sides of its die. */
const FREE_CASTING_LEVELS = 4;
/** Recover Vitality: the sides of the dice in its pool. */
const VITALITY_DIE = 10;

/** Flurry of Blows begins: the Bonus Action, 1 Focus Point, and the strikes that are left after the first. */
function beginFlurry(ctx: Ctx, monk: Combatant, target: Combatant): void {
  spendBonus(ctx, monk);
  monk.resources!['focus']! -= flurryCost(monk);
  monk.turn.flurryLeft = (hasFeature(monk, 'heightened-focus') ? 3 : 2) - 1;
  ctx.events.push({ type: 'feature', combatantId: monk.id, feature: 'flurry-of-blows', targets: [target.id] });
}

/** The dice of the Archer and the Chalice: 1d8, or 2d8 with Twinkling Constellations. */
const starDice = (druid: Combatant): string => (hasFeature(druid, 'twinkling-constellations') ? '2d8' : '1d8');

/** Starry Form, Archer: a ranged spell attack at a creature within 60 feet. */
function archerShot(ctx: Ctx, druid: Combatant, target: Combatant): void {
  const wis = mod(druid, 'wis');
  const outcome = rollAttack(ctx, druid, target, { name: 'Luminous Arrow', melee: false, bonus: druid.proficiencyBonus + wis, spell: true, range: { normal: 60, long: 60 } });
  if (!outcome.hit) return;
  const critical = outcome.critical ? { critical: true } : {};
  applyDamage(ctx, target, [rollDamage(ctx, { dice: starDice(druid), modifier: wis, type: 'radiant', label: 'Luminous Arrow', ...critical })], { source: 'Starry Form', sourceId: druid.id, ...critical });
}

/** Conditions Physician's Touch can end, in the order it looks for them. */
export const MENDED: readonly ConditionId[] = ['paralyzed', 'stunned', 'blinded', 'poisoned', 'deafened'];

/** Sorcery Points a shadow beast costs. */
export const ILL_OMEN_COST = 3;

/** Gives back the highest expended spell slot of a level up to `top`. Returns its level, if there was one. */
function regainSlot(actor: Combatant, top: number): number | undefined {
  const max = actor.sheet?.spellcasting?.slotsMax ?? [];
  for (let level = Math.min(top, max.length); level >= 1; level--) {
    if ((actor.slots?.[level - 1] ?? 0) >= (max[level - 1] ?? 0)) continue;
    actor.slots![level - 1] = (actor.slots![level - 1] ?? 0) + 1;
    return level;
  }
  return undefined;
}

/* ------------------------------ features ------------------------------ */

/** A Divine Smite was cast on this turn, and Inspiring Smite has not answered it yet. */
const SMITTEN = 'divine-smite';

/** Sets a creature down by magic beside another, on the free square nearest to it, and tells of it. */
function setBeside(ctx: Ctx, c: Combatant, beside: Combatant): void {
  const from = placeOf(c);
  arrive(ctx.enc, c, beside);
  if (c.at) ctx.events.push({ type: 'move', combatantId: c.id, from, to: placeOf(c), how: 'teleport', at: c.at, path: [{ x: c.at.x, y: c.at.y }] });
}

/** Spells that take one willing creature within 5 feet along: Dimension Door, and the Misty Step of a Misty Wanderer. */
export const takesGuest = (actor: Combatant, spell: string): boolean => spell === 'dimension-door' || (spell === 'misty-step' && hasFeature(actor, 'misty-wanderer'));

/** The willing creatures a teleport takes along: named by the command, on the traveller's side, up, and within `feet` of it before it goes. */
function willingNear(ctx: Ctx, actor: Combatant, guests: readonly Combatant[], limits: { feet: number; most: number }, name: string): Combatant[] {
  if (guests.length > limits.most || guests.some((guest) => guest.id === actor.id || hostile(actor, guest) || !isActive(guest) || !within(ctx.enc, actor, guest, limits.feet))) {
    throw new RuleError('invalid-target', `${name} takes along ${limits.most === 1 ? 'one willing creature' : `up to ${limits.most} willing creatures`} within ${limits.feet} feet`);
  }
  return [...guests];
}

/** After the traveller has landed: each of those it took along comes out beside it. */
function bringAlong(ctx: Ctx, actor: Combatant, guests: readonly Combatant[]): void {
  for (const guest of guests) setBeside(ctx, guest, actor);
}

/** Dazzling Footwork, Agile Strikes: a dancing Bard that spends a use of Bardic Inspiration strikes an enemy in reach with an Unarmed Strike: the one named, or the weakest. */
function agileStrike(ctx: Ctx, bard: Combatant, at?: Combatant): void {
  if (!hasFeature(bard, 'dazzling-footwork') || !unarmored(bard) || !inCombat(ctx) || isIncapacitated(bard)) return;
  const foe = at && inReach(ctx.enc, bard, at) ? at : threats(ctx.enc, bard).filter((c) => isActive(c) && inReach(ctx.enc, bard, c) && mayHarm(ctx.enc, bard, c) === undefined).sort((a, b) => a.hp - b.hp || a.id.localeCompare(b.id))[0];
  if (!foe || !hostile(bard, foe) || !isActive(foe)) return;
  ctx.events.push({ type: 'feature', combatantId: bard.id, feature: 'agile-strikes', targets: [foe.id] });
  strike(ctx, bard, foe, { profile: profileOf(bard, UNARMED, false), melee: true, twoHanded: false });
}

/** Vitality of the Tree, Life-Giving Force: Temporary Hit Points that last no longer than the Rage they came from. */
function lendLife(ctx: Ctx, barbarian: Combatant, target: Combatant, amount: number): void {
  if (amount <= target.tempHp) return;
  grantTempHp(ctx, target, amount, 'Vitality of the Tree');
  addEffect(ctx, target, { id: 'vitality-of-the-tree', sourceId: barbarian.id });
}

/** Aura of Alacrity: an ally in the aura of a Paladin of Glory has 10 feet more Speed until the end of its next turn. True when that is new to it. */
function quicken(ctx: Ctx, c: Combatant): boolean {
  const paladin = all(ctx.enc).find((other) => other.id !== c.id && hasFeature(other, 'aura-of-alacrity') && !hostile(other, c) && !isIncapacitated(other) && isActive(other) && within(ctx.enc, other, c, auraFeet(other)));
  if (!paladin || !isActive(c)) return false;
  const running = effect(c, 'alacrity');
  const until = untilEndOfNextTurn(ctx, c);
  if (running) {
    running.until = until;
    return false;
  }
  addEffect(ctx, c, { id: 'alacrity', sourceId: paladin.id, until });
  return true;
}

/**
 * What the new subclasses do as a turn starts, before its movement is counted:
 * Guarded Mind, Life-Giving Force, Aura of Alacrity and Branches of the Tree.
 */
function subclassTurnStart(ctx: Ctx, c: Combatant): void {
  if (c.dead) return;
  // Guarded Mind: a Psi Warrior that starts its turn Charmed or Frightened spends a Psionic Energy Die and is neither.
  const gripped = (state: ConditionState): boolean => state.id === 'charmed' || state.id === 'frightened';
  if (hasFeature(c, 'psi-guarded-mind') && c.conditions.some(gripped) && resource(c, 'psionic-dice') > 0 && autoOn(c, 'psi-guarded-mind') && c.hp > 0) {
    c.resources!['psionic-dice']! -= 1;
    ctx.events.push({ type: 'feature', combatantId: c.id, feature: 'psi-guarded-mind', targets: [] });
    freeThralls(ctx);
    removeConditions(ctx, c, gripped);
    freeThralls(ctx);
  }
  // Life-Giving Force: a raging Barbarian of the World Tree lends Rage Damage d6s of Temporary Hit Points to the ally within 10 feet that has the fewest.
  if (hasFeature(c, 'vitality-of-the-tree') && raging(c) && isActive(c) && autoOn(c, 'vitality-of-the-tree')) {
    const ally = all(ctx.enc)
      .filter((other) => other.id !== c.id && !hostile(c, other) && isActive(other) && present(other) && within(ctx.enc, c, other, 10))
      .sort((a, b) => a.tempHp - b.tempHp || a.hp / a.hpMax - b.hp / b.hpMax || a.id.localeCompare(b.id))[0];
    if (ally) {
      let amount = 0;
      for (let n = 0; n < (c.sheet?.rageDamage ?? 2); n += 1) amount += ctx.rng.die(6);
      ctx.events.push({ type: 'feature', combatantId: c.id, feature: 'vitality-of-the-tree', targets: [ally.id] });
      lendLife(ctx, c, ally, amount);
    }
  }
  quicken(ctx, c);
  // Branches of the Tree: a raging Barbarian pulls an enemy that starts its turn within 30 feet, and not already beside it, to its side with its Reaction; the enemy stays there this turn.
  const tree = all(ctx.enc).find(
    (barbarian) =>
      hasFeature(barbarian, 'branches-of-the-tree') && raging(barbarian) && hostile(barbarian, c) && autoOn(barbarian, 'branches-of-the-tree') && canReactNow(barbarian) && isActive(barbarian) &&
      within(ctx.enc, barbarian, c, 30) && !adjacent(ctx.enc, barbarian, c) && sees(ctx.enc, barbarian, c),
  );
  if (tree && isActive(c) && present(c) && ctx.enc.board) {
    tree.reactionUsed = true;
    ctx.events.push({ type: 'feature', combatantId: tree.id, feature: 'branches-of-the-tree', targets: [c.id] });
    if (!rollSave(ctx, c, 'str', featDc(tree, 'str'), { source: 'branches-of-the-tree', from: tree.id })) {
      setBeside(ctx, c, tree);
      addEffect(ctx, c, { id: 'halted', sourceId: tree.id, until: { at: 'end', of: c.id, turns: 1 } });
    }
  }
}

/** Whether the attacker, as its hit lands, puts the College of Valor's die it holds on the damage. Nobody spends it unasked. */
function offersInspiration(ctx: Ctx, actor: Combatant, target: Combatant): boolean {
  const bard = ctx.enc.combatants[effect(actor, 'inspired')?.sourceId ?? ''];
  if (!bard || !hasFeature(bard, 'combat-inspiration') || !isAsked(ctx, actor, 'combat-inspiration') || !oncePerTurn(actor, 'inspired-hit')) return false;
  return wants(ctx, actor, 'combat-inspiration', { when: 'struck', by: actor, target });
}

/**
 * Inspiring Movement: as an enemy ends its turn within 5 feet of a dancing
 * Bard, the Bard spends its Reaction and a use of Bardic Inspiration, strikes
 * (Agile Strikes) and steps half its Speed away; a badly hurt ally within 30
 * feet that is in an enemy's reach steps away with its own Reaction. Nobody
 * draws an Opportunity Attack.
 */
function inspiringMovement(ctx: Ctx, c: Combatant): void {
  if (!isActive(c) || !ctx.enc.board) return;
  const bard = all(ctx.enc).find(
    (other) =>
      hasFeature(other, 'inspiring-movement') && hostile(other, c) && autoOn(other, 'inspiring-movement') && canReactNow(other) && isActive(other) && resource(other, 'bardic-inspiration') > 0 &&
      within(ctx.enc, other, c, 5) && sees(ctx.enc, other, c) && effectiveSpeed(other) > 0,
  );
  if (!bard || !wants(ctx, bard, 'inspiring-movement', { when: 'ended', by: c })) return;
  bard.reactionUsed = true;
  bard.resources!['bardic-inspiration']! -= 1;
  const ally = all(ctx.enc)
    .filter((other) => other.id !== bard.id && !hostile(bard, other) && isActive(other) && canReactNow(other) && other.hp * 2 < other.hpMax && within(ctx.enc, bard, other, 30) && threats(ctx.enc, other).length > 0 && effectiveSpeed(other) > 0)
    .sort((a, b) => a.hp / a.hpMax - b.hp / b.hpMax || a.id.localeCompare(b.id))[0];
  ctx.events.push({ type: 'feature', combatantId: bard.id, feature: 'inspiring-movement', targets: ally ? [ally.id] : [] });
  agileStrike(ctx, bard, c);
  const stepAway = (mover: Combatant, from: Combatant): void => {
    if (!isActive(mover) || isIncapacitated(mover)) return;
    // A creature on the ground crawls: every foot of the way costs it two.
    const way = routeFleeing(ctx.enc, mover, from, Math.floor(effectiveSpeed(mover) / 2 / footCost(ctx.enc, mover)));
    if (way) walk(ctx, mover, way, 'free');
  };
  stepAway(bard, c);
  if (ally) {
    ally.reactionUsed = true;
    stepAway(ally, threats(ctx.enc, ally)[0] ?? c);
  }
}

function useFeature(ctx: Ctx, actor: Combatant, cmd: Extract<CombatCommand, { type: 'feature' }>): void {
  const sheet = actor.sheet;
  if (!sheet) throw new RuleError('no-feature', `${actor.name} has no such feature`);
  const need = (ok: boolean): void => {
    if (!ok) throw new RuleError('no-feature', `${actor.name} does not have ${cmd.feature}`);
  };
  const targets = (cmd.targets ?? []).map((id) => get(ctx.enc, id));
  for (const target of targets) {
    if (!inSightOfFeature(ctx.enc, actor, cmd.feature, target)) throw new RuleError('unseen-target', `${actor.name} cannot see ${target.name}, and ${cmd.feature} needs a target its user sees`);
  }
  /** The squares of the feature's area on a battle map, once `sweep` has laid it. */
  let swept: Cell[] | undefined;
  const note = (ids: string[] = targets.map((t) => t.id)): void => {
    ctx.events.push({ type: 'feature', combatantId: actor.id, feature: cmd.feature, targets: ids, ...(swept ? { area: swept } : {}) });
  };
  /** One damage roll for everyone caught; each saves for half. `at` is the point the burst starts from when that is not the creature itself. */
  const blast = (caught: readonly Combatant[], save: { name: string; source: string; ability: Ability; dc: number }, dice: string, type: DamageType, at?: Cell): void => {
    burst(ctx, actor, caught, [rollDamage(ctx, { dice, type, label: save.name })], { ...save, onSuccess: 'half', ...(at ? { at } : { own: true }) });
  };
  /** Whom a feature with an area catches: on a battle map whoever stands in its shape as it is aimed, otherwise the creatures named. */
  const sweep = (name: string): { caught: Combatant[]; at?: Cell } => {
    const spec = featureArea(cmd.feature, cmd.choice)!;
    if (!ctx.enc.board) return { caught: resolveTargets(ctx, actor, name, spec, cmd.targets ?? [], 0) };
    const laid = resolveArea(ctx, actor, name, spec, cmd.targets ?? [], aimOfCommand(cmd));
    swept = laid.cells;
    return { caught: laid.targets, ...(laid.origin ? { at: laid.origin } : {}) };
  };
  const within30 = (target: Combatant): void => {
    if (!within(ctx.enc, target, actor, 30)) throw new RuleError('out-of-range', `${target.name} is more than 30 feet away`);
    if (target.dead) throw new RuleError('invalid-target', `${target.name} is dead`);
  };

  switch (cmd.feature) {
    case 'second-wind': {
      need(hasFeature(actor, 'second-wind'));
      spendBonus(ctx, actor);
      spendResource(actor, 'second-wind', 'Second Wind');
      note([]);
      heal(ctx, actor, ctx.rng.die(10) + levelAs(actor, 'fighter'), { source: 'Second Wind', sourceId: actor.id });
      // Tactical Shift: half the Speed in extra movement that provokes no Opportunity Attacks.
      if (hasFeature(actor, 'tactical-shift')) safeStep(ctx, actor);
      return;
    }
    case 'action-surge': {
      need(hasFeature(actor, 'action-surge'));
      if (!inCombat(ctx)) throw new RuleError('not-in-combat', 'Action Surge is used in combat');
      if (actor.turn.actionSurged) throw new RuleError('once-per-turn', 'Action Surge can be used once per turn');
      spendResource(actor, 'action-surge', 'Action Surge');
      actor.turn.actionSurged = true;
      actor.turn.actions += 1;
      actor.turn.surging = true;
      return note([]);
    }
    case 'steady-aim': {
      need(hasFeature(actor, 'steady-aim'));
      if (actor.turn.moved) throw new RuleError('moved', 'Steady Aim needs a turn without movement so far');
      spendBonus(ctx, actor);
      // Roving Aim (Infiltration Expertise): the aim no longer roots the Assassin to the spot.
      if (hasFeature(actor, 'infiltration-expertise')) addEffect(ctx, actor, { id: 'roving-aim', sourceId: actor.id, until: untilEndOfTurn(actor), value: 1 });
      else {
        actor.turn.movement = 0;
        addEffect(ctx, actor, { id: 'steady-aim', sourceId: actor.id, until: untilEndOfTurn(actor), value: 1 });
      }
      return note([]);
    }
    case 'adrenaline-rush': {
      need(hasTrait(actor, 'adrenaline-rush'));
      spendBonus(ctx, actor);
      spendResource(actor, 'adrenaline-rush', 'Adrenaline Rush');
      actor.turn.movement += effectiveSpeed(actor);
      note([]);
      grantTempHp(ctx, actor, actor.proficiencyBonus, 'Adrenaline Rush');
      return;
    }
    case 'stonecunning': {
      need(hasTrait(actor, 'stonecunning'));
      if (effect(actor, 'stonecunning')) throw new RuleError('already-active', `${actor.name} feels the stone already`);
      spendBonus(ctx, actor);
      spendResource(actor, 'stonecunning', 'Stonecunning');
      note([]);
      // Ten minutes of Tremorsense out to 60 feet, read off the effect (`sight.ts`).
      addEffect(ctx, actor, { id: 'stonecunning', sourceId: actor.id });
      return;
    }
    case 'draconic-flight': {
      need(hasTrait(actor, 'draconic-flight'));
      spendBonus(ctx, actor);
      spendResource(actor, 'draconic-flight', 'Draconic Flight');
      note([]);
      // Spectral wings for ten minutes: a Fly Speed as great as the Dragonborn's Speed.
      addEffect(ctx, actor, { id: 'fly', sourceId: actor.id, value: actor.speed });
      return;
    }
    case 'large-form': {
      need(hasTrait(actor, 'large-form'));
      if (SIZES.indexOf(actor.size) >= SIZES.indexOf('large')) throw new RuleError('already-large', `${actor.name} is Large already`);
      spendBonus(ctx, actor);
      spendResource(actor, 'large-form', 'Large Form');
      note([]);
      // Ten minutes as a Large creature: 10 feet more Speed and Advantage on Strength checks, read off the effect.
      addEffect(ctx, actor, { id: 'large-form', sourceId: actor.id });
      actor.size = 'large';
      settle(ctx.enc, actor);
      return;
    }
    case 'healing-hands': {
      need(hasTrait(actor, 'healing-hands'));
      const target = targets[0] ?? actor;
      if (target.dead) throw new RuleError('invalid-target', `${target.name} is dead`);
      if (!within(ctx.enc, target, actor, 5)) throw new RuleError('out-of-range', `${actor.name} must touch ${target.name}`);
      spendAction(ctx, actor, true);
      spendResource(actor, 'healing-hands', 'Healing Hands');
      note([target.id]);
      // A touch that heals a d4 for each point of the Proficiency Bonus.
      heal(ctx, target, rollHealing(ctx, target, `${actor.proficiencyBonus}d4`, 'Healing Hands'), { source: 'Healing Hands', sourceId: actor.id });
      return;
    }
    case 'celestial-revelation': {
      need(hasTrait(actor, 'celestial-revelation'));
      const shape = REVELATIONS.find((entry) => entry === cmd.choice);
      if (!shape) throw new RuleError('invalid-choice', `Celestial Revelation takes one of ${REVELATIONS.join(', ')}`);
      if (effect(actor, 'celestial-revelation')) throw new RuleError('already-active', `${actor.name} is transformed already`);
      spendBonus(ctx, actor);
      spendResource(actor, 'celestial-revelation', 'Celestial Revelation');
      // Those the Necrotic Shroud would frighten: every creature within 10 feet that is no ally.
      const shrouded = shape === 'necrotic-shroud' ? all(ctx.enc).filter((c) => hostile(actor, c) && present(c) && within(ctx.enc, c, actor, 10)) : [];
      note(shrouded.map((c) => c.id));
      const until = forOneMinute(actor);
      addEffect(ctx, actor, { id: 'celestial-revelation', sourceId: actor.id, until, choice: shape, damageType: shape === 'necrotic-shroud' ? 'necrotic' : 'radiant' });
      // Heavenly Wings: a Fly Speed as great as the Aasimar's Speed. Inner Radiance burns as each of its turns ends (see endOfTurn).
      if (shape === 'heavenly-wings') addEffect(ctx, actor, { id: 'fly', sourceId: actor.id, until, value: actor.speed });
      const dc = 8 + mod(actor, 'cha') + actor.proficiencyBonus;
      for (const target of shrouded) {
        if (rollSave(ctx, target, 'cha', dc, { source: 'necrotic-shroud', against: ['frightened'] })) continue;
        addCondition(ctx, target, { id: 'frightened', source: 'necrotic-shroud', sourceId: actor.id, until: untilEndOfNextTurn(ctx, actor) });
      }
      return;
    }
    case 'clouds-jaunt': {
      need(hasTrait(actor, 'clouds-jaunt'));
      spendBonus(ctx, actor);
      spendResource(actor, 'giant-ancestry', "Cloud's Jaunt");
      note([]);
      return teleport(ctx, actor, cmd.at, featureLeap(actor, cmd.feature));
    }
    case 'breath-weapon': {
      need(hasTrait(actor, 'breath-weapon'));
      const type = findLineage(sheet.speciesId, sheet.lineage)?.breathDamage ?? 'fire';
      const { caught } = sweep('Breath Weapon');
      spendAction(ctx, actor);
      spendResource(actor, 'breath-weapon', 'Breath Weapon');
      note(caught.map((t) => t.id));
      const count = actor.level >= 17 ? 4 : actor.level >= 11 ? 3 : actor.level >= 5 ? 2 : 1;
      blast(caught, { name: 'Breath Weapon', source: 'breath-weapon', ability: 'dex', dc: 8 + mod(actor, 'con') + actor.proficiencyBonus }, `${count}d10`, type);
      return void reveal(ctx, actor);
    }
    case 'dragons-breath': {
      const breath = effect(actor, 'dragons-breath');
      if (!breath) throw new RuleError('no-effect', `${actor.name} is not under Dragon's Breath`);
      const { caught } = sweep("Dragon's Breath");
      spendAction(ctx, actor, true);
      note(caught.map((t) => t.id));
      blast(caught, { name: "Dragon's Breath", source: 'dragons-breath', ability: 'dex', dc: breath.dc ?? 10 }, `${breath.value ?? 3}d6`, breath.damageType ?? 'fire');
      return void reveal(ctx, actor);
    }
    case 'bardic-inspiration': {
      need(hasFeature(actor, 'bardic-inspiration'));
      const target = targets[0];
      if (!target || target.id === actor.id || target.dead || hostile(actor, target)) {
        throw new RuleError('invalid-target', 'Bardic Inspiration goes to another creature on your side');
      }
      if (distanceFeet(ctx.enc, actor, target) > 60) throw new RuleError('out-of-range', `${target.name} is more than 60 feet away`);
      if (effect(target, 'inspired')) throw new RuleError('already-active', `${target.name} already has a Bardic Inspiration die`);
      spendBonus(ctx, actor);
      spendResource(actor, 'bardic-inspiration', 'Bardic Inspiration');
      note([target.id]);
      // The die waits for a d20 Test that fails by no more than it can make up.
      addEffect(ctx, target, { id: 'inspired', sourceId: actor.id, value: sheet.inspirationDie });
      agileStrike(ctx, actor);
      return;
    }
    case 'font-of-inspiration': {
      need(hasFeature(actor, 'font-of-inspiration'));
      if (resource(actor, 'bardic-inspiration') >= (sheet.resourcesMax['bardic-inspiration'] ?? 0)) {
        throw new RuleError('full', `${actor.name} has every use of Bardic Inspiration`);
      }
      giveUpSlot(actor, cmd.choice === undefined ? undefined : Number(cmd.choice));
      actor.resources!['bardic-inspiration']! += 1;
      return note([]);
    }
    case 'wild-shape': {
      need(hasFeature(actor, 'wild-shape'));
      if (cmd.choice === 'revert') {
        if (!effect(actor, 'wild-shape')) throw new RuleError('no-effect', `${actor.name} is not in a Beast form of its Wild Shape`);
        spendBonus(ctx, actor);
        note([]);
        return removeEffects(ctx, actor, (e) => e.id === 'wild-shape');
      }
      const form = actor.forms?.find((entry) => entry.index === cmd.choice);
      if (!form) throw new RuleError('invalid-choice', `Wild Shape takes one of: ${(actor.forms ?? []).map((entry) => entry.index).join(', ') || 'no known forms'}`);
      spendBonus(ctx, actor);
      spendResource(actor, 'wild-shape', 'Wild Shape');
      note([]);
      takeForm(ctx, actor, form);
      settle(ctx.enc, actor);
      // Circle Forms: three times the Druid level in place of once.
      grantTempHp(ctx, actor, levelAs(actor, 'druid') * (hasFeature(actor, 'circle-forms') ? 3 : 1), 'Wild Shape');
      return;
    }
    case 'wild-companion': {
      // Find Familiar from a use of Wild Shape: a Fey spirit in a Beast's form, with the Druid until its next Long Rest.
      // In a fight it is there at once; between fights it goes into the Druid's record.
      need(hasFeature(actor, 'wild-companion'));
      const def = cmd.choice === undefined ? actor.familiars?.[0] : actor.familiars?.find((entry) => entry.index === cmd.choice);
      if (!def) throw new RuleError('invalid-choice', `Wild Companion takes the form of one of: ${(actor.familiars ?? []).map((entry) => entry.index).join(', ')}`);
      const blocked = castingBlocked(ctx.enc, actor);
      if (blocked) throw blocked;
      spendAction(ctx, actor, true);
      spendResource(actor, 'wild-shape', 'Wild Shape');
      note([]);
      keep(ctx, actor, { kind: 'familiar', form: def.index, untilRest: true }, inCombat(ctx) ? summon(ctx, actor, def, { held: {} }) : undefined);
      return;
    }
    case 'wild-resurgence': {
      need(hasFeature(actor, 'wild-resurgence'));
      if (cmd.choice === 'slot') {
        // A use of Wild Shape becomes a level 1 spell slot, once per Long Rest.
        if (resource(actor, 'wild-shape') < 1) throw new RuleError('no-uses', `${actor.name} has no uses of Wild Shape left`);
        spendResource(actor, 'wild-resurgence', 'Wild Resurgence');
        actor.resources!['wild-shape']! -= 1;
        actor.slots![0] = (actor.slots![0] ?? 0) + 1;
        return note([]);
      }
      if (cmd.choice !== undefined && cmd.choice !== 'shape') throw new RuleError('invalid-choice', 'Wild Resurgence takes shape or slot');
      // A spell slot becomes a use of Wild Shape when none is left, once per turn.
      if (resource(actor, 'wild-shape') > 0) throw new RuleError('has-uses', `${actor.name} still has a use of Wild Shape`);
      if (inCombat(ctx) && actor.turn.resurgenceUsed) throw new RuleError('once-per-turn', 'Wild Resurgence gives back a use once per turn');
      giveUpSlot(actor);
      actor.turn.resurgenceUsed = true;
      actor.resources!['wild-shape'] = 1;
      return note([]);
    }
    case 'lands-aid': {
      need(hasFeature(actor, 'lands-aid'));
      // Thorns and flowers fill a 10-foot Sphere within 60 feet: the creatures the Druid chooses in it are hurt, and one is healed.
      // With nobody named the enemies in it are hurt, and the ally who needs it most is healed.
      const { caught, at } = sweep("Land's Aid");
      const outside = targets.find((target) => !caught.includes(target) || target.dead);
      if (outside) throw new RuleError('out-of-range', `${outside.name} is not in the area of Land's Aid`);
      const chosen = targets.length > 0 ? targets : caught.filter((c) => hostile(actor, c) && isActive(c));
      const foes = chosen.filter((target) => hostile(actor, target));
      if (chosen.length - foes.length > 1 || new Set(chosen).size !== chosen.length) throw new RuleError('too-many-targets', "Land's Aid heals 1 creature");
      spendAction(ctx, actor, true);
      spendResource(actor, 'wild-shape', 'Wild Shape');
      note(chosen.map((target) => target.id));
      const dice = `${levelAs(actor, 'druid') >= 14 ? 4 : levelAs(actor, 'druid') >= 10 ? 3 : 2}d6`;
      if (foes.length > 0) blast(foes, { name: "Land's Aid", source: 'lands-aid', ability: 'con', dc: spellSaveDc(actor, 'druid') }, dice, 'necrotic', at);
      const healed = chosen.find((target) => !hostile(actor, target)) ?? caught
        .filter((c) => !hostile(actor, c) && !c.dead && c.hp < c.hpMax)
        .sort((a, b) => a.hp / a.hpMax - b.hp / b.hpMax)[0];
      if (healed) heal(ctx, healed, rollDamage(ctx, { dice, type: 'necrotic', label: "Land's Aid" }).total, { source: "Land's Aid", sourceId: actor.id });
      return;
    }
    case 'innate-sorcery': {
      need(hasFeature(actor, 'innate-sorcery'));
      if (effect(actor, 'innate-sorcery')) throw new RuleError('already-active', 'Innate Sorcery is already active');
      // Sorcery Incarnate: with no uses left, 2 Sorcery Points pay for it.
      const paid = resource(actor, 'innate-sorcery') < 1 && hasFeature(actor, 'sorcery-incarnate');
      if (paid && resource(actor, 'sorcery-points') < 2) throw new RuleError('no-points', 'Innate Sorcery costs 2 Sorcery Points once its uses are spent');
      spendBonus(ctx, actor);
      if (paid) actor.resources!['sorcery-points']! -= 2;
      else spendResource(actor, 'innate-sorcery', 'Innate Sorcery');
      note([]);
      addEffect(ctx, actor, { id: 'innate-sorcery', sourceId: actor.id, until: forOneMinute(actor) });
      return;
    }
    case 'font-of-magic': {
      need(hasFeature(actor, 'font-of-magic'));
      const [kind, text] = (cmd.choice ?? '').split('-');
      const level = Number(text);
      const max = sheet.resourcesMax['sorcery-points'] ?? 0;
      const points = resource(actor, 'sorcery-points');
      if (kind === 'points') {
        // A spell slot becomes as many Sorcery Points as its level; no action.
        if (points >= max) throw new RuleError('full', `${actor.name} cannot hold more than ${max} Sorcery Points`);
        giveUpSlot(actor, level);
        actor.resources!['sorcery-points'] = Math.min(max, points + level);
        return note([]);
      }
      // Sorcery Points become a spell slot of a level the Sorcerer has slots of, up to level 5, with a Bonus Action.
      const cost = kind === 'slot' ? SLOT_COST[level - 1] : undefined;
      if (cost === undefined || (sheet.spellcasting?.slotsMax[level - 1] ?? 0) < 1) {
        throw new RuleError('invalid-choice', 'Font of Magic takes points-<slot level> or slot-<slot level>');
      }
      if (points < cost) throw new RuleError('no-points', `A level ${level} spell slot costs ${cost} Sorcery Points`);
      spendBonus(ctx, actor);
      actor.resources!['sorcery-points'] = points - cost;
      actor.slots![level - 1] = (actor.slots![level - 1] ?? 0) + 1;
      return note([]);
    }
    case 'magical-cunning': {
      need(hasFeature(actor, 'magical-cunning'));
      if (inCombat(ctx)) throw new RuleError('too-slow', 'Magical Cunning is a rite of one minute');
      // Half of the Pact Magic slots, rounded up, come back. Eldritch Master: all of them.
      const { pact, slotsMax = [] } = sheet.spellcasting ?? {};
      const level = pact ? pact.level - 1 : slotsMax.findLastIndex((count) => count > 0);
      const max = pact ? pact.slots : (slotsMax[level] ?? 0);
      const missing = pact ? max - pactLeft(actor) : max - (actor.slots?.[level] ?? 0);
      if (missing < 1) throw new RuleError('full', `${actor.name} has every Pact Magic slot`);
      spendResource(actor, 'magical-cunning', 'Magical Cunning');
      actor.slots![level]! += hasFeature(actor, 'eldritch-master') ? missing : Math.min(missing, Math.ceil(max / 2));
      return note([]);
    }
    case 'divine-spark': {
      need(levelIn(sheet, 'cleric') >= 2);
      const target = targets[0];
      if (!target || target.id === actor.id) throw new RuleError('no-target', 'Divine Spark needs another creature as its target');
      within30(target);
      const choice = cmd.choice ?? (hostile(actor, target) ? 'radiant' : 'heal');
      if (choice !== 'heal' && choice !== 'radiant' && choice !== 'necrotic') {
        throw new RuleError('invalid-choice', 'Divine Spark takes heal, radiant or necrotic');
      }
      spendAction(ctx, actor, true);
      spendResource(actor, 'channel-divinity', 'Channel Divinity');
      note();
      const reached = levelAs(actor, 'cleric');
      const count = reached >= 18 ? 4 : reached >= 13 ? 3 : reached >= 7 ? 2 : 1;
      if (choice === 'heal') return void heal(ctx, target, rollHealing(ctx, target, `${count}d8`, 'Divine Spark', false, actor) + mod(actor, 'wis'), { source: 'Divine Spark', sourceId: actor.id });
      const part = rollDamage(ctx, { dice: `${count}d8`, modifier: mod(actor, 'wis'), type: choice === 'necrotic' ? 'necrotic' : 'radiant', label: 'Divine Spark' });
      const saved = rollSave(ctx, target, 'con', classSaveDc(actor, 'cleric'), { source: 'divine-spark' });
      applyDamage(ctx, target, [part], { source: 'Divine Spark', sourceId: actor.id, halved: saved });
      return;
    }
    case 'turn-undead': {
      need(levelIn(sheet, 'cleric') >= 2);
      spendAction(ctx, actor, true);
      spendResource(actor, 'channel-divinity', 'Channel Divinity');
      const undead = all(ctx.enc).filter((c) => c.creatureType === 'undead' && hostile(actor, c) && isActive(c) && within(ctx.enc, c, actor, 30));
      note(undead.map((c) => c.id));
      // Sear Undead: one roll of Wisdom-modifier d8s, dealt to each Undead that fails; it does not end the turning.
      const sear = hasFeature(actor, 'sear-undead') && undead.length > 0
        ? rollDamage(ctx, { dice: `${Math.max(1, mod(actor, 'wis'))}d8`, type: 'radiant', label: 'Sear Undead' })
        : undefined;
      for (const target of undead) {
        if (rollSave(ctx, target, 'wis', classSaveDc(actor, 'cleric'), { source: 'turn-undead', against: ['frightened'] })) continue;
        if (sear) applyDamage(ctx, target, [{ ...sear, rolls: [...sear.rolls] }], { source: 'Sear Undead', sourceId: actor.id });
        if (target.dead) continue;
        const turned = { source: 'turn-undead', sourceId: actor.id, endsOnDamage: true, until: forOneMinute(actor) };
        addCondition(ctx, target, { id: 'frightened', ...turned });
        addCondition(ctx, target, { id: 'incapacitated', ...turned });
        addEffect(ctx, target, { id: 'turned', sourceId: actor.id, until: forOneMinute(actor) });
      }
      return;
    }
    case 'preserve-life': {
      need(hasFeature(actor, 'preserve-life'));
      if (targets.length === 0) throw new RuleError('no-target', 'Preserve Life needs at least one Bloodied creature');
      const pool = 5 * levelAs(actor, 'cleric');
      const amounts = cmd.amounts ?? targets.map((_, i) => Math.floor(pool / targets.length) + (i < pool % targets.length ? 1 : 0));
      if (amounts.length !== targets.length || amounts.some((n) => !Number.isInteger(n) || n < 0)) {
        throw new RuleError('invalid-amounts', 'Give one whole number of Hit Points per target');
      }
      if (amounts.reduce((a, b) => a + b, 0) > pool) throw new RuleError('invalid-amounts', `Preserve Life restores at most ${pool} Hit Points in total`);
      for (const target of targets) {
        within30(target);
        if (target.hp > target.hpMax / 2) throw new RuleError('invalid-target', `${target.name} is not Bloodied`);
      }
      spendAction(ctx, actor, true);
      spendResource(actor, 'channel-divinity', 'Channel Divinity');
      note();
      targets.forEach((target, i) => {
        const room = Math.max(0, Math.floor(target.hpMax / 2) - target.hp);
        heal(ctx, target, Math.min(amounts[i]!, room), { source: 'Preserve Life', sourceId: actor.id });
      });
      return;
    }
    case 'rage': {
      need(hasFeature(actor, 'rage'));
      if (!inCombat(ctx)) throw new RuleError('not-in-combat', 'Rage is entered in a fight');
      const running = effect(actor, 'rage');
      if (!running && actor.heavyArmor) throw new RuleError('heavy-armor', `${actor.name} cannot rage in Heavy armor`);
      // Persistent Rage: the Rage needs nothing to go on, so there is nothing to keep going.
      if (running && !running.until) throw new RuleError('raging', `${actor.name} is raging already`);
      spendBonus(ctx, actor);
      note([]);
      if (running) {
        // Already raging: the Bonus Action keeps it going for another round.
        running.until = untilEndOfNextTurn(ctx, actor);
        return;
      }
      // Rage of the Wilds: the animal is chosen each time the Rage begins.
      const animal = hasFeature(actor, 'rage-of-the-wilds') ? (cmd.choice ?? 'bear') : undefined;
      if (animal !== undefined && !(RAGE_ANIMALS as readonly string[]).includes(animal)) throw new RuleError('invalid-choice', `Rage of the Wilds: ${RAGE_ANIMALS.join(', ')}`);
      spendResource(actor, 'rage', 'Rage');
      breakConcentration(ctx, actor);
      addEffect(ctx, actor, { id: 'rage', sourceId: actor.id, ...(hasFeature(actor, 'persistent-rage') ? {} : { until: untilEndOfNextTurn(ctx, actor) }), ...(animal ? { choice: animal } : {}) });
      // What is chosen as the Rage begins is chosen on this turn: Power of the Wilds, Rage of the Gods.
      actor.turn.once.push('rage');
      if (animal === 'eagle') dashAway(ctx, actor);
      // Vitality of the Tree, Vitality Surge: the Barbarian's level in Temporary Hit Points as the Rage begins.
      if (hasFeature(actor, 'vitality-of-the-tree')) grantTempHp(ctx, actor, levelAs(actor, 'barbarian'), 'Vitality of the Tree');
      if (hasFeature(actor, 'mindless-rage')) removeConditions(ctx, actor, (state) => state.id === 'charmed' || state.id === 'frightened');
      // Instinctive Pounce: half the Speed in movement as part of entering the Rage.
      if (hasFeature(actor, 'instinctive-pounce')) actor.turn.movement += Math.floor(effectiveSpeed(actor) / 2);
      return;
    }
    case 'rage-of-the-wilds': {
      // Eagle: Dash and Disengage together as a Bonus Action while the Rage lasts.
      need(effect(actor, 'rage')?.choice === 'eagle');
      spendBonus(ctx, actor);
      note([]);
      return dashAway(ctx, actor);
    }
    case 'power-of-the-wilds': {
      // Falcon, Lion or Ram: chosen once for each Rage.
      const rage = effect(actor, 'rage');
      need(hasFeature(actor, 'power-of-the-wilds') && rage !== undefined && rage.power === undefined);
      if (!cmd.choice || !(RAGE_POWERS as readonly string[]).includes(cmd.choice)) throw new RuleError('invalid-choice', `Power of the Wilds: ${RAGE_POWERS.join(', ')}`);
      rage!.power = cmd.choice;
      return note([]);
    }
    case 'intimidating-presence': {
      need(hasFeature(actor, 'intimidating-presence'));
      // A spent use can be bought back with a use of Rage.
      useOrBuy(actor, 'intimidating-presence', 'Intimidating Presence', 'rage', 1);
      spendBonus(ctx, actor);
      const dc = featDc(actor, 'str');
      const foes = all(ctx.enc).filter((c) => hostile(actor, c) && isActive(c) && present(c) && within(ctx.enc, c, actor, 30));
      note(foes.map((c) => c.id));
      for (const foe of foes) {
        if (rollSave(ctx, foe, 'wis', dc, { source: 'intimidating-presence', against: ['frightened'] })) continue;
        addCondition(ctx, foe, { id: 'frightened', source: 'intimidating-presence', sourceId: actor.id, save: { ability: 'wis', dc }, until: forOneMinute(actor) });
      }
      return;
    }
    case 'rage-of-the-gods': {
      // The form of a divine warrior, taken as the Rage begins: wings, and Resistance to Necrotic, Psychic and Radiant damage, for a minute.
      need(hasFeature(actor, 'rage-of-the-gods') && actor.turn.once.includes('rage'));
      spendResource(actor, 'rage-of-the-gods', 'Rage of the Gods');
      note([]);
      addEffect(ctx, actor, { id: 'rage-of-the-gods', sourceId: actor.id, until: forOneMinute(actor) });
      return;
    }
    case 'arcane-charge': {
      // An Eldritch Knight that surges teleports up to 30 feet, before or after the action the surge gives.
      need(hasFeature(actor, 'arcane-charge') && actor.turn.actionSurged === true);
      if (!cmd.at) throw new RuleError('no-aim', 'Arcane Charge names the square to land on ("at")');
      if (!oncePerTurn(actor, 'arcane-charge')) throw new RuleError('once-per-turn', 'Arcane Charge is once for each Action Surge');
      note([]);
      return teleport(ctx, actor, cmd.at, featureLeap(actor, cmd.feature));
    }
    case 'natures-veil': {
      // Invisible until the end of the Ranger's next turn, whatever it does meanwhile.
      need(hasFeature(actor, 'natures-veil'));
      spendResource(actor, 'natures-veil', "Nature's Veil");
      spendBonus(ctx, actor);
      note([]);
      addCondition(ctx, actor, { id: 'invisible', source: 'natures-veil', sourceId: actor.id, until: untilEndOfNextTurn(ctx, actor) });
      return;
    }
    case 'natures-sanctuary': {
      need(hasFeature(actor, 'natures-sanctuary'));
      const running = effect(actor, 'natures-sanctuary');
      if (!ctx.enc.board || !actor.at) throw new RuleError('no-board', "Nature's Sanctuary needs a fight to stand in");
      if (!cmd.at) throw new RuleError('no-aim', "Nature's Sanctuary names the square at the middle of the Cube (\"at\")");
      // Set down within 120 feet on ground the Druid sees; moved up to 60 feet at a time.
      const to = squareOf(cmd.at);
      if (!canLandOn(ctx.enc, actor, to, sanctuaryLeap(actor))) {
        throw new RuleError('out-of-range', "Nature's Sanctuary stands on free ground within 120 feet that the Druid sees, and moves up to 60 feet at a time");
      }
      if (running) spendBonus(ctx, actor);
      else {
        spendAction(ctx, actor, true);
        spendResource(actor, 'wild-shape', 'Wild Shape');
      }
      note([]);
      addEffect(ctx, actor, { id: 'natures-sanctuary', sourceId: actor.id, at: to, until: running?.until ?? forOneMinute(actor) });
      return;
    }
    case 'unbreakable-majesty': {
      need(hasFeature(actor, 'unbreakable-majesty'));
      spendResource(actor, 'unbreakable-majesty', 'Unbreakable Majesty');
      spendBonus(ctx, actor);
      note([]);
      addEffect(ctx, actor, { id: 'unbreakable-majesty', sourceId: actor.id, until: forOneMinute(actor) });
      return;
    }
    case 'dragon-wings': {
      need(hasFeature(actor, 'dragon-wings'));
      if (effect(actor, 'dragon-wings')) throw new RuleError('running', `${actor.name} has its wings out already`);
      // A spent use can be bought back with 3 Sorcery Points. The wings last an hour: the fight.
      useOrBuy(actor, 'dragon-wings', 'Dragon Wings', 'sorcery-points', 3);
      spendBonus(ctx, actor);
      note([]);
      addEffect(ctx, actor, { id: 'dragon-wings', sourceId: actor.id });
      return;
    }
    case 'trance-of-order': {
      need(hasFeature(actor, 'trance-of-order'));
      if (effect(actor, 'trance-of-order')) throw new RuleError('running', `${actor.name} is in the Trance of Order already`);
      // A spent use can be bought back with 5 Sorcery Points.
      useOrBuy(actor, 'trance-of-order', 'Trance of Order', 'sorcery-points', 5);
      spendBonus(ctx, actor);
      note([]);
      addEffect(ctx, actor, { id: 'trance-of-order', sourceId: actor.id, until: forOneMinute(actor) });
      return;
    }
    case 'shadow-walk': {
      need(hasFeature(actor, 'shadow-walk'));
      if (!inShadow(ctx.enc, actor)) throw new RuleError('no-shadows', 'Shadow Walk needs Dim Light or Darkness');
      spendBonus(ctx, actor);
      note([]);
      teleport(ctx, actor, cmd.at, featureLeap(actor, cmd.feature));
      return;
    }
    case 'hurl-through-hell': {
      // Called on before the attack: the first hit of this turn sends its target through the Lower Planes (`hitRiders`), and only a hit spends the use.
      need(hasFeature(actor, 'hurl-through-hell'));
      if (actor.turn.once.includes(HURLED)) throw new RuleError('once-per-turn', 'Hurl Through Hell works once per turn');
      if (actor.turn.once.includes(HURLING)) throw new RuleError('running', `${actor.name} has called on Hurl Through Hell already`);
      // A spent use is bought back with a Pact Magic slot.
      if (resource(actor, HURLING) < 1) {
        const slot = pactSlot(actor);
        if (slot === undefined) throw new RuleError('no-uses', `${actor.name} has no Hurl Through Hell left, and no Pact Magic slot to restore it`);
        actor.slots![slot - 1]! -= 1;
        actor.resources![HURLING] = 1;
      }
      actor.turn.once.push(HURLING);
      note([]);
      return;
    }
    case 'psychic-veil': {
      need(hasFeature(actor, 'psychic-veil'));
      if (has(actor, 'invisible')) throw new RuleError('invisible', `${actor.name} is Invisible already`);
      // A spent use can be bought back with a Psionic Energy Die.
      if (resource(actor, 'psychic-veil') < 1) spendResource(actor, 'psionic-dice', 'Psionic Energy Dice');
      else actor.resources!['psychic-veil']! -= 1;
      spendAction(ctx, actor, true);
      note([]);
      addCondition(ctx, actor, { id: 'invisible', source: 'psychic-veil', sourceId: actor.id });
      return;
    }
    case 'warrior-of-the-gods': {
      need(hasFeature(actor, 'warrior-of-the-gods'));
      const dice = Number(cmd.choice ?? 1);
      if (!Number.isInteger(dice) || dice < 1 || dice > resource(actor, 'warrior-of-the-gods')) {
        throw new RuleError('invalid-choice', `Warrior of the Gods: 1 to ${resource(actor, 'warrior-of-the-gods')} dice`);
      }
      spendBonus(ctx, actor);
      actor.resources!['warrior-of-the-gods']! -= dice;
      note([]);
      heal(ctx, actor, sumOf(Array.from({ length: dice }, () => ctx.rng.die(12))), { source: 'Warrior of the Gods', sourceId: actor.id });
      return;
    }
    case 'zealous-presence': {
      need(hasFeature(actor, 'zealous-presence'));
      // A spent use can be bought back with a use of Rage.
      if (resource(actor, 'zealous-presence') < 1) spendResource(actor, 'rage', 'Rage');
      else actor.resources!['zealous-presence']! -= 1;
      spendBonus(ctx, actor);
      const allies = all(ctx.enc).filter((c) => c.id !== actor.id && c.side === actor.side && !c.dead && distanceFeet(ctx.enc, actor, c) <= 60).slice(0, 10);
      note(allies.map((c) => c.id));
      for (const ally of allies) addEffect(ctx, ally, { id: 'zealous-presence', sourceId: actor.id, until: untilStartOfNextTurn(actor) });
      return;
    }
    case 'vow-of-enmity': {
      need(hasFeature(actor, 'vow-of-enmity'));
      const target = targets[0];
      if (targets.length !== 1 || !target || !hostile(actor, target)) throw new RuleError('invalid-target', 'Vow of Enmity is sworn against one enemy');
      within30(target);
      spendResource(actor, 'channel-divinity', 'Channel Divinity');
      note();
      for (const c of all(ctx.enc)) removeEffects(ctx, c, (e) => e.id === 'vow-of-enmity' && e.sourceId === actor.id);
      addEffect(ctx, target, { id: 'vow-of-enmity', sourceId: actor.id, until: forOneMinute(actor) });
      return;
    }
    case 'natures-wrath': {
      need(hasFeature(actor, 'natures-wrath'));
      if (targets.length === 0 || targets.some((target) => !hostile(actor, target))) throw new RuleError('invalid-target', "Nature's Wrath takes the enemies to bind");
      targets.forEach(within30);
      spendAction(ctx, actor, true);
      spendResource(actor, 'channel-divinity', 'Channel Divinity');
      note();
      const dc = spellSaveDc(actor, 'paladin');
      for (const target of targets) {
        if (rollSave(ctx, target, 'str', dc, { source: 'natures-wrath', against: ['restrained'] })) continue;
        addCondition(ctx, target, { id: 'restrained', source: 'natures-wrath', sourceId: actor.id, save: { ability: 'str', dc }, until: forOneMinute(actor) });
      }
      return;
    }
    case 'radiance-of-the-dawn': {
      need(hasFeature(actor, 'radiance-of-the-dawn'));
      const caught = all(ctx.enc).filter((c) => hostile(actor, c) && present(c) && within(ctx.enc, c, actor, 30));
      spendAction(ctx, actor, true);
      spendResource(actor, 'channel-divinity', 'Channel Divinity');
      note(caught.map((c) => c.id));
      blast(caught, { name: 'Radiance of the Dawn', source: 'radiance-of-the-dawn', ability: 'con', dc: spellSaveDc(actor, 'cleric') }, `2d10+${levelAs(actor, 'cleric')}`, 'radiant');
      return;
    }
    case 'patient-defense': {
      need(hasFeature(actor, 'monks-focus'));
      if (!inCombat(ctx)) throw new RuleError('not-in-combat', 'Patient Defense is used in a fight');
      spendBonus(ctx, actor);
      spendResource(actor, 'focus', 'Focus Points');
      note([]);
      addEffect(ctx, actor, { id: 'disengage', sourceId: actor.id, until: untilEndOfTurn(actor) });
      addEffect(ctx, actor, { id: 'dodge', sourceId: actor.id, until: untilStartOfNextTurn(actor) });
      // Heightened Focus: two rolls of the Martial Arts die in Temporary Hit Points.
      if (hasFeature(actor, 'heightened-focus')) {
        grantTempHp(ctx, actor, ctx.rng.die(sheet.martialArtsDie) + ctx.rng.die(sheet.martialArtsDie), 'Patient Defense');
      }
      return;
    }
    case 'step-of-the-wind': {
      need(hasFeature(actor, 'monks-focus'));
      if (!inCombat(ctx)) throw new RuleError('not-in-combat', 'Step of the Wind is used in a fight');
      spendBonus(ctx, actor, true);
      spendResource(actor, 'focus', 'Focus Points');
      note([]);
      actor.turn.farLeaps = true;
      dashAway(ctx, actor);
      // Elemental Epitome, Destructive Stride: 20 feet more for the turn, and the elements lash whoever the attuned Monk comes next to.
      if (hasFeature(actor, 'elemental-epitome') && effect(actor, 'elemental-attunement')) {
        actor.turn.movement += STRIDE_FEET;
        addEffect(ctx, actor, { id: 'destructive-stride', sourceId: actor.id, until: untilEndOfTurn(actor) });
      }
      return;
    }
    case 'holy-nimbus':
    case 'avenging-angel':
    case 'elder-champion': {
      need(hasFeature(actor, cmd.feature));
      if (effect(actor, cmd.feature)) throw new RuleError('running', `${actor.name} is under ${cmd.feature} already`);
      // Once per Long Rest, and again for a spell slot of level 5.
      const kept = resource(actor, cmd.feature) > 0;
      if (!kept && (actor.slots?.[OATH_SLOT - 1] ?? 0) < 1) throw new RuleError('no-uses', `${actor.name} has used ${cmd.feature} and has no level ${OATH_SLOT} spell slot to bring it back`);
      spendBonus(ctx, actor);
      if (kept) actor.resources![cmd.feature]! -= 1;
      else giveUpSlot(actor, OATH_SLOT);
      note([]);
      addEffect(ctx, actor, { id: cmd.feature, sourceId: actor.id, until: cmd.feature === 'elder-champion' ? forOneMinute(actor) : forTenMinutes(actor) });
      // Holy Nimbus: the aura is filled with sunlight.
      if (cmd.feature === 'holy-nimbus') ctx.enc.lights = [...(ctx.enc.lights ?? []), { source: 'holy-nimbus', name: 'Holy Nimbus', bright: auraFeet(actor), dim: 0, carriedBy: actor.id, sun: true }];
      return;
    }
    case 'corona-of-light': {
      need(hasFeature(actor, 'corona-of-light'));
      if (effect(actor, 'corona-of-light')) throw new RuleError('running', `${actor.name} shines with the Corona of Light already`);
      if (resource(actor, 'corona-of-light') < 1) throw new RuleError('no-uses', `${actor.name} has no Corona of Light left`);
      spendAction(ctx, actor, true);
      actor.resources!['corona-of-light']! -= 1;
      note([]);
      addEffect(ctx, actor, { id: 'corona-of-light', sourceId: actor.id, until: forOneMinute(actor) });
      ctx.enc.lights = [...(ctx.enc.lights ?? []), { source: 'corona-of-light', name: 'Corona of Light', ...CORONA_LIGHT, carriedBy: actor.id, sun: true }];
      return;
    }
    case 'blink-steps': {
      // Boon of Dimensional Travel: up to 30 feet to a free square in sight, right after the Attack action or a spell's action.
      need(hasFeat(actor, 'boon-of-dimensional-travel'));
      if (!actor.turn.once.includes(BLINK_OWED)) throw new RuleError('no-effect', 'Blink Steps follows the Attack action or the Magic action');
      if (!cmd.at) throw new RuleError('no-aim', 'Blink Steps names the square to land on ("at")');
      actor.turn.once = actor.turn.once.filter((id) => id !== BLINK_OWED);
      note([]);
      return teleport(ctx, actor, cmd.at, featureLeap(actor, cmd.feature));
    }
    case 'merge-with-shadows': {
      // Boon of the Night Spirit: Invisible, in Dim Light or Darkness, until the next action, Bonus Action or Reaction.
      need(hasFeat(actor, 'boon-of-the-night-spirit'));
      if (effect(actor, 'merge-with-shadows')) throw new RuleError('already-active', `${actor.name} is merged with the shadows already`);
      if (!inShadow(ctx.enc, actor)) throw new RuleError('no-shadows', 'Merge with Shadows needs Dim Light or Darkness');
      spendBonus(ctx, actor);
      note([]);
      addEffect(ctx, actor, { id: 'merge-with-shadows', sourceId: actor.id });
      addCondition(ctx, actor, { id: 'invisible', source: 'merge-with-shadows', sourceId: actor.id });
      return;
    }
    case 'recover-vitality': {
      // Boon of Recovery: d10s from a pool of ten, as many as the choice says.
      need(hasFeat(actor, 'boon-of-recovery'));
      const dice = Number(cmd.choice);
      if (!Number.isInteger(dice) || dice < 1 || dice > resource(actor, 'recover-vitality')) throw new RuleError('invalid-choice', 'Recover Vitality takes the number of d10s to roll, of those left in the pool');
      spendBonus(ctx, actor);
      actor.resources!['recover-vitality']! -= dice;
      note([]);
      heal(ctx, actor, rollHealing(ctx, actor, `${dice}d${VITALITY_DIE}`, 'Recover Vitality'), { source: 'Recover Vitality', sourceId: actor.id });
      return;
    }
    case 'nature-magician': {
      need(hasFeature(actor, 'archdruid'));
      // Each use of Wild Shape given up is two levels of the one spell slot they make.
      const uses = Number(cmd.choice);
      if (!Number.isInteger(uses) || uses < 1 || uses > resource(actor, 'wild-shape') || !actor.slots || uses * 2 > actor.slots.length) {
        throw new RuleError('invalid-choice', 'Nature Magician takes the number of Wild Shape uses to turn into a spell slot: each is two levels of it');
      }
      spendResource(actor, 'nature-magician', 'Nature Magician');
      actor.resources!['wild-shape']! -= uses;
      actor.slots[uses * 2 - 1]! += 1;
      note([]);
      return;
    }
    case 'umbral-form': {
      need(hasFeature(actor, 'umbral-form'));
      // The form comes with Innate Sorcery and lasts as long.
      const sorcery = effect(actor, 'innate-sorcery');
      if (!sorcery) throw new RuleError('no-effect', 'The Umbral Form is taken on while Innate Sorcery is active');
      if (effect(actor, 'umbral-form')) throw new RuleError('running', `${actor.name} is in the Umbral Form already`);
      useOrBuy(actor, 'umbral-form', 'Umbral Form', 'sorcery-points', UMBRAL_PRICE);
      note([]);
      addEffect(ctx, actor, { id: 'umbral-form', sourceId: actor.id, ...(sorcery.until ? { until: sorcery.until } : {}) });
      return;
    }
    case 'clockwork-cavalcade': {
      need(hasFeature(actor, 'clockwork-cavalcade'));
      const inCube = (c: Combatant): boolean => present(c) && within(ctx.enc, actor, c, CAVALCADE_FEET);
      if (targets.some((target) => !inCube(target))) throw new RuleError('out-of-range', `The spirits end spells on creatures within ${CAVALCADE_FEET} feet`);
      spendAction(ctx, actor, true);
      useOrBuy(actor, 'clockwork-cavalcade', 'Clockwork Cavalcade', 'sorcery-points', CAVALCADE_PRICE);
      note();
      // Heal: up to 100 Hit Points, to those who are hurt worst first.
      mendWorst(ctx, actor, all(ctx.enc).filter((c) => !hostile(actor, c) && inCube(c)), CAVALCADE_HEALS, 'Clockwork Cavalcade');
      // Dispel: every spell of level 6 or lower ends on the creatures named.
      for (const target of targets) dispel(ctx, actor, target, CAVALCADE_ENDS);
      return;
    }
    case 'superior-defense': {
      need(hasFeature(actor, 'superior-defense'));
      if (effect(actor, 'superior-defense')) throw new RuleError('no-effect', `${actor.name} is under Superior Defense already`);
      if (resource(actor, 'focus') < SUPERIOR_DEFENSE_FOCUS) throw new RuleError('no-uses', `Superior Defense takes ${SUPERIOR_DEFENSE_FOCUS} Focus Points`);
      actor.resources!['focus']! -= SUPERIOR_DEFENSE_FOCUS;
      note([]);
      addEffect(ctx, actor, { id: 'superior-defense', sourceId: actor.id, until: forOneMinute(actor) });
      return;
    }
    case 'cloak-of-shadows': {
      need(hasFeature(actor, 'cloak-of-shadows'));
      if (effect(actor, 'cloak-of-shadows')) throw new RuleError('no-effect', `${actor.name} is cloaked in shadow already`);
      if (!inShadow(ctx.enc, actor)) throw new RuleError('no-shadow', 'Cloak of Shadows is drawn from Dim Light or Darkness');
      if (resource(actor, 'focus') < CLOAK_FOCUS) throw new RuleError('no-uses', `Cloak of Shadows takes ${CLOAK_FOCUS} Focus Points`);
      spendAction(ctx, actor, true);
      actor.resources!['focus']! -= CLOAK_FOCUS;
      note([]);
      const until = forOneMinute(actor);
      addEffect(ctx, actor, { id: 'cloak-of-shadows', sourceId: actor.id, until });
      addCondition(ctx, actor, { id: 'invisible', source: 'cloak-of-shadows', sourceId: actor.id, until });
      return;
    }
    case 'quivering-palm': {
      need(hasFeature(actor, 'quivering-palm'));
      const target = all(ctx.enc).find((c) => c.effects.some((state) => state.id === 'quivering-palm' && state.sourceId === actor.id));
      if (!target || !isActive(target)) throw new RuleError('no-target', 'Quivering Palm has set no vibrations going');
      if (cmd.choice !== undefined && cmd.choice !== 'attack') throw new RuleError('invalid-choice', "Quivering Palm ends with an action, or with one attack of the Attack action with choice 'attack'");
      if (!oncePerTurn(actor, 'quivering-palm')) throw new RuleError('once-per-turn', 'The vibrations are ended once on a turn');
      if (cmd.choice === 'attack') spendAttack(ctx, actor);
      else spendAction(ctx, actor);
      note([target.id]);
      removeEffects(ctx, target, (state) => state.id === 'quivering-palm' && state.sourceId === actor.id);
      blast([target], { name: 'Quivering Palm', source: 'quivering-palm', ability: 'con', dc: monkDc(actor) }, '10d12', 'force');
      return;
    }
    case 'hand-of-ultimate-mercy': {
      need(hasFeature(actor, 'hand-of-ultimate-mercy'));
      const target = targets[0];
      if (targets.length !== 1 || !target?.dead || target.creatureType === 'undead') throw new RuleError('invalid-target', 'Hand of Ultimate Mercy brings back one creature that is dead and was not Undead');
      if (!within(ctx.enc, target, actor, 5)) throw new RuleError('out-of-range', `${target.name} is out of reach: Hand of Ultimate Mercy is a touch`);
      if (resource(actor, 'focus') < MERCY_FOCUS) throw new RuleError('no-uses', `Hand of Ultimate Mercy takes ${MERCY_FOCUS} Focus Points`);
      spendAction(ctx, actor, true);
      spendResource(actor, 'hand-of-ultimate-mercy', 'Hand of Ultimate Mercy');
      actor.resources!['focus']! -= MERCY_FOCUS;
      note();
      revive(ctx, target, 'Hand of Ultimate Mercy', Math.max(1, rollDamage(ctx, { dice: '4d10', modifier: mod(actor, 'wis'), type: 'radiant', label: 'Hand of Ultimate Mercy' }).total));
      return;
    }
    case 'elemental-epitome': {
      need(hasFeature(actor, 'elemental-epitome'));
      const attunement = effect(actor, 'elemental-attunement');
      if (!attunement) throw new RuleError('no-effect', 'Elemental Epitome works while Elemental Attunement is active');
      const type = ELEMENTAL_TYPES.find((entry) => entry === cmd.choice);
      if (!type) throw new RuleError('invalid-choice', `The Resistance of Elemental Epitome is to one of: ${ELEMENTAL_TYPES.join(', ')}`);
      if (attunement.damageType === type) throw new RuleError('no-effect', `${actor.name} resists ${type} damage already`);
      if (!oncePerTurn(actor, 'elemental-epitome')) throw new RuleError('once-per-turn', 'The Resistance changes once on a turn');
      note([]);
      attunement.damageType = type;
      return;
    }
    case 'wholeness-of-body': {
      need(hasFeature(actor, 'wholeness-of-body'));
      spendBonus(ctx, actor);
      spendResource(actor, 'wholeness-of-body', 'Wholeness of Body');
      note([]);
      heal(ctx, actor, Math.max(1, ctx.rng.die(sheet.martialArtsDie) + mod(actor, 'wis')), { source: 'Wholeness of Body', sourceId: actor.id });
      return;
    }
    case 'lay-on-hands': {
      need(hasFeature(actor, 'lay-on-hands'));
      const target = targets[0] ?? actor;
      within30(target);
      const pool = resource(actor, 'lay-on-hands');
      const cures = layOnHandsCures(actor);
      if (cmd.choice !== undefined && cmd.choice !== 'heal' && !Object.hasOwn(cures, cmd.choice)) {
        throw new RuleError('invalid-choice', `Lay on Hands takes one of: heal, ${Object.keys(cures).join(', ')}`);
      }
      const cured = cmd.choice === undefined ? undefined : cures[cmd.choice];
      if (cured) {
        // 5 Hit Points of the pool for each condition taken off, as far as the pool goes.
        const borne = cured.filter((id) => has(target, id)).slice(0, Math.floor(pool / 5));
        if (!cured.some((id) => has(target, id))) throw new RuleError('invalid-target', `${target.name} has no condition Lay on Hands takes off that way`);
        if (borne.length === 0) throw new RuleError('no-uses', 'Removing a condition costs 5 Hit Points of Lay on Hands');
        spendBonus(ctx, actor);
        actor.resources!['lay-on-hands'] = pool - 5 * borne.length;
        note([target.id]);
        removeConditions(ctx, target, (state) => borne.includes(state.id));
        return;
      }
      const missing = target.hpMax - target.hp;
      const amount = cmd.amounts?.[0] ?? Math.min(pool, missing);
      if (missing <= 0) throw new RuleError('invalid-target', `${target.name} is at full Hit Points`);
      if (!Number.isInteger(amount) || amount < 1 || amount > pool) {
        throw new RuleError('invalid-amounts', `Lay on Hands has ${pool} Hit Points left to give`);
      }
      spendBonus(ctx, actor);
      note([target.id]);
      // The pool pays for what was healed, not for what a Boon of Fortitude adds to it.
      actor.resources!['lay-on-hands'] = pool - Math.min(amount, heal(ctx, target, amount, { source: 'Lay on Hands', sourceId: actor.id }));
      return;
    }
    case 'divine-sense': {
      need(levelIn(sheet, 'paladin') >= 3);
      spendBonus(ctx, actor);
      spendResource(actor, 'channel-divinity', 'Channel Divinity');
      // What the Paladin senses is for the GM to say.
      return note(all(ctx.enc).filter((c) => !c.dead && ['celestial', 'fiend', 'undead'].includes(c.creatureType) && distanceFeet(ctx.enc, actor, c) <= 60).map((c) => c.id));
    }
    case 'sacred-weapon': {
      need(hasFeature(actor, 'sacred-weapon'));
      if (effect(actor, 'sacred-weapon')) throw new RuleError('already-active', 'Sacred Weapon is already active');
      spendResource(actor, 'channel-divinity', 'Channel Divinity');
      note([]);
      // Ten minutes: longer than a fight.
      addEffect(ctx, actor, { id: 'sacred-weapon', sourceId: actor.id, value: Math.max(1, mod(actor, 'cha')) });
      return;
    }
    case 'abjure-foes': {
      need(hasFeature(actor, 'abjure-foes'));
      const limit = Math.max(1, mod(actor, 'cha'));
      if (targets.length === 0 || targets.length > limit || new Set(targets).size !== targets.length) {
        throw new RuleError('too-many-targets', `Abjure Foes takes 1 to ${limit} different creatures`);
      }
      for (const target of targets) {
        if (target.dead || !hostile(actor, target)) throw new RuleError('invalid-target', `${target.name} is not a foe to abjure`);
        if (distanceFeet(ctx.enc, actor, target) > 60) throw new RuleError('out-of-range', `${target.name} is more than 60 feet away`);
      }
      spendAction(ctx, actor, true);
      spendResource(actor, 'channel-divinity', 'Channel Divinity');
      note();
      for (const target of targets) {
        if (rollSave(ctx, target, 'wis', classSaveDc(actor, 'paladin'), { source: 'abjure-foes', against: ['frightened'] })) continue;
        const frightened = addCondition(ctx, target, { id: 'frightened', source: 'abjure-foes', sourceId: actor.id, endsOnDamage: true, until: forOneMinute(actor) });
        if (frightened) addEffect(ctx, target, { id: 'abjured', sourceId: actor.id, until: forOneMinute(actor) });
      }
      return;
    }
    case 'tireless': {
      need(hasFeature(actor, 'tireless'));
      spendAction(ctx, actor, true);
      spendResource(actor, 'tireless', 'Tireless');
      note([]);
      grantTempHp(ctx, actor, ctx.rng.die(8) + Math.max(1, mod(actor, 'wis')), 'Tireless');
      return;
    }
    case 'maneuver': {
      const id = cmd.maneuver;
      if (!id || !knowsManeuver(actor, id)) throw new RuleError('no-feature', `${actor.name} does not know that maneuver`);
      if (!inCombat(ctx)) throw new RuleError('not-in-combat', 'Maneuvers are used in a fight');
      if (superiority(actor) === undefined) throw new RuleError('no-uses', `${actor.name} has no Superiority Dice left`);
      const first = targets[0];
      const ally = (near = true): Combatant => {
        if (!first || first.id === actor.id || hostile(actor, first) || !isActive(first)) throw new RuleError('invalid-target', `${title(id)} needs an ally`);
        if (near) within30(first);
        return first;
      };
      switch (id) {
        case 'evasive-footwork':
          spendBonus(ctx, actor);
          addEffect(ctx, actor, { id: 'disengage', sourceId: actor.id, until: untilEndOfTurn(actor) });
          addEffect(ctx, actor, { id: 'evasive-footwork', sourceId: actor.id, until: untilStartOfNextTurn(actor), value: rollSuperiority(ctx, actor, id) });
          return;
        case 'feinting-attack':
          if (!first || !hostile(actor, first) || !isActive(first) || !canStepTo(ctx, actor, first)) throw new RuleError('invalid-target', 'Feinting Attack needs an enemy within reach');
          spendBonus(ctx, actor);
          spendSuperiority(ctx, actor, id, [first.id]);
          closeIn(ctx, actor, first);
          addEffect(ctx, first, { id: 'feinted', sourceId: actor.id, until: untilEndOfTurn(actor) });
          return;
        case 'lunging-attack':
          spendBonus(ctx, actor);
          spendSuperiority(ctx, actor, id);
          actor.turn.movement += effectiveSpeed(actor);
          addEffect(ctx, actor, { id: 'lunging', sourceId: actor.id, until: untilEndOfTurn(actor), value: actor.turn.walked ?? 0 });
          return;
        case 'rally': {
          const friend = ally();
          spendBonus(ctx, actor);
          grantTempHp(ctx, friend, rollSuperiority(ctx, actor, id, [friend.id]) + Math.floor(levelAs(actor, 'fighter') / 2), 'Rally');
          return;
        }
        case 'bait-and-switch': {
          const friend = ally();
          if (isIncapacitated(friend)) throw new RuleError('invalid-target', `${friend.name} cannot swap places`);
          if (!within(ctx.enc, friend, actor, 5)) throw new RuleError('out-of-range', `${friend.name} is more than 5 feet away`);
          // The swap costs 5 feet of movement.
          spendMovement(ctx, actor, 5, 'swap places');
          const value = rollSuperiority(ctx, actor, id, [friend.id]);
          // The two trade the enemies they stand next to; nobody gets an Opportunity Attack.
          swapPlaces(ctx.enc, actor, friend);
          addEffect(ctx, cmd.choice === 'ally' ? friend : actor, { id: 'bait-and-switch', sourceId: actor.id, until: untilStartOfNextTurn(actor), value });
          return;
        }
        case 'commanders-strike': {
          const friend = ally(false);
          const foe = targets[1];
          if (!foe || !hostile(actor, foe) || !isActive(foe)) throw new RuleError('no-target', "Commander's Strike names an ally, then the enemy it attacks");
          if (!canReactNow(friend)) throw new RuleError('no-reaction', `${friend.name} has no Reaction to attack with`);
          const weapon = orderedWeapon(ctx.enc, friend, foe);
          if (!weapon) throw new RuleError('out-of-reach', `${friend.name} cannot reach ${foe.name}`);
          spendAttack(ctx, actor);
          const sides = spendSuperiority(ctx, actor, id, [friend.id, foe.id]);
          friend.reactionUsed = true;
          if (weapon === 'natural') return void reflexStrike(ctx, friend, foe, false, true);
          if (weapon.melee) engagePair(ctx.enc, friend, foe);
          strike(ctx, friend, foe, { ...weapon, superiority: { label: "Commander's Strike", sides } });
          return;
        }
        default:
          throw new RuleError('wrong-time', `${title(id)} is not used as a command of its own`);
      }
    }
    case 'mantle-of-inspiration': {
      need(hasFeature(actor, 'mantle-of-inspiration'));
      const limit = Math.max(1, mod(actor, 'cha'));
      const fit = (target: Combatant): boolean => target.id !== actor.id && !hostile(actor, target) && !target.dead && distanceFeet(ctx.enc, actor, target) <= 60;
      if (targets.length === 0 || targets.length > limit || new Set(cmd.targets).size !== targets.length || !targets.every(fit)) {
        throw new RuleError('invalid-target', `Mantle of Inspiration takes up to ${limit} other allies within 60 feet`);
      }
      spendBonus(ctx, actor);
      spendResource(actor, 'bardic-inspiration', 'Bardic Inspiration');
      note();
      const amount = 2 * ctx.rng.die(sheet.inspirationDie || 6);
      for (const target of targets) grantTempHp(ctx, target, amount, 'Mantle of Inspiration');
      return;
    }
    case 'beguiling-magic': {
      need(hasFeature(actor, 'beguiling-magic'));
      const target = targets[0];
      const condition = cmd.choice ?? 'charmed';
      if (!actor.turn.beguiling) throw new RuleError('wrong-time', 'Beguiling Magic follows an Enchantment or Illusion spell cast with a spell slot this turn');
      if (condition !== 'charmed' && condition !== 'frightened') throw new RuleError('invalid-choice', 'Beguiling Magic charms or frightens');
      if (!target || !hostile(actor, target) || !isActive(target) || distanceFeet(ctx.enc, actor, target) > 60) throw new RuleError('invalid-target', 'Beguiling Magic needs an enemy within 60 feet');
      // Once per Long Rest; after that a use of Bardic Inspiration pays for it.
      spendResource(actor, resource(actor, 'beguiling-magic') > 0 ? 'beguiling-magic' : 'bardic-inspiration', 'Beguiling Magic');
      actor.turn.beguiling = false;
      note();
      const dc = spellSaveDc(actor, 'bard');
      if (!rollSave(ctx, target, 'wis', dc, { source: 'beguiling-magic', against: [condition] })) {
        addCondition(ctx, target, { id: condition, source: 'beguiling-magic', sourceId: actor.id, save: { ability: 'wis', dc }, until: forOneMinute(actor) });
      }
      return;
    }
    case 'mantle-of-majesty': {
      need(hasFeature(actor, 'mantle-of-majesty'));
      const known = sheet.spells.find((spell) => spell.index === 'command');
      const mechanics = SPELLS['command'];
      const silenced = castingBlocked(ctx.enc, actor);
      if (silenced) throw silenced;
      if (!known || !mechanics) throw new RuleError('unknown-spell', `${actor.name} does not have Command prepared`);
      const words = spellChoices(mechanics, actor);
      if (words && cmd.choice !== undefined && !words.includes(cmd.choice)) throw new RuleError('invalid-choice', `Command takes one of: ${words.join(', ')}`);
      const foes = resolveTargets(ctx, actor, known.name, targetSpec(actor, known, mechanics), cmd.targets ?? [], 0);
      const running = effect(actor, 'mantle-of-majesty');
      // Once per Long Rest; after that a spell slot of level 3 or higher brings it back.
      if (!running && resource(actor, 'mantle-of-majesty') < 1 && lowestSlot(actor, 3) === undefined) throw new RuleError('no-uses', `${actor.name} has no Mantle of Majesty left, and no spell slot of level 3 or higher to restore it`);
      spendBonus(ctx, actor);
      if (!running) {
        if (resource(actor, 'mantle-of-majesty') > 0) actor.resources!['mantle-of-majesty']! -= 1;
        else giveUpSlot(actor, lowestSlot(actor, 3));
        startConcentration(ctx, actor, 'mantle-of-majesty');
        addEffect(ctx, actor, { id: 'mantle-of-majesty', sourceId: actor.id, concentrationOf: actor.id, until: forOneMinute(actor) });
      }
      note();
      // Command without a slot; creatures the Bard has charmed fail their save.
      ctx.failing = { source: known.index, ids: foes.filter((foe) => foe.conditions.some((state) => state.id === 'charmed' && state.sourceId === actor.id)).map((foe) => foe.id) };
      const command: CastContext = { ctx, caster: actor, spell: known, targets: foes, castLevel: known.level, up: 0, usedSlot: false, state: { empowered: false }, ...spellNumbers(actor, known), ...(cmd.choice !== undefined ? { choice: cmd.choice } : {}) };
      whileCasting(ctx, { by: actor.id, spell: known.index, level: known.level }, () => mechanics.cast(command));
      delete ctx.failing;
      return;
    }
    case 'shadow-step': {
      need(hasFeature(actor, 'shadow-step'));
      // Improved Shadow Step: 1 Focus Point to step from and into the light, with an Unarmed Strike on arrival.
      const paid = cmd.choice === 'focus' || cmd.choice === 'focus-stun';
      // Its strike hits like any Unarmed Strike: a second point can go into a Stunning Strike.
      const stun = cmd.choice === 'focus-stun';
      if (stun && (!hasFeature(actor, 'stunning-strike') || actor.turn.stunUsed || resource(actor, 'focus') < 2)) throw new RuleError('no-uses', `${actor.name} cannot make a Stunning Strike with that`);
      if (paid) need(hasFeature(actor, 'improved-shadow-step'));
      else if (!inShadow(ctx.enc, actor)) throw new RuleError('no-shadows', 'Shadow Step needs Dim Light or Darkness');
      const target = targets[0];
      // The step ends on a square, and the enemy has to be next to it.
      const astray = new RuleError('invalid-target', 'The Unarmed Strike of Improved Shadow Step is for an enemy where the step ends');
      if (target && (!paid || !hostile(actor, target) || !isActive(target))) throw astray;
      if (paid && resource(actor, 'focus') < 1) throw new RuleError('no-uses', `${actor.name} has no Focus Points left`);
      spendBonus(ctx, actor);
      if (paid) actor.resources!['focus']! -= 1;
      note(target ? [target.id] : []);
      teleport(ctx, actor, cmd.at, featureLeap(actor, cmd.feature, cmd.choice));
      addEffect(ctx, actor, { id: 'shadow-step', sourceId: actor.id, until: untilEndOfTurn(actor) });
      if (target) {
        if (!adjacent(ctx.enc, actor, target)) throw astray;
        strike(ctx, actor, target, { profile: profileOf(actor, UNARMED), melee: true, twoHanded: false, ...(stun ? { stunning: true } : {}) });
      }
      return;
    }
    case 'moonlight-step': {
      need(hasFeature(actor, 'moonlight-step'));
      // Out of uses, a spell slot of level 2 or higher pays for one.
      const slot = resource(actor, 'moonlight-step') > 0 ? undefined : lowestSlot(actor, 2);
      if (resource(actor, 'moonlight-step') < 1 && slot === undefined) throw new RuleError('no-uses', `${actor.name} has no Moonlight Step left, and no spell slot of level 2 or higher to restore one`);
      spendBonus(ctx, actor);
      if (slot === undefined) actor.resources!['moonlight-step']! -= 1;
      else giveUpSlot(actor, slot);
      // Lunar Form, Shared Moonlight: a willing creature within 10 feet comes along, to within 10 feet of where the Druid lands.
      const guest = targets[0];
      if (guest && !(hasFeature(actor, 'lunar-form') && guest.id !== actor.id && !hostile(actor, guest) && isActive(guest) && within(ctx.enc, actor, guest, 10))) {
        throw new RuleError('invalid-target', 'Shared Moonlight takes a willing creature within 10 feet, at Druid level 14');
      }
      note(guest ? [guest.id] : []);
      teleport(ctx, actor, cmd.at, featureLeap(actor, cmd.feature));
      if (guest) arrive(ctx.enc, guest, actor);
      addEffect(ctx, actor, { id: 'moonlight-step', sourceId: actor.id, until: untilEndOfTurn(actor) });
      return;
    }
    case 'wrath-of-the-sea': {
      const running = effect(actor, 'wrath-of-the-sea');
      // The spray is the Druid's own, or one that the Oceanic Gift of a Druid put around this creature: then the numbers are that Druid's.
      const druid = seaDruid(ctx.enc, actor);
      need(druid !== undefined);
      if (cmd.choice !== undefined) {
        // Oceanic Gift: the Emanation goes around a willing creature within 60 feet instead, or around both for two uses of Wild Shape.
        const both = cmd.choice === 'both';
        const friend = targets[0];
        need(hasFeature(actor, 'oceanic-gift'));
        if (cmd.choice !== 'gift' && !both) throw new RuleError('invalid-choice', "Oceanic Gift takes 'gift' or 'both'");
        if (!friend || friend.id === actor.id || hostile(actor, friend) || !isActive(friend) || !within(ctx.enc, actor, friend, 60)) {
          throw new RuleError('invalid-target', 'Oceanic Gift takes a willing creature within 60 feet');
        }
        if (resource(actor, 'wild-shape') < (both ? 2 : 1)) throw new RuleError('no-uses', `${actor.name} does not have the uses of Wild Shape for that`);
        spendBonus(ctx, actor);
        actor.resources!['wild-shape']! -= both ? 2 : 1;
        note([friend.id]);
        // Used again, the feature leaves whomever it surrounded.
        for (const c of all(ctx.enc)) removeEffects(ctx, c, (state) => state.id === 'wrath-of-the-sea' && state.sourceId === actor.id);
        addEffect(ctx, friend, { id: 'wrath-of-the-sea', sourceId: actor.id, ...(hasFeature(actor, 'stormborn') ? { power: 'stormborn' } : {}) });
        if (both) addEffect(ctx, actor, { id: 'wrath-of-the-sea', sourceId: actor.id });
        return;
      }
      const target = targets[0];
      // A 5-foot Emanation reaches the creatures next to whoever it surrounds; Aquatic Affinity doubles it to 10 feet.
      const reached = (c: Combatant): boolean => c.id !== actor.id && isActive(c) && (hasFeature(druid!, 'aquatic-affinity') ? within(ctx.enc, c, actor, 10) : adjacent(ctx.enc, actor, c));
      if (target && !reached(target)) throw new RuleError('out-of-range', `${target.name} is outside the ocean spray`);
      if (running && !target) throw new RuleError('no-target', 'Wrath of the Sea needs a creature in the spray');
      spendBonus(ctx, actor);
      if (!running) {
        spendResource(actor, 'wild-shape', 'Wild Shape');
        const gifted = seaGift(ctx.enc, actor);
        if (gifted) removeEffects(ctx, gifted, (state) => state.id === 'wrath-of-the-sea' && state.sourceId === actor.id);
        addEffect(ctx, actor, { id: 'wrath-of-the-sea', sourceId: actor.id });
      }
      note();
      if (target && !rollSave(ctx, target, 'con', spellSaveDc(druid!, 'druid'), { source: 'wrath-of-the-sea' })) {
        applyDamage(ctx, target, [rollDamage(ctx, { dice: `${Math.max(1, mod(druid!, 'wis'))}d6`, type: 'cold', label: 'Wrath of the Sea' })], { source: 'Wrath of the Sea', sourceId: actor.id });
        if (!target.dead && largeOrSmaller(target)) shove(ctx, target, actor, 15);
      }
      return;
    }
    case 'bastion-of-law': {
      need(hasFeature(actor, 'bastion-of-law'));
      const dice = Number(cmd.choice ?? 1);
      const target = targets[0] ?? actor;
      if (!Number.isInteger(dice) || dice < 1 || dice > 5) throw new RuleError('invalid-choice', 'Bastion of Law takes 1 to 5 Sorcery Points');
      if (hostile(actor, target) || target.dead) throw new RuleError('invalid-target', 'Bastion of Law wards the Sorcerer or an ally');
      if (target.id !== actor.id) within30(target);
      if (resource(actor, 'sorcery-points') < dice) throw new RuleError('no-uses', `${actor.name} does not have ${dice} Sorcery Points`);
      spendAction(ctx, actor, true);
      actor.resources!['sorcery-points']! -= dice;
      note([target.id]);
      // One ward at a time: an earlier one ends.
      for (const other of all(ctx.enc)) removeEffects(ctx, other, (e) => e.id === 'bastion-of-law' && e.sourceId === actor.id);
      addEffect(ctx, target, { id: 'bastion-of-law', sourceId: actor.id, value: dice });
      return;
    }
    case 'awakened-mind': {
      need(hasFeature(actor, 'awakened-mind'));
      const target = targets[0];
      if (!target || target.id === actor.id || target.dead) throw new RuleError('no-target', 'Awakened Mind needs another creature');
      within30(target);
      spendBonus(ctx, actor);
      note();
      // Clairvoyant Combatant: an enemy bound this way saves or fights the Warlock at a loss. Out of uses, a Pact Magic slot pays.
      if (!hasFeature(actor, 'clairvoyant-combatant') || !hostile(actor, target)) return;
      const slot = resource(actor, 'clairvoyant-combatant') < 1 && cmd.choice === 'slot' ? pactSlot(actor) : undefined;
      if (resource(actor, 'clairvoyant-combatant') < 1 && slot === undefined) return;
      if (slot === undefined) actor.resources!['clairvoyant-combatant']! -= 1;
      else giveUpSlot(actor, slot);
      for (const other of all(ctx.enc)) removeEffects(ctx, other, (e) => e.id === 'clairvoyant' && e.sourceId === actor.id);
      if (!rollSave(ctx, target, 'wis', spellSaveDc(actor, 'warlock'), { source: 'clairvoyant-combatant' })) addEffect(ctx, target, { id: 'clairvoyant', sourceId: actor.id });
      return;
    }
    case 'elemental-attunement': {
      need(hasFeature(actor, 'elemental-attunement'));
      if (effect(actor, 'elemental-attunement')) throw new RuleError('no-effect', `${actor.name} is attuned to the elements already`);
      spendResource(actor, 'focus', 'Focus Points');
      note([]);
      // Elemental Epitome: Resistance to one of the five, Fire until the Monk picks another.
      addEffect(ctx, actor, { id: 'elemental-attunement', sourceId: actor.id, ...(hasFeature(actor, 'elemental-epitome') ? { damageType: 'fire' as const } : {}) });
      return;
    }
    case 'elemental-burst': {
      need(hasFeature(actor, 'elemental-burst'));
      const type = ELEMENTAL_TYPES.find((entry) => entry === cmd.choice);
      if (!type) throw new RuleError('invalid-choice', `Elemental Burst deals one of: ${ELEMENTAL_TYPES.join(', ')}`);
      const { caught, at } = sweep('Elemental Burst');
      if (resource(actor, 'focus') < 2) throw new RuleError('no-uses', `${actor.name} needs 2 Focus Points for Elemental Burst`);
      spendAction(ctx, actor, true);
      actor.resources!['focus']! -= 2;
      note(caught.map((t) => t.id));
      blast(caught, { name: 'Elemental Burst', source: 'elemental-burst', ability: 'dex', dc: monkDc(actor) }, `3d${sheet.martialArtsDie || 6}`, type, at);
      return;
    }
    case 'beasts-strike': {
      // The Ranger bids its Primal Companion to strike: the beast acts in its master's turn, on its own movement.
      need(hasFeature(actor, 'primal-companion'));
      const beast = beastOf(ctx.enc, actor);
      const strike = beast?.attacks?.[0];
      if (!beast || !strike) throw new RuleError('no-companion', `${actor.name}'s beast is not there to be bidden`);
      const twice = hasFeature(actor, 'bestial-fury');
      const quarry = targets.slice(0, twice ? 2 : 1);
      if (quarry.length === 0) throw new RuleError('no-target', "Beast's Strike needs a target");
      if (cmd.choice !== undefined && cmd.choice !== 'attack') throw new RuleError('invalid-choice', "Beast's Strike takes a Bonus Action, or one attack of the Attack action with choice 'attack'");
      for (const foe of quarry) {
        if (!hostile(actor, foe) || !isActive(foe)) throw new RuleError('invalid-target', `${foe.name} is not an enemy the beast can attack`);
        if (!beastReaches(ctx.enc, beast, foe)) throw new RuleError('out-of-range', `${foe.name} is too far for the beast`);
      }
      if (cmd.choice === 'attack') spendAttack(ctx, actor);
      else {
        spendBonus(ctx, actor);
        beast.turn.once.push(BIDDEN);
      }
      note(quarry.map((foe) => foe.id));
      // What it was bidden to do is its action of the turn: it does not Dodge as well.
      beast.turn.actions = 0;
      // Bestial Fury: two strikes, at one creature or two.
      for (let index = 0; index < (twice ? 2 : 1); index++) {
        const foe = quarry[index] ?? quarry[0]!;
        if (!isActive(foe) || !isActive(beast) || !beastReaches(ctx.enc, beast, foe)) continue;
        closeIn(ctx, beast, foe, false, strike.reach);
        monsterStrike(ctx, beast, foe, strike);
        // The Beast of the Sea holds one creature at a time.
        if (foe.conditions.some((state) => state.id === 'grappled' && state.sourceId === beast.id)) {
          for (const other of all(ctx.enc)) if (other !== foe) removeConditions(ctx, other, (state) => state.id === 'grappled' && state.sourceId === beast.id);
        }
      }
      return;
    }
    case 'beast-walk': {
      // The beast moves in its master's turn, without a word of command.
      need(hasFeature(actor, 'primal-companion'));
      const beast = beastOf(ctx.enc, actor);
      if (!beast) throw new RuleError('no-companion', `${actor.name}'s beast is not there`);
      if (!cmd.at) throw new RuleError('no-aim', 'The beast walks to a square: send it as `at`');
      boardMove(ctx, beast, { type: 'move', actorId: beast.id, to: cmd.at });
      return;
    }
    case 'exceptional-training': {
      // Bidden with a Bonus Action, the beast spends one of its own too: to Dash, Disengage, Dodge or Help.
      need(hasFeature(actor, 'exceptional-training'));
      const beast = beastOf(ctx.enc, actor);
      if (!beast) throw new RuleError('no-companion', `${actor.name}'s beast is not there to be bidden`);
      if (!beast.turn.once.includes(BIDDEN) || beast.turn.bonusUsed) throw new RuleError('wrong-time', 'Exceptional Training goes with a command given as a Bonus Action this turn');
      const choice = BEAST_MOVES.find((id) => id === cmd.choice);
      if (!choice) throw new RuleError('invalid-choice', `Exceptional Training takes one of: ${BEAST_MOVES.join(', ')}`);
      const foe = targets[0];
      if (choice === 'help' && !(foe && beastHelps(ctx.enc, beast).includes(foe))) throw new RuleError('invalid-target', 'The beast helps against an enemy within 5 feet of it');
      beast.turn.bonusUsed = true;
      note(choice === 'help' ? [foe!.id] : [beast.id]);
      if (choice === 'dash') beast.turn.movement += effectiveSpeed(beast);
      else if (choice === 'disengage') addEffect(ctx, beast, { id: 'disengage', sourceId: beast.id, until: untilEndOfTurn(beast) });
      else if (choice === 'dodge') addEffect(ctx, beast, { id: 'dodge', sourceId: beast.id, until: untilStartOfNextTurn(actor) });
      else addEffect(ctx, foe!, { id: 'helped', sourceId: beast.id, until: untilStartOfNextTurn(actor) });
      return;
    }
    case 'primal-companion': {
      // A beast that died is called back: a Magic action and a spell slot at its side, and a minute later it stands there again.
      need(hasFeature(actor, 'primal-companion'));
      const fallen = fallenBeast(ctx.enc, actor);
      if (!fallen) throw new RuleError('no-companion', `${actor.name} has no fallen beast within 5 feet`);
      const level = lowestSlot(actor, 1);
      if (level === undefined) throw new RuleError('no-slot', `${actor.name} has no spell slot to call the beast back with`);
      spendAction(ctx, actor, true);
      giveUpSlot(actor, level);
      note([fallen.id]);
      addEffect(ctx, actor, { id: 'beast-returns', sourceId: actor.id, value: ctx.enc.round + 10 });
      return;
    }
    case 'starry-form': {
      need(hasFeature(actor, 'starry-form'));
      const running = effect(actor, 'starry-form');
      const chosen = cmd.choice as (typeof CONSTELLATIONS)[number] | undefined;
      if (chosen !== undefined && !CONSTELLATIONS.includes(chosen)) throw new RuleError('invalid-choice', `Starry Form takes one of: ${CONSTELLATIONS.join(', ')}`);
      const target = targets[0];
      const aim = (): Combatant => {
        if (!target || !hostile(actor, target) || !isActive(target)) throw new RuleError('no-target', 'The Archer needs an enemy to shoot at');
        if (distanceFeet(ctx.enc, actor, target) > 60) throw new RuleError('out-of-range', `${target.name} is more than 60 feet away`);
        return target;
      };
      if (!running) {
        // Taking the form: a Bonus Action and a use of Wild Shape. The Archer shoots at once if a target is named.
        if (!chosen) throw new RuleError('invalid-choice', `Choose a constellation: ${CONSTELLATIONS.join(', ')}`);
        const quarry = chosen === 'archer' && target ? aim() : undefined;
        spendBonus(ctx, actor);
        spendResource(actor, 'wild-shape', 'Wild Shape');
        note(quarry ? [quarry.id] : []);
        addEffect(ctx, actor, { id: 'starry-form', sourceId: actor.id, choice: chosen });
        if (quarry) archerShot(ctx, actor, quarry);
        return;
      }
      if (chosen !== undefined && chosen !== running.choice) {
        // Twinkling Constellations: another constellation, once on each turn, at no cost.
        // Before level 10 the form is taken on anew: a Bonus Action and another use of Wild Shape.
        if (!hasFeature(actor, 'twinkling-constellations')) {
          const quarry = chosen === 'archer' && target ? aim() : undefined;
          spendBonus(ctx, actor);
          spendResource(actor, 'wild-shape', 'Wild Shape');
          running.choice = chosen;
          note(quarry ? [quarry.id] : []);
          if (quarry) archerShot(ctx, actor, quarry);
          return;
        }
        if (!oncePerTurn(actor, 'constellation')) throw new RuleError('once-per-turn', 'The constellation changes once on each turn');
        running.choice = chosen;
        note([]);
        return;
      }
      if (running.choice !== 'archer') throw new RuleError('invalid-choice', 'Only the Archer has something to do on later turns');
      const quarry = aim();
      spendBonus(ctx, actor);
      note([quarry.id]);
      archerShot(ctx, actor, quarry);
      return;
    }
    case 'hand-of-healing': {
      need(hasFeature(actor, 'hand-of-healing'));
      const target = targets[0] ?? actor;
      const flurry = cmd.choice === 'flurry';
      if (cmd.choice !== undefined && !flurry) throw new RuleError('invalid-choice', "Hand of Healing takes no choice, or 'flurry' to replace a strike of Flurry of Blows");
      if (target.dead || hostile(actor, target)) throw new RuleError('invalid-target', 'Hand of Healing mends the Monk or an ally');
      if (target.id !== actor.id) within30(target);
      if (flurry) {
        // In place of a strike of Flurry of Blows, with no Focus Point for the healing: one strike of the flurry,
        // and the others for a use each of Flurry of Healing and Harm. It can be the strike that begins the flurry.
        const first = !actor.turn.once.includes('healing-flurry');
        if (!first && resource(actor, 'flurry-of-healing-and-harm') < 1) throw new RuleError('once-per-turn', 'One strike of a Flurry of Blows can become a Hand of Healing');
        if (actor.turn.flurryLeft > 0) {
          actor.turn.flurryLeft -= 1;
        } else {
          if (!hasFeature(actor, 'monks-focus') || resource(actor, 'focus') < flurryCost(actor)) throw new RuleError('no-uses', `${actor.name} has no Focus Points left`);
          beginFlurry(ctx, actor, target);
        }
        if (first) oncePerTurn(actor, 'healing-flurry');
        else actor.resources!['flurry-of-healing-and-harm']! -= 1;
      } else {
        if (resource(actor, 'focus') < 1) throw new RuleError('no-uses', `${actor.name} has no Focus Points left`);
        spendAction(ctx, actor, true);
        actor.resources!['focus']! -= 1;
      }
      note([target.id]);
      heal(ctx, target, rollDamage(ctx, { dice: `1d${sheet.martialArtsDie || 6}`, modifier: Math.max(0, mod(actor, 'wis')), type: 'radiant', label: 'Hand of Healing' }).total, { source: 'Hand of Healing', sourceId: actor.id });
      // Physician's Touch: the touch also ends one condition.
      const ended = hasFeature(actor, 'physicians-touch') ? MENDED.find((id) => has(target, id)) : undefined;
      if (ended) removeConditions(ctx, target, (state) => state.id === ended);
      return;
    }
    case 'psychic-teleportation': {
      need(hasFeature(actor, 'soul-blades'));
      // The thrown blade lands 10 feet away for each point of the die, and the Rogue appears where it lands.
      if (!ctx.enc.board) throw new RuleError('no-board', 'Psychic Teleportation has nowhere to go outside a fight');
      if (!cmd.at) throw new RuleError('no-aim', 'Psychic Teleportation names the square to land on ("at")');
      spendBonus(ctx, actor);
      spendResource(actor, 'psionic-dice', 'Psionic Energy Dice');
      note([]);
      teleport(ctx, actor, cmd.at, featureLeap(actor, cmd.feature));
      return;
    }
    case 'invoke-duplicity': {
      need(hasFeature(actor, 'invoke-duplicity'));
      const running = effect(actor, 'invoke-duplicity');
      const swap = cmd.choice === 'swap';
      if (cmd.choice !== undefined && !swap) throw new RuleError('invalid-choice', "Invoke Duplicity takes no choice, or 'swap' with Trickster's Transposition");
      if (swap) need(hasFeature(actor, 'tricksters-transposition'));
      if (!ctx.enc.board || !actor.at) throw new RuleError('no-board', 'The illusion needs a fight to stand in');
      if (!cmd.at) throw new RuleError('no-aim', 'Invoke Duplicity names the square for the illusion ("at")');
      // Made on a free square within 30 feet that the Cleric sees; moved up to 30 feet from where it stands.
      const to = squareOf(cmd.at);
      if (!canLandOn(ctx.enc, actor, to, { ...LEAPS.near, ...(running?.at ? { from: running.at } : {}) })) {
        throw new RuleError('out-of-range', 'The illusion appears on a free square within 30 feet that the Cleric sees, and moves up to 30 feet at a time');
      }
      spendBonus(ctx, actor);
      if (!running) spendResource(actor, 'channel-divinity', 'Channel Divinity');
      note([]);
      // Trickster's Transposition: the Cleric appears there, and the illusion where the Cleric stood.
      const left = actor.at;
      if (swap) boardWalk.carry?.(ctx, actor, [to], 'teleport');
      actor.effects = actor.effects.filter((e) => e.id !== 'invoke-duplicity');
      // It lasts a minute from when it was made, wherever it is moved.
      addEffect(ctx, actor, { id: 'invoke-duplicity', sourceId: actor.id, at: swap ? left : to, until: running?.until ?? forOneMinute(actor) });
      return;
    }
    case 'beasts-of-ill-omen': {
      need(hasFeature(actor, 'beasts-of-ill-omen'));
      const target = targets[0];
      if (!target || !hostile(actor, target) || !isActive(target)) throw new RuleError('no-target', 'The shadow beast needs an enemy to hound');
      if (distanceFeet(ctx.enc, actor, target) > 90) throw new RuleError('out-of-range', `${target.name} is more than 90 feet away`);
      if (resource(actor, 'sorcery-points') < ILL_OMEN_COST) throw new RuleError('no-uses', `${actor.name} does not have ${ILL_OMEN_COST} Sorcery Points`);
      spendBonus(ctx, actor);
      actor.resources!['sorcery-points']! -= ILL_OMEN_COST;
      note();
      for (const other of all(ctx.enc)) removeEffects(ctx, other, (e) => e.id === 'ill-omen' && e.sourceId === actor.id);
      addEffect(ctx, target, { id: 'ill-omen', sourceId: actor.id });
      return;
    }
    case 'healing-light': {
      need(hasFeature(actor, 'healing-light'));
      const dice = Number(cmd.choice ?? 1);
      const target = targets[0] ?? actor;
      if (!Number.isInteger(dice) || dice < 1 || dice > Math.max(1, mod(actor, 'cha'))) throw new RuleError('invalid-choice', `Healing Light spends 1 to ${Math.max(1, mod(actor, 'cha'))} dice at once`);
      if (resource(actor, 'healing-light') < dice) throw new RuleError('no-uses', `${actor.name} does not have ${dice} dice of Healing Light left`);
      if (target.dead || hostile(actor, target)) throw new RuleError('invalid-target', 'Healing Light heals the Warlock or an ally');
      if (distanceFeet(ctx.enc, actor, target) > 60) throw new RuleError('out-of-range', `${target.name} is more than 60 feet away`);
      spendBonus(ctx, actor);
      actor.resources!['healing-light']! -= dice;
      note([target.id]);
      heal(ctx, target, rollDamage(ctx, { dice: `${dice}d6`, type: 'radiant', label: 'Healing Light' }).total, { source: 'Healing Light', sourceId: actor.id });
      return;
    }
    case 'illusory-self': {
      // No action: a spell slot of level 2 or higher makes the duplicate ready again.
      need(hasFeature(actor, 'illusory-self'));
      const level = Number(cmd.choice ?? lowestSlot(actor, 2));
      if (resource(actor, 'illusory-self') > 0) throw new RuleError('invalid-choice', 'Illusory Self is ready');
      if (!Number.isInteger(level) || level < 2) throw new RuleError('invalid-choice', 'Illusory Self takes a spell slot of level 2 or higher');
      giveUpSlot(actor, level);
      actor.resources!['illusory-self'] = 1;
      note([]);
      return;
    }
    case 'lucky': {
      // A Luck Point: Advantage on the d20 the character rolls next.
      need(hasFeat(actor, 'lucky'));
      if (effect(actor, 'lucky')) throw new RuleError('already-active', `${actor.name} already has a Luck Point riding on the next roll`);
      spendResource(actor, 'luck-points', 'Luck Points');
      note([]);
      addEffect(ctx, actor, { id: 'lucky', sourceId: actor.id });
      return;
    }
    case 'battle-medic': {
      // Healer: a use of a Healer's Kit lets a creature within 5 feet spend one of its Hit Point Dice.
      need(hasFeat(actor, 'healer'));
      const target = targets[0] ?? actor;
      if (!actor.gear?.includes('healers-kit')) throw new RuleError('no-item', `${actor.name} has no Healer's Kit`);
      if (target.dead || hostile(actor, target)) throw new RuleError('invalid-target', 'Battle Medic tends to the character or an ally');
      if (target.id !== actor.id) within30(target);
      if (!target.sheet || (target.hitDice ?? 0) < 1) throw new RuleError('no-uses', `${target.name} has no Hit Point Dice left`);
      spendAction(ctx, actor);
      const die = hitDiceOf(target.sheet).at(-target.hitDice!)!;
      target.hitDice = target.hitDice! - 1;
      note([target.id]);
      heal(ctx, target, rollDamage(ctx, { dice: `1d${die}`, modifier: actor.proficiencyBonus, type: 'radiant', label: 'Battle Medic', rerollOnes: true }).total, { source: 'Battle Medic', sourceId: actor.id });
      return;
    }
    case 'inspiring-smite': {
      need(hasFeature(actor, 'inspiring-smite'));
      if (!actor.turn.once.includes(SMITTEN)) throw new RuleError('no-smite', 'Inspiring Smite comes right after a Divine Smite');
      const chosen = targets.length > 0 ? targets : [actor];
      for (const target of chosen) {
        within30(target);
        if (hostile(actor, target)) throw new RuleError('invalid-target', 'Inspiring Smite is for creatures of your choice: your own side');
      }
      spendResource(actor, 'channel-divinity', 'Channel Divinity');
      actor.turn.once = actor.turn.once.filter((id) => id !== SMITTEN);
      note(chosen.map((target) => target.id));
      // 2d8 plus the Paladin's level, split as the command says, or evenly with what is left over going to the first.
      const total = ctx.rng.die(8) + ctx.rng.die(8) + levelAs(actor, 'paladin');
      const asked = cmd.amounts?.length === chosen.length && cmd.amounts.every((amount) => Number.isInteger(amount) && amount >= 0) && cmd.amounts.reduce((sum, amount) => sum + amount, 0) <= total ? cmd.amounts : undefined;
      chosen.forEach((target, i) => grantTempHp(ctx, target, asked?.[i] ?? Math.floor(total / chosen.length) + (i < total % chosen.length ? 1 : 0), 'Inspiring Smite'));
      return;
    }
    case 'peerless-athlete': {
      need(hasFeature(actor, 'peerless-athlete'));
      if (effect(actor, 'peerless-athlete')) throw new RuleError('running', `${actor.name} is a Peerless Athlete already`);
      spendBonus(ctx, actor);
      spendResource(actor, 'channel-divinity', 'Channel Divinity');
      note([]);
      // An hour: the fight.
      addEffect(ctx, actor, { id: 'peerless-athlete', sourceId: actor.id });
      return;
    }
    case 'living-legend': {
      need(hasFeature(actor, 'living-legend'));
      if (effect(actor, 'living-legend')) throw new RuleError('running', `${actor.name} is a Living Legend already`);
      // A spent use comes back for a spell slot of level 5.
      const slot = resource(actor, 'living-legend') > 0 ? undefined : (actor.slots?.[4] ?? 0) > 0 ? 5 : undefined;
      if (resource(actor, 'living-legend') < 1 && slot === undefined) throw new RuleError('no-uses', `${actor.name} has no Living Legend left, and no spell slot of level 5 to restore it`);
      spendBonus(ctx, actor);
      if (slot === undefined) actor.resources!['living-legend']! -= 1;
      else giveUpSlot(actor, slot);
      note([]);
      addEffect(ctx, actor, { id: 'living-legend', sourceId: actor.id, until: forTenMinutes(actor) });
      return;
    }
    case 'telekinetic-movement': {
      need(psiWarrior(actor));
      const target = targets[0];
      if (!target || target.id === actor.id || hostile(actor, target) || !isActive(target)) throw new RuleError('invalid-target', 'Telekinetic Movement moves a willing creature other than yourself');
      within30(target);
      if (!sees(ctx.enc, actor, target)) throw new RuleError('unseen', `${actor.name} cannot see ${target.name}`);
      useOrBuy(actor, 'telekinetic-movement', 'Telekinetic Movement', 'psionic-dice', 1);
      spendAction(ctx, actor, true);
      note([target.id]);
      // The creature is set down on a free square within 30 feet of where it stood; nothing strikes at it on the way.
      teleport(ctx, target, cmd.at, { feet: PSIONIC_FEET, sight: false });
      return;
    }
    case 'psi-powered-leap': {
      need(hasFeature(actor, 'telekinetic-adept'));
      if (effect(actor, 'psi-leap')) throw new RuleError('running', `${actor.name} is in the air already`);
      useOrBuy(actor, 'psi-powered-leap', 'Psi-Powered Leap', 'psionic-dice', 1);
      spendBonus(ctx, actor);
      note([]);
      // A Fly Speed of twice the Speed until the turn ends: what that adds is there to move with at once.
      const before = effectiveSpeed(actor);
      addEffect(ctx, actor, { id: 'psi-leap', sourceId: actor.id, value: actor.speed * 2, until: untilEndOfTurn(actor) });
      actor.turn.movement += Math.max(0, effectiveSpeed(actor) - before);
      return;
    }
    case 'bulwark-of-force': {
      need(hasFeature(actor, 'bulwark-of-force'));
      const chosen = targets.length > 0 ? targets : [actor];
      const most = Math.max(1, mod(actor, 'int'));
      if (chosen.length > most) throw new RuleError('too-many-targets', `Bulwark of Force shields ${most} creature${most === 1 ? '' : 's'}`);
      for (const target of chosen) {
        within30(target);
        if (hostile(actor, target)) throw new RuleError('invalid-target', 'Bulwark of Force is for creatures of your choice: your own side');
      }
      useOrBuy(actor, 'bulwark-of-force', 'Bulwark of Force', 'psionic-dice', 1);
      spendBonus(ctx, actor);
      note(chosen.map((target) => target.id));
      for (const other of all(ctx.enc)) removeEffects(ctx, other, (state) => state.id === 'bulwark-of-force' && state.sourceId === actor.id);
      for (const target of chosen) addEffect(ctx, target, { id: 'bulwark-of-force', sourceId: actor.id, until: forOneMinute(actor) });
      return;
    }
    case 'revelation-in-flesh': {
      need(hasFeature(actor, 'revelation-in-flesh'));
      // One Sorcery Point for each thing the body gains, named in `choice` with commas between.
      const gains = [...new Set((cmd.choice ?? '').split(',').filter((part) => part !== ''))];
      if (gains.length === 0 || gains.some((gain) => !(FLESH_REVELATIONS as readonly string[]).includes(gain))) throw new RuleError('invalid-choice', `Revelation in Flesh: one or more of ${FLESH_REVELATIONS.join(', ')}`);
      if (resource(actor, 'sorcery-points') < gains.length) throw new RuleError('no-uses', `${actor.name} needs ${gains.length} Sorcery Point${gains.length === 1 ? '' : 's'} for that`);
      spendBonus(ctx, actor);
      actor.resources!['sorcery-points']! -= gains.length;
      note([]);
      addEffect(ctx, actor, { id: 'revelation-in-flesh', sourceId: actor.id, choice: gains.join(','), value: actor.speed, until: forTenMinutes(actor) });
      return;
    }
    case 'warping-implosion': {
      need(hasFeature(actor, 'warping-implosion'));
      if (ctx.enc.board && !cmd.at) throw new RuleError('no-aim', `${actor.name} names the square to land on ("at")`);
      // The middle of the space it leaves.
      const left = actor.at ? { x: actor.at.x + 0.5, y: actor.at.y + 0.5 } : undefined;
      const caught = all(ctx.enc).filter((c) => c.id !== actor.id && !c.dead && present(c) && within(ctx.enc, actor, c, 30));
      // A spent use comes back for 5 Sorcery Points.
      useOrBuy(actor, 'warping-implosion', 'Warping Implosion', 'sorcery-points', 5);
      spendAction(ctx, actor, true);
      note(caught.map((c) => c.id));
      teleport(ctx, actor, cmd.at, { feet: 120, sight: true });
      // Everyone within 30 feet of the space it left: 3d10 Force damage and a pull straight toward that space, or half the damage on a save.
      const failed = burst(ctx, actor, caught, [rollDamage(ctx, { dice: '3d10', type: 'force', label: 'Warping Implosion' })], { name: 'Warping Implosion', source: 'warping-implosion', ability: 'str', dc: spellSaveDc(actor, 'sorcerer'), onSuccess: 'half', ...(left ? { at: left } : {}) });
      if (left) for (const c of failed) if (!c.dead) draw(ctx, c, left, 30, 'Warping Implosion');
      return;
    }
    case 'travel-along-the-tree': {
      need(hasFeature(actor, 'travel-along-the-tree') && raging(actor));
      const far = cmd.choice === 'far';
      if (cmd.choice !== undefined && !far) throw new RuleError('invalid-choice', "Travel along the Tree: 'far' for the long step of this Rage, or nothing");
      if (far && effect(actor, 'tree-travel')) throw new RuleError('no-uses', 'The long step is once for each Rage');
      if (!far && targets.length > 0) throw new RuleError('invalid-target', 'Only the long step takes others along');
      const guests = willingNear(ctx, actor, targets, { feet: 10, most: 6 }, 'Travel along the Tree');
      // Part of entering the Rage on the turn it began; a Bonus Action after that.
      if (actor.turn.once.includes('rage') && !actor.turn.once.includes('tree-step')) actor.turn.once.push('tree-step');
      else spendBonus(ctx, actor);
      note(guests.map((guest) => guest.id));
      if (far) addEffect(ctx, actor, { id: 'tree-travel', sourceId: actor.id });
      teleport(ctx, actor, cmd.at, featureLeap(actor, cmd.feature, cmd.choice));
      bringAlong(ctx, actor, guests);
      return;
    }
    case 'telekinetic-shove': {
      // Telekinetic: a creature within 30 feet saves on Strength or is moved 5 feet toward the character or away from it.
      need(hasFeat(actor, 'telekinetic'));
      const target = targets[0];
      if (!target || target.id === actor.id || target.dead) throw new RuleError('no-target', 'Telekinetic Shove needs another creature');
      if (cmd.choice !== 'toward' && cmd.choice !== 'away') throw new RuleError('invalid-choice', "Telekinetic Shove moves the creature 'toward' or 'away'");
      within30(target);
      if (cmd.choice === 'toward' && !hostile(actor, target)) throw new RuleError('invalid-choice', 'An ally can only be moved away, out of melee');
      spendBonus(ctx, actor);
      note([target.id]);
      // An ally lets itself be moved.
      const dc = featDc(actor, sheet.featAbilities.telekinetic ?? 'int');
      if (hostile(actor, target) && rollSave(ctx, target, 'str', dc, { source: 'telekinetic-shove' })) return;
      if (cmd.choice === 'away') shove(ctx, target, actor, 5);
      else draw(ctx, target, actor, 5);
      return;
    }
    case 'tides-of-chaos': {
      need(hasFeature(actor, 'tides-of-chaos'));
      spendResource(actor, 'tides-of-chaos', 'Tides of Chaos');
      note([]);
      addEffect(ctx, actor, { id: 'tides-of-chaos', sourceId: actor.id });
      return;
    }
    case 'arcane-ward': {
      need(hasFeature(actor, 'arcane-ward'));
      const level = Number(cmd.choice);
      if (!Number.isInteger(level) || level < 1) throw new RuleError('invalid-choice', 'Name the level of the spell slot the Arcane Ward takes');
      if (resource(actor, 'arcane-ward') >= (sheet.resourcesMax['arcane-ward'] ?? 0)) throw new RuleError('invalid-choice', 'The Arcane Ward is whole');
      spendBonus(ctx, actor);
      giveUpSlot(actor, level);
      mendWard(actor, level);
      note([]);
      return;
    }
    case 'portent': {
      need(hasFeature(actor, 'portent'));
      const face = Number(cmd.choice);
      const held = actor.portent ?? [];
      const target = targets[0] ?? actor;
      if (!held.includes(face)) throw new RuleError('invalid-choice', `${actor.name} holds no foretelling roll of ${cmd.choice ?? '?'}`);
      if (target.dead) throw new RuleError('invalid-target', `${target.name} is dead`);
      if (!oncePerTurn(actor, 'portent')) throw new RuleError('once-per-turn', 'Portent replaces one roll a turn');
      actor.portent = held.filter((_, index) => index !== held.indexOf(face));
      ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'portent', targets: [target.id], roll: face });
      // The creature's next d20 is this number, if it comes before the Diviner's next turn.
      addEffect(ctx, target, { id: 'portent', sourceId: actor.id, value: face, until: untilStartOfNextTurn(actor) });
      return;
    }
    case 'spiritual-weapon': {
      // (Divine Intervention or a Wish may have cast it for one that has not prepared it.)
      const known = [...sheet.spells, ...bestowed(actor)].find((spell) => spell.index === 'spiritual-weapon');
      const target = targets[0];
      if (!known || !effect(actor, 'spiritual-weapon')) throw new RuleError('no-effect', `${actor.name} has no Spiritual Weapon out`);
      if (!target) throw new RuleError('no-target', 'Choose a target for the Spiritual Weapon');
      spendBonus(ctx, actor);
      const numbers = spellNumbers(actor, known);
      return spiritualWeaponAttack(ctx, actor, target, numbers.attackBonus, numbers.abilityModifier);
    }
  }
}

/* ------------------------------ turn flow ------------------------------ */

function nextIndex(ctx: Ctx): void {
  const { enc } = ctx;
  // Time Stop: a turn of its caster is over. After the last of them, or with the caster out of it, time moves again.
  const last = enc.combatants[currentId(enc) ?? ''];
  const stop = last ? effect(last, 'time-stop') : undefined;
  if (last && stop) {
    if ((stop.value ?? 0) > 0 && !last.dead && !isIncapacitated(last)) stop.value = stop.value! - 1;
    else resumeTime(ctx, last);
  }
  delete enc.interlude;
  // A turn outside the order comes before the first creature whose Initiative is lower, or as the round ends.
  const next = enc.order[enc.turnIndex + 1];
  const due = enc.extraTurns?.[0];
  if (due && (next === undefined || due.at > (enc.initiative[next] ?? 0))) {
    if (enc.extraTurns!.length > 1) enc.extraTurns!.shift();
    else delete enc.extraTurns;
    enc.interlude = due.id;
    return;
  }
  enc.turnIndex += 1;
  if (enc.turnIndex >= enc.order.length) {
    enc.turnIndex = 0;
    enc.round += 1;
    ctx.events.push({ type: 'round_start', round: enc.round });
  }
}

/**
 * Searing Vengeance: when a Celestial Warlock or an ally within 60 feet of it
 * is about to make a Death Saving Throw, the creature has half its Hit Points
 * back and stands up, and each enemy within 30 feet of it takes 2d8 + the
 * Warlock's Charisma modifier Radiant damage and is Blinded until the turn ends.
 */
function searingVengeance(ctx: Ctx, c: Combatant): boolean {
  const warlock = all(ctx.enc).find(
    (w) => hasFeature(w, 'searing-vengeance') && resource(w, 'searing-vengeance') > 0 && autoOn(w, 'searing-vengeance') && !w.dead && !hostile(w, c) && (w === c || (isActive(w) && within(ctx.enc, w, c, 60))) &&
      wants(ctx, w, 'searing-vengeance', { when: 'dying', target: c }),
  );
  if (!warlock) return false;
  warlock.resources!['searing-vengeance']! -= 1;
  ctx.events.push({ type: 'feature', combatantId: warlock.id, feature: 'searing-vengeance', targets: [c.id] });
  if (heal(ctx, c, Math.floor(c.hpMax / 2), { source: 'Searing Vengeance', sourceId: warlock.id }) < 1) return false;
  removeConditions(ctx, c, (state) => state.id === 'prone');
  const turn = ctx.enc.combatants[currentId(ctx.enc) ?? ''] ?? c;
  for (const foe of all(ctx.enc).filter((other) => hostile(c, other) && isActive(other) && present(other) && within(ctx.enc, other, c, 30))) {
    applyDamage(ctx, foe, [rollDamage(ctx, { dice: '2d8', modifier: Math.max(0, mod(warlock, 'cha')), type: 'radiant', label: 'Searing Vengeance' })], { source: 'Searing Vengeance', sourceId: warlock.id });
    if (!foe.dead) addCondition(ctx, foe, { id: 'blinded', source: 'searing-vengeance', sourceId: warlock.id, until: untilEndOfTurn(turn) });
  }
  return true;
}

function deathSave(ctx: Ctx, c: Combatant): void {
  if (searingVengeance(ctx, c)) return;
  // Survivor, Defy Death: Advantage, and an 18 or a 19 counts as a 20.
  const survivor = hasFeature(c, 'survivor');
  const advantage = [...(effect(c, 'beacon-of-hope') ? ['Beacon of Hope'] : []), ...(survivor ? ['Survivor'] : [])];
  const adds = deathSaveAdds(ctx, c);
  playersRoll(ctx, c, testOf(c, { roll: 'death', source: 'Death Saving Throw' }, adds.shown, advantage));
  const rolled = d20(ctx, c, advantage.length > 0 ? 'advantage' : 'normal').natural;
  const modifier = adds.rolled();
  // A Periapt of Wound Closure turns a roll of 9 or lower into a 10.
  const lifted = traitOf(modsOf(c), 'life-preservation') ? Math.max(10, rolled) : rolled;
  const natural = survivor && lifted >= 18 ? 20 : lifted;
  let result: Extract<CombatEvent, { type: 'death_save' }>['result'];
  if (natural === 20) {
    result = 'revived';
    c.hp = 1;
    c.deathSaves = { successes: 0, failures: 0 };
  } else if (natural !== 1 && natural + modifier >= 10) {
    c.deathSaves.successes += 1;
    result = c.deathSaves.successes >= 3 ? 'stable' : 'success';
  } else {
    c.deathSaves.failures += natural === 1 ? 2 : 1;
    result = c.deathSaves.failures >= 3 ? 'dead' : 'failure';
  }
  ctx.events.push({ type: 'death_save', combatantId: c.id, natural, ...(modifier !== 0 ? { modifier } : {}), successes: c.deathSaves.successes, failures: Math.min(3, c.deathSaves.failures), result });
  if (result === 'revived') removeConditions(ctx, c, (s) => s.source === 'dying' && s.id === 'unconscious');
  if (result === 'stable') {
    steady(c);
  }
  if (result === 'dead') kill(ctx, c);
}

function endOfTurn(ctx: Ctx, c: Combatant): void {
  endHands(ctx.enc, c);
  monsterTurnEnd(ctx, c);
  pursuits(ctx, c);
  heave(ctx);
  suffocate(ctx, c);
  // Delayed Blast Fireball: a d6 more for each turn of its caster the bead has waited through.
  const bead = effect(c, 'delayed-blast-fireball');
  if (bead) bead.value = (bead.value ?? 0) + 1;
  // Whoever hid and now stands in plain sight of an enemy is hidden no more.
  for (const other of all(ctx.enc)) if (stealthOf(other) !== undefined && present(other) && !canHideAt(ctx.enc, other)) unhide(ctx, other);
  // Whoever walked more than 60 feet from the one it is bound to has ended the Warding Bond.
  strainBonds(ctx);
  // Compelled Duel: the challenger has ended its turn more than 30 feet from the one it challenged.
  const challenged = (state: EffectState): boolean => state.id === 'compelled-duel' && state.sourceId === c.id;
  for (const other of all(ctx.enc)) {
    if (other.effects.some(challenged) && present(other) && distanceFeet(ctx.enc, c, other) > DUEL_FEET) endOn(ctx, other, challenged);
  }
  // Crown of Madness: the spell ends when a turn of its caster passes without the Magic action that keeps it, or with nobody left under the crown.
  if (c.concentration === 'crown-of-madness' && !(c.turn.begun?.includes('crown-of-madness') && all(ctx.enc).some((other) => other.conditions.some((state) => wearsCrown(state) && state.sourceId === c.id)))) {
    breakConcentration(ctx, c);
  }
  for (const state of [...c.conditions]) {
    if (!state.save || c.dead || !c.conditions.includes(state) || state.saveOnDamage === 'alone') continue;
    const saved = rollSave(ctx, c, state.save.ability, state.save.dc, { source: state.source, against: [state.id] });
    // Contagion, Flesh to Stone: three saves made end it, and three failed settle it for good.
    if (state.tally && c.conditions.includes(state)) {
      if (saved) state.tally.made += 1;
      else state.tally.failed += 1;
      if (state.tally.made < 3 && state.tally.failed < 3) continue;
      if (!saved && !state.becomes) {
        delete state.save;
        delete state.tally;
        continue;
      }
    }
    // A save shakes off everything the same spell put on the creature.
    if (saved) removeConditions(ctx, c, (s) => s === state || (s.source === state.source && s.sourceId === state.sourceId && state.sourceId !== undefined));
    else {
      envenom(ctx, c, state);
      // Weird: the terror hurts again each time it is not shaken off.
      if (state.failing && !c.dead) {
        const label = state.label ?? state.source;
        applyDamage(ctx, c, [rollDamage(ctx, { dice: state.failing.dice, type: state.failing.type, label })], { source: label, ...(state.sourceId ? { sourceId: state.sourceId } : {}) });
      }
    }
    if (!saved && state.becomes && c.conditions.includes(state)) {
      // Sleep and Flesh to Stone: the second failed save finishes what the first began.
      removeConditions(ctx, c, (s) => s === state);
      addCondition(ctx, c, {
        id: state.becomes,
        source: state.source,
        ...(state.endsOnDamage ? { endsOnDamage: true } : {}),
        ...(state.sourceId ? { sourceId: state.sourceId } : {}),
        ...(state.concentrationOf ? { concentrationOf: state.concentrationOf } : {}),
        // Turned to stone for good by a creature's gaze or bite: only a cure brings the victim back.
        ...(state.becomes === 'petrified' && !state.concentrationOf && !state.until ? { lasting: 'cure' as const } : {}),
      });
    }
  }
  for (const state of [...c.effects]) {
    if (!state.save || c.dead || !c.effects.includes(state)) continue;
    if (rollSave(ctx, c, state.save.ability, state.save.dc, { source: state.id })) removeEffects(ctx, c, (e) => e === state);
    else if (state.damage) {
      const part = rollDamage(ctx, { dice: state.damage.dice, type: state.damage.type, label: state.id });
      applyDamage(ctx, c, [part], { source: state.id, ...(state.sourceId ? { sourceId: state.sourceId } : {}) });
    }
  }
  // Phantasmal Force: an Intelligence (Investigation) check sees through the phantasm. (The action it would take is not asked of it.)
  const phantasm = effect(c, 'phantasmal-force');
  if (phantasm && !c.dead && !isIncapacitated(c)) {
    const modifier = c.sheet?.skills.investigation ?? c.skillBonuses?.investigation ?? mod(c, 'int');
    const proficient = c.sheet?.skillProficiencies.includes('investigation') ?? false;
    if (rollCheck(ctx, c, { name: 'investigation', modifier, dc: phantasm.dc ?? 10, reason: 'See through the phantasm', proficient })) endOn(ctx, c, (state) => state === phantasm);
  }
  // Cloak of Shadows: the shadows do not follow the Monk into Bright Light.
  if (effect(c, 'cloak-of-shadows') && !inShadow(ctx.enc, c)) removeEffects(ctx, c, (state) => state.id === 'cloak-of-shadows');
  // Self-Restoration: the Monk shakes off one of Charmed, Frightened or Poisoned at the end of its turn.
  if (hasFeature(c, 'self-restoration') && !isIncapacitated(c)) {
    const shaken = c.conditions.find((state) => state.id === 'charmed' || state.id === 'frightened' || state.id === 'poisoned');
    if (shaken) {
      ctx.events.push({ type: 'feature', combatantId: c.id, feature: 'self-restoration', targets: [] });
      removeConditions(ctx, c, (state) => state === shaken);
    }
  }
  // Inner Radiance: the light of a transformed Aasimar sears every creature within 10 feet, friend or foe, as its turn ends.
  if (effect(c, 'celestial-revelation')?.choice === 'inner-radiance' && c.hp > 0) {
    for (const near of all(ctx.enc).filter((other) => other.id !== c.id && present(other) && within(ctx.enc, other, c, 10))) {
      const part = rollDamage(ctx, { dice: String(c.proficiencyBonus), type: 'radiant', label: 'Inner Radiance' });
      applyDamage(ctx, near, [part], { source: 'Inner Radiance', sourceId: c.id });
    }
  }
  // Blink: on a 4 or higher of a d6 the caster is on the Ethereal Plane until its next turn starts.
  if (effect(c, 'blink') && c.hp > 0 && !elsewhere(c) && ctx.rng.die(6) >= BLINKS_FROM) addEffect(ctx, c, { id: 'ethereal', sourceId: c.id, until: untilStartOfNextTurn(c) });
  areaEffects(ctx, c, 'end');
  tickExpiries(ctx, 'end', c.id);
  inspiringMovement(ctx, c);
  settleRetaliations(ctx);
  ctx.events.push({ type: 'turn_end', combatantId: c.id });
}

function checkOver(ctx: Ctx): boolean {
  const { enc } = ctx;
  if (enc.over) return true;
  if (enc.mode !== 'combat') return false;
  const up = (side: Side): boolean => all(enc).some((c) => c.side === side && isActive(c));
  const party = up('party');
  const enemy = up('enemy');
  if (party && enemy) return false;
  const winner = party ? 'party' : enemy ? 'enemy' : 'none';
  // Whoever fought for the other side under a charm is its own again, and the enemies among them are told of.
  const swayed = all(enc).filter((c) => c.swayed?.from === 'enemy' && isActive(c)).map((c) => c.id);
  freeThralls(ctx, true);
  if (winner === 'party') {
    // With the fight won, companions see to the fallen: nobody is left rolling Death Saving Throws.
    for (const c of all(enc)) {
      if (c.side === 'party' && !c.dead && c.hp === 0) {
        steady(c);
      }
    }
  }
  for (const c of all(enc)) loseReadied(ctx, c);
  const xp = winner === 'party' ? all(enc).filter((c) => c.side === 'enemy').reduce((total, c) => total + c.xp, 0) : 0;
  enc.over = { winner, xp, ...sparedIn(enc), ...(winner === 'party' && swayed.length > 0 ? { swayed } : {}) };
  ctx.events.push({ type: 'combat_end', ...enc.over });
  return true;
}

const turnUses = ({ turn }: Combatant): TurnUses => ({
  sneakAttackUsed: turn.sneakAttackUsed,
  savageAttackerUsed: turn.savageAttackerUsed,
  colossusUsed: turn.colossusUsed,
  stunUsed: turn.stunUsed,
  ...(turn.smiteUsed !== undefined ? { smiteUsed: turn.smiteUsed } : {}),
  ...(turn.drinkUsed !== undefined ? { drinkUsed: turn.drinkUsed } : {}),
  once: [...turn.once],
});

/**
 * At a table that shares turns: the characters who could go now in place of the friend whose turn it is, those who come
 * next in the order with no enemy between. Creatures they called keep their places, and whoever cannot act is passed over.
 */
export function mayStepIn(enc: Encounter): string[] {
  const current = enc.combatants[currentId(enc) ?? ''];
  if (!enc.sharedTurns || enc.mode !== 'combat' || enc.over || enc.interlude || !current || current.side !== 'party' || effect(current, 'time-stop')) return [];
  const owed = enc.extraTurns?.[0];
  const ready: string[] = [];
  for (const id of enc.order.slice(enc.turnIndex + 1)) {
    const next = enc.combatants[id]!;
    if (next.dead) continue;
    // A turn owed outside the order comes before this one.
    if (next.side !== 'party' || (owed && owed.at > (enc.initiative[id] ?? 0))) break;
    if (next.kind === 'character' && !next.masterId && !next.swayed && !isIncapacitated(next)) ready.push(id);
  }
  return ready;
}

/** The character goes now: its turn is moved before the one that is going on, which waits as it stands. */
function stepIn(ctx: Ctx, actor: Combatant): void {
  const { enc } = ctx;
  if (!mayStepIn(enc).includes(actor.id)) throw new RuleError('not-your-turn', `${actor.name} cannot go now: only a friend whose turn comes next, with no enemy between, can`);
  const waiting = enc.combatants[currentId(enc)!]!;
  waiting.turn.held = Object.fromEntries(all(enc).map((c) => [c.id, turnUses(c)]));
  const others = enc.order.filter((id) => id !== actor.id);
  enc.order = [...others.slice(0, enc.turnIndex), actor.id, ...others.slice(enc.turnIndex)];
  beginTurn(ctx);
}

/** A turn that waited for a friend goes on where it was: nothing that comes with the start of a turn happens again. */
function resumeTurn(ctx: Ctx, c: Combatant): void {
  for (const [id, uses] of Object.entries(c.turn.held ?? {})) {
    const other = ctx.enc.combatants[id];
    if (other) Object.assign(other.turn, { smiteUsed: false, drinkUsed: false }, uses);
  }
  delete c.turn.held;
  ctx.events.push({ type: 'turn_start', round: ctx.enc.round, combatantId: c.id });
}

/** Starts turns until it reaches a combatant that can act, resolving the turns of those that cannot. */
export function beginTurn(ctx: Ctx): void {
  const { enc } = ctx;
  for (let guard = 0; guard < enc.order.length * 40 + 40; guard++) {
    if (checkOver(ctx)) return;
    const c = enc.combatants[currentId(enc)!]!;
    if (c.dead) {
      delete c.turn.held;
      nextIndex(ctx);
      continue;
    }
    if (c.turn.held) {
      resumeTurn(ctx, c);
      if (!isIncapacitated(c)) return;
      endOfTurn(ctx, c);
      nextIndex(ctx);
      continue;
    }
    for (const other of all(enc)) {
      other.turn.sneakAttackUsed = false;
      other.turn.savageAttackerUsed = false;
      other.turn.colossusUsed = false;
      other.turn.stunUsed = false;
      other.turn.smiteUsed = false;
      other.turn.drinkUsed = false;
      other.turn.once = [];
    }
    tickExpiries(ctx, 'start', c.id);
    pruneGrapples(ctx);
    // A Primal Companion acts in its Ranger's turn and a mount in its rider's: there each has its movement and its
    // action anew, and at its own place in the order, right after, it has what that turn left it.
    const shared = c.turn.shared === true;
    if (shared) c.turn.shared = false;
    else c.turn = freshTurn(c);
    delete c.sinceTurn;
    // What it held back has to be let go before its next turn.
    loseReadied(ctx, c);
    beastReturns(ctx, c);
    for (const other of followersOf(enc, c)) if (!other.dead && (other.companion === 'primal' || c.riding?.on === other.id)) lend(ctx, other);
    c.reactionUsed = false;
    // Reactive: a Reaction on every turn of the fight.
    for (const other of all(enc)) if (other.passives?.reactive) other.reactionUsed = false;
    const firstTurn = !c.acted;
    c.acted = true;
    ctx.events.push({ type: 'turn_start', round: enc.round, combatantId: c.id });
    // Heroic Warrior: the Champion starts each turn of a fight with Heroic Inspiration.
    if (hasFeature(c, 'heroic-warrior') && c.hp > 0) c.heroicInspiration = Math.max(1, c.heroicInspiration ?? 0);
    startOfTurnEffects(ctx, c);
    subclassTurnStart(ctx, c);
    settleRetaliations(ctx);
    if (checkOver(ctx)) return;
    if (c.dead) {
      nextIndex(ctx);
      continue;
    }
    if (c.hp === 0 && c.kind === 'character' && !c.stable) deathSave(ctx, c);
    if (!isIncapacitated(c)) {
      // Ambusher's Leap: 10 feet more on the Gloom Stalker's first turn of the fight.
      if (!shared) c.turn.movement = effectiveSpeed(c) + (firstTurn && hasFeature(c, 'dread-ambusher') ? 10 : 0);
      // Jump: once a turn a leap of 30 feet costs 10 feet of movement, so the turn gets the creature 20 feet further.
      if (!shared && c.turn.movement >= JUMP_COST && effect(c, 'jump')) c.turn.movement += JUMP_GAIN;
      if (crowned(ctx, c)) {
        settleRetaliations(ctx);
        if (checkOver(ctx)) return;
      }
      if (!c.dead && !isIncapacitated(c) && !driven(ctx, c) && !isIncapacitated(c) && !bewildered(ctx, c)) return;
      settleRetaliations(ctx);
      if (checkOver(ctx)) return;
    } else {
      // Turned: it does nothing but get as far from the Cleric as it can.
      const cleric = enc.combatants[effect(c, 'turned')?.sourceId ?? ''];
      lured(ctx, c);
      if (cleric && present(cleric) && c.hp > 0 && has(c, 'frightened') && !c.conditions.some((state) => state.id !== 'incapacitated' && INCAPACITATING.includes(state.id))) flee(ctx, c, cleric, { unchased: true });
    }
    if (!c.dead) endOfTurn(ctx, c);
    nextIndex(ctx);
  }
  // Nobody can act and nobody is winning (for example everyone is asleep): stop instead of spinning.
  freeThralls(ctx, true);
  for (const c of all(enc)) loseReadied(ctx, c);
  enc.over = { winner: 'none', xp: 0 };
  ctx.events.push({ type: 'combat_end', winner: 'none', xp: 0 });
}

/** What Dash, Disengage and Dodge do, once they are paid for; the other actions are only told here. */
function plainAction(ctx: Ctx, actor: Combatant, action: StandardAction, bonus: boolean): void {
  ctx.events.push({ type: 'action', combatantId: actor.id, action, bonus });
  if (action === 'dash') actor.turn.movement += effectiveSpeed(actor);
  if (action === 'disengage') addEffect(ctx, actor, { id: 'disengage', sourceId: actor.id, until: untilEndOfTurn(actor) });
  // Boon of Speed, Escape Artist: the Disengage it takes as a Bonus Action also ends a grapple on it.
  if (action === 'disengage' && bonus && hasFeat(actor, 'boon-of-speed')) removeConditions(ctx, actor, (state) => state.id === 'grappled');
  if (action === 'dodge') addEffect(ctx, actor, { id: 'dodge', sourceId: actor.id, until: untilStartOfNextTurn(actor) });
}

function passTurn(ctx: Ctx, c: Combatant): void {
  if (!c.dead) endOfTurn(ctx, c);
  settleDeaths(ctx);
  if (checkOver(ctx)) return;
  ctx.turnOver = c.id;
  legendaryActions(ctx, c);
  delete ctx.turnOver;
  settleRetaliations(ctx);
  settleDeaths(ctx);
  if (checkOver(ctx)) return;
  // A field that ended with the turn holds nobody into the next one.
  nullify(ctx);
  nextIndex(ctx);
  beginTurn(ctx);
}

/* ------------------------------ entry point ------------------------------ */

/**
 * Applies one command. With `decisions`, the saving throws of the players'
 * characters wait for their players, and so does Heroic Inspiration: the
 * call throws `PendingRoll` at a question nobody has answered yet.
 */
export function applyCommand(encounter: Encounter, command: CombatCommand, rng: Rng, decisions?: Decisions): CommandResult {
  let rolled = 0;
  const dice: Rng = { die: (sides) => ((rolled += 1), rng.die(sides)) };
  const acting = encounter.mode === 'combat' && currentId(encounter) === command.actorId ? encounter.combatants[command.actorId] : undefined;
  const begin = (): Ctx => ({ enc: structuredClone(encounter), rng: dice, events: [], ...(decisions ? { decisions } : {}) });
  let ctx = begin();
  const first = ctx;
  first.untouched = () => rolled === 0 && first.events.length === 0;
  let open = true;
  try {
    open = perform(ctx, command);
  } catch (signal) {
    if (signal instanceof StepUp) {
      // The command opens with a walk on the board: take it on a fresh copy, and go on only if the creature gets there.
      const { targetId, reach } = signal;
      ctx = begin();
      try {
        stepUp(ctx, get(ctx.enc, command.actorId), get(ctx.enc, targetId), reach);
        const quiet = ctx.events.every((event) => event.type === 'move');
        try {
          open = perform(ctx, command);
        } catch (refusal) {
          // Something on the way took what the command needed (a reaction spent the last slot): the walk stands and the command ends there.
          if (!(refusal instanceof RuleError) || quiet) throw refusal;
        }
      } catch (halt) {
        if (!(halt instanceof Halted)) throw halt;
      }
    } else if (!(signal instanceof Halted)) throw signal;
  }
  const { enc } = ctx;
  untangle(enc);
  nullify(ctx);
  // Time Stop ends when what its caster did was about another creature.
  for (const c of all(enc)) if (effect(c, 'time-stop') && c.id === command.actorId && touchesOthers(ctx.events, c.id)) resumeTime(ctx, c);
  // Merge with Shadows is over once what ended it is done; a Reaction taken in another's turn ends it too.
  for (const c of all(enc)) removeEffects(ctx, c, (state) => state.id === 'merge-with-shadows' && (state.value === 1 || (c.reactionUsed && c.id !== currentId(enc))));
  quickenNow(enc, acting);
  if (!open) return { encounter: enc, events: ctx.events };
  settleRetaliations(ctx);
  pruneGrapples(ctx);
  if (inCombat(ctx) && !checkOver(ctx)) {
    // The acting creature may have gone down on its own turn, for example to an Opportunity Attack.
    const current = enc.combatants[currentId(enc) ?? ''];
    if (current && isIncapacitated(current)) passTurn(ctx, current);
  }
  return { encounter: enc, events: ctx.events };
}

/** A Speed that grew in the middle of the creature's turn (Haste, Dragon Wings, the form of a wolf) is there to move with at once, unless what raised it said so already. */
function quickenNow(enc: Encounter, before: Combatant | undefined): void {
  const now = before && !enc.over && currentId(enc) === before.id ? enc.combatants[before.id] : undefined;
  if (!before || !now || now.turn.held) return;
  const [was, is] = [effectiveSpeed(before), effectiveSpeed(now)];
  const feet = (c: Combatant): number => c.turn.movement + (c.turn.walked ?? 0);
  if (was > 0 && is > was && feet(now) === feet(before)) now.turn.movement += is - was;
}

/** What the command itself does. Returns whether the answers it draws are still to be settled: ending the turn settles its own. */
function perform(ctx: Ctx, command: CombatCommand): boolean {
  const { enc } = ctx;
  if (enc.over) throw new RuleError('combat-over', 'The fight is over');
  const actor = get(enc, command.actorId);
  if (command.type === 'step_in') {
    stepIn(ctx, actor);
    return true;
  }
  if (inCombat(ctx) && currentId(enc) !== actor.id) {
    throw new RuleError('not-your-turn', `It is ${enc.combatants[currentId(enc) ?? '']?.name ?? 'nobody'}'s turn, not ${actor.name}'s`);
  }
  if (command.type !== 'end_turn' && isIncapacitated(actor)) {
    throw new RuleError('incapacitated', `${actor.name} cannot act right now`);
  }
  const movementOnly =
    command.type === 'move' || command.type === 'stand' || command.type === 'escape';
  if (!inCombat(ctx) && (movementOnly || command.type === 'end_turn' || command.type === 'action' || command.type === 'multiattack')) {
    throw new RuleError('not-in-combat', 'That only makes sense during a fight');
  }

  switch (command.type) {
    case 'attack': {
      const target = get(enc, command.targetId);
      const barred = mayHarm(enc, actor, target);
      if (barred) throw new RuleError('invalid-target', barred);
      if (command.nonlethal) ctx.sparing = actor.id;
      if (actor.attacks) {
        // Monsters, and Druids in a Beast form: the form's Multiattack is its Attack action.
        const attack = findMonsterAttack(actor, command.weapon);
        if (command.nonlethal && monsterCanUse(ctx, actor, target, attack) === 'ranged') throw new RuleError('not-melee', MELEE_SPARES);
        if (actor.form) spendAttack(ctx, actor);
        else spendAction(ctx, actor);
        if (command.reckless) goReckless(ctx, actor);
        if (actor.form && inCombat(ctx) && currentId(enc) === actor.id) actor.turn.attacked.push(target.id);
        monsterStrike(ctx, actor, target, attack);
      } else characterAttack(ctx, actor, target, command);
      delete ctx.sparing;
      break;
    }
    case 'multiattack':
      multiattack(ctx, actor, get(enc, command.targetId), command.targets);
      break;
    case 'special': {
      const action = findSpecial(actor, command.action);
      if (action.time !== 'action' && action.time !== 'bonus') throw new RuleError('no-action', `${action.name} happens by itself`);
      if (!specialReady(actor, action)) throw new RuleError('no-uses', `${actor.name} cannot use ${action.name} again yet`);
      if (action.time === 'bonus') spendBonus(ctx, actor);
      else spendAction(ctx, actor);
      useSpecial(ctx, actor, action, command.targets, { ...(command.at ? { at: command.at } : {}), ...(command.toward ? { toward: command.toward } : {}) });
      break;
    }
    case 'cast':
      cast(ctx, actor, command);
      break;
    case 'ready':
      holdBack(ctx, actor, command);
      break;
    case 'move': {
      if (!enc.board) throw new RuleError('no-board', 'Nobody walks anywhere outside a fight');
      boardMove(ctx, actor, command);
      break;
    }
    case 'escape': {
      const from = command.from ?? escapesOf(actor)[0];
      if (!from || !escapesOf(actor).includes(from)) throw new RuleError('not-grappled', `${actor.name} has nothing to get out of`);
      // Revelation in Flesh, Wormlike Movement: 5 feet of movement slip out of a grapple or a net, with no action and no check.
      if (slipsOut(actor, from)) {
        ctx.events.push({ type: 'feature', combatantId: actor.id, feature: 'revelation-in-flesh', targets: [] });
        const held = holdOf(actor, from)!;
        removeConditions(ctx, actor, (state) => state === held);
        // Held, it had no movement to count: the 5 feet come off what it has now that it is loose.
        actor.turn.movement = Math.max(actor.turn.movement, effectiveSpeed(actor) - (actor.turn.walked ?? 0));
        spendFeet(actor, Math.min(5, actor.turn.movement));
        break;
      }
      spendAction(ctx, actor);
      ctx.events.push({ type: 'action', combatantId: actor.id, action: 'escape', bonus: false });
      const stuck = effectiveSpeed(actor) === 0;
      if (from === 'burning') {
        // The creature drops and rolls on the ground until the fire is out.
        removeEffects(ctx, actor, (state) => state.id === 'burning');
        addCondition(ctx, actor, { id: 'prone', source: 'burning' });
        break;
      }
      if (from === 'gaseous-form') {
        // A Magic action ends the spell on the creature itself; whoever cast it holds on only while it still has someone in the mist.
        endOn(ctx, actor, (state) => state.id === from);
        break;
      }
      const hold = holdOf(actor, from)!;
      const athletics = actor.sheet?.skills.athletics ?? actor.skillBonuses?.athletics ?? mod(actor, 'str');
      const acrobatics = actor.sheet?.skills.acrobatics ?? actor.skillBonuses?.acrobatics ?? mod(actor, 'dex');
      // A grapple gives way to strength or to a twist; a net only to strength.
      const skill = from === 'grapple' && acrobatics > athletics ? 'acrobatics' : 'athletics';
      const proficient = actor.sheet?.skillProficiencies.includes(skill) ?? false;
      // Powerful Build: Advantage on any check to end the Grappled condition.
      const build = from === 'grapple' && hasTrait(actor, 'powerful-build') ? { advantage: 'Powerful Build' } : {};
      const fury = skill === 'athletics' && raging(actor) ? { advantage: 'Rage' } : build;
      const reason = from === 'net' ? 'Get out of a net' : from === 'bonds' ? 'Break free' : 'Escape a grapple';
      if (rollCheck(ctx, actor, { name: skill, modifier: skill === 'athletics' ? athletics : acrobatics, dc: hold.escapeDc!, reason, proficient, ...fury })) {
        removeConditions(ctx, actor, (state) => state === hold);
        // The turn began with a Speed of 0: whoever is loose has the rest of the turn to walk.
        if (stuck) actor.turn.movement = Math.max(actor.turn.movement, effectiveSpeed(actor) - (actor.turn.walked ?? 0));
      }
      break;
    }
    case 'item':
      useItem(ctx, actor, command);
      break;
    case 'help': {
      const target = enc.combatants[command.targetId];
      const how = helpTargets(enc, actor).find((entry) => entry.id === command.targetId)?.how;
      if (!target || !how) throw new RuleError('invalid-target', `${actor.name} cannot help with ${target?.name ?? command.targetId} right now`);
      spendAction(ctx, actor);
      if (how === 'stabilize') {
        const modifier = actor.sheet?.skills.medicine ?? actor.skillBonuses?.medicine ?? mod(actor, 'wis');
        const proficient = actor.sheet?.skillProficiencies.includes('medicine') ?? false;
        const success = rollCheck(ctx, actor, { name: 'medicine', modifier, dc: STABILIZE_DC, reason: 'Stabilize', proficient });
        if (success) steady(target);
        ctx.events.push({ type: 'help', combatantId: actor.id, targetId: target.id, how, success });
        break;
      }
      ctx.events.push({ type: 'help', combatantId: actor.id, targetId: target.id, how });
      addEffect(ctx, target, { id: how === 'distract' ? 'helped' : 'assisted', sourceId: actor.id, until: untilStartOfNextTurn(actor) });
      break;
    }
    case 'stand': {
      if (!has(actor, 'prone')) throw new RuleError('not-prone', `${actor.name} is not Prone`);
      const cost = standCost(actor);
      if (effectiveSpeed(actor) === 0 || actor.turn.movement < cost) {
        throw new RuleError('no-movement', `Standing up costs ${cost} feet of movement`);
      }
      limitTo(actor, 'move');
      standUp(ctx, actor);
      break;
    }
    case 'mount': {
      const mount = mountsFor(enc, actor).find((c) => c.id === command.targetId);
      if (!mount) throw new RuleError('invalid-target', `${actor.name} cannot get on ${enc.combatants[command.targetId]?.name ?? command.targetId} now: a mount is a creature of the rider's own, at least one size larger, within 5 feet, with nobody on it`);
      spendMovement(ctx, actor, standCost(actor), 'get on a mount');
      seat(enc, actor, mount);
      ctx.events.push({ type: 'mount', combatantId: actor.id, mountId: mount.id });
      // The mount moves in its rider's turn from now on.
      if (inCombat(ctx)) lend(ctx, mount);
      break;
    }
    case 'dismount': {
      if (!actor.riding) throw new RuleError('not-mounted', `${actor.name} is not on a mount`);
      spendMovement(ctx, actor, standCost(actor), 'get off a mount');
      unseat(ctx, actor);
      break;
    }
    case 'drop_concentration':
      // Concentration ends whenever its keeper likes, and costs nothing.
      if (!actor.concentration) throw new RuleError('no-concentration', `${actor.name} is not concentrating on a spell`);
      breakConcentration(ctx, actor, true);
      break;
    case 'action': {
      if (command.mount) {
        // A mount that is ridden has its action for one of three things, at its rider's word.
        const mount = legsOf(enc, actor);
        const action = MOUNT_ACTIONS.find((id) => id === command.action);
        if (mount === actor) throw new RuleError('not-mounted', `${actor.name} is not on a mount`);
        if (!action) throw new RuleError('invalid-option', `A mount takes one of: ${MOUNT_ACTIONS.join(', ')}`);
        if (isIncapacitated(mount)) throw new RuleError('incapacitated', `${mount.name} cannot act right now`);
        spendAction(ctx, mount);
        plainAction(ctx, mount, action, false);
        break;
      }
      const bonus = command.bonus === true;
      if (command.action === 'hide') {
        if (!canHideAt(enc, actor)) throw new RuleError('no-cover', enc.noHiding ? 'Nobody can hide in this fight' : `${actor.name} is in plain sight of an enemy: hiding needs Three-Quarters Cover, Total Cover or a Heavily Obscured place`);
        if (threats(enc, actor).length > 0) throw new RuleError('in-melee', `${actor.name} cannot hide while an enemy is next to them`);
      }
      if (command.action === 'search' && sought(enc, actor).length === 0) throw new RuleError('nothing-hidden', 'No enemy is hiding');
      if (bonus) {
        if (!bonusActions(actor).includes(command.action)) throw new RuleError('no-feature', `${actor.name} cannot take ${command.action} as a Bonus Action`);
        // A Monk's Bonus Action Dash is Step of the Wind itself, so Fleet Step adds nothing to it.
        spendBonus(ctx, actor, command.action === 'dash' && !hasFeature(actor, 'cunning-action'));
      } else if (command.haste) {
        if (command.action === 'dodge' || command.action === 'search') throw new RuleError('no-action', 'The Haste action is one attack, Dash, Disengage or Hide');
        spendHaste(actor);
      } else spendAction(ctx, actor);
      plainAction(ctx, actor, command.action, bonus);
      if (command.action === 'hide') {
        let modifier = actor.sheet?.skills.stealth ?? actor.skillBonuses?.stealth ?? mod(actor, 'dex');
        // Primal Knowledge: a raging Barbarian can sneak on Strength.
        if (raging(actor) && hasFeature(actor, 'primal-knowledge')) modifier = Math.max(modifier, modifier - mod(actor, 'dex') + mod(actor, 'str'));
        const proficient = actor.sheet?.skillProficiencies.includes('stealth') ?? false;
        // Pass without Trace: +10 to the check within 30 feet of whoever holds the spell.
        if (veiledSteps(enc, actor)) modifier += PASS_WITHOUT_TRACE;
        const { success, total } = checkRoll(ctx, actor, { name: 'stealth', modifier, dc: HIDE_DC, reason: 'Hide', proficient });
        // The total is what a search has to reach; an enemy whose Passive Perception is above it has noticed already.
        const keen = success ? noticedBy(enc, actor, total) : undefined;
        if (keen) ctx.events.push({ type: 'feature', combatantId: keen.id, feature: 'noticed', targets: [actor.id] });
        else if (success) addCondition(ctx, actor, { id: 'invisible', source: 'hidden', stealth: total });
      }
      if (command.action === 'search') {
        const modifier = actor.sheet?.skills.perception ?? actor.skillBonuses?.perception ?? mod(actor, 'wis');
        const proficient = actor.sheet?.skillProficiencies.includes('perception') ?? false;
        const hiding = sought(enc, actor);
        // One look around: it finds every hidden enemy whose Stealth total it reaches.
        const dc = Math.min(...hiding.map((foe) => stealthOf(foe)!));
        const dim = hiding.some((foe) => dimTo(enc, actor, foe));
        const { total } = checkRoll(ctx, actor, { name: 'perception', modifier, dc, reason: 'Search', proficient, ...(dim ? { disadvantage: 'Lightly Obscured' } : {}) });
        for (const foe of hiding) if (total >= stealthOf(foe)!) unhide(ctx, foe);
      }
      break;
    }
    case 'feature':
      useFeature(ctx, actor, command);
      break;
    case 'end_turn':
      passTurn(ctx, actor);
      return false;
  }
  return true;
}

/** Ends a fight early, for example when one side flees or surrenders. */
/**
 * After a fight the party lost, at a table where nobody comes to the rescue:
 * every character that is down and not Stable rolls its Death Saving Throws
 * to the end. Each ends Stable, dead, or on its feet with 1 Hit Point. With
 * `decisions` the rolls are their players' to make, like any other.
 */
export function bleedOut(encounter: Encounter, rng: Rng, decisions?: Decisions): CommandResult {
  const ctx: Ctx = { enc: structuredClone(encounter), rng, events: [], ...(decisions ? { decisions } : {}) };
  for (const c of all(ctx.enc)) {
    while (c.side === 'party' && c.kind === 'character' && c.hp === 0 && !c.dead && !c.stable) deathSave(ctx, c);
  }
  return { encounter: ctx.enc, events: ctx.events };
}

export function endEncounter(encounter: Encounter, winner: Side | 'none'): CommandResult {
  const ctx: Ctx = { enc: structuredClone(encounter), rng: { die: () => 1 }, events: [] };
  if (ctx.enc.over) return { encounter: ctx.enc, events: [] };
  for (const c of all(ctx.enc)) {
    if (winner === 'party' && c.side === 'party' && !c.dead && c.hp === 0) {
      steady(c);
    }
  }
  freeThralls(ctx, true);
  for (const c of all(ctx.enc)) loseReadied(ctx, c);
  ctx.enc.over = { winner, xp: 0, ...sparedIn(ctx.enc) };
  ctx.events.push({ type: 'combat_end', ...ctx.enc.over });
  return { encounter: ctx.enc, events: ctx.events };
}

// Kept with the function that needs it, at the end of the file, so that the long import list above stays as it was.
import { CARRIED } from './carried.ts';
import { readiedReaches, readiedSpec, readyOptions } from './ready.ts';
import { askToReact } from '../decisions.ts';
import { midTurn, type Readied } from './types.ts';
import { aimArea, areaHit, areaWorth } from './spells/index.ts';
import { loseReadied, dismiss, holdsOn, subdue, unsaddle } from './core.ts';
import { JUMP_COST, JUMP_GAIN, squaresOf, standOn } from './space.ts';

/**
 * What a Game Master sets right in a fight by hand, outside anybody's turn: Hit Points up or down to a number,
 * temporary Hit Points, a condition put on or taken off, a creature taken out of the fight.
 */
export interface FightAdjustment {
  targetId: string;
  /** The Hit Points the creature is to have. Going down is damage nothing lessens; going up is healing. */
  hp?: number;
  tempHp?: number;
  addCondition?: ConditionId;
  endCondition?: ConditionId;
  /** Whose side the creature is on from now on. Not for a player's character, nor for a creature that follows one. */
  side?: Allegiance;
  /** What the Game Master let the creature do in words, on its own turn, costs it this. */
  spend?: 'action' | 'bonus';
  /** Knocked out (a player's character drops to 0 Hit Points), or dead. */
  state?: 'unconscious' | 'dead';
  /** The creature leaves the fight. Not for a player's character. */
  remove?: true;
  /** A monster made the Game Master's own: its name, its Hit Point maximum (one at full Hit Points stays full) and its Armor Class. Not for a player's character. */
  name?: string;
  hpMax?: number;
  ac?: number;
  /** The square of the battle map the creature is set down on. Nobody gets an Opportunity Attack for it. */
  at?: Cell;
  /** A legendary monster: the Legendary Action it takes first from now on by name, '' for none, null to let it choose again. */
  legendary?: string | null;
}

/** The label of what the Game Master does by hand, in the events it leaves. */
export const GM_HAND = 'Game Master';

/** Applies a Game Master's adjustment with the rules' own consequences: a creature at 0 Hit Points falls, and a fight with one side left is over. */
export function adjustFight(encounter: Encounter, change: FightAdjustment, rng: Rng, decisions?: Decisions): CommandResult {
  const ctx: Ctx = { enc: structuredClone(encounter), rng, events: [], ...(decisions ? { decisions } : {}) };
  const { enc } = ctx;
  if (enc.over) throw new RuleError('combat-over', 'The fight is over');
  const target = get(enc, change.targetId);
  if (target.gone) throw new RuleError('invalid-target', `${target.name} has left the fight`);
  if (change.remove) {
    if (target.sheet) throw new RuleError('invalid-target', `${target.name} is a player's character and stays in the fight`);
    dismiss(ctx, target, GM_HAND);
  }
  if (change.side !== undefined && !change.remove) {
    if (target.sheet || target.companion || target.summoned) throw new RuleError('invalid-target', `${target.name} belongs to the party and does not change sides`);
    // Whoever dominated it does no longer: the Game Master's word goes over the spell's.
    delete target.swayed;
    delete target.masterId;
    if (target.side !== change.side) unsaddle(ctx, target);
    target.side = change.side;
  }
  if (change.spend) {
    if (currentId(enc) !== target.id) throw new RuleError('not-your-turn', `It is not ${target.name}'s turn`);
    if (change.spend === 'action') spendAction(ctx, target);
    else spendBonus(ctx, target);
  }
  if (change.state === 'dead' && !change.remove && !target.dead) kill(ctx, target);
  if (change.state === 'unconscious' && !change.remove) {
    if (target.dead) throw new RuleError('invalid-target', `${target.name} is dead`);
    if (target.kind === 'monster') {
      target.hp = 1;
      target.tempHp = 0;
      subdue(ctx, target);
    }
  }
  if (change.name !== undefined || change.hpMax !== undefined || change.ac !== undefined) {
    if (target.sheet) throw new RuleError('invalid-target', `${target.name} is a player's character: its name, Hit Point maximum and Armor Class come from its sheet`);
    if (change.name?.trim()) {
      target.name = change.name.trim();
      // A companion goes by it in the fights to come as well.
      const master = enc.combatants[target.masterId ?? ''];
      if (target.companion && master?.companions) master.companions = master.companions.map((kept) => (kept.kind === target.companion && kept.nth === target.nth ? { ...kept, name: target.name } : kept));
    }
    if (change.ac !== undefined) target.ac = change.ac;
    if (change.hpMax !== undefined) {
      const whole = target.hp >= target.hpMax;
      target.hpMax = Math.max(1, change.hpMax);
      if (!target.dead) target.hp = whole ? target.hpMax : Math.min(target.hp, target.hpMax);
    }
  }
  const hp = change.state === undefined ? change.hp : change.state === 'unconscious' && target.kind === 'character' ? 0 : undefined;
  if (hp !== undefined && !change.remove) {
    const wanted = Math.max(0, Math.min(hp, target.hpMax));
    if (wanted < target.hp) {
      // Temporary Hit Points would take the blow first: the number asked for is the one the creature ends at.
      const amount = target.hp - wanted + target.tempHp;
      applyDamage(ctx, target, [{ label: GM_HAND, dice: String(amount), rolls: [], total: amount, type: 'force' }], { source: GM_HAND, unstoppable: true });
    } else if (wanted > target.hp) {
      if (target.dead) throw new RuleError('invalid-target', `${target.name} is dead: Hit Points alone do not bring it back`);
      heal(ctx, target, wanted - target.hp, { source: GM_HAND });
    }
  }
  if (change.tempHp !== undefined && !target.dead) {
    target.tempHp = 0;
    if (change.tempHp > 0) grantTempHp(ctx, target, change.tempHp, GM_HAND);
  }
  if (change.at && !change.remove) {
    const from = placeOf(target);
    if (!standOn(enc, target, change.at)) throw new RuleError('invalid-target', `${target.name} cannot stand on square ${change.at.x},${change.at.y}: it is taken, blocked or off the map`);
    ctx.events.push({ type: 'move', combatantId: target.id, from, to: placeOf(target), how: 'teleport', at: change.at, by: GM_HAND });
  }
  if (change.legendary !== undefined) {
    if (!target.legendary) throw new RuleError('invalid-target', `${target.name} has no Legendary Actions`);
    const named = change.legendary ? target.legendary.actions.find((option) => option.name.toLowerCase() === change.legendary!.trim().toLowerCase()) : undefined;
    if (change.legendary && !named) throw new RuleError('invalid-target', `${target.name} has no Legendary Action called "${change.legendary}". It has: ${target.legendary.actions.map((option) => option.name).join(', ')}`);
    if (change.legendary === null) delete target.legendaryWish;
    else target.legendaryWish = named?.name ?? '';
  }
  if (change.endCondition) removeConditions(ctx, target, (state) => state.id === change.endCondition);
  if (change.addCondition && !target.dead) addCondition(ctx, target, { id: change.addCondition, source: GM_HAND });
  untangle(enc);
  pruneGrapples(ctx);
  if (inCombat(ctx) && !checkOver(ctx)) {
    const current = enc.combatants[currentId(enc) ?? ''];
    if (current && isIncapacitated(current)) passTurn(ctx, current);
  }
  return { encounter: enc, events: ctx.events };
}

/** What a Game Master lets loose on several creatures of a fight at once, outside anybody's turn: a collapsing roof, a burst of steam. */
export interface FightHazard {
  /** What it is, as the log calls it. */
  source: string;
  targetIds: readonly string[];
  ability: Ability;
  dc: number;
  /** Rolled once for everyone. */
  damage?: { dice: string; type: DamageType; /** A success still takes half. */ half?: boolean };
  /** What a failure also gives. */
  condition?: ConditionId;
}

/** Everyone caught makes the saving throw and takes what comes of it. */
export function strikeArea(encounter: Encounter, hazard: FightHazard, rng: Rng, decisions?: Decisions): CommandResult {
  const ctx: Ctx = { enc: structuredClone(encounter), rng, events: [], ...(decisions ? { decisions } : {}) };
  const { enc } = ctx;
  if (enc.over) throw new RuleError('combat-over', 'The fight is over');
  const { source, ability, dc, damage, condition } = hazard;
  const caught = hazard.targetIds.map((id) => get(enc, id)).filter((c) => !c.gone && !c.dead);
  if (caught.length === 0) throw new RuleError('no-target', 'Nobody is caught in it');
  const rolled = damage && rollDamage(ctx, { dice: damage.dice, type: damage.type, label: source });
  for (const target of caught) {
    const saved = rollSave(ctx, target, ability, dc, { source, ...(condition ? { against: [condition] } : {}) });
    if (rolled && (!saved || damage.half)) applyDamage(ctx, target, [structuredClone(rolled)], { source, ...(saved ? { halved: true } : {}) });
    if (!saved && condition && !target.dead) addCondition(ctx, target, { id: condition, source });
  }
  untangle(enc);
  pruneGrapples(ctx);
  settleDeaths(ctx);
  if (!checkOver(ctx)) {
    const current = enc.combatants[currentId(enc) ?? ''];
    if (current && isIncapacitated(current)) passTurn(ctx, current);
  }
  return { encounter: enc, events: ctx.events };
}
