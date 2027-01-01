import type { Ability } from '../abilities.ts';
import { spanOf } from '../character.ts';
import type { ConditionId, DamageRoll, LegendaryAction, MonsterAction, MonsterAttack, MonsterCondition, MonsterDuration, MonsterEffect, MonsterMark, MonsterSpell, Swallow } from '../content.ts';
import {
  LEGENDARY_ACTIONS,
  addCondition,
  boardWalk,
  canReactNow,
  addEffect,
  all,
  applyDamage,
  breakConcentration,
  burst,
  closeIn,
  effect,
  grantTempHp,
  grappledBy,
  has,
  heal,
  hostile,
  innateReady,
  isActive,
  isIncapacitated,
  fits,
  kill,
  slay,
  tire,
  legendaryResistance,
  resource,
  rollDamage,
  rollSave,
  shove,
  draw,
  sizeRank,
  specialKey,
  untilEndOfNextTurn,
  untilEndOfTurn,
  untilStartOfNextTurn,
  mayHarm,
  present,
  type Ctx,
  castingBlocked,
  curse,
  SWALLOWED,
  disgorge,
  dominate,
  removeConditions,
  swallowOf,
  unsaddle,
  wants,
  forOneMinute,
} from './core.ts';
import { OWN_AREA_FEET, REACH, adjacent, canLandOn, clearTo, distanceFeet, engulf, inGrip, landingAway, landingBeside, neighbours, placeOf, rangeFeet, reachOf, swallowedBy, within } from './space.ts';
import { sees } from './sight.ts';
import { SPELLS, aimArea, areaReach, areaWorth, inSightFor, resolveArea, resolveTargets, spellChoices, targetSpec, teleport, type AreaHit, type AreaSpec } from './spells/index.ts';
import type { Leap } from './areas.ts';
import type { Cell } from './grid.ts';
import { RuleError, type Aim, type CombatCommand, type Combatant, type ConditionState, type DamagePart, type EffectId, type Encounter, type Expiry, type RollPreview } from './types.ts';

/**
 * What monsters do besides plain attack rolls: riders on a hit, special
 * actions with a saving throw, Recharge, and the things that happen by
 * themselves at the start or end of a monster's turn or when it dies.
 */

/** Where the uses left of a limited special action are kept in a monster's `resources`. */

function expiry(ctx: Ctx, actor: Combatant, target: Combatant, until: MonsterDuration): Expiry {
  switch (until) {
    case 'source-turn-start':
      return untilStartOfNextTurn(actor);
    case 'source-turn-end':
      return untilEndOfNextTurn(ctx, actor);
    case 'target-turn-start':
      return untilStartOfNextTurn(target);
    case 'target-turn-end':
      return untilEndOfNextTurn(ctx, target);
    case 'minute':
      return forOneMinute(actor);
  }
}


/** The effects the engine already has for each handicap; `edge` is Vex by another name. */
const MARK_EFFECTS: Record<MonsterMark, EffectId> = {
  'no-reactions': 'no-reactions',
  slowed: 'slowed',
  sapped: 'sapped',
  exposed: 'marked',
  'no-healing': 'no-healing',
  burning: 'burning',
  edge: 'vexed',
  halted: 'halted',
  weakened: 'weakened',
};

/** Feet a monster's blow pushes when its stat block names no distance. */
const PUSH_FEET = 5;

/**
 * Brings a creature toward the monster: so many feet in a straight line, all
 * the way when no distance is given. A grapple pulls only what is out of its
 * grip (`held`).
 */
function pull(ctx: Ctx, actor: Combatant, target: Combatant, feet?: number, held = false): void {
  if (!held || !inGrip(ctx.enc, actor, target)) draw(ctx, target, actor, feet ?? distanceFeet(ctx.enc, actor, target));
}

export interface EffectOrigin {
  /** The attack or action the effects belong to. */
  name: string;
  /** Damage the attack or action just dealt to the creature. */
  dealt: number;
  /** The save of the action, which conditions that say "repeats the save" use again. */
  save?: { ability: Ability; dc: number };
}

/** By how much the creature missed the save it made last; 0 when it rolled none. */
function missedBy(ctx: Ctx, target: Combatant): number {
  const made = [...ctx.events].reverse().find((event) => event.type === 'save' && event.combatantId === target.id);
  return made?.type === 'save' && made.roll && !made.success ? made.dc - made.roll.total : 0;
}

/** The living creatures a monster has inside it. */
const held = (enc: Encounter, monster: Combatant): Combatant[] => swallowedBy(enc, monster).filter((c) => !c.dead);

/** The swallowing an action does, when it does any. */
export const gulpOf = (action: MonsterAction): Swallow | undefined => action.effects?.find((entry) => entry.swallow)?.swallow;

/** The monster swallows a creature it holds: the grapple is over, and the creature is inside it, Blinded and Restrained. */
function swallow(ctx: Ctx, actor: Combatant, target: Combatant, spec: Swallow): void {
  if (held(ctx.enc, actor).length >= spec.max) return;
  unsaddle(ctx, target);
  removeConditions(ctx, target, (state) => state.sourceId === actor.id && (state.source === 'grapple' || state.whileGrappledBy === actor.id));
  engulf(ctx.enc, target, actor);
  ctx.events.push({ type: 'swallow', combatantId: actor.id, targetId: target.id });
  for (const id of spec.sighted ? (['restrained'] as const) : (['blinded', 'restrained'] as const)) addCondition(ctx, target, { id, source: SWALLOWED, sourceId: actor.id });
}

