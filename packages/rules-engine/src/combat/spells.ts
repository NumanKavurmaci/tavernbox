import { ABILITIES, type Ability } from '../abilities.ts';
import type { KnownSpell } from '../character.ts';
import { DAMAGE_TYPES, SIZES, type AreaShape, type ConditionId, type DamageType } from '../content.ts';
import {
  addCondition,
  addEffect,
  applyDamage,
  breakConcentration,
  closeIn,
  bestType,
  burst,
  effect,
  effectiveSpeed,
  forOneMinute,
  grantTempHp,
  has,
  hasFeat,
  hasFeature,
  hasInvocation,
  heal,
  hitRiders,
  hostile,
  isActive,
  mod,
  oncePerTurn,
  removeConditions,
  removeEffects,
  rollAttack,
  rollDamage,
  rollHealing,
  steady,
  rollSave,
  evades,
  kill,
  untilEndOfTurn,
  shove,
  flee,
  boardWalk,
  startConcentration,
  untilEndOfNextTurn,
  untilStartOfNextTurn,
  mayHarm,
  isSorcery,
  ownSpell,
  tire,
  type AttackOutcome,
  type Ctx,
  type SaveOptions,
} from './core.ts';
import { DEADLY_EXHAUSTION } from '../modifiers.ts';
import { shapeOrigin, squareOf, type Leap } from './areas.ts';
import type { Cell, Point } from './grid.ts';
import { OWN_AREA_FEET, adjacent, aimsAt, areaCells, canLandOn, clearEngagements, clearTo, distanceFeet, neighbours, pointFeet, rangeFeet, standingOn, within } from './space.ts';
import { DAMAGE_CANTRIPS, METAMAGIC, TRANSMUTED_TYPES, type MetamagicId } from '../classes.ts';
import { RuleError, type Aim, type Combatant, type ConditionState, type DamagePart, type EffectId, type EffectState, type Encounter, type Hazard } from './types.ts';

/**
 * Spell mechanics. A spell listed here is resolved by the engine; any other
 * SRD spell can still be cast, but only spends its slot and is left to the GM
 * to adjudicate ("narrative" casting).
 *
 * An area with a `shape` is laid on the battle map and acts on whoever stands
 * in it. One without a shape, and any area outside a fight, takes up to `max`
 * creatures the caster names: the numbers come from the "targets in an area"
 * guidance for play without a grid (cone: size / 10, cube: size / 5, sphere:
 * radius / 5, line: length / 30, rounded up).
 */

export type SpellTarget =
  | { type: 'self' }
  | {
      type: 'creatures';
      count: number;
      /** Extra targets for each slot level above the spell's own. */
      perSlot?: number;
      who: 'any' | 'ally' | 'enemy';
      range: number | 'touch';
      /** Darts and rays: the same creature can be named more than once. */
      repeat?: boolean;
      /** Eldritch Blast: one target for each beam the caster's level gives. */
      beams?: boolean;
      /** Spells that bring back the dead target a dead creature and nothing else. */
      dead?: boolean;
    }
  | {
      type: 'area';
      /** Without a battle map: how many creatures the area catches at most. */
      max: number;
      /** How far away the area can be set down; 'self' for one that starts from its caster. Without a battle map it is all there is to the area. */
      range: number | 'self';
      /** A 5-foot Emanation: with range 'self', only creatures next to the caster. */
      adjacent?: boolean;
      /**
       * On a battle map: the shape, which catches whoever stands in it, friend or
       * foe. A spell without one picks its creatures within range as it does
       * without a map.
       */
      shape?: AreaShape;
      /** The caster picks whom the spell works on among those in the shape (Sleep, Slow), up to `max`. */
      choose?: boolean;
      /** What stays behind harms only the creatures its caster wants harmed (Conjure Animals). */
      spares?: boolean;
    };

export interface CastContext {
  ctx: Ctx;
  caster: Combatant;
  spell: KnownSpell;
  targets: Combatant[];
  /** Slot level the spell is cast at; the spell's own level for a free casting, 0 for cantrips. */
  castLevel: number;
  /** Slot levels above the spell's own level. */
  up: number;
  /** True when a spell slot was spent (Disciple of Life cares). */
  usedSlot: boolean;
  dc: number;
  attackBonus: number;
  abilityModifier: number;
  choice?: string;
  /** On a battle map: the point the command aimed at; a teleport lands on its square. */
  at?: Point;
  /** On a battle map: the squares the spell's area covers as it was aimed. */
  area?: Cell[];
  /** Things that happen once per casting. */
  state: { empowered: boolean; affinity?: boolean; radiant?: boolean };
  /** What Metamagic does to this casting. */
  meta?: SpellMeta;
  /** The spell was already running and this is its repeated action. */
  again?: boolean;
  /** Cast by a feature that asks no Concentration and holds the spell for a minute (War God's Blessing). */
  unbound?: boolean;
}

/** Metamagic on one casting, after its cost has been paid. Empowered and Seeking Spell pay when they are used. */
export interface SpellMeta {
  distant?: boolean;
  transmute?: DamageType;
  empowered?: boolean;
  seeking?: boolean;
  careful?: boolean;
  /** Transmuted Spell has changed a damage type and been paid for. */
  transmutePaid?: boolean;
}

export interface SpellMechanics {
  time: 'action' | 'bonus' | 'reaction' | 'minutes';
  target: SpellTarget;
  /** Values `choice` can take; a function when they depend on who casts. Read them with `spellChoices`. */
  choices?: readonly string[] | ((caster: Combatant) => readonly string[] | undefined);
  /** While the caster has this effect from an earlier casting, casting again costs no spell slot. */
  again?: EffectId;
  /** Casting time and targets of the repeated action, where they differ from the first casting. */
  againTime?: 'action' | 'bonus';
  againTarget?: SpellTarget;
  /** The target gains nothing from cover against the spell (Sacred Flame). */
  noCover?: true;
  againFits?(target: Combatant, caster: Combatant): boolean;
  /** True Strike: the spell is an attack with a carried weapon. */
  weapon?: boolean;
  /** The spell teleports its caster: 30 feet to a place in sight ('near'), or anywhere ('any'). */
  leap?: keyof typeof LEAPS;
  /** A limit on who the spell can target beyond range and side; `cast` still refuses the rest. */
  fits?(target: Combatant): boolean;
  /**
   * The spell does what its rules say when no fight is on too, and this says
   * for whom it would do something then: the hurt for one that heals, whoever
   * does not have it yet for one that lasts the day. A spell without it is
   * cast in the story outside a fight: the slot is spent and the GM tells
   * what comes of it.
   */
  outside?(target: Combatant): boolean;
  /**
   * The spell is cast with a Bonus Action the moment an attack hits, so it
   * rides on the attack command instead of being cast on its own. `cast` then
   * runs after the attack's damage, with the creature hit as its one target.
   */
  onHit?: {
    /** Only after a hit with a Melee weapon or an Unarmed Strike (the smites); otherwise after any weapon hit. */
    melee: boolean;
    /** Damage the target takes "from the attack": a Critical Hit doubles its dice. */
    damage?(c: CastContext): { dice: string; type: DamageType };
  };
  cast(c: CastContext): void;
}

/* ------------------------------ helpers ------------------------------ */

/** For whom a spell does something when no fight is on (see `SpellMechanics.outside`). */
const anyone = (): boolean => true;
const hurt = (target: Combatant): boolean => target.hp < target.hpMax;
const suffering =
  (ids: readonly string[]) =>
  (target: Combatant): boolean =>
    target.conditions.some((state) => ids.includes(state.id));
const without =
  (id: EffectId) =>
  (target: Combatant): boolean =>
    !target.effects.some((effect) => effect.id === id);

/** Cantrip damage grows at character levels 5, 11 and 17. */
function cantripDice(caster: Combatant, sides: number): string {
  const count = caster.level >= 17 ? 4 : caster.level >= 11 ? 3 : caster.level >= 5 ? 2 : 1;
  return `${count}d${sides}`;
}

const isCantrip = (c: CastContext): boolean => c.spell.level === 0;
const potent = (c: CastContext): boolean => isCantrip(c) && hasFeature(c.caster, 'potent-cantrip');

/** A touch spell aimed at an enemy takes the step up to it; an ally has to be within 5 feet, and Distant Spell reaches 30 feet. */
function touch(c: CastContext, target: Combatant): void {
  if (hostile(c.caster, target) && !c.meta?.distant) closeIn(c.ctx, c.caster, target);
}

function spellAttack(c: CastContext, target: Combatant, how: { melee: true } | { melee: false; range: number }): AttackOutcome {
  if (how.melee) touch(c, target);
  const range = how.melee ? 0 : spellRange(c.caster, c.spell, how.range, c.meta?.distant ?? false);
  return rollAttack(c.ctx, c.caster, target, {
    name: c.spell.name,
    melee: how.melee,
    bonus: c.attackBonus,
    spell: true,
    ...(isSorcery(c.caster, c.spell) ? { sorcery: true } : {}),
    ...(how.melee ? {} : { range: { normal: range, long: range } }),
    ...(c.meta?.seeking ? { seek: () => payPoint(c, 'seeking-spell') } : {}),
  });
}

/** An invocation bound to this cantrip: Agonizing Blast, Eldritch Spear, Repelling Blast. */
const bound = (caster: Combatant, id: 'agonizing-blast' | 'eldritch-spear' | 'repelling-blast', spell: string): boolean =>
  caster.sheet?.invocations.some((entry) => entry.id === id && entry.cantrip === spell) ?? false;

/** The range of a spell in feet, with Eldritch Spear (30 feet per Warlock level) and Distant Spell. */
function spellRange(caster: Combatant, spell: KnownSpell, feet: number, distant: boolean): number {
  return (feet + (bound(caster, 'eldritch-spear', spell.index) ? 30 * caster.level : 0)) * (distant ? 2 : 1);
}

/** Pays for a Metamagic option that is used after a roll. */
function payPoint(c: CastContext, id: MetamagicId): boolean {
  const points = c.caster.resources?.['sorcery-points'] ?? 0;
  if (points < METAMAGIC[id]) return false;
  c.caster.resources!['sorcery-points'] = points - METAMAGIC[id];
  c.ctx.events.push({ type: 'feature', combatantId: c.caster.id, feature: id, targets: [] });
  return true;
}

/** Empowered Spell: rerolls up to Charisma-modifier low dice of one damage roll. */
function empower(c: CastContext, part: DamagePart): DamagePart {
  const sides = Number(/d(\d+)/.exec(part.dice)?.[1] ?? 0);
  if (!c.meta?.empowered || sides === 0) return part;
  const low = part.rolls.map((roll, i) => ({ roll, i })).filter((die) => die.roll <= sides / 2).sort((a, b) => a.roll - b.roll).slice(0, Math.max(1, mod(c.caster, 'cha')));
  if (low.length === 0 || !payPoint(c, 'empowered-spell')) return part;
  c.meta.empowered = false;
  const rolls = [...part.rolls];
  for (const die of low) rolls[die.i] = c.ctx.rng.die(sides);
  const change = rolls.reduce((sum, roll) => sum + roll, 0) - part.rolls.reduce((sum, roll) => sum + roll, 0);
  return { ...part, rolls, total: Math.max(0, part.total + change) };
}

/** Transmuted Spell changes the six elemental types into the one chosen; it is paid for the first time it changes one. */
function transmuted(c: CastContext, type: DamageType): DamageType {
  const meta = c.meta;
  if (!meta?.transmute || type === meta.transmute || !(TRANSMUTED_TYPES as readonly string[]).includes(type)) return type;
  if (!meta.transmutePaid && !payPoint(c, 'transmuted-spell')) {
    delete meta.transmute;
    return type;
  }
  meta.transmutePaid = true;
  return meta.transmute;
}

/**
 * Flat damage a feature adds to the next damage roll of this casting: the
 * Potent Spellcasting of the Cleric and the Druid and the Warlock's Agonizing
 * Blast on cantrips, and once per casting the Evoker's Empowered Evocation and
 * the Draconic Sorcerer's Elemental Affinity.
 */
