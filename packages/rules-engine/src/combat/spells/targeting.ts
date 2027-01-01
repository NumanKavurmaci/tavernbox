/** Whom a casting reaches: its targets as this caster casts it, Metamagic that fits it, and where its area is laid. */
import type { KnownSpell } from '../../character.ts';
import type { MetamagicId } from '../../classes.ts';
import { shapeOrigin } from '../areas.ts';
import { beyond, effect, hasFeature, hostile, isActive, isSorcery, mayHarm, type Ctx } from '../core.ts';
import type { Cell } from '../grid.ts';
import { sees } from '../sight.ts';
import { adjacent, aimsAt, areaCells, clearTo, distanceFeet, OWN_AREA_FEET, pointFeet, rangeFeet, standingOn, sealed, within } from '../space.ts';
import { touchBearer } from '../summons.ts';
import { RuleError, type Aim, type Combatant, type Encounter } from '../types.ts';
import { WORDS_OF_CREATION, beamCount, spellRange } from './helpers.ts';
import type { SpellMechanics, SpellTarget } from './types.ts';

/** The values a spell's `choice` can take for this caster. */
export const spellChoices = (mechanics: SpellMechanics | undefined, caster: Combatant): readonly string[] | undefined =>
  typeof mechanics?.choices === 'function' ? mechanics.choices(caster) : mechanics?.choices;

/** Those of the values that fit at least one of the creatures the spell can be cast on. */
export function openChoices(mechanics: SpellMechanics | undefined, caster: Combatant, targets: readonly Combatant[]): readonly string[] | undefined {
  const choices = spellChoices(mechanics, caster);
  const fits = mechanics?.choiceFits?.bind(mechanics);
  if (choices && mechanics?.choiceHelps) {
    const useful = choices.filter((choice) => targets.some((target) => mechanics.choiceHelps!(choice, target)));
    return useful.length > 0 ? useful : choices;
  }
  if (!choices || !fits) return choices;
  const reached = mechanics!.target.type === 'self' ? [caster] : targets;
  return reached.length > 0 ? choices.filter((choice) => reached.some((target) => fits(choice, target, caster))) : choices;
}

/** The targets of a spell as this caster casts it: the repeated action, more beams, a longer range. */
export function targetSpec(caster: Combatant, spell: KnownSpell, mechanics: SpellMechanics, options: { again?: boolean; distant?: boolean } = {}): SpellTarget {
  const spec = options.again ? (mechanics.againTarget ?? mechanics.target) : mechanics.target;
  if (spec.type === 'self') return spec;
  if (spec.type === 'area') {
    return spec.range === 'self' ? spec : { ...spec, range: spellRange(caster, spell, spec.range, options.distant ?? false) };
  }
  const range = spec.range === 'touch' ? (options.distant ? 30 : 'touch') : spellRange(caster, spell, spec.range, options.distant ?? false);
  // Words of Creation: a Power Word reaches a second creature.
  const words = WORDS_OF_CREATION.includes(spell.index) && hasFeature(caster, 'words-of-creation');
  return { ...spec, range, ...(spec.beams ? { count: beamCount(caster) } : words ? { count: 2 } : {}) };
}

/** Metamagic options that can join another option on the same spell. */
export const JOINING_METAMAGIC: readonly MetamagicId[] = ['empowered-spell', 'seeking-spell'];

/** Options paid for when they do something, not when the spell is cast: a reroll, a changed damage type, a save at Disadvantage. */
export const METAMAGIC_ON_USE: readonly MetamagicId[] = ['empowered-spell', 'heightened-spell', 'seeking-spell', 'transmuted-spell'];

/** How many Metamagic options one spell takes, not counting those that join any other: two with Sorcery Incarnate while Innate Sorcery is active. */
export const metamagicLimit = (caster: Combatant): number => (hasFeature(caster, 'sorcery-incarnate') && effect(caster, 'innate-sorcery') ? 2 : 1);

