import { hasSubclass, levelIn } from '../class-parts.ts';
import { ABILITY_NAMES, SKILL_ABILITY, abilityModifier, type Ability, type Skill } from '../abilities.ts';
import { CURSES, PSYCHIC_BLADE, RELENTLESS_RAGE_USES, UNARMED, asksFirst, bears, conditionsLeft, quickFeet, unarmoredDefenseOf, weaponAttack, type AskedReaction, type AutoReaction, type GearSpell, type KnownSpell, type WeaponAttack } from '../character.ts';
import { chargesOf, coinsText, isGearCharge, type GearPower, type MagicAmmo } from '../gear.ts';
import { LANDS, METAMAGIC, type FeatureId, type FightingStyle, type InvocationId, type ManeuverId, type MetamagicId, type ClassId } from '../classes.ts';
import type { FeatId } from '../feats.ts';
import { SIZES, diceAt, weaponKind, type AreaShape, type ConditionId, type CurseId, type DamageType, type MonsterSpell, type RangeBand, type Size, type Swallow, type WeaponDef, type WeaponRider } from '../content.ts';
import { combineRollModes, rollD20, type D20Roll, type RollMode } from '../d20.ts';
import { askToReact, askToReroll, askToRoll, type Decisions, type ReactionAsked, type RollAsked, type RollBonus } from '../decisions.ts';
import { parseDice } from '../dice.ts';
import { DEADLY_EXHAUSTION, edgesFor, exhausted, partsFor, totalOf, traitOf, type D20Kind, type Named } from '../modifiers.ts';
import type { SpeciesTrait } from '../origins.ts';
import type { Rng } from '../rng.ts';
import { componentsMissing, type CastingWay } from './casting-kit.ts';
import { dropHeld, handsFor, handsTaken } from './hands.ts';
import {
  INCAPACITATING,
  RuleError,
  STANDARD_ACTIONS,
  type CombatEvent,
  type Combatant,
  type ConditionState,
  type D20Detail,
  type DamageAdjustment,
  type DamagePart,
  type Barrier,
  type BeastForm,
  type FormSpell,
  type Shape,
  FORM_KEEPS,
  SPELL_FORM_KEEPS,
  WHOLE_FORM_KEEPS,
  WHOLE_FORMS,
  type CarriedWeapon,
  type EffectId,
  type EffectState,
  type Encounter,
  type Allegiance,
  type Side,
  type Expiry,
  type SpellOrigin,
  type StandardAction,
  type LightSource,
  type Hazard,
  currentId,
  midTurn,
  BRUTAL_STRIKES,
  CUNNING_COSTS,
  CUNNING_STRIKES,
  type BrutalStrike,
  type CunningStrike,
  type FleshRevelation,
} from './types.ts';
import { modsOf } from './bonuses.ts';
import { COVER_BONUS, type Cell, type Cover, type Point } from './grid.ts';
import { afraid, concealedFrom, inShadow, sees, sunstruck } from './sight.ts';
import { ANTIMAGIC_FEET, HELD_ALOFT, hostile, REACH, fieldBearers, adjacent, alight, areaCells, beside, blockAround, closeCost, arrive, emerge, legsOf, riderOf, coverFrom, coverOf, distanceFeet, elsewhere, flying, swimming, freeMoving, heightEdge, inGrip, inSilence, neighbours, pointFeet, sameSquare, settle, shiftOf, squareBeside, standingOn, standsOn, swallowedBy, sealed, within } from './space.ts';

export { grappledBy, hostile } from './space.ts';

/**
 * The shared mechanics of combat: distances, d20 rolls, attacks, saving throws,
 * damage, healing, conditions and Concentration. Commands (commands.ts) and
 * spells (spells.ts) are built from these.
 */

export interface Ctx {
  enc: Encounter;
  rng: Rng;
  events: CombatEvent[];
  /** The players at the table: their characters' saving throws wait for them, and Heroic Inspiration is theirs to spend. */
  decisions?: Decisions;
  /**
   * Melee answers owed with a Reaction, which commands settle: a Berserker's
   * Retaliation (`by` was hurt by `against`) and a Battle Master's Riposte
   * (`against` missed `by`).
   */
  /** Creatures that just made a save against being Charmed or Frightened, for a Fey Wanderer's Beguiling Twist (`settleTwists`). */
  twists?: string[];
  retaliations?: Array<{ by: string; against: string; riposte?: boolean; guardian?: boolean; reach?: boolean; /** Soul of Vengeance, where the others are Retaliation. */ avenging?: boolean; /** A monster's Riposte: the Reaction is already spent on the parry. */ parried?: boolean; /** What the creature holds back with the Ready action. */ readied?: boolean }>;
  /** The saving throw rolled last, for what answers its outcome (Shield Master's Interpose Shield). */
  lastSave?: { id: string; ability: Ability; success: boolean };
  /**
   * A spell is being cast by this creature, at this slot level (see
   * `whileCasting`); `ambush` when it was hidden as it cast (Magical Ambush).
   * `cover` is what a creature has between itself and where the spell starts:
   * its caster, or the point an area was set down on.
   */
  casting?: SpellOrigin & { by: string; ambush?: boolean; cover?: (target: Combatant) => Cover; /** Overchannel: every damage die shows its highest face. */ maxed?: boolean; /** Transmuted Spell: its damage is not of the listed type. */ transmuted?: boolean };
  /** Mantle of Majesty: these creatures fail their saves against the spell being cast. */
  failing?: { source: string; ids: readonly string[] };
  /** Heightened Spell: this creature has Disadvantage on saves against the spell being cast; `pay` spends the points the first time it matters. */
  heightened?: { targetId: string; source: string; pay(): boolean; paid?: boolean };
  /** Careful Spell and Sculpt Spells: these creatures succeed on their saves against the spell being cast and take no damage from it. */
  spared?: { source: string; ids: readonly string[] };
  /** Monsters that died and have something to do about it (Death Burst), with who stood next to them; commands settle these. */
  deaths?: Array<{ id: string; around: string[] }>;
  /** Monsters that answered a hit with a Whirlwind of Sand, and who hit them: commands carry them off once the attack is over. */
  whirls?: Array<{ by: string; from: string }>;
  /** Whether the command has rolled or told nothing yet: until then it can start over with a walk first (see `closeIn`). */
  untouched?: () => boolean;
  /** The creature whose turn has just ended while others still act before the next begins (Legendary Actions): its next turn is not the one that is on. */
  turnOver?: string;
  /** Knocking Out: this creature's melee attack is meant to spare; what it would drop to 0 Hit Points is left at 1, Unconscious. */
  sparing?: string;
}

/**
 * On a board the step up to a target is a walk, and a walk can be cut short:
 * an Opportunity Attack may stop the creature or bring it down. These two
 * signals tell the command so. They never leave `applyCommand`.
 */
/** Nothing of the command has happened yet: start it over, walk first, and only then pay for what follows. */
export class StepUp {
  constructor(
    readonly targetId: string,
    /** Feet the attack reaches: the walk ends as soon as the target is that near. */
    readonly reach: number,
  ) {}
}
/** The walk ended early; what it was for does not happen. */
export class Halted {}

/** Walking on a board belongs to the commands, which know what a step provokes; they put it here. It returns false when the walk was cut short. */
export const boardWalk: {
  beside?: (ctx: Ctx, actor: Combatant, target: Combatant, reach: number) => boolean;
  /**
   * A creature is moved along these squares without walking them: pushed,
   * pulled or teleported, with `fell` feet to fall where it ends. It is put
   * there, told, and meets the areas it came into.
   */
  carry?: (ctx: Ctx, c: Combatant, path: readonly Cell[], how: 'push' | 'pull' | 'teleport', fell?: number, by?: string) => void;
  /** A creature runs from another with its own feet, as far as its Speed takes it; those whose reach it leaves may strike. */
  flee?: (ctx: Ctx, c: Combatant, from: Combatant, how: { dash?: boolean; unchased?: boolean }) => void;
} = {};

/* ------------------------------ lookups ------------------------------ */

export function get(enc: Encounter, id: string): Combatant {
  const combatant = enc.combatants[id];
  if (!combatant) throw new RuleError('unknown-combatant', `There is no combatant "${id}" in this encounter`);
  return combatant;
}

export const all = (enc: Encounter): Combatant[] => Object.values(enc.combatants);
export const has = (c: Combatant, id: ConditionId): boolean => c.conditions.some((s) => s.id === id);
export const effect = (c: Combatant, id: EffectId): EffectState | undefined => c.effects.find((e) => e.id === id);
/** Polymorph and True Polymorph leave a creature nothing of its own to act with: its class, species and feats wait until it is itself again. */
const itself = (c: Combatant): boolean => c.form?.spell === undefined || !WHOLE_FORMS.includes(c.form.spell);
export const hasFeature = (c: Combatant, id: FeatureId): boolean => itself(c) && (c.sheet?.features.includes(id) ?? false);
export const hasTrait = (c: Combatant, id: SpeciesTrait): boolean => itself(c) && (c.sheet?.traits.includes(id) ?? false);
export const hasInvocation = (c: Combatant, id: InvocationId): boolean => itself(c) && (c.sheet?.invocations.some((entry) => entry.id === id) ?? false);
export const mod = (c: Combatant, ability: Ability): number => abilityModifier(c.abilities[ability]);
/** The side a creature belongs to when nobody dominates it: whose numbers it keeps to itself, and which side it counts for when the fight is over. */
export const homeSide = (c: Combatant): Allegiance => c.swayed?.from ?? c.side;
export const sizeRank = (size: Size): number => SIZES.indexOf(size);

export const raging = (c: Combatant): boolean => effect(c, 'rage') !== undefined;
/** The Brutal Strike effects the Barbarian has: two, and four with Improved Brutal Strike. */
export const brutalStrikes = (c: Combatant): BrutalStrike[] => BRUTAL_STRIKES.slice(0, hasFeature(c, 'improved-brutal-strike') ? 4 : 2);
/** The dice a Brutal Strike adds: 1d10, and 2d10 from level 17, when it also takes two effects. */
export const brutalDice = (c: Combatant): string => (hasFeature(c, 'improved-brutal-strike-2') ? '2d10' : '1d10');

/** The Cunning Strike effects the Rogue has and its Sneak Attack dice can pay for: the dear ones come with Devious Strikes. */
export const cunningStrikes = (c: Combatant): CunningStrike[] =>
  CUNNING_STRIKES.filter(
    (id) =>
      CUNNING_COSTS[id] <= (c.sheet?.sneakAttackDice ?? 0) &&
      (CUNNING_COSTS[id] === 1 || hasFeature(c, 'devious-strikes')) &&
      (id !== 'poison' || c.gear?.includes('poisoners-kit') === true) &&
      (id !== 'stealth' || hasFeature(c, 'supreme-sneak')),
  );

/** The Focus Points Flurry of Blows costs: none inside a Cloak of Shadows. */
export const flurryCost = (c: Combatant): number => (effect(c, 'cloak-of-shadows') ? 0 : 1);

/**
 * The attacks of the Attack action a spell can be cast in place of: one for a
 * cantrip (War Magic, the Extra Attack of College of Valor), two for a spell
 * of level 1 or 2 (Improved War Magic).
 */
export const attacksSwapped = (c: Combatant, spellLevel: number): number =>
  spellLevel === 0 ? (swapsCantrip(c) ? 1 : 0) : spellLevel <= 2 && hasFeature(c, 'improved-war-magic') ? 2 : 0;

/** The creature holds someone in a grapple, which keeps one of its hands busy. */
export const grappling = (enc: Encounter, c: Combatant): boolean => all(enc).some((other) => other.conditions.some((s) => s.id === 'grappled' && s.source === 'grapple' && s.sourceId === c.id));

/** It lets go of whoever it holds, which takes nothing. */
export function letGo(ctx: Ctx, c: Combatant): void {
  for (const other of all(ctx.enc)) removeConditions(ctx, other, (s) => s.id === 'grappled' && s.source === 'grapple' && s.sourceId === c.id);
}

/** A Battle Master who knows the maneuver. */
export const knowsManeuver = (c: Combatant, id: ManeuverId): boolean => c.sheet?.maneuvers.includes(id) ?? false;
/** War Magic, and the Extra Attack of College of Valor: a cantrip can take the place of one attack of the Attack action. */
export const swapsCantrip = (c: Combatant): boolean =>
  hasFeature(c, 'war-magic') || (hasFeature(c, 'combat-inspiration') && hasFeature(c, 'extra-attack'));

/** Relentless: the d8 that stands in for a Superiority Die, once a turn. */
const relentless = (c: Combatant): boolean => hasFeature(c, 'relentless') && !c.turn.once.includes('relentless');

/**
 * The sides of the die the Battle Master's next maneuver rolls, or undefined
 * when there is none to roll. Relentless: one maneuver a turn runs on a d8
 * that costs nothing, and the dice in the pool are for the others.
 */
export function superiority(c: Combatant): number | undefined {
  if (relentless(c)) return 8;
  return resource(c, 'superiority-dice') > 0 ? c.sheet?.superiorityDie || 8 : undefined;
}

/** Spends a Superiority Die on a maneuver, or the d8 of Relentless, and returns the sides of the die. */
export function spendSuperiority(ctx: Ctx, c: Combatant, maneuver: ManeuverId, targets: string[] = []): number {
  const sides = superiority(c);
  if (relentless(c)) oncePerTurn(c, 'relentless');
  else spendResource(c, 'superiority-dice', 'Superiority Dice');
  ctx.events.push({ type: 'feature', combatantId: c.id, feature: maneuver, targets });
  return sides ?? 8;
}

/** Spends a Superiority Die on a maneuver and rolls it. */
export const rollSuperiority = (ctx: Ctx, c: Combatant, maneuver: ManeuverId, targets: string[] = []): number =>
  ctx.rng.die(spendSuperiority(ctx, c, maneuver, targets));
/** No armor and no shield: what the Monk's Martial Arts and Unarmored Movement ask for. */
export const unarmored = (c: Combatant): boolean => !c.armored && !c.hasShield;
/** The save DC of Monk features: 8 + Proficiency Bonus + Wisdom modifier. */
export const monkDc = (c: Combatant): number => 8 + c.proficiencyBonus + mod(c, 'wis');

export const hasFeat = (c: Combatant, id: FeatId): boolean => c.sheet?.feats.includes(id) ?? false;
export const hasStyle = (c: Combatant, id: FightingStyle): boolean => c.sheet?.fightingStyles.includes(id) ?? false;

/** Effects that give Advantage on the one d20 their bearer rolls next, whatever it is for. */
const NEXT_ROLL_EDGES: ReadonlyArray<{ id: EffectId; label: string }> = [
  { id: 'tides-of-chaos', label: 'Tides of Chaos' },
  { id: 'lucky', label: 'Lucky' },
];

/** The reasons the creature's next d20 has Advantage, from effects that one roll uses up. */
const nextRollEdges = (c: Combatant): string[] => NEXT_ROLL_EDGES.filter((edge) => effect(c, edge.id)).map((edge) => edge.label);
const spendNextRollEdges = (ctx: Ctx, c: Combatant): void => removeEffects(ctx, c, (e) => NEXT_ROLL_EDGES.some((edge) => edge.id === e.id));

/** Attack and damage numbers of a character's weapon as it is carried in this fight. */
export function profileOf(actor: Combatant, weapon: WeaponDef | typeof UNARMED, twoHanded = false): WeaponAttack {
  return weaponAttack(actor.sheet!, weapon, { twoHanded, unarmored: unarmored(actor), shillelagh: effect(actor, 'shillelagh') !== undefined, shield: actor.hasShield });
}

/** The character's level in the class that gives a feature, for what the feature counts by it. Its own level where it has only one class. */
export const levelAs = (c: Combatant, classId: ClassId): number => (c.sheet?.classes ? levelIn(c.sheet, classId) : c.level);

/** The save DC a feature of this class takes from the class's spellcasting, as the sheet has it. */
export const classSaveDc = (c: Combatant, classId: ClassId): number =>
  (c.sheet?.classes ? c.sheet.classes.find((part) => part.classId === classId)?.spellcasting?.saveDc : c.sheet?.spellcasting?.saveDc) ?? 10;

/**
 * The save DC of the character's spells, and of the features that share it; a
 * monster's is printed in its stat block. `classId`: for a character of several
 * classes, the class whose spellcasting it is.
 */
export function spellSaveDc(c: Combatant, classId?: ClassId): number {
  if (c.spellcasting) return c.spellcasting.dc;
  const own = classId && c.sheet?.classes?.find((part) => part.classId === classId)?.spellcasting;
  const ability = (own || c.sheet?.spellcasting)?.ability;
  if (!ability) return 10;
  return 8 + c.proficiencyBonus + mod(c, ability) + (effect(c, 'innate-sorcery') ? 1 : 0);
}

/** A spell of the character's own class, not of its species or a feat. */
export const ownSpell = (spell: KnownSpell): boolean => spell.source === 'class' || spell.source === 'subclass';
/** For a feature that works on the spells of its class: whether this is one. Only a character of several classes has spells of another. */
export const spellOf = (spell: KnownSpell, classId: ClassId): boolean => ownSpell(spell) && (spell.of === undefined || spell.of === classId);
/** A Sorcerer spell cast by a Sorcerer. */
/** Arcane Apotheosis: the mark of the turn's Metamagic option that cost nothing. */
const APOTHEOSIS = 'arcane-apotheosis';
/**
 * What the Metamagic options of one casting cost together. Arcane Apotheosis:
 * while Innate Sorcery is active, one option on each of the Sorcerer's turns
 * costs nothing, and that is the dearest of them (`waived`).
 */
export function metamagicCost(enc: Encounter, caster: Combatant, options: readonly MetamagicId[]): { cost: number; waived?: MetamagicId } {
  const cost = options.reduce((total, id) => total + METAMAGIC[id], 0);
  const free = hasFeature(caster, APOTHEOSIS) && effect(caster, 'innate-sorcery') !== undefined && currentId(enc) === caster.id && !caster.turn.once.includes(APOTHEOSIS);
  const waived = free ? [...options].sort((a, b) => METAMAGIC[b] - METAMAGIC[a])[0] : undefined;
  return waived ? { cost: cost - METAMAGIC[waived], waived } : { cost };
}
/** Marks the turn's free Metamagic option as used. */
export const waive = (caster: Combatant): void => void caster.turn.once.push(APOTHEOSIS);

export const isSorcery = (caster: Combatant, spell: KnownSpell): boolean => caster.sheet !== undefined && levelIn(caster.sheet, 'sorcerer') > 0 && spellOf(spell, 'sorcerer');

/** Spell attack bonus and save DC for one known spell of a caster. */
export function spellNumbers(caster: Combatant, spell: KnownSpell): { dc: number; attackBonus: number; abilityModifier: number } {
  // A spell that waited in an item keeps the modifier of the one who cast it there.
  const abilityModifier = spell.fixed?.mod ?? mod(caster, spell.ability);
  // A monster's numbers are printed in its stat block.
  if (caster.spellcasting) return { dc: caster.spellcasting.dc, attackBonus: caster.spellcasting.attackBonus, abilityModifier };
  // Innate Sorcery raises the save DC of Sorcerer spells by 1.
  const innate = effect(caster, 'innate-sorcery') && isSorcery(caster, spell) ? 1 : 0;
  // What a magic item adds to the attack rolls of spells is added where the roll is made, under the item's name.
  // A magic item that has a DC or an attack bonus of its own casts with those.
  return {
    dc: spell.fixed?.dc ?? 8 + caster.proficiencyBonus + abilityModifier + innate + totalOf(modsOf(caster)?.spellDc),
    attackBonus: spell.fixed?.attack ?? caster.proficiencyBonus + abilityModifier,
    abilityModifier,
  };
}

/** The levels a magic item can cast its spell at with what it has left: its own, and one higher for each charge more. */
export function itemLevels(actor: Combatant, lent: GearSpell): number[] {
  // A Spell Scroll is read once: nothing is left of the bag entry when each of its scrolls has been.
  if (lent.scroll && (actor.read?.[lent.from] ?? 0) >= lent.scroll.count) return [];
  const left = lent.pool ? resource(actor, lent.pool) : Infinity;
  return Array.from({ length: lent.higher + 1 }, (_, step) => lent.castLevel + step).filter((level) => lent.cost + level - lent.castLevel <= left);
}

/** The resource that counts a monster's daily castings of a spell. */
export const innateKey = (entry: MonsterSpell): string => `spell:${entry.pool ?? entry.spell.index}`;

/** The resource that counts the Legendary Actions a monster has left until its next turn. */
export const LEGENDARY_ACTIONS = 'legendary-actions';

/** When a monster casts one of its spells: on its own turn, as a Reaction, or as a Legendary Action. */
type InnateWhen = 'turn' | 'reaction' | 'legendary';
const innateWhen = (entry: MonsterSpell): InnateWhen => (entry.time === 'reaction' || entry.time === 'legendary' ? entry.time : 'turn');

/** The spell as a monster's stat block gives it for that moment. A Legendary Action may also cast a spell of its Spellcasting. */
export function innateSpell(c: Combatant, index: string, when: InnateWhen = 'turn'): MonsterSpell | undefined {
  const find = (at: InnateWhen): MonsterSpell | undefined => c.spellcasting?.spells.find((entry) => entry.spell.index === index && innateWhen(entry) === at);
  return find(when) ?? (when === 'legendary' ? find('turn') : undefined);
}

/** False once the day's castings are used up. */
export const innateReady = (c: Combatant, entry: MonsterSpell): boolean => entry.perDay === undefined || resource(c, innateKey(entry)) > 0;

/** Takes one of the day's castings, where the spell has a count. */
export function spendInnate(c: Combatant, entry: MonsterSpell): void {
  if (entry.perDay !== undefined) spendResource(c, innateKey(entry), entry.pool ?? entry.spell.name);
}

/** Wish, and the level of the slot it takes. */
export const WISH = 'wish';
export const WISH_SLOT = 9;

/** The spells a creature can be given for one casting without having them prepared: by Divine Intervention, by a Wish. */
export const bestowed = (c: Combatant): KnownSpell[] => [...(c.divineSpells ?? []), ...(c.wishSpells ?? [])];
/** The creature can cast Wish to duplicate a spell right now: it has the spell prepared, and a slot for it. */
export const wishReady = (c: Combatant): boolean => (c.slots?.[WISH_SLOT - 1] ?? 0) > 0 && c.sheet?.spells.some((spell) => spell.index === WISH) === true;
/** Greater Divine Intervention: a Cleric of level 20 can cast that Wish through Divine Intervention, while it has its use. */
export const wishPrayed = (c: Combatant): boolean => hasFeature(c, 'greater-divine-intervention') && resource(c, 'divine-intervention') > 0;

/** Why the creature cannot cast spells right now, or this spell, if it cannot. Without a spell named, the question is about one that is spoken. */
export function castingBlocked(enc: Encounter, c: Combatant, spell?: Pick<KnownSpell, 'source' | 'name' | 'components' | 'unspoken'> & { index?: string; again?: true }, way: CastingWay = {}): RuleError | undefined {
  if (raging(c)) return new RuleError('raging', `${c.name} cannot cast spells while raging`);
  if (effect(c, 'befuddled')) return new RuleError('befuddled', `${c.name} cannot cast spells: its mind is shattered by Befuddlement`);
  if (antimagic(enc, c)) return new RuleError('antimagic', `${c.name} stands in an Antimagic Field, where no spell can be cast`);
  // Silence: a spell with a Verbal component cannot be cast from inside it.
  if (!spell?.unspoken && inSilence(enc, c)) return new RuleError('silenced', `${c.name} stands in Silence, where no spell with a Verbal component can be cast`);
  // A Moon Druid casts the spells of its circle in Beast form.
  // Beast Spells: any Druid of level 18 casts in Beast form what asks for no Material component with a price.
  // Shapechange keeps its caster's spells in any form. A Beast form of Wild Shape does not stop the repeated action of a spell cast before it.
  if (c.form && c.form.spell !== 'shapechange' && !(!c.form.spell && (spell?.again || (spell?.source === 'subclass' && hasFeature(c, 'circle-forms')) || (hasFeature(c, 'beast-spells') && !spell?.components)))) return new RuleError('wild-shaped', `${c.name} cannot cast spells in ${c.form.spell ? `the form of ${c.form.name}` : 'Beast form'}`);
  // At a table with the spell components rule the components themselves have to be there, and gold does not stand in for them.
  if (c.kit) return spell ? (componentsMissing(c, spell, way) ?? handsTaken(enc, c, spell, way)) : undefined;
  // Material components with a price: the purse must hold their worth (see `SpellCost`).
  if (spell?.components && c.gp !== undefined && c.gp < spell.components.gp) {
    return new RuleError('no-components', `${spell.name} needs Material components worth ${spell.components.gp} GP, and ${c.name} has ${coinsText(c.gp)}`);
  }
  return undefined;
}

/** The effects that keep a creature in another form: when one ends, the creature is itself again (`removeEffects`). */
const FORM_EFFECTS: readonly EffectId[] = ['wild-shape', 'polymorph', 'gaseous-form', 'shapechange', 'true-polymorph'];

/** The resource a limited special action of a stat block counts its uses in. */
export const specialKey = (name: string): string => `special:${name}`;
/** The uses of the creature's limited special actions: they are the stat block's, and change hands with it. */
const specialUses = (c: Combatant): Record<string, number> => Object.fromEntries(Object.entries(c.resources ?? {}).filter(([key]) => key.startsWith(specialKey(''))));

/**
 * Wild Shape: the Druid takes the Beast's body and keeps its own Hit Points,
 * mind and proficiencies. A spell gives a form the same way (`cast`), and
 * takes more: what the creature's own stat block could do waits with the
 * rest, and Polymorph and True Polymorph replace mind and saving throws too.
 * A form that is not a Beast (`Shape.greater`) brings its special actions,
 * its traits and what it shrugs off.
 */
/**
 * A size larger or a size smaller (Enlarge/Reduce, the potions of Growth and Diminution): the size the creature had
 * is kept with the effect, which gives it back when it ends. False when nothing is smaller than Tiny or larger than Gargantuan.
 */
export function resize(ctx: Ctx, target: Combatant, shrinks: boolean, state: Omit<EffectState, 'id' | 'choice'>): boolean {
  // What changed its size before gives way, and with it the size that gave.
  removeEffects(ctx, target, (other) => other.id === 'enlarged' || other.id === 'reduced');
  const size = SIZES[sizeRank(target.size) + (shrinks ? -1 : 1)];
  if (!size) return false;
  addEffect(ctx, target, { ...state, id: shrinks ? 'reduced' : 'enlarged', choice: target.size });
  target.size = size;
  settle(ctx.enc, target);
  return true;
}

/** A cloud of mist (Gaseous Form): it flies 10 feet a turn and strikes at nothing; its numbers are the creature's own. */
export const MIST_SPEED = 10;
export function turnToMist(ctx: Ctx, target: Combatant, name: string, state: Omit<EffectState, 'id'>): void {
  const { str, dex, con } = target.abilities;
  const mist = { index: 'gaseous-form', name, size: target.size, armorClass: target.ac, speed: MIST_SPEED, flies: true, abilities: { str, dex, con }, saves: { ...target.saveBonuses }, skills: { ...target.skillBonuses }, attacks: [] };
  takeForm(ctx, target, mist, { spell: 'gaseous-form', state });
  if (ctx.enc.mode === 'combat' && midTurn(ctx.enc, target)) target.turn.movement = Math.min(target.turn.movement, MIST_SPEED);
}

/** The Strength of a giant (Potion of Giant Strength): the score is the giant's while it lasts, if that is higher, and the Strength saves follow. */
export function giantStrength(ctx: Ctx, target: Combatant, score: number): void {
  removeEffects(ctx, target, (other) => other.id === 'giant-strength');
  const before = target.abilities.str;
  addEffect(ctx, target, { id: 'giant-strength', sourceId: target.id, value: score, choice: String(before) });
  setStrength(target, Math.max(before, score));
}
function setStrength(target: Combatant, score: number): void {
  target.saveBonuses.str += abilityModifier(score) - abilityModifier(target.abilities.str);
  target.abilities.str = score;
  // A character's weapons are worked out from its sheet (`profileOf`).
  if (target.sheet) {
    target.sheet.abilities.str = score;
    target.sheet.abilityModifiers.str = abilityModifier(score);
  }
}

export function takeForm(ctx: Ctx, c: Combatant, form: BeastForm | Shape, cast?: { spell: FormSpell; state: Omit<EffectState, 'id'> }): void {
  // One form at a time: whatever gave the last one is over, and a spell that held nothing else with it.
  endOn(ctx, c, (state) => FORM_EFFECTS.includes(state.id) && state.id !== (cast?.spell ?? 'wild-shape'));
  leaveForm(c);
  c.form = {
    index: form.index,
    name: form.name,
    own: {
      size: c.size, ac: c.ac, armored: c.armored, speed: c.speed, flies: c.flies ?? false, swims: c.swims ?? false, abilities: { ...c.abilities }, saveBonuses: { ...c.saveBonuses }, hasShield: c.hasShield ?? false,
      ...(cast ? Object.fromEntries([...FORM_KEEPS, ...SPELL_FORM_KEEPS, ...WHOLE_FORM_KEEPS].filter((key) => !(key in OWN_ALWAYS) && c[key] !== undefined).map((key) => [key, c[key]])) : {}),
    },
    ...(cast ? { spell: cast.spell } : {}),
    ...(form.bonusActions ? { bonusActions: form.bonusActions } : {}),
  };
  const whole = cast !== undefined && WHOLE_FORMS.includes(cast.spell);
  c.size = form.size;
  // Circle Forms: 13 + Wisdom modifier when that beats the Beast's own Armor Class.
  c.ac = !cast && hasFeature(c, 'circle-forms') ? Math.max(form.armorClass, 13 + mod(c, 'wis')) : form.armorClass;
  // A Druid keeps the features of its other classes: with its gear part of the body, it goes unarmored.
  const other = !cast && c.sheet ? unarmoredDefenseOf(c.sheet) : undefined;
  const keen = !cast && c.sheet ? c.sheet.unarmoredMovement + quickFeet(c.sheet.features) : 0;
  c.armored = true;
  c.hasShield = false;
  c.speed = form.speed + keen;
  c.flies = form.flies ?? false;
  c.swims = form.swims ?? false;
  c.abilities = { ...c.abilities, ...form.abilities, ...(whole && 'mind' in form ? form.mind : {}) };
  if (other) c.ac = Math.max(c.ac, 10 + mod(c, 'dex') + mod(c, other === 'monk' ? 'wis' : 'con'));
  if (whole) c.saveBonuses = { ...form.saves };
  else {
    for (const ability of ['str', 'dex', 'con'] as const) {
      const own = mod(c, ability) + (c.sheet?.savingThrowProficiencies.includes(ability) ? c.proficiencyBonus : 0);
      c.saveBonuses[ability] = Math.max(own, form.saves[ability]);
    }
  }
  // Improved Circle Forms: the Wisdom modifier joins Constitution saves.
  if (!cast && hasFeature(c, 'improved-circle-forms')) c.saveBonuses.con += Math.max(0, mod(c, 'wis'));
  c.attacks = form.attacks.map((attack) => ({ ...attack }));
  if (form.multiattack) c.multiattack = form.multiattack;
  else delete c.multiattack;
  c.skillBonuses = { ...form.skills };
  if (cast) for (const key of SPELL_FORM_KEEPS) delete c[key];
  if (whole) {
    delete c.passives;
    Object.assign(c, { resistances: [], vulnerabilities: [], immunities: [], conditionImmunities: [] });
  }
  const more = 'greater' in form ? form.greater : undefined;
  const { actions } = form;
  if (more || actions) {
    const { passives, ...shrugs } = more ?? {};
    c.form.uses = specialUses(c);
    for (const key of Object.keys(c.form.uses)) delete c.resources![key];
    Object.assign(c, structuredClone(shrugs));
    if (passives) c.passives = structuredClone(passives);
    if (actions) c.actions = structuredClone(actions);
    // Its limited actions start ready.
    for (const action of actions ?? []) if (action.recharge !== undefined || action.perDay !== undefined) (c.resources ??= {})[specialKey(action.name)] = action.perDay ?? 1;
  }
  addEffect(ctx, c, { id: cast?.spell ?? 'wild-shape', sourceId: c.id, ...cast?.state });
}

/** A Druid whose Beast form strikes with Strength: what its Barbarian levels add to such attacks goes for the claws too. */
export const strongForm = (c: Combatant): boolean => c.form !== undefined && !c.form.spell && mod(c, 'str') >= mod(c, 'dex');

/** What every form puts aside under the same name, whether the creature had it or not. */
const OWN_ALWAYS = { size: 1, ac: 1, armored: 1, speed: 1, flies: 1, swims: 1, abilities: 1, saveBonuses: 1, hasShield: 1 } as const;

/** Back to the creature's own body. Called when the effect that keeps the form ends. */
export function leaveForm(c: Combatant): void {
  if (!c.form) return;
  const { own, spell, uses } = c.form;
  delete c.form;
  delete c.attacks;
  delete c.multiattack;
  delete c.skillBonuses;
  // What the form brought of its stat block goes with it, and the uses its own special actions had left are back.
  if (uses) {
    delete c.actions;
    delete c.passives;
    for (const key of Object.keys(specialUses(c))) delete c.resources![key];
    if (Object.keys(uses).length > 0) Object.assign((c.resources ??= {}), uses);
  }
  Object.assign(c, { ...own, abilities: { ...own.abilities }, saveBonuses: { ...own.saveBonuses } });
  // What is left of the Temporary Hit Points of a form a spell gave goes with it.
  if (spell !== undefined && spell !== 'gaseous-form') c.tempHp = 0;
}