/** The monster's insides eat at what it swallowed, at the start or the end of its turn as its stat block has it. */
function digest(ctx: Ctx, c: Combatant, when: Swallow['at']): void {
  const spec = swallowOf(c);
  if (!spec || c.dead) return;
  for (const inside of held(ctx.enc, c)) {
    // Giant Frog: nothing on the turn it swallowed, then one dose, and what is still up after it comes out again.
    const waits = spec.once && inside.inside?.fresh;
    if (when === 'end') delete inside.inside?.fresh;
    if (spec.at !== when || waits) continue;
    const parts = spec.damage.map((roll) => rollDamage(ctx, { dice: roll.dice, type: roll.type, label: SWALLOWED }));
    applyDamage(ctx, inside, parts, { source: SWALLOWED, sourceId: c.id });
    if (spec.once && inside.hp > 0) disgorge(ctx, c);
  }
}

/** End of a turn: a monster hurt enough from inside during it saves or brings up everything it swallowed. */
export function heave(ctx: Ctx): void {
  for (const c of all(ctx.enc)) {
    if (c.gnawed === undefined) continue;
    const out = swallowOf(c)?.out;
    const hurt = c.gnawed;
    delete c.gnawed;
    if (out && !c.dead && hurt >= out.damage && !rollSave(ctx, c, 'con', out.dc, { source: SWALLOWED })) disgorge(ctx, c);
  }
}

/** What a monster's hit or special action does to one creature besides its plain damage. */
export function applyMonsterEffects(ctx: Ctx, actor: Combatant, target: Combatant, effects: readonly MonsterEffect[], from: EffectOrigin): void {
  for (const entry of effects) {
    if (!isActive(target) || !fits(target, entry) || (entry.charge && !actor.turn.traveled)) continue;
    if (entry.hpAtMost !== undefined && target.hp > entry.hpAtMost) continue;
    if (entry.needs && !has(target, entry.needs)) continue;
    const repeat = entry.save ?? from.save;
    if (entry.lures) {
      // The first creature the song takes puts the singer's Concentration on it.
      if (actor.concentration !== from.name) {
        breakConcentration(ctx, actor);
        actor.concentration = from.name;
      }
      const held = { source: from.name, sourceId: actor.id, concentrationOf: actor.id };
      if (addCondition(ctx, target, { id: 'charmed', ...held, ...(repeat ? { save: repeat, saveOnDamage: 'normal' as const } : {}), lures: true })) {
        addCondition(ctx, target, { id: 'incapacitated', ...held, rides: 'charmed' });
      }
      continue;
    }
    /** Gives one condition of the effect; false when the creature cannot have it. */
    const give = (condition: MonsterCondition): boolean => {
      const grapple = condition.id === 'grappled' && condition.escapeDc !== undefined;
      const state: ConditionState = {
        id: condition.id,
        source: grapple ? 'grapple' : from.name,
        sourceId: actor.id,
        ...(condition.until ? { until: expiry(ctx, actor, target, condition.until) } : {}),
        ...(condition.hours ? { lasting: spanOf(condition.hours) } : {}),
        ...(condition.repeat && repeat ? { save: repeat } : {}),
        ...(condition.escapeDc !== undefined ? { escapeDc: condition.escapeDc } : {}),
        ...(condition.withGrapple ? { whileGrappledBy: actor.id } : {}),
        ...(condition.damage ? { damage: { ...condition.damage }, label: from.name } : {}),
        ...(condition.becomes ? { becomes: condition.becomes } : {}),
        ...(condition.endsOnDamage ? { endsOnDamage: true } : {}),
        ...(condition.rides ? { rides: condition.rides } : {}),
      };
      if (!addCondition(ctx, target, state)) return false;
      if (grapple) pull(ctx, actor, target, undefined, true);
      return true;
    };
    const against = (entry.conditions ?? []).map((condition) => condition.id);
    if (entry.save && rollSave(ctx, target, entry.save.ability, entry.save.dc, { source: from.name, against })) {
      for (const condition of entry.saved ?? []) give(condition);
      continue;
    }
    if (entry.damage?.length) {
      const parts = entry.damage.map((roll) => rollDamage(ctx, { dice: roll.dice, type: roll.type, label: from.name }));
      const taken = applyDamage(ctx, target, parts, { source: from.name, sourceId: actor.id });
      if (entry.leech) grantTempHp(ctx, actor, taken, from.name);
    }
    if (entry.drain && from.dealt > 0) {
      target.hpMax = Math.max(0, target.hpMax - from.dealt);
      target.hp = Math.min(target.hp, target.hpMax);
      if (target.hpMax === 0) kill(ctx, target);
    }
    if (entry.curse) curse(ctx, target, entry.curse, actor.name);
    if (entry.exhaustion) tire(ctx, target, entry.exhaustion);
    if (entry.addles) target.turn.addled = true;
    if (entry.unfocuses && target.concentration) breakConcentration(ctx, target);
    if (entry.slays && !target.dead) {
      // Legendary Resistance turns aside a death that came without a save to spend it on.
      if (entry.save || !legendaryResistance(ctx, target)) slay(ctx, target);
    }
    if (!isActive(target)) continue;
    if (entry.swallow) swallow(ctx, actor, target, entry.swallow);
    if (entry.dominates) {
      const charm = { source: from.name, ...(entry.dominates.hurt && repeat ? { save: repeat, saveOnDamage: 'alone' as const } : {}) };
      // A ghost that has a body is in it: gone from the field, with nothing to do but ride along.
      if (dominate(ctx, actor, target, charm) && target.swayed?.by === actor.id && entry.dominates.possession) {
        addEffect(ctx, actor, { id: 'possessing', sourceId: target.id });
        addCondition(ctx, actor, { id: 'incapacitated', source: from.name, sourceId: actor.id });
      }
    }
    if (entry.move === 'push') shove(ctx, target, actor, entry.distance ?? PUSH_FEET);
    if (entry.move === 'pull') pull(ctx, actor, target, entry.distance);
    for (const condition of entry.conditions ?? []) {
      // "Failure by 5 or More": measured on the save this creature just failed.
      if (condition.by !== undefined && missedBy(ctx, target) < condition.by) continue;
      // The conditions of one effect hang together ("while Poisoned, it is Paralyzed"): immunity to one stops the rest.
      if (!give(condition)) break;
    }
    for (const mark of entry.marks ?? []) {
      // What the creature is still saving against is not laid on it twice ("isn't currently affected by this breath").
      if (mark.repeat && effect(target, MARK_EFFECTS[mark.id])) continue;
      addEffect(ctx, target, {
        id: MARK_EFFECTS[mark.id],
        sourceId: actor.id,
        ...(mark.repeat && repeat ? { save: repeat } : { until: mark.id === 'edge' ? untilEndOfTurn(actor) : expiry(ctx, actor, target, mark.until ?? 'target-turn-end') }),
        ...(mark.id === 'burning' ? { damage: { dice: '1d4', type: 'fire' as const } } : {}),
        ...(mark.value !== undefined ? { value: mark.value } : {}),
      });
    }
  }
}

