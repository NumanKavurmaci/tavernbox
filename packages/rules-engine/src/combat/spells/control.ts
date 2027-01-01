/** Spells that take a creature out of the fight or bend what it does: conditions, charms, curses and the areas that hold. */
import type { Ability } from '../../abilities.ts';
import { SIZES, type AreaShape, type ConditionId, type DamageType } from '../../content.ts';
import { GUST_FEET, addCondition, breakConcentration, dispel, spellBreaker, dominate, enchanted, addEffect, exile, fall, forOneMinute, grantTempHp, hostile, all, applyDamage, burst, present, rollDamage, slay, spellSaveDc, stopTime, removeConditions, rollSave, shove, sizeRank, takeForm, unsaddle, untilEndOfNextTurn, untilStartOfNextTurn, type Ctx } from '../core.ts';
import { flying, settle } from '../space.ts';
import { RuleError, type Combatant, type ConditionState, type EffectState, type Shape } from '../types.ts';
import { areaDamage, banish, bind, concentrate, damage, dice, hazard, held, keepRunning, saveForDamage, spoken, steerable, touch, wall } from './helpers.ts';
import type { CastContext, SpellMechanics } from './types.ts';

const humanoid = (target: Combatant): boolean => target.creatureType === 'humanoid';

/** The creatures Divine Word sends back to their own plane. */
const OUTSIDERS: readonly string[] = ['celestial', 'elemental', 'fey', 'fiend'];

/** The prisons of Forcecage: a cage of bars 20 feet on a side, or a solid box of 10. */
const PRISONS = ['cage', 'box'] as const;
const BOX: AreaShape = { kind: 'cube', feet: 10 };

/** How high Reverse Gravity lifts what it catches. */
const REVERSED_FEET = 100;

/** Maze: the Intelligence (Investigation) check that finds the way out. */
const MAZE_DC = 20;

/** Power Word Stun: the most Hit Points a creature it stuns has left. */
const STUNNED_BELOW = 150;
/** Power Word Kill: a creature with this many Hit Points or fewer dies. */
const KILLED_BELOW = 100;

const STORM = 'Storm of Vengeance';
/** What the storm does at the start of its caster's second, third and fourth turn; from the fifth on it is `STORM_COLD`. */
const STORM_TURNS: ReadonlyArray<{ dice: string; type: DamageType; save?: Ability; bolts?: number }> = [
  { dice: '4d6', type: 'acid' },
  { dice: '10d6', type: 'lightning', save: 'dex', bolts: 6 },
  { dice: '2d6', type: 'bludgeoning' },
];
const STORM_COLD = { dice: '1d6', type: 'cold' } as const;

/** Whoever the storm is over: the caster's enemies in the fight. */
const underTheStorm = (ctx: Ctx, caster: Combatant): Combatant[] => all(ctx.enc).filter((other) => hostile(caster, other) && !other.dead && present(other));

/**
 * Storm of Vengeance at the start of a later turn of its caster: acid rain
 * (turn 2), six bolts of lightning at six creatures, half on a Dexterity save
 * (turn 3), hail (turn 4), then freezing rain. The damage is rolled once for
 * everyone it falls on.
 */
export function stormOfVengeance(ctx: Ctx, caster: Combatant, state: EffectState): void {
  state.value = (state.value ?? 1) + 1;
  const turn: (typeof STORM_TURNS)[number] = STORM_TURNS[state.value - 2] ?? STORM_COLD;
  const caught = underTheStorm(ctx, caster).slice(0, turn.bolts);
  if (caught.length === 0) return;
  const part = rollDamage(ctx, { dice: turn.dice, type: turn.type, label: STORM });
  if (turn.save) burst(ctx, caster, caught, [part], { name: STORM, source: 'storm-of-vengeance', ability: turn.save, dc: state.dc ?? spellSaveDc(caster), onSuccess: 'half' });
  else for (const target of caught) applyDamage(ctx, target, [{ ...part, rolls: [...part.rolls] }], { source: STORM, sourceId: caster.id });
}