/** Standard actions the creature can take as a Bonus Action: Cunning Action, a Monk's Focus, spells that say so, and what a stat block gives (Nimble Escape). */
export function bonusActions(c: Combatant): StandardAction[] {
  const allowed = new Set<StandardAction>([...(c.passives?.bonusActions ?? []), ...(c.form?.bonusActions ?? [])]);
  if (hasFeature(c, 'cunning-action')) for (const action of ['dash', 'disengage', 'hide'] as const) allowed.add(action);
  if (hasFeature(c, 'monks-focus') || effect(c, 'expeditious-retreat')) allowed.add('dash');
  // Boon of Speed, Escape Artist.
  if (hasFeature(c, 'monks-focus') || effect(c, 'woodland-beings') || hasFeat(c, 'boon-of-speed')) allowed.add('disengage');
  return STANDARD_ACTIONS.filter((action) => allowed.has(action));
}

/** Abjure Foes, and the Daze of a Cunning Strike: the creature does one thing on its turn. */
export const oneThing = (c: Combatant): boolean => effect(c, 'abjured') !== undefined || effect(c, 'dazed') !== undefined;

/** A creature held to one thing on its turn moves, takes an action, or takes a Bonus Action. */
export function limitTo(c: Combatant, kind: 'move' | 'action' | 'bonus'): void {
  if (!oneThing(c)) return;
  if (c.turn.limited && c.turn.limited !== kind) {
    throw new RuleError('abjured', `${c.name} can only move, take an action or take a Bonus Action this turn, not more than one`);
  }
  c.turn.limited = kind;
}

/** Alive and above 0 Hit Points. */
/**
 * Ammunition: how many shots the creature has left for a weapon. Undefined
 * when nothing is counted: the weapon takes none, or the creature shoots
 * without counting (see `Combatant.ammo`).
 */
export const ammoLeft = (c: Combatant, def: WeaponDef | undefined): number | undefined => (def?.ammunition && c.ammo ? (c.ammo[def.ammunition] ?? 0) : undefined);

/** Whether the creature can attack with a weapon it carries: one is at hand, with something to shoot where it shoots. */
export const ready = (c: Combatant, carried: CarriedWeapon): boolean => carried.count > 0 && ammoLeft(c, carried.def) !== 0;

/** The magic ammunition the creature has left for the weapon, by the key of the bag entry. */
export const magicShots = (c: Combatant, def: WeaponDef | undefined, key?: string): Array<MagicAmmo & { count: number; shot: number }> =>
  (c.magicAmmo ?? []).filter((ammo) => ammo.count > 0 && ammo.of === def?.ammunition && (key === undefined || ammo.key === key));

/** A shot was made with the weapon: one piece of its ammunition is spent. Magic ammunition (`with`) is spent in place of the plain. */
export function shoot(c: Combatant, def: WeaponDef | undefined, using?: MagicAmmo & { count: number; shot: number }): void {
  if (using) {
    using.count -= 1;
    using.shot += 1;
    return;
  }
  // What is thrown lies where it fell until the fight is over: the next one starts with everything picked up again.
  const thrown = def?.properties.includes('thrown') && def.index !== PSYCHIC_BLADE.index && !def.magic?.returns ? c.weapons?.find((carried) => carried.def.index === def.index) : undefined;
  if (thrown) thrown.count -= 1;
  const left = ammoLeft(c, def);
  if (left === undefined || left <= 0) return;
  const index = def!.ammunition!;
  c.ammo![index] = left - 1;
  (c.shot ??= {})[index] = (c.shot[index] ?? 0) + 1;
}

/** Loading: the weapon lets one shot off in an action, a Bonus Action or a Reaction. Crossbow Expert ignores it on a crossbow. */
export const loads = (c: Combatant, def: WeaponDef | undefined): def is WeaponDef =>
  def !== undefined && def.properties.includes('loading') && !(weaponKind(def).includes('crossbow') && hasFeat(c, 'crossbow-expert'));

/** Loading: the weapon was shot in the Attack action that is going on, so the attacks left in it are for something else. */
export const shotInAction = (c: Combatant, def: WeaponDef | undefined): def is WeaponDef => loads(c, def) && c.turn.attacksLeft > 0 && c.turn.loaded?.includes(def.index) === true;

/** Loading: the weapon cannot be shot again now. With another action to take, the attacks left in this one can be given up for it. */
export const reloading = (c: Combatant, def: WeaponDef | undefined): boolean => shotInAction(c, def) && c.turn.actions < 1;

export const isActive = (c: Combatant): boolean => !c.dead && c.hp > 0 && !c.subdued;
/** In the fight and on this plane: whom an area can catch and a hand can reach. A banished creature is nowhere to be found. */
export const present = (c: Combatant): boolean => !c.dead && !beyond(c);
/** Out of reach of everything in the fight: on another plane, or shut in a Resilient Sphere or the box of a Forcecage, where nothing passes in or out. */
export const beyond = (c: Combatant): boolean => elsewhere(c) || effect(c, 'resilient-sphere') !== undefined || effect(c, 'forcecage')?.choice === 'box';

/** Globe of Invulnerability: the highest level of spell a globe of the 6th level stops. */
const GLOBE_STOPS = 5;

/** Antimagic Field: the creature stands where no spell is cast and none reaches, its own caster's included. */
export const antimagic = (enc: Encounter, c: Combatant): boolean => fieldBearers(enc).some((bearer) => within(enc, bearer, c, ANTIMAGIC_FEET));

/**
 * Globe of Invulnerability: a spell of this level, cast by this creature,
 * does nothing to the target, which stands in a globe the caster is outside
 * of. In an Antimagic Field no spell of any level does anything to it.
 */
export function shielded(enc: Encounter, caster: Combatant, target: Combatant, level: number): boolean {
  return (
    antimagic(enc, target) ||
    (enc.barriers ?? []).some((barrier) => barrier.kind === 'globe' && level <= GLOBE_STOPS + barrier.castLevel - 6 && standsOn(target, barrier.cells) && !standsOn(caster, barrier.cells))
  );
}

/**
 * Why the actor may not aim an attack or another harmful thing at the target;
 * nothing when it may. Every rule of that kind is a line here, and whoever
 * aims asks here: a command, a list of choices, a creature nobody plays. An
 * area asks nobody: it catches whoever is `present` in it.
 */
export function mayHarm(_enc: Encounter, actor: Combatant, target: Combatant): string | undefined {
  if (target.dead) return `${target.name} is dead`;
  if (target.id === actor.id) return 'A creature cannot attack itself';
  if (!present(target)) return `${target.name} is ${effect(target, 'ethereal') ? 'on the Ethereal Plane' : effect(target, 'resilient-sphere') ? 'in a Resilient Sphere' : effect(target, 'forcecage') ? 'in a Forcecage' : 'banished'} and out of reach`;
  // Swallowed: nothing outside reaches in, the creature inside reaches only what swallowed it, and that one's jaws do not reach its own insides.
  if (target.inside && (target.inside.on === actor.id || sealed(actor, target))) return `${target.name} is inside ${_enc.combatants[target.inside.on]?.name ?? 'another creature'} and out of reach`;
  if (actor.inside && sealed(actor, target)) return `${actor.name} is inside ${_enc.combatants[actor.inside.on]?.name ?? 'another creature'} and reaches nothing outside it`;
  // Sanctuary: whoever failed the save against the ward this turn aims elsewhere.
  if (actor.effects.some((state) => state.id === 'sanctuary-save' && state.sourceId === target.id && state.value === 0) && effect(target, 'sanctuary')) {
    return `${target.name} is warded by Sanctuary, and ${actor.name} must aim elsewhere this turn`;
  }
  // Charmed: whoever charmed the creature is safe from it.
  // (A Fey Spirit's Fey Step charms for the spirit and for whoever called it.)
  const charmer = (state: ConditionState): boolean => state.sourceId === target.id || (state.source === 'Fey Step' && _enc.combatants[state.sourceId ?? '']?.masterId === target.id);
  if (actor.conditions.some((state) => state.id === 'charmed' && charmer(state))) return `${actor.name} is Charmed by ${target.name} and cannot harm them`;
  return undefined;
}

/** An enemy that still stands and that the actor may aim at: what the choices of whom to strike are made of. */
export const foeOf = (enc: Encounter, actor: Combatant, c: Combatant): boolean => hostile(actor, c) && isActive(c) && mayHarm(enc, actor, c) === undefined;
/** Bloodied: at half its Hit Points or fewer. */
export const bloodied = (c: Combatant): boolean => c.hp * 2 <= c.hpMax;

/** Cannot take actions, Bonus Actions or Reactions. */
export const isIncapacitated = (c: Combatant): boolean =>
  c.dead || c.hp <= 0 || c.conditions.some((s) => INCAPACITATING.includes(s.id));

export function resource(c: Combatant, id: string): number {
  return c.resources?.[id] ?? 0;
}

export function spendResource(c: Combatant, id: string, label: string): void {
  if (resource(c, id) < 1) throw new RuleError('no-uses', `${c.name} has no uses of ${label} left`);
  c.resources![id] = resource(c, id) - 1;
}

const SPEED_ZERO: readonly ConditionId[] = ['grappled', 'restrained', 'paralyzed', 'petrified', 'unconscious'];

/** Revelation in Flesh: the effect, when this is one of the things the Sorcerer's body gained. */
export const revealed = (c: Combatant, what: FleshRevelation): EffectState | undefined => {
  const state = effect(c, 'revelation-in-flesh');
  return state?.choice?.split(',').includes(what) ? state : undefined;
};

/**
 * The pool a casting without a slot takes its use from: the second source of the spell first, as long as it has one. A caster
 * who concentrates on something else keeps it by the casting that needs no Concentration, where there is one.
 */
export const freePool = (c: Combatant, known: { freeCast?: string; spareCast?: string; freeUnbound?: boolean }): string | undefined =>
  known.spareCast !== undefined && resource(c, known.spareCast) > 0 && !(known.freeUnbound && c.concentration && known.freeCast && resource(c, known.freeCast) > 0) ? known.spareCast : known.freeCast;

/** A casting without a slot is there to make: its own use, or for Telekinetic Master a Psionic Energy Die. */
export const freeCastLeft = (c: Combatant, known: { freeCast?: string; spareCast?: string; freeUnbound?: boolean }): boolean =>
  known.freeCast !== undefined && (freePool(c, known) !== known.freeCast || resource(c, known.freeCast) > 0 || (known.freeCast === 'telekinetic-master' && resource(c, 'psionic-dice') > 0));

/** A Psi Warrior: Psionic Power is the Soulknife's feature as well, with other uses for the dice. */
export const psiWarrior = (c: Combatant): boolean => hasFeature(c, 'psionic-power') && hasSubclass(c.sheet!, 'psi-warrior');

export function effectiveSpeed(c: Combatant): number {
  if (c.conditions.some((s) => SPEED_ZERO.includes(s.id)) || effect(c, 'steady-aim') || effect(c, 'lethargy') || effect(c, 'dancing') || effect(c, 'halted') || effect(c, 'forcecage') || c.effects.some((state) => HELD_ALOFT.includes(state.id))) return 0;
  const free = freeMoving(c);
  // The Fly spell gives 60 feet; a Potion of Flying, the drinker's own Speed.
  // Psi-Powered Leap and the Glistening Flight of Revelation in Flesh carry their own Fly Speed.
  const wings = effect(c, 'fly') ?? effect(c, 'dragon-wings') ?? effect(c, 'avenging-angel') ?? effect(c, 'psi-leap') ?? revealed(c, 'fly');
  let speed = Math.max(c.speed, wings ? (wings.value ?? 60) : 0) + (effect(c, 'longstrider') ? 10 : 0) + (effect(c, 'alacrity') ? 10 : 0) + (effect(c, 'large-form') ? 10 : 0) + totalOf(modsOf(c)?.speed);
  speed = Math.max(0, speed - (effect(c, 'slowed') && !free ? 10 : 0) - (effect(c, 'hamstrung') ? 15 : 0) - (effect(c, 'hobbled') ? 10 : 0));
  if (effect(c, 'haste')) speed *= 2;
  if (effect(c, 'boots-of-speed')) speed *= 2;
  if (effect(c, 'slow') && !free) speed = Math.floor(speed / 2);
  if (effect(c, 'staggered')) speed = Math.floor(speed / 2);
  if (c.conditions.some((state) => state.slows)) speed = Math.floor(speed / 2);
  return speed;
}

/** Takes feet of movement from what the creature has left this turn. */
export function spendFeet(c: Combatant, feet: number): void {
  c.turn.movement -= feet;
  c.turn.walked = (c.turn.walked ?? 0) + feet;
}

/**
 * Domination: the creature is Charmed by another and fights for it, on its
 * side and at its word, for as long as that condition lasts. Dominate Person,
 * Dominate Beast, an aboleth's Dominate Mind and a ghost's Possession all
 * come through here. False when the creature cannot be Charmed.
 */
export function dominate(ctx: Ctx, by: Combatant, target: Combatant, charm: Omit<ConditionState, 'id' | 'sourceId'>): boolean {
  if (!addCondition(ctx, target, { id: 'charmed', ...charm, sourceId: by.id })) return false;
  if (target.side === by.side || target.swayed) return true;
  unsaddle(ctx, target);
  target.swayed = { by: by.id, from: target.side, source: charm.source, ...(target.masterId ? { master: target.masterId } : {}) };
  target.side = by.side;
  target.masterId = by.id;
  ctx.events.push({ type: 'dominate', combatantId: by.id, targetId: target.id });
  return true;
}

/** The body a ghost has gone into, while it is in one. */
const possessed = (enc: Encounter, ghost: Combatant | undefined): Combatant | undefined => enc.combatants[ghost?.effects.find((state) => state.id === 'possessing')?.sourceId ?? ''];

/**
 * A domination is over when the charm that held it is, when whoever held it
 * is dead or gone, and, for a body a ghost went into, when the body drops to
 * 0 Hit Points: the creature is back on its own side, and the ghost beside
 * it. With `every`, all of them end: the fight is over.
 */
export function freeThralls(ctx: Ctx, every = false): void {
  for (const c of all(ctx.enc)) {
    const held = c.swayed;
    if (!held) continue;
    const by = ctx.enc.combatants[held.by];
    const charm = (state: ConditionState): boolean => state.id === 'charmed' && state.sourceId === held.by && state.source === held.source;
    const body = possessed(ctx.enc, by) === c;
    if (!every && by && !by.dead && !by.gone && c.conditions.some(charm) && !(body && c.hp <= 0)) continue;
    c.side = held.from;
    if (held.master) c.masterId = held.master;
    else delete c.masterId;
    delete c.swayed;
    removeConditions(ctx, c, charm);
    ctx.events.push({ type: 'free', combatantId: c.id });
    if (by && body) {
      removeEffects(ctx, by, (state) => state.id === 'possessing');
      removeConditions(ctx, by, (state) => state.source === held.source && state.sourceId === by.id);
      if (!by.dead) arrive(ctx.enc, by, c);
    }
  }
}

/**
 * Whatever held only while something else did lets go: a grapple when the
 * grappler can no longer hold on or the two are no longer next to each other,
 * and with it what it brought along; a domination when its charm is over.
 */
export function pruneGrapples(ctx: Ctx): void {
  for (const c of all(ctx.enc)) {
    removeConditions(ctx, c, (s) => {
      if (s.id !== 'grappled' || s.source !== 'grapple') return false;
      const grappler = s.sourceId ? ctx.enc.combatants[s.sourceId] : undefined;
      return !grappler || isIncapacitated(grappler) || !inGrip(ctx.enc, grappler, c);
    });
    // What a monster's grapple brought along ("Restrained until the grapple ends") goes with it.
    removeConditions(ctx, c, (s) => s.whileGrappledBy !== undefined && !c.conditions.some((g) => g.id === 'grappled' && g.source === 'grapple' && g.sourceId === s.whileGrappledBy));
    // And what being swallowed brought along is gone once the creature is out, however it got out.
    if (!c.inside) removeConditions(ctx, c, (s) => s.source === SWALLOWED);
  }
  freeThralls(ctx);
}

/** Enemies in melee with this creature that are able to threaten it. */
export function threats(enc: Encounter, c: Combatant): Combatant[] {
  return neighbours(enc, c).filter((other) => hostile(c, other) && !isIncapacitated(other));
}

/**
 * Walks up to a target when that is needed for a melee. Throws if the target
 * cannot be reached. `restart` lets a command that has done nothing else yet
 * begin again with that walk, so that a walk which is cut short costs no
 * action.
 */
export function closeIn(ctx: Ctx, actor: Combatant, target: Combatant, restart = true, reach = REACH): void {
  const cost = closeCost(ctx.enc, actor, target, reach);
  if (cost === 0) return;
  if (cost === Infinity) {
    throw new RuleError('out-of-reach', `${target.name} is too far for ${actor.name} to reach this turn`);
  }
  // Mounted, it is the mount that walks up.
  const legs = legsOf(ctx.enc, actor);
  if (effectiveSpeed(legs) === 0 || legs.turn.movement < cost) {
    throw new RuleError('no-movement', `${actor.name} has no movement left to reach ${target.name}`);
  }
  if (restart && ctx.untouched?.()) throw new StepUp(target.id, reach);
  stepUp(ctx, actor, target, reach);
}

/** The walk up to a target. Throws `Halted` when the creature does not get there. The walk itself tells whose reach it came into. */
export function stepUp(ctx: Ctx, actor: Combatant, target: Combatant, reach = REACH): void {
  if (!boardWalk.beside?.(ctx, actor, target, reach)) throw new Halted();
  ctx.events.push({ type: 'engage', combatantId: actor.id, targetId: target.id });
}

/** Polearm Master, Reactive Strike: a creature that comes into the reach of the weapon is struck, once its own move is done. */
export function comeInReach(ctx: Ctx, actor: Combatant, target: Combatant): void {
  if (ctx.enc.mode === 'combat' && hostile(actor, target) && hasFeat(target, 'polearm-master') && autoOn(target, 'reactive-strike') && canReactNow(target) && target.weapons?.some((w) => w.count > 0 && isPolearm(w.def))) {
    (ctx.retaliations ??= []).push({ by: target.id, against: actor.id, reach: true });
  }
}

/** Feet an Unarmed Strike reaches under Elemental Attunement. */
export const ATTUNED_REACH = 15;

/** How far Protective Field, Psionic Strike and the other powers of a Psi Warrior reach. */
export const PSIONIC_FEET = 30;

/** Battering Roots: the Melee weapons it lengthens and adds a mastery to. */
export const rootWeapon = (def: WeaponDef): boolean => !def.ranged && (def.properties.includes('heavy') || def.properties.includes('versatile'));
/** Battering Roots: 10 feet more reach with such a weapon, on the Barbarian's own turn. */
export const rootedReach = (enc: Encounter, actor: Combatant, def: WeaponDef | undefined): number =>
  def !== undefined && rootWeapon(def) && hasFeature(actor, 'battering-roots') && (enc.mode !== 'combat' || currentId(enc) === actor.id) ? 10 : 0;

/* ------------------------------ expiry helpers ------------------------------ */

export const untilStartOfNextTurn = (of: Combatant): Expiry => ({ at: 'start', of: of.id, turns: 1 });
/** For something a creature does on its own turn that lasts to the end of its next turn. */
export const untilEndOfNextTurn = (ctx: Ctx, of: Combatant): Expiry => ({
  at: 'end',
  of: of.id,
  turns: ctx.enc.mode === 'combat' && midTurn(ctx.enc, of) && ctx.turnOver !== of.id ? 2 : 1,
});
export const untilEndOfTurn = (of: Combatant): Expiry => ({ at: 'end', of: of.id, turns: 1 });
/** One minute. */
export const forOneMinute = (of: Combatant): Expiry => ({ at: 'start', of: of.id, turns: 10 });


/* ------------------------------ d20 ------------------------------ */

export function d20(ctx: Ctx, roller: Combatant, mode: RollMode): D20Roll {
  // Portent: a Diviner has foretold this roll, so no die is rolled.
  const foretold = effect(roller, 'portent');
  if (foretold) {
    removeEffects(ctx, roller, (e) => e === foretold);
    const face = foretold.value ?? 10;
    return { mode: 'normal', rolls: [face], natural: face };
  }
  const roll = rollD20(restoreBalance(ctx, roller, mode), ctx.rng, { rerollOnes: hasTrait(roller, 'luck') });
  // Trance of Order: a roll of 9 or lower counts as a 10.
  if (roll.natural < 10 && effect(roller, 'trance-of-order')) roll.natural = 10;
  return roll;
}

/**
 * Restore Balance: a Clockwork Sorcerer within 60 feet uses its Reaction to
 * make a roll plain: an enemy's that has Advantage, or a friend's (or its own)
 * that has Disadvantage.
 */
function restoreBalance(ctx: Ctx, roller: Combatant, mode: RollMode): RollMode {
  if (mode === 'normal' || ctx.enc.mode !== 'combat') return mode;
  const sorcerer = all(ctx.enc).find(
    (c) =>
      hasFeature(c, 'restore-balance') && resource(c, 'restore-balance') > 0 && autoOn(c, 'restore-balance') && canReactNow(c) &&
      hostile(c, roller) === (mode === 'advantage') && distanceFeet(ctx.enc, c, roller) <= 60 && sees(ctx.enc, c, roller),
  );
  if (!sorcerer) return mode;
  sorcerer.reactionUsed = true;
  sorcerer.resources!['restore-balance']! -= 1;
  ctx.events.push({ type: 'feature', combatantId: sorcerer.id, feature: 'restore-balance', targets: [roller.id] });
  return 'normal';
}

/** A character with a player to roll for it and to choose for it. */
const playerRolls = (ctx: Ctx, roller: Combatant): boolean => ctx.decisions !== undefined && roller.kind === 'character' && roller.side === 'party';

const ATTACK: D20Kind = { on: 'attack' };
const SPELL_ATTACK: D20Kind = { on: 'attack', spell: true };
/** The attack roll as what the two creatures wear and suffer tell one from another. */
const attackKind = (spec: Pick<AttackSpec, 'spell'>): D20Kind => (spec.spell ? SPELL_ATTACK : ATTACK);
/** What the creature's gear and lasting states add to an attack roll, for a number that is shown before the roll. */
export const attackExtra = (c: Combatant, spec: Pick<AttackSpec, 'spell'> = {}): number => totalOf(partsFor(modsOf(c), attackKind(spec)));
/** Bless and Bane are about attack rolls and saving throws. */
const blessed = (test: D20Kind): boolean => test.on === 'attack' || test.on === 'save';

/** Effects that put a die on some of their bearer's d20 Tests or take one off, in the order the dice are rolled: a d4 unless `sides` says otherwise. */
const TEST_DICE: ReadonlyArray<{ id: EffectId; label: string; sign: 1 | -1; sides?: number; on(test: D20Kind, state: EffectState): boolean }> = [
  { id: 'bless', label: 'Bless', sign: 1, on: blessed },
  { id: 'bane', label: 'Bane', sign: -1, on: blessed },
  // Guidance: ability checks with the skill chosen at the casting.
  { id: 'guidance', label: 'Guidance', sign: 1, on: (test, state) => test.on === 'check' && test.skill === state.choice },
  // Mind Sliver: the next saving throw, whatever it is for (`rollSave` takes the effect off afterwards).
  { id: 'mind-sliver', label: 'Mind Sliver', sign: -1, on: (test) => test.on === 'save' },
  // Synaptic Static: attack rolls, ability checks and the saves that keep Concentration.
  { id: 'synaptic-static', label: 'Synaptic Static', sign: -1, sides: 6, on: (test) => test.on === 'attack' || test.on === 'check' || (test.on === 'save' && test.focus === true) },
];

const testDice = (roller: Combatant, test: D20Kind): Array<(typeof TEST_DICE)[number]> =>
  TEST_DICE.filter((entry) => {
    const state = effect(roller, entry.id);
    return state !== undefined && entry.on(test, state);
  });

/**
 * What a d20 Test of this creature adds to the die, as its player sees it:
 * the flat modifier by where it comes from, what the creature's gear and
 * lasting states add (`modsOf`), then the dice. `extras` is the same
 * list as it is rolled.
 */
function rollBonuses(roller: Combatant, test: D20Kind, parts: readonly Named[]): RollBonus[] {
  return [
    ...[...parts, ...partsFor(modsOf(roller), test)].filter((part) => part.value !== 0).map((part) => ({ ...part })),
    ...testDice(roller, test).map(({ label, sign, sides }) => ({ label, dice: `${sign > 0 ? '+' : '-'}1d${sides ?? 4}` })),
  ];
}

/** What goes on the die besides the creature's own modifier: the dice of Bless, Bane and Guidance, rolled now, and what `modsOf` adds. */
function extras(ctx: Ctx, roller: Combatant, test: D20Kind): Named[] {
  return [...testDice(roller, test).map(({ label, sign, sides }) => ({ label, value: sign * ctx.rng.die(sides ?? 4) })), ...partsFor(modsOf(roller), test)];
}

/** A Death Saving Throw is a saving throw of no ability: what weighs on every saving throw weighs on it. */
const DEATH_SAVE: D20Kind = { on: 'save' };

/**
 * What a Death Saving Throw adds to its d20: Exhaustion, Bless and Bane, an Aura of Protection, a Cloak of Protection.
 * `shown` is for the roll's player, before the die. `rolled()` rolls the dice among them and gives the sum.
 */
export function deathSaveAdds(ctx: Ctx, c: Combatant): { shown: RollBonus[]; rolled(): number } {
  const aura = auraOfProtection(ctx.enc, c);
  return {
    shown: rollBonuses(c, DEATH_SAVE, aura),
    rolled: () => {
      const sum = totalOf([...extras(ctx, c, DEATH_SAVE), ...aura]);
      // Mind Sliver weighs on one saving throw only, and this was it.
      removeEffects(ctx, c, (e) => e.id === 'mind-sliver');
      return sum;
    },
  };
}

/** A d20 Test a creature is about to make, as its player sees it: what it is, everything added to the die, and why it has Advantage or Disadvantage. */
export function testOf(
  roller: Combatant,
  what: Pick<RollAsked, 'roll' | 'ability' | 'skill' | 'source' | 'target'>,
  bonuses: RollBonus[],
  advantage: readonly string[] = [],
  disadvantage: readonly string[] = [],
): RollAsked {
  return { characterId: roller.id, ...what, bonuses, mode: combineRollModes(advantage.length > 0, disadvantage.length > 0), advantage: [...advantage], disadvantage: [...disadvantage] };
}

/**
 * Every d20 Test of a character somebody plays comes through here before the
 * die is rolled: its player rolls it. A creature nobody plays rolls at once.
 */
export function playersRoll(ctx: Ctx, roller: Combatant, test: RollAsked): void {
  if (playerRolls(ctx, roller)) askToRoll(ctx.decisions, test);
}

/**
 * Heroic Inspiration rerolls a d20 that just failed, and the new roll stands.
 * Its player chooses; with nobody to ask, the character's setting does.
 * Returns true when one was spent.
 */
function inspire(ctx: Ctx, roller: Combatant, failed: D20Detail, test: RollAsked): boolean {
  if (!roller.heroicInspiration) return false;
  const fallback = roller.settings?.autoInspiration !== false;
  const spend = playerRolls(ctx, roller) ? askToReroll(ctx.decisions, test, { rolls: failed.rolls, natural: failed.natural, total: failed.total }, fallback) : fallback;
  if (!spend) return false;
  roller.heroicInspiration -= 1;
  ctx.events.push({ type: 'feature', combatantId: roller.id, feature: 'heroic-inspiration', targets: [] });
  return true;
}

/**
 * Dice that can turn a roll that just failed by `gap`: a Bardic Inspiration die
 * someone gave the creature, then a Fiend Warlock's Dark One's Own Luck (not on
 * attack rolls). Nothing is spent when the die could not make up the gap.
 */
function luckyDie(ctx: Ctx, roller: Combatant, gap: number, test: ReactionAsked['test'], attack = false): { label: string; value: number } | undefined {
  const inspired = effect(roller, 'inspired');
  if (inspired && gap <= (inspired.value ?? 6)) {
    removeEffects(ctx, roller, (e) => e === inspired);
    return { label: 'Bardic Inspiration', value: ctx.rng.die(inspired.value ?? 6) };
  }
  if (!attack && gap <= 10 && hasFeature(roller, 'dark-ones-own-luck') && resource(roller, 'dark-ones-own-luck') > 0 && roller.settings?.autoDarkOnesLuck !== false && wants(ctx, roller, 'autoDarkOnesLuck', { when: 'failed', target: roller, ...(test ? { test } : {}), left: resource(roller, 'dark-ones-own-luck') })) {
    roller.resources!['dark-ones-own-luck']! -= 1;
    return { label: "Dark One's Own Luck", value: ctx.rng.die(10) };
  }
  // Cosmic Omen, Weal: a Stars Druid within 30 feet adds a d6 with its Reaction, when the die has an even chance.
  const seer = gap <= 4
    ? all(ctx.enc).find(
        (c) => c.side === roller.side && omenOf(c) === 'weal' && resource(c, 'cosmic-omen') > 0 && autoOn(c, 'cosmic-omen') && canReactNow(c) && distanceFeet(ctx.enc, c, roller) <= 30 && sees(ctx.enc, c, roller) &&
          wants(ctx, c, 'cosmic-omen', { when: 'failed', target: roller, ...(test ? { test } : {}), left: resource(c, 'cosmic-omen') }),
      )
    : undefined;
  if (seer) {
    seer.reactionUsed = true;
    seer.resources!['cosmic-omen']! -= 1;
    ctx.events.push({ type: 'feature', combatantId: seer.id, feature: 'cosmic-omen', targets: [roller.id] });
    return { label: 'Cosmic Omen', value: ctx.rng.die(6) };
  }
  return undefined;
}

/** The d20 Test that just failed, as the one who can still turn it is told of it. An attack leaves out what it had to beat. */
const missed = ({ roll, ability, skill, source, target }: RollAsked, { total }: D20Detail, dc?: number): NonNullable<ReactionAsked['test']> => ({
  roll,
  ...(ability ? { ability } : {}),
  ...(skill ? { skill } : {}),
  source,
  ...(target ? { target } : {}),
  total,
  ...(dc !== undefined ? { dc } : {}),
});

const withDie = (roll: D20Detail, die: { label: string; value: number }): D20Detail => ({ ...roll, extra: [...roll.extra, die], total: roll.total + die.value });

/** A creature able to take a Reaction. */
/** A feature the engine uses for the character, unless its setting says no. */
export const autoOn = (c: Combatant, id: AutoReaction): boolean => c.settings?.reactions?.[id] !== false;

/** What a player is told of the moment they are asked about, with the creatures themselves in place of their names. */
export interface Moment extends Omit<ReactionAsked, 'id' | 'by' | 'target'> {
  by?: Combatant | undefined;
  target?: Combatant | undefined;
}

/** Whether the character's player is there to be asked, and wants to be. */
export const isAsked = (ctx: Ctx, c: Combatant, id: AskedReaction): boolean => playerRolls(ctx, c) && asksFirst(c.settings, id);

/**
 * The last word before the engine uses something for a character: its player's,
 * where they want to be asked, or a Game Master's for an enemy they play. Everything else has to hold already, so that
 * nobody is asked about what could not be done.
 */
export function wants(ctx: Ctx, c: Combatant, id: AskedReaction | 'monster', { by, target, ...moment }: Moment): boolean {
  if (playerRolls(ctx, c) ? id !== 'monster' && !asksFirst(c.settings, id) : !(c.kind === 'monster' && ctx.decisions?.plays?.(c.id))) return true;
  return askToReact(ctx.decisions, c.id, { id, ...moment, ...(by ? { by: by.name } : {}), ...(target ? { target: target.name } : {}) });
}

/** True the first time a once-per-turn feature is asked for on this turn, and marks it used. */
export function oncePerTurn(c: Combatant, id: string): boolean {
  if (c.turn.once.includes(id)) return false;
  c.turn.once.push(id);
  return true;
}

/** True the first time something a creature can do once until its next turn starts is asked for since that turn, and marks it used. */
export function oncePerRound(c: Combatant, id: string): boolean {
  if (c.sinceTurn?.includes(id)) return false;
  (c.sinceTurn ??= []).push(id);
  return true;
}

export const canReactNow = (c: Combatant): boolean => !c.reactionUsed && !isIncapacitated(c) && !effect(c, 'no-reactions') && !effect(c, 'time-stopped') && !effect(c, 'slow') && !effect(c, 'confused');

/** The item has the charges, or the use of the day, that the power takes. */
export const powerPaid = (c: Combatant, power: GearPower): boolean => !power.pool || resource(c, power.pool) >= power.cost;

/**
 * Takes charges, or a use of the day, from a magic item. Use Magic Device: a
 * Thief rolls a d6 whenever charges go, and on a 6 the item keeps them.
 */