/** The damage rolls of a hit, with what the attack deals only sometimes worked in. */
export function strikeDamage(enc: Encounter, actor: Combatant, target: Combatant, attack: MonsterAttack, advantage: boolean): readonly DamageRoll[] {
  let rolls = attack.damage;
  for (const extra of attack.conditional ?? []) {
    const applies =
      extra.when === 'advantage' ? advantage
      : extra.when === 'bloodied' ? actor.hp * 2 <= actor.hpMax
      : extra.when === 'target-bloodied' ? target.hp * 2 <= target.hpMax
      : extra.when === 'grappling' ? grappledBy(enc, actor).includes(target)
      : actor.turn.traveled === true;
    if (applies) rolls = extra.replaces ? [extra.damage, ...rolls.slice(1)] : [...rolls, extra.damage];
  }
  return rolls;
}

/* ------------------------------ special actions ------------------------------ */

export function findSpecial(actor: Combatant, name: string): MonsterAction {
  const action = actor.actions?.find((entry) => entry.name.toLowerCase() === name.toLowerCase());
  if (!action) {
    throw new RuleError('no-action', `${actor.name} has no special action "${name}". It has: ${(actor.actions ?? []).map((a) => a.name).join(', ') || 'none'}`);
  }
  return action;
}

const limited = (action: MonsterAction): boolean => action.recharge !== undefined || action.perDay !== undefined;

/** False while a Recharge action waits for its d6, a daily one is used up, or the one that comes before it is not. */
export const specialReady = (actor: Combatant, action: MonsterAction): boolean =>
  (!limited(action) || resource(actor, specialKey(action.name)) > 0) && (action.after === undefined || resource(actor, specialKey(action.after)) <= 0);

const conditionsOf = (action: MonsterAction): ConditionId[] => (action.effects ?? []).flatMap((entry) => (entry.conditions ?? []).map((condition) => condition.id));

/** The action starts from the monster or picks out one creature: cover and the clear path to it are measured from the monster. */
const aimedFrom = (action: MonsterAction): boolean => action.target.range === 'self' || action.target.max === 1;

function canCatch(enc: Encounter, actor: Combatant, target: Combatant, action: MonsterAction): boolean {
  const { needs } = action.target;
  return (
    hostile(actor, target) && isActive(target) && present(target) && fits(target, action.target) &&
    // An area catches whoever stands in it; what is aimed at one creature has to be allowed to.
    (action.target.shape !== undefined || action.target.range === 'self' || mayHarm(enc, actor, target) === undefined) &&
    // Nothing reaches behind Total Cover. What the monster has to touch, it walks up to first.
    (action.target.adjacent || !aimedFrom(action) || clearTo(enc, actor, target)) &&
    (needs !== 'grappled' || grappledBy(enc, actor).includes(target)) &&
    // "One creature the mummy can see"; and a visage frightens nobody who does not see it.
    (action.target.sight !== 'sees' || sees(enc, actor, target)) &&
    (action.target.sight !== 'seen' || sees(enc, target, actor)) &&
    // Nobody is turned on its friends when it is the last of them standing: the monster has no use for it then.
    (!action.effects?.some((entry) => entry.dominates) || all(enc).some((c) => c !== target && c.side === target.side && isActive(c) && present(c))) &&
    // A full belly takes no more.
    (!gulpOf(action) || held(enc, actor).length < gulpOf(action)!.max) &&
    (needs !== 'frightened' || has(target, 'frightened'))
  );
}