function damageBonus(c: CastContext, type: DamageType): number {
  let bonus = 0;
  if (isCantrip(c) && ownSpell(c.spell) && c.caster.sheet?.elementalFury === 'potent-spellcasting') bonus += Math.max(0, mod(c.caster, 'wis'));
  if (isCantrip(c) && bound(c.caster, 'agonizing-blast', c.spell.index)) bonus += Math.max(0, mod(c.caster, 'cha'));
  if (!c.state.affinity && isSorcery(c.caster, c.spell) && c.caster.sheet?.elementalAffinity === type) {
    c.state.affinity = true;
    bonus += Math.max(0, mod(c.caster, 'cha'));
  }
  if (isCantrip(c) && c.spell.source === 'class' && c.caster.sheet?.blessedStrikes === 'potent-spellcasting') {
    bonus += Math.max(0, mod(c.caster, 'wis'));
  }
  // Radiant Soul: once per turn, a Celestial Warlock's Radiant or Fire spell deals more to one target.
  if (!c.state.radiant && (type === 'radiant' || type === 'fire') && hasFeature(c.caster, 'radiant-soul') && oncePerTurn(c.caster, 'radiant-soul')) {
    c.state.radiant = true;
    bonus += Math.max(0, mod(c.caster, 'cha'));
  }
  if (!c.state.empowered && c.spell.school === 'evocation' && c.spell.source === 'class' && hasFeature(c.caster, 'empowered-evocation')) {
    c.state.empowered = true;
    bonus += Math.max(0, mod(c.caster, 'int'));
  }
  return bonus;
}

/** Elemental Adept: a 1 on a damage die of a mastered type counts as a 2. */
const adept = (c: CastContext, type: DamageType): { minimumDie?: number } => (c.caster.sheet?.elementalAdept.includes(type) ? { minimumDie: 2 } : {});
/** ...and the spell ignores Resistance to that type. */
const piercing = (c: CastContext): { pierces?: readonly DamageType[] } => (c.caster.sheet?.elementalAdept.length ? { pierces: c.caster.sheet.elementalAdept } : {});

function damage(
  c: CastContext,
  target: Combatant,
  dice: string,
  type: DamageType,
  options: { critical?: boolean; halved?: boolean; modifier?: number; attackRoll?: boolean } = {},
): number {
  // Psychic Spells: a Great Old One Warlock's spell deals Psychic damage when that hurts more.
  const own = transmuted(c, type);
  const kind = hasFeature(c.caster, 'psychic-spells') && c.spell.source !== 'feat' && c.spell.source !== 'species' ? bestType(target, [own, 'psychic']) : own;
  const modifier = (options.modifier ?? 0) + damageBonus(c, kind);
  const part = empower(
    c,
    rollDamage(c.ctx, {
      dice,
      type: kind,
      label: c.spell.name,
      ...(options.critical ? { critical: true } : {}),
      ...(modifier ? { modifier } : {}),
      ...adept(c, kind),
    }),
  );
  const riders = options.attackRoll ? hitRiders(c.ctx, c.caster, target, options.critical ?? false) : [];
  return applyDamage(c.ctx, target, [part, ...riders], {
    source: c.spell.name,
    sourceId: c.caster.id,
    ...(options.critical ? { critical: true } : {}),
    ...(options.halved ? { halved: true } : {}),
    ...(options.attackRoll ? { attackRoll: true } : {}),
    ...piercing(c),
  });
}

/** A spell attack that deals damage on a hit. Potent Cantrip deals half on a miss. */
function attackForDamage(
  c: CastContext,
  target: Combatant,
  how: { melee: true } | { melee: false; range: number },
  dice: string,
  type: DamageType,
): AttackOutcome {
  const outcome = spellAttack(c, target, how);
  if (outcome.hit) {
    damage(c, target, dice, type, { critical: outcome.critical, attackRoll: true });
    // Repelling Blast pushes a Large or smaller creature away.
    if (!target.dead && bound(c.caster, 'repelling-blast', c.spell.index) && SIZES.indexOf(target.size) <= SIZES.indexOf('large')) shove(c.ctx, target, c.caster, 10);
  } else if (potent(c)) damage(c, target, dice, type, { halved: true });
  return outcome;
}

/** A saving throw against damage. Returns true when the target saved. */
function saveForDamage(
  c: CastContext,
  target: Combatant,
  ability: Ability,
  dice: string,
  type: DamageType,
  onSuccess: 'none' | 'half',
): boolean {
  const saved = rollSave(c.ctx, target, ability, c.dc, { source: c.spell.index });
  const nimble = onSuccess === 'half' && evades(target, ability);
  if (!saved) damage(c, target, dice, type, nimble ? { halved: true } : {});
  else if ((onSuccess === 'half' && !nimble) || potent(c)) damage(c, target, dice, type, { halved: true });
  return saved;
}

/**
 * A spell that surrounds its caster and hurts the enemies that enter it or end
 * a turn in it (the damage is in commands.ts). `dice` is the number of damage
 * dice at the spell's own level; each slot level above adds one.
 */
function emanation(id: EffectId, dice: number): SpellMechanics {
  return {
    time: 'action',
    target: { type: 'self' },
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.caster, { id, sourceId: c.caster.id, concentrationOf: c.caster.id, value: dice + c.up });
    },
  };
}

/** Sculpt Spells: how many of its allies an Evoker shields from this spell. */
export const sculpted = (caster: Combatant, spell: Pick<KnownSpell, 'school' | 'level'>): number =>
  spell.school === 'evocation' && hasFeature(caster, 'sculpt-spells') ? 1 + spell.level : 0;

/**
 * The targets a caster keeps safe from its own spell: an Evoker shields
 * 1 + the spell's level of its allies from an Evocation (Sculpt Spells), a
 * Sorcerer as many creatures as its Charisma modifier (Careful Spell).
 */
export function sparedTargets(caster: Combatant, spell: KnownSpell, targets: readonly Combatant[], careful: boolean): Combatant[] {
  const friends = targets.filter((target) => !hostile(caster, target));
  return [
    ...new Set([
      ...friends.filter((target) => target.id !== caster.id).slice(0, sculpted(caster, spell)),
      ...(careful ? friends.slice(0, Math.max(1, mod(caster, spell.ability))) : []),
    ]),
  ];
}

/**
 * Damage to everyone in an area: the damage is rolled once, then each creature
 * saves on its own. Returns the creatures that failed the save.
 */
function areaDamage(
  c: CastContext,
  targets: readonly Combatant[],
  ability: Ability,
  dice: string | ReadonlyArray<{ dice: string; type: DamageType }>,
  type: DamageType,
  onSuccess: 'none' | 'half',
): Combatant[] {
  const caught = targets.filter((target) => !target.dead && !c.ctx.spared?.ids.includes(target.id));
  if (caught.length === 0) return [];
  const rolls = (typeof dice === 'string' ? [{ dice, type }] : dice).map((roll) => ({ ...roll, type: transmuted(c, roll.type) }));
  const parts = rolls.map((roll, index) => {
    const bonus = index === 0 ? damageBonus(c, roll.type) : 0;
    return empower(c, rollDamage(c.ctx, { dice: roll.dice, type: roll.type, label: c.spell.name, ...(bonus ? { modifier: bonus } : {}), ...adept(c, roll.type) }));
  });
  return burst(c.ctx, c.caster, caught, parts, { name: c.spell.name, source: c.spell.index, ability, dc: c.dc, onSuccess, potent: potent(c), ...piercing(c) });
}

function healing(c: CastContext, target: Combatant, dice: string): void {
  // Healer: a healing die that shows a 1 is rolled again.
  const rolled = rollHealing(c.ctx, target, dice, c.spell.name, hasFeat(c.caster, 'healer'));
  // Disciple of Life: 2 + the slot level on top of healing from a spell slot.
  const disciple = c.usedSlot && hasFeature(c.caster, 'disciple-of-life') ? 2 + c.castLevel : 0;
  heal(c.ctx, target, rolled + c.abilityModifier + disciple, { source: c.spell.name, sourceId: c.caster.id });
}

function concentrate(c: CastContext): void {
  if (!c.unbound) startConcentration(c.ctx, c.caster, c.spell.index);
}

/** What ends the spell's effect: its caster's Concentration, or a minute when it was cast without. */
const held = (c: CastContext): Pick<EffectState, 'until'> | Pick<EffectState, 'concentrationOf'> =>
  c.unbound ? { until: forOneMinute(c.caster) } : { concentrationOf: c.caster.id };

/** Splits darts or rays over the named targets; the last target takes what is left over. */
function assign(targets: Combatant[], count: number): Combatant[] {
  return Array.from({ length: count }, (_, i) => targets[Math.min(i, targets.length - 1)]!);
}

const dice = (count: number, sides: number): string => `${count}d${sides}`;

/* ------------------------------ the spells ------------------------------ */

const ORB_TYPES: readonly DamageType[] = ['acid', 'cold', 'fire', 'lightning', 'poison', 'thunder'];
const RESTORABLE: readonly ConditionId[] = ['paralyzed', 'blinded', 'poisoned', 'deafened'];
const GREATLY_RESTORABLE: readonly ConditionId[] = ['charmed', 'petrified'];
/** What Greater Restoration can be asked for: one level of Exhaustion, or one of its conditions. */
const GREAT_CHOICES: readonly string[] = ['exhaustion', ...GREATLY_RESTORABLE];
const BURST_TYPES: readonly DamageType[] = ['acid', 'cold', 'fire', 'lightning', 'poison', 'psychic', 'thunder'];
const AFFINITY_TYPES: readonly DamageType[] = ['acid', 'cold', 'fire', 'lightning', 'poison'];
/** Creature types that plausibly wear or hold metal, for Heat Metal. */
const METAL_BEARERS: readonly string[] = ['humanoid', 'giant', 'fiend', 'celestial', 'construct', 'undead', 'fey'];

/** Beams of Eldritch Blast by character level. */
export const beamCount = (caster: Combatant): number => (caster.level >= 17 ? 4 : caster.level >= 11 ? 3 : caster.level >= 5 ? 2 : 1);

/** A save against falling Prone. */
function trip(c: CastContext, target: Combatant, ability: Ability): void {
  if (rollSave(c.ctx, target, ability, c.dc, { source: c.spell.index, against: ['prone'] })) return;
  addCondition(c.ctx, target, { id: 'prone', source: c.spell.index, sourceId: c.caster.id });
}

/** Webs hold a creature until it wins the escape check, tried here at the end of each of its turns. */
function snare(c: CastContext, target: Combatant, ability: Ability): void {
  if (rollSave(c.ctx, target, ability, c.dc, { source: c.spell.index, against: ['restrained'] })) return;
  addCondition(c.ctx, target, {
    id: 'restrained',
    source: c.spell.index,
    sourceId: c.caster.id,
    concentrationOf: c.caster.id,
    save: { ability: 'str', dc: c.dc },
  });
}
const ENERGY_TYPES: readonly DamageType[] = ['acid', 'cold', 'fire', 'lightning', 'thunder'];

const currentOf = (c: CastContext): string | undefined => (c.ctx.enc.mode === 'combat' ? c.ctx.enc.order[c.ctx.enc.turnIndex] : undefined);

/** The spell's caster picks whom the area it leaves behind harms. */
const sparing = (c: CastContext): boolean => {
  const target = SPELLS[c.spell.index]?.target;
  return target?.type === 'area' && target.spares === true;
};

function hazard(
  c: CastContext,
  save: Ability,
  damageDice: string,
  type: DamageType,
  who: 'all' | 'enemies',
  saveNegates = false,
  more: Pick<Hazard, 'causes' | 'atStart' | 'until'> = {},
): void {
  c.ctx.enc.hazards = [
    ...(c.ctx.enc.hazards ?? []).filter((entry) => !(entry.casterId === c.caster.id && entry.spell === c.spell.index)),
    {
      spell: c.spell.index,
      name: c.spell.name,
      casterId: c.caster.id,
      cells: c.area ?? [],
      save,
      dc: c.dc,
      dice: damageDice,
      type: transmuted(c, type),
      // Careful Spell: a lasting area spares the caster's side. On a battle map it harms whoever stands in it, unless its caster picks.
      who: c.meta?.careful || (who === 'enemies' && !(c.area && !sparing(c))) ? 'enemies' : 'all',
      ...(saveNegates ? { saveNegates } : {}),
      ...more,
    },
  ];
}