/** A save against falling Prone. */
function trip(c: CastContext, target: Combatant, ability: Ability): void {
  if (rollSave(c.ctx, target, ability, c.dc, { source: c.spell.index, against: ['prone'] })) return;
  addCondition(c.ctx, target, { id: 'prone', source: c.spell.index, sourceId: c.caster.id });
}

/** The save against a spell that charms: with Advantage for a creature the caster's side is fighting. */
function resistsCharm(c: CastContext, target: Combatant): boolean {
  const fighting = c.ctx.enc.mode === 'combat' && hostile(c.caster, target) && c.spell.index !== 'suggestion' && c.spell.index !== 'mass-suggestion';
  return rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index, against: ['charmed'], ...(fighting ? { advantage: 'in a fight' } : {}) });
}

/**
 * Dominate Person and its like: a creature that fails its save fights for
 * the caster while the caster concentrates, and repeats the save whenever it
 * takes damage.
 */
function enthrall(c: CastContext, target: Combatant): void {
  concentrate(c);
  if (resistsCharm(c, target)) return;
  dominate(c.ctx, c.caster, target, { source: c.spell.index, concentrationOf: c.caster.id, until: forOneMinute(c.caster), save: { ability: 'wis', dc: c.dc }, saveOnDamage: 'alone' });
}

/**
 * Charms a creature that fails its save, until it is hurt or the spell ends:
 * it cannot harm its charmer (`mayHarm`) and fights on against everyone else
 * (Charm Person, Charm Monster). Returns what the condition hangs on, for
 * whatever else the spell gives with it; nothing when the creature saved.
 */
function charm(c: CastContext, target: Combatant, how: { concentration: boolean; freeOnDamage: boolean }): Pick<ConditionState, 'source' | 'sourceId' | 'concentrationOf' | 'until' | 'endsOnDamage'> | undefined {
  if (resistsCharm(c, target)) return undefined;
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
 * into someone who no longer fights (Suggestion, Mass Suggestion).
 */
function pacify(c: CastContext, target: Combatant, how: { concentration: boolean; freeOnDamage: boolean }): boolean {
  const state = charm(c, target, how);
  if (state) addCondition(c.ctx, target, { id: 'incapacitated', ...state });
  return state !== undefined;
}

/** How high Levitate lifts its target. The caster's later changes of that height are left out. */
const LEVITATION_FEET = 20;

/** A wall as a spell lays it on the map: a straight line of squares, as long as a Wall of Fire. */
const WALL = { kind: 'line', feet: 60 } as const;

/** The forms a caster's spell can give: the Beasts, and with `greater` the other creatures among them. */
const shapesFor = (caster: Combatant, greater: boolean): Shape[] => (caster.shapes ?? []).filter((shape) => greater || !shape.greater);

/** Whether a creature can be turned into a shape: one no stronger than itself. The weakest of them is open to everyone. */
const mayBecome = (shapes: readonly Shape[], shape: Shape, target: Combatant): boolean =>
  shape === shapes[0] || (target.kind === 'character' ? shape.challengeRating <= target.level : shape.xp <= target.xp);

/** `mayBecome`, for a form a casting names. */
const formFits = (greater: boolean) => (choice: string, target: Combatant, caster: Combatant): boolean => {
  const shapes = shapesFor(caster, greater);
  const shape = shapes.find((entry) => entry.index === choice);
  return shape !== undefined && mayBecome(shapes, shape, target);
};

/**
 * The form a Polymorph gives: one with a Challenge Rating no higher than the
 * target's (its level, for a character). The caster's shapes run from the
 * weakest to the strongest; the one it names is taken when the target allows
 * it, and the strongest allowed one below it when not. With none named, an
 * enemy gets the weakest and a friend the strongest.
 */
function shapeFor(c: CastContext, target: Combatant, greater = false): Shape | undefined {
  const shapes = shapesFor(c.caster, greater);
  const allowed = shapes.filter((shape) => mayBecome(shapes, shape, target));
  const named = shapes.findIndex((shape) => shape.index === c.choice);
  const wished = named >= 0 ? named : hostile(c.caster, target) ? 0 : shapes.length - 1;
  return allowed[Math.min(wished, allowed.length - 1)];
}

/**
 * Polymorph and True Polymorph: an unwilling creature makes a Wisdom save, and
 * one that fails takes the form whole, with the form's Hit Points as Temporary
 * Hit Points. `greater`: the forms that are no Beasts are open too.
 */
function polymorphing(spell: 'polymorph' | 'true-polymorph', range: number, greater: boolean): SpellMechanics {
  return {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range },
    choices: (caster) => shapesFor(caster, greater).map((shape) => shape.index),
    choiceFits: formFits(greater),
    fits: (target) => target.hp > 0,
    cast(c) {
      concentrate(c);
      const target = c.targets[0]!;
      const shape = shapeFor(c, target, greater);
      if (!shape || (hostile(c.caster, target) && rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index }))) return;
      takeForm(c.ctx, target, shape, { spell, state: { sourceId: c.caster.id, ...held(c) } });
      grantTempHp(c.ctx, target, shape.hitPoints, c.spell.name);
      settle(c.ctx.enc, target);
    },
  };
}