/** The area of a special action as it is laid on a battle map; undefined without a map, and for an action without a shape. */
export const boardArea = (enc: Encounter, actor: Combatant, action: MonsterAction): AreaSpec | undefined =>
  enc.board && actor.at && action.target.shape
    ? { type: 'area', max: action.target.max, range: action.target.range, shape: action.target.shape, ...(action.target.spares ? { spares: true } : {}) }
    : undefined;

/**
 * Whether an area that starts from the monster ('self') or lands within `range` feet can cover the creature.
 * The shape that starts from the monster is not modelled yet: 15 feet stands for its cone, line or emanation.
 */
const inArea = (enc: Encounter, actor: Combatant, c: Combatant, range: number | 'self'): boolean =>
  range === 'self' ? within(enc, c, actor, OWN_AREA_FEET) : rangeFeet(enc, actor, c) <= range;

/** An area with no shape of its own catches up to `max` of those in reach, the weakest first. */
const weakestOf = (caught: readonly Combatant[], max: number): Combatant[] => [...caught].sort((a, b) => a.hp - b.hp).slice(0, max);

/**
 * The creatures a monster would use the action on: where it aims the shape to
 * catch the most, or the weakest in reach. Creatures it would do nothing new to are
 * left out. `near` narrows a 5-foot reach to those ids instead of stepping up.
 */
export function specialTargets(enc: Encounter, actor: Combatant, action: MonsterAction, near?: readonly string[]): Combatant[] {
  const { range, adjacent, max } = action.target;
  const gives = conditionsOf(action);
  // (A handicap with a time on it is another matter: laying it again keeps it going.)
  const marks = (action.effects ?? []).flatMap((entry) => (entry.marks ?? []).filter((mark) => mark.repeat).map((mark) => MARK_EFFECTS[mark.id]));
  // Nothing new to give: every condition and every lasting handicap of the action is on the creature already.
  const unfocuses = action.effects?.some((entry) => entry.unfocuses) ?? false;
  const pointless = (c: Combatant): boolean =>
    !action.damage?.length && gives.length + marks.length > 0 && gives.every((id) => has(c, id)) && marks.every((id) => effect(c, id) !== undefined) && !(unfocuses && c.concentration);
  const wanted = (c: Combatant): boolean => canCatch(enc, actor, c, action) && !pointless(c);
  // On a battle map the monster aims the shape where it catches the most enemies and the fewest of its own.
  const spec = boardArea(enc, actor, action);
  // (A friend the action does nothing to, an Undead in a lich's Disrupt Life, costs nothing.)
  const worth = spec && areaWorth(actor, spec, wanted);
  if (spec) return aimArea(enc, actor, spec, (hit) => worth!(hit.filter((c) => hostile(actor, c) || fits(c, action.target))))?.targets.filter(wanted) ?? [];
  const caught = all(enc).filter((c) => wanted(c) && inArea(enc, actor, c, range) && !(adjacent && near && !near.includes(c.id)));
  return weakestOf(caught, max);
}

/** The dice a special action rolls and the save against it, for whoever is shown it before it is used. */
export function specialRolls(action: Pick<MonsterAction, 'save' | 'damage' | 'onSuccess'>): RollPreview | undefined {
  const { save, damage, onSuccess } = action;
  if (!save && !damage?.length) return undefined;
  return {
    ...(save ? { save: { ...save, ...(onSuccess === 'half' ? { half: true } : {}) } } : {}),
    ...(damage?.length ? { damage: damage.map(({ dice, type }) => ({ dice, type })) } : {}),
  };
}

/**
 * Everyone the action could be used on from where its user stands, one way
 * of aiming it or another: what a player is offered to choose from.
 */
export function specialReach(enc: Encounter, actor: Combatant, action: MonsterAction): Combatant[] {
  const spec = boardArea(enc, actor, action);
  const caught = spec ? areaReach(enc, actor, spec) : all(enc).filter((c) => inArea(enc, actor, c, action.target.range));
  return caught.filter((c) => canCatch(enc, actor, c, action));
}

/**
 * Uses a special action on the creatures named: checks them, steps up to
 * those the monster has to touch, and resolves it. On a battle map an action
 * with a shape is aimed to catch them, or laid along `aim`, and works on
 * whoever else stands in it.
 */
export function useSpecial(ctx: Ctx, actor: Combatant, action: MonsterAction, ids: readonly string[], aim: Aim = {}): void {
  if (action.fling) return throwSpecial(ctx, actor, action, ids, aim);
  const leap = leapOf(action);
  if (!leap || !ctx.enc.board || !actor.at) return strikeSpecial(ctx, actor, action, ids, aim);
  // A teleport: the square is checked before anything happens, and whoever is around the space it leaves, or the one it lands on, is caught.
  if (!aim.at || !canLandOn(ctx.enc, actor, { x: Math.floor(aim.at.x), y: Math.floor(aim.at.y) }, leap)) {
    throw new RuleError(aim.at ? 'out-of-range' : 'no-aim', `${actor.name} teleports to a free square within ${leap.feet} feet that it can see ("at")`);
  }
  const strike = (): void => {
    const caught = specialTargets(ctx.enc, actor, action);
    if (caught.length > 0) strikeSpecial(ctx, actor, action, caught.map((target) => target.id));
    else runSpecial(ctx, actor, action, []);
  };
  if (action.leap!.strikes !== 'after') strike();
  teleport(ctx, actor, aim.at, leap);
  if (action.leap!.strikes === 'after' && isActive(actor)) strike();
}