/** Marks a spell as running on its caster, so its repeated action can be used until Concentration ends. */
function keepRunning(c: CastContext, id: EffectId, extra: { damageType?: DamageType } = {}): void {
  concentrate(c);
  addEffect(c.ctx, c.caster, { id, sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster), value: c.castLevel, ...extra });
}

/**
 * Charms a creature that fails its save, until it is hurt or the spell ends:
 * it cannot harm its charmer (`mayHarm`) and fights on against everyone else
 * (Charm Person, Charm Monster). Returns what the condition hangs on, for
 * whatever else the spell gives with it; nothing when the creature saved.
 */
function charm(c: CastContext, target: Combatant, how: { concentration: boolean; freeOnDamage: boolean }): Pick<ConditionState, 'source' | 'sourceId' | 'concentrationOf' | 'until' | 'endsOnDamage'> | undefined {
  const fighting = c.ctx.enc.mode === 'combat' && hostile(c.caster, target) && c.spell.index !== 'suggestion' && c.spell.index !== 'mass-suggestion';
  if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index, against: ['charmed'], ...(fighting ? { advantage: 'in a fight' } : {}) })) return undefined;
  const state = {
    source: c.spell.index,
    sourceId: c.caster.id,
    ...(how.concentration ? { concentrationOf: c.caster.id, until: forOneMinute(c.caster) } : {}),
    ...(how.freeOnDamage ? { endsOnDamage: true } : {}),
  };
  const repeat = how.freeOnDamage ? {} : { save: { ability: 'wis' as const, dc: c.dc }, saveOnDamage: 'normal' as const };
  return addCondition(c.ctx, target, { id: 'charmed', ...state, ...repeat }) ? state : undefined;
}

/**
 * Takes a creature out of the fight by charming it: Charmed and Incapacitated,
 * until it is hurt or the spell ends. It stands for spells that turn an enemy
 * into someone who no longer fights (Suggestion, Dominate Person).
 */
function pacify(c: CastContext, target: Combatant, how: { concentration: boolean; freeOnDamage: boolean }): boolean {
  const state = charm(c, target, how);
  if (state) addCondition(c.ctx, target, { id: 'incapacitated', ...state });
  return state !== undefined;
}

/** Brings a dead creature back with 1 Hit Point. */
function revive(ctx: Ctx, target: Combatant, source: string): void {
  target.dead = false;
  // One who died of Exhaustion comes back a level short of dying of it again.
  if ((target.exhaustion ?? 0) >= DEADLY_EXHAUSTION) tire(ctx, target, -1);
  target.stable = false;
  target.hp = 1;
  target.deathSaves = { successes: 0, failures: 0 };
  target.conditions = [];
  ctx.events.push({ type: 'heal', targetId: target.id, source, amount: 1, hp: 1, hpMax: target.hpMax });
}