/**
 * Whether a Metamagic option can be used on this spell. Empowered Spell and
 * Transmuted Spell fit any spell that can be aimed at an enemy: they are paid
 * for on use, so they cost nothing when the spell rolls no damage.
 */
export function metamagicFits(id: MetamagicId, caster: Combatant, spell: KnownSpell, mechanics: SpellMechanics | undefined): boolean {
  if (!isSorcery(caster, spell)) return false;
  // True Strike is a weapon attack: only how it is cast can change.
  if (mechanics?.weapon && id !== 'quickened-spell' && id !== 'subtle-spell') return false;
  const target = mechanics?.target;
  switch (id) {
    case 'careful-spell':
      return target?.type === 'area';
    case 'distant-spell':
      return target !== undefined && target.type !== 'self' && target.range !== 'self';
    case 'extended-spell':
      return spell.concentration;
    case 'heightened-spell':
      return target !== undefined && target.type !== 'self' && spell.rolls?.includes('save') === true;
    case 'quickened-spell':
      return (mechanics?.time ?? spell.castingTime) === 'action';
    case 'subtle-spell':
      return true;
    case 'twinned-spell':
      return target?.type === 'creatures' && target.perSlot !== undefined && !target.repeat && spell.level > 0;
    case 'seeking-spell':
      return mechanics !== undefined && spell.rolls?.includes('attack') === true;
    case 'empowered-spell':
    case 'transmuted-spell':
      return target !== undefined && target.type !== 'self' && (target.type === 'area' || target.who !== 'ally');
  }
}

/** Checks the named targets against what the spell can affect. Returns them as combatants. */
/** An area spell on a battle map, as it was aimed. */
export interface AreaHit {
  /** Whoever the spell works on: everyone in the shape, or those its caster picked among them. */
  targets: Combatant[];
  cells: Cell[];
  aim: Aim;
  /** The point it was set down on, for one that does not start from its caster. */
  origin?: Cell;
}

export type AreaSpec = Extract<SpellTarget, { type: 'area' }>;

/** Whom an area catches when it is aimed this way; undefined for a point out of range or out of sight. */
export function areaHit(enc: Encounter, caster: Combatant, spec: AreaSpec, aim: Aim): AreaHit | undefined {
  const shape = spec.shape!;
  const origin = shapeOrigin(shape, aim);
  const range = spec.range === 'self' ? 0 : spec.range;
  if (origin && pointFeet(enc, caster, origin, range) > range) return undefined;
  const cells = areaCells(enc, caster, shape, aim);
  // Whoever is shut in a Resilient Sphere stands there and is not caught, and what a swallowed creature lets loose stays inside with it.
  return { targets: standingOn(enc, cells).filter((c) => !beyond(c) && !sealed(caster, c) && !(spec.others && c.id === caster.id)), cells, aim, ...(origin ? { origin } : {}) };
}

/** Ways of aiming an area at somebody from where its caster stands; `fine` looks for the aim that leaves others out. */
export const areaHits = (enc: Encounter, caster: Combatant, spec: AreaSpec, fine = false): AreaHit[] =>
  aimsAt(enc, caster, spec.shape!, spec.range === 'self' ? 0 : spec.range, fine).flatMap((aim) => areaHit(enc, caster, spec, aim) ?? []);

/**
 * The best way to aim an area, by what `worth` makes of those it would catch;
 * undefined when no aim is worth anything. Used for creatures that do not aim
 * themselves, and for a command that names creatures instead of a point.
 */
export function aimArea(enc: Encounter, caster: Combatant, spec: AreaSpec, worth: (caught: readonly Combatant[]) => number): AreaHit | undefined {
  let best: AreaHit | undefined;
  let most = 0;
  for (const hit of areaHits(enc, caster, spec, true)) {
    const value = worth(hit.targets);
    if (value > most) [best, most] = [hit, value];
  }
  return best;
}