/** How far a throw goes: measured from the monster, and no magic. */
const flingOf = (actor: Combatant, action: MonsterAction): Leap | undefined =>
  action.fling && actor.at ? { feet: action.fling.feet, sight: true, from: actor.at, thrown: true } : undefined;

/** The enemies of the monster that a creature it threw would land on: those next to the thrown one, the weakest first. */
const struckBy = (enc: Encounter, actor: Combatant, thrown: Combatant): Combatant[] =>
  neighbours(enc, thrown).filter((c) => hostile(actor, c) && isActive(c) && present(c)).sort((a, b) => a.hp - b.hp);

/**
 * Where a monster would throw the creature it holds: next to the weakest
 * other enemy the throw reaches, which is then caught in it too, or as far
 * from the monster as the throw goes. Without `to` there is nowhere to throw it.
 */
export function flingSpot(enc: Encounter, actor: Combatant, action: MonsterAction, thrown: Combatant): { to?: Cell; mark?: Combatant } {
  const leap = flingOf(actor, action);
  if (!leap || !thrown.at) return {};
  const others = all(enc).filter((c) => c !== thrown && hostile(actor, c) && isActive(c) && present(c)).sort((a, b) => a.hp - b.hp);
  for (const mark of others) {
    const to = landingBeside(enc, thrown, mark, leap, REACH);
    if (to) return { to, mark };
  }
  const to = landingAway(enc, thrown, [actor], leap);
  return to ? { to } : {};
}

/**
 * A throw: the creature in the monster's grip is let go and lands where the
 * monster aims it ("at"), or where `flingSpot` would. It and one enemy it
 * lands next to make the save. With nowhere to throw it, it is dashed down where it is.
 */
function throwSpecial(ctx: Ctx, actor: Combatant, action: MonsterAction, ids: readonly string[], aim: Aim): void {
  const [thrown] = resolveTargets(ctx, actor, action.name, { type: 'area', max: 1, range: action.target.range }, ids, 0);
  if (!thrown || !canCatch(ctx.enc, actor, thrown, action)) throw new RuleError('invalid-target', `${action.name} takes a creature ${actor.name} holds`);
  const leap = flingOf(actor, action);
  const to = aim.at ? { x: Math.floor(aim.at.x), y: Math.floor(aim.at.y) } : flingSpot(ctx.enc, actor, action, thrown).to;
  if (aim.at && !(leap && canLandOn(ctx.enc, thrown, to!, leap))) {
    throw new RuleError('out-of-range', `${actor.name} throws ${thrown.name} to a free square within ${action.fling!.feet} feet that it can see ("at")`);
  }
  const before = ctx.events.length;
  if (to) {
    removeConditions(ctx, thrown, (state) => (state.id === 'grappled' && state.source === 'grapple' && state.sourceId === actor.id) || state.whileGrappledBy === actor.id);
    boardWalk.carry?.(ctx, thrown, [to], 'push', 0, action.name);
  }
  const struck = to ? struckBy(ctx.enc, actor, thrown).slice(0, 1) : [];
  const flight = ctx.events.splice(before);
  runSpecial(ctx, actor, action, [thrown, ...struck].filter(isActive));
  // The throw is told first, then the flight, then how it ended.
  ctx.events.splice(before + 1, 0, ...flight);
}

/** The reach of the teleport a special action begins or ends with: to a square the monster sees. */
export const leapOf = (action: MonsterAction): Leap | undefined => (action.leap ? { feet: action.leap.feet, sight: true } : undefined);

/**
 * Where a monster would teleport with the action: off its enemies when the
 * action strikes around the space it leaves and someone stands there, up to
 * `target` otherwise. Undefined when it has no reason or no square to go to.
 */
export function leapSpot(enc: Encounter, actor: Combatant, action: MonsterAction, target: Combatant | undefined): Cell | undefined {
  const leap = leapOf(action);
  if (!leap) return undefined;
  const hits = (action.damage?.length ?? 0) + (action.effects?.length ?? 0) > 0;
  if (hits && action.leap!.strikes !== 'after') {
    const foes = all(enc).filter((c) => hostile(actor, c) && isActive(c) && present(c));
    return specialTargets(enc, actor, action).length > 0 ? landingAway(enc, actor, foes, leap) : undefined;
  }
  // What strikes where it lands has only to catch its mark in the area.
  const shape = action.leap!.strikes === 'after' ? action.target.shape : undefined;
  return target && landingBeside(enc, actor, target, leap, shape?.kind === 'emanation' ? shape.feet : undefined);
}

