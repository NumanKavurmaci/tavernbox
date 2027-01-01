/** What the spell records share: dice, attacks and saves of a casting, the areas a spell leaves behind, teleports. */
import { hasSubclass } from '../../class-parts.ts';
import type { Ability } from '../../abilities.ts';
import type { KnownSpell } from '../../character.ts';
import { METAMAGIC, TRANSMUTED_TYPES, type MetamagicId } from '../../classes.ts';
import type { DamageType } from '../../content.ts';
import { squareOf, type Leap } from '../areas.ts';
import { addCondition, addEffect, applyDamage, bestType, boardWalk, burst, circled, closeIn, effect, endOn, evades, forOneMinute, grantTempHp, hasFeature, hitRiders, hostile, isActive, isSorcery, mod, oncePerTurn, ownSpell, revelationRider, rollAttack, rollDamage, quench, rollSave, POTENT_CANTRIP, startConcentration, untilStartOfNextTurn, type Ctx, unsaddle, levelAs, spellOf } from '../core.ts';
import type { Cell, Point } from '../grid.ts';
import { canLandOn, distanceFeet, neighbours, squaresOf, untangle, wallCells, arrive } from '../space.ts';
import { RuleError, type Barrier, type Combatant, type DamagePart, type EffectId, type EffectState, type Hazard, type LightSource, type Veil } from '../types.ts';
import { shadowAt } from '../sight.ts';
import type { CastContext, SpellMechanics } from './types.ts';

/** For whom a spell does something when no fight is on (see `SpellMechanics.outside`). */
export const anyone = (): boolean => true;

export const isCantrip = (c: CastContext): boolean => c.spell.level === 0;

/** The Power Words that Words of Creation speaks to a second creature. */
export const WORDS_OF_CREATION: readonly string[] = ['power-word-heal', 'power-word-kill'];
const WORDS_FEET = 10;

/**
 * Whom a Power Word works on: the creature it was cast at and, for a Bard with
 * Words of Creation, a second one within 10 feet of the first. A second
 * creature that stands farther off is not reached, and the casting goes on.
 */
export function spoken(c: CastContext): Combatant[] {
  const [first, second] = c.targets;
  if (!first) return [];
  return second && second.id !== first.id && distanceFeet(c.ctx.enc, first, second) <= WORDS_FEET ? [first, second] : [first];
}

export const potent = (c: CastContext): boolean => isCantrip(c) && hasFeature(c.caster, 'potent-cantrip');

/** A touch spell aimed at an enemy takes the step up to it; an ally has to be within 5 feet, and Distant Spell reaches 30 feet. */
export function touch(c: CastContext, target: Combatant): void {
  if (hostile(c.caster, target) && !c.meta?.distant) closeIn(c.ctx, c.caster, target);
}

/** An invocation bound to this cantrip: Agonizing Blast, Eldritch Spear, Repelling Blast. */
export const bound = (caster: Combatant, id: 'agonizing-blast' | 'eldritch-spear' | 'repelling-blast', spell: string): boolean =>
  caster.sheet?.invocations.some((entry) => entry.id === id && entry.cantrip === spell) ?? false;

/**
 * The range of a spell in feet, with Eldritch Spear (30 feet per Warlock level), Distant Spell, and the 300 feet that
 * Improved Elemental Fury adds to a Druid cantrip that reaches 10 feet or more (Potent Spellcasting). Spare the Dying
 * reaches twice as far at levels 5, 11 and 17, and an Illusionist's illusions 60 feet farther (Improved Illusions).
 */
export function spellRange(caster: Combatant, spell: KnownSpell, feet: number, distant: boolean): number {
  const grown = spell.index === 'spare-the-dying' ? (caster.level >= 17 ? 8 : caster.level >= 11 ? 4 : caster.level >= 5 ? 2 : 1) : 1;
  const base = (spell.range ?? feet) * grown;
  const reach = base + (spell.school === 'illusion' && base >= 10 && ownSpell(spell) && caster.sheet !== undefined && hasSubclass(caster.sheet, 'illusionist') ? 60 : 0);
  const potent = spell.level === 0 && reach >= 10 && spellOf(spell, 'druid') && caster.sheet?.elementalFury === 'potent-spellcasting' && hasFeature(caster, 'improved-elemental-fury');
  return (reach + (bound(caster, 'eldritch-spear', spell.index) ? 30 * levelAs(caster, 'warlock') : 0) + (potent ? 300 : 0)) * (distant ? 2 : 1);
}