export const SPELLS: Readonly<Record<string, SpellMechanics>> = {
  /* Cantrips */
  'fire-bolt': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 120 },
    cast: (c) => void attackForDamage(c, c.targets[0]!, { melee: false, range: 120 }, cantripDice(c.caster, 10), 'fire'),
  },
  'ray-of-frost': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    cast(c) {
      const target = c.targets[0]!;
      if (attackForDamage(c, target, { melee: false, range: 60 }, cantripDice(c.caster, 8), 'cold').hit) {
        addEffect(c.ctx, target, { id: 'slowed', sourceId: c.caster.id, until: untilStartOfNextTurn(c.caster) });
      }
    },
  },
  'shocking-grasp': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 'touch' },
    cast(c) {
      const target = c.targets[0]!;
      if (attackForDamage(c, target, { melee: true }, cantripDice(c.caster, 8), 'lightning').hit) {
        addEffect(c.ctx, target, { id: 'no-reactions', sourceId: c.caster.id, until: untilStartOfNextTurn(target) });
      }
    },
  },
  'chill-touch': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 'touch' },
    cast(c) {
      const target = c.targets[0]!;
      if (attackForDamage(c, target, { melee: true }, cantripDice(c.caster, 10), 'necrotic').hit) {
        addEffect(c.ctx, target, { id: 'no-healing', sourceId: c.caster.id, until: untilEndOfNextTurn(c.ctx, c.caster) });
      }
    },
  },
  'poison-spray': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 30 },
    cast: (c) => void attackForDamage(c, c.targets[0]!, { melee: false, range: 30 }, cantripDice(c.caster, 12), 'poison'),
  },
  'acid-splash': {
    time: 'action',
    target: { type: 'area', max: 1, range: 60, shape: { kind: 'sphere', feet: 5 } },
    cast(c) {
      areaDamage(c, c.targets, 'dex', cantripDice(c.caster, 6), 'acid', 'none');
    },
  },
  'sacred-flame': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    // The flame comes down on the target: cover short of Total Cover does not help.
    noCover: true,
    cast: (c) => void saveForDamage(c, c.targets[0]!, 'dex', cantripDice(c.caster, 8), 'radiant', 'none'),
  },
  // The bell tolls louder for a creature that is already hurt: d12s in place of d8s.
  'toll-the-dead': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    cast(c) {
      const target = c.targets[0]!;
      saveForDamage(c, target, 'wis', cantripDice(c.caster, target.hp < target.hpMax ? 12 : 8), 'necrotic', 'none');
    },
  },
  // A 5-foot Emanation: the creatures of the caster's choice among those next to it.
  'word-of-radiance': {
    time: 'action',
    target: { type: 'area', max: 6, range: 'self', adjacent: true, shape: { kind: 'emanation', feet: 5 }, choose: true },
    cast(c) {
      areaDamage(c, c.targets, 'con', cantripDice(c.caster, 6), 'radiant', 'none');
    },
  },
  'spare-the-dying': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 15 },
    fits: (target) => target.hp === 0 && !target.dead && !target.stable,
    outside: anyone,
    cast(c) {
      const target = c.targets[0]!;
      if (target.hp > 0 || target.dead) throw new RuleError('invalid-target', `${target.name} is not dying`);
      steady(target);
      c.ctx.events.push({ type: 'death_save', combatantId: target.id, natural: 0, successes: 0, failures: 0, result: 'stable' });
    },
  },

  /* Level 1 */
  bless: {
    time: 'action',
    target: { type: 'creatures', count: 3, perSlot: 1, who: 'any', range: 30 },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        addEffect(c.ctx, target, { id: 'bless', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster) });
      }
    },
  },
  bane: {
    time: 'action',
    target: { type: 'creatures', count: 3, perSlot: 1, who: 'any', range: 30 },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        if (rollSave(c.ctx, target, 'cha', c.dc, { source: c.spell.index })) continue;
        addEffect(c.ctx, target, { id: 'bane', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster) });
      }
    },
  },
  'cure-wounds': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 'touch' },
    outside: hurt,
    cast: (c) => healing(c, c.targets[0]!, dice(2 * c.castLevel, 8)),
  },
  'healing-word': {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    outside: hurt,
    cast: (c) => healing(c, c.targets[0]!, dice(2 * c.castLevel, 4)),
  },
  'guiding-bolt': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 120 },
    cast(c) {
      const target = c.targets[0]!;
      if (attackForDamage(c, target, { melee: false, range: 120 }, dice(4 + c.up, 6), 'radiant').hit) {
        addEffect(c.ctx, target, { id: 'marked', sourceId: c.caster.id, until: untilEndOfNextTurn(c.ctx, c.caster) });
      }
    },
  },
  'inflict-wounds': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 'touch' },
    cast(c) {
      const target = c.targets[0]!;
      touch(c, target);
      saveForDamage(c, target, 'con', dice(2 + c.up, 10), 'necrotic', 'half');
    },
  },
  'shield-of-faith': {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.targets[0]!, { id: 'shield-of-faith', sourceId: c.caster.id, ...held(c) });
    },
  },
  'burning-hands': {
    time: 'action',
    target: { type: 'area', max: 2, range: 'self', shape: { kind: 'cone', feet: 15 } },
    cast(c) {
      areaDamage(c, c.targets, 'dex', dice(3 + c.up, 6), 'fire', 'half');
    },
  },
  'magic-missile': {
    time: 'action',
    target: { type: 'creatures', count: 3, perSlot: 1, who: 'any', range: 120, repeat: true },
    cast(c) {
      for (const target of assign(c.targets, 3 + c.up)) {
        // The Shield spell stops Magic Missile outright.
        if (target.dead || target.effects.some((e) => e.id === 'shield')) continue;
        damage(c, target, '1d4+1', 'force');
      }
    },
  },
  shield: {
    time: 'reaction',
    target: { type: 'self' },
    cast() {
      throw new RuleError('reaction', 'Shield is cast automatically as a Reaction when an attack would hit');
    },
  },
  'mage-armor': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch' },
    fits: (target) => !target.armored,
    outside: without('mage-armor'),
    cast(c) {
      const target = c.targets[0]!;
      if (target.armored) throw new RuleError('invalid-target', `${target.name} is wearing armor`);
      addEffect(c.ctx, target, { id: 'mage-armor', sourceId: c.caster.id });
    },
  },
  sleep: {
    time: 'action',
    target: { type: 'area', max: 1, range: 60, shape: { kind: 'sphere', feet: 5 }, choose: true },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index })) continue;
        addCondition(c.ctx, target, {
          id: 'incapacitated',
          source: 'sleep',
          sourceId: c.caster.id,
          concentrationOf: c.caster.id,
          save: { ability: 'wis', dc: c.dc },
          becomes: 'unconscious',
          endsOnDamage: true,
        });
      }
    },
  },
  thunderwave: {
    time: 'action',
    target: { type: 'area', max: 3, range: 'self', shape: { kind: 'cube', feet: 15, own: true } },
    cast(c) {
      // Those who fail are pushed 10 feet away from the caster.
      for (const target of areaDamage(c, c.targets, 'con', dice(2 + c.up, 8), 'thunder', 'half')) {
        if (!target.dead) shove(c.ctx, target, c.caster, 10);
      }
    },
  },
  'false-life': {
    time: 'action',
    target: { type: 'self' },
    outside: anyone,
    cast(c) {
      // Fiendish Vigor, the at-will casting, always gives the most the dice can.
      const vigor = !c.usedSlot && hasInvocation(c.caster, 'fiendish-vigor');
      const rolled = vigor ? 12 : rollDamage(c.ctx, { dice: '2d4+4', type: 'necrotic', label: c.spell.name }).total;
      grantTempHp(c.ctx, c.caster, rolled + 5 * c.up, c.spell.name);
    },
  },
  'ray-of-sickness': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    cast(c) {
      const target = c.targets[0]!;
      if (attackForDamage(c, target, { melee: false, range: 60 }, dice(2 + c.up, 8), 'poison').hit) {
        addCondition(c.ctx, target, {
          id: 'poisoned',
          source: c.spell.index,
          sourceId: c.caster.id,
          until: untilEndOfNextTurn(c.ctx, c.caster),
        });
      }
    },
  },
  'chromatic-orb': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 90 },
    choices: ORB_TYPES,
    cast(c) {
      const type = (DAMAGE_TYPES as readonly string[]).includes(c.choice ?? '') ? (c.choice as DamageType) : 'fire';
      attackForDamage(c, c.targets[0]!, { melee: false, range: 90 }, dice(3 + c.up, 8), type);
    },
  },
  'ice-knife': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    cast(c) {
      const target = c.targets[0]!;
      const outcome = spellAttack(c, target, { melee: false, range: 60 });
      if (outcome.hit) damage(c, target, '1d10', 'piercing', { critical: outcome.critical, attackRoll: true });
      // The shard explodes whether it hit or not, catching the target and whoever stands next to it.
      const burst = [target, ...neighbours(c.ctx.enc, target)];
      areaDamage(c, burst, 'dex', dice(2 + c.up, 6), 'cold', 'none');
    },
  },
  'faerie-fire': {
    time: 'action',
    target: { type: 'area', max: 4, range: 60, shape: { kind: 'cube', feet: 20 } },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        if (rollSave(c.ctx, target, 'dex', c.dc, { source: c.spell.index })) continue;
        addEffect(c.ctx, target, { id: 'faerie-fire', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster) });
      }
    },
  },

  'divine-smite': {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'any', range: 5 },
    onHit: {
      melee: true,
      // 2d8 Radiant, one more d8 for each slot level above 1 and against a Fiend or an Undead.
      damage: (c) => ({ dice: dice(2 + c.up + (['fiend', 'undead'].includes(c.targets[0]!.creatureType) ? 1 : 0), 8), type: 'radiant' }),
    },
    cast() {},
  },
  'searing-smite': {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'any', range: 5 },
    onHit: { melee: true, damage: (c) => ({ dice: dice(1 + c.up, 6), type: 'fire' }) },
    cast(c) {
      // The fire keeps burning at the start of the target's turns until it makes a Constitution save.
      addEffect(c.ctx, c.targets[0]!, {
        id: 'searing-smite',
        sourceId: c.caster.id,
        value: 1 + c.up,
        save: { ability: 'con', dc: c.dc },
        until: forOneMinute(c.caster),
      });
    },
  },
  'ensnaring-strike': {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'any', range: 5 },
    onHit: { melee: false },
    cast(c) {
      const target = c.targets[0]!;
      concentrate(c);
      const big = SIZES.indexOf(target.size) >= SIZES.indexOf('large');
      const saved = rollSave(c.ctx, target, 'str', c.dc, { source: c.spell.index, against: ['restrained'], ...(big ? { advantage: 'Large or larger' } : {}) });
      if (saved) return breakConcentration(c.ctx, c.caster);
      addCondition(c.ctx, target, {
        id: 'restrained',
        source: c.spell.index,
        sourceId: c.caster.id,
        concentrationOf: c.caster.id,
        // Breaking free is a Strength check with an action; here the creature tries at the end of each of its turns.
        save: { ability: 'str', dc: c.dc },
        damage: { dice: dice(1 + c.up, 6), type: 'piercing' },
        until: forOneMinute(c.caster),
      });
    },
  },
  'hunters-mark': {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 90 },
    // With the quarry dead, the mark moves to a new creature without another casting.
    again: 'mark-free',
    cast(c) {
      if (c.caster.concentration !== c.spell.index) concentrate(c);
      removeEffects(c.ctx, c.caster, (e) => e.id === 'mark-free');
      for (const other of Object.values(c.ctx.enc.combatants)) {
        removeEffects(c.ctx, other, (e) => e.id === 'hunters-mark' && e.sourceId === c.caster.id);
      }
      addEffect(c.ctx, c.targets[0]!, { id: 'hunters-mark', sourceId: c.caster.id, concentrationOf: c.caster.id, value: c.castLevel });
    },
  },
  'divine-favor': {
    time: 'bonus',
    target: { type: 'self' },
    cast(c) {
      addEffect(c.ctx, c.caster, { id: 'divine-favor', sourceId: c.caster.id, until: forOneMinute(c.caster) });
    },
  },
  heroism: {
    time: 'action',
    target: { type: 'creatures', count: 1, perSlot: 1, who: 'ally', range: 'touch' },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        removeConditions(c.ctx, target, (state) => state.id === 'frightened');
        addEffect(c.ctx, target, {
          id: 'heroism',
          sourceId: c.caster.id,
          concentrationOf: c.caster.id,
          value: Math.max(1, c.abilityModifier),
          until: forOneMinute(c.caster),
        });
      }
    },
  },
  'protection-from-evil-and-good': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch' },
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.targets[0]!, { id: 'protection-from-evil', sourceId: c.caster.id, concentrationOf: c.caster.id });
    },
  },
  entangle: {
    time: 'action',
    target: { type: 'area', max: 4, range: 90, shape: { kind: 'cube', feet: 20 } },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        if (rollSave(c.ctx, target, 'str', c.dc, { source: c.spell.index, against: ['restrained'] })) continue;
        addCondition(c.ctx, target, {
          id: 'restrained',
          source: c.spell.index,
          sourceId: c.caster.id,
          concentrationOf: c.caster.id,
          // Breaking free is a Strength check with an action; here the creature tries at the end of each of its turns.
          save: { ability: 'str', dc: c.dc },
          until: forOneMinute(c.caster),
        });
      }
    },
  },
  longstrider: {
    time: 'action',
    target: { type: 'creatures', count: 1, perSlot: 1, who: 'ally', range: 'touch' },
    cast(c) {
      for (const target of c.targets) addEffect(c.ctx, target, { id: 'longstrider', sourceId: c.caster.id });
    },
  },

  /* Level 2 */
  'shining-smite': {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'any', range: 5 },
    onHit: { melee: true, damage: (c) => ({ dice: dice(2 + c.up, 6), type: 'radiant' }) },
    cast(c) {
      // The target glows: attack rolls against it have Advantage and it gains nothing from being Invisible.
      concentrate(c);
      addEffect(c.ctx, c.targets[0]!, { id: 'faerie-fire', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster) });
    },
  },
  'magic-weapon': {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch' },
    cast(c) {
      // +1 to attack and damage rolls with weapons; +2 with a level 3 to 5 slot, +3 above.
      addEffect(c.ctx, c.targets[0]!, { id: 'magic-weapon', sourceId: c.caster.id, value: c.castLevel >= 6 ? 3 : c.castLevel >= 3 ? 2 : 1 });
    },
  },
  barkskin: {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch' },
    cast(c) {
      addEffect(c.ctx, c.targets[0]!, { id: 'barkskin', sourceId: c.caster.id });
    },
  },
  'hold-person': {
    time: 'action',
    target: { type: 'creatures', count: 1, perSlot: 1, who: 'any', range: 60 },
    fits: (target) => target.creatureType === 'humanoid',
    cast(c) {
      const wrong = c.targets.find((target) => target.creatureType !== 'humanoid');
      if (wrong) throw new RuleError('invalid-target', `Hold Person affects only Humanoids; ${wrong.name} is not one`);
      concentrate(c);
      for (const target of c.targets) {
        if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index })) continue;
        addCondition(c.ctx, target, {
          id: 'paralyzed',
          source: c.spell.index,
          sourceId: c.caster.id,
          concentrationOf: c.caster.id,
          save: { ability: 'wis', dc: c.dc },
          until: forOneMinute(c.caster),
        });
      }
    },
  },
  'blindness-deafness': {
    time: 'action',
    target: { type: 'creatures', count: 1, perSlot: 1, who: 'any', range: 120 },
    cast(c) {
      for (const target of c.targets) {
        if (rollSave(c.ctx, target, 'con', c.dc, { source: c.spell.index })) continue;
        addCondition(c.ctx, target, {
          id: 'blinded',
          source: c.spell.index,
          sourceId: c.caster.id,
          save: { ability: 'con', dc: c.dc },
          until: forOneMinute(c.caster),
        });
      }
    },
  },
  'spiritual-weapon': {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.caster, {
        id: 'spiritual-weapon',
        sourceId: c.caster.id,
        ...held(c),
        until: forOneMinute(c.caster),
        value: c.castLevel,
      });
      spiritualWeaponAttack(c.ctx, c.caster, c.targets[0]!, c.attackBonus, c.abilityModifier);
    },
  },
  aid: {
    time: 'action',
    target: { type: 'creatures', count: 3, who: 'any', range: 30 },
    outside: anyone,
    cast(c) {
      const bonus = 5 * (c.castLevel - 1);
      for (const target of c.targets) {
        const old = target.effects.find((e) => e.id === 'aid')?.value ?? 0;
        if (old >= bonus) continue;
        removeEffects(c.ctx, target, (e) => e.id === 'aid');
        target.hpMax += bonus - old;
        addEffect(c.ctx, target, { id: 'aid', sourceId: c.caster.id, value: bonus });
        heal(c.ctx, target, bonus - old, { source: c.spell.name, sourceId: c.caster.id });
      }
    },
  },
  'lesser-restoration': {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'any', range: 'touch' },
    choices: RESTORABLE,
    outside: suffering(RESTORABLE),
    cast(c) {
      const target = c.targets[0]!;
      const wanted = RESTORABLE.find((id) => id === c.choice) ?? RESTORABLE.find((id) => target.conditions.some((s) => s.id === id));
      if (wanted) removeConditions(c.ctx, target, (s) => s.id === wanted);
    },
  },
  'prayer-of-healing': {
    time: 'minutes',
    target: { type: 'creatures', count: 5, who: 'any', range: 30 },
    outside: hurt,
    cast(c) {
      for (const target of c.targets) {
        const rolled = rollDamage(c.ctx, { dice: dice(2 + c.up, 8), type: 'radiant', label: c.spell.name }).total;
        heal(c.ctx, target, rolled, { source: c.spell.name, sourceId: c.caster.id });
      }
    },
  },
  'scorching-ray': {
    time: 'action',
    target: { type: 'creatures', count: 3, perSlot: 1, who: 'any', range: 120, repeat: true },
    cast(c) {
      for (const target of assign(c.targets, 3 + c.up)) {
        if (target.dead) continue;
        const outcome = spellAttack(c, target, { melee: false, range: 120 });
        if (outcome.hit) damage(c, target, '2d6', 'fire', { critical: outcome.critical, attackRoll: true });
      }
    },
  },
  shatter: {
    time: 'action',
    target: { type: 'area', max: 2, range: 60, shape: { kind: 'sphere', feet: 10 } },
    cast(c) {
      areaDamage(c, c.targets, 'con', dice(3 + c.up, 8), 'thunder', 'half');
    },
  },
  'misty-step': {
    time: 'bonus',
    target: { type: 'self' },
    leap: 'near',
    choices: (caster) => (hasFeature(caster, 'steps-of-the-fey') ? FEY_STEPS.slice(0, hasFeature(caster, 'misty-escape') ? 4 : 2) : undefined),
    cast: mistyStep,
  },
  'acid-arrow': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 90 },
    cast(c) {
      const target = c.targets[0]!;
      const outcome = spellAttack(c, target, { melee: false, range: 90 });
      if (!outcome.hit) return void damage(c, target, dice(4 + c.up, 4), 'acid', { halved: true });
      damage(c, target, dice(4 + c.up, 4), 'acid', { critical: outcome.critical, attackRoll: true });
      if (!target.dead) {
        addEffect(c.ctx, target, {
          id: 'acid-arrow',
          sourceId: c.caster.id,
          value: 2 + c.up,
          until: untilEndOfNextTurn(c.ctx, target),
        });
      }
    },
  },
  blur: {
    time: 'action',
    target: { type: 'self' },
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.caster, { id: 'blur', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster) });
    },
  },
  invisibility: {
    time: 'action',
    target: { type: 'creatures', count: 1, perSlot: 1, who: 'any', range: 'touch' },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        addCondition(c.ctx, target, { id: 'invisible', source: 'invisibility', sourceId: c.caster.id, concentrationOf: c.caster.id });
      }
    },
  },
  /* Level 3 */
  fireball: {
    time: 'action',
    target: { type: 'area', max: 4, range: 150, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      areaDamage(c, c.targets, 'dex', dice(8 + c.up, 6), 'fire', 'half');
    },
  },
  'lightning-bolt': {
    time: 'action',
    target: { type: 'area', max: 4, range: 60, shape: { kind: 'line', feet: 100, own: true } },
    cast(c) {
      areaDamage(c, c.targets, 'dex', dice(8 + c.up, 6), 'lightning', 'half');
    },
  },
  'mass-healing-word': {
    time: 'bonus',
    target: { type: 'creatures', count: 6, who: 'any', range: 60 },
    outside: hurt,
    cast(c) {
      for (const target of c.targets) healing(c, target, dice(2 + c.up, 4));
    },
  },
  revivify: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 'touch', dead: true },
    // Its minute is over by the time a fight is: outside one it is offered for nobody, and no slot goes on a story it cannot have.
    outside: () => false,
    cast(c) {
      if (c.ctx.enc.mode !== 'combat') {
        throw new RuleError('too-late', 'Revivify works only within a minute of the death; outside a fight that moment has passed');
      }
      revive(c.ctx, c.targets[0]!, c.spell.name);
    },
  },
  'spirit-guardians': emanation('spirit-guardians', 3),
  haste: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'ally', range: 30 },
    cast(c) {
      concentrate(c);
      const target = c.targets[0]!;
      addEffect(c.ctx, target, { id: 'haste', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster) });
      // The extra action is there from the turn the spell lands.
      if (currentOf(c) === target.id) target.turn.hasteAction = true;
    },
  },
  slow: {
    time: 'action',
    target: { type: 'area', max: 6, range: 120, shape: { kind: 'cube', feet: 40 }, choose: true },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index })) continue;
        addEffect(c.ctx, target, {
          id: 'slow',
          sourceId: c.caster.id,
          concentrationOf: c.caster.id,
          until: forOneMinute(c.caster),
          save: { ability: 'wis', dc: c.dc },
        });
      }
    },
  },
  'hypnotic-pattern': {
    time: 'action',
    target: { type: 'area', max: 6, range: 120, shape: { kind: 'cube', feet: 30 } },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index, against: ['charmed'] })) continue;
        const state = { source: c.spell.index, sourceId: c.caster.id, concentrationOf: c.caster.id, endsOnDamage: true, until: forOneMinute(c.caster) };
        if (addCondition(c.ctx, target, { id: 'charmed', ...state })) addCondition(c.ctx, target, { id: 'incapacitated', ...state });
      }
    },
  },
  fear: {
    time: 'action',
    target: { type: 'area', max: 3, range: 'self', shape: { kind: 'cone', feet: 30 } },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index, against: ['frightened'] })) continue;
        addCondition(c.ctx, target, {
          id: 'frightened',
          source: c.spell.index,
          sourceId: c.caster.id,
          concentrationOf: c.caster.id,
          save: { ability: 'wis', dc: c.dc },
          until: forOneMinute(c.caster),
        });
      }
    },
  },
  'beacon-of-hope': {
    time: 'action',
    target: { type: 'creatures', count: 8, who: 'ally', range: 30 },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        addEffect(c.ctx, target, { id: 'beacon-of-hope', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster) });
      }
    },
  },
  'protection-from-energy': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch' },
    choices: ENERGY_TYPES,
    cast(c) {
      concentrate(c);
      const type = ENERGY_TYPES.find((entry) => entry === c.choice) ?? 'fire';
      addEffect(c.ctx, c.targets[0]!, { id: 'energy-protection', sourceId: c.caster.id, concentrationOf: c.caster.id, damageType: type });
    },
  },
  'vampiric-touch': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 'touch' },
    again: 'vampiric-touch',
    cast(c) {
      if (!c.caster.effects.some((e) => e.id === 'vampiric-touch')) {
        concentrate(c);
        addEffect(c.ctx, c.caster, { id: 'vampiric-touch', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster), value: c.castLevel });
      }
      const target = c.targets[0]!;
      const outcome = spellAttack(c, target, { melee: true });
      if (!outcome.hit) return;
      const dealt = damage(c, target, dice(c.castLevel, 6), 'necrotic', { critical: outcome.critical, attackRoll: true });
      heal(c.ctx, c.caster, Math.floor(dealt / 2), { source: c.spell.name, sourceId: c.caster.id });
    },
  },

  /* Level 4 */
  banishment: {
    time: 'action',
    target: { type: 'creatures', count: 1, perSlot: 1, who: 'any', range: 30 },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        if (rollSave(c.ctx, target, 'cha', c.dc, { source: c.spell.index })) continue;
        const state = { sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster) };
        // Gone to a demiplane: out of the fight until the spell ends.
        addCondition(c.ctx, target, { id: 'incapacitated', source: c.spell.index, ...state });
        addEffect(c.ctx, target, { id: 'banished', ...state });
      }
    },
  },
  blight: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 30 },
    cast(c) {
      const target = c.targets[0]!;
      // A Plant creature fails the save automatically.
      if (target.creatureType === 'plant') return void damage(c, target, dice(8 + c.up, 8), 'necrotic');
      saveForDamage(c, target, 'con', dice(8 + c.up, 8), 'necrotic', 'half');
    },
  },
  'dimension-door': {
    time: 'action',
    target: { type: 'self' },
    leap: 'any',
    cast(c) {
      teleport(c.ctx, c.caster, c.at, LEAPS.any);
    },
  },
  'greater-invisibility': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch' },
    cast(c) {
      concentrate(c);
      addCondition(c.ctx, c.targets[0]!, {
        id: 'invisible',
        source: 'greater-invisibility',
        sourceId: c.caster.id,
        concentrationOf: c.caster.id,
        until: forOneMinute(c.caster),
      });
    },
  },
  'ice-storm': {
    time: 'action',
    target: { type: 'area', max: 4, range: 300, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      areaDamage(c, c.targets, 'dex', [{ dice: dice(2 + c.up, 10), type: 'bludgeoning' }, { dice: '4d6', type: 'cold' }], 'cold', 'half');
    },
  },
  stoneskin: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch' },
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.targets[0]!, { id: 'stoneskin', sourceId: c.caster.id, concentrationOf: c.caster.id });
    },
  },
  'death-ward': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch' },
    outside: without('death-ward'),
    cast: (c) => addEffect(c.ctx, c.targets[0]!, { id: 'death-ward', sourceId: c.caster.id }),
  },
  'aura-of-life': {
    time: 'action',
    target: { type: 'self' },
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.caster, { id: 'aura-of-life', sourceId: c.caster.id, concentrationOf: c.caster.id });
    },
  },
  'vitriolic-sphere': {
    time: 'action',
    target: { type: 'area', max: 4, range: 150, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      for (const target of areaDamage(c, c.targets, 'dex', dice(10 + 2 * c.up, 4), 'acid', 'half')) {
        // Those who failed keep burning: 5d4 more at the end of their next turn.
        if (!target.dead) addEffect(c.ctx, target, { id: 'acid-arrow', sourceId: c.caster.id, value: 5, until: untilEndOfNextTurn(c.ctx, target) });
      }
    },
  },
  'wall-of-fire': {
    time: 'action',
    target: { type: 'area', max: 3, range: 120, shape: { kind: 'line', feet: 60 } },
    cast(c) {
      concentrate(c);
      areaDamage(c, c.targets, 'dex', dice(5 + c.up, 8), 'fire', 'half');
      hazard(c, 'dex', dice(5 + c.up, 8), 'fire', 'enemies');
    },
  },

  'conjure-animals': {
    time: 'action',
    target: { type: 'area', max: 4, range: 60, shape: { kind: 'sphere', feet: 10 }, spares: true },
    cast(c) {
      // A spectral pack fills the area: creatures there save or are savaged, now and whenever they end a turn in it.
      concentrate(c);
      const foes = c.targets.filter((target) => hostile(c.caster, target));
      areaDamage(c, foes, 'dex', dice(3 + c.up, 10), 'slashing', 'none');
      hazard(c, 'dex', dice(3 + c.up, 10), 'slashing', 'enemies', true);
    },
  },

  /* Level 5 */
  'cone-of-cold': {
    time: 'action',
    target: { type: 'area', max: 6, range: 'self', shape: { kind: 'cone', feet: 60 } },
    cast(c) {
      areaDamage(c, c.targets, 'con', dice(8 + c.up, 8), 'cold', 'half');
    },
  },
  'hold-monster': {
    time: 'action',
    target: { type: 'creatures', count: 1, perSlot: 1, who: 'any', range: 90 },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index, against: ['paralyzed'] })) continue;
        addCondition(c.ctx, target, {
          id: 'paralyzed',
          source: c.spell.index,
          sourceId: c.caster.id,
          concentrationOf: c.caster.id,
          save: { ability: 'wis', dc: c.dc },
          until: forOneMinute(c.caster),
        });
      }
    },
  },
  'mass-cure-wounds': {
    time: 'action',
    target: { type: 'creatures', count: 6, who: 'any', range: 60 },
    outside: hurt,
    cast(c) {
      for (const target of c.targets) healing(c, target, dice(5 + c.up, 8));
    },
  },
  'flame-strike': {
    time: 'action',
    target: { type: 'area', max: 2, range: 60, shape: { kind: 'sphere', feet: 10 } },
    cast(c) {
      const each = dice(5 + c.up, 6);
      areaDamage(c, c.targets, 'dex', [{ dice: each, type: 'fire' }, { dice: each, type: 'radiant' }], 'fire', 'half');
    },
  },
  'greater-restoration': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 'touch' },
    choices: GREAT_CHOICES,
    outside: (target) => (target.exhaustion ?? 0) > 0 || suffering(GREATLY_RESTORABLE)(target),
    cast(c) {
      const target = c.targets[0]!;
      const wanted = GREATLY_RESTORABLE.find((id) => id === c.choice) ?? GREATLY_RESTORABLE.find((id) => target.conditions.some((s) => s.id === id));
      // Asked for, or the one thing there is to lift: a level of Exhaustion.
      if (c.choice === 'exhaustion' || (!c.choice && !wanted)) return tire(c.ctx, target, -1);
      if (wanted) removeConditions(c.ctx, target, (s) => s.id === wanted || (wanted === 'charmed' && s.source === 'hypnotic-pattern'));
    },
  },
  'raise-dead': {
    time: 'minutes',
    target: { type: 'creatures', count: 1, who: 'any', range: 'touch', dead: true },
    fits: (target) => target.creatureType !== 'undead',
    outside: anyone,
    cast(c) {
      const target = c.targets[0]!;
      if (target.creatureType === 'undead') throw new RuleError('invalid-target', 'Raise Dead does not work on a creature that was Undead');
      revive(c.ctx, target, c.spell.name);
    },
  },
  cloudkill: {
    time: 'action',
    target: { type: 'area', max: 4, range: 120, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      concentrate(c);
      areaDamage(c, c.targets, 'con', dice(5 + c.up, 8), 'poison', 'half');
      hazard(c, 'con', dice(5 + c.up, 8), 'poison', 'all');
    },
  },
  'insect-plague': {
    time: 'action',
    target: { type: 'area', max: 4, range: 300, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      concentrate(c);
      areaDamage(c, c.targets, 'con', dice(4 + c.up, 10), 'piercing', 'half');
      hazard(c, 'con', dice(4 + c.up, 10), 'piercing', 'all');
    },
  },

  /* Level 6 */
  'chain-lightning': {
    time: 'action',
    target: { type: 'creatures', count: 4, perSlot: 1, who: 'any', range: 150 },
    cast(c) {
      const first = c.targets[0]!;
      const far = c.targets.find((target) => !within(c.ctx.enc, first, target, 30));
      if (far) throw new RuleError('out-of-range', `${far.name} is more than 30 feet from ${first.name}, where the bolts leap from`);
      areaDamage(c, c.targets, 'dex', '10d8', 'lightning', 'half');
    },
  },
  disintegrate: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    cast(c) {
      const target = c.targets[0]!;
      if (rollSave(c.ctx, target, 'dex', c.dc, { source: c.spell.index })) return;
      damage(c, target, dice(10 + 3 * c.up, 6), 'force', { modifier: 40 });
      // Reduced to 0 Hit Points, the target is dust: there is no dying, only death.
      if (!target.dead && target.hp === 0) kill(c.ctx, target);
    },
  },
  harm: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    cast: (c) => void saveForDamage(c, c.targets[0]!, 'con', '14d6', 'necrotic', 'half'),
  },
  heal: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    outside: (target) => hurt(target) || suffering(['blinded', 'deafened', 'poisoned'])(target),
    cast(c) {
      const target = c.targets[0]!;
      heal(c.ctx, target, 70 + 10 * c.up, { source: c.spell.name, sourceId: c.caster.id });
      removeConditions(c.ctx, target, (s) => s.id === 'blinded' || s.id === 'deafened' || s.id === 'poisoned');
    },
  },
  'blade-barrier': {
    time: 'action',
    target: { type: 'area', max: 3, range: 90, shape: { kind: 'line', feet: 100 } },
    cast(c) {
      concentrate(c);
      areaDamage(c, c.targets, 'dex', '6d10', 'force', 'half');
      hazard(c, 'dex', '6d10', 'force', 'enemies');
    },
  },
  sunbeam: {
    time: 'action',
    target: { type: 'area', max: 2, range: 60, shape: { kind: 'line', feet: 60, own: true } },
    again: 'sunbeam',
    cast(c) {
      if (!c.caster.effects.some((e) => e.id === 'sunbeam')) {
        concentrate(c);
        addEffect(c.ctx, c.caster, { id: 'sunbeam', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster), value: c.castLevel });
      }
      for (const target of areaDamage(c, c.targets, 'con', '6d8', 'radiant', 'half')) {
        if (!target.dead) addCondition(c.ctx, target, { id: 'blinded', source: c.spell.index, sourceId: c.caster.id, until: untilStartOfNextTurn(c.caster) });
      }
    },
  },
  'circle-of-death': {
    time: 'action',
    target: { type: 'area', max: 12, range: 150, shape: { kind: 'sphere', feet: 60 } },
    cast(c) {
      areaDamage(c, c.targets, 'con', dice(8 + 2 * c.up, 8), 'necrotic', 'half');
    },
  },
  'freezing-sphere': {
    time: 'action',
    target: { type: 'area', max: 12, range: 300, shape: { kind: 'sphere', feet: 60 } },
    cast(c) {
      areaDamage(c, c.targets, 'con', dice(10 + c.up, 6), 'cold', 'half');
    },
  },

  /* Spells of the Bard, the Druid, the Sorcerer and the Warlock: cantrips */
  'eldritch-blast': {
    time: 'action',
    // One beam, two from level 5, three from level 11: `resolveTargets` lets the caster name as many targets as there are beams.
    target: { type: 'creatures', count: 1, who: 'any', range: 120, repeat: true, beams: true },
    cast(c) {
      for (const target of assign(c.targets, beamCount(c.caster))) {
        if (!target.dead) attackForDamage(c, target, { melee: false, range: 120 }, '1d10', 'force');
      }
    },
  },
  'vicious-mockery': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    cast(c) {
      const target = c.targets[0]!;
      if (!saveForDamage(c, target, 'wis', cantripDice(c.caster, 6), 'psychic', 'none') && !target.dead) {
        addEffect(c.ctx, target, { id: 'mocked', sourceId: c.caster.id, until: untilEndOfNextTurn(c.ctx, target) });
      }
    },
  },
  'starry-wisp': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    cast(c) {
      const target = c.targets[0]!;
      if (attackForDamage(c, target, { melee: false, range: 60 }, cantripDice(c.caster, 8), 'radiant').hit && !target.dead) {
        addEffect(c.ctx, target, { id: 'lit', sourceId: c.caster.id, until: untilEndOfNextTurn(c.ctx, c.caster) });
      }
    },
  },
  'sorcerous-burst': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 120 },
    choices: BURST_TYPES,
    cast(c) {
      const target = c.targets[0]!;
      const outcome = spellAttack(c, target, { melee: false, range: 120 });
      if (!outcome.hit) return;
      const type = c.choice ? (c.choice as DamageType) : bestType(target, BURST_TYPES);
      // Each 8 rolls another d8, up to the spellcasting modifier.
      const first = Number(cantripDice(c.caster, 8).split('d')[0]) * (outcome.critical ? 2 : 1);
      let left = Math.max(0, c.abilityModifier);
      const rolls = Array.from({ length: first }, () => c.ctx.rng.die(8));
      for (let i = 0; i < rolls.length && left > 0; i++) {
        if (rolls[i] !== 8) continue;
        rolls.push(c.ctx.rng.die(8));
        left -= 1;
      }
      const kind = transmuted(c, type);
      const bonus = damageBonus(c, kind);
      const total = rolls.reduce((sum, roll) => sum + roll, 0) + bonus;
      const part = empower(c, { label: c.spell.name, dice: `${rolls.length}d8${bonus ? `+${bonus}` : ''}`, rolls, total, type: kind });
      applyDamage(c.ctx, target, [part, ...hitRiders(c.ctx, c.caster, target, outcome.critical)], { source: c.spell.name, sourceId: c.caster.id, critical: outcome.critical, attackRoll: true });
    },
  },
  'produce-flame': {
    // The flame is lit with a Bonus Action and hurled with an action; here both are one action.
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    cast: (c) => void attackForDamage(c, c.targets[0]!, { melee: false, range: 60 }, cantripDice(c.caster, 8), 'fire'),
  },
  shillelagh: {
    time: 'bonus',
    target: { type: 'self' },
    cast(c) {
      addEffect(c.ctx, c.caster, { id: 'shillelagh', sourceId: c.caster.id, until: forOneMinute(c.caster) });
    },
  },
  'true-strike': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 600 },
    weapon: true,
    // Resolved as a weapon attack in commands.ts.
    cast: () => undefined,
  },

  /* Level 1 */
  hex: {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 90 },
    // Eldritch Hex: the ability whose saves the target makes with Disadvantage.
    choices: (caster) => (hasFeature(caster, 'eldritch-hex') ? ABILITIES : undefined),
    again: 'hex-free',
    cast(c) {
      if (c.caster.concentration !== c.spell.index) concentrate(c);
      removeEffects(c.ctx, c.caster, (e) => e.id === 'hex-free');
      for (const other of Object.values(c.ctx.enc.combatants)) removeEffects(c.ctx, other, (e) => e.id === 'hex' && e.sourceId === c.caster.id);
      const cursed = hasFeature(c.caster, 'eldritch-hex') ? { choice: c.choice ?? 'wis' } : {};
      addEffect(c.ctx, c.targets[0]!, { id: 'hex', sourceId: c.caster.id, concentrationOf: c.caster.id, value: c.castLevel, ...cursed });
    },
  },
  'hellish-rebuke': {
    // Cast as a Reaction by the engine when the character takes damage (`REACTION_SPELLS` in core.ts).
    time: 'reaction',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    cast: () => undefined,
  },
  'dissonant-whispers': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    cast(c) {
      const target = c.targets[0]!;
      if (saveForDamage(c, target, 'wis', dice(3 + c.up, 6), 'psychic', 'half') || target.dead || target.reactionUsed || effectiveSpeed(target) === 0) return;
      // It spends its Reaction to run: as far from the caster as its Speed takes it.
      target.reactionUsed = true;
      flee(c.ctx, target, c.caster);
    },
  },
  'hideous-laughter': {
    time: 'action',
    target: { type: 'creatures', count: 1, perSlot: 1, who: 'any', range: 30 },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index, against: ['prone', 'incapacitated'] })) continue;
        const state = { source: c.spell.index, sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster) };
        addCondition(c.ctx, target, { id: 'incapacitated', ...state, save: { ability: 'wis', dc: c.dc }, saveOnDamage: 'advantage' });
        addCondition(c.ctx, target, { id: 'prone', source: 'fell-laughing', sourceId: c.caster.id });
      }
    },
  },
  'charm-person': {
    time: 'action',
    target: { type: 'creatures', count: 1, perSlot: 1, who: 'enemy', range: 30 },
    fits: (target) => target.creatureType === 'humanoid',
    cast(c) {
      for (const target of c.targets) {
        if (target.creatureType !== 'humanoid') throw new RuleError('invalid-target', `${target.name} is not a Humanoid`);
        charm(c, target, { concentration: false, freeOnDamage: true });
      }
    },
  },
  command: {
    time: 'action',
    target: { type: 'creatures', count: 1, perSlot: 1, who: 'enemy', range: 60 },
    choices: ['halt', 'grovel', 'flee', 'approach', 'drop'],
    cast(c) {
      for (const target of c.targets) {
        if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index })) continue;
        // Whatever the word, the creature's next turn is gone.
        if (c.choice === 'grovel') addCondition(c.ctx, target, { id: 'prone', source: c.spell.index, sourceId: c.caster.id });
        if (c.choice === 'flee') flee(c.ctx, target, c.caster);
        addCondition(c.ctx, target, { id: 'incapacitated', source: c.spell.index, sourceId: c.caster.id, until: untilEndOfNextTurn(c.ctx, target) });
      }
    },
  },
  'color-spray': {
    time: 'action',
    target: { type: 'area', max: 2, range: 'self', shape: { kind: 'cone', feet: 15 } },
    cast(c) {
      for (const target of c.targets) {
        if (rollSave(c.ctx, target, 'con', c.dc, { source: c.spell.index, against: ['blinded'] })) continue;
        addCondition(c.ctx, target, { id: 'blinded', source: c.spell.index, sourceId: c.caster.id, until: untilEndOfNextTurn(c.ctx, c.caster) });
      }
    },
  },
  'expeditious-retreat': {
    time: 'bonus',
    target: { type: 'self' },
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.caster, { id: 'expeditious-retreat', sourceId: c.caster.id, concentrationOf: c.caster.id });
      c.caster.turn.movement += effectiveSpeed(c.caster);
    },
  },
  grease: {
    time: 'action',
    target: { type: 'area', max: 2, range: 60, shape: { kind: 'cube', feet: 10 } },
    cast(c) {
      for (const target of c.targets) trip(c, target, 'dex');
      hazard(c, 'dex', '', 'bludgeoning', 'enemies', true, { causes: 'prone', until: forOneMinute(c.caster) });
    },
  },

  /* Level 2 */
  'mirror-image': {
    time: 'action',
    target: { type: 'self' },
    cast(c) {
      addEffect(c.ctx, c.caster, { id: 'mirror-image', sourceId: c.caster.id, until: forOneMinute(c.caster), value: 3 });
    },
  },
  suggestion: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 30 },
    cast(c) {
      concentrate(c);
      pacify(c, c.targets[0]!, { concentration: true, freeOnDamage: true });
    },
  },
  'ray-of-enfeeblement': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    cast(c) {
      const target = c.targets[0]!;
      concentrate(c);
      if (rollSave(c.ctx, target, 'con', c.dc, { source: c.spell.index })) {
        addEffect(c.ctx, target, { id: 'mocked', sourceId: c.caster.id, until: untilStartOfNextTurn(c.caster), value: 1 });
        return;
      }
      addEffect(c.ctx, target, { id: 'enfeebled', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster), save: { ability: 'con', dc: c.dc } });
    },
  },
  'mind-spike': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 120 },
    cast(c) {
      const target = c.targets[0]!;
      concentrate(c);
      if (!saveForDamage(c, target, 'wis', dice(3 + c.up, 8), 'psychic', 'half') && !target.dead) {
        addEffect(c.ctx, target, { id: 'lit', sourceId: c.caster.id, concentrationOf: c.caster.id });
      }
    },
  },
  'phantasmal-force': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 60 },
    cast(c) {
      const target = c.targets[0]!;
      concentrate(c);
      if (rollSave(c.ctx, target, 'int', c.dc, { source: c.spell.index })) return;
      // The phantasm hurts 2d8 a round; studying it away is the save at the end of each turn.
      addEffect(c.ctx, target, { id: 'haunted', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster), value: 1, save: { ability: 'int', dc: c.dc }, damage: { dice: '2d8', type: 'psychic' } });
    },
  },
  web: {
    time: 'action',
    target: { type: 'area', max: 4, range: 60, shape: { kind: 'cube', feet: 20 } },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) snare(c, target, 'dex');
      hazard(c, 'dex', '', 'bludgeoning', 'enemies', true, { causes: 'restrained', atStart: true });
    },
  },
  moonbeam: {
    time: 'action',
    target: { type: 'area', max: 1, range: 120, shape: { kind: 'sphere', feet: 5 } },
    again: 'moonbeam',
    cast(c) {
      if (!c.again) keepRunning(c, 'moonbeam');
      areaDamage(c, c.targets, 'con', dice(c.castLevel, 10), 'radiant', 'half');
      hazard(c, 'con', dice(c.castLevel, 10), 'radiant', 'enemies');
    },
  },
  'flaming-sphere': {
    time: 'action',
    target: { type: 'area', max: 1, range: 60, shape: { kind: 'sphere', feet: 5 } },
    again: 'flaming-sphere',
    againTime: 'bonus',
    cast(c) {
      if (!c.again) keepRunning(c, 'flaming-sphere');
      areaDamage(c, c.targets, 'dex', dice(c.castLevel, 6), 'fire', 'half');
      hazard(c, 'dex', dice(c.castLevel, 6), 'fire', 'enemies');
    },
  },
  'flame-blade': {
    time: 'bonus',
    target: { type: 'self' },
    again: 'flame-blade',
    againTime: 'action',
    againTarget: { type: 'creatures', count: 1, who: 'any', range: 'touch' },
    cast(c) {
      if (!c.again) return keepRunning(c, 'flame-blade');
      const target = c.targets[0]!;
      const outcome = spellAttack(c, target, { melee: true });
      if (outcome.hit) damage(c, target, dice(c.castLevel + 1, 6), 'fire', { modifier: c.abilityModifier, critical: outcome.critical, attackRoll: true });
    },
  },
  'heat-metal': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 60 },
    again: 'heat-metal',
    againTime: 'bonus',
    againFits: (target, caster) => target.effects.some((e) => e.id === 'heated' && e.sourceId === caster.id),
    // Beasts, oozes and the like carry no metal to heat.
    fits: (target) => METAL_BEARERS.includes(target.creatureType),
    cast(c) {
      const target = c.targets[0]!;
      if (!METAL_BEARERS.includes(target.creatureType)) throw new RuleError('invalid-target', `${target.name} wears and carries no metal`);
      if (!c.again) keepRunning(c, 'heat-metal');
      damage(c, target, dice(c.castLevel, 8), 'fire');
      if (target.dead) return;
      // A creature that fails the save cannot let go of the metal, or wears it: it fights at Disadvantage until the caster's next turn.
      const steady = rollSave(c.ctx, target, 'con', c.dc, { source: c.spell.index });
      addEffect(c.ctx, target, { id: 'heated', sourceId: c.caster.id, concentrationOf: c.caster.id, value: steady ? 0 : 1 });
    },
  },
  'dragons-breath': {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch' },
    choices: AFFINITY_TYPES,
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.targets[0]!, {
        id: 'dragons-breath',
        sourceId: c.caster.id,
        concentrationOf: c.caster.id,
        until: forOneMinute(c.caster),
        value: 1 + c.castLevel,
        damageType: transmuted(c, (c.choice as DamageType | undefined) ?? 'fire'),
        // The bearer's cone uses the save DC of the spell.
        dc: c.dc,
      });
    },
  },

  /* Level 3 */
  'call-lightning': {
    time: 'action',
    target: { type: 'area', max: 2, range: 120, shape: { kind: 'sphere', feet: 5 } },
    again: 'call-lightning',
    cast(c) {
      if (!c.again) keepRunning(c, 'call-lightning');
      areaDamage(c, c.targets, 'dex', dice(c.castLevel, 10), 'lightning', 'half');
    },
  },
  'sleet-storm': {
    time: 'action',
    target: { type: 'area', max: 4, range: 150, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) trip(c, target, 'dex');
      hazard(c, 'dex', '', 'cold', 'all', true, { causes: 'prone', atStart: true });
    },
  },
  'stinking-cloud': {
    time: 'action',
    target: { type: 'area', max: 4, range: 90, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      // Creatures choke at the start of their own turns, not when the cloud appears.
      concentrate(c);
      hazard(c, 'con', '', 'poison', 'all', true, { causes: 'nausea', atStart: true });
    },
  },
  'bestow-curse': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 'touch' },
    choices: ['wound', 'feeble'],
    cast(c) {
      const target = c.targets[0]!;
      touch(c, target);
      const lasting = c.castLevel >= 5;
      if (!lasting) concentrate(c);
      if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index })) return;
      // "wound" adds 1d8 Necrotic damage to the caster's hits, "feeble" gives Disadvantage on attacks against the caster.
      addEffect(c.ctx, target, { id: 'cursed', sourceId: c.caster.id, value: c.choice === 'feeble' ? 0 : 1, ...(lasting ? {} : { concentrationOf: c.caster.id, until: forOneMinute(c.caster) }) });
    },
  },
  fly: {
    time: 'action',
    target: { type: 'creatures', count: 1, perSlot: 1, who: 'ally', range: 'touch' },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        const before = effectiveSpeed(target);
        addEffect(c.ctx, target, { id: 'fly', sourceId: c.caster.id, concentrationOf: c.caster.id });
        if (currentOf(c) === target.id) target.turn.movement += Math.max(0, effectiveSpeed(target) - before);
      }
    },
  },

  /* Level 4 */
  'charm-monster': {
    time: 'action',
    target: { type: 'creatures', count: 1, perSlot: 1, who: 'enemy', range: 30 },
    cast(c) {
      for (const target of c.targets) charm(c, target, { concentration: false, freeOnDamage: true });
    },
  },
  confusion: {
    time: 'action',
    target: { type: 'area', max: 2, range: 90, shape: { kind: 'sphere', feet: 10 } },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index })) continue;
        addEffect(c.ctx, target, { id: 'confused', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster), save: { ability: 'wis', dc: c.dc } });
      }
    },
  },
  'phantasmal-killer': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 120 },
    cast(c) {
      const target = c.targets[0]!;
      const damageDice = dice(c.castLevel, 10);
      if (saveForDamage(c, target, 'wis', damageDice, 'psychic', 'half') || target.dead) return;
      concentrate(c);
      addEffect(c.ctx, target, {
        id: 'haunted',
        sourceId: c.caster.id,
        concentrationOf: c.caster.id,
        until: forOneMinute(c.caster),
        save: { ability: 'wis', dc: c.dc },
        damage: { dice: damageDice, type: 'psychic' },
      });
    },
  },
  'fire-shield': {
    time: 'action',
    target: { type: 'self' },
    choices: ['warm', 'chill'],
    cast(c) {
      // A warm shield resists Cold and burns with Fire; a chill shield is the other way round.
      addEffect(c.ctx, c.caster, { id: 'fire-shield', sourceId: c.caster.id, damageType: c.choice === 'chill' ? 'fire' : 'cold' });
    },
  },
  'freedom-of-movement': {
    time: 'action',
    target: { type: 'creatures', count: 1, perSlot: 1, who: 'ally', range: 'touch' },
    cast(c) {
      for (const target of c.targets) {
        addEffect(c.ctx, target, { id: 'freedom-of-movement', sourceId: c.caster.id });
        removeConditions(c.ctx, target, (s) => s.id === 'grappled' || ((s.id === 'restrained' || s.id === 'paralyzed') && s.source !== 'grapple'));
      }
    },
  },
  'conjure-minor-elementals': {
    time: 'action',
    target: { type: 'self' },
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.caster, { id: 'minor-elementals', sourceId: c.caster.id, concentrationOf: c.caster.id, value: 2 + c.up });
    },
  },
  'conjure-woodland-beings': emanation('woodland-beings', 5),
  'dominate-beast': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 60 },
    fits: (target) => target.creatureType === 'beast',
    cast(c) {
      const target = c.targets[0]!;
      if (target.creatureType !== 'beast') throw new RuleError('invalid-target', `${target.name} is not a Beast`);
      concentrate(c);
      pacify(c, target, { concentration: true, freeOnDamage: false });
    },
  },
  compulsion: {
    time: 'action',
    target: { type: 'area', max: 6, range: 30 },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index, against: ['charmed'] })) continue;
        // Driven away from whoever it was fighting, turn after turn.
        if (addCondition(c.ctx, target, { id: 'charmed', source: c.spell.index, sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster), save: { ability: 'wis', dc: c.dc } })) flee(c.ctx, target, c.caster);
      }
    },
  },

  /* Level 5 */
  'dominate-person': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 60 },
    fits: (target) => target.creatureType === 'humanoid',
    cast(c) {
      const target = c.targets[0]!;
      if (target.creatureType !== 'humanoid') throw new RuleError('invalid-target', `${target.name} is not a Humanoid`);
      concentrate(c);
      pacify(c, target, { concentration: true, freeOnDamage: false });
    },
  },
  contagion: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 'touch' },
    cast(c) {
      const target = c.targets[0]!;
      touch(c, target);
      if (saveForDamage(c, target, 'con', '11d8', 'necrotic', 'none') || target.dead) return;
      addCondition(c.ctx, target, { id: 'poisoned', source: c.spell.index, sourceId: c.caster.id, save: { ability: 'con', dc: c.dc } });
    },
  },
  'arcane-hand': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 120 },
    again: 'arcane-hand',
    againTime: 'bonus',
    choices: ['fist', 'push', 'grasp'],
    cast(c) {
      const target = c.targets[0]!;
      if (!c.again) keepRunning(c, 'arcane-hand');
      const up = c.castLevel - 5;
      if (c.choice === 'push') {
        // Forceful Hand: 5 feet, and 5 more for each point of the spellcasting modifier.
        if (!rollSave(c.ctx, target, 'str', c.dc, { source: c.spell.index })) shove(c.ctx, target, c.caster, 5 + 5 * Math.max(0, c.abilityModifier));
      } else if (c.choice === 'grasp') {
        if (rollSave(c.ctx, target, 'dex', c.dc, { source: c.spell.index, against: ['grappled'] })) return;
        const held = target.conditions.some((s) => s.source === c.spell.index);
        addCondition(c.ctx, target, { id: 'grappled', source: c.spell.index, sourceId: c.caster.id, concentrationOf: c.caster.id, escapeDc: c.dc });
        if (held) damage(c, target, dice(4 + 2 * up, 6), 'bludgeoning', { modifier: c.abilityModifier });
      } else {
        const outcome = rollAttack(c.ctx, c.caster, target, { name: c.spell.name, melee: true, bonus: c.attackBonus, spell: true, ...(isSorcery(c.caster, c.spell) ? { sorcery: true } : {}) });
        if (outcome.hit) damage(c, target, dice(5 + 2 * up, 8), 'force', { critical: outcome.critical, attackRoll: true });
      }
    },
  },
  telekinesis: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    again: 'telekinesis',
    fits: (target) => SIZES.indexOf(target.size) <= SIZES.indexOf('huge'),
    cast(c) {
      const target = c.targets[0]!;
      if (SIZES.indexOf(target.size) > SIZES.indexOf('huge')) throw new RuleError('invalid-target', `${target.name} is too big to move`);
      if (!c.again) keepRunning(c, 'telekinesis');
      if (rollSave(c.ctx, target, 'str', c.dc, { source: c.spell.index, against: ['restrained'] })) return;
      // Up to 30 feet in any direction: here, away from the caster.
      shove(c.ctx, target, c.caster, 30);
      addCondition(c.ctx, target, { id: 'restrained', source: c.spell.index, sourceId: c.caster.id, concentrationOf: c.caster.id, until: untilEndOfNextTurn(c.ctx, c.caster) });
    },
  },
  'conjure-elemental': {
    time: 'action',
    target: { type: 'area', max: 1, range: 60 },
    choices: ['lightning', 'thunder', 'fire', 'cold'],
    cast(c) {
      concentrate(c);
      const target = c.targets[0]!;
      const type = transmuted(c, (c.choice as DamageType | undefined) ?? bestType(target, ['fire', 'cold', 'lightning', 'thunder']));
      if (saveForDamage(c, target, 'dex', dice(3 + c.castLevel, 8), type, 'none') || target.dead) return;
      addCondition(c.ctx, target, {
        id: 'restrained',
        source: c.spell.index,
        sourceId: c.caster.id,
        concentrationOf: c.caster.id,
        until: forOneMinute(c.caster),
        save: { ability: 'dex', dc: c.dc },
        damage: { dice: '4d8', type },
      });
    },
  },
  mislead: {
    time: 'action',
    target: { type: 'self' },
    cast(c) {
      concentrate(c);
      // The double keeps the enemy busy while the caster slips out of sight.
      clearEngagements(c.ctx.enc, c.caster);
      addCondition(c.ctx, c.caster, { id: 'invisible', source: 'hidden', sourceId: c.caster.id, concentrationOf: c.caster.id });
    },
  },

  /* Level 6 */
  eyebite: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 60 },
    again: 'eyebite',
    choices: ['asleep', 'panicked', 'sickened'],
    cast(c) {
      const target = c.targets[0]!;
      if (!c.again) keepRunning(c, 'eyebite');
      const id: ConditionId = c.choice === 'panicked' ? 'frightened' : c.choice === 'sickened' ? 'poisoned' : 'unconscious';
      if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index, against: [id] })) return;
      const state = { source: c.spell.index, sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster) };
      if (id === 'unconscious') addCondition(c.ctx, target, { id, ...state, endsOnDamage: true });
      else {
        addCondition(c.ctx, target, { id, ...state, ...(id === 'poisoned' ? { save: { ability: 'wis' as const, dc: c.dc } } : {}) });
        if (id === 'frightened') flee(c.ctx, target, c.caster);
      }
    },
  },
  'irresistible-dance': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 30 },
    cast(c) {
      const target = c.targets[0]!;
      concentrate(c);
      if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index, against: ['charmed'] })) {
        // Even on a success the target dances away its movement until the end of its next turn.
        addEffect(c.ctx, target, { id: 'lethargy', sourceId: c.caster.id, until: untilEndOfNextTurn(c.ctx, target) });
        return;
      }
      if (target.conditionImmunities.includes('charmed')) return;
      addEffect(c.ctx, target, { id: 'dancing', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster), save: { ability: 'wis', dc: c.dc } });
    },
  },
  'flesh-to-stone': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    fits: (target) => target.creatureType !== 'construct',
    cast(c) {
      const target = c.targets[0]!;
      concentrate(c);
      if (target.creatureType === 'construct' || rollSave(c.ctx, target, 'con', c.dc, { source: c.spell.index, against: ['restrained', 'petrified'] })) {
        addEffect(c.ctx, target, { id: 'lethargy', sourceId: c.caster.id, until: untilStartOfNextTurn(c.caster) });
        return;
      }
      // Two tallies of three saves are shortened to one more failure: the save at the end of a turn frees it or turns it to stone.
      addCondition(c.ctx, target, { id: 'restrained', source: c.spell.index, sourceId: c.caster.id, concentrationOf: c.caster.id, save: { ability: 'con', dc: c.dc }, becomes: 'petrified' });
    },
  },
  'wall-of-thorns': {
    time: 'action',
    target: { type: 'area', max: 3, range: 120, shape: { kind: 'line', feet: 60 } },
    cast(c) {
      concentrate(c);
      areaDamage(c, c.targets, 'dex', dice(7 + c.up, 8), 'piercing', 'half');
      hazard(c, 'dex', dice(7 + c.up, 8), 'slashing', 'enemies');
    },
  },
  'conjure-fey': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 60 },
    again: 'conjure-fey',
    againTime: 'bonus',
    cast(c) {
      const target = c.targets[0]!;
      if (!c.again) keepRunning(c, 'conjure-fey');
      const outcome = rollAttack(c.ctx, c.caster, target, { name: c.spell.name, melee: true, bonus: c.attackBonus, spell: true });
      if (!outcome.hit) return;
      damage(c, target, dice(c.castLevel - 3, 12), 'psychic', { modifier: c.abilityModifier, critical: outcome.critical, attackRoll: true });
      if (!target.dead) addCondition(c.ctx, target, { id: 'frightened', source: c.spell.index, sourceId: c.caster.id, until: untilStartOfNextTurn(c.caster) });
    },
  },
  'mass-suggestion': {
    time: 'action',
    target: { type: 'creatures', count: 12, who: 'enemy', range: 60 },
    cast(c) {
      for (const target of c.targets) pacify(c, target, { concentration: false, freeOnDamage: true });
    },
  },
};