/** Everyone an area could catch, one way of aiming it or another. */
export const areaReach = (enc: Encounter, caster: Combatant, spec: AreaSpec): Combatant[] => [...new Set(areaHits(enc, caster, spec).flatMap((hit) => hit.targets))];

/**
 * What an area is worth to a creature that wants its enemies in it and its
 * own side out of it: `wanted` are the enemies it does something to. Where the
 * caster picks or the area spares its side, friends in it cost nothing.
 */
export const areaWorth = (caster: Combatant, spec: AreaSpec, wanted: (c: Combatant) => boolean = isActive) => (caught: readonly Combatant[]): number => {
  const foes = caught.filter((c) => hostile(caster, c) && wanted(c)).length;
  const friends = caught.filter((c) => !hostile(caster, c)).length;
  return spec.choose ? Math.min(foes, spec.max) : foes === 0 ? 0 : foes * 2 - (spec.spares ? 0 : friends * 3);
};

/**
 * An area spell on a battle map: the shape is laid where it is aimed and
 * catches whoever stands in it, friend or foe. A command that names creatures
 * and no aim gets the aim that catches them all and the fewest others.
 */
export function resolveArea(ctx: Ctx, caster: Combatant, spellName: string, spec: AreaSpec, ids: readonly string[], aim: Aim): AreaHit {
  const { enc } = ctx;
  const named = ids.map((id) => {
    const target = enc.combatants[id];
    if (!target) throw new RuleError('unknown-combatant', `There is no combatant "${id}" in this encounter`);
    return target;
  });
  const aimed = aim.at !== undefined || aim.toward !== undefined || spec.shape!.kind === 'emanation';
  let hit: AreaHit | undefined;
  if (aimed) {
    hit = areaHit(enc, caster, spec, aim);
    if (!hit) throw new RuleError('out-of-range', `That point is out of range of ${spellName}, or out of sight`);
  } else {
    if (named.length === 0) throw new RuleError('no-aim', `${spellName} needs a point to be aimed at`);
    // The fewest others, and one's own side counts for more.
    hit = aimArea(enc, caster, spec, (caught) => (named.every((target) => caught.includes(target)) ? 1000 - caught.reduce((sum, c) => sum + (hostile(caster, c) ? 1 : 10), 0) : 0));
    if (!hit) throw new RuleError('no-aim', `${spellName} cannot catch ${named.map((target) => target.name).join(' and ')} from here`);
  }
  // An area that tells friend from foe works on the caster's enemies in it.
  if (spec.spares) return { ...hit, targets: hit.targets.filter((target) => hostile(caster, target)) };
  if (!spec.choose) return hit;
  if (named.length === 0) throw new RuleError('no-target', `${spellName} needs the creatures it works on named`);
  if (named.length > spec.max || new Set(ids).size !== ids.length) throw new RuleError('too-many-targets', `${spellName} can work on at most ${spec.max} different creatures`);
  const outside = named.find((target) => !hit.targets.includes(target));
  if (outside) throw new RuleError('out-of-range', `${outside.name} is not in the area of ${spellName}`);
  return { ...hit, targets: named };
}

/**
 * "A creature you can see within range": a spell cast at creatures from afar
 * needs its caster to see each one. Touch needs no eyes, and a spell attack
 * (`unseen`) is made at whatever is there.
 */
export const inSightFor = (enc: Encounter, caster: Combatant, target: Combatant, spec: Extract<SpellTarget, { type: 'creatures' }>): boolean =>
  spec.range === 'touch' || spec.unseen === true || sees(enc, caster, target);

/** A spell needs a clear path to its target: nothing reaches behind Total Cover. */
export function needClearPath(enc: Encounter, caster: Combatant, target: Combatant, spellName: string): void {
  if (!clearTo(enc, caster, target)) throw new RuleError('no-clear-path', `${target.name} is behind Total Cover from ${spellName}`);
}