export function spendCharges(ctx: Ctx, c: Combatant, pool: string, cost: number): void {
  if (cost > 0 && isGearCharge(pool) && hasFeature(c, 'use-magic-device') && ctx.rng.die(6) === 6) {
    ctx.events.push({ type: 'feature', combatantId: c.id, feature: 'use-magic-device', targets: [] });
    return;
  }
  (c.resources ??= {})[pool] = resource(c, pool) - cost;
}

/** Takes what one use of the power costs from the item. */
export function payPower(ctx: Ctx, c: Combatant, power: GearPower): void {
  if (power.pool) spendCharges(ctx, c, power.pool, power.cost);
}

/**
 * A Reaction one of the creature's magic items takes by itself at this
 * moment: paid for, and said. Undefined when it has none it can take now.
 */
export function gearReaction(ctx: Ctx, c: Combatant, when: NonNullable<GearPower['when']>): GearPower | undefined {
  if (c.form || !canReactNow(c)) return undefined;
  const power = c.sheet?.gearPowers?.find((entry) => entry.time === 'reaction' && entry.when === when && powerPaid(c, entry));
  if (!power) return undefined;
  c.reactionUsed = true;
  payPower(ctx, c, power);
  ctx.events.push({ type: 'feature', combatantId: c.id, feature: power.title, targets: [] });
  return power;
}

function detail(
  roll: D20Roll,
  modifier: number,
  extra: D20Detail['extra'],
  advantage: string[],
  disadvantage: string[],
): D20Detail {
  return {
    mode: roll.mode,
    rolls: roll.rolls,
    natural: roll.natural,
    modifier,
    extra,
    total: roll.natural + modifier + extra.reduce((total, entry) => total + entry.value, 0),
    advantage,
    disadvantage,
  };
}

/* ------------------------------ conditions and effects ------------------------------ */

/** An aura a Paladin with this feature spreads over itself and its allies within 10 feet. */
/** How far a Paladin's auras reach: 10 feet, and 30 with Aura Expansion. */
export const auraFeet = (paladin: Combatant): number => (hasFeature(paladin, 'aura-expansion') ? 30 : 10);

function inAura(enc: Encounter, c: Combatant, feature: FeatureId): Combatant | undefined {
  return all(enc).find((paladin) => hasFeature(paladin, feature) && within(enc, paladin, c, auraFeet(paladin)) && !hostile(paladin, c) && !isIncapacitated(paladin));
}

/** Aura of Protection: what the Paladin's Charisma modifier (at least +1) adds to a saving throw of the Paladin and of its allies in the aura. */
const auraOfProtection = (enc: Encounter, c: Combatant): Named[] => {
  const paladin = inAura(enc, c, 'aura-of-protection');
  return paladin ? [{ label: 'Aura of Protection', value: Math.max(1, mod(paladin, 'cha')) }] : [];
};

/** The Paladin under one of the level 20 oath features in whose aura this enemy of it stands. */
export const inHostileAura = (enc: Encounter, c: Combatant, id: EffectId): Combatant | undefined =>
  all(enc).find((paladin) => effect(paladin, id) !== undefined && hostile(paladin, c) && !isIncapacitated(paladin) && within(enc, paladin, c, auraFeet(paladin)));

/** The Land Druid in whose Nature's Sanctuary the creature stands: its own, or an ally's. The Cube is 15 feet across, around the square it was set on. */
export function sanctuaryOf(enc: Encounter, c: Combatant): Combatant | undefined {
  return all(enc).find((druid) => {
    const at = effect(druid, 'natures-sanctuary')?.at;
    return at !== undefined && !druid.dead && !hostile(druid, c) && standsOn(c, blockAround(at));
  });
}

/** Bulwark of Force: the Half Cover holds while the Psi Warrior who raised it is not Incapacitated. */
const bulwarked = (enc: Encounter, c: Combatant): boolean =>
  c.effects.some((state) => state.id === 'bulwark-of-force' && enc.combatants[state.sourceId ?? ''] !== undefined && !isIncapacitated(enc.combatants[state.sourceId!]!));

/** Half Cover that magic gives where nothing stands in the way: Smite of Protection in a Paladin's aura, Nature's Sanctuary, Bulwark of Force. */
export const havened = (enc: Encounter, c: Combatant, cover: Cover): Cover =>
  cover === 'none' &&
  (sanctuaryOf(enc, c) !== undefined || bulwarked(enc, c) || all(enc).some((paladin) => effect(paladin, 'smite-of-protection') !== undefined && !hostile(paladin, c) && !isIncapacitated(paladin) && within(enc, paladin, c, auraFeet(paladin))))
    ? 'half'
    : cover;

/** Holy Aura: the kinds of creature its light blinds when they strike someone in it. */
const HOLY_BLINDS: readonly string[] = ['fiend', 'undead'];

/** The spells that lay an aura around their caster, for it and for its allies, and how far each reaches. */
const SPELL_AURAS = { 'aura-of-life': 30, 'aura-of-purity': 30, 'aura-of-vitality': 30, 'circle-of-power': 30, 'holy-aura': 30 } as const satisfies Partial<Record<EffectId, number>>;
export type SpellAura = keyof typeof SPELL_AURAS;

/** The caster in whose aura of this spell the creature stands: itself, or an ally that is up. */
export function inSpellAura(enc: Encounter, c: Combatant, id: SpellAura): Combatant | undefined {
  return all(enc).find((caster) => effect(caster, id) !== undefined && isActive(caster) && !hostile(caster, c) && within(enc, caster, c, SPELL_AURAS[id]));
}

/** Aura of Vitality: 2d6 Hit Points for the creature in the aura that needs them most, when the spell is cast and as each of its caster's turns starts. */
export function vitalize(ctx: Ctx, caster: Combatant): void {
  const hurt = all(ctx.enc)
    .filter((c) => !c.dead && c.hp < c.hpMax && present(c) && inSpellAura(ctx.enc, c, 'aura-of-vitality') === caster)
    .sort((a, b) => a.hp / a.hpMax - b.hp / b.hpMax)[0];
  if (hurt) heal(ctx, hurt, rollHealing(ctx, hurt, '2d6', 'Aura of Vitality', hasFeat(caster, 'healer')), { source: 'Aura of Vitality', sourceId: caster.id });
}

/** The conditions an Aura of Purity helps its own to hold off. */
const PURIFIED: readonly ConditionId[] = ['blinded', 'charmed', 'deafened', 'frightened', 'paralyzed', 'poisoned', 'stunned'];

/** Features and spells that make a creature immune to a condition for now. */
function shrugsOff(ctx: Ctx, target: Combatant, id: ConditionId): boolean {
  if ((id === 'paralyzed' || id === 'restrained') && freeMoving(target)) return true;
  // Calm Emotions: neither holds while the spell lasts.
  if ((id === 'charmed' || id === 'frightened') && effect(target, 'calm-emotions')) return true;
  if (id === 'charmed') return (raging(target) && hasFeature(target, 'mindless-rage')) || inAura(ctx.enc, target, 'aura-of-devotion') !== undefined;
  if (id === 'frightened') {
    return (
      (raging(target) && hasFeature(target, 'mindless-rage')) ||
      effect(target, 'heroism') !== undefined ||
      inAura(ctx.enc, target, 'aura-of-courage') !== undefined
    );
  }
  return false;
}

/**
 * Runs what a spell does while the fight knows which spell is being cast: saves
 * against it are saves against magic, and what it leaves on creatures remembers
 * it. A spell that was being cast already goes on afterwards (a Reaction spell
 * in the middle of another).
 */
export function whileCasting(ctx: Ctx, cast: NonNullable<Ctx['casting']>, run: () => void): void {
  const outer = ctx.casting;
  ctx.casting = cast;
  try {
    run();
  } finally {
    if (outer) ctx.casting = outer;
    else delete ctx.casting;
  }
}

/** What the spell being cast leaves on a creature remembers the spell and its level: its caster's doing, or named after the spell. */
function remember(ctx: Ctx, state: ConditionState | EffectState): void {
  // Each state counts its own time down: an expiry written once and handed to two of them would be counted down twice a turn.
  if (state.until) state.until = { ...state.until };
  const cast = ctx.casting;
  if (!cast || state.origin) return;
  if (state.sourceId === cast.by || ('source' in state && state.source === cast.spell)) state.origin = { spell: cast.spell, level: cast.level };
}

/** The forms, auras and shields that last until whoever put them up is Incapacitated. */
const ENDED_BY_INCAPACITY: readonly EffectId[] = ['starry-form', 'wrath-of-the-sea', 'elemental-attunement', 'bulwark-of-force'];

/** Something that would have worked on the creature does nothing to it: said once for each source, so that nobody waits for it. */
export function unmoved(ctx: Ctx, target: Combatant, by: ConditionId | 'healing', source: string): void {
  if (!ctx.events.some((event) => event.type === 'unaffected' && event.targetId === target.id && event.by === by && event.source === source)) ctx.events.push({ type: 'unaffected', targetId: target.id, by, source });
}

export function addCondition(ctx: Ctx, target: Combatant, state: ConditionState): boolean {
  if (target.dead) return false;
  if (target.conditionImmunities.includes(state.id) || modsOf(target)?.conditionImmunities?.includes(state.id) || shrugsOff(ctx, target, state.id)) {
    unmoved(ctx, target, state.id, state.source);
    return false;
  }
  // Two blows do not knock a creature down twice: it lies there already, and gets up once.
  if (state.id === 'prone' && has(target, 'prone')) return true;
  // What would knock a rider Prone throws it from the saddle, unless it keeps its seat.
  if (state.id === 'prone' && target.riding) {
    if (keepsSeat(ctx, target)) return false;
    unseat(ctx, target);
  }
  remember(ctx, state);
  const existing = target.conditions.findIndex((s) => s.id === state.id && s.source === state.source);
  if (existing >= 0) target.conditions[existing] = state;
  else target.conditions.push(state);
  ctx.events.push({ type: 'condition', targetId: target.id, condition: state.id, added: true, source: state.source });
  if (INCAPACITATING.includes(state.id)) {
    breakConcentration(ctx, target);
    // Rage and Wild Shape end early when the creature is Incapacitated. A Persistent Rage ends only with its Barbarian Unconscious.
    const persists = hasFeature(target, 'persistent-rage') && state.id !== 'unconscious';
    endOn(ctx, target, (e) => (e.id === 'rage' && !persists) || e.id === 'wild-shape' || ((e.id === 'gaseous-form' || e.id === 'rage-of-the-gods') && target.hp === 0) || e.id === 'natures-sanctuary' || e.id === 'unbreakable-majesty' || e.id === 'superior-defense' || e.id === 'cloak-of-shadows' || e.id === 'invoke-duplicity' || ENDED_BY_INCAPACITY.includes(e.id));
    // Turn Undead: what fled from the Cleric does no longer.
    for (const turned of all(ctx.enc)) removeConditions(ctx, turned, (s) => s.source === 'turn-undead' && s.sourceId === target.id);
    if (state.id === 'unconscious') {
      dropHeld(target);
      loseReadied(ctx, target);
    }
    // Whoever is Unconscious lies Prone.
    if (state.id === 'unconscious' && !has(target, 'prone')) addCondition(ctx, target, { id: 'prone', source: state.source });
  }
  if (state.id === 'prone') jolt(ctx, target);
  return true;
}

/* ------------------------------ mounts ------------------------------ */

/** The saving throw that keeps a rider in the saddle. */
const SEAT_DC = 10;
const keepsSeat = (ctx: Ctx, rider: Combatant): boolean => rollSave(ctx, rider, 'dex', SEAT_DC, { source: 'Mount' });

/** A rider comes out of the saddle, onto the free square nearest to its mount: of its own accord, or `thrown`, landing Prone. */
export function unseat(ctx: Ctx, rider: Combatant, thrown = false): void {
  const mount = alight(ctx.enc, rider);
  if (!mount) return;
  ctx.events.push({ type: 'dismount', combatantId: rider.id, mountId: mount.id, ...(rider.at ? { at: rider.at } : {}), ...(thrown ? { fell: true } : {}) });
  if (thrown) addCondition(ctx, rider, { id: 'prone', source: 'fall' });
}

/**
 * Whatever takes a creature out of the world parts a rider and its mount,
 * with no save: the one that stays is on the ground. What the creature
 * swallowed stays behind too, and one that was swallowed is no longer inside.
 */
export function unsaddle(ctx: Ctx, c: Combatant): void {
  unseat(ctx, c);
  const rider = riderOf(ctx.enc, c);
  if (rider) unseat(ctx, rider);
  disgorge(ctx, c);
  if (c.inside) spit(ctx, c, false);
}

/** What the conditions of a swallowed creature are named after. */
export const SWALLOWED = 'Swallow';

/** How this monster swallows, when its stat block has it. */
export const swallowOf = (c: Combatant): Swallow | undefined => (c.actions ?? []).flatMap((action) => action.effects ?? []).find((entry) => entry.swallow)?.swallow;

/** A swallowed creature comes out, onto the free square nearest to the one it was in: Prone, unless it leaves some other way. */
function spit(ctx: Ctx, c: Combatant, prone = true): void {
  const by = emerge(ctx.enc, c);
  if (!by) return;
  removeConditions(ctx, c, (s) => s.source === SWALLOWED);
  ctx.events.push({ type: 'disgorge', combatantId: by.id, targetId: c.id, ...(c.at ? { at: c.at } : {}) });
  if (prone && !c.dead) addCondition(ctx, c, { id: 'prone', source: 'fall' });
}

/** Everything the monster swallowed comes out of it: brought up, or out of its corpse. */
export function disgorge(ctx: Ctx, monster: Combatant): void {
  for (const c of swallowedBy(ctx.enc, monster)) spit(ctx, c);
  delete monster.gnawed;
}

/**
 * Something jolts a mount: it is knocked Prone, or moved against its will.
 * Its rider makes a DC 10 Dexterity save and on a failure falls off, landing
 * Prone within 5 feet. With `down` the mount is no more, and the rider is on
 * the ground either way.
 */
export function jolt(ctx: Ctx, mount: Combatant, down = false): void {
  const rider = riderOf(ctx.enc, mount);
  if (!rider) return;
  const kept = keepsSeat(ctx, rider);
  if (!kept || down) unseat(ctx, rider, !kept);
}

export function removeConditions(ctx: Ctx, target: Combatant, match: (state: ConditionState) => boolean): void {
  // A cure reaches what is not felt yet, too.
  if (target.dormant) target.dormant = target.dormant.filter(({ id, source }) => !match({ id, source }));
  // What held only while another condition did goes with it. What an Antimagic Field has set aside ends where it waits.
  const left = conditionsLeft(target.conditions, match);
  const waiting = conditionsLeft(target.muted?.conditions ?? [], match);
  const removed = [...target.conditions, ...(target.muted?.conditions ?? [])].filter((state) => !left.includes(state) && !waiting.includes(state));
  if (removed.length === 0) return;
  const held = effectiveSpeed(target) === 0;
  target.conditions = left;
  // Loose in the middle of its own turn, it has what its Speed leaves of the turn to walk.
  if (held && ctx.enc.mode === 'combat' && currentId(ctx.enc) === target.id) target.turn.movement = Math.max(target.turn.movement, effectiveSpeed(target) - (target.turn.walked ?? 0));
  if (target.muted) target.muted.conditions = waiting;
  for (const state of removed) {
    ctx.events.push({ type: 'condition', targetId: target.id, condition: state.id, added: false, source: state.source });
  }
  // A creature whose charm this was fights for nobody else from this moment on.
  if (target.swayed) freeThralls(ctx);
}

/** Effects the engine keeps for its own count: nobody is told when they come and go. */
const BOOKKEEPING: ReadonlySet<EffectId> = new Set(['beast-returns', 'darkness', 'conjure-animals', 'gust-of-wind', 'sanctuary-save', 'feather-fall', 'vitality-of-the-tree', 'tree-travel']);

export function addEffect(ctx: Ctx, target: Combatant, state: EffectState): void {
  remember(ctx, state);
  target.effects = target.effects.filter((e) => !(e.id === state.id && e.sourceId === state.sourceId));
  target.effects.push(state);
  if (!BOOKKEEPING.has(state.id)) ctx.events.push({ type: 'effect', targetId: target.id, effect: state.id, added: true });
}

export function removeEffects(ctx: Ctx, target: Combatant, match: (state: EffectState) => boolean): void {
  // What an Antimagic Field has set aside ends where it waits.
  const removed = [...target.effects, ...(target.muted?.effects ?? [])].filter(match);
  if (removed.length === 0) return;
  target.effects = target.effects.filter((state) => !match(state));
  if (target.muted) target.muted.effects = target.muted.effects.filter((state) => !match(state));
  for (const state of removed) {
    if (!BOOKKEEPING.has(state.id)) ctx.events.push({ type: 'effect', targetId: target.id, effect: state.id, added: false });
    if (FORM_EFFECTS.includes(state.id)) {
      const grew = target.form?.spell !== undefined;
      leaveForm(target);
      // Its own size again: where that no longer fits, the nearest room.
      if (grew) settle(ctx.enc, target);
    }
    // Back from the Ethereal Plane, or from wherever it was banished to, where there is room for it.
    if (state.id === 'ethereal' || state.id === 'banished') settle(ctx.enc, target);
    // Delayed Blast Fireball: the spell is over, however that came about, and the bead bursts.
    if (state.id === 'delayed-blast-fireball') blast(ctx, target, state);
    // Corona of Light, Holy Nimbus: the sunlight goes out with them.
    if (state.id === 'corona-of-light' || state.id === 'holy-nimbus') quench(ctx.enc, (light) => light.source === state.id && light.carriedBy === target.id);
    // Improved Duplicity: as the illusion ends, the Cleric or whoever stands within 5 feet of it and is hurt worst has the Cleric's level in Hit Points back.
    if (state.id === 'invoke-duplicity' && state.at && hasFeature(target, 'improved-duplicity')) {
      const near = all(ctx.enc).filter((other) => !hostile(target, other) && !other.dead && present(other) && (other.id === target.id || squareBeside(ctx.enc, other, state.at!)));
      const mended = near.sort((a, b) => a.hp / a.hpMax - b.hp / b.hpMax)[0];
      if (mended && mended.hp < mended.hpMax) heal(ctx, mended, levelAs(target, 'cleric'), { source: 'Improved Duplicity', sourceId: target.id });
    }
    // A Rage of the World Tree ends: the long step is there for the next one, and the life it lent is gone.
    if (state.id === 'rage' && (hasFeature(target, 'vitality-of-the-tree') || hasFeature(target, 'travel-along-the-tree'))) {
      removeEffects(ctx, target, (other) => other.id === 'tree-travel');
      for (const other of all(ctx.enc)) {
        if (!other.effects.some((lent) => lent.id === 'vitality-of-the-tree' && lent.sourceId === target.id)) continue;
        removeEffects(ctx, other, (lent) => lent.id === 'vitality-of-the-tree' && lent.sourceId === target.id);
        if (other.tempHp > 0) {
          other.tempHp = 0;
          ctx.events.push({ type: 'temp_hp', targetId: other.id, source: 'Vitality of the Tree', tempHp: 0 });
        }
      }
    }
    // Umbral Form lasts no longer than the Innate Sorcery it came with.
    if (state.id === 'innate-sorcery') removeEffects(ctx, target, (other) => other.id === 'umbral-form');
    // Cloak of Shadows: the Monk is in plain sight again.
    if (state.id === 'cloak-of-shadows' || state.id === 'merge-with-shadows') removeConditions(ctx, target, (s) => s.id === 'invisible' && s.source === state.id);
    // Reverse Gravity: what hung in the air comes down.
    if (state.id === 'reverse-gravity') fall(ctx, target, state.value ?? 0);
    // Potion of Giant Strength, drunk in this fight: the Strength it had is back.
    if (state.id === 'giant-strength' && state.choice) setStrength(target, Number(state.choice));
    // Enlarge/Reduce: the creature is the size it was again.
    if ((state.id === 'enlarged' || state.id === 'reduced') && state.choice) {
      target.size = state.choice as Size;
      settle(ctx.enc, target);
    }
    // When Haste ends, a wave of lethargy leaves the creature unable to act until the end of its next turn. A Potion of Speed spares it that.
    if (state.id === 'haste' && state.choice !== 'potion' && isActive(target)) {
      addCondition(ctx, target, { id: 'incapacitated', source: 'haste', until: { at: 'end', of: target.id, turns: midTurn(ctx.enc, target) ? 2 : 1 } });
    }
  }
}

/**
 * Sanctuary: whoever aims an attack roll or a damaging spell at the warded
 * creature makes a Wisdom saving throw first, once a turn. A failure loses
 * that attack or spell on it, and until the turn ends the creature has to aim
 * elsewhere (`mayHarm`); a success lets it aim at the warded creature for the
 * rest of the turn. True when the attack or the spell is lost on the target.
 * An area is aimed at nobody and never asks here.
 */
export function turnedAway(ctx: Ctx, actor: Combatant, target: Combatant): boolean {
  const ward = effect(target, 'sanctuary');
  if (!ward || !hostile(actor, target)) return false;
  const made = actor.effects.find((state) => state.id === 'sanctuary-save' && state.sourceId === target.id);
  if (made) return made.value === 0;
  let passed = false;
  // The save is against the ward's spell, whatever its maker is doing right now.
  whileCasting(ctx, { by: ward.sourceId ?? target.id, spell: 'sanctuary', level: ward.origin?.level ?? 1 }, () => {
    passed = rollSave(ctx, actor, 'wis', ward.dc ?? 10, { source: 'sanctuary' });
  });
  const turn = currentId(ctx.enc) ?? actor.id;
  actor.effects.push({ id: 'sanctuary-save', sourceId: target.id, value: passed ? 1 : 0, until: { at: 'end', of: turn, turns: 1 } });
  if (!passed) ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'sanctuary', targets: [actor.id] });
  return !passed;
}

/** Sanctuary ends when the creature it wards makes an attack roll, casts a spell or deals damage. */
export const leaveSanctuary = (ctx: Ctx, c: Combatant): void => removeEffects(ctx, c, (state) => state.id === 'sanctuary');

/** What makes a creature Invisible only until it attacks or casts a spell. The Psychic Veil holds until it deals damage or forces a save (`unveil`). */
const SHED: readonly string[] = ['hidden', 'invisibility', 'steps-of-the-fey'];

/** Psychic Veil: it falls as soon as its bearer deals damage to someone or forces a saving throw. */
export const unveil = (ctx: Ctx, c: Combatant): void => removeConditions(ctx, c, (s) => s.source === 'psychic-veil');

/**
 * Hiding and Invisibility end when the creature attacks or casts a spell.
 * `worn` are the conditions it had before that spell: what the spell itself
 * cloaked it with stays.
 */
export function reveal(ctx: Ctx, actor: Combatant, worn: readonly ConditionState[] = actor.conditions): void {
  const wasInvisibleBySpell = worn.find((s) => s.id === 'invisible' && s.source === 'invisibility' && actor.conditions.includes(s));
  removeConditions(ctx, actor, (s) => worn.includes(s) && s.id === 'invisible' && SHED.includes(s.source));
  const caster = wasInvisibleBySpell?.concentrationOf ? ctx.enc.combatants[wasInvisibleBySpell.concentrationOf] : undefined;
  if (caster?.concentration === 'invisibility') breakConcentration(ctx, caster);
}

export function startConcentration(ctx: Ctx, caster: Combatant, spell: string): void {
  breakConcentration(ctx, caster);
  caster.concentration = spell;
}

/** Takes down the walls that match. The list is replaced: `space.ts` knows a map by it. */
function lower(enc: Encounter, match: (barrier: Barrier) => boolean): void {
  if (!enc.barriers?.some(match)) return;
  const left = enc.barriers.filter((barrier) => !match(barrier));
  if (left.length > 0) enc.barriers = left;
  else delete enc.barriers;
}

/** Puts out the lights that match. The list is replaced, as the list of walls is. */
export function quench(enc: Encounter, match: (light: LightSource) => boolean): void {
  if (!enc.lights?.some(match)) return;
  const left = enc.lights.filter((light) => !match(light));
  if (left.length > 0) enc.lights = left;
  else delete enc.lights;
}

/** One spell undoes what another laid: the area or the light is gone, and whoever held the spell for nothing else lets go of it. */
function undone(ctx: Ctx, casterId: string | undefined, spell: string): void {
  const caster = casterId === undefined ? undefined : ctx.enc.combatants[casterId];
  if (caster?.concentration === spell && !holdsOn(ctx.enc, caster)) breakConcentration(ctx, caster);
}

/** Ends the lasting areas that match (Daylight over a Darkness). */
export function clearHazards(ctx: Ctx, match: (hazard: Hazard) => boolean): void {
  const gone = (ctx.enc.hazards ?? []).filter(match);
  if (gone.length === 0) return;
  ctx.enc.hazards = ctx.enc.hazards!.filter((hazard) => !gone.includes(hazard));
  for (const hazard of gone) undone(ctx, hazard.casterId, hazard.spell);
}

/** Ends the lights of spells that match (Darkness over a Light). */
export function clearLights(ctx: Ctx, match: (light: LightSource) => boolean): void {
  const gone = (ctx.enc.lights ?? []).filter((light) => light.casterId !== undefined && match(light));
  quench(ctx.enc, (light) => gone.includes(light));
  for (const light of gone) undone(ctx, light.casterId, light.source);
}

/** What the creature held back with the Ready action comes to nothing. Nothing of a spell it held was at work yet, so its Concentration ends with no more to do. */
export function loseReadied(ctx: Ctx, c: Combatant): void {
  const held = c.readied;
  if (!held) return;
  delete c.readied;
  if (held.spell !== undefined && c.concentration === held.spell) delete c.concentration;
  ctx.events.push({ type: 'ready', combatantId: c.id, stage: 'lost', when: held.when, name: held.name, ...(held.spell !== undefined ? { spell: held.spell, level: held.level ?? 0 } : {}) });
}

/** Ends the spell a creature concentrates on, with everything that hung on it. `willing`: it let go of the spell itself. */
export function breakConcentration(ctx: Ctx, caster: Combatant, willing = false): void {
  if (!caster.concentration) return;
  const spell = caster.concentration;
  delete caster.concentration;
  // A spell held back with the Ready action is lost with the Concentration that holds it.
  if (caster.readied?.spell !== undefined) loseReadied(ctx, caster);
  if (ctx.enc.hazards) ctx.enc.hazards = ctx.enc.hazards.filter((hazard) => !(hazard.casterId === caster.id && hazard.spell === spell));
  lower(ctx.enc, (barrier) => barrier.casterId === caster.id && barrier.spell === spell);
  quench(ctx.enc, (light) => light.casterId === caster.id && light.source === spell);
  for (const other of all(ctx.enc)) {
    removeConditions(ctx, other, (s) => s.concentrationOf === caster.id);
    removeEffects(ctx, other, (e) => e.concentrationOf === caster.id);
  }
  ctx.events.push({ type: 'concentration', combatantId: caster.id, spell, kept: false, ...(willing ? { dropped: true as const } : {}) });
  for (const called of all(ctx.enc)) if (called.summoned?.concentrationOf === caster.id) dismiss(ctx, called);
}

/** How far the burst of a Delayed Blast Fireball reaches from its bead. */
const BLAST: AreaShape = { kind: 'sphere', feet: 20 };

/**
 * The bead of a Delayed Blast Fireball bursts: every creature within 20 feet
 * of its square saves for half of the dice it has gathered. The table is told
 * with a spell event marked `burst`, which carries the squares.
 */
function blast(ctx: Ctx, caster: Combatant, bead: EffectState): void {
  if (!bead.at || !ctx.enc.board || !caster.at) return;
  const cells = areaCells(ctx.enc, caster, BLAST, { at: bead.at });
  const caught = standingOn(ctx.enc, cells).filter(present);
  const name = 'Delayed Blast Fireball';
  ctx.events.push({ type: 'spell', casterId: caster.id, spell: bead.id, name, slotLevel: 0, targets: caught.map((c) => c.id), area: cells, narrative: false, burst: true });
  whileCasting(ctx, { by: caster.id, spell: bead.id, level: bead.origin?.level ?? 7 }, () => {
    const part = rollDamage(ctx, { dice: `${bead.value ?? 12}d6`, type: 'fire', label: name });
    burst(ctx, caster, caught, [part], { name, source: bead.id, ability: 'dex', dc: bead.dc ?? spellSaveDc(caster), onSuccess: 'half', at: bead.at! });
  });
}

/**
 * Sends a creature to another plane for good (Divine Word, the violet ray of
 * Prismatic Spray): it is out of this fight like one that was called and sent
 * back. A character is only away until the fight is over: how it comes back
 * is the story's to tell.
 */
export function exile(ctx: Ctx, target: Combatant, source: string): void {
  if (!target.sheet) return dismiss(ctx, target);
  unsaddle(ctx, target);
  addCondition(ctx, target, { id: 'incapacitated', source });
  addEffect(ctx, target, { id: 'banished' });
}

/**
 * A called creature leaves the fight: it dropped to 0 Hit Points, or what
 * held it there ended. The one way out for whatever `join` brought in. `by`:
 * the hand that took it out, where that is not the rules' own doing.
 */
export function dismiss(ctx: Ctx, c: Combatant, by?: string): void {
  if (c.gone) return;
  c.gone = true;
  if (!c.dead) {
    c.hp = 0;
    c.dead = true;
    breakConcentration(ctx, c);
    strainBonds(ctx);
    ctx.events.push({ type: 'vanish', combatantId: c.id, ...(by !== undefined ? { by } : {}) });
    unsaddle(ctx, c);
  }
  // A companion that is gone is gone from its master's record too, until a spell calls it again.
  // A Primal Companion stays in it, dead: a Long Rest brings the beast back.
  const master = ctx.enc.combatants[c.masterId ?? ''];
  if (c.companion && master?.companions) {
    master.companions = master.companions.flatMap((kept) => (kept.kind !== c.companion || kept.nth !== c.nth ? [kept] : kept.kind === 'primal' ? [{ ...kept, hp: 0 }] : []));
  }
  // With the last creature it called gone, the spell is over for the one who concentrates on it.
  const caster = ctx.enc.combatants[c.summoned?.concentrationOf ?? ''];
  if (caster?.concentration !== undefined && caster.concentration === c.summoned?.origin?.spell && !holdsOn(ctx.enc, caster)) breakConcentration(ctx, caster);
}

/** Counts down everything that ends at this turn boundary and removes what has run out. */
export function tickExpiries(ctx: Ctx, at: Expiry['at'], of: string): void {
  const due = (until: Expiry | undefined): boolean => {
    if (!until || until.at !== at || until.of !== of) return false;
    until.turns -= 1;
    return until.turns <= 0;
  };
  const over = (ctx.enc.hazards ?? []).filter((hazard) => due(hazard.until));
  if (over.length > 0) {
    ctx.enc.hazards = ctx.enc.hazards!.filter((hazard) => !over.includes(hazard));
    // A Prismatic Wall takes what it hid and its light with it.
    for (const hazard of over) if (hazard.layers !== undefined) fallWall(ctx, hazard);
  }
  for (const c of all(ctx.enc)) {
    // The time of what waits in an Antimagic Field runs on.
    const endingConditions = [...c.conditions, ...(c.muted?.conditions ?? [])].filter((s) => due(s.until));
    if (endingConditions.length > 0) removeConditions(ctx, c, (s) => endingConditions.includes(s));
    const endingEffects = [...c.effects, ...(c.muted?.effects ?? [])].filter((e) => due(e.until));
    if (endingEffects.length === 0) continue;
    removeEffects(ctx, c, (e) => endingEffects.includes(e));
    for (const ended of endingEffects) {
      // Acid Arrow: the acid burns once more at the end of the target's next turn.
      if ((ended.id === 'acid-arrow' || ended.id === 'vitriolic-sphere') && !c.dead) {
        const label = ended.id === 'acid-arrow' ? 'Acid Arrow' : 'Vitriolic Sphere';
        const part = rollDamage(ctx, { dice: `${ended.value ?? 2}d4`, type: 'acid', label });
        applyDamage(ctx, c, [part], { source: label, ...(ended.sourceId ? { sourceId: ended.sourceId } : {}) });
      }
    }
  }
}

/* ------------------------------ saving throws ------------------------------ */

const AUTO_FAIL: readonly ConditionId[] = ['paralyzed', 'petrified', 'stunned', 'unconscious'];

export interface SaveOptions {
  /** What the save is against, for the log. */
  source: string;
  /** Conditions the effect would impose; species traits can give Advantage against them. */
  against?: readonly ConditionId[];
  /** A reason the effect itself gives Advantage on the save. */
  advantage?: string;
  /** A reason the effect itself gives Disadvantage on the save. */
  disadvantage?: string;
  /** The creature the effect starts from or is aimed by: cover from it helps a Dexterity save. A spell being cast says by itself where it starts. */
  from?: string;
  /** The point on the battle map an area starts from, for one that does not start from its creature. */
  at?: Cell;
}

/** Cover as the log and the roll screen name it. */
export const COVER_NAMES: Record<Cover, string> = { none: '', half: 'Half Cover', 'three-quarters': 'Three-Quarters Cover', total: 'Total Cover' };

/** What cover adds to a roll or to the Armor Class, as a labelled bonus; nothing without cover. */
const sheltered = (cover: Cover): Array<{ label: string; value: number }> => (COVER_BONUS[cover] > 0 ? [{ label: COVER_NAMES[cover], value: COVER_BONUS[cover] }] : []);