/** The part of a special action that works on creatures: see `useSpecial`. */
function strikeSpecial(ctx: Ctx, actor: Combatant, action: MonsterAction, ids: readonly string[], aim: Aim = {}): void {
  const { max, range, adjacent } = action.target;
  const spec = boardArea(ctx.enc, actor, action);
  const laid = spec ? resolveArea(ctx, actor, action.name, spec, ids, aim) : undefined;
  const named = laid ? ids.map((id) => ctx.enc.combatants[id]!) : resolveTargets(ctx, actor, action.name, { type: 'area', max, range }, ids, 0);
  for (const target of named) {
    if (!canCatch(ctx.enc, actor, target, action)) throw new RuleError('invalid-target', `${action.name} does nothing to ${target.name}`);
    if (adjacent && !laid) closeIn(ctx, actor, target);
  }
  runSpecial(ctx, actor, action, laid ? laid.targets.filter((target) => fits(target, action.target)) : named, laid);
}

/** Resolves a special action against creatures already checked, and takes one of its uses. `laid` is its area on the battle map: the squares, and the point it starts from when that is not the monster. */
export function runSpecial(ctx: Ctx, actor: Combatant, action: MonsterAction, targets: readonly Combatant[], laid?: Pick<AreaHit, 'cells' | 'origin'>): Combatant[] {
  if (limited(action)) (actor.resources ??= {})[specialKey(action.name)] = resource(actor, specialKey(action.name)) - 1;
  ctx.events.push({ type: 'feature', combatantId: actor.id, feature: action.name, targets: targets.map((target) => target.id), ...(laid ? { area: laid.cells } : {}) });
  const at = laid?.origin;
  const parts: DamagePart[] = (action.damage ?? []).map((roll) => rollDamage(ctx, { dice: roll.dice, type: roll.type, label: action.name }));
  const before = new Map(targets.map((target) => [target.id, target.hp + target.tempHp]));
  const source = { source: action.name, sourceId: actor.id };
  let failed: Combatant[] = [...targets];
  if (action.save) {
    const { ability, dc } = action.save;
    // The weak drop outright: they save alone, and the rest share the burst.
    const frail = targets.filter((target) => action.dropsAtOrBelow !== undefined && target.hp <= action.dropsAtOrBelow);
    const origin = at ? { at } : aimedFrom(action) ? { from: actor.id } : {};
    const felled = frail.filter((target) => !rollSave(ctx, target, ability, dc, { source: action.name, ...origin }));
    for (const target of felled) {
      const whole = target.hp + target.tempHp;
      // A Slaying Bow kills outright; a wail leaves the creature at 0 Hit Points.
      if (action.slays) slay(ctx, target);
      else applyDamage(ctx, target, [{ dice: String(whole), rolls: [], total: whole, type: parts[0]?.type ?? 'psychic', label: action.name }], source);
    }
    const rest = targets.filter((target) => !frail.includes(target));
    failed = [...felled, ...burst(ctx, actor, rest, parts, { name: action.name, source: action.name, ability, dc, onSuccess: action.onSuccess, against: conditionsOf(action), ...(at ? { at } : { own: aimedFrom(action) }) })];
  } else if (parts.length > 0) {
    for (const target of targets) applyDamage(ctx, target, parts.map((part) => ({ ...part, rolls: [...part.rolls] })), source);
  }
  for (const target of failed) {
    const dealt = Math.max(0, (before.get(target.id) ?? 0) - target.hp - target.tempHp);
    applyMonsterEffects(ctx, actor, target, action.effects ?? [], { name: action.name, dealt, ...(action.save ? { save: action.save } : {}) });
  }
  return failed;
}

/* ------------------------------ spells ------------------------------ */

/** Spells a monster casts on a wounded friend instead of at an enemy. */
const MENDING: readonly string[] = ['cure-wounds', 'healing-word', 'mass-cure-wounds', 'mass-healing-word', 'heal'];
/** Spells that do nothing but shed light: a monster has better things to do with its turn. */
const LIGHTS: readonly string[] = ['dancing-lights', 'daylight'];

/** One of a monster's spells, aimed. */
export interface SpellPlan {
  entry: MonsterSpell;
  time: 'action' | 'bonus';
  targets: string[];
  choice?: string;
  /** On a battle map: how its area is aimed. */
  aim?: Aim;
  /** The spell covers an area, and this many creatures stand in it. */
  area: boolean;
  caught: number;
  mends: boolean;
}

/**
 * How the monster would cast the spell right now: at the enemies it reaches,
 * or on its most wounded friend. Undefined when the spell has no use in the
 * fight as it stands, or when the engine leaves the spell to the Game Master.
 */