/** Spell indexes the engine resolves itself. */
export const SUPPORTED_SPELLS: readonly string[] = Object.keys(SPELLS);

export function hasSpellMechanics(index: string): boolean {
  return Object.hasOwn(SPELLS, index);
}

/** The values a spell's `choice` can take for this caster. */
export const spellChoices = (mechanics: SpellMechanics | undefined, caster: Combatant): readonly string[] | undefined =>
  typeof mechanics?.choices === 'function' ? mechanics.choices(caster) : mechanics?.choices;

/** Steps of the Fey: what an Archfey Warlock's Misty Step can add; the last two come with Misty Escape. */
export const FEY_STEPS = ['refreshing', 'taunting', 'disappearing', 'dreadful'] as const;

/** Misty Step, with the Archfey Warlock's extra effect on the creatures it leaves behind or on itself. */
function mistyStep(c: CastContext): void {
  const left = neighbours(c.ctx.enc, c.caster).filter(isActive);
  teleport(c.ctx, c.caster, c.at);
  if (!hasFeature(c.caster, 'steps-of-the-fey')) return;
  const failing = (target: Combatant): boolean => !rollSave(c.ctx, target, 'wis', c.dc, { source: 'steps-of-the-fey' });
  switch (c.choice) {
    case 'taunting':
      for (const target of left) if (failing(target)) addEffect(c.ctx, target, { id: 'goaded', sourceId: c.caster.id, until: untilStartOfNextTurn(c.caster) });
      break;
    case 'disappearing':
      addCondition(c.ctx, c.caster, { id: 'invisible', source: 'steps-of-the-fey', sourceId: c.caster.id, until: untilStartOfNextTurn(c.caster) });
      break;
    case 'dreadful':
      for (const target of left) {
        if (failing(target)) applyDamage(c.ctx, target, [rollDamage(c.ctx, { dice: '2d10', type: 'psychic', label: 'Dreadful Step' })], { source: 'Dreadful Step', sourceId: c.caster.id });
      }
      break;
    default:
      grantTempHp(c.ctx, c.caster, c.ctx.rng.die(10), 'Refreshing Step');
  }
}