/** Countercharm: a Bard within 30 feet lets a save against being Charmed or Frightened be rolled again. */
function countercharm(ctx: Ctx, target: Combatant, against: readonly ConditionId[] | undefined): boolean {
  if (!against?.some((id) => id === 'charmed' || id === 'frightened')) return false;
  const bard = all(ctx.enc).find((c) => hasFeature(c, 'countercharm') && within(ctx.enc, c, target, 30) && !hostile(c, target) && canReactNow(c));
  if (!bard) return false;
  bard.reactionUsed = true;
  ctx.events.push({ type: 'feature', combatantId: bard.id, feature: 'countercharm', targets: [target.id] });
  return true;
}

/** Creature types Holy Nimbus wards its Paladin against. */
const HOLY_FOES: readonly string[] = ['fiend', 'undead'];
/** The Channel Divinity options of a Paladin that ask for a save. */
const CHANNELED: readonly string[] = ['natures-wrath', 'abjure-foes'];
/** Corona of Light: how far its Bright Light reaches, and the Dim Light beyond. */
export const CORONA_LIGHT = { bright: 60, dim: 30 } as const;
const SUNLIT: readonly DamageType[] = ['fire', 'radiant'];

function coronaOn(ctx: Ctx, target: Combatant, source: string): boolean {
  const caster = ctx.casting ? ctx.enc.combatants[ctx.casting.by] : undefined;
  const burns = source === 'radiance-of-the-dawn' || (caster !== undefined && SUNLIT.includes(caster.spellDice?.[ctx.casting!.spell]?.damage?.type ?? 'force'));
  return burns && all(ctx.enc).some((cleric) => effect(cleric, 'corona-of-light') !== undefined && hostile(cleric, target) && within(ctx.enc, cleric, target, CORONA_LIGHT.bright));
}

/** The conditions whose saves Beguiling Twist is about. */
const TWISTED: readonly ConditionId[] = ['charmed', 'frightened'];

/**
 * Beguiling Twist: a Fey Wanderer who saw a creature within 120 feet shake off
 * a charm or a fright turns it on someone else with its Reaction. The engine
 * picks the enemy whose Wisdom save is weakest, and frightens it when it can
 * be frightened, charms it otherwise.
 */
export function settleTwists(ctx: Ctx): void {
  const queue = ctx.twists ?? [];
  delete ctx.twists;
  for (const id of queue) {
    const saver = ctx.enc.combatants[id];
    if (!saver || ctx.enc.mode !== 'combat') continue;
    const ranger = all(ctx.enc).find(
      (c) => hasFeature(c, 'beguiling-twist') && autoOn(c, 'beguiling-twist') && canReactNow(c) && isActive(c) && present(c) && (c.id === saver.id || (within(ctx.enc, c, saver, 120) && sees(ctx.enc, c, saver))),
    );
    if (!ranger) continue;
    const dc = spellSaveDc(ranger, 'ranger');
    const open = (c: Combatant, state: ConditionId): boolean => !c.conditionImmunities.includes(state) && !has(c, state);
    const victim = all(ctx.enc)
      .filter((c) => c.id !== saver.id && hostile(ranger, c) && isActive(c) && present(c) && within(ctx.enc, ranger, c, 120) && sees(ctx.enc, ranger, c) && TWISTED.some((state) => open(c, state)))
      .sort((a, b) => a.saveBonuses.wis - b.saveBonuses.wis || a.id.localeCompare(b.id))[0];
    if (!victim) continue;
    ranger.reactionUsed = true;
    ctx.events.push({ type: 'feature', combatantId: ranger.id, feature: 'beguiling-twist', targets: [victim.id] });
    const state: ConditionId = open(victim, 'frightened') ? 'frightened' : 'charmed';
    if (!rollSave(ctx, victim, 'wis', dc, { source: 'beguiling-twist', against: [state], from: ranger.id })) {
      addCondition(ctx, victim, { id: state, source: 'beguiling-twist', sourceId: ranger.id, save: { ability: 'wis', dc }, until: forOneMinute(ranger) });
    }
  }
}

/** Abilities whose failed saves Guarded Mind can turn. */
const MIND_SAVES: readonly Ability[] = ['int', 'wis', 'cha'];

export function rollSave(ctx: Ctx, target: Combatant, ability: Ability, dc: number, options: SaveOptions): boolean {
  // Forcing an enemy to make a saving throw (Grapple, Shove, Topple) keeps a Rage going, as an attack does. The save that keeps up Concentration is nobody's doing.
  const forcing = ctx.enc.mode === 'combat' && options.source !== 'concentration' ? ctx.enc.combatants[currentId(ctx.enc) ?? ''] : undefined;
  if (forcing && hostile(forcing, target)) stoke(ctx, forcing);
  let success = save(ctx, target, ability, dc, options);
  // Mind Sliver weighs on one saving throw only, and so does a Staggering Blow, which goes on keeping Opportunity Attacks away.
  removeEffects(ctx, target, (e) => e.id === 'mind-sliver');
  const reeling = effect(target, 'reeling');
  if (reeling) reeling.value = 0;
  const forced = ctx.failing?.source === options.source && ctx.failing.ids.includes(target.id);
  // Living Legend: a Reaction rolls a failed save again, and the new roll stands.
  if (!success && !forced && effect(target, 'living-legend') && canReactNow(target)) {
    target.reactionUsed = true;
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'living-legend', targets: [] });
    success = save(ctx, target, ability, dc, options);
  }
  // Mage Slayer, Guarded Mind: once per rest, a failed Intelligence, Wisdom or Charisma save succeeds instead.
  if (!success && MIND_SAVES.includes(ability) && hasFeat(target, 'mage-slayer') && resource(target, 'guarded-mind') > 0 && autoOn(target, 'guarded-mind') && !(ctx.failing?.source === options.source && ctx.failing.ids.includes(target.id)) && wants(ctx, target, 'guarded-mind', { when: 'failed', target })) {
    target.resources!['guarded-mind']! -= 1;
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'guarded-mind', targets: [] });
    ctx.events.push({ type: 'save', combatantId: target.id, ability, dc, success: true, automatic: true, source: options.source });
    success = true;
  }
  // A Ring of Evasion: a Reaction and a charge make a failed Dexterity save a success.
  if (!success && ability === 'dex' && gearReaction(ctx, target, 'dex-save-failed')) {
    ctx.events.push({ type: 'save', combatantId: target.id, ability, dc, success: true, automatic: true, source: options.source });
    success = true;
  }
  // Legendary Resistance: a failed save succeeds instead, a few times a day.
  if (!success && options.source !== 'concentration' && !pointless(ctx, target) && legendaryResistance(ctx, target)) {
    ctx.events.push({ type: 'save', combatantId: target.id, ability, dc, success: true, automatic: true, source: options.source });
    success = true;
  }
  ctx.lastSave = { id: target.id, ability, success };
  // Beguiling Twist: a save made against being Charmed or Frightened is something a Fey Wanderer can answer, once what is going on is done.
  if (success && options.source !== 'beguiling-twist' && options.against?.some((id) => TWISTED.includes(id)) && all(ctx.enc).some((c) => hasFeature(c, 'beguiling-twist'))) {
    (ctx.twists ??= []).push(target.id);
  }
  return success;
}

/** A Rage goes on to the end of the Barbarian's next turn. */
function stoke(ctx: Ctx, c: Combatant): void {
  const rage = effect(c, 'rage');
  if (rage?.until) rage.until = untilEndOfNextTurn(ctx, c);
}

/** Spells whose failed save means damage of one type and nothing else. */
const PLAIN_DAMAGE: ReadonlySet<string> = new Set([
  'acid-splash', 'blight', 'burning-hands', 'call-lightning', 'chain-lightning', 'circle-of-death', 'cloudkill', 'cone-of-cold', 'delayed-blast-fireball', 'finger-of-death', 'fire-storm', 'fireball',
  'incendiary-cloud', 'inflict-wounds', 'insect-plague', 'lightning-bolt', 'sacred-flame', 'toll-the-dead', 'wall-of-fire',
]);

/** A failed save that costs the creature nothing, since it is immune to all the spell does. */
function pointless(ctx: Ctx, target: Combatant): boolean {
  const cast = ctx.casting;
  const type = cast && PLAIN_DAMAGE.has(cast.spell) ? ctx.enc.combatants[cast.by]?.spellDice?.[cast.spell]?.damage?.type : undefined;
  return type !== undefined && target.immunities.includes(type) && !cast!.transmuted;
}

/** Spends a use of Legendary Resistance; false when the creature has none left. */
export function legendaryResistance(ctx: Ctx, target: Combatant): boolean {
  if (resource(target, 'legendary-resistance') <= 0) return false;
  target.resources!['legendary-resistance']! -= 1;
  ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'Legendary Resistance', targets: [] });
  return true;
}

function save(ctx: Ctx, target: Combatant, ability: Ability, dc: number, options: SaveOptions): boolean {
  if (ctx.spared?.source === options.source && ctx.spared.ids.includes(target.id)) {
    ctx.events.push({ type: 'save', combatantId: target.id, ability, dc, success: true, automatic: true, source: options.source });
    return true;
  }
  if ((ctx.failing?.source === options.source && ctx.failing.ids.includes(target.id)) || ((ability === 'str' || ability === 'dex') && target.conditions.some((s) => AUTO_FAIL.includes(s.id)))) {
    ctx.events.push({ type: 'save', combatantId: target.id, ability, dc, success: false, automatic: true, source: options.source });
    return false;
  }
  const kind: D20Kind = { on: 'save', ability, magic: ctx.casting !== undefined && options.source !== 'concentration', ...(options.against ? { against: options.against } : {}), ...(options.source === 'concentration' ? { focus: true } : {}) };
  const { advantage, disadvantage } = edgesFor(modsOf(target), kind);
  if (ability === 'dex' && effect(target, 'dodge') && !isIncapacitated(target) && effectiveSpeed(target) > 0) {
    advantage.push('Dodge');
  }
  if (sunstruck(ctx.enc, target) === 'Sunlight Weakness') disadvantage.push('Sunlight Weakness');
  if (ability === 'dex' && effect(target, 'haste')) advantage.push('Haste');
  if (ability === 'dex' && hasFeature(target, 'danger-sense') && !isIncapacitated(target)) advantage.push('Danger Sense');
  if (ability === 'str' && raging(target)) advantage.push('Rage');
  if (options.advantage) advantage.push(options.advantage);
  if (ability === 'wis' && effect(target, 'beacon-of-hope')) advantage.push('Beacon of Hope');
  if (effect(target, 'zealous-presence')) advantage.push('Zealous Presence');
  if (target.passives?.magicResistance && ctx.casting && options.source !== 'concentration') advantage.push('Magic Resistance');
  if (hasFeature(target, 'spell-resistance') && ctx.casting && options.source !== 'concentration') advantage.push('Spell Resistance');
  if (kind.magic && inSpellAura(ctx.enc, target, 'circle-of-power')) advantage.push('Circle of Power');
  if (inSpellAura(ctx.enc, target, 'holy-aura')) advantage.push('Holy Aura');
  if (options.against?.some((id) => PURIFIED.includes(id)) && inSpellAura(ctx.enc, target, 'aura-of-purity')) advantage.push('Aura of Purity');
  // The creature that forces the save: the one named, the caster, or whoever acts now.
  const forcer = ctx.enc.combatants[options.from ?? ctx.casting?.by ?? currentId(ctx.enc) ?? ''];
  // Holy Nimbus, Holy Ward: Advantage on the saves a Fiend or an Undead forces.
  if (effect(target, 'holy-nimbus') && forcer && forcer.id !== target.id && HOLY_FOES.includes(forcer.creatureType ?? '')) advantage.push('Holy Nimbus');
  // Elder Champion, Diminish Defiance: the Paladin's enemies in its aura, against its spells and its Channel Divinity.
  if (forcer && effect(forcer, 'elder-champion') && hostile(forcer, target) && (ctx.casting?.by === forcer.id || CHANNELED.includes(options.source)) && within(ctx.enc, forcer, target, auraFeet(forcer))) disadvantage.push('Elder Champion');
  // Corona of Light: a Light Cleric's enemies in its sunlight, against its Radiance of the Dawn and any spell that deals Fire or Radiant damage.
  if (coronaOn(ctx, target, options.source)) disadvantage.push('Corona of Light');
  if (target.passives?.bloodiedFrenzy && bloodied(target)) advantage.push('Bloodied Frenzy');
  // A beast of ill omen at the creature's side spoils its saves against its Sorcerer's spells.
  if (ctx.casting && target.effects.some((e) => e.id === 'ill-omen' && e.sourceId === ctx.casting!.by)) disadvantage.push('Beasts of Ill Omen');
  // Tides of Chaos, Lucky: Advantage on the one d20 the creature rolls next.
  advantage.push(...nextRollEdges(target));
  spendNextRollEdges(ctx, target);
  if (options.disadvantage) disadvantage.push(options.disadvantage);
  if (target.conditions.some((state) => state.hinders === ability)) disadvantage.push('Contagion');
  if (options.source === 'concentration' && hasFeat(target, 'war-caster')) advantage.push('War Caster');
  if (target.sheet?.abilitySaveAdvantage.includes(ability)) advantage.push('Gnomish Cunning');
  if (options.against?.some((id) => target.sheet?.conditionSaveAdvantage.includes(id))) advantage.push(hasFeature(target, 'beguiling-twist') ? 'Beguiling Twist' : hasFeature(target, 'psychic-defenses') ? 'Psychic Defenses' : 'species trait');
  if (options.against?.includes('poisoned') && effect(target, 'antitoxin')) advantage.push('Antitoxin');
  if (options.source === 'concentration' && (hasInvocation(target, 'eldritch-mind') || effect(target, 'extended-spell'))) {
    advantage.push(effect(target, 'extended-spell') ? 'Extended Spell' : 'Eldritch Mind');
  }
  if (effect(target, 'reeling')?.value) disadvantage.push('Staggering Blow');
  if (ability === 'dex' && has(target, 'restrained')) disadvantage.push('Restrained');
  if (ability === 'dex' && effect(target, 'dancing')) disadvantage.push('Irresistible Dance');
  if (ability === 'str' && feeble(target)) disadvantage.push(feeble(target)!.name);
  if (ctx.casting && options.source !== 'concentration') {
    // Magical Ambush: the caster was hidden as it cast. Eldritch Strike: its weapon struck the creature a moment ago.
    if (ctx.casting.ambush) disadvantage.push('Magical Ambush');
    const struck = target.effects.find((e) => e.id === 'eldritch-strike' && e.sourceId === ctx.casting!.by);
    if (struck) {
      disadvantage.push('Eldritch Strike');
      removeEffects(ctx, target, (e) => e === struck);
    }
  }
  // Eldritch Hex: saves of the ability the Great Old One Warlock named are made with Disadvantage.
  if (target.effects.some((e) => e.id === 'hex' && e.choice === ability)) disadvantage.push('Eldritch Hex');
  const heightened = ctx.heightened;
  if (heightened && heightened.targetId === target.id && heightened.source === options.source && (heightened.paid ||= heightened.pay())) {
    disadvantage.push('Heightened Spell');
  }
  const mode = combineRollModes(advantage.length > 0, disadvantage.length > 0);
  const slowed = ability === 'dex' && effect(target, 'slow') ? -2 : 0;
  const flat = target.saveBonuses[ability] + slowed;
  // Cover from where the effect starts helps a Dexterity save as it helps the Armor Class.
  const origin = ctx.enc.combatants[options.from ?? ''];
  const cover = ability !== 'dex' ? 'none' : havened(ctx.enc, target, options.at ? coverFrom(ctx.enc, options.at, target) : origin ? coverOf(ctx.enc, origin, target) : (ctx.casting?.cover?.(target) ?? 'none'));
  const added = [...auraOfProtection(ctx.enc, target), ...sheltered(cover)];
  // The save is its player's to roll: everything it adds is on the table before the die is.
  const trained = target.sheet?.savingThrowProficiencies.includes(ability) ? target.proficiencyBonus : 0;
  const bonuses = rollBonuses(target, kind, [
    { label: ABILITY_NAMES[ability], value: mod(target, ability) },
    { label: 'Proficiency', value: trained },
    { label: 'Other', value: target.saveBonuses[ability] - mod(target, ability) - trained },
    { label: 'Slow', value: slowed },
    ...added,
  ]);
  const forcing = origin ?? ctx.enc.combatants[ctx.casting?.by ?? ''];
  const test: RollAsked = { ...testOf(target, { roll: 'save', ability, source: options.source }, bonuses, advantage, disadvantage), ...(forcing && forcing !== target ? { by: forcing.name } : {}) };
  playersRoll(ctx, target, test);
  // Starry Form, Dragon: a d20 of 9 or lower counts as a 10 on the saves that keep Concentration.
  const steady = options.source === 'concentration' && effect(target, 'starry-form')?.choice === 'dragon';
  const rolled = (roll: D20Roll): D20Roll => (steady && roll.natural < 10 ? { ...roll, natural: 10 } : roll);
  const attempt = (bonus: number): D20Detail =>
    mighty(target, ability, detail(rolled(d20(ctx, target, mode)), flat + bonus, [...extras(ctx, target, kind), ...added], advantage, disadvantage));
  const report = (result: D20Detail): boolean => {
    const success = result.total >= dc;
    ctx.events.push({ type: 'save', combatantId: target.id, ability, roll: result, dc, success, source: options.source });
    return success;
  };

  let last = attempt(0);
  if (report(last)) return true;
  // Dice added to the failed save come first, then rerolls: Heroic Inspiration, a Bard's Countercharm, the Fighter's Indomitable.
  /** What the player is told of the save before they are asked to spend something on it. */
  const fell = () => missed(test, last, dc);
  for (let die = luckyDie(ctx, target, dc - last.total, fell()); die; die = luckyDie(ctx, target, dc - last.total, fell())) {
    last = withDie(last, die);
    if (report(last)) return true;
    if (die.label !== 'Bardic Inspiration') break;
  }
  if (inspire(ctx, target, last, test) && report(attempt(0))) return true;
  if (countercharm(ctx, target, options.against)) {
    const again = detail(d20(ctx, target, combineRollModes(true, disadvantage.length > 0)), flat, [...extras(ctx, target, kind), ...added], [...advantage, 'Countercharm'], disadvantage);
    if (report(again)) return true;
  }
  // Fanatical Focus: once per Rage, a failed save is rolled again with the Rage Damage added.
  const rage = effect(target, 'rage');
  if (rage && !rage.value && hasFeature(target, 'fanatical-focus') && autoOn(target, 'fanatical-focus') && wants(ctx, target, 'fanatical-focus', { when: 'failed', target, test: fell() })) {
    rage.value = 1;
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'fanatical-focus', targets: [] });
    return report(attempt(target.sheet!.rageDamage));
  }
  if (hasFeature(target, 'indomitable') && resource(target, 'indomitable') > 0 && target.settings?.autoIndomitable !== false && wants(ctx, target, 'autoIndomitable', { when: 'failed', target, test: fell(), left: resource(target, 'indomitable') })) {
    target.resources!['indomitable']! -= 1;
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'indomitable', targets: [] });
    return report(attempt(levelAs(target, 'fighter')));
  }
  // Disciplined Survivor: 1 Focus Point rolls a failed save again, and the new roll stands.
  if (hasFeature(target, 'disciplined-survivor') && autoOn(target, 'disciplined-survivor') && resource(target, 'focus') > 0 && wants(ctx, target, 'disciplined-survivor', { when: 'failed', target, test: fell(), left: resource(target, 'focus') })) {
    target.resources!['focus']! -= 1;
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'disciplined-survivor', targets: [] });
    return report(attempt(0));
  }
  const lucky = strokeOfLuck(ctx, target, last, test, dc);
  return lucky ? report(lucky) : false;
}

/** What the log calls the damage of a cantrip that missed or was saved against. */
export const POTENT_CANTRIP = 'Potent Cantrip';

export interface BurstSpec {
  /** Name for the log, and the source the saves are against. */
  name: string;
  source: string;
  ability: Ability;
  dc: number;
  onSuccess: 'none' | 'half';
  /** Potent Cantrip: a successful save never brings the damage below half. */
  potent?: boolean;
  /** Features that added to the damage without dice of their own, for the log. */
  boosts?: readonly string[];
  /** Elemental Adept: Resistance to these damage types is ignored. */
  pierces?: readonly DamageType[];
  /** Conditions a failed save brings; species traits can give Advantage against them. */
  against?: readonly ConditionId[];
  /** The burst starts from the creature that makes it (a breath, a cone): cover from it helps a Dexterity save. */
  own?: boolean;
  /** The point on the battle map it starts from instead: cover is measured from there. */
  at?: Cell;
}

/** Damage rolled once for everyone caught: each creature saves on its own. Returns those that failed the save. */
export function burst(ctx: Ctx, by: Combatant, caught: readonly Combatant[], parts: readonly DamagePart[], spec: BurstSpec): Combatant[] {
  const failed: Combatant[] = [];
  for (const target of caught) {
    const saved = rollSave(ctx, target, spec.ability, spec.dc, { source: spec.source, ...(spec.against ? { against: spec.against } : {}), ...(spec.at ? { at: spec.at } : spec.own ? { from: by.id } : {}) });
    if (!saved) failed.push(target);
    const nimble = spec.onSuccess === 'half' && evades(target, spec.ability, { enc: ctx.enc, savers: caught });
    if (parts.length === 0 || (saved && (spec.onSuccess === 'none' || nimble || circled(ctx, target)) && !spec.potent)) continue;
    applyDamage(ctx, target, parts.map((part) => ({ ...part, rolls: [...part.rolls] })), {
      source: spec.name,
      sourceId: by.id,
      ...(saved || nimble ? { halved: true } : {}),
      // Potent Cantrip: the damage a successful save would have kept off.
      boosts: [...(spec.boosts ?? []), ...(spec.potent && saved && (spec.onSuccess === 'none' || nimble || circled(ctx, target)) ? [POTENT_CANTRIP] : [])],
      ...(spec.pierces?.length ? { pierces: spec.pierces } : {}),
    });
  }
  return failed;
}

/** Circle of Power: in the aura, a successful save against a spell or another magical effect that would halve its damage means none. */
export const circled = (ctx: Ctx, target: Combatant): boolean => ctx.casting !== undefined && inSpellAura(ctx.enc, target, 'circle-of-power') !== undefined;

/** Evasion: against a Dexterity save for half damage, a success means none and a failure means half. */
export function evades(target: Combatant, ability: Ability, among?: { enc: Encounter; savers: readonly Combatant[] }): boolean {
  if (ability !== 'dex') return false;
  if ((hasFeature(target, 'evasion') || hasFeature(target, 'leading-evasion') || target.passives?.evasion === true) && !isIncapacitated(target)) return true;
  // Leading Evasion: a dancing Bard within 5 feet that makes the same save shares it.
  return among?.savers.some((bard) => bard.id !== target.id && !hostile(bard, target) && hasFeature(bard, 'leading-evasion') && !isIncapacitated(bard) && within(among.enc, bard, target, 5)) ?? false;
}

/** An ability check made inside combat, such as Stealth for the Hide action. */
/** Marks on a creature that give the next attacker other than their source Advantage, and are spent by that attack. */
const OPENINGS: readonly EffectId[] = ['distracted', 'helped'];

/** The skills that get a creature out of a hold, which a friend's Help action makes easier. */
const ESCAPE_SKILLS: readonly string[] = ['athletics', 'acrobatics'];

/** A dying creature stops dying: no more Death Saving Throws until it is hurt again. */
export function steady(c: Combatant): void {
  c.stable = true;
  c.deathSaves = { successes: 0, failures: 0 };
}

/** Indomitable Might: a Strength check or saving throw that comes to less than the Barbarian's Strength score counts as that score. */
const mighty = (c: Combatant, ability: Ability, result: D20Detail): D20Detail =>
  ability === 'str' && hasFeature(c, 'indomitable-might') && result.total < c.abilities.str ? { ...result, total: c.abilities.str } : result;

/**
 * Stroke of Luck: once between rests, the d20 of a failed D20 Test becomes a
 * 20. Returns the roll as it then stands; nothing when the Rogue has no luck
 * left, keeps it, or a 20 would fall short of `dc` as well.
 */
function strokeOfLuck(ctx: Ctx, c: Combatant, failed: D20Detail, test: RollAsked, dc?: number): D20Detail | undefined {
  if (!hasFeature(c, 'stroke-of-luck') || resource(c, 'stroke-of-luck') < 1 || !autoOn(c, 'stroke-of-luck')) return undefined;
  // The die itself is turned: the log reads the 20, not what lay there before it.
  const turned = { ...failed, rolls: [20], natural: 20, total: failed.total + 20 - failed.natural };
  if (turned.total < (dc ?? 0) || !wants(ctx, c, 'stroke-of-luck', { when: 'failed', target: c, test: missed(test, failed, dc) })) return undefined;
  c.resources!['stroke-of-luck']! -= 1;
  ctx.events.push({ type: 'feature', combatantId: c.id, feature: 'stroke-of-luck', targets: [] });
  return turned;
}

/**
 * Tactical Mind: a use of Second Wind puts a d10 on an ability check that just
 * failed, and the use is spent only when the die turns it into a success.
 * Outside a fight `characterCheck` does the same from the character's record.
 */
function tacticalMind(ctx: Ctx, c: Combatant, failed: D20Detail, test: RollAsked, dc: number): D20Detail {
  const left = resource(c, 'second-wind');
  if (!hasFeature(c, 'tactical-mind') || left < 1 || dc - failed.total > 10 || c.settings?.autoTacticalMind === false) return failed;
  if (!wants(ctx, c, 'autoTacticalMind', { when: 'failed', target: c, test: missed(test, failed, dc), left })) return failed;
  const turned = withDie(failed, { label: 'Tactical Mind', value: ctx.rng.die(10) });
  if (turned.total >= dc) c.resources!['second-wind']! -= 1;
  return turned;
}

/** An ability check against a DC: whether it succeeded. */
export const rollCheck = (ctx: Ctx, roller: Combatant, check: CheckSpec): boolean => checkRoll(ctx, roller, check).success;

export interface CheckSpec {
  name: Skill | Ability;
  modifier: number;
  dc: number;
  reason: string;
  proficient?: boolean;
  advantage?: string;
  disadvantage?: string;
}

/** An ability check against a DC, with the total it came to for whoever keeps it (Hide). */
export function checkRoll(ctx: Ctx, roller: Combatant, check: CheckSpec): { success: boolean; total: number } {
  // A check with a skill, or with the bare ability (Dispel Magic).
  const skill = check.name in SKILL_ABILITY ? (check.name as Skill) : undefined;
  const kind: D20Kind = skill ? { on: 'check', ability: SKILL_ABILITY[skill], skill } : { on: 'check', ability: check.name as Ability };
  const edges = edgesFor(modsOf(roller), kind);
  const sun = sunstruck(ctx.enc, roller);
  const disadvantage = [...(has(roller, 'poisoned') ? ['Poisoned'] : afraid(ctx.enc, roller) ? ['Frightened'] : effect(roller, 'haunted') ? ['Phantasmal Killer'] : []), ...(sun ? [sun] : []), ...(check.disadvantage ? [check.disadvantage] : []), ...edges.disadvantage];
  const advantage = [...(check.advantage ? [check.advantage] : []), ...nextRollEdges(roller), ...edges.advantage];
  // A Goliath in its Large Form has Advantage on Strength checks.
  if (kind.ability === 'str' && effect(roller, 'large-form')) advantage.push('Large Form');
  if (ESCAPE_SKILLS.includes(check.name) && effect(roller, 'peerless-athlete')) advantage.push('Peerless Athlete');
  if (kind.ability === 'cha' && effect(roller, 'living-legend')) advantage.push('Living Legend');
  spendNextRollEdges(ctx, roller);
  if (ESCAPE_SKILLS.includes(check.name) && effect(roller, 'assisted')) {
    advantage.push('Help');
    removeEffects(ctx, roller, (e) => e.id === 'assisted');
  }
  const test = testOf(roller, { roll: 'check', ...(skill ? { skill } : { ability: kind.ability }), source: check.reason }, rollBonuses(roller, kind, [{ label: 'Modifier', value: check.modifier }]), advantage, disadvantage);
  playersRoll(ctx, roller, test);
  const roll = d20(ctx, roller, combineRollModes(advantage.length > 0, disadvantage.length > 0));
  // Reliable Talent: with proficiency, a d20 of 9 or lower counts as a 10.
  if (check.proficient && hasFeature(roller, 'reliable-talent') && roll.natural < 10) roll.natural = 10;
  let result = mighty(roller, kind.ability, detail(roll, check.modifier, extras(ctx, roller, kind), advantage, disadvantage));
  const die = result.total < check.dc ? luckyDie(ctx, roller, check.dc - result.total, missed(test, result, check.dc)) : undefined;
  if (die) result = withDie(result, die);
  if (result.total < check.dc) result = tacticalMind(ctx, roller, result, test, check.dc);
  if (result.total < check.dc) result = strokeOfLuck(ctx, roller, result, test, check.dc) ?? result;
  const success = result.total >= check.dc;
  ctx.events.push({
    type: 'check',
    combatantId: roller.id,
    check: check.name,
    roll: result,
    dc: check.dc,
    success,
    reason: check.reason,
  });
  return { success, total: result.total };
}

/** A hidden creature is hidden no more; a spell that made it Invisible goes on. */
export function unhide(ctx: Ctx, c: Combatant): void {
  removeConditions(ctx, c, (state) => state.id === 'invisible' && state.source === 'hidden');
}

/* ------------------------------ attack rolls ------------------------------ */

export interface AttackSpec {
  /** Name shown in the log. */
  name: string;
  melee: boolean;
  bonus: number;
  /** Lowest natural roll that is a Critical Hit; 20 unless a feature lowers it. */
  critOn?: number;
  /** Range of a ranged attack. */
  range?: RangeBand;
  weapon?: WeaponDef;
  spell?: boolean;
  /** The ability the attack uses; Reckless Attack helps only Strength. */
  ability?: Ability;
  /** Brutal Strike: the attack gives up Reckless Attack's Advantage and must not have Disadvantage. */
  brutal?: boolean;
  /** A Sorcerer spell: Innate Sorcery gives it Advantage. */
  sorcery?: boolean;
  /** Made by something the attacker sent out (a Spiritual Weapon, a Beast companion): nothing between the attacker and the target covers it. */
  afar?: boolean;
  /** Seeking Spell: pays for a reroll of an attack that missed. Returns false when it cannot. */
  seek?: () => boolean;
  /** Precision Attack: a die for an attack that missed by `gap`. Returns nothing when it is not worth spending. */
  boost?: (gap: number) => { label: string; value: number } | undefined;
}

export interface AttackOutcome {
  hit: boolean;
  critical: boolean;
  advantage: boolean;
  disadvantage: boolean;
  /** The attack roll with everything added. */
  total: number;
  /** What the d20 showed. */
  natural: number;
  /** No attack roll was made: Sanctuary turned the attack away. Nothing that follows a miss follows this. */
  lost?: true;
}

/** Armor Class with spells that raise it. */
export function armorClassOf(target: Combatant): number {
  let ac = target.ac;
  if (effect(target, 'mage-armor') && !target.armored) ac = Math.max(ac, 13 + mod(target, 'dex') + (target.hasShield ? 2 : 0));
  if (effect(target, 'shield')) ac += 5;
  if (effect(target, 'shield-of-faith')) ac += 2;
  if (effect(target, 'haste')) ac += 2;
  if (effect(target, 'surge-shield')) ac += 2;
  if (effect(target, 'slow')) ac -= 2;
  ac += totalOf(modsOf(target)?.ac);
  // Barkskin: the Armor Class is never below 17.
  if (effect(target, 'barkskin')) ac = Math.max(ac, 17);
  // Evasive Footwork and Bait and Switch add the Superiority Die that was rolled.
  for (const e of target.effects) if (e.id === 'evasive-footwork' || e.id === 'bait-and-switch') ac += e.value ?? 0;
  return ac;
}

/** Creature types Dispel Evil and Good works against. */
export const DISPELLED_TYPES: readonly string[] = ['celestial', 'elemental', 'fey', 'fiend', 'undead'];
/** Creature types Protection from Evil and Good wards against. */
const WARDED_TYPES: readonly string[] = ['aberration', ...DISPELLED_TYPES];

/** Damage types the bear of Rage of the Wilds does not shrug off. */
const BEAR_GAPS: readonly DamageType[] = ['force', 'necrotic', 'psychic', 'radiant'];
/** Damage types Aura of Warding halves. */
const WARDED_DAMAGE: readonly DamageType[] = ['necrotic', 'psychic', 'radiant'];

/** The damage type a Land Druid's Nature's Ward keeps off the allies in its Nature's Sanctuary. */
const wardOf = (druid: Combatant | undefined, ally: Combatant): DamageType | undefined =>
  druid && druid.id !== ally.id && druid.sheet?.landType && hasFeature(druid, 'natures-ward') ? LANDS[druid.sheet.landType].ward : undefined;

/** True when the creature takes half damage of this type right now, whatever the reason. Auras of others are not counted here. */
const STORMBORN_TYPES: readonly DamageType[] = ['cold', 'lightning', 'thunder'];

/** Rage of the Gods: the damage a Zealot in its divine form has Resistance to. */
const GODLY_TYPES: readonly DamageType[] = ['necrotic', 'psychic', 'radiant'];