export function spellPlan(enc: Encounter, actor: Combatant, entry: MonsterSpell): SpellPlan | undefined {
  const mechanics = SPELLS[entry.spell.index];
  if (!mechanics || entry.time === 'reaction' || mechanics.weapon || mechanics.onHit || mechanics.leap || !innateReady(actor, entry) || LIGHTS.includes(entry.spell.index) || castingBlocked(enc, actor, entry.spell)) return undefined;
  // A Legendary Action stands in for the casting time.
  const own = entry.time === 'legendary' ? 'action' : entry.time;
  // A spell already at work has an action of its own: a Spiritual Weapon strikes again.
  const again = mechanics.again !== undefined && effect(actor, mechanics.again) !== undefined;
  // It does not drop the spell it is holding for another.
  if (!again && entry.spell.concentration && actor.concentration) return undefined;
  const time = again ? (mechanics.againTime ?? mechanics.time) : (own ?? mechanics.time);
  const spec = targetSpec(actor, entry.spell, mechanics, { again });
  if (time !== 'action' && time !== 'bonus') return undefined;
  const mends = MENDING.includes(entry.spell.index);
  // A spell that asks for an attack roll or a save is meant for enemies; the others are for friends.
  const harms = (entry.spell.rolls?.length ?? 0) > 0;
  const choice = spellChoices(mechanics, actor)?.[0];
  // On a battle map an area is aimed: whom it reaches is decided there.
  const laid = enc.board && actor.at && spec.type === 'area' && spec.shape ? spec : undefined;
  const reaches = (c: Combatant): boolean =>
    spec.type === 'self'
      ? within(enc, c, actor, 15)
      : spec.type === 'area'
      ? laid !== undefined || (inArea(enc, actor, c, spec.range) && (!spec.adjacent || adjacent(enc, actor, c)))
      : spec.range === 'touch'
        ? within(enc, c, actor, 5)
        : distanceFeet(enc, actor, c) <= spec.range && inSightFor(enc, actor, c, spec);
  const plan = (targets: readonly Combatant[], times = 1): SpellPlan | undefined =>
    targets.length === 0
      ? undefined
      : {
          entry,
          time,
          targets: targets.flatMap((target) => Array.from({ length: times }, () => target.id)),
          area: spec.type !== 'creatures',
          caught: targets.length,
          mends,
          ...(choice !== undefined ? { choice } : {}),
        };
  if (mends) {
    const hurt = all(enc).filter((c) => !hostile(actor, c) && isActive(c) && c.hp * 2 <= c.hpMax && reaches(c));
    return plan(hurt.sort((a, b) => a.hp / a.hpMax - b.hp / b.hpMax).slice(0, 1));
  }
  if (spec.type === 'creatures' && (spec.who === 'ally' || (spec.who === 'any' && !harms))) return undefined;
  const foes = all(enc).filter(
    (c) => hostile(actor, c) && isActive(c) && present(c) && (spec.type === 'area' || mayHarm(enc, actor, c) === undefined) && reaches(c) && (mechanics.fits?.(c) ?? true) && (!again || (mechanics.againFits?.(c, actor, enc) ?? true)),
  );
  if (spec.type === 'self') {
    // On itself: an aura once enemies stand in it, or a ward the stat block lets it raise with a Bonus Action a few times a day.
    const worth = harms ? foes.length > 0 : time === 'bonus' && entry.perDay !== undefined && !again;
    return worth ? { ...plan([actor])!, caught: foes.length } : undefined;
  }
  if (laid) {
    const hit = aimArea(enc, actor, laid, areaWorth(actor, laid, (c) => foes.includes(c)));
    const aimed = hit && plan(hit.targets.filter((c) => foes.includes(c)).slice(0, laid.choose ? laid.max : undefined));
    return aimed && { ...aimed, aim: hit.aim };
  }
  if (spec.type === 'area') return plan(weakestOf(foes, spec.max));
  const count = spec.count + (spec.perSlot ?? 0) * (entry.level - entry.spell.level);
  const weakest = foes.sort((a, b) => a.hp - b.hp);
  // Darts and rays all go at one creature.
  return spec.repeat ? plan(weakest.slice(0, 1), count) : plan(weakest.slice(0, count));
}

/* ------------------------------ what happens by itself ------------------------------ */

/**
 * Reflective Carapace: a spell aimed at such a creature with a ranged attack
 * roll, or a Magic Missile, does nothing to it, and on a 6 has its caster for
 * a target instead. One d6 for the spell, however many of its rays were for
 * the creature.
 */
export function reflected(ctx: Ctx, caster: Combatant, targets: readonly Combatant[]): Combatant[] {
  const rolled = new Map<string, number>();
  return targets.flatMap((target) => {
    if (!target.passives?.reflective || target === caster) return [target];
    if (!rolled.has(target.id)) {
      const roll = ctx.rng.die(6);
      rolled.set(target.id, roll);
      ctx.events.push({ type: 'feature', combatantId: target.id, feature: 'Reflective Carapace', targets: roll === 6 ? [caster.id] : [], roll });
    }
    return rolled.get(target.id) === 6 ? [caster] : [];
  });
}

/** The special action a Legendary Action uses: its own, or one of the stat block by name. */
export function legendarySpecial(c: Combatant, option: LegendaryAction): MonsterAction | undefined {
  return option.special ?? (option.uses ? c.actions?.find((action) => action.name === option.uses) : undefined);
}

/** Start of a monster's turn: its Legendary Actions come back, Recharge dice for the actions it has used, then Regeneration. */
export function monsterTurnStart(ctx: Ctx, c: Combatant): void {
  if (c.legendary) {
    c.resources![LEGENDARY_ACTIONS] = c.legendary.uses;
    delete c.legendaryTaken;
  }
  for (const action of c.actions ?? []) {
    if (action.recharge === undefined || specialReady(c, action)) continue;
    if (ctx.rng.die(6) >= action.recharge) c.resources![specialKey(action.name)] = 1;
  }
  digest(ctx, c, 'start');
  const regeneration = c.passives?.regeneration;
  if (regeneration && c.hp > 0 && c.hp < c.hpMax && !effect(c, 'no-regeneration')) heal(ctx, c, regeneration.amount, { source: 'Regeneration' });
}