export const CONTROL_SPELLS: Readonly<Record<string, SpellMechanics>> = {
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
  sleep: {
    time: 'action',
    target: { type: 'area', max: 4, range: 60, shape: { kind: 'sphere', feet: 5 }, choose: true },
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

  entangle: {
    time: 'action',
    target: { type: 'area', max: 4, range: 90, shape: { kind: 'cube', feet: 20 }, others: true },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        if (rollSave(c.ctx, target, 'str', c.dc, { source: c.spell.index, against: ['restrained'] })) continue;
        addCondition(c.ctx, target, {
          id: 'restrained',
          source: c.spell.index,
          sourceId: c.caster.id,
          concentrationOf: c.caster.id,
          // Breaking free is a Strength (Athletics) check with an action.
          escapeDc: c.dc,
          until: forOneMinute(c.caster),
        });
      }
    },
  },
  // The creature hangs 20 feet up for as long as the caster concentrates: its Speed is 0 (`effectiveSpeed`) and that height is between it and everyone on the ground (`space.ts`).
  levitate: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    cast(c) {
      concentrate(c);
      const target = c.targets[0]!;
      if (hostile(c.caster, target) && rollSave(c.ctx, target, 'con', c.dc, { source: c.spell.index })) return;
      addEffect(c.ctx, target, { id: 'levitate', sourceId: c.caster.id, concentrationOf: c.caster.id, value: LEVITATION_FEET });
    },
  },
  'hold-person': {
    time: 'action',
    target: { type: 'creatures', count: 1, perSlot: 1, who: 'any', range: 60 },
    fits: humanoid,
    cast(c) {
      const wrong = c.targets.find((target) => target.creatureType !== 'humanoid');
      if (wrong) throw new RuleError('invalid-target', `Hold Person affects only Humanoids; ${wrong.name} is not one`);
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
  counterspell: {
    // Cast as a Reaction by the engine when an enemy within 60 feet casts a spell (`REACTION_SPELLS` in core.ts).
    time: 'reaction',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 60 },
    cast: () => undefined,
  },
  'dispel-magic': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 120 },
    fits: enchanted,
    cast(c) {
      const breaker = spellBreaker(c.caster);
      const ended = dispel(c.ctx, c.caster, c.targets[0]!, c.castLevel, { ability: c.spell.ability, modifier: c.abilityModifier + (breaker ? c.caster.proficiencyBonus : 0) });
      if (breaker && c.usedSlot && ended.length === 0) c.caster.slots![c.castLevel - 1]! += 1;
    },
  },
  // A sphere of force shuts a Large or smaller creature in: nothing passes in or out. An unwilling one makes a Dexterity save.
  'resilient-sphere': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 30 },
    fits: (target) => sizeRank(target.size) <= sizeRank('large'),
    cast(c) {
      concentrate(c);
      const target = c.targets[0]!;
      if (!hostile(c.caster, target) || !rollSave(c.ctx, target, 'dex', c.dc, { source: c.spell.index })) banish(c, target, 'resilient-sphere');
    },
  },
  // Walls: a line of squares the spell closes for as long as its caster concentrates (`wall`).
  // Nothing passes a wall of force but the eye, and Dispel Magic does not end it.
  'wall-of-force': {
    time: 'action',
    target: { type: 'area', max: 3, range: 120, shape: WALL },
    cast(c) {
      concentrate(c);
      wall(c, 'force', true);
    },
  },
  'wall-of-stone': {
    time: 'action',
    target: { type: 'area', max: 3, range: 120, shape: WALL },
    cast(c) {
      concentrate(c);
      wall(c, 'solid');
    },
  },
  // The ice sears whoever stands where it rises: 10d6 Cold, half on a Dexterity save.
  'wall-of-ice': {
    time: 'action',
    target: { type: 'area', max: 3, range: 120, shape: WALL },
    cast(c) {
      concentrate(c);
      areaDamage(c, c.targets, 'dex', dice(10 + 2 * c.up, 6), 'cold', 'half');
      wall(c, 'solid');
    },
  },
  // The wind batters whoever stands where it rises (4d8 Bludgeoning, half on a Strength save); after that it turns aside what is shot or thrown through it.
  'wind-wall': {
    time: 'action',
    target: { type: 'area', max: 3, range: 120, shape: { kind: 'line', feet: 50 } },
    cast(c) {
      concentrate(c);
      areaDamage(c, c.targets, 'str', '4d8', 'bludgeoning', 'half');
      wall(c, 'wind');
    },
  },
  // The form gives Temporary Hit Points equal to the Beast's Hit Points, and ends with the last of them.
  polymorph: polymorphing('polymorph', 60, false),
  // Any creature the caster's shapes hold, Beast or not, of the target's Challenge Rating or level at most; it lasts as long as the Concentration does.
  'true-polymorph': polymorphing('true-polymorph', 30, true),
  // The caster takes the body of a creature of a Challenge Rating up to its level and keeps its mind, its Hit Points, its saving throw
  // proficiencies and its spells; the first form's Hit Points come as Temporary Hit Points. While the spell runs, an action takes another form.
  shapechange: {
    time: 'action',
    target: { type: 'self' },
    choices: (caster) => shapesFor(caster, true).map((shape) => shape.index),
    choiceFits: formFits(true),
    again: 'shapechange',
    cast(c) {
      const shape = shapeFor(c, c.caster, true);
      if (!shape) return;
      const kept = c.caster.tempHp;
      if (!c.again) concentrate(c);
      takeForm(c.ctx, c.caster, shape, { spell: 'shapechange', state: { sourceId: c.caster.id, ...held(c) } });
      if (c.again) c.caster.tempHp = kept;
      else grantTempHp(c.ctx, c.caster, shape.hitPoints, c.spell.name);
      settle(c.ctx.enc, c.caster);
    },
  },
  banishment: {
    time: 'action',
    target: { type: 'creatures', count: 1, perSlot: 1, who: 'any', range: 30 },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        if (!rollSave(c.ctx, target, 'cha', c.dc, { source: c.spell.index })) banish(c, target);
      }
    },
  },
  // The challenged creature attacks anyone but the caster with Disadvantage (`attackModes`) and walks no farther than 30 feet from it (`dreaded`).
  // What ends the duel early is where it happens: `endDuels`, `applyDamage`, the end of the caster's turn.
  'compelled-duel': {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 30 },
    cast(c) {
      concentrate(c);
      const target = c.targets[0]!;
      if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index })) return;
      addEffect(c.ctx, target, { id: 'compelled-duel', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster) });
    },
  },
  // A Humanoid that fails its save is Charmed and saves again at the end of each of its turns. Before it moves, its action goes to a melee attack
  // on a creature the caster picks (`crowned`). The caster keeps the spell with a Magic action on each of its later turns (`endOfTurn`).
  'crown-of-madness': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 120 },
    fits: humanoid,
    again: 'crown-of-madness',
    againTarget: { type: 'self' },
    later: true,
    cast(c) {
      if (c.again) {
        (c.caster.turn.begun ??= []).push(c.spell.index);
        return;
      }
      const target = c.targets[0]!;
      if (!humanoid(target)) throw new RuleError('invalid-target', `${target.name} is not a Humanoid`);
      if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index, against: ['charmed'] })) return concentrate(c);
      keepRunning(c, 'crown-of-madness');
      addCondition(c.ctx, target, { id: 'charmed', source: c.spell.index, sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster), save: { ability: 'wis', dc: c.dc } });
    },
  },
  // Each Humanoid in the sphere. A friend takes the calm: nothing charms or frightens it while the spell lasts, and what did is over.
  // An enemy that fails a Charisma save turns indifferent: it does nothing until it is hurt or sees one of its side hurt (`applyDamage`).
  'calm-emotions': {
    time: 'action',
    target: { type: 'area', max: 4, range: 60, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      concentrate(c);
      const state = { sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster) };
      for (const target of c.targets.filter(humanoid)) {
        if (hostile(c.caster, target)) {
          if (!rollSave(c.ctx, target, 'cha', c.dc, { source: c.spell.index })) addCondition(c.ctx, target, { id: 'incapacitated', source: c.spell.index, ...state });
          continue;
        }
        removeConditions(c.ctx, target, (held) => held.id === 'charmed' || held.id === 'frightened');
        addEffect(c.ctx, target, { id: 'calm-emotions', ...state });
      }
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
    fits: humanoid,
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
        // It follows the word on its next turn, which goes to that alone (`driven`).
        addEffect(c.ctx, target, { id: 'commanded', sourceId: c.caster.id, choice: c.choice ?? 'halt', until: untilEndOfNextTurn(c.ctx, target) });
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
  grease: {
    time: 'action',
    target: { type: 'area', max: 2, range: 60, shape: { kind: 'cube', feet: 10 } },
    cast(c) {
      for (const target of c.targets) trip(c, target, 'dex');
      hazard(c, 'dex', '', 'bludgeoning', 'enemies', true, { causes: 'prone', until: forOneMinute(c.caster), rough: true });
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
  'phantasmal-force': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 60 },
    cast(c) {
      const target = c.targets[0]!;
      concentrate(c);
      if (rollSave(c.ctx, target, 'int', c.dc, { source: c.spell.index })) return;
      // It hurts at the start of each of the caster's turns, and the creature studies it as each of its own ends (`endOfTurn`).
      addEffect(c.ctx, target, { id: 'phantasmal-force', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster), dc: c.dc });
    },
  },
  web: {
    time: 'action',
    target: { type: 'area', max: 4, range: 60, shape: { kind: 'cube', feet: 20 } },
    cast(c) {
      // It catches whoever enters it or starts a turn there, not when it is spun.
      concentrate(c);
      hazard(c, 'dex', '', 'bludgeoning', 'enemies', true, { causes: 'restrained', atStart: true, rough: true });
    },
  },
  'sleet-storm': {
    time: 'action',
    target: { type: 'area', max: 4, range: 150, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) trip(c, target, 'dex');
      hazard(c, 'dex', '', 'cold', 'all', true, { causes: 'prone', atStart: true, rough: true, veil: 'fog' });
    },
  },
  // A wind that blows whoever fails a Strength save 15 feet down the line, at the casting and at the end of each turn spent in it.
  'gust-of-wind': {
    time: 'action',
    target: { type: 'area', max: 3, range: 'self', shape: { kind: 'line', feet: 60, width: 10, own: true } },
    again: 'gust-of-wind',
    againTime: 'bonus',
    later: true,
    cast(c) {
      if (!c.again) concentrate(c);
      steerable(c, 'gust-of-wind');
      // Turned another way with a Bonus Action, the wind waits for whoever ends a turn in it.
      for (const target of c.again ? [] : c.targets) {
        if (!rollSave(c.ctx, target, 'str', c.dc, { source: c.spell.index })) shove(c.ctx, target, c.caster, GUST_FEET);
      }
      hazard(c, 'str', '', 'bludgeoning', 'all', true, { causes: 'push' });
    },
  },
  'stinking-cloud': {
    time: 'action',
    target: { type: 'area', max: 4, range: 90, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      // Creatures choke at the start of their own turns, not when the cloud appears.
      concentrate(c);
      hazard(c, 'con', '', 'poison', 'all', true, { causes: 'nausea', atStart: true, veil: 'fog' });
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
  'dominate-beast': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 60 },
    fits: (target) => target.creatureType === 'beast',
    cast(c) {
      const target = c.targets[0]!;
      if (target.creatureType !== 'beast') throw new RuleError('invalid-target', `${target.name} is not a Beast`);
      enthrall(c, target);
    },
  },
  compulsion: {
    time: 'action',
    target: { type: 'area', max: 6, range: 30 },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index, against: ['charmed'] })) continue;
        // Driven away from the caster at the start of each of its turns (`driven`).
        addCondition(c.ctx, target, { id: 'charmed', source: c.spell.index, sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster), save: { ability: 'wis', dc: c.dc } });
      }
    },
  },

  'dominate-person': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 60 },
    fits: humanoid,
    cast(c) {
      const target = c.targets[0]!;
      if (target.creatureType !== 'humanoid') throw new RuleError('invalid-target', `${target.name} is not a Humanoid`);
      enthrall(c, target);
    },
  },
  'dominate-monster': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 60 },
    cast: (c) => enthrall(c, c.targets[0]!),
  },
  // No save: Stunned at 150 Hit Points or fewer, with a Constitution save at the end of each of its turns; above that, its Speed is 0 until the caster's next turn.
  'power-word-stun': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 60 },
    cast(c) {
      const target = c.targets[0]!;
      if (target.hp <= STUNNED_BELOW) addCondition(c.ctx, target, { id: 'stunned', source: c.spell.index, sourceId: c.caster.id, save: { ability: 'con', dc: c.dc } });
      else addEffect(c.ctx, target, { id: 'halted', sourceId: c.caster.id, until: untilStartOfNextTurn(c.caster) });
    },
  },
  // No save and no roll: at 100 Hit Points or fewer the creature dies, and above that it takes 12d12 Psychic damage. Death Ward
  // turns the death aside (`slay`). A Bard with Words of Creation names a second creature within 10 feet of the first (`spoken`).
  'power-word-kill': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 60 },
    cast(c) {
      for (const target of spoken(c)) {
        if (target.hp <= KILLED_BELOW) slay(c.ctx, target);
        else damage(c, target, '12d12', 'psychic');
      }
    },
  },
  // No save either: the creature is gone into the maze, and looks for the way out at the start of each of its turns (`startOfTurnEffects`).
  maze: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 60 },
    cast(c) {
      concentrate(c);
      banish(c, c.targets[0]!, 'banished', { dc: MAZE_DC });
    },
  },
  // 10d12 Psychic damage, half on an Intelligence save; whoever fails casts no more spells (`castingBlocked`).
  befuddlement: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 150 },
    cast(c) {
      const target = c.targets[0]!;
      if (saveForDamage(c, target, 'int', '10d12', 'psychic', 'half') || target.dead) return;
      addEffect(c.ctx, target, { id: 'befuddled', sourceId: c.caster.id });
    },
  },
  // The ground shakes in a 100-foot circle, far wider than a battle map: its caster lays it from beyond the map's edge, so that it takes
  // in its enemies and leaves its own side out (`spares`). Difficult Terrain, and a Dexterity save for whoever stands on it, at the casting
  // and at the end of each of its turns there, or it falls Prone and loses its Concentration (`Hazard.quake`). Fissures open under 1d6
  // of them as well, 1d10 × 10 feet deep: another save, or the creature falls in.
  earthquake: {
    time: 'action',
    target: { type: 'area', max: 12, range: 500, shape: { kind: 'sphere', feet: 100 }, spares: true },
    cast(c) {
      concentrate(c);
      const grounded = c.targets.filter((target) => !flying(target));
      for (const target of grounded) {
        if (rollSave(c.ctx, target, 'dex', c.dc, { source: c.spell.index, against: ['prone'] })) continue;
        addCondition(c.ctx, target, { id: 'prone', source: c.spell.index, sourceId: c.caster.id });
        breakConcentration(c.ctx, target);
      }
      const fissures = c.ctx.rng.die(6);
      for (const target of grounded.slice(0, fissures)) {
        const depth = c.ctx.rng.die(10) * 10;
        if (!target.dead && !rollSave(c.ctx, target, 'dex', c.dc, { source: c.spell.index })) fall(c.ctx, target, depth);
      }
      hazard(c, 'dex', '', 'bludgeoning', 'enemies', true, { causes: 'prone', rough: true, quake: true });
    },
  },
  // 1d4 + 1 turns in a row for the caster while nobody else can do anything (`stopTime`). It ends the moment something the caster
  // does is about another creature (`touchesOthers`), and the turns that were left are lost. Outside a fight there is nothing to stop.
  'time-stop': {
    time: 'action',
    target: { type: 'self' },
    cast(c) {
      stopTime(c.ctx, c.caster, c.ctx.rng.die(4) + 1);
    },
  },
  // Terrors in the minds of the caster's enemies in a 30-foot Sphere: 10d10 Psychic damage, half on a Wisdom save, and whoever fails
  // is Frightened while the caster concentrates. The save comes again as each of its turns ends: 5d10 more on a failure (`failing`).
  weird: {
    time: 'action',
    target: { type: 'area', max: 12, range: 120, shape: { kind: 'sphere', feet: 30 }, spares: true },
    cast(c) {
      concentrate(c);
      for (const target of areaDamage(c, c.targets, 'wis', '10d10', 'psychic', 'half')) {
        if (target.dead) continue;
        addCondition(c.ctx, target, {
          id: 'frightened',
          source: c.spell.index,
          label: c.spell.name,
          sourceId: c.caster.id,
          concentrationOf: c.caster.id,
          until: forOneMinute(c.caster),
          save: { ability: 'wis', dc: c.dc },
          failing: { dice: '5d10', type: 'psychic' },
        });
      }
    },
  },
  // A storm over the whole field for as long as the caster concentrates. The cloud is 300 feet across and more, so it is over every
  // enemy in the fight, and its caster is taken to have set it where its own side stands clear. As it appears: 2d6 Thunder damage and
  // Deafened on a failed Constitution save. What it does on the caster's later turns is `stormOfVengeance`.
  'storm-of-vengeance': {
    time: 'action',
    target: { type: 'self' },
    cast(c) {
      concentrate(c);
      const state = { sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster) };
      addEffect(c.ctx, c.caster, { id: 'storm-of-vengeance', ...state, value: 1, dc: c.dc });
      for (const target of areaDamage(c, underTheStorm(c.ctx, c.caster), 'con', '2d6', 'thunder', 'none')) {
        if (!target.dead) addCondition(c.ctx, target, { id: 'deafened', source: c.spell.index, ...state });
      }
    },
  },
  contagion: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 'touch' },
    choices: ['str', 'dex', 'con', 'int', 'wis', 'cha'],
    cast(c) {
      const target = c.targets[0]!;
      touch(c, target);
      if (saveForDamage(c, target, 'con', '11d8', 'necrotic', 'none') || target.dead) return;
      // Three saves made shake it off, three failed keep it for a week; with the ability the caster picks it saves at Disadvantage.
      addCondition(c.ctx, target, { id: 'poisoned', source: c.spell.index, sourceId: c.caster.id, save: { ability: 'con', dc: c.dc }, tally: { made: 0, failed: 0 }, hinders: (c.choice ?? 'con') as Ability });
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
  eyebite: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 60 },
    again: 'eyebite',
    choices: ['asleep', 'panicked', 'sickened'],
    // Whoever has withstood this casting is past its power.
    againFits: (target, caster) => !target.effects.some((state) => state.id === 'eyebite-seen' && state.sourceId === caster.id),
    cast(c) {
      const target = c.targets[0]!;
      if (!c.again) keepRunning(c, 'eyebite');
      const id: ConditionId = c.choice === 'panicked' ? 'frightened' : c.choice === 'sickened' ? 'poisoned' : 'unconscious';
      if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index, against: [id] })) {
        addEffect(c.ctx, target, { id: 'eyebite-seen', sourceId: c.caster.id, concentrationOf: c.caster.id });
        return;
      }
      const state = { source: c.spell.index, sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster) };
      if (id === 'unconscious') addCondition(c.ctx, target, { id, ...state, endsOnDamage: true });
      // (The Panicked run at the start of each of their turns: `driven`.)
      else addCondition(c.ctx, target, { id, ...state, ...(id === 'poisoned' ? { save: { ability: 'wis' as const, dc: c.dc } } : {}) });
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
      // Three saves made free it, three failed turn it to stone.
      addCondition(c.ctx, target, { id: 'restrained', tally: { made: 0, failed: 0 }, source: c.spell.index, sourceId: c.caster.id, concentrationOf: c.caster.id, save: { ability: 'con', dc: c.dc }, becomes: 'petrified' });
    },
  },
  // Each enemy named within 30 feet saves or suffers by the Hit Points it has left: dead at 20 or fewer, Deafened up to 50, Blinded as
  // well up to 40, Stunned on top up to 30. A Celestial, an Elemental, a Fey or a Fiend that fails goes back where it came from (`exile`).
  'divine-word': {
    time: 'bonus',
    target: { type: 'creatures', count: 12, who: 'enemy', range: 30 },
    cast(c) {
      const from = { source: c.spell.index, sourceId: c.caster.id };
      for (const target of c.targets) {
        if (rollSave(c.ctx, target, 'cha', c.dc, { source: c.spell.index })) continue;
        if (OUTSIDERS.includes(target.creatureType)) exile(c.ctx, target, c.spell.index);
        else if (target.hp <= 20) slay(c.ctx, target);
        else {
          if (target.hp <= 50) addCondition(c.ctx, target, { id: 'deafened', ...from, ...(target.hp > 40 ? { until: forOneMinute(c.caster) } : {}) });
          if (target.hp <= 40) addCondition(c.ctx, target, { id: 'blinded', ...from });
          if (target.hp <= 30) addCondition(c.ctx, target, { id: 'stunned', ...from });
        }
      }
    },
  },
  // No save: whoever the prison closes on is held for as long as the caster concentrates, and Dispel Magic does not open it. The bars
  // of the cage hold a creature where it stands and let everything else through; in the box, 10 feet on a side where the area was
  // aimed, nothing passes in or out (`beyond`). Magic that would carry a creature out works only on a Charisma save (`teleport`).
  forcecage: {
    time: 'action',
    target: { type: 'area', max: 4, range: 100, shape: { kind: 'cube', feet: 20 }, shapeOf: { box: BOX } },
    choices: PRISONS,
    cast(c) {
      concentrate(c);
      const box = c.choice === 'box';
      const state = { sourceId: c.caster.id, concentrationOf: c.caster.id };
      for (const target of c.targets) {
        if (target.dead || sizeRank(target.size) > sizeRank(box ? 'large' : 'huge')) continue;
        unsaddle(c.ctx, target);
        addEffect(c.ctx, target, { id: 'forcecage', ...state, dc: c.dc, choice: box ? 'box' : 'cage' });
        if (box) addCondition(c.ctx, target, { id: 'incapacitated', source: c.spell.index, ...state });
      }
    },
  },
  // Everyone in the area that nothing holds down falls 100 feet up and hangs there for as long as the caster concentrates: its Speed
  // is 0 and that height is between it and the ground (`HELD_ALOFT`). A Dexterity save holds on to something, and what flies is not
  // caught. They fall when the spell ends (`removeEffects`). No ceiling is in the way.
  'reverse-gravity': {
    time: 'action',
    target: { type: 'area', max: 12, range: 100, shape: { kind: 'sphere', feet: 50 } },
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        if (target.dead || flying(target) || rollSave(c.ctx, target, 'dex', c.dc, { source: c.spell.index })) continue;
        unsaddle(c.ctx, target);
        addEffect(c.ctx, target, { id: 'reverse-gravity', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster), value: REVERSED_FEET });
      }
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