export function resistsType(target: Combatant, type: DamageType): boolean {
  const physical = type === 'bludgeoning' || type === 'piercing' || type === 'slashing';
  const rage = effect(target, 'rage');
  return (
    target.resistances.includes(type) ||
    modsOf(target)?.resistances?.includes(type) === true ||
    // Warding Bond: Resistance to all damage.
    effect(target, 'warding-bond') !== undefined ||
    effect(target, 'surge-resistance') !== undefined ||
    effect(target, 'invulnerable') !== undefined ||
    // Full of Stars: a Starry Form is partly incorporeal.
    // Avatar of Battle: a War Cleric of level 17.
    (physical && (effect(target, 'stoneskin') !== undefined || rage !== undefined || hasFeature(target, 'avatar-of-battle') || (effect(target, 'starry-form') !== undefined && hasFeature(target, 'full-of-stars')))) ||
    (rage?.choice === 'bear' && !BEAR_GAPS.includes(type)) ||
    (GODLY_TYPES.includes(type) && effect(target, 'rage-of-the-gods') !== undefined) ||
    target.effects.some((e) => (e.id === 'energy-protection' || e.id === 'fire-shield' || e.id === 'hunters-defense' || e.id === 'elemental-attunement') && e.damageType === type) ||
    // Superior Defense: all damage except Force.
    (type !== 'force' && effect(target, 'superior-defense') !== undefined) ||
    // Umbral Form: all damage except Force and Radiant.
    (type !== 'force' && type !== 'radiant' && effect(target, 'umbral-form') !== undefined) ||
    // Stormborn: the sea's wrath keeps cold, lightning and thunder off the Druid, and off the creature its Oceanic Gift surrounds.
    (STORMBORN_TYPES.includes(type) && effect(target, 'wrath-of-the-sea') !== undefined && (hasFeature(target, 'stormborn') || effect(target, 'wrath-of-the-sea')!.power === 'stormborn'))
  );
}

/** Picks the damage type that hurts the target more, when a feature lets the attacker choose. */
export function betterType(target: Combatant, normal: DamageType, other: DamageType): DamageType {
  const factor = (type: DamageType): number =>
    target.immunities.includes(type) ? 0 : (resistsType(target, type) ? 0.5 : 1) * (target.vulnerabilities.includes(type) ? 2 : 1);
  return factor(other) > factor(normal) ? other : normal;
}

/** The spell slot a feature that asks for one of Pact Magic takes: of a Warlock that casts with another class too, one of its Pact Magic slots that is not spent. */
export function pactSlot(c: Combatant): number | undefined {
  const pact = c.sheet?.spellcasting?.pact;
  return pact ? (pactLeft(c) > 0 ? pact.level : undefined) : lowestSlot(c, 1);
}
/** How many of the character's Pact Magic slots are left. They are the first ones spent at their level. */
export function pactLeft(c: Combatant): number {
  const { pact, slotsMax = [] } = c.sheet?.spellcasting ?? {};
  return pact ? Math.max(0, pact.slots - Math.max(0, (slotsMax[pact.level - 1] ?? 0) - (c.slots?.[pact.level - 1] ?? 0))) : 0;
}

export function lowestSlot(c: Combatant, minimum: number): number | undefined {
  const slots = c.slots ?? [];
  for (let level = minimum; level <= slots.length; level++) {
    if ((slots[level - 1] ?? 0) > 0) return level;
  }
  return undefined;
}

/**
 * What takes dice off an enemy's attack roll: who has it and has it switched
 * on, what pays for one, and the dice it rolls. `free` is for what takes no
 * Reaction.
 */
const SPOILERS: ReadonlyArray<{ name: string; asked: AskedReaction; label: string; pool: string; feet: number; on(c: Combatant): boolean; sides(c: Combatant): number; dice?: number; free?: true }> = [
  { name: 'cutting-words', asked: 'autoCuttingWords', label: 'Cutting Words', pool: 'bardic-inspiration', feet: 60, on: (c) => hasFeature(c, 'cutting-words') && c.settings?.autoCuttingWords !== false, sides: (c) => c.sheet!.inspirationDie || 6 },
  // Bend Luck: a Wild Magic Sorcerer's Sorcery Point for a d4.
  { name: 'bend-luck', asked: 'bend-luck', label: 'Bend Luck', pool: 'sorcery-points', feet: 60, on: (c) => hasFeature(c, 'bend-luck') && autoOn(c, 'bend-luck'), sides: () => 4 },
  // Cosmic Omen, Woe: a Stars Druid's d6.
  { name: 'cosmic-omen', asked: 'cosmic-omen', label: 'Cosmic Omen', pool: 'cosmic-omen', feet: 30, on: (c) => hasFeature(c, 'cosmic-omen') && autoOn(c, 'cosmic-omen') && omenOf(c) === 'woe', sides: () => 6 },
  // Boon of Fate, Improve Fate: 2d4, once until Initiative or a rest.
  { name: 'improve-fate', asked: 'improve-fate', label: 'Improve Fate', pool: 'improve-fate', feet: 60, on: (c) => hasFeat(c, 'boon-of-fate') && autoOn(c, 'improve-fate'), sides: () => 4, dice: 2, free: true },
];

/** The second Psychic Blade, after an attack with the first: a smaller die, and the ability modifier stays. */
export const secondBlade = (c: Combatant, def: WeaponDef | undefined): boolean =>
  def?.index === PSYCHIC_BLADE.index && c.turn.lightWeapon === PSYCHIC_BLADE.index;

/** Size and creature type limits; an elf counts as its own type for what spares or seeks elves. */
export function fits(target: Combatant, limits: { maxSize?: Size; notTypes?: readonly string[]; types?: readonly string[] }): boolean {
  const isA = (type: string): boolean => type === target.creatureType || type === target.sheet?.speciesId;
  return (limits.maxSize === undefined || sizeRank(target.size) <= sizeRank(limits.maxSize)) && !limits.notTypes?.some(isA) && (limits.types?.some(isA) ?? true);
}

/** What a magic weapon's bonus is worth more against this creature: a Mace of Smiting against a Construct. */
export function bonusAgainst(def: WeaponDef | undefined, target: Combatant): number {
  const versus = def?.magic?.versus;
  return versus && fits(target, versus) ? versus.bonus - (def.magic?.bonus ?? 0) : 0;
}

/**
 * The riders of a magic weapon that go with this hit. Their dice are rolled
 * with the hit; what else they do comes after its damage (`applyMonsterEffects`).
 */
export const ridersOf = (def: WeaponDef | undefined, target: Combatant, hit: { melee: boolean; natural: number }): readonly WeaponRider[] =>
  (def?.magic?.riders ?? []).filter((rider) => (!rider.ranged || !hit.melee) && (!rider.natural20 || hit.natural === 20) && fits(target, rider));

/**
 * What the wielder can pay for on a hit with this magic weapon: the charges
 * it has `left`, the `most` one hit can take of them, and what each measure
 * adds. Undefined for a weapon that takes no charges this way, or has none.
 */
export function weaponCharges(c: Combatant, def: WeaponDef | undefined): { left: number; most: number; each: number; extra?: WeaponRider['extra'] } | undefined {
  const rider = def?.magic?.riders?.find((entry) => entry.paid);
  if (!def || !rider?.paid) return undefined;
  const left = resource(c, chargesOf(def.index));
  const most = Math.min(rider.paid.most, left - (left % rider.paid.each));
  return most < rider.paid.each ? undefined : { left, most, each: rider.paid.each, ...(rider.extra ? { extra: rider.extra } : {}) };
}

/** Flat damage the character's Fighting Styles and feats add to a hit with a weapon. Their names go into `named`, for the log. */
export function weaponDamageBonus(c: Combatant, def: WeaponDef | undefined, how: { melee: boolean; twoHanded: boolean; extra: boolean; attackAction: boolean }, named: string[] = []): number {
  if (!def) return 0;
  // A magic weapon's bonus is in every damage roll made with it.
  let bonus = def.magic?.bonus ?? 0;
  // Bracers of Archery and their like: more damage with weapons of some kinds.
  const add = (label: string, damage: number): void => {
    bonus += damage;
    named.push(label);
  };
  for (const boon of modsOf(c)?.weapons ?? []) if (boon.damage && boon.kinds.includes(weaponKind(def))) add(boon.label, boon.damage);
  // Dueling: a Melee weapon in one hand and no other weapon in the fight this turn.
  if (!def.ranged && !how.twoHanded && !def.properties.includes('two-handed') && !how.extra && !c.turn.lightExtraUsed && hasStyle(c, 'dueling')) add('Dueling', 2);
  if (def.properties.includes('thrown') && !how.melee && hasStyle(c, 'thrown-weapon-fighting')) add('Thrown Weapon Fighting', 2);
  // Great Weapon Master: a Heavy weapon in the Attack action hits harder by the Proficiency Bonus.
  if (def.properties.includes('heavy') && how.attackAction && hasFeat(c, 'great-weapon-master')) add('Great Weapon Master', c.proficiencyBonus);
  return bonus;
}

/**
 * What runs on the wielder adds to its attacks with the weapon, on the d20
 * and on the damage: Sacred Weapon (melee), Magic Weapon or magic ammunition
 * (`shots`; the better one counts), Elemental Weapon, and Rage with Strength.
 * The strike and what the screen says of it before both come from here.
 */
export function runningBonus(c: Combatant, def: WeaponDef | undefined, how: { melee: boolean; strong: boolean; shots?: number }): { attack: number; damage: number; enchanted: number; spelled: number } {
  const spelled = def ? (effect(c, 'magic-weapon')?.value ?? 0) : 0;
  const enchanted = Math.max(spelled, how.shots ?? 0);
  const sacred = def && how.melee ? (effect(c, 'sacred-weapon')?.value ?? 0) : 0;
  const elemental = def ? (effect(c, 'elemental-weapon')?.value ?? 0) : 0;
  const rage = raging(c) && how.strong ? (c.sheet?.rageDamage ?? 0) : 0;
  return { attack: sacred + enchanted + elemental, damage: enchanted + rage, enchanted, spelled };
}

/** Weapons Polearm Master works with: a Quarterstaff, a Spear, or a weapon that is both Heavy and Reach. */
export const isPolearm = (def: WeaponDef): boolean =>
  ['quarterstaff', 'spear'].includes(weaponKind(def)) || (def.properties.includes('heavy') && def.properties.includes('reach'));

/** The extra attack of the Light property keeps the ability modifier on its damage. */
export const offhandKeepsModifier = (c: Combatant, def: WeaponDef | undefined): boolean =>
  secondBlade(c, def) || hasStyle(c, 'two-weapon-fighting') || (def !== undefined && weaponKind(def).includes('crossbow') && hasFeat(c, 'crossbow-expert'));

/** A weapon the extra attack of the Light property can be made with: a Light one, or for a Dual Wielder any Melee weapon that is not Two-Handed. */
export const offhandFits = (c: Combatant, def: WeaponDef): boolean =>
  def.properties.includes('light') || (hasFeat(c, 'dual-wielder') && !def.ranged && !def.properties.includes('two-handed'));

/** Cosmic Omen: what a Stars Druid's die after its last Long Rest foretold. */
export const omenOf = (c: Combatant): 'weal' | 'woe' | undefined =>
  !hasFeature(c, 'cosmic-omen') || c.portent?.[0] === undefined ? undefined : c.portent[0] % 2 === 0 ? 'weal' : 'woe';

/** Cutting Words, Bend Luck, Cosmic Omen, Improve Fate: a friend in reach spends its Reaction, or what else it takes, on an attack roll that beat the Armor Class by a little. */
function spoilAttack(ctx: Ctx, attacker: Combatant, target: Combatant, margin: number): { label: string; value: number } | undefined {
  for (const spoiler of SPOILERS) {
    const dice = spoiler.dice ?? 1;
    const by = all(ctx.enc).find(
      (c) =>
        itself(c) && c.side === target.side && hostile(c, attacker) && (spoiler.free ? !isIncapacitated(c) : canReactNow(c)) && spoiler.on(c) &&
        resource(c, spoiler.pool) > 0 && distanceFeet(ctx.enc, c, attacker) <= spoiler.feet && (spoiler.free || sees(ctx.enc, c, attacker)) &&
        // Only when the dice have at least an even chance to turn the hit.
        margin + 1 <= dice * Math.floor(spoiler.sides(c) / 2) + 1 &&
        wants(ctx, c, spoiler.asked, { when: 'hit', by: attacker, target, left: resource(c, spoiler.pool) }),
    );
    if (!by) continue;
    if (!spoiler.free) by.reactionUsed = true;
    by.resources![spoiler.pool]! -= 1;
    ctx.events.push({ type: 'feature', combatantId: by.id, feature: spoiler.name, targets: [attacker.id] });
    return { label: spoiler.label, value: -Array.from({ length: dice }, () => ctx.rng.die(spoiler.sides(by))).reduce((sum, die) => sum + die, 0) };
  }
  return undefined;
}

/**
 * Arcane Ward: an Abjurer's ward takes damage before the Wizard does. Projected
 * Ward: with a Reaction it does the same for a friend within 30 feet who takes
 * a real blow. Returns the damage that is left.
 */
function arcaneWard(ctx: Ctx, target: Combatant, amount: number): number {
  if (amount <= 0) return amount;
  const holds = (c: Combatant): boolean => resource(c, 'arcane-ward') > 0;
  const warder = hasFeature(target, 'arcane-ward') && holds(target)
    ? target
    : amount >= 5 || amount >= target.hp
      ? all(ctx.enc).find(
          (c) => c.id !== target.id && c.side === target.side && hasFeature(c, 'projected-ward') && holds(c) && autoOn(c, 'projected-ward') && canReactNow(c) && distanceFeet(ctx.enc, c, target) <= 30 && sees(ctx.enc, c, target) &&
            wants(ctx, c, 'projected-ward', { when: 'damage', target, amount }),
        )
      : undefined;
  if (!warder) return amount;
  const taken = Math.min(amount, resource(warder, 'arcane-ward'));
  warder.resources!['arcane-ward']! -= taken;
  if (warder !== target) warder.reactionUsed = true;
  ctx.events.push({ type: 'feature', combatantId: warder.id, feature: warder === target ? 'arcane-ward' : 'projected-ward', targets: warder === target ? [] : [target.id] });
  return amount - taken;
}

/** Arcane Ward regains twice the level of a spell slot, up to its maximum. Returns the Hit Points regained. */
export function mendWard(c: Combatant, slotLevel: number): number {
  const max = c.sheet?.resourcesMax['arcane-ward'] ?? 0;
  const gained = Math.max(0, Math.min(2 * slotLevel, max - resource(c, 'arcane-ward')));
  if (gained > 0) c.resources!['arcane-ward'] = resource(c, 'arcane-ward') + gained;
  return gained;
}

/**
 * Combat Inspiration: a creature holding a College of Valor Bard's die spends
 * it, with its Reaction, on its Armor Class against an attack that just hit by
 * `margin`. Returns what the die adds; 0 when it is kept.
 */
function inspiredDefense(ctx: Ctx, attacker: Combatant, target: Combatant, margin: number): number {
  const inspired = effect(target, 'inspired');
  const bard = inspired?.sourceId ? ctx.enc.combatants[inspired.sourceId] : undefined;
  const sides = inspired?.value ?? 6;
  // Only when the die has at least an even chance to turn the hit.
  if (!inspired || !bard || !hasFeature(bard, 'combat-inspiration') || !canReactNow(target) || !autoOn(target, 'combat-inspiration') || margin + 1 > Math.floor(sides / 2) + 1) return 0;
  if (!wants(ctx, target, 'combat-inspiration', { when: 'hit', by: attacker, target })) return 0;
  target.reactionUsed = true;
  removeEffects(ctx, target, (e) => e === inspired);
  ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'combat-inspiration', targets: [attacker.id] });
  return ctx.rng.die(sides);
}

/**
 * Warding Flare: a Light Cleric within 30 feet of the attacker dazzles it with
 * its Reaction, and from level 6 shields the target with Temporary Hit Points.
 */
function wardingFlare(ctx: Ctx, attacker: Combatant, target: Combatant): boolean {
  if (!hostile(attacker, target)) return false;
  const cleric = all(ctx.enc).find(
    (c) =>
      hasFeature(c, 'warding-flare') && c.side === target.side && within(ctx.enc, c, attacker, 30) && sees(ctx.enc, c, attacker) && canReactNow(c) && c.hp > 0 &&
      resource(c, 'warding-flare') > 0 && autoOn(c, 'warding-flare') && wants(ctx, c, 'warding-flare', { when: 'attack', by: attacker, target, left: resource(c, 'warding-flare') }),
  );
  if (!cleric) return false;
  cleric.reactionUsed = true;
  cleric.resources!['warding-flare']! -= 1;
  ctx.events.push({ type: 'feature', combatantId: cleric.id, feature: 'warding-flare', targets: [attacker.id] });
  if (hasFeature(cleric, 'improved-warding-flare')) {
    grantTempHp(ctx, target, ctx.rng.die(6) + ctx.rng.die(6) + Math.max(0, mod(cleric, 'wis')), 'Warding Flare');
  }
  return true;
}

/**
 * Guided Strike: a War Cleric spends Channel Divinity to add 10 to an attack
 * roll that missed by that much or less: its own freely, with its Reaction for
 * a creature within 30 feet.
 */
function guidedStrike(ctx: Ctx, attacker: Combatant, target: Combatant, gap: number): boolean {
  if (gap > 10 || !hostile(attacker, target)) return false;
  const cleric = all(ctx.enc).find(
    (c) =>
      hasFeature(c, 'guided-strike') && resource(c, 'channel-divinity') > 0 && autoOn(c, 'guided-strike') && c.hp > 0 &&
      (c.id === attacker.id || (c.side === attacker.side && within(ctx.enc, c, attacker, 30) && canReactNow(c))) &&
      wants(ctx, c, 'guided-strike', { when: 'miss', by: attacker, target, left: resource(c, 'channel-divinity') }),
  );
  if (!cleric) return false;
  if (cleric.id !== attacker.id) cleric.reactionUsed = true;
  cleric.resources!['channel-divinity']! -= 1;
  ctx.events.push({ type: 'feature', combatantId: cleric.id, feature: 'guided-strike', targets: [attacker.id] });
  return true;
}

/**
 * Celestial Revelation: once on each of its turns, a transformed Aasimar deals
 * its Proficiency Bonus more to one target it harms with an attack or a spell.
 * Necrotic under the Necrotic Shroud, Radiant in the other two shapes.
 */
export function revelationRider(ctx: Ctx, actor: Combatant): DamagePart[] {
  const revealed = effect(actor, 'celestial-revelation');
  if (!revealed || currentId(ctx.enc) !== actor.id || !oncePerTurn(actor, 'celestial-revelation')) return [];
  return [rollDamage(ctx, { dice: String(actor.proficiencyBonus), type: revealed.damageType ?? 'radiant', label: 'Celestial Revelation' })];
}

/** What a Fiend Warlock's turn holds while Hurl Through Hell waits for a hit. */
export const HURLING = 'hurl-through-hell';
/** The same once it has sent someone there: once per turn. */
export const HURLED = 'hurled-through-hell';

/**
 * Hurl Through Hell, on the first hit after the Warlock called on it this
 * turn: a Charisma save, or the target is gone until the end of the Warlock's
 * next turn, and takes 8d10 Psychic damage unless it is a Fiend.
 */
function hurlThroughHell(ctx: Ctx, actor: Combatant, target: Combatant): DamagePart[] {
  if (actor.turn.once.includes(HURLED)) return [];
  const waiting = actor.turn.once.indexOf(HURLING);
  if (waiting < 0 || resource(actor, HURLING) < 1) return [];
  actor.turn.once.splice(waiting, 1, HURLED);
  actor.resources![HURLING]! -= 1;
  if (rollSave(ctx, target, 'cha', spellSaveDc(actor, 'warlock'), { source: HURLING })) return [];
  const state = { sourceId: actor.id, until: untilEndOfNextTurn(ctx, actor) };
  unsaddle(ctx, target);
  addCondition(ctx, target, { id: 'incapacitated', source: HURLING, ...state });
  addEffect(ctx, target, { id: 'banished', ...state });
  return target.creatureType === 'fiend' ? [] : [rollDamage(ctx, { dice: '8d10', type: 'psychic', label: 'Hurl Through Hell' })];
}

/** Extra damage that rides on every attack that hits, with a weapon, a claw or a spell: Hex, Conjure Minor Elementals, Celestial Revelation. */
export function hitRiders(ctx: Ctx, actor: Combatant, target: Combatant, critical: boolean): DamagePart[] {
  const parts: DamagePart[] = revelationRider(ctx, actor);
  if (target.effects.some((e) => e.id === 'hex' && e.sourceId === actor.id)) parts.push(rollDamage(ctx, { dice: '1d6', type: 'necrotic', label: 'Hex', critical }));
  if (target.effects.some((e) => e.id === 'cursed' && e.sourceId === actor.id && e.value === 1)) {
    parts.push(rollDamage(ctx, { dice: '1d8', type: 'necrotic', label: 'Bestow Curse', critical }));
  }
  // Bestial Fury: the first hit of a Primal Companion each turn on its Ranger's quarry adds what Hunter's Mark adds.
  const ranger = actor.companion === 'primal' ? ctx.enc.combatants[actor.masterId ?? ''] : undefined;
  if (ranger && hasFeature(ranger, 'bestial-fury') && target.effects.some((e) => e.id === 'hunters-mark' && e.sourceId === ranger.id) && oncePerTurn(actor, 'bestial-fury')) {
    parts.push(rollDamage(ctx, { dice: markDice(ranger), type: 'force', label: 'Bestial Fury', critical }));
  }
  // Create Thrall: the first hit of a Great Old One Warlock's Aberration each turn on a creature under its Hex adds what the Hex adds, as Psychic damage.
  const patron = actor.summoned?.origin?.spell === 'summon-aberration' ? ctx.enc.combatants[actor.masterId ?? ''] : undefined;
  if (patron && hasFeature(patron, 'create-thrall') && target.effects.some((e) => e.id === 'hex' && e.sourceId === patron.id) && oncePerTurn(actor, 'create-thrall')) {
    parts.push(rollDamage(ctx, { dice: '1d6', type: 'psychic', label: 'Create Thrall', critical }));
  }
  parts.push(...hurlThroughHell(ctx, actor, target));
  const spirits = effect(actor, 'minor-elementals');
  if (spirits && within(ctx.enc, target, actor, 15)) {
    parts.push(rollDamage(ctx, { dice: `${spirits.value ?? 2}d8`, type: bestType(target, ['fire', 'cold', 'lightning', 'acid']), label: 'Conjure Minor Elementals', critical }));
  }
  return parts;
}

/** What Hunter's Mark adds to a hit: 1d6, and 1d10 for a Foe Slayer. */
export const markDice = (ranger: Combatant): string => (hasFeature(ranger, 'foe-slayer') ? '1d10' : '1d6');

/** The damage types of weapons. */
export const WEAPON_TYPES: readonly DamageType[] = ['bludgeoning', 'piercing', 'slashing'];

/** The type among these that hurts the target most. */
export function bestType(target: Combatant, types: readonly DamageType[]): DamageType {
  return types.reduce((best, type) => betterType(target, best, type));
}

/**
 * Protection: a friend next to the target puts its Shield in the way with its
 * Reaction. This attack and the others against the target have Disadvantage
 * until the friend's next turn, while the friend stays next to it.
 */
function protection(ctx: Ctx, attacker: Combatant, target: Combatant): boolean {
  if (!hostile(attacker, target)) return false;
  const guard = all(ctx.enc).find(
    (c) => c.side === target.side && hasStyle(c, 'protection') && c.hasShield && beside(ctx.enc, c, target) && sees(ctx.enc, c, attacker) && autoOn(c, 'protection') && canReactNow(c) && isActive(c) && wants(ctx, c, 'protection', { when: 'attack', by: attacker, target }),
  );
  if (!guard) return false;
  guard.reactionUsed = true;
  ctx.events.push({ type: 'feature', combatantId: guard.id, feature: 'protection', targets: [target.id] });
  removeEffects(ctx, target, (e) => e.id === 'protected');
  addEffect(ctx, target, { id: 'protected', sourceId: guard.id, until: untilStartOfNextTurn(guard) });
  return true;
}

/** A moment a spell can answer as a Reaction. */
export type ReactionMoment =
  /** An attack roll of `by` hits the creature; `total` is the roll with cover taken off. The spell that answers turns the hit into a miss. */
  | { when: 'hit'; by: Combatant; total: number }
  /** The creature has just taken this much damage from `by`. */
  | { when: 'damaged'; by: Combatant; amount: number }
  /** `who` is about to drop this many feet; it may be the caster itself. The spell that answers sets it down unhurt. */
  | { when: 'falling'; who: Combatant; feet: number }
  /** `by` is casting this spell at this level, for all to see and hear. The spell that answers sets `undone` when the casting comes to nothing. */
  | { when: 'casting'; by: Combatant; spell: KnownSpell; level: number; undone?: boolean };

type ReactionWhen = ReactionMoment['when'];
type MomentOf<W extends ReactionWhen> = Extract<ReactionMoment, { when: W }>;

/** The casting a Reaction spell works with: the level it is cast at and the caster's save DC for it. */
export interface ReactionCast {
  name: string;
  level: number;
  dc: number;
}

/** What one spell does when the engine casts it as a Reaction. Everything such spells share is in `reactWithSpell`. */
export interface ReactionSpell<W extends ReactionWhen = ReactionWhen> {
  when: W;
  /** The switch among the character's automatics. Shield and Hellish Rebuke keep the names old saves know; a later spell is a key of `reactions`. */
  setting: 'autoShield' | 'autoHellishRebuke' | (AutoReaction & AskedReaction);
  /** Whom the spell is cast at. */
  targets(reactor: Combatant, moment: MomentOf<W>): Combatant[];
  /** The spell can answer this moment, and doing so is worth a casting. */
  worth(ctx: Ctx, reactor: Combatant, moment: MomentOf<W>): boolean;
  resolve(ctx: Ctx, reactor: Combatant, moment: MomentOf<W>, cast: ReactionCast): boolean | void;
}

/** Ties an entry to its moment: `reactWithSpell` hands a spell only the moment named in its `when`. */
const answers = <W extends ReactionWhen>(spell: ReactionSpell<W>): ReactionSpell => spell as unknown as ReactionSpell;

/**
 * The spells the engine casts as a Reaction, by spell index. A new one
 * (Absorb Elements, Feather Fall, Counterspell) is an entry here, a moment
 * above where none fits, and one call where that moment happens.
 */
export const REACTION_SPELLS: Record<string, ReactionSpell> = {
  // +5 Armor Class until the caster's next turn: cast when that turns the hit into a miss.
  shield: answers<'hit'>({
    when: 'hit',
    setting: 'autoShield',
    targets: (reactor) => [reactor],
    worth: (_ctx, reactor, { total }) => !effect(reactor, 'shield') && total < armorClassOf(reactor) + 5,
    resolve: (ctx, reactor) => addEffect(ctx, reactor, { id: 'shield', sourceId: reactor.id, until: untilStartOfNextTurn(reactor) }),
  }),
  // Burns the creature within 60 feet that just dealt the damage: 2d10 Fire and 1d10 more for each slot level above 1, half on a Dexterity save.
  'hellish-rebuke': answers<'damaged'>({
    when: 'damaged',
    setting: 'autoHellishRebuke',
    targets: (_reactor, { by }) => [by],
    worth: (ctx, reactor, { by, amount }) =>
      isAlive(reactor) && hostile(by, reactor) && mayHarm(ctx.enc, reactor, by) === undefined && distanceFeet(ctx.enc, reactor, by) <= 60 && sees(ctx.enc, reactor, by) &&
      // A scratch is not worth a slot.
      (amount >= 5 || reactor.hp * 2 <= reactor.hpMax),
    resolve(ctx, reactor, { by }, cast) {
      const saved = rollSave(ctx, by, 'dex', cast.dc, { source: 'hellish-rebuke' });
      const nimble = evades(by, 'dex');
      if (saved && (nimble || circled(ctx, by))) return;
      const part = rollDamage(ctx, { dice: `${1 + cast.level}d10`, type: 'fire', label: cast.name });
      applyDamage(ctx, by, [part], { source: cast.name, sourceId: reactor.id, halved: saved || nimble });
    },
  }),
  // Sets a falling creature within 60 feet down on its feet, and up to four more that fall in the same turn (`caught`).
  'feather-fall': answers<'falling'>({
    when: 'falling',
    setting: 'feather-fall',
    targets: (_reactor, { who }) => [who],
    // A drop of 10 feet is not worth a slot, unless it could be the creature's last.
    worth: (_ctx, _reactor, { who, feet }) => fallDice(feet) >= 2 || who.hp <= fallDice(feet) * 6,
    resolve: (ctx, reactor) =>
      addEffect(ctx, reactor, { id: 'feather-fall', sourceId: reactor.id, value: FEATHER_FALL_CREATURES - 1, until: { at: 'end', of: currentId(ctx.enc) ?? reactor.id, turns: 1 } }),
  }),
  // Undoes the spell an enemy within 60 feet is casting, unless that one makes a Constitution save.
  counterspell: answers<'casting'>({
    when: 'casting',
    setting: 'counterspell',
    targets: (_reactor, { by }) => [by],
    worth: (ctx, reactor, { by, level }) => hostile(by, reactor) && level >= COUNTERED_FROM && distanceFeet(ctx.enc, reactor, by) <= 60 && sees(ctx.enc, reactor, by),
    resolve(ctx, reactor, moment, cast) {
      if (rollSave(ctx, moment.by, 'con', cast.dc, { source: 'counterspell' })) return false;
      moment.undone = true;
      ctx.events.push({ type: 'feature', combatantId: reactor.id, feature: 'counterspell', targets: [moment.by.id] });
      return true;
    },
  }),
};

/** Spells Dispel Magic does not end where they lie on a creature (a wall says so itself: `Barrier.firm`). */
const FIRM_SPELLS: readonly string[] = ['forcecage', 'antimagic-field', 'prismatic-wall'];

/** The spell a state on a creature came from, where Dispel Magic can end it. */
const dispellable = (state: ConditionState | EffectState): SpellOrigin | undefined => (state.origin && !FIRM_SPELLS.includes(state.origin.spell) ? state.origin : undefined);

/** What an Antimagic Field sets aside: all that Dispel Magic could end, but for a form the creature wears, which it keeps. */
const mutable = (state: ConditionState | EffectState): boolean => dispellable(state) !== undefined && !(FORM_EFFECTS as readonly string[]).includes(state.id);

/** The mark on a creature that an ongoing spell called, while an Antimagic Field has it gone from the fight. */
const WINKED_OUT = 'antimagic-field';

/**
 * Antimagic Field, reckoned when a creature has done what it was doing. Whoever stands in one has the ongoing spells
 * on it set aside (`muted`), where no rule reads them, and has them back as they are once it stands outside again.
 * Their time runs on meanwhile, and what ends them ends them where they wait (`removeEffects`, `removeConditions`,
 * `tickExpiries`). A creature that an ongoing spell called is not there at all while the field is on it.
 */
export function nullify(ctx: Ctx): void {
  const bearers = fieldBearers(ctx.enc);
  if (bearers.length === 0 && !all(ctx.enc).some((c) => c.nulled)) return;
  for (const c of all(ctx.enc)) {
    // A creature on another plane is in no field; one the field itself has sent off is, for as long as the field is where it stood.
    const inside = !c.dead && !c.gone && (c.nulled || present(c)) && bearers.some((bearer) => within(ctx.enc, bearer, c, ANTIMAGIC_FEET));
    if (inside) {
      if (!c.nulled) {
        c.nulled = true;
        // The field's own bearer was told when it began.
        if (!effect(c, 'antimagic-field')) ctx.events.push({ type: 'effect', targetId: c.id, effect: 'antimagic-field', added: true });
        if (c.summoned?.origin) {
          addCondition(ctx, c, { id: 'incapacitated', source: WINKED_OUT });
          addEffect(ctx, c, { id: 'banished', choice: WINKED_OUT });
        }
      }
      const effects = c.effects.filter(mutable);
      const conditions = c.conditions.filter(mutable);
      if (effects.length === 0 && conditions.length === 0) continue;
      c.effects = c.effects.filter((state) => !effects.includes(state));
      c.conditions = c.conditions.filter((state) => !conditions.includes(state));
      c.muted = { effects: [...(c.muted?.effects ?? []), ...effects], conditions: [...(c.muted?.conditions ?? []), ...conditions] };
    } else if (c.nulled) {
      delete c.nulled;
      c.effects.push(...(c.muted?.effects ?? []));
      c.conditions.push(...(c.muted?.conditions ?? []));
      delete c.muted;
      removeConditions(ctx, c, (state) => state.source === WINKED_OUT);
      removeEffects(ctx, c, (state) => state.id === 'banished' && state.choice === WINKED_OUT);
      // The field's own bearer was told when it ended.
      const told = ctx.events.some((event) => event.type === 'effect' && event.targetId === c.id && event.effect === 'antimagic-field' && !event.added);
      if (!c.dead && !told) ctx.events.push({ type: 'effect', targetId: c.id, effect: 'antimagic-field', added: false });
    }
  }
}