/** The command that casts a spell as planned. */
export const planCast = (actor: Combatant, plan: SpellPlan): Extract<CombatCommand, { type: 'cast' }> => ({
  type: 'cast',
  actorId: actor.id,
  spell: plan.entry.spell.index,
  targets: plan.targets,
  ...(plan.choice !== undefined ? { choice: plan.choice } : {}),
  ...plan.aim,
});

/** Actions of `time` that need no decision: everything in reach is caught. `near` stands in for the melee of a monster that just died. */
function automatic(ctx: Ctx, c: Combatant, time: MonsterAction['time'], near: readonly string[]): void {
  for (const action of c.actions ?? []) {
    if (action.time !== time) continue;
    const targets = specialTargets(ctx.enc, c, action, near);
    if (targets.length === 0) continue;
    // On a battle map its area takes in whoever else stands there.
    if (boardArea(ctx.enc, c, action)) useSpecial(ctx, c, action, targets.map((target) => target.id));
    else runSpecial(ctx, c, action, targets);
  }
}

/** End of a monster's turn: its auras burn whoever stands in them. */
export function monsterTurnEnd(ctx: Ctx, c: Combatant): void {
  if (!isIncapacitated(c)) automatic(ctx, c, 'turn-end', neighbours(ctx.enc, c).map((other) => other.id));
  digest(ctx, c, 'end');
}

/**
 * Start of a creature's turn: what the monsters around it give off works on
 * it (a Stench, a Fear Aura). One that makes the save against a presence that
 * says so is immune to that monster's from then on.
 */
export function presences(ctx: Ctx, c: Combatant): void {
  for (const monster of all(ctx.enc)) {
    if (monster === c || !isActive(monster) || isIncapacitated(monster)) continue;
    for (const action of monster.actions ?? []) {
      if (action.time !== 'presence' || !isActive(c) || c.effects.some((state) => state.id === 'inured' && state.sourceId === monster.id)) continue;
      if (!specialReach(ctx.enc, monster, action).includes(c)) continue;
      const failed = runSpecial(ctx, monster, action, [c]);
      if (action.inures && !failed.includes(c)) addEffect(ctx, c, { id: 'inured', sourceId: monster.id });
    }
  }
}

/**
 * The second half of a Whirlwind of Sand, once the attack it answered is over:
 * the monster lands within 5 feet of whoever hit it, and its enemies around
 * the landing have the condition until the end of its next turn. With no such
 * square in reach it stays where it is.
 */
export function whirlAway(ctx: Ctx): void {
  const queue = ctx.whirls ?? [];
  delete ctx.whirls;
  for (const { by, from } of queue) {
    const monster = ctx.enc.combatants[by];
    const foe = ctx.enc.combatants[from];
    const whirl = monster?.passives?.whirl;
    if (!monster || !whirl || !foe || !isActive(monster) || !present(monster) || !present(foe)) continue;
    const leap: Leap = { feet: whirl.feet, sight: true };
    const to = landingBeside(ctx.enc, monster, foe, leap, REACH);
    if (!to) continue;
    teleport(ctx, monster, to, leap);
    if (!whirl.condition || !isActive(monster)) continue;
    for (const near of neighbours(ctx.enc, monster)) {
      if (!hostile(monster, near) || !isActive(near) || !present(near)) continue;
      addCondition(ctx, near, { id: whirl.condition, source: whirl.name, sourceId: monster.id, until: untilEndOfNextTurn(ctx, monster) });
    }
  }
}

/**
 * Pursuit: when an enemy ends its turn in sight and in range of a monster that
 * has nobody to strike where it stands, the monster's Reaction teleports it
 * to that enemy.
 */
export function pursuits(ctx: Ctx, mover: Combatant): void {
  if (!isActive(mover) || !present(mover)) return;
  for (const monster of all(ctx.enc)) {
    const pursuit = monster.passives?.pursuit;
    if (!pursuit || !hostile(monster, mover) || !isActive(monster) || !present(monster) || !canReactNow(monster) || rangeFeet(ctx.enc, monster, mover) > pursuit.feet) continue;
    if (all(ctx.enc).some((c) => hostile(monster, c) && isActive(c) && present(c) && within(ctx.enc, monster, c, reachOf(monster)))) continue;
    if (!sees(ctx.enc, monster, mover)) continue;
    const leap: Leap = { feet: pursuit.feet, sight: true };
    const to = landingBeside(ctx.enc, monster, mover, leap, Math.min(pursuit.within, reachOf(monster)));
    if (!to || !wants(ctx, monster, 'monster', { when: 'near', by: mover, name: pursuit.name })) continue;
    monster.reactionUsed = true;
    ctx.events.push({ type: 'feature', combatantId: monster.id, feature: pursuit.name, targets: [mover.id] });
    teleport(ctx, monster, to, leap);
  }
}

/** Monsters that died since the last call go out the way their stat block says: a Death Burst. */
export function settleDeaths(ctx: Ctx): void {
  for (let guard = 0; guard < 8 && ctx.deaths?.length; guard++) {
    const queue = ctx.deaths;
    ctx.deaths = [];
    for (const { id, around } of queue) {
      const c = ctx.enc.combatants[id];
      if (c) automatic(ctx, c, 'death', around);
    }
  }
}