/** The two reaches spells teleport with: 30 feet to a place in sight (Misty Step), and anywhere at all (Dimension Door). */
export const LEAPS = {
  near: { feet: 30, sight: true },
  any: { feet: 500, sight: false },
} as const satisfies Record<string, Leap>;

/**
 * Teleports a creature, out of melee and past whatever lies between, to the
 * square `at` names: a free one within reach, in sight when the magic needs
 * that. Outside a fight nobody stands anywhere, and the magic is simply spent.
 */
export function teleport(ctx: Ctx, actor: Combatant, at: Point | undefined, leap: Leap = LEAPS.near): void {
  if (!ctx.enc.board || !actor.at) return;
  if (!at) throw new RuleError('no-aim', `${actor.name} names the square to land on ("at")`);
  const to = squareOf(at);
  if (!canLandOn(ctx.enc, actor, to, leap)) {
    throw new RuleError('out-of-range', `${actor.name} teleports to a free square within ${leap.feet} feet${leap.sight ? ' that it can see' : ''}`);
  }
  boardWalk.carry?.(ctx, actor, [to], 'teleport');
}

/** The floating weapon strikes a creature within 60 feet of its caster. */
export function spiritualWeaponAttack(
  ctx: Ctx,
  caster: Combatant,
  target: Combatant,
  attackBonus: number,
  abilityModifier: number,
): void {
  const weapon = caster.effects.find((e) => e.id === 'spiritual-weapon');
  if (!weapon) throw new RuleError('no-effect', `${caster.name} has no Spiritual Weapon`);
  if (distanceFeet(ctx.enc, caster, target) > 60) throw new RuleError('out-of-range', `${target.name} is too far from the Spiritual Weapon`);
  const outcome = rollAttack(ctx, caster, target, { name: 'Spiritual Weapon', melee: true, bonus: attackBonus, spell: true, afar: true });
  if (!outcome.hit) return;
  const count = 1 + Math.floor(Math.max(0, (weapon.value ?? 2) - 2) / 2);
  const part = rollDamage(ctx, {
    dice: `${count}d8`,
    modifier: abilityModifier,
    type: 'force',
    label: 'Spiritual Weapon',
    ...(outcome.critical ? { critical: true } : {}),
  });
  applyDamage(ctx, target, [part], { source: 'Spiritual Weapon', sourceId: caster.id, ...(outcome.critical ? { critical: true } : {}) });
}