/** A spell is at work on the creature, or it keeps one up: something for Dispel Magic to end. */
export const enchanted = (c: Combatant): boolean =>
  c.concentration !== undefined || (c.summoned?.origin !== undefined && !c.gone) || [...c.conditions, ...c.effects].some((state) => dispellable(state) !== undefined);

/** The layers of a Prismatic Wall, from the first to come down to the last. */
export const PRISMATIC_COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'indigo', 'violet'] as const;
/** The damage of the first five of them; Prismatic Spray's rays deal it too, by the d8 that picks them. */
export const PRISMATIC_RAYS: readonly DamageType[] = ['fire', 'acid', 'lightning', 'poison', 'cold'];

/** What brings each layer down: so much damage of one type from one spell, or one of these spells. */
const LAYER_ENDS: ReadonlyArray<{ damage: DamageType; atLeast: number } | { spells: readonly string[] }> = [
  { damage: 'cold', atLeast: 25 },
  { spells: ['gust-of-wind', 'wind-wall'] },
  { damage: 'force', atLeast: 60 },
  { spells: ['passwall'] },
  { damage: 'fire', atLeast: 25 },
  { spells: ['daylight'] },
  { spells: ['dispel-magic'] },
];
/** How near its caster a spell that is not laid on the wall's squares has to be to the wall. */
const WALL_REACH = 60;

/** A Prismatic Wall is gone: its layers, its glare, what it hides and its light. */
function fallWall(ctx: Ctx, wall: Hazard): void {
  const its = (laid: { casterId?: string; spell?: string; source?: string }): boolean => laid.casterId === wall.casterId && (laid.spell ?? laid.source) === wall.spell;
  ctx.enc.hazards = (ctx.enc.hazards ?? []).filter((hazard) => !its(hazard));
  lower(ctx.enc, its);
  quench(ctx.enc, its);
}

/**
 * A spell is cast where an enemy's Prismatic Wall stands: it brings down the
 * first layer that still stands when it is what that layer yields to. A spell
 * with an area has to lie on the wall, and its damage is rolled for the wall
 * as the rule data lists it; any other is cast within 60 feet of the wall,
 * whatever else it is cast on (the wall hides its caster, and is no target
 * itself). One spell, one layer.
 */
export function wearWalls(ctx: Ctx, by: Combatant, spell: string, level: number, cells?: readonly Cell[]): void {
  for (const wall of [...(ctx.enc.hazards ?? [])]) {
    const caster = ctx.enc.combatants[wall.casterId];
    if (wall.layers === undefined || !caster || !hostile(caster, by)) continue;
    const yields = LAYER_ENDS[wall.layers]!;
    const onWall = cells?.some((cell) => wall.cells.some((other) => sameSquare(other, cell))) === true;
    if ('spells' in yields) {
      if (!yields.spells.includes(spell)) continue;
      const near = by.at !== undefined && wall.cells.some((cell) => pointFeet(ctx.enc, by, cell) <= WALL_REACH);
      if (!(cells ? onWall : near)) continue;
    } else {
      const listed = by.spellDice?.[spell]?.damage;
      const dice = listed?.type === yields.damage ? (diceAt(listed.bySlotLevel, level) ?? diceAt(listed.byCharacterLevel, by.level)) : undefined;
      if (!onWall || !dice || rollDamage(ctx, { dice, type: yields.damage, label: wall.name }).total < yields.atLeast) continue;
    }
    wall.layers += 1;
    ctx.events.push({ type: 'feature', combatantId: by.id, feature: 'prismatic-wall', targets: [caster.id], roll: wall.layers });
    if (wall.layers >= PRISMATIC_COLORS.length) fallWall(ctx, wall);
  }
}

/** Spell Breaker: an Abjurer of level 10 casts Dispel Magic as a Bonus Action, adds its Proficiency Bonus to the check, and keeps the slot of a Dispel Magic or Counterspell that stops nothing. */
export const spellBreaker = (c: Combatant): boolean => itself(c) && c.sheet !== undefined && hasSubclass(c.sheet, 'abjurer') && levelAs(c, 'wizard') >= 10;

/**
 * Dispel Magic: ends the spells at work on a creature and the lasting areas it
 * keeps up, each told by the tag it got when it was laid (`remember`). A spell
 * of the slot's level or lower ends by itself; a higher one asks `by` for a
 * check with its spellcasting ability, DC 10 + the spell's level; with no
 * `check` a higher one stays (Clockwork Cavalcade). Returns the spells that ended.
 */
export function dispel(ctx: Ctx, by: Combatant, target: Combatant, level: number, check?: { ability: Ability; modifier: number }): string[] {
  const found = new Map<string, SpellOrigin & { casterId: string }>();
  const note = (origin: SpellOrigin, casterId: string): void => {
    if (!found.has(`${casterId} ${origin.spell}`)) found.set(`${casterId} ${origin.spell}`, { ...origin, casterId });
  };
  for (const state of [...target.conditions, ...target.effects]) {
    const origin = dispellable(state);
    if (origin) note(origin, state.sourceId ?? target.id);
  }
  // A creature a spell called is that spell at work.
  const calling = target.gone ? undefined : target.summoned?.origin;
  if (calling) note(calling, target.masterId ?? target.id);
  for (const laid of [...(ctx.enc.hazards ?? []), ...(ctx.enc.barriers ?? []).filter((barrier) => !barrier.firm)]) if (laid.casterId === target.id && !FIRM_SPELLS.includes(laid.spell)) note({ spell: laid.spell, level: laid.castLevel }, target.id);
  // The lights of its spells, wherever they shine.
  for (const light of ctx.enc.lights ?? []) if (light.casterId === target.id && !FIRM_SPELLS.includes(light.source)) note({ spell: light.source, level: light.castLevel ?? 0 }, target.id);
  const ended: string[] = [];
  for (const { spell, level: laid, casterId } of found.values()) {
    if (laid > level && !(check && rollCheck(ctx, by, { name: check.ability, modifier: check.modifier, dc: 10 + laid, reason: 'dispel-magic' }))) continue;
    ended.push(spell);
    if (calling?.spell === spell && casterId === target.masterId) {
      dismiss(ctx, target);
      continue;
    }
    const its = (state: ConditionState | EffectState): boolean => state.origin?.spell === spell && (state.sourceId ?? target.id) === casterId;
    removeConditions(ctx, target, its);
    removeEffects(ctx, target, its);
    if (casterId === target.id && ctx.enc.hazards) ctx.enc.hazards = ctx.enc.hazards.filter((hazard) => !(hazard.casterId === target.id && hazard.spell === spell));
    if (casterId === target.id) lower(ctx.enc, (barrier) => barrier.casterId === target.id && barrier.spell === spell);
    if (casterId === target.id) quench(ctx.enc, (light) => light.casterId === target.id && light.source === spell);
    // With nothing left for it to hold, the spell is over for the one who concentrates on it.
    const caster = ctx.enc.combatants[casterId];
    if (caster?.concentration === spell && (caster.id === target.id || !holdsOn(ctx.enc, caster))) breakConcentration(ctx, caster);
  }
  return ended;
}

/** How far the Reaction of a Fount of Moonlight reaches. */
const FOUNT_FEET = 60;

/**
 * Compelled Duel is over when its caster attacks a creature other than the
 * one it challenged, or casts a spell on another enemy: `aimed` is whom the
 * attack or the spell is for.
 */
export function endDuels(ctx: Ctx, caster: Combatant, aimed: readonly Combatant[]): void {
  if (caster.concentration !== 'compelled-duel') return;
  const own = (state: EffectState): boolean => state.id === 'compelled-duel' && state.sourceId === caster.id;
  for (const challenged of all(ctx.enc)) {
    if (challenged.effects.some(own) && aimed.some((c) => c.id !== challenged.id && c.id !== caster.id)) endOn(ctx, challenged, own);
  }
}

/** Ends what a spell laid on one creature; whoever concentrates on that spell lets go when it holds nothing more. */
export function endOn(ctx: Ctx, target: Combatant, match: (state: EffectState) => boolean): void {
  const casters = new Set(target.effects.filter(match).flatMap((state) => state.concentrationOf ?? []));
  removeEffects(ctx, target, match);
  for (const id of casters) {
    const caster = ctx.enc.combatants[id];
    if (caster && !holdsOn(ctx.enc, caster)) breakConcentration(ctx, caster);
  }
}

/** The spell a creature concentrates on still has something to hold: a state on someone, or an area. */
export const holdsOn = (enc: Encounter, caster: Combatant): boolean =>
  all(enc).some((c) => [...c.conditions, ...c.effects, ...(c.muted?.conditions ?? []), ...(c.muted?.effects ?? [])].some((state) => state.concentrationOf === caster.id) || (!c.gone && c.summoned?.concentrationOf === caster.id)) ||
  [...(enc.hazards ?? []), ...(enc.barriers ?? [])].some((laid) => laid.casterId === caster.id && laid.spell === caster.concentration) ||
  (enc.lights ?? []).some((light) => light.casterId === caster.id && light.source === caster.concentration);

/** Counterspell: the enemies that witness this casting may undo it. True when one of them did. */
export function countered(ctx: Ctx, caster: Combatant, spell: KnownSpell, level: number): boolean {
  const moment: MomentOf<'casting'> = { when: 'casting', by: caster, spell, level };
  return all(ctx.enc).some((other) => other.id !== caster.id && isActive(other) && present(other) && reactWithSpell(ctx, other, moment) && moment.undone === true);
}

/** The moment a Reaction spell answers, as its player is told of it. */
function toldOf(reactor: Combatant, moment: ReactionMoment): Moment {
  if (moment.when === 'hit') return { when: 'hit', by: moment.by, target: reactor };
  if (moment.when === 'damaged') return { when: 'hurt', by: moment.by, target: reactor, amount: moment.amount };
  if (moment.when === 'falling') return { when: 'fall', target: moment.who, amount: moment.feet };
  return { when: 'spell', by: moment.by };
}

/** The character lets the engine cast the spell; a monster always does. */
const letsCast = (c: Combatant, setting: ReactionSpell['setting']): boolean =>
  setting === 'autoShield' || setting === 'autoHellishRebuke' ? c.settings?.[setting] !== false : autoOn(c, setting);

/**
 * Casts the creature's Reaction spell that answers this moment, if it has one
 * worth casting, and says whether it did. What every such spell needs is
 * checked and paid here: the creature has the spell and lets the engine cast
 * it, it can take a Reaction and cast spells, and it has a casting to pay
 * with: a monster's casting of the day, a casting without a slot, or the
 * lowest slot that fits.
 */
export function reactWithSpell(ctx: Ctx, reactor: Combatant, moment: ReactionMoment): boolean {
  if (!canReactNow(reactor)) return false;
  for (const [index, spell] of Object.entries(REACTION_SPELLS)) {
    if (spell.when !== moment.when) continue;
    const innate = innateSpell(reactor, index, 'reaction');
    const known = innate?.spell ?? reactor.sheet?.spells.find((entry) => entry.index === index);
    if (!known || !letsCast(reactor, spell.setting) || castingBlocked(ctx.enc, reactor, known) || !spell.worth(ctx, reactor, moment)) continue;
    // A Globe of Invulnerability between the two: the spell would do nothing.
    if (spell.targets(reactor, moment).some((target) => shielded(ctx.enc, reactor, target, Math.max(1, known.level)))) continue;
    const free = !innate && known.freeCast !== undefined && resource(reactor, freePool(reactor, known)!) > 0;
    const slot = innate || free ? undefined : lowestSlot(reactor, Math.max(1, known.level));
    if (innate ? !innateReady(reactor, innate) : !free && slot === undefined) continue;
    if (!wants(ctx, reactor, spell.setting, { ...toldOf(reactor, moment), ...(slot !== undefined ? { slot } : {}) })) continue;
    if (innate) spendInnate(reactor, innate);
    else if (free) reactor.resources![freePool(reactor, known)!]! -= 1;
    else reactor.slots![slot! - 1]! -= 1;
    reactor.reactionUsed = true;
    handsFor(ctx.enc, reactor, known);
    ctx.events.push({ type: 'spell', casterId: reactor.id, spell: index, name: known.name, slotLevel: slot ?? 0, targets: spell.targets(reactor, moment).map((c) => c.id), narrative: false });
    const level = innate?.level ?? slot ?? known.level;
    let wasted = false;
    whileCasting(ctx, { by: reactor.id, spell: index, level }, () => {
      wasted = spell.resolve(ctx, reactor, moment, { name: known.name, level, dc: spellNumbers(reactor, known).dc }) === false;
    });
    // Spell Breaker: a Counterspell that stops nothing costs no slot. Arcane Ward: an Abjuration spell mends it, cast with a Reaction too.
    if (slot !== undefined && wasted && spellBreaker(reactor)) reactor.slots![slot - 1]! += 1;
    if (slot !== undefined && known.school === 'abjuration' && hasFeature(reactor, 'arcane-ward')) mendWard(reactor, slot);
    return true;
  }
  return false;
}

/**
 * Why an attack roll has Advantage or Disadvantage: conditions, position and
 * effects on both sides. Reads the encounter and changes nothing.
 */
/**
 * How far a shot carries: to the long range, and under water a weapon's shot
 * only to its normal range. Beyond that it misses by itself, so it is neither
 * offered nor made.
 */
export const carries = (enc: Encounter, range: RangeBand, weapon: WeaponDef | undefined): number => (enc.underwater && weapon ? range.normal : range.long);

export function attackModes(
  enc: Encounter,
  attacker: Combatant,
  target: Combatant,
  spec: Pick<AttackSpec, 'melee' | 'range' | 'weapon' | 'ability' | 'brutal' | 'sorcery' | 'spell'>,
  opportunity = false,
): { advantage: string[]; disadvantage: string[] } {
  const advantage: string[] = [];
  const disadvantage: string[] = [];
  const nextTo = adjacent(enc, attacker, target);

  if (!spec.melee) {
    const feet = distanceFeet(enc, attacker, target);
    // Sharpshooter and Crossbow Expert: a Ranged weapon shoots as well at long range or with an enemy next to it.
    const ranged = spec.weapon?.ranged === true;
    const sharp = ranged && hasFeat(attacker, 'sharpshooter');
    const crossbow = ranged && weaponKind(spec.weapon!).includes('crossbow') && hasFeat(attacker, 'crossbow-expert');
    if (spec.range && feet > spec.range.normal && !sharp) disadvantage.push('long range');
    // Under water a weapon's shot is slowed all the way (and reaches no farther than its normal range: `carries`).
    if (enc.underwater && spec.weapon) disadvantage.push('underwater');
    if (threats(enc, attacker).some((foe) => sees(enc, foe, attacker)) && !sharp && !crossbow) disadvantage.push('enemy within 5 feet');
    // A house rule of this table: shooting from 10 feet or more above the target is easier, from below harder.
    const height = heightEdge(enc, attacker, target);
    if (height) (height === 'advantage' ? advantage : disadvantage).push(height === 'advantage' ? 'high ground' : 'low ground');
  }
  // Under water: a weapon that does not pierce drags in the hand of whoever has no Swim Speed.
  if (enc.underwater && spec.melee && spec.weapon && !swimming(attacker) && spec.weapon.damageType !== 'piercing') disadvantage.push('underwater');
  const heavy = spec.weapon?.properties.includes('heavy') ?? false;
  if (heavy && attacker.abilities[spec.melee ? 'str' : 'dex'] < 13) disadvantage.push('Heavy weapon');

  if (has(target, 'blinded')) advantage.push('target Blinded');
  if (has(target, 'restrained')) advantage.push('target Restrained');
  if (target.conditions.some((s) => AUTO_FAIL.includes(s.id))) advantage.push('target helpless');
  if (has(target, 'prone')) (nextTo ? advantage : disadvantage).push('target Prone');
  if (concealedFrom(enc, target, attacker)) advantage.push('unseen attacker');
  if (effect(target, 'faerie-fire')) advantage.push('Faerie Fire');
  if (effect(target, 'shining-smite')) advantage.push('Shining Smite');
  if (effect(target, 'marked')) advantage.push('Guiding Bolt');
  if (target.effects.some((e) => e.id === 'vexed' && e.sourceId === attacker.id)) advantage.push('Vex');
  if (target.effects.some((e) => e.id === 'studied' && e.sourceId === attacker.id)) advantage.push('Studied Attacks');
  if (target.effects.some((e) => e.id === 'vow-of-enmity' && e.sourceId === attacker.id)) advantage.push('Vow of Enmity');
  if (target.effects.some((e) => e.id === 'feinted' && e.sourceId === attacker.id)) advantage.push('Feinting Attack');
  const opening = target.effects.find((e) => OPENINGS.includes(e.id) && e.sourceId !== attacker.id);
  if (opening) advantage.push(opening.id === 'helped' ? 'Help' : 'Distracting Strike');
  if (attacker.effects.some((e) => e.id === 'goaded' && e.sourceId !== target.id)) disadvantage.push('Goading Attack');
  if (attacker.effects.some((e) => e.id === 'compelled-duel' && e.sourceId !== target.id)) disadvantage.push('Compelled Duel');
  if (spec.melee && effect(attacker, 'shadow-step')) advantage.push('Shadow Step');
  if (effect(attacker, 'moonlight-step')) advantage.push('Moonlight Step');
  advantage.push(...nextRollEdges(attacker));
  if (effect(target, 'crusher')) advantage.push('Crusher');
  if (effect(attacker, 'slasher')) disadvantage.push('Slasher');
  if (opportunity && hasFeat(target, 'speedy')) disadvantage.push('Speedy');
  if (opportunity && effect(target, 'boots-of-speed')) disadvantage.push('Boots of Speed');
  // Protection: a friend's Shield stays between the creature and its attackers while the friend is next to it.
  const shielding = effect(target, 'protected');
  const guard = shielding?.sourceId ? enc.combatants[shielding.sourceId] : undefined;
  if (guard && beside(enc, guard, target) && !isIncapacitated(guard)) disadvantage.push('Protection');
  // Invoke Duplicity: the Cleric and its illusion are both next to the creature.
  const illusion = effect(attacker, 'invoke-duplicity')?.at;
  if (illusion && squareBeside(enc, target, illusion) && adjacent(enc, attacker, target)) advantage.push('Invoke Duplicity');
  // Improved Duplicity: the Cleric and its allies, against whoever stands within 5 feet of the illusion.
  else if (all(enc).some((cleric) => hasFeature(cleric, 'improved-duplicity') && !hostile(cleric, attacker) && effect(cleric, 'invoke-duplicity')?.at !== undefined && squareBeside(enc, target, effect(cleric, 'invoke-duplicity')!.at!))) advantage.push('Improved Duplicity');
  // Precise Hunter: against the creature under the Ranger's own Hunter's Mark.
  if (hasFeature(attacker, 'precise-hunter') && target.effects.some((e) => e.id === 'hunters-mark' && e.sourceId === attacker.id)) advantage.push('Precise Hunter');
  // Avenging Angel: against a creature its aura has frightened.
  if (target.conditions.some((state) => state.id === 'frightened' && state.source === 'avenging-angel')) advantage.push('Avenging Angel');
  // Clairvoyant Combatant: the Warlock reads the creature's mind, and the creature fights it half blind.
  if (target.effects.some((e) => e.id === 'clairvoyant' && e.sourceId === attacker.id)) advantage.push('Clairvoyant Combatant');
  if (attacker.effects.some((e) => e.id === 'clairvoyant' && e.sourceId === target.id)) disadvantage.push('Clairvoyant Combatant');
  if (effect(attacker, 'zealous-presence')) advantage.push('Zealous Presence');
  // Rage of the Wilds, Wolf: allies of the raging Barbarian against the enemies within 5 feet of it.
  if (all(enc).some((c) => c.id !== attacker.id && c.side === attacker.side && adjacent(enc, c, target) && effect(c, 'rage')?.choice === 'wolf' && !isIncapacitated(c))) {
    advantage.push('Rage of the Wilds');
  }
  // Power of the Wilds, Lion: next to a raging Barbarian who chose it, its enemies attack anyone else at a loss, unless that one is such a lion too.
  const lion = (c: Combatant): boolean => effect(c, 'rage')?.power === 'lion' && !isIncapacitated(c);
  if (!lion(target) && all(enc).some((c) => c.id !== target.id && hostile(c, attacker) && lion(c) && adjacent(enc, c, attacker))) disadvantage.push('Power of the Wilds');
  // Assassinate: in the first round, against a creature that has not taken a turn yet.
  if (hasFeature(attacker, 'assassinate') && enc.mode === 'combat' && enc.round === 1 && !target.acted) advantage.push('Assassinate');
  const holds = (holder: Combatant, held: Combatant): boolean =>
    held.conditions.some((s) => s.id === 'grappled' && s.source === 'grapple' && s.sourceId === holder.id);
  if (attacker.sheet?.feats.includes('grappler') && holds(attacker, target)) advantage.push('Grappler');
  if (attacker.conditions.some((s) => s.id === 'grappled' && s.sourceId !== target.id)) disadvantage.push('Grappled');
  const aim = effect(attacker, 'steady-aim') ?? effect(attacker, 'roving-aim');
  if (aim && aim.value !== 0) advantage.push('Steady Aim');
  if (effect(attacker, 'reckless') && spec.ability === 'str') advantage.push('Reckless Attack');
  if (effect(target, 'reckless')) advantage.push('target reckless');
  const staggered = effect(target, 'staggered');
  if (staggered && staggered.value !== 0) advantage.push('Stunning Strike');
  if (target.effects.some((e) => e.id === 'guarded' && e.sourceId === attacker.id)) disadvantage.push('Multiattack Defense');
  if (opportunity && target.sheet?.defensiveTactics === 'escape-the-horde') disadvantage.push('Escape the Horde');
  if (effect(target, 'protection-from-evil') && WARDED_TYPES.includes(attacker.creatureType)) disadvantage.push('Protection from Evil and Good');
  if (effect(target, 'dispel-evil-and-good') && DISPELLED_TYPES.includes(attacker.creatureType)) disadvantage.push('Dispel Evil and Good');
  if (spec.sorcery && effect(attacker, 'innate-sorcery')) advantage.push('Innate Sorcery');
  if (effect(target, 'dancing')) advantage.push('target dancing');
  if (effect(attacker, 'dancing')) disadvantage.push('Irresistible Dance');
  if (effect(attacker, 'mocked')) disadvantage.push(effect(attacker, 'mocked')!.value === 1 ? 'Ray of Enfeeblement' : 'Vicious Mockery');
  if (effect(attacker, 'haunted')) disadvantage.push('Phantasmal Killer');
  if (attacker.effects.some((e) => e.id === 'heated' && e.value === 1)) disadvantage.push('Heat Metal');
  if (attacker.effects.some((e) => e.id === 'cursed' && e.sourceId === target.id)) disadvantage.push('Bestow Curse');
  if (feeble(attacker) && (spec.ability === 'str' || (spec.ability === undefined && spec.melee && attacker.kind === 'monster'))) disadvantage.push(feeble(attacker)!.name);
  if (has(attacker, 'blinded')) disadvantage.push('Blinded');
  if (afraid(enc, attacker)) disadvantage.push('Frightened');
  const sun = sunstruck(enc, attacker);
  if (sun) disadvantage.push(sun);
  if (has(attacker, 'poisoned')) disadvantage.push('Poisoned');
  if (has(attacker, 'prone')) disadvantage.push('Prone');
  if (has(attacker, 'restrained')) disadvantage.push('Restrained');
  if (effect(attacker, 'sapped')) disadvantage.push('Sap');
  if (concealedFrom(enc, attacker, target)) disadvantage.push('unseen target');
  if (effect(target, 'blur')) disadvantage.push('Blur');
  if (inSpellAura(enc, target, 'holy-aura')) disadvantage.push('Holy Aura');
  // Dodge: only against an attacker the creature can see.
  if (effect(target, 'dodge') && !isIncapacitated(target) && effectiveSpeed(target) > 0 && sees(enc, target, attacker)) disadvantage.push('Dodge');
  // Monster traits.
  const traits = attacker.passives;
  if (traits?.packTactics && all(enc).some((c) => c.id !== attacker.id && c.side === attacker.side && adjacent(enc, c, target) && isActive(c) && !isIncapacitated(c))) {
    advantage.push('Pack Tactics');
  }
  if (traits?.bloodFrenzy && target.hp < target.hpMax) advantage.push('Blood Frenzy');
  if (traits?.bloodiedFrenzy && bloodied(attacker)) advantage.push('Bloodied Frenzy');
  if (target.passives?.blurredForm && !isIncapacitated(target)) disadvantage.push('Blurred Form');
  // A Cloak of Displacement shows its wearer a step aside, until something lands; standing still gives the trick away.
  const displaced = traitOf(modsOf(target), 'displacement');
  if (displaced && !effect(target, 'displacement-down') && effectiveSpeed(target) > 0) disadvantage.push(displaced);
  // What the two wear and suffer.
  for (const edges of [edgesFor(modsOf(attacker), attackKind(spec)), edgesFor(modsOf(target), { on: 'attacked', spell: spec.spell === true })]) {
    advantage.push(...edges.advantage);
    disadvantage.push(...edges.disadvantage);
  }
  // A Brutal Strike gives up every Advantage the attack had, not the Reckless Attack's alone.
  return { advantage: spec.brutal ? [] : advantage, disadvantage };
}

/**
 * The cover a target has against this attack. Sharpshooter's ranged weapon
 * attacks pass everything short of Total Cover.
 */
export function attackCover(enc: Encounter, attacker: Combatant, target: Combatant, spec: Pick<AttackSpec, 'melee' | 'weapon' | 'afar' | 'spell'>): Cover {
  if (spec.afar) return 'none';
  // What is shot or thrown does not pass a Wind Wall; a spell does.
  const cover = havened(enc, target, coverOf(enc, attacker, target, spec.melee || spec.spell ? 'way' : 'missile'));
  return cover !== 'total' && !spec.melee && spec.weapon !== undefined && hasFeat(attacker, 'sharpshooter') ? 'none' : cover;
}

/**
 * Makes an attack roll with every rule that touches it: Advantage and
 * Disadvantage from conditions, position and effects, Bless and Bane, long
 * range, cover, Critical Hits and the Shield reaction.
 */