export function resolveTargets(
  ctx: Ctx,
  caster: Combatant,
  spellName: string,
  spec: SpellTarget,
  ids: readonly string[],
  up: number,
): Combatant[] {
  if (spec.type === 'self') return [caster];
  const raising = spec.type === 'creatures' && spec.dead === true;
  const targets = ids.map((id) => {
    const target = ctx.enc.combatants[id];
    if (!target) throw new RuleError('unknown-combatant', `There is no combatant "${id}" in this encounter`);
    if (target.dead !== raising || target.gone) throw new RuleError('invalid-target', raising && !target.gone ? `${target.name} is not dead` : `${target.name} is dead`);
    if (beyond(target)) throw new RuleError('invalid-target', `${target.name} is out of reach of everything`);
    // What is aimed at an enemy is meant to harm it; an area asks nobody.
    const barred = spec.type !== 'area' && !raising && hostile(caster, target) ? mayHarm(ctx.enc, caster, target) : undefined;
    if (barred) throw new RuleError('invalid-target', barred);
    return target;
  });
  if (targets.length === 0) throw new RuleError('no-target', `${spellName} needs a target`);
  const distinct = new Set(ids).size === ids.length;

  if (spec.type === 'area') {
    if (targets.length > spec.max || !distinct) {
      throw new RuleError('too-many-targets', `${spellName} can catch at most ${spec.max} different creatures`);
    }
    if (spec.range === 'self') {
      if (targets.some((target) => !within(ctx.enc, caster, target, OWN_AREA_FEET))) throw new RuleError('out-of-range', `${spellName} starts from the caster and reaches ${OWN_AREA_FEET} feet`);
      for (const target of targets) needClearPath(ctx.enc, caster, target, spellName);
      if (spec.adjacent && targets.some((target) => !adjacent(ctx.enc, caster, target))) throw new RuleError('out-of-range', `${spellName} reaches only creatures within 5 feet of the caster`);
    } else {
      const { range } = spec;
      const far = targets.find((target) => rangeFeet(ctx.enc, caster, target) > range);
      if (far) throw new RuleError('out-of-range', `${far.name} is out of range of ${spellName}`);
    }
    return targets;
  }

  const allowed = spec.count + (spec.perSlot ?? 0) * up;
  if (targets.length > allowed || (!spec.repeat && !distinct)) {
    throw new RuleError('too-many-targets', `${spellName} can target at most ${allowed} ${spec.repeat ? 'times' : 'different creatures'}`);
  }
  for (const target of targets) {
    if (spec.other && target.id === caster.id) throw new RuleError('invalid-target', `${spellName} is cast on another creature`);
    if (spec.who === 'ally' && hostile(caster, target)) throw new RuleError('invalid-target', `${spellName} needs a willing target`);
    if (spec.who === 'enemy' && !hostile(caster, target)) throw new RuleError('invalid-target', `${spellName} needs an enemy target`);
    // A familiar gives its Reaction to carry a touch to someone its master cannot reach.
    const bearer = spec.range === 'touch' && !within(ctx.enc, target, caster, 5) ? touchBearer(ctx.enc, caster, target) : undefined;
    if (spec.range === 'touch') {
      if (!within(ctx.enc, target, caster, 5) && !bearer) throw new RuleError('out-of-range', `${target.name} is too far away to touch`);
    } else if (distanceFeet(ctx.enc, caster, target) > spec.range) {
      throw new RuleError('out-of-range', `${target.name} is out of range of ${spellName}`);
    }
    if (bearer) bearer.reactionUsed = true;
    else needClearPath(ctx.enc, caster, target, spellName);
    if (!inSightFor(ctx.enc, caster, target, spec)) throw new RuleError('unseen-target', `${caster.name} cannot see ${target.name}, and ${spellName} needs a target its caster sees`);
  }
  return targets;
}