/** The targets of a spell as this caster casts it: the repeated action, more beams, a longer range. */
export function targetSpec(caster: Combatant, spell: KnownSpell, mechanics: SpellMechanics, options: { again?: boolean; distant?: boolean } = {}): SpellTarget {
  const spec = options.again ? (mechanics.againTarget ?? mechanics.target) : mechanics.target;
  if (spec.type === 'self') return spec;
  if (spec.type === 'area') {
    return spec.range === 'self' ? spec : { ...spec, range: spellRange(caster, spell, spec.range, options.distant ?? false) };
  }
  const range = spec.range === 'touch' ? (options.distant ? 30 : 'touch') : spellRange(caster, spell, spec.range, options.distant ?? false);
  return { ...spec, range, ...(spec.beams ? { count: beamCount(caster) } : {}) };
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
  if (!isSorcery(caster, spell) || mechanics?.weapon) return false;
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
function areaHit(enc: Encounter, caster: Combatant, spec: AreaSpec, aim: Aim): AreaHit | undefined {
  const shape = spec.shape!;
  const origin = shapeOrigin(shape, aim);
  const range = spec.range === 'self' ? 0 : spec.range;
  if (origin && pointFeet(enc, caster, origin, range) > range) return undefined;
  const cells = areaCells(enc, caster, shape, aim);
  return { targets: standingOn(enc, cells), cells, aim, ...(origin ? { origin } : {}) };
}

/** Ways of aiming an area at somebody from where its caster stands; `fine` looks for the aim that leaves others out. */
const areaHits = (enc: Encounter, caster: Combatant, spec: AreaSpec, fine = false): AreaHit[] =>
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

/** A spell needs a clear path to its target: nothing reaches behind Total Cover. */
function needClearPath(enc: Encounter, caster: Combatant, target: Combatant, spellName: string): void {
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
    if (target.dead !== raising) throw new RuleError('invalid-target', raising ? `${target.name} is not dead` : `${target.name} is dead`);
    if (target.effects.some((e) => e.id === 'banished')) throw new RuleError('invalid-target', `${target.name} is banished and out of reach`);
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
    if (spec.who === 'ally' && hostile(caster, target)) throw new RuleError('invalid-target', `${spellName} needs a willing target`);
    if (spec.who === 'enemy' && !hostile(caster, target)) throw new RuleError('invalid-target', `${spellName} needs an enemy target`);
    if (spec.range === 'touch') {
      if (!within(ctx.enc, target, caster, 5)) throw new RuleError('out-of-range', `${target.name} is too far away to touch`);
    } else if (distanceFeet(ctx.enc, caster, target) > spec.range) {
      throw new RuleError('out-of-range', `${target.name} is out of range of ${spellName}`);
    }
    needClearPath(ctx.enc, caster, target, spellName);
  }
  return targets;
}

/** A spell a caster can put into an item that holds spells: one of its own, of level 1 or higher, that is cast on its own turn. The room in the item says how high. */
export const storable = (known: KnownSpell): boolean =>
  known.level >= 1 && !known.ritualOnly && !('from' in known) && (SPELLS[known.index]?.time ?? known.castingTime) !== 'reaction' && !SPELLS[known.index]?.onHit && !SPELLS[known.index]?.weapon;