export function rollAttack(
  ctx: Ctx,
  attacker: Combatant,
  target: Combatant,
  spec: AttackSpec,
  options: { opportunity?: boolean; keepHidden?: boolean } = {},
): AttackOutcome {
  const { enc } = ctx;
  if (!spec.melee && spec.range && distanceFeet(enc, attacker, target) > carries(enc, spec.range, spec.weapon)) {
    throw new RuleError('out-of-range', `${target.name} is out of range of ${spec.name}`);
  }
  const cover = attackCover(enc, attacker, target, spec);
  if (cover === 'total') throw new RuleError('no-clear-path', `${target.name} is behind Total Cover from ${attacker.name}`);
  leaveSanctuary(ctx, attacker);
  endDuels(ctx, attacker, [target]);
  if (turnedAway(ctx, attacker, target)) return { hit: false, critical: false, advantage: false, disadvantage: false, total: 0, natural: 0, lost: true };
  const shelter = COVER_BONUS[cover];
  const { advantage, disadvantage } = attackModes(enc, attacker, target, spec, options.opportunity ?? false);
  const nextTo = adjacent(enc, attacker, target);
  const aim = effect(attacker, 'steady-aim') ?? effect(attacker, 'roving-aim');
  const staggered = effect(target, 'staggered');

  if (spec.brutal && disadvantage.length > 0) {
    throw new RuleError('disadvantage', 'A Brutal Strike cannot be made with an attack that has Disadvantage');
  }
  if (disadvantage.length === 0 && wardingFlare(ctx, attacker, target)) disadvantage.push('Warding Flare');
  if (disadvantage.length === 0 && protection(ctx, attacker, target)) disadvantage.push('Protection');
  // Shadowy Dodge: a Gloom Stalker's Reaction gives the attack roll Disadvantage.
  if (disadvantage.length === 0 && hostile(attacker, target) && hasFeature(target, 'shadowy-dodge') && autoOn(target, 'shadowy-dodge') && canReactNow(target) && target.hp > 0 && wants(ctx, target, 'shadowy-dodge', { when: 'attack', by: attacker, target })) {
    target.reactionUsed = true;
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'shadowy-dodge', targets: [attacker.id] });
    disadvantage.push('Shadowy Dodge');
  }
  // Trance of Order: no attack roll against the Sorcerer benefits from Advantage. Elusive: nor against a Rogue that is not Incapacitated.
  if (effect(target, 'trance-of-order') || (hasFeature(target, 'elusive') && !isIncapacitated(target))) advantage.length = 0;
  const mode = combineRollModes(advantage.length > 0, disadvantage.length > 0);
  // Blade Ward: a d4 off every attack roll made against the one it wards.
  const bladeWard = effect(target, 'blade-ward') !== undefined;
  // Sundering Blow: +5 on the next attack roll another creature makes against the one it opened up.
  const sundered = (e: EffectState): boolean => e.id === 'sundered' && e.sourceId !== attacker.id;
  const opened = target.effects.some(sundered) ? [{ label: 'Sundering Blow', value: 5 }] : [];
  const added = (): Named[] => [...extras(ctx, attacker, attackKind(spec)), ...opened, ...(bladeWard ? [{ label: 'Blade Ward', value: -ctx.rng.die(4) }] : [])];
  // The attack roll is its player's to make: the weapon, the target and what is added are on the table first.
  const bonuses = [...rollBonuses(attacker, attackKind(spec), [{ label: 'Attack bonus', value: spec.bonus }]), ...opened, ...(bladeWard ? [{ label: 'Blade Ward', dice: '-1d4' }] : [])];
  const test = testOf(attacker, { roll: 'attack', source: spec.name, target: target.name }, bonuses, advantage, disadvantage);
  playersRoll(ctx, attacker, test);
  let roll = d20(ctx, attacker, mode);
  let result = detail(roll, spec.bonus, added(), advantage, disadvantage);
  // Defensive Duelist: the Armor Class a parry already under way gives against melee attacks.
  const ac = (): number => armorClassOf(target) + shelter + (spec.melee ? (effect(target, 'parrying')?.value ?? 0) : 0);
  // An attack that would miss: a Bardic Inspiration die, then a reroll from Heroic Inspiration or Seeking Spell.
  const wouldHit = (): boolean => roll.natural >= (spec.critOn ?? 20) || (roll.natural !== 1 && result.total >= ac());
  // Lucky: a Luck Point of the target makes an attack that would hit roll a second d20 and keep the lower.
  if (wouldHit() && mode === 'normal' && hostile(attacker, target) && hasFeat(target, 'lucky') && resource(target, 'luck-points') > 0 && autoOn(target, 'lucky') && !isIncapacitated(target) && wants(ctx, target, 'lucky', { when: 'hit', by: attacker, target, left: resource(target, 'luck-points') })) {
    target.resources!['luck-points']! -= 1;
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'lucky', targets: [attacker.id] });
    const again = d20(ctx, attacker, 'normal');
    roll = { mode: 'disadvantage', rolls: [roll.natural, again.natural], natural: Math.min(roll.natural, again.natural) };
    disadvantage.push('Lucky');
    result = detail(roll, spec.bonus, added(), advantage, disadvantage);
  }
  if (!wouldHit() && roll.natural !== 1) {
    const die = luckyDie(ctx, attacker, ac() - result.total, undefined, true);
    if (die) result = withDie(result, die);
  }
  if (!wouldHit() && (inspire(ctx, attacker, result, test) || spec.seek?.())) {
    roll = d20(ctx, attacker, mode);
    result = detail(roll, spec.bonus, added(), advantage, disadvantage);
  }

  if (!wouldHit() && roll.natural !== 1) {
    const die = spec.boost?.(ac() - result.total);
    if (die) result = withDie(result, die);
  }
  if (!wouldHit() && roll.natural !== 1 && guidedStrike(ctx, attacker, target, ac() - result.total)) {
    result = withDie(result, { label: 'Guided Strike', value: 10 });
  }
  // Peerless Skill: a Lore Bard adds a Bardic Inspiration die to an attack roll that missed. The die is spent only if that turns the miss.
  const peerless = hasFeature(attacker, 'peerless-skill') && autoOn(attacker, 'peerless-skill') && resource(attacker, 'bardic-inspiration') > 0 ? attacker.sheet!.inspirationDie || 6 : 0;
  if (!wouldHit() && roll.natural !== 1 && peerless > 0 && ac() - result.total <= peerless && wants(ctx, attacker, 'peerless-skill', { when: 'miss', by: attacker, target, left: resource(attacker, 'bardic-inspiration') })) {
    result = withDie(result, { label: 'Peerless Skill', value: ctx.rng.die(peerless) });
    ctx.events.push({ type: 'feature', combatantId: attacker.id, feature: 'peerless-skill', targets: [target.id] });
    if (wouldHit()) attacker.resources!['bardic-inspiration']! -= 1;
  }
  if (!wouldHit()) {
    const lucky = strokeOfLuck(ctx, attacker, result, test);
    if (lucky) {
      roll = { ...roll, natural: 20 };
      result = lucky;
    }
  }

  // One-shot effects are used up by the attack they apply to, hit or miss.
  removeEffects(ctx, target, (e) => e.id === 'marked' || ((e.id === 'vexed' || e.id === 'studied') && e.sourceId === attacker.id) || (OPENINGS.includes(e.id) && e.sourceId !== attacker.id) || sundered(e));
  removeEffects(ctx, attacker, (e) => e.id === 'sapped' || e.id === 'mocked' || (e.id === 'shadow-step' && spec.melee) || e.id === 'moonlight-step');
  spendNextRollEdges(ctx, attacker);
  // Steady Aim gives Advantage once, but its Speed 0 lasts to the end of the turn.
  if (aim) aim.value = 0;
  // The opening a Stunning Strike leaves is for one attack; the halved Speed stays.
  if (staggered) staggered.value = 0;
  // An attack roll against an enemy keeps a Rage going to the end of the Barbarian's next turn.
  if (hostile(attacker, target)) stoke(ctx, attacker);

  // From within 5 feet any hit is a Critical Hit, a shot as much as a blow.
  const helpless = nextTo && (has(target, 'paralyzed') || has(target, 'unconscious'));
  let critical = roll.natural >= (spec.critOn ?? 20);
  let hit = critical || roll.natural === 20 || (roll.natural !== 1 && result.total >= ac());
  if (hit && roll.natural !== 20 && !critical) {
    const words = spoilAttack(ctx, attacker, target, result.total - ac());
    if (words) {
      result = withDie(result, words);
      hit = result.total >= ac();
    }
  }
  // Combat Inspiration, Defense: the die the target holds goes on its Armor Class against this attack.
  let warded = 0;
  if (hit && roll.natural !== 20 && !critical) {
    warded = inspiredDefense(ctx, attacker, target, result.total - ac());
    hit = result.total >= ac() + warded;
  }
  // Defensive Duelist: a Reaction adds the Proficiency Bonus to the Armor Class against melee attacks, when that turns this hit.
  if (
    hit && roll.natural !== 20 && !critical && spec.melee && hasFeat(target, 'defensive-duelist') && !effect(target, 'parrying') && autoOn(target, 'defensive-duelist') &&
    canReactNow(target) && target.weapons?.some((w) => w.count > 0 && w.def.properties.includes('finesse')) && result.total < ac() + warded + target.proficiencyBonus &&
    wants(ctx, target, 'defensive-duelist', { when: 'hit', by: attacker, target })
  ) {
    target.reactionUsed = true;
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'defensive-duelist', targets: [attacker.id] });
    addEffect(ctx, target, { id: 'parrying', sourceId: target.id, value: target.proficiencyBonus, until: untilStartOfNextTurn(target) });
    hit = false;
  }
  // A monster's Parry: its Reaction adds to its Armor Class against a melee hit, when that turns the hit. Riposte strikes back.
  const parry = target.passives?.parry;
  if (hit && parry && roll.natural !== 20 && !critical && spec.melee && canReactNow(target) && result.total < ac() + warded + parry.bonus && wants(ctx, target, 'monster', { when: 'hit', by: attacker, target, name: parry.riposte ? 'Riposte' : 'Parry' })) {
    target.reactionUsed = true;
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: parry.riposte ? 'Riposte' : 'Parry', targets: [attacker.id] });
    hit = false;
    if (parry.riposte) (ctx.retaliations ??= []).push({ by: target.id, against: attacker.id, parried: true });
  }
  // Whirlwind of Sand: a monster's Reaction to any hit adds to its Armor Class against it, and carries the monster off once the attack is over.
  const whirl = target.passives?.whirl;
  if (hit && whirl && hostile(attacker, target) && canReactNow(target) && wants(ctx, target, 'monster', { when: 'hit', by: attacker, target, name: whirl.name })) {
    target.reactionUsed = true;
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: whirl.name, targets: [attacker.id] });
    warded += whirl.bonus;
    if (roll.natural !== 20 && !critical && result.total < ac() + warded) hit = false;
    (ctx.whirls ??= []).push({ by: target.id, from: attacker.id });
  }
  // Glorious Defense: a Paladin within 10 feet adds its Charisma modifier to the Armor Class with its Reaction, when that turns this hit, and strikes back if it stands next to the attacker.
  if (hit && roll.natural !== 20 && !critical && hostile(attacker, target)) {
    const glory = all(enc).find(
      (c) =>
        !hostile(c, target) && hasFeature(c, 'glorious-defense') && resource(c, 'glorious-defense') > 0 && autoOn(c, 'glorious-defense') && canReactNow(c) && isActive(c) &&
        (c.id === target.id || (within(enc, c, target, 10) && sees(enc, c, target))) && result.total < ac() + warded + Math.max(1, mod(c, 'cha')) &&
        wants(ctx, c, 'glorious-defense', { when: 'hit', by: attacker, target, left: resource(c, 'glorious-defense') }),
    );
    if (glory) {
      glory.reactionUsed = true;
      glory.resources!['glorious-defense']! -= 1;
      ctx.events.push({ type: 'feature', combatantId: glory.id, feature: 'glorious-defense', targets: [target.id] });
      hit = false;
      (ctx.retaliations ??= []).push({ by: glory.id, against: attacker.id, parried: true });
    }
  }
  if (hit && roll.natural !== 20 && reactWithSpell(ctx, target, { when: 'hit', by: attacker, total: result.total - shelter })) {
    hit = false;
    critical = false;
  }
  // Boon of Combat Prowess, Peerless Aim: an attack roll that misses hits instead, once until the attacker's next turn starts.
  if (!hit && hostile(attacker, target) && hasFeat(attacker, 'boon-of-combat-prowess') && oncePerRound(attacker, 'peerless-aim')) {
    hit = true;
    ctx.events.push({ type: 'feature', combatantId: attacker.id, feature: 'peerless-aim', targets: [target.id] });
  }
  // Living Legend, Unerring Strike: once on each of its turns, a weapon attack of the Paladin that misses hits instead.
  if (!hit && spec.weapon && effect(attacker, 'living-legend') && currentId(enc) === attacker.id && oncePerTurn(attacker, 'unerring-strike')) {
    hit = true;
    ctx.events.push({ type: 'feature', combatantId: attacker.id, feature: 'unerring-strike', targets: [target.id] });
  }
  // Illusory Self: an Illusionist's Reaction puts a duplicate in the way, and the attack misses.
  if (hit && hostile(attacker, target) && hasFeature(target, 'illusory-self') && resource(target, 'illusory-self') > 0 && autoOn(target, 'illusory-self') && canReactNow(target) && wants(ctx, target, 'illusory-self', { when: 'hit', by: attacker, target })) {
    hit = false;
    critical = false;
    target.reactionUsed = true;
    target.resources!['illusory-self'] = 0;
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'illusory-self', targets: [attacker.id] });
  }
  // Unbreakable Majesty: the first creature to hit the Bard on a turn makes a Charisma save, or misses instead.
  const majesty = effect(target, 'unbreakable-majesty');
  // (A turn outside the order is a turn of its own.)
  const now = enc.round * 1000 + enc.turnIndex + (enc.interlude ? 500 : 0);
  if (hit && majesty && majesty.value !== now && hostile(attacker, target)) {
    majesty.value = now;
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'unbreakable-majesty', targets: [attacker.id] });
    if (!rollSave(ctx, attacker, 'cha', spellSaveDc(target, 'bard'), { source: 'unbreakable-majesty' })) {
      hit = false;
      critical = false;
    }
  }
  // Mirror Image: a duplicate takes the hit when one of its d6s shows 3 or more.
  const images = effect(target, 'mirror-image');
  if (hit && images && !has(attacker, 'blinded')) {
    const count = images.value ?? 3;
    if (Array.from({ length: count }, () => ctx.rng.die(6)).some((die) => die >= 3)) {
      hit = false;
      critical = false;
      ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'mirror-image', targets: [attacker.id] });
      if (count > 1) images.value = count - 1;
      else removeEffects(ctx, target, (e) => e === images);
    }
  }
  if (hit && helpless) critical = true;
  // Adamantine Armor: a Critical Hit against its wearer is a normal hit.
  if (modsOf(target)?.critProof?.length) critical = false;

  ctx.events.push({
    type: 'attack',
    attackerId: attacker.id,
    targetId: target.id,
    attack: spec.name,
    kind: spec.melee ? 'melee' : 'ranged',
    roll: result,
    armorClass: ac() + warded,
    ...(shelter > 0 ? { cover } : {}),
    hit,
    critical: hit && critical,
    opportunity: options.opportunity ?? false,
  });
  if (!options.keepHidden) reveal(ctx, attacker);
  // The Ready action: what was held back until an enemy attacks.
  for (const c of all(enc)) if (c.readied?.when === 'attacks' && hostile(c, attacker) && !hostile(c, target)) (ctx.retaliations ??= []).push({ by: c.id, against: attacker.id, readied: true });
  // Soul of Vengeance: a creature under a Vow of Enmity that makes an attack roll, hit or miss, is answered by the Paladin's melee attack.
  for (const vow of attacker.effects.filter((e) => e.id === 'vow-of-enmity')) {
    const avenger = enc.combatants[vow.sourceId ?? ''];
    if (avenger && hasFeature(avenger, 'soul-of-vengeance')) (ctx.retaliations ??= []).push({ by: avenger.id, against: attacker.id, avenging: true });
  }
  // Studied Attacks: a miss teaches the Fighter, who has Advantage on its next attack roll against that creature before the end of its next turn.
  if (!hit && hasFeature(attacker, 'studied-attacks') && !target.dead) addEffect(ctx, target, { id: 'studied', sourceId: attacker.id, until: untilEndOfNextTurn(ctx, attacker) });
  // Multiattack Defense: after a hit, the attacker's other attacks against this Hunter this turn have Disadvantage.
  if (hit && target.sheet?.defensiveTactics === 'multiattack-defense') {
    const now = currentId(enc) ?? attacker.id;
    addEffect(ctx, target, { id: 'guarded', sourceId: attacker.id, until: { at: 'end', of: now, turns: 1 } });
  }
  // Fire Shield: flames answer a melee hit from a creature within 5 feet.
  const flames = effect(target, 'fire-shield');
  if (hit && flames && spec.melee && nextTo && !attacker.dead) {
    const type = flames.damageType === 'cold' ? 'fire' : 'cold';
    applyDamage(ctx, attacker, [rollDamage(ctx, { dice: '2d8', type, label: 'Fire Shield' })], { source: 'Fire Shield', sourceId: target.id });
  }
  // Holy Aura: a Fiend or an Undead that lands a melee attack on someone in the aura is blinded by it, unless it saves.
  const holy = hit && spec.melee && HOLY_BLINDS.includes(attacker.creatureType) && !attacker.dead ? inSpellAura(enc, target, 'holy-aura') : undefined;
  if (holy && !rollSave(ctx, attacker, 'con', effect(holy, 'holy-aura')?.dc ?? spellSaveDc(holy), { source: 'holy-aura', against: ['blinded'] })) {
    addCondition(ctx, attacker, { id: 'blinded', source: 'holy-aura', sourceId: holy.id, until: untilEndOfNextTurn(ctx, attacker) });
  }
  // Heated Body: the same answer from a creature of hot metal.
  const heat = target.passives?.heated;
  if (hit && heat && spec.melee && nextTo && !attacker.dead) {
    applyDamage(ctx, attacker, [rollDamage(ctx, { ...heat, label: 'Heated Body' })], { source: 'Heated Body', sourceId: target.id });
  }
  // Armor of Agathys: while its Temporary Hit Points last, the frost bites whoever lands a melee attack.
  const frost = effect(target, 'armor-of-agathys');
  if (hit && frost && spec.melee && target.tempHp > 0 && !attacker.dead) {
    applyDamage(ctx, attacker, [rollDamage(ctx, { dice: String(frost.value ?? 5), type: 'cold', label: 'Armor of Agathys' })], { source: 'Armor of Agathys', sourceId: target.id });
  }
  // Sentinel, Guardian: a hit on someone else opens an Opportunity Attack for a Sentinel next to the attacker.
  if (hit && hostile(attacker, target)) {
    const sentinel = all(enc).find(
      (c) => c.id !== target.id && c.side === target.side && hasFeat(c, 'sentinel') && adjacent(enc, c, attacker) && autoOn(c, 'sentinel') && canReactNow(c) && isActive(c),
    );
    if (sentinel) (ctx.retaliations ??= []).push({ by: sentinel.id, against: attacker.id, guardian: true });
  }
  // Riposte: a Battle Master a melee attack missed answers with its Reaction, once the attack is over.
  if (
    !hit && spec.melee && hostile(attacker, target) && knowsManeuver(target, 'riposte') && superiority(target) !== undefined &&
    autoOn(target, 'riposte') && canReactNow(target) && isActive(target) && adjacent(enc, target, attacker)
  ) {
    (ctx.retaliations ??= []).push({ by: target.id, against: attacker.id, riposte: true });
  }
  return { hit, critical: hit && critical, advantage: roll.mode === 'advantage', disadvantage: roll.mode === 'disadvantage', total: result.total, natural: roll.natural };
}

/* ------------------------------ damage and healing ------------------------------ */

export interface DamageSpec {
  /** Dice expression, flat bonus allowed: "2d6", "1d6+2", "1". */
  dice: string;
  /** Added on top of the dice; not doubled by a Critical Hit. */
  modifier?: number;
  type: DamageType;
  label: string;
  critical?: boolean;
  /** Great Weapon Fighting: a die below this counts as this. */
  minimumDie?: number;
  /** Savage Attacker: roll the dice twice and keep the higher total. */
  rollTwice?: boolean;
  /** Tavern Brawler, Healer: a die that shows a 1 is rolled again, and the new roll stands. */
  rerollOnes?: boolean;
}

export function rollDamage(ctx: Ctx, spec: DamageSpec): DamagePart {
  const expression = parseDice(spec.dice);
  const once = (): { rolls: number[]; total: number } => {
    const rolls: number[] = [];
    let total = 0;
    for (const term of expression.terms) {
      const count = term.count * (spec.critical ? 2 : 1);
      for (let i = 0; i < count; i++) {
        const first = ctx.casting?.maxed ? term.sides : ctx.rng.die(term.sides);
        const face = Math.max(first === 1 && spec.rerollOnes ? ctx.rng.die(term.sides) : first, spec.minimumDie ?? 1);
        rolls.push(face);
        total += term.sign * face;
      }
    }
    return { rolls, total };
  };
  let dice = once();
  if (spec.rollTwice) {
    const second = once();
    if (second.total > dice.total) dice = second;
  }
  const flat = expression.modifier + (spec.modifier ?? 0);
  const text = flat === 0 ? spec.dice : `${spec.dice}${spec.modifier ? (spec.modifier > 0 ? `+${spec.modifier}` : `${spec.modifier}`) : ''}`;
  return { label: spec.label, dice: text, rolls: dice.rolls, total: Math.max(0, dice.total + flat), type: spec.type };
}

export interface DamageOptions {
  source: string;
  sourceId?: string;
  critical?: boolean;
  /** A successful save against a "half on success" effect. */
  halved?: boolean;
  /** The damage comes from an attack roll that hit; Uncanny Dodge can answer it. */
  attackRoll?: boolean;
  /** With `attackRoll`: whether the attack was a melee attack (Deflect Attacks sends it back at different ranges). */
  melee?: boolean;
  /** Elemental Adept: Resistance to these damage types is ignored. */
  pierces?: readonly DamageType[];
  /** Features that added to the damage without dice of their own, for the log. */
  boosts?: readonly string[];
  /** Overchannel's backlash: neither Resistance nor Immunity lessens it. */
  unstoppable?: boolean;
}

/** What the conditions of a creature that was knocked out and spared are named after. */
export const KNOCKED_OUT = 'Knocking Out';

/** Whether the damage being dealt is from an attack that spares, and the target is a creature that can be knocked out. */
const sparing = (ctx: Ctx, target: Combatant, options: DamageOptions): boolean =>
  ctx.sparing !== undefined && ctx.sparing === options.sourceId && !target.conditionImmunities.includes('unconscious');

/**
 * Knocking Out: the creature stays at 1 Hit Point and lies Unconscious. It is
 * out of the fight (`isActive`) and counts as beaten, until it regains Hit
 * Points; more damage kills it.
 */
export function subdue(ctx: Ctx, target: Combatant): void {
  if (target.subdued) return;
  target.subdued = true;
  ctx.events.push({ type: 'knocked_out', combatantId: target.id });
  addCondition(ctx, target, { id: 'unconscious', source: KNOCKED_OUT });
}

/** What the damage that comes over a Warding Bond is called. */
const WARDING_BOND = 'Warding Bond';

/** The caster of the Warding Bond on this creature, while it stands. */
function wardenOf(enc: Encounter, c: Combatant): Combatant | undefined {
  const bond = effect(c, 'warding-bond');
  const warden = bond?.sourceId ? enc.combatants[bond.sourceId] : undefined;
  return warden && warden.id !== c.id && isActive(warden) ? warden : undefined;
}

/** A Warding Bond ends when its caster drops to 0 Hit Points, and when the two are more than 60 feet apart. */
export function strainBonds(ctx: Ctx): void {
  for (const c of all(ctx.enc)) {
    const bond = effect(c, 'warding-bond');
    const warden = bond?.sourceId ? ctx.enc.combatants[bond.sourceId] : undefined;
    if (bond && (!warden || !isActive(warden) || distanceFeet(ctx.enc, c, warden) > 60)) removeEffects(ctx, c, (e) => e === bond);
  }
}

function knockOut(ctx: Ctx, target: Combatant): void {
  target.hp = 0;
  target.stable = false;
  target.deathSaves = { successes: 0, failures: 0 };
  ctx.events.push({ type: 'down', combatantId: target.id });
  addCondition(ctx, target, { id: 'unconscious', source: 'dying' });
  breakConcentration(ctx, target);
  strainBonds(ctx);
}

/**
 * What saps a creature's strength: Disadvantage on Strength-based D20 Tests,
 * and a die off every damage roll it makes. Ray of Enfeeblement, and the
 * Weakening Breath of a gold dragon with the die its stat block names.
 */
export function feeble(c: Combatant): { name: string; die: number } | undefined {
  if (effect(c, 'enfeebled')) return { name: 'Ray of Enfeeblement', die: 8 };
  const breath = effect(c, 'weakened');
  return breath && { name: 'Weakening Breath', die: breath.value ?? 6 };
}

/**
 * Adds levels of Exhaustion to a creature in a fight, or takes them off with
 * a negative number: its rolls and its Speed change with them, and the sixth
 * level kills.
 */
export function tire(ctx: Ctx, target: Combatant, levels: number, from?: 'suffocation'): void {
  const before = target.exhaustion ?? 0;
  const level = Math.max(0, Math.min(DEADLY_EXHAUSTION, before + levels));
  if (level === before) return;
  if (level > 0) target.exhaustion = level;
  else delete target.exhaustion;
  target.mods = exhausted(target.mods ?? {}, level);
  ctx.events.push({ type: 'exhaustion', combatantId: target.id, level, ...(from ? { from } : {}) });
  if (level >= DEADLY_EXHAUSTION && !target.dead) kill(ctx, target);
}

/** Brings a dead creature back with 1 Hit Point, or with as many as the spell or the feature gives. */
export function revive(ctx: Ctx, target: Combatant, source: string, hp = 1): void {
  target.dead = false;
  // One who died of Exhaustion comes back a level short of dying of it again.
  if ((target.exhaustion ?? 0) >= DEADLY_EXHAUSTION) tire(ctx, target, -1);
  target.stable = false;
  target.hp = hp;
  target.deathSaves = { successes: 0, failures: 0 };
  target.conditions = [];
  ctx.events.push({ type: 'heal', targetId: target.id, source, amount: hp, hp, hpMax: target.hpMax });
}

/** Creature types that do not breathe. */
const BREATHLESS: readonly string[] = ['construct', 'elemental', 'ooze', 'undead'];

/** Under water with no way to breathe there: no Swim Speed (what swims is taken to breathe water), no Water Breathing, and a body that needs air. */
export const airless = (enc: Encounter, c: Combatant): boolean =>
  enc.underwater === true && !swimming(c) && !c.dead && effect(c, 'water-breathing') === undefined && !BREATHLESS.includes(c.creatureType);

/** The turns a creature holds its breath: a minute, and one more for each point of its Constitution modifier; half a minute at least. */
export const breathTurns = (c: Combatant): number => Math.max(5, (1 + mod(c, 'con')) * 10);

/** The end of a turn without air: one more turn of held breath, and with none left a level of Exhaustion. */
export function suffocate(ctx: Ctx, c: Combatant): void {
  if (!airless(ctx.enc, c)) return;
  c.breath = (c.breath ?? 0) + 1;
  if (c.breath <= breathTurns(c)) return;
  c.choked = (c.choked ?? 0) + 1;
  tire(ctx, c, 1, 'suffocation');
}

/**
 * Water Breathing, from the spell or the potion: a day of breathing under
 * water. Whoever was out of breath breathes again: the Exhaustion suffocating
 * gave it is gone, and its breath is whole.
 */
export function breatheWater(ctx: Ctx, c: Combatant, by: Combatant): void {
  removeEffects(ctx, c, (e) => e.id === 'water-breathing');
  addEffect(ctx, c, { id: 'water-breathing', sourceId: by.id });
  const choked = c.choked ?? 0;
  delete c.breath;
  delete c.choked;
  if (choked > 0 && !c.dead) tire(ctx, c, -choked);
}

/** Ten minutes of a fight, counted in the turns of this creature. */
export const forTenMinutes = (of: Combatant): Expiry => ({ at: 'start', of: of.id, turns: 100 });

/** The Initiative a turn of Time Stop is filed under among the turns outside the order (`Encounter.extraTurns`): ahead of everyone. */
const AHEAD_OF_ALL = 1000;

/**
 * Time Stop: so many more turns in a row for its caster, before anyone else's
 * (`nextIndex`). No time passes for the others: they answer nothing, with a
 * Reaction or a Legendary Action, until time moves again (`resumeTime`).
 */
export function stopTime(ctx: Ctx, caster: Combatant, turns: number): void {
  const { enc } = ctx;
  if (enc.mode !== 'combat') return;
  resumeTime(ctx, caster);
  addEffect(ctx, caster, { id: 'time-stop', sourceId: caster.id, value: turns });
  enc.extraTurns = [...Array.from({ length: turns }, () => ({ id: caster.id, at: AHEAD_OF_ALL })), ...(enc.extraTurns ?? [])];
  for (const other of all(enc)) if (other.id !== caster.id && !other.dead) addEffect(ctx, other, { id: 'time-stopped', sourceId: caster.id });
}

/** Time moves again: the turns Time Stop had left are gone. */
export function resumeTime(ctx: Ctx, caster: Combatant): void {
  const { enc } = ctx;
  if (!effect(caster, 'time-stop')) return;
  removeEffects(ctx, caster, (state) => state.id === 'time-stop');
  for (const other of all(enc)) removeEffects(ctx, other, (state) => state.id === 'time-stopped' && state.sourceId === caster.id);
  const left = (enc.extraTurns ?? []).filter((turn) => !(turn.id === caster.id && turn.at === AHEAD_OF_ALL));
  if (left.length > 0) enc.extraTurns = left;
  else delete enc.extraTurns;
}

/**
 * Whether what a creature has just done is about a creature other than itself:
 * it aimed at one, or one was hurt, healed, moved, made to roll or put under
 * something by it. Walking up to a creature is not. Time Stop ends on this.
 */
export function touchesOthers(events: readonly CombatEvent[], id: string): boolean {
  return events.some((event) => {
    switch (event.type) {
      case 'attack':
      case 'damage':
      case 'heal':
      case 'temp_hp':
      case 'dominate':
      case 'swallow':
        return event.targetId !== id;
      case 'condition':
        return event.added && event.targetId !== id;
      case 'effect':
        return event.added && event.targetId !== id && event.effect !== 'time-stopped';
      case 'save':
      case 'check':
      case 'fall':
      case 'death':
      case 'down':
      case 'mount':
        return event.combatantId !== id;
      case 'move':
        return event.combatantId !== id;
      case 'spell':
      case 'feature':
      case 'item':
        return event.targets.some((target) => target !== id);
      case 'help':
        return event.targetId !== id;
      default:
        return false;
    }
  });
}

/**
 * A death that comes without damage (Power Word Kill, Divine Word, a
 * creature's killing touch). Death Ward turns one aside and ends. True when
 * the creature died.
 */
export function slay(ctx: Ctx, target: Combatant): boolean {
  if (target.dead) return false;
  if (effect(target, 'death-ward')) {
    removeEffects(ctx, target, (e) => e.id === 'death-ward');
    return false;
  }
  kill(ctx, target);
  return true;
}

export function kill(ctx: Ctx, target: Combatant): void {
  target.hp = 0;
  target.dead = true;
  target.stable = false;
  removeEffects(ctx, target, (e) => FORM_EFFECTS.includes(e.id));
  breakConcentration(ctx, target);
  strainBonds(ctx);
  if (target.actions?.some((action) => action.time === 'death')) (ctx.deaths ??= []).push({ id: target.id, around: neighbours(ctx.enc, target).map((c) => c.id) });
  ctx.events.push({ type: 'death', combatantId: target.id });
  // A Ranger whose quarry dies can move Hunter's Mark to a new creature without casting it again.
  for (const mark of target.effects.filter((e) => e.id === 'hunters-mark')) {
    const ranger = mark.sourceId ? ctx.enc.combatants[mark.sourceId] : undefined;
    if (!ranger || ranger.concentration !== 'hunters-mark') continue;
    addEffect(ctx, ranger, { id: 'mark-free', sourceId: ranger.id, concentrationOf: ranger.id, ...(mark.value !== undefined ? { value: mark.value } : {}) });
  }
  // Hex moves on the same way, from the Warlock's next turn on.
  for (const hex of target.effects.filter((e) => e.id === 'hex')) {
    const warlock = hex.sourceId ? ctx.enc.combatants[hex.sourceId] : undefined;
    if (!warlock || warlock.concentration !== 'hex') continue;
    (warlock.turn.begun ??= []).push('hex');
    addEffect(ctx, warlock, { id: 'hex-free', sourceId: warlock.id, concentrationOf: warlock.id, ...(hex.value !== undefined ? { value: hex.value } : {}) });
  }
  // Vow of Enmity and a beast of ill omen move on to an enemy within 30 feet of the one they belong to.
  for (const mark of target.effects.filter((e) => MOVING_MARKS.includes(e.id))) {
    const owner = mark.sourceId ? ctx.enc.combatants[mark.sourceId] : undefined;
    const next = owner && all(ctx.enc).find((c) => !c.dead && c.hp > 0 && hostile(owner, c) && within(ctx.enc, c, owner, 30) && c.id !== target.id);
    if (next) addEffect(ctx, next, { id: mark.id, sourceId: owner.id });
  }
  target.effects = target.effects.filter((e) => e.id !== 'hunters-mark' && e.id !== 'hex' && !MOVING_MARKS.includes(e.id));
  // A rider that dies comes out of the saddle, and the rider of a mount that dies is on the ground with it.
  unseat(ctx, target);
  jolt(ctx, target, true);
  // What it swallowed gets out of the corpse.
  disgorge(ctx, target);
  // A steed is gone when the one it serves dies.
  for (const other of all(ctx.enc)) if (other.masterId === target.id && other.companion === 'steed') dismiss(ctx, other);
  // A called creature leaves nothing behind.
  if (target.summoned) dismiss(ctx, target);
}

/** Extra Fire damage burning oil deals. */
const OIL_BURN = 5;

/** Energy Redirection: how far it reaches, and the dice of what it sends. */
const REDIRECTION_FEET = 60;
const REDIRECTION_DICE = '2d12';

/**
 * Boon of Energy Resistance, Energy Redirection: a creature that takes damage
 * of a type its boon covers uses its Reaction to send that energy at the
 * nearest enemy it sees within 60 feet: a Dexterity save, or 2d12 plus the
 * Constitution modifier.
 */
function redirectEnergy(ctx: Ctx, target: Combatant, byType: ReadonlyMap<DamageType, number>): void {
  if (!hasFeat(target, 'boon-of-energy-resistance') || !isActive(target) || !autoOn(target, 'energy-redirection') || !canReactNow(target)) return;
  const type = [...byType].find(([type, total]) => total > 0 && target.sheet!.energyResistances?.includes(type))?.[0];
  if (!type) return;
  const feet = (c: Combatant): number => distanceFeet(ctx.enc, target, c);
  const [foe] = all(ctx.enc)
    .filter((c) => hostile(target, c) && isAlive(c) && feet(c) <= REDIRECTION_FEET && sees(ctx.enc, target, c) && coverOf(ctx.enc, target, c) !== 'total')
    .sort((a, b) => feet(a) - feet(b));
  if (!foe || !wants(ctx, target, 'energy-redirection', { when: 'hurt', target })) return;
  target.reactionUsed = true;
  ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'energy-redirection', targets: [foe.id] });
  if (rollSave(ctx, foe, 'dex', 8 + mod(target, 'con') + target.proficiencyBonus, { source: 'energy-redirection', from: target.id })) return;
  const part = rollDamage(ctx, { dice: REDIRECTION_DICE, modifier: mod(target, 'con'), type, label: 'Energy Redirection' });
  applyDamage(ctx, foe, [part], { source: 'Energy Redirection', sourceId: target.id });
}