/** Pays for a Metamagic option that is used after a roll. */
export function payPoint(c: CastContext, id: MetamagicId): boolean {
  // Arcane Apotheosis has paid for this one.
  const price = c.meta?.waived === id ? 0 : METAMAGIC[id];
  const points = c.caster.resources?.['sorcery-points'] ?? 0;
  if (points < price) return false;
  c.caster.resources!['sorcery-points'] = points - price;
  c.ctx.events.push({ type: 'feature', combatantId: c.caster.id, feature: id, targets: [] });
  return true;
}

/** Empowered Spell: rerolls up to Charisma-modifier low dice of one damage roll. */
export function empower(c: CastContext, part: DamagePart): DamagePart {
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
export function transmuted(c: CastContext, type: DamageType): DamageType {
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
 * the Draconic Sorcerer's Elemental Affinity. Their names go into `named`, for the log.
 */
export function damageBonus(c: CastContext, type: DamageType, named: string[] = []): number {
  let bonus = 0;
  const add = (label: string, ability: Ability): void => {
    const more = Math.max(0, mod(c.caster, ability));
    bonus += more;
    if (more > 0) named.push(label);
  };
  if (isCantrip(c) && spellOf(c.spell, 'druid') && c.caster.sheet?.elementalFury === 'potent-spellcasting') add('Potent Spellcasting', 'wis');
  if (isCantrip(c) && bound(c.caster, 'agonizing-blast', c.spell.index)) add('Agonizing Blast', 'cha');
  if (!c.state.affinity && isSorcery(c.caster, c.spell) && c.caster.sheet?.elementalAffinity === type) {
    c.state.affinity = true;
    add('Elemental Affinity', 'cha');
  }
  if (isCantrip(c) && c.spell.source === 'class' && spellOf(c.spell, 'cleric') && c.caster.sheet?.blessedStrikes === 'potent-spellcasting') {
    add('Potent Spellcasting', 'wis');
  }
  // Radiant Soul: once per turn, a Celestial Warlock's Radiant or Fire spell deals more to one target.
  if (!c.state.radiant && (type === 'radiant' || type === 'fire') && hasFeature(c.caster, 'radiant-soul') && oncePerTurn(c.caster, 'radiant-soul')) {
    c.state.radiant = true;
    add('Radiant Soul', 'cha');
  }
  if (!c.state.empowered && c.spell.school === 'evocation' && c.spell.source === 'class' && spellOf(c.spell, 'wizard') && hasFeature(c.caster, 'empowered-evocation')) {
    c.state.empowered = true;
    add('Empowered Evocation', 'int');
  }
  return bonus;
}

/** Elemental Adept: a 1 on a damage die of a mastered type counts as a 2. */
export const adept = (c: CastContext, type: DamageType): { minimumDie?: number } => (c.caster.sheet?.elementalAdept.includes(type) ? { minimumDie: 2 } : {});

/** ...and the spell ignores Resistance to that type. */
export const piercing = (c: CastContext): { pierces?: readonly DamageType[] } => (c.caster.sheet?.elementalAdept.length ? { pierces: c.caster.sheet.elementalAdept } : {});

export function damage(
  c: CastContext,
  target: Combatant,
  dice: string,
  type: DamageType,
  options: { critical?: boolean; halved?: boolean; modifier?: number; attackRoll?: boolean; boosts?: readonly string[] } = {},
): number {
  // Psychic Spells: a Great Old One Warlock's spell deals Psychic damage when that hurts more.
  const own = transmuted(c, type);
  const kind = hasFeature(c.caster, 'psychic-spells') && c.spell.source !== 'feat' && c.spell.source !== 'species' ? bestType(target, [own, 'psychic']) : own;
  const boosts = [...(options.boosts ?? [])];
  const modifier = (options.modifier ?? 0) + damageBonus(c, kind, boosts);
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
  const riders = options.attackRoll ? hitRiders(c.ctx, c.caster, target, options.critical ?? false) : revelationRider(c.ctx, c.caster);
  return applyDamage(c.ctx, target, [part, ...riders], {
    source: c.spell.name,
    sourceId: c.caster.id,
    boosts,
    ...(options.critical ? { critical: true } : {}),
    ...(options.halved ? { halved: true } : {}),
    ...(options.attackRoll ? { attackRoll: true } : {}),
    ...piercing(c),
  });
}

/** A saving throw against damage. Returns true when the target saved. */
export function saveForDamage(
  c: CastContext,
  target: Combatant,
  ability: Ability,
  dice: string,
  type: DamageType,
  onSuccess: 'none' | 'half',
): boolean {
  const saved = rollSave(c.ctx, target, ability, c.dc, { source: c.spell.index });
  damageAfterSave(c, target, ability, saved, dice, type, onSuccess);
  return saved;
}

/** The damage a saving throw was for, once the save is made: all of it, half, or none. */
export function damageAfterSave(c: CastContext, target: Combatant, ability: Ability, saved: boolean, dice: string, type: DamageType, onSuccess: 'none' | 'half'): void {
  const nimble = onSuccess === 'half' && evades(target, ability);
  if (!saved) damage(c, target, dice, type, nimble ? { halved: true } : {});
  else if (onSuccess === 'half' && !nimble && !circled(c.ctx, target)) damage(c, target, dice, type, { halved: true });
  else if (potent(c)) damage(c, target, dice, type, { halved: true, boosts: [POTENT_CANTRIP] });
}

/**
 * A spell that surrounds its caster and hurts the enemies that enter it or end
 * a turn in it (the damage is in commands.ts). `dice` is the number of damage
 * dice at the spell's own level; each slot level above adds one, unless the
 * spell does not grow.
 */
export function emanation(id: EffectId, dice: number, grows = true): SpellMechanics {
  return {
    time: 'action',
    target: { type: 'self' },
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.caster, { id, sourceId: c.caster.id, concentrationOf: c.caster.id, value: dice + (grows ? c.up : 0) });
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
export function areaDamage(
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
  const boosts: string[] = [];
  const parts = rolls.map((roll, index) => {
    const bonus = index === 0 ? damageBonus(c, roll.type, boosts) : 0;
    return empower(c, rollDamage(c.ctx, { dice: roll.dice, type: roll.type, label: c.spell.name, ...(bonus ? { modifier: bonus } : {}), ...adept(c, roll.type) }));
  });
  return burst(c.ctx, c.caster, caught, parts, { name: c.spell.name, source: c.spell.index, ability, dc: c.dc, onSuccess, potent: potent(c), boosts, ...piercing(c) });
}

/** The spell holds a creature until it breaks free, a Strength (Athletics) check with an action, or the spell ends. */
export function bind(c: CastContext, target: Combatant): void {
  addCondition(c.ctx, target, { id: 'restrained', source: c.spell.index, sourceId: c.caster.id, ...held(c), escapeDc: c.dc });
}

/**
 * Takes a creature out of the fight until the spell ends: sent to a demiplane
 * (`banished`), it is nowhere and comes back where it was; shut in a Resilient
 * Sphere, it stays on its square. Either way nothing reaches it and it does
 * nothing (`beyond`).
 */
export function banish(c: CastContext, target: Combatant, id: 'banished' | 'resilient-sphere' = 'banished', more: Pick<EffectState, 'dc'> = {}): void {
  const state = { sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster) };
  unsaddle(c.ctx, target);
  addCondition(c.ctx, target, { id: 'incapacitated', source: c.spell.index, ...state });
  addEffect(c.ctx, target, { id, ...state, ...more });
}

export function concentrate(c: CastContext): void {
  if (!c.unbound) startConcentration(c.ctx, c.caster, c.spell.index);
}

/** What ends the spell's effect: its caster's Concentration, or a minute when it was cast without. */
export const held = (c: CastContext): Pick<EffectState, 'until'> | Pick<EffectState, 'concentrationOf'> =>
  c.unbound ? { until: forOneMinute(c.caster) } : { concentrationOf: c.caster.id };

export const dice = (count: number, sides: number): string => `${count}d${sides}`;

/**
 * Where a spell sets down what it calls: a free square so many feet away at
 * most that its caster sees. What already stands on a square of its own, kept
 * by the `running` effect (the watchdog of Faithful Hound), moves from there.
 */
export const standing = (caster: Combatant, feet: number, running?: EffectId): Leap => {
  const from = running ? caster.effects.find((state) => state.id === running)?.at : undefined;
  return { feet, sight: true, ...(from ? { from } : {}) };
};

/** Beams of Eldritch Blast by character level. */
export const beamCount = (caster: Combatant): number => (caster.level >= 17 ? 4 : caster.level >= 11 ? 3 : caster.level >= 5 ? 2 : 1);

export function hazard(
  c: CastContext,
  save: Ability,
  damageDice: string,
  type: DamageType,
  who: 'all' | 'enemies',
  saveNegates = false,
  more: Partial<Omit<Hazard, 'spell' | 'castLevel' | 'name' | 'casterId' | 'cells' | 'save' | 'dc' | 'dice' | 'type' | 'saveNegates'>> = {},
): void {
  c.ctx.enc.hazards = [
    ...(c.ctx.enc.hazards ?? []).filter((entry) => !(entry.casterId === c.caster.id && entry.spell === c.spell.index)),
    {
      spell: c.spell.index,
      castLevel: c.castLevel,
      name: c.spell.name,
      casterId: c.caster.id,
      cells: c.area ?? [],
      save,
      dc: c.dc,
      dice: damageDice,
      type: transmuted(c, type),
      // Careful Spell: a lasting area spares the caster's side. On a battle map it harms whoever stands in it, unless its caster picks.
      who: c.meta?.careful || (who === 'enemies' && !(c.area && !c.spares)) ? 'enemies' : 'all',
      ...(saveNegates ? { saveNegates } : {}),
      ...more,
    },
  ];
}

/** Fog, the Darkness of a spell or Silence on the squares the spell was aimed at, and nothing else (`Hazard.veil`). */
export const veil = (c: CastContext, kind: Veil): void => hazard(c, 'con', '', 'force', 'all', true, { veil: kind });

/**
 * The spell's light: in the hand of `bearer`, or where the spell was aimed.
 * The light of an earlier casting of the same spell by the same caster goes
 * out. Outside a fight nobody asks where light falls.
 */
export function shine(c: CastContext, glow: Pick<LightSource, 'bright' | 'dim' | 'sun'>, bearer?: Combatant): void {
  const enc = c.ctx.enc;
  quench(enc, (light) => light.casterId === c.caster.id && light.source === c.spell.index);
  if (!bearer && !c.at) return;
  enc.lights = [...(enc.lights ?? []), { source: c.spell.index, name: c.spell.name, ...glow, ...(bearer ? { carriedBy: bearer.id } : { at: c.at! }), casterId: c.caster.id, castLevel: c.castLevel }];
}

/**
 * Raises a wall on the squares the spell was aimed along, for as long as the
 * caster concentrates. One that stops whoever walks is cut short where it
 * would part the map in two, and whoever stood where it rises is moved to
 * the nearest square beside it. Returns the squares it took.
 */
export function wall(c: CastContext, kind: Barrier['kind'], firm = false, laid: readonly Cell[] = c.area ?? []): Cell[] {
  const { enc } = c.ctx;
  const others = (enc.barriers ?? []).filter((entry) => !(entry.casterId === c.caster.id && entry.spell === c.spell.index));
  enc.barriers = others;
  const stands = kind === 'solid' || kind === 'force';
  // A globe is the space around its caster and the caster's own.
  const cells = stands ? wallCells(enc, laid) : [...(kind === 'globe' ? squaresOf(c.caster) : []), ...laid];
  enc.barriers = [...others, { spell: c.spell.index, castLevel: c.castLevel, name: c.spell.name, casterId: c.caster.id, kind, cells, ...(firm ? { firm: true as const } : {}) }];
  if (stands) untangle(enc);
  return cells;
}

/** Marks a spell as running on its caster, so its repeated action can be used until Concentration ends. */
export function keepRunning(c: CastContext, id: EffectId, extra: { damageType?: DamageType } = {}): void {
  concentrate(c);
  addEffect(c.ctx, c.caster, { id, sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster), value: c.castLevel, ...extra });
}

/**
 * The spell's area can be laid anew from the caster's next turn on, for as
 * long as it lasts (`SpellMechanics.again`): the effect on the caster says so.
 */
export function steerable(c: CastContext, id: EffectId): void {
  if (c.again) return;
  addEffect(c.ctx, c.caster, { id, sourceId: c.caster.id, concentrationOf: c.caster.id, value: c.castLevel });
  (c.caster.turn.begun ??= []).push(c.spell.index);
}

/** Steps of the Fey: what an Archfey Warlock's Misty Step can add; the last two come with Misty Escape. */
export const FEY_STEPS = ['refreshing', 'taunting', 'disappearing', 'dreadful'] as const;

/** Misty Step, with the Archfey Warlock's extra effect on the creatures it leaves behind or on itself. */
export function mistyStep(c: CastContext): void {
  const left = neighbours(c.ctx.enc, c.caster).filter(isActive);
  teleport(c.ctx, c.caster, c.at);
  // Misty Wanderer: the willing creature that stood within 5 feet comes out beside the Ranger.
  for (const guest of c.guests ?? []) arrive(c.ctx.enc, guest, c.caster);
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
  if (leap.dark && !shadowAt(ctx.enc, actor, to)) throw new RuleError('no-shadows', `${actor.name} steps out of the shadow into Dim Light or Darkness, and that square is brightly lit`);
  if (!canLandOn(ctx.enc, actor, to, leap)) {
    throw new RuleError('out-of-range', `${actor.name} teleports to a free square within ${leap.feet} feet${leap.sight ? ' that it can see' : ''}`);
  }
  // Forcecage: magic carries a creature out of the prison only on a Charisma save; a failure wastes it.
  const cage = effect(actor, 'forcecage');
  if (cage) {
    if (!rollSave(ctx, actor, 'cha', cage.dc ?? 10, { source: 'forcecage' })) return;
    endOn(ctx, actor, (state) => state === cage);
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
