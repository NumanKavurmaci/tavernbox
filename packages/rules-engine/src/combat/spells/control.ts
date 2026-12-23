/** Spells that take a creature out of the fight or bend what it does: conditions, charms, curses and the areas that hold. */
import type { Ability } from '../../abilities.ts';
import { SIZES, type ConditionId } from '../../content.ts';
import { GUST_FEET, addCondition, dispel, enchanted, addEffect, flee, forOneMinute, grantTempHp, hostile, removeConditions, rollSave, shove, sizeRank, takeForm, untilEndOfNextTurn, untilStartOfNextTurn } from '../core.ts';
import { settle } from '../space.ts';
import { RuleError, type Combatant, type ConditionState, type Shape } from '../types.ts';
import { areaDamage, banish, bind, concentrate, dice, hazard, held, keepRunning, saveForDamage, touch, wall } from './helpers.ts';
import type { CastContext, SpellMechanics } from './types.ts';

const humanoid = (target: Combatant): boolean => target.creatureType === 'humanoid';

/** A save against falling Prone. */
function trip(c: CastContext, target: Combatant, ability: Ability): void {
  if (rollSave(c.ctx, target, ability, c.dc, { source: c.spell.index, against: ['prone'] })) return;
  addCondition(c.ctx, target, { id: 'prone', source: c.spell.index, sourceId: c.caster.id });
}

/** A save against being held by the spell. */
function snare(c: CastContext, target: Combatant, ability: Ability): void {
  if (!rollSave(c.ctx, target, ability, c.dc, { source: c.spell.index, against: ['restrained'] })) bind(c, target);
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

/** How high Levitate lifts its target. The caster's later changes of that height are left out. */
const LEVITATION_FEET = 20;

/** A wall as a spell lays it on the map: a straight line of squares, as long as a Wall of Fire. */
const WALL = { kind: 'line', feet: 60 } as const;

/**
 * The Beast a Polymorph gives: one with a Challenge Rating no higher than the
 * target's (its level, for a character). The caster's shapes run from the
 * weakest to the strongest; the one it names is taken when the target allows
 * it, and the strongest allowed one below it when not. With none named, an
 * enemy gets the weakest and a friend the strongest.
 */
function shapeFor(c: CastContext, target: Combatant): Shape | undefined {
  const shapes = c.caster.shapes ?? [];
  const allowed = shapes.filter((shape, index) => index === 0 || (target.kind === 'character' ? shape.challengeRating <= target.level : shape.xp <= target.xp));
  const named = shapes.findIndex((shape) => shape.index === c.choice);
  const wished = named >= 0 ? named : hostile(c.caster, target) ? 0 : shapes.length - 1;
  return allowed[Math.min(wished, allowed.length - 1)];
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
    cast: (c) => void dispel(c.ctx, c.caster, c.targets[0]!, c.castLevel, { ability: c.spell.ability, modifier: c.abilityModifier }),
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
  polymorph: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    choices: (caster) => caster.shapes?.map((shape) => shape.index),
    fits: (target) => target.hp > 0,
    cast(c) {
      // An unwilling creature makes a Wisdom save. The form gives Temporary Hit Points equal to the Beast's Hit Points, and ends with the last of them.
      concentrate(c);
      const target = c.targets[0]!;
      const shape = shapeFor(c, target);
      if (!shape || (hostile(c.caster, target) && rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index }))) return;
      takeForm(c.ctx, target, shape, { spell: 'polymorph', state: { sourceId: c.caster.id, ...held(c) } });
      grantTempHp(c.ctx, target, shape.hitPoints, c.spell.name);
      settle(c.ctx.enc, target);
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
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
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

  'dominate-person': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 60 },
    fits: humanoid,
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
  'mass-suggestion': {
    time: 'action',
    target: { type: 'creatures', count: 12, who: 'enemy', range: 60 },
    cast(c) {
      for (const target of c.targets) pacify(c, target, { concentration: false, freeOnDamage: true });
    },
  },
};