/** Applies rolled damage: resistances, Temporary Hit Points, Concentration, dropping to 0 and dying. */
export function applyDamage(ctx: Ctx, target: Combatant, parts: DamagePart[], options: DamageOptions): number {
  if (target.dead) return 0;
  // Oil: the first Fire damage a creature covered in it takes burns for 5 more.
  const oiled = effect(target, 'oiled');
  if (oiled && parts.some((part) => part.type === 'fire' && part.total > 0)) {
    removeEffects(ctx, target, (e) => e === oiled);
    parts = [...parts, { label: 'Oil', dice: String(OIL_BURN), rolls: [], total: OIL_BURN, type: 'fire' }];
  }
  const adjustments = new Set<DamageAdjustment>();
  const soaks = new Set<string>();
  const resists = (type: DamageType): boolean =>
    resistsType(target, type) ||
    // Under water everything shrugs off half of what fire does.
    (type === 'fire' && ctx.enc.underwater === true) ||
    (WARDED_DAMAGE.includes(type) && inAura(ctx.enc, target, 'aura-of-warding') !== undefined) ||
    // Aura of Life and Aura of Purity: the caster and its allies within 30 feet of it.
    (type === 'necrotic' && inSpellAura(ctx.enc, target, 'aura-of-life') !== undefined) ||
    (type === 'poison' && inSpellAura(ctx.enc, target, 'aura-of-purity') !== undefined) ||
    // Nature's Sanctuary: the Druid's allies in it have the Resistance of its Nature's Ward.
    wardOf(sanctuaryOf(ctx.enc, target), target) === type ||
    // Spell Resistance: an Abjurer has Resistance to what a spell being cast does to it.
    (ctx.casting !== undefined && hasFeature(target, 'spell-resistance')) ||
    // Boon of the Night Spirit, Shadowy Form: in Dim Light or Darkness, Resistance to all but Psychic and Radiant damage.
    (type !== 'psychic' && type !== 'radiant' && hasFeat(target, 'boon-of-the-night-spirit') && inShadow(ctx.enc, target));
  // Boon of Irresistible Offense, Overcome Defenses: the Bludgeoning, Piercing and Slashing damage its bearer deals ignores Resistance.
  const dealer = ctx.enc.combatants[options.sourceId ?? ''];
  const overcomes = dealer !== undefined && hasFeat(dealer, 'boon-of-irresistible-offense');
  const rolled = parts.reduce((total, part) => total + part.total, 0);
  // Shield Master, Interpose Shield: a Dexterity save made for half damage, and a Reaction, mean no damage at all.
  const made = ctx.lastSave;
  if (
    options.halved && made?.id === target.id && made.ability === 'dex' && made.success && hasFeat(target, 'shield-master') && target.hasShield &&
    autoOn(target, 'interpose-shield') && canReactNow(target) && rolled > 1 && wants(ctx, target, 'interpose-shield', { when: 'damage', target, amount: Math.floor(rolled / 2) })
  ) {
    target.reactionUsed = true;
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'interpose-shield', targets: [] });
    return 0;
  }
  const byType = new Map<DamageType, number>();
  for (const part of parts) byType.set(part.type, (byType.get(part.type) ?? 0) + part.total);
  // Superior Hunter's Defense: a Reaction gives Resistance to the damage that hurts most, and to more of its type until the turn ends.
  if (hasFeature(target, 'superior-hunters-defense') && autoOn(target, 'superior-hunters-defense') && target.hp > 0 && canReactNow(target)) {
    const [type, worst = 0] = [...byType].filter(([type]) => !resists(type) && !target.immunities.includes(type)).sort((a, b) => b[1] - a[1])[0] ?? [];
    if (type !== undefined && (worst >= 10 || worst >= target.hp) && wants(ctx, target, 'superior-hunters-defense', { when: 'damage', by: dealer, target, amount: worst })) {
      target.reactionUsed = true;
      ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'superior-hunters-defense', targets: [] });
      addEffect(ctx, target, { id: 'hunters-defense', sourceId: target.id, damageType: type, until: untilEndOfTurn(ctx.enc.combatants[currentId(ctx.enc) ?? ''] ?? target) });
    }
  }
  // Heavy Armor Master: an attack's Bludgeoning, Piercing and Slashing damage is lowered by the Proficiency Bonus.
  let armor = options.attackRoll && target.heavyArmor && hasFeat(target, 'heavy-armor-master') ? target.proficiencyBonus : 0;
  let amount = 0;
  // Lightning Absorption and its like: the damage heals instead.
  let absorbed = 0;
  for (const [type, value] of byType) {
    let dealt = value;
    // A Ring of Warmth takes its dice off Cold damage before anything halves it, and so does the Resistance cantrip, once a turn.
    for (const soak of modsOf(target)?.soaks ?? []) {
      if (dealt === 0 || !soak.types.includes(type) || (soak.once && !oncePerTurn(target, `soak:${soak.label}`))) continue;
      dealt = Math.max(0, dealt - rollDamage(ctx, { dice: soak.dice, type, label: soak.label }).total);
      adjustments.add('reduced');
      soaks.add(soak.label);
    }
    if (armor > 0 && WEAPON_TYPES.includes(type)) {
      const off = Math.min(armor, dealt);
      dealt -= off;
      armor -= off;
      if (off > 0) {
        adjustments.add('reduced');
        soaks.add('Heavy Armor Master');
      }
    }
    if (options.halved) {
      dealt = Math.floor(dealt / 2);
      adjustments.add('halved');
    }
    if (target.passives?.absorbs === type) {
      absorbed += dealt;
      dealt = 0;
      adjustments.add('immunity');
    } else if (!options.unstoppable && (target.immunities.includes(type) || (type === 'thunder' && inSilence(ctx.enc, target)))) {
      // Thunder damage does not reach into Silence.
      dealt = 0;
      adjustments.add('immunity');
    } else {
      if (resists(type) && !options.pierces?.includes(type) && !options.unstoppable && !(overcomes && WEAPON_TYPES.includes(type))) {
        dealt = Math.floor(dealt / 2);
        adjustments.add('resistance');
      }
      if (target.vulnerabilities.includes(type)) {
        dealt *= 2;
        adjustments.add('vulnerability');
      }
    }
    amount += dealt;
  }

  if (absorbed > 0) heal(ctx, target, absorbed, { source: 'Absorption' });
  // Regeneration stops for a turn after damage of the types that sear the creature.
  if (target.passives?.regeneration?.stoppedBy?.some((type) => (byType.get(type) ?? 0) > 0)) {
    addEffect(ctx, target, { id: 'no-regeneration', sourceId: target.id, until: untilEndOfNextTurn(ctx, target) });
  }
  const source = options.sourceId ? ctx.enc.combatants[options.sourceId] : undefined;
  // Ray of Enfeeblement takes 1d8 off everything its target deals, and a Weakening Breath its own die.
  const weak = source && amount > 0 ? feeble(source) : undefined;
  if (weak) {
    amount = Math.max(0, amount - ctx.rng.die(weak.die));
    adjustments.add('reduced');
    soaks.add(weak.name);
  }
  // Bastion of Law: the ward's d8s come off the damage, one at a time, while any is left.
  const ward = effect(target, 'bastion-of-law');
  if (ward && amount > 0) {
    let left = ward.value ?? 0;
    for (; left > 0 && amount > 0; left -= 1) amount = Math.max(0, amount - ctx.rng.die(8));
    adjustments.add('reduced');
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'bastion-of-law', targets: [] });
    if (left > 0) ward.value = left;
    else removeEffects(ctx, target, (e) => e === ward);
  }
  if (amount > 0) {
    const left = arcaneWard(ctx, target, amount);
    if (left < amount) adjustments.add('reduced');
    amount = left;
  }
  // Interception: a friend next to the target takes 1d10 + its Proficiency Bonus off a hit with its Reaction.
  if (options.attackRoll && source && (amount >= 5 || (amount > 0 && amount >= target.hp))) {
    const friend = all(ctx.enc).find(
      (c) =>
        c.side === target.side && hasStyle(c, 'interception') && beside(ctx.enc, c, target) && sees(ctx.enc, c, source) && autoOn(c, 'interception') && canReactNow(c) && isActive(c) &&
        (c.hasShield || (c.weapons ?? []).some((w) => w.count > 0)) && wants(ctx, c, 'interception', { when: 'damage', by: source, target, amount }),
    );
    if (friend) {
      friend.reactionUsed = true;
      amount = Math.max(0, amount - (ctx.rng.die(10) + friend.proficiencyBonus));
      adjustments.add('reduced');
      ctx.events.push({ type: 'feature', combatantId: friend.id, feature: 'interception', targets: [target.id] });
    }
  }
  // Protective Field: a Psi Warrior within 30 feet takes a Psionic Energy Die and its Intelligence modifier off the damage with its Reaction.
  if (amount >= 5 || (amount > 0 && amount >= target.hp)) {
    const shielding = all(ctx.enc).find(
      (c) => !hostile(c, target) && psiWarrior(c) && resource(c, 'psionic-dice') > 0 && autoOn(c, 'protective-field') && canReactNow(c) && isActive(c) && (c.id === target.id || (within(ctx.enc, c, target, 30) && sees(ctx.enc, c, target))) &&
        wants(ctx, c, 'protective-field', { when: 'damage', by: source, target, amount, left: resource(c, 'psionic-dice') }),
    );
    if (shielding) {
      shielding.reactionUsed = true;
      shielding.resources!['psionic-dice']! -= 1;
      amount = Math.max(0, amount - Math.max(1, ctx.rng.die(shielding.sheet?.psionicDie ?? 6) + mod(shielding, 'int')));
      adjustments.add('reduced');
      soaks.add('Protective Field');
      ctx.events.push({ type: 'feature', combatantId: shielding.id, feature: 'protective-field', targets: [target.id] });
    }
  }
  const canReact = canReactNow(target);
  // Beguiling Defenses: an Archfey Warlock halves a heavy hit, and the attacker saves or takes as much Psychic damage.
  if (
    options.attackRoll && source && canReact && !target.reactionUsed && hasFeature(target, 'beguiling-defenses') &&
    resource(target, 'beguiling-defenses') > 0 && autoOn(target, 'beguiling-defenses') && sees(ctx.enc, target, source) && (amount >= 10 || amount >= target.hp) &&
    wants(ctx, target, 'beguiling-defenses', { when: 'damage', by: source, target, amount, left: resource(target, 'beguiling-defenses') })
  ) {
    target.reactionUsed = true;
    target.resources!['beguiling-defenses']! -= 1;
    amount = Math.floor(amount / 2);
    adjustments.add('halved');
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'beguiling-defenses', targets: [source.id] });
    if (amount > 0 && !rollSave(ctx, source, 'wis', spellSaveDc(target, 'warlock'), { source: 'beguiling-defenses' })) {
      applyDamage(ctx, source, [{ dice: String(amount), rolls: [], total: amount, type: 'psychic', label: 'Beguiling Defenses' }], { source: 'Beguiling Defenses', sourceId: target.id });
    }
  }
  // Stone's Endurance: a Reaction that shrugs off part of a heavy blow.
  if (amount >= 5 && canReact && hasTrait(target, 'stones-endurance') && resource(target, 'giant-ancestry') > 0) {
    target.resources!['giant-ancestry']! -= 1;
    target.reactionUsed = true;
    amount = Math.max(0, amount - (ctx.rng.die(12) + mod(target, 'con')));
    adjustments.add('reduced');
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'stones-endurance', targets: [] });
  }

  // Uncanny Dodge: a Reaction that halves the damage of an attack that hit.
  if (
    options.attackRoll && amount > 0 && canReact && !target.reactionUsed && hasFeature(target, 'uncanny-dodge') &&
    target.settings?.autoUncannyDodge !== false && (amount >= 8 || amount >= target.hp) &&
    !(source && !sees(ctx.enc, target, source)) && wants(ctx, target, 'autoUncannyDodge', { when: 'damage', by: source, target, amount })
  ) {
    target.reactionUsed = true;
    amount = Math.floor(amount / 2);
    adjustments.add('halved');
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'uncanny-dodge', targets: source ? [source.id] : [] });
  }

  // Parry: a Battle Master's Reaction takes a Superiority Die + its Strength or Dexterity modifier off a melee hit.
  if (
    options.attackRoll && options.melee && amount > 0 && canReact && !target.reactionUsed && knowsManeuver(target, 'parry') &&
    superiority(target) !== undefined && autoOn(target, 'parry') && (amount >= 5 || amount >= target.hp) && wants(ctx, target, 'parry', { when: 'damage', by: source, target, amount })
  ) {
    target.reactionUsed = true;
    amount = Math.max(0, amount - (rollSuperiority(ctx, target, 'parry', source ? [source.id] : []) + Math.max(mod(target, 'str'), mod(target, 'dex'))));
    adjustments.add('reduced');
  }

  // Deflect Attacks: a Reaction that takes 1d10 + Dexterity modifier + Monk level off a hit with a weapon's damage. Deflect Energy: off a hit of any damage.
  const weaponDamage = (part: DamagePart): boolean => part.type === 'bludgeoning' || part.type === 'piercing' || part.type === 'slashing';
  const physical = hasFeature(target, 'deflect-energy') || parts.some(weaponDamage);
  if (
    options.attackRoll && physical && amount > 0 && canReact && !target.reactionUsed && hasFeature(target, 'deflect-attacks') &&
    target.settings?.autoDeflectAttacks !== false && (amount >= 4 || amount >= target.hp) && wants(ctx, target, 'autoDeflectAttacks', { when: 'damage', by: source, target, amount })
  ) {
    target.reactionUsed = true;
    amount = Math.max(0, amount - (ctx.rng.die(10) + mod(target, 'dex') + levelAs(target, 'monk')));
    adjustments.add('reduced');
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'deflect-attacks', targets: source ? [source.id] : [] });
    // With the damage gone, 1 Focus Point sends the attack back.
    const inReach = source !== undefined && !source.dead && (options.melee === false ? distanceFeet(ctx.enc, target, source) <= 60 : adjacent(ctx.enc, target, source));
    if (amount === 0 && inReach && resource(target, 'focus') > 0) {
      target.resources!['focus']! -= 1;
      if (!rollSave(ctx, source, 'dex', monkDc(target), { source: 'deflect-attacks' })) {
        const type = (parts.find(weaponDamage) ?? parts[0]!).type;
        const back = rollDamage(ctx, { dice: `2d${target.sheet?.martialArtsDie || 6}`, modifier: mod(target, 'dex'), type, label: 'Deflect Attacks' });
        applyDamage(ctx, source, [back], { source: 'Deflect Attacks', sourceId: target.id });
      }
    }
  }

  if (amount > 0 && source && source.id !== target.id) unveil(ctx, source);
  if (amount > 0 && traitOf(modsOf(target), 'displacement')) addEffect(ctx, target, { id: 'displacement-down', sourceId: target.id, until: untilStartOfNextTurn(target) });
  const tempHpLost = Math.min(target.tempHp, amount);
  target.tempHp -= tempHpLost;
  // The frost of Armor of Agathys and the form of a Polymorph are gone with the last of their Temporary Hit Points.
  if (tempHpLost > 0 && target.tempHp === 0) endOn(ctx, target, (e) => e.id === 'armor-of-agathys' || e.id === 'polymorph');
  let toHp = amount - tempHpLost;
  const hpBefore = target.hp;
  // Death Ward: the first time the creature would drop to 0 Hit Points, it drops to 1 instead and the spell ends.
  if (hpBefore > 0 && toHp >= hpBefore && effect(target, 'death-ward')) {
    toHp = hpBefore - 1;
    removeEffects(ctx, target, (e) => e.id === 'death-ward');
  }
  // Knocking Out: a melee attack meant to spare leaves the creature it would drop at 1 Hit Point.
  const spared = hpBefore > 0 && toHp >= hpBefore && sparing(ctx, target, options);
  if (spared) toHp = hpBefore - 1;
  target.hp = Math.max(0, hpBefore - toHp);
  ctx.events.push({
    type: 'damage',
    targetId: target.id,
    ...(options.sourceId ? { sourceId: options.sourceId } : {}),
    source: options.source,
    parts,
    ...(options.boosts?.length ? { boosts: [...new Set(options.boosts)] } : {}),
    ...(soaks.size > 0 ? { soaks: [...soaks] } : {}),
    rolled,
    amount,
    adjustments: [...adjustments],
    tempHpLost,
    hp: target.hp,
    hpMax: target.hpMax,
  });
  if (amount <= 0) return 0;
  if (source && source.id !== target.id) leaveSanctuary(ctx, source);
  // What a swallowed creature does to the one it is inside adds up over the turn.
  if (source?.inside?.on === target.id) target.gnawed = (target.gnawed ?? 0) + amount;
  // Warding Bond: whoever bound itself to the creature takes the same damage, of the kind that did the most of it.
  const warden = options.source === WARDING_BOND ? undefined : wardenOf(ctx.enc, target);
  if (warden) {
    const type = [...byType].reduce((most, entry) => (entry[1] > most[1] ? entry : most))[0];
    applyDamage(ctx, warden, [{ dice: String(amount), rolls: [], total: amount, type, label: WARDING_BOND }], { source: WARDING_BOND, ...(options.sourceId ? { sourceId: options.sourceId } : {}) });
  }
  // Thought Shield: Psychic damage dealt to the Warlock comes back on whoever dealt it.
  if (source && source.id !== target.id && !source.dead && options.source !== 'Thought Shield' && hasFeature(target, 'thought-shield') && parts.every((part) => part.type === 'psychic')) {
    applyDamage(ctx, source, [{ dice: String(amount), rolls: [], total: amount, type: 'psychic', label: 'Thought Shield' }], { source: 'Thought Shield', sourceId: target.id });
  }

  removeConditions(ctx, target, (s) => s.endsOnDamage === true);
  removeEffects(ctx, target, (e) => e.id === 'turned' || e.id === 'abjured');
  if (hpBefore > 0 && target.hp === 0 && source) darkBlessing(ctx, target, source);

  if (hpBefore === 0) {
    // Damage while dying: a failed Death Saving Throw, two on a Critical Hit; massive damage kills.
    if (toHp >= target.hpMax) kill(ctx, target);
    else if (target.kind === 'character') {
      target.stable = false;
      target.deathSaves.failures += options.critical ? 2 : 1;
      if (target.deathSaves.failures >= 3) kill(ctx, target);
    }
  } else if (target.hp === 0) {
    const overflow = toHp - hpBefore;
    // Undead Fortitude: a Constitution save (DC 5 + the damage) leaves the creature at 1 Hit Point, unless the damage is Radiant or from a Critical Hit.
    const lingers =
      target.passives?.undeadFortitude && !options.critical && !byType.has('radiant') && rollSave(ctx, target, 'con', 5 + amount, { source: 'Undead Fortitude' });
    if (lingers) {
      target.hp = 1;
      ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'Undead Fortitude', targets: [] });
    } else if (target.kind === 'monster' || overflow >= target.hpMax) kill(ctx, target);
    else if (hasTrait(target, 'relentless-endurance') && resource(target, 'relentless-endurance') > 0) {
      target.resources!['relentless-endurance'] = 0;
      target.hp = 1;
      ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'relentless-endurance', targets: [] });
    } else if (hasFeature(target, 'undying-sentinel') && resource(target, 'undying-sentinel') > 0) {
      // Undying Sentinel: 1 Hit Point instead, and three times the Paladin's level on top.
      target.resources!['undying-sentinel'] = 0;
      target.hp = 1;
      ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'undying-sentinel', targets: [] });
      heal(ctx, target, 3 * levelAs(target, 'paladin'), { source: 'Undying Sentinel', sourceId: target.id });
    } else if (hasFeat(target, 'boon-of-recovery') && resource(target, 'last-stand') > 0) {
      // Boon of Recovery, Last Stand: 1 Hit Point instead, and half the Hit Point maximum on top.
      target.resources!['last-stand'] = 0;
      target.hp = 1;
      ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'last-stand', targets: [] });
      heal(ctx, target, Math.floor(target.hpMax / 2), { source: 'Last Stand', sourceId: target.id });
    } else if (relentlessRage(ctx, target)) {
      target.hp = Math.min(target.hpMax, 2 * levelAs(target, 'barbarian'));
    } else if (strengthOfTheGrave(ctx, target, toHp)) {
      target.hp = Math.min(target.hpMax, Math.max(1, mod(target, 'cha') + levelAs(target, 'sorcerer')));
    } else {
      const zealot = divineRescue(ctx, target);
      if (zealot) target.hp = Math.min(target.hpMax, levelAs(zealot, 'barbarian'));
      else knockOut(ctx, target);
    }
  } else if (spared) {
    subdue(ctx, target);
  } else if (target.concentration && toHp + tempHpLost > 0 && !(target.concentration === 'hunters-mark' && hasFeature(target, 'relentless-hunter'))) {
    // Relentless Hunter: damage does not break a Ranger's Concentration on Hunter's Mark.
    const dc = Math.min(30, Math.max(10, Math.floor(amount / 2)));
    // Mage Slayer: the creature it hurts keeps its Concentration with Disadvantage.
    const kept = rollSave(ctx, target, 'con', dc, { source: 'concentration', ...(source && hasFeat(source, 'mage-slayer') ? { disadvantage: 'Mage Slayer' } : {}) });
    if (kept) ctx.events.push({ type: 'concentration', combatantId: target.id, spell: target.concentration, kept: true });
    else breakConcentration(ctx, target);
  }

  redirectEnergy(ctx, target, byType);

  // Retaliation: a Berserker hurt by a creature within 5 feet answers with a melee attack, once the blow has landed.
  if (
    source && !source.dead && hostile(source, target) && isActive(target) && !target.reactionUsed && hasFeature(target, 'retaliation') &&
    target.settings?.autoRetaliation !== false && adjacent(ctx.enc, target, source)
  ) {
    (ctx.retaliations ??= []).push({ by: target.id, against: source.id });
  }

  // Some spells let their target fight free again whenever it is hurt.
  for (const state of [...target.conditions]) {
    if (!state.saveOnDamage || !state.save || !target.conditions.includes(state) || !isAlive(target) || (state.lures && options.sourceId === state.sourceId)) continue;
    const advantage = state.saveOnDamage === 'advantage' ? { advantage: 'hurt' } : {};
    if (rollSave(ctx, target, state.save.ability, state.save.dc, { source: state.source, against: [state.id], ...advantage })) {
      removeConditions(ctx, target, (s) => s.source === state.source && s.sourceId === state.sourceId);
    }
  }

  if (amount > 0) {
    // Calm Emotions: the indifference is over for whoever is hurt, and for whoever sees one of its side hurt.
    for (const ally of all(ctx.enc)) {
      if (ally.side === target.side) removeConditions(ctx, ally, (state) => state.source === 'calm-emotions' && state.id === 'incapacitated');
    }
    // Compelled Duel: an ally of the challenger has hurt the one it challenged.
    const duel = target.effects.find((state) => state.id === 'compelled-duel');
    const challenger = duel?.sourceId ? ctx.enc.combatants[duel.sourceId] : undefined;
    if (challenger && source && source.id !== challenger.id && !hostile(source, challenger)) endOn(ctx, target, (state) => state === duel);
  }

  if (source) reactWithSpell(ctx, target, { when: 'damaged', by: source, amount });

  // Fount of Moonlight: a Reaction that blinds a creature in sight within 60 feet that has just hurt the caster, unless it makes a Constitution save.
  const fount = effect(target, 'fount-of-moonlight');
  if (
    fount && source && !source.dead && amount > 0 && hostile(source, target) && isActive(target) && canReactNow(target) && !has(source, 'blinded') &&
    distanceFeet(ctx.enc, target, source) <= FOUNT_FEET && sees(ctx.enc, target, source)
  ) {
    target.reactionUsed = true;
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'Fount of Moonlight', targets: [source.id] });
    if (!rollSave(ctx, source, 'con', fount.dc ?? 10, { source: 'fount-of-moonlight', against: ['blinded'] })) {
      addCondition(ctx, source, { id: 'blinded', source: 'fount-of-moonlight', sourceId: target.id, until: untilEndOfNextTurn(ctx, target) });
    }
  }

  // Storm's Thunder: a Reaction that answers damage from a creature within 60 feet.
  if (
    source && !source.dead && source.id !== target.id && isActive(target) && !target.reactionUsed &&
    hasTrait(target, 'storms-thunder') && resource(target, 'giant-ancestry') > 0 &&
    distanceFeet(ctx.enc, target, source) <= 60
  ) {
    target.resources!['giant-ancestry']! -= 1;
    target.reactionUsed = true;
    ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'storms-thunder', targets: [source.id] });
    const part = rollDamage(ctx, { dice: '1d8', type: 'thunder', label: "Storm's Thunder" });
    applyDamage(ctx, source, [part], { source: "Storm's Thunder", sourceId: target.id });
  }
  return amount;
}

const isAlive = (c: Combatant): boolean => !c.dead && c.hp > 0;

/** Dark One's Blessing: Temporary Hit Points when the Warlock, or someone else next to it, drops an enemy to 0 Hit Points. */
function darkBlessing(ctx: Ctx, fallen: Combatant, by: Combatant): void {
  for (const warlock of all(ctx.enc)) {
    if (!hasFeature(warlock, 'dark-ones-blessing') || !hostile(warlock, fallen) || !isAlive(warlock)) continue;
    if (warlock.id !== by.id && !within(ctx.enc, warlock, fallen, 10)) continue;
    grantTempHp(ctx, warlock, Math.max(1, mod(warlock, 'cha') + levelAs(warlock, 'warlock')), "Dark One's Blessing");
  }
}

/**
 * Relentless Rage: a raging Barbarian that would drop to 0 Hit Points makes a
 * Constitution save, DC 10 and 5 higher for each earlier try since a rest, to
 * stay up instead.
 */
/** Effects on an enemy that find a new one when it dies. */
const MOVING_MARKS: readonly EffectId[] = ['vow-of-enmity', 'ill-omen'];

/**
 * Strength of the Grave: a Shadow Sorcerer that would drop to 0 Hit Points
 * makes a Charisma save against 5 + the damage, and stays up on a success.
 * Once it has worked, not again before a Long Rest.
 */
function strengthOfTheGrave(ctx: Ctx, target: Combatant, damage: number): boolean {
  if (!hasFeature(target, 'power-of-shadow') || resource(target, 'power-of-shadow') < 1) return false;
  ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'power-of-shadow', targets: [] });
  if (!rollSave(ctx, target, 'cha', 5 + damage, { source: 'strength-of-the-grave' })) return false;
  target.resources!['power-of-shadow'] = 0;
  return true;
}

/**
 * Rage of the Gods: a Zealot in its divine form within 30 feet spends its
 * Reaction and a use of Rage, and the creature that would drop to 0 Hit Points
 * has as many as the Zealot's level instead. The Zealot itself among them.
 */
function divineRescue(ctx: Ctx, target: Combatant): Combatant | undefined {
  const zealot = all(ctx.enc).find(
    (c) => !hostile(c, target) && effect(c, 'rage-of-the-gods') !== undefined && resource(c, 'rage') > 0 && (c.id === target.id ? !c.reactionUsed : canReactNow(c) && isActive(c)) && distanceFeet(ctx.enc, c, target) <= 30,
  );
  if (!zealot) return undefined;
  zealot.reactionUsed = true;
  zealot.resources!['rage']! -= 1;
  ctx.events.push({ type: 'feature', combatantId: zealot.id, feature: 'rage-of-the-gods', targets: [target.id] });
  return zealot;
}

function relentlessRage(ctx: Ctx, target: Combatant): boolean {
  if (!raging(target) || !hasFeature(target, 'relentless-rage') || resource(target, 'relentless-rage') < 1) return false;
  const dc = 10 + 5 * (RELENTLESS_RAGE_USES - resource(target, 'relentless-rage'));
  target.resources!['relentless-rage']! -= 1;
  ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'relentless-rage', targets: [] });
  return rollSave(ctx, target, 'con', dc, { source: 'relentless-rage' });
}

/** Lays a curse on the creature. One it bears already is not laid twice. */
export function curse(ctx: Ctx, target: Combatant, id: CurseId, source: string): void {
  if (target.dead || target.curses?.some((held) => held.id === id)) return;
  target.curses = [...(target.curses ?? []), { id, source }];
  ctx.events.push({ type: 'curse', combatantId: target.id, curse: id, source });
}

/** There is a curse to lift from the creature: one it bears, or its bond with a cursed item. */
export const accursed = (target: Combatant): boolean => (target.curses?.length ?? 0) > 0 || (target.cursedBonds?.length ?? 0) > 0;

/** Lifts every curse from the creature and breaks its bond with every cursed item it is attuned to (`applyCombatant` ends the Attunement). */
export function uncurse(ctx: Ctx, target: Combatant): void {
  if (!accursed(target)) return;
  const bonds = target.cursedBonds ?? [];
  const lifted = [...(target.curses ?? []).map((held) => CURSES[held.id].name), ...bonds.map((bond) => bond.name)];
  if (bonds.length > 0) target.unbound = [...(target.unbound ?? []), ...bonds.map((bond) => bond.key)];
  delete target.curses;
  delete target.cursedBonds;
  ctx.events.push({ type: 'uncurse', combatantId: target.id, lifted });
}

/** Hit Points out of one pool, to whoever among these is hurt worst first (Mass Heal, Clockwork Cavalcade). */
export function mendWorst(ctx: Ctx, healer: Combatant, among: readonly Combatant[], pool: number, source: string): void {
  let left = pool;
  for (const mended of among.filter((c) => !c.dead && c.hp < c.hpMax).sort((a, b) => a.hp / a.hpMax - b.hp / b.hpMax)) {
    const given = Math.min(left, mended.hpMax - mended.hp);
    if (given < 1) break;
    heal(ctx, mended, given, { source, sourceId: healer.id });
    left -= given;
  }
}

export function heal(ctx: Ctx, target: Combatant, amount: number, options: { source: string; sourceId?: string }): number {
  if (target.dead || amount <= 0) return 0;
  // Chill Touch, Mummy Rot: nothing heals it, and the table is told.
  if (effect(target, 'no-healing') || bears(target, 'noHealing')) {
    unmoved(ctx, target, 'healing', options.source);
    return 0;
  }
  const before = target.hp;
  // Boon of Fortitude, Fortified Health: the Constitution modifier on top, once until the creature's next turn starts.
  const fortified = hasFeat(target, 'boon-of-fortitude') && mod(target, 'con') > 0 && (ctx.enc.mode !== 'combat' || oncePerRound(target, 'fortified-health')) ? mod(target, 'con') : 0;
  target.hp = Math.min(target.hpMax, target.hp + amount + fortified);
  if (before === 0 && target.hp > 0) {
    target.stable = false;
    target.deathSaves = { successes: 0, failures: 0 };
    removeConditions(ctx, target, (s) => s.source === 'dying' && s.id === 'unconscious');
  }
  // A creature that was knocked out comes to when it regains Hit Points; it is still Prone.
  if (target.subdued && target.hp > before) {
    delete target.subdued;
    removeConditions(ctx, target, (s) => s.source === KNOCKED_OUT && s.id === 'unconscious');
  }
  ctx.events.push({
    type: 'heal',
    targetId: target.id,
    ...(options.sourceId ? { sourceId: options.sourceId } : {}),
    source: options.source,
    amount: target.hp - before,
    hp: target.hp,
    hpMax: target.hpMax,
  });
  const healed = target.hp - before;
  // Life Bond: an Otherworldly Steed within 5 feet has the same Hit Points back when a spell of level 1 or higher heals its rider.
  if (healed > 0 && (ctx.casting?.level ?? 0) >= 1) {
    const steed = all(ctx.enc).find((c) => c.masterId === target.id && c.companion === 'steed' && !c.gone && !c.dead && c.hp < c.hpMax);
    if (steed && within(ctx.enc, steed, target, 5)) heal(ctx, steed, healed, { source: 'Life Bond', sourceId: target.id });
  }
  return healed;
}

/** The Hit Points a healing roll gives back. Beacon of Hope makes it the most the dice can show. */
export function rollHealing(ctx: Ctx, target: Combatant, dice: string, label: string, rerollOnes = false, healer = ctx.casting ? ctx.enc.combatants[ctx.casting.by] : undefined): number {
  // Supreme Healing: the dice of a Life Cleric's healing spell or Channel Divinity are not rolled either.
  const supreme = healer !== undefined && hasFeature(healer, 'supreme-healing');
  if (!effect(target, 'beacon-of-hope') && !supreme) return rollDamage(ctx, { dice, type: 'radiant', label, ...(rerollOnes ? { rerollOnes } : {}) }).total;
  const expression = parseDice(dice);
  return expression.terms.reduce((total, term) => total + term.sign * term.count * term.sides, expression.modifier);
}

/** Temporary Hit Points do not stack: the higher amount stays. */
export function grantTempHp(ctx: Ctx, target: Combatant, amount: number, source: string): void {
  if (target.dead || amount <= target.tempHp) return;
  // Temporary Hit Points from elsewhere take the place of those a Rage of the World Tree lent.
  if (target.effects.some((state) => state.id === 'vitality-of-the-tree')) removeEffects(ctx, target, (state) => state.id === 'vitality-of-the-tree');
  target.tempHp = amount;
  ctx.events.push({ type: 'temp_hp', targetId: target.id, source, tempHp: amount });
}

/** Forced movement in a straight line on the board; a creature pushed over an edge falls. */
function shift(ctx: Ctx, target: Combatant, from: Combatant | Point, feet: number, toward: boolean, by?: string): void {
  const { path, fell } = shiftOf(ctx.enc, target, from, feet, toward);
  if (path.length > 0) boardWalk.carry?.(ctx, target, path, toward ? 'pull' : 'push', fell, by);
}

/**
 * Forced movement straight away from a creature or a point, as from the Push
 * mastery or Thunderwave. Provokes nothing. `by` names the feature for the log
 * where nothing said before it does.
 */
export function shove(ctx: Ctx, target: Combatant, from: Combatant | Point, feet: number, by?: string): void {
  shift(ctx, target, from, feet, false, by);
}

/** Forced movement straight toward a creature, where it stops in front of it, or toward a point. */
export function draw(ctx: Ctx, target: Combatant, to: Combatant | Point, feet: number, by?: string): void {
  shift(ctx, target, to, feet, true, by);
}

/**
 * A creature runs from another: Dissonant Whispers, Command, fear. It walks
 * as far away as its Speed takes it (twice that when it Dashes), and that walk
 * can draw Opportunity Attacks. `unchased`: nobody strikes at it as it goes,
 * for a hit would set it free (Turn Undead).
 */
export function flee(ctx: Ctx, target: Combatant, from: Combatant, how: { dash?: boolean; unchased?: boolean } = {}): void {
  boardWalk.flee?.(ctx, target, from, how);
}

/** The lowest level of a spell that is worth a Counterspell. */
const COUNTERED_FROM = 2;

/** Feet of a fall that deal 1d6 damage, and the most dice a fall deals. */
const FALL_STEP = 10;
const FALL_DICE = 20;

/**
 * A fall: 1d6 Bludgeoning damage for every 10 feet, and the creature lands
 * Prone unless it took none. A Monk's Slow Fall takes 5 times its level off
 * with a Reaction.
 */
/** The d6s a fall of this many feet deals. */
const fallDice = (feet: number): number => Math.min(FALL_DICE, Math.floor(feet / FALL_STEP));

/** How far Gust of Wind blows a creature. */
export const GUST_FEET = 15;
/** The damage a Guardian of Faith deals before it is gone. */
export const GUARDIAN_DAMAGE = 60;

const FEATHER_FALL_FEET = 60;
const FEATHER_FALL_CREATURES = 5;

/**
 * Feather Fall: somebody within 60 feet who is on the creature's side sets it
 * down unhurt. A casting made earlier in the turn still holds four more
 * creatures; otherwise the falling creature casts it, or the nearest friend
 * who can.
 */
function caught(ctx: Ctx, c: Combatant, feet: number): boolean {
  const near = all(ctx.enc).filter((other) => !hostile(other, c) && distanceFeet(ctx.enc, other, c) <= FEATHER_FALL_FEET);
  const held = near.map((caster) => effect(caster, 'feather-fall')).find((state) => (state?.value ?? 0) > 0);
  if (held) return (held.value = held.value! - 1) >= 0;
  const casters = [c, ...near.filter((other) => other !== c).sort((a, b) => distanceFeet(ctx.enc, a, c) - distanceFeet(ctx.enc, b, c))];
  return casters.some((caster) => reactWithSpell(ctx, caster, { when: 'falling', who: c, feet }));
}

export function fall(ctx: Ctx, c: Combatant, feet: number): void {
  // What flies is pushed over an edge and stays in the air.
  if (c.dead || flying(c)) return;
  ctx.events.push({ type: 'fall', combatantId: c.id, feet });
  const dice = fallDice(feet);
  // A Ring of Feather Falling sets its wearer down on its feet, and so does the spell.
  if (dice === 0 || traitOf(modsOf(c), 'feather-fall') || caught(ctx, c, feet)) return;
  const part = rollDamage(ctx, { dice: `${dice}d6`, type: 'bludgeoning', label: 'Fall' });
  if (hasFeature(c, 'slow-fall') && canReactNow(c)) {
    c.reactionUsed = true;
    ctx.events.push({ type: 'feature', combatantId: c.id, feature: 'slow-fall', targets: [] });
    part.total = Math.max(0, part.total - 5 * levelAs(c, 'monk'));
  }
  if (part.total > 0 && applyDamage(ctx, c, [part], { source: 'Fall' }) > 0) addCondition(ctx, c, { id: 'prone', source: 'fall' });
}
