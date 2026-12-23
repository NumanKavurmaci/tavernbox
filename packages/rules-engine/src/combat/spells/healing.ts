/** Spells that restore Hit Points, end conditions and bring back the dead. */
import type { ConditionId } from '../../content.ts';
import { DEADLY_EXHAUSTION } from '../../modifiers.ts';
import { hasFeat, hasFeature, heal, removeConditions, rollDamage, rollHealing, steady, tire, type Ctx } from '../core.ts';
import { RuleError, type Combatant } from '../types.ts';
import { anyone, dice } from './helpers.ts';
import type { CastContext, SpellMechanics } from './types.ts';

const hurt = (target: Combatant): boolean => target.hp < target.hpMax;

const suffering =
  (ids: readonly string[]) =>
  (target: Combatant): boolean =>
    target.conditions.some((state) => ids.includes(state.id));

function healing(c: CastContext, target: Combatant, dice: string): void {
  // Healer: a healing die that shows a 1 is rolled again.
  const rolled = rollHealing(c.ctx, target, dice, c.spell.name, hasFeat(c.caster, 'healer'));
  // Disciple of Life: 2 + the slot level on top of healing from a spell slot.
  const disciple = c.usedSlot && hasFeature(c.caster, 'disciple-of-life') ? 2 + c.castLevel : 0;
  heal(c.ctx, target, rolled + c.abilityModifier + disciple, { source: c.spell.name, sourceId: c.caster.id });
}

const RESTORABLE: readonly ConditionId[] = ['paralyzed', 'blinded', 'poisoned', 'deafened'];

const GREATLY_RESTORABLE: readonly ConditionId[] = ['charmed', 'petrified'];

/** What Greater Restoration can be asked for: one level of Exhaustion, or one of its conditions. */
const GREAT_CHOICES: readonly string[] = ['exhaustion', ...GREATLY_RESTORABLE];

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

export const HEALING_SPELLS: Readonly<Record<string, SpellMechanics>> = {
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
  'mass-cure-wounds': {
    time: 'action',
    target: { type: 'creatures', count: 6, who: 'any', range: 60 },
    outside: hurt,
    cast(c) {
      for (const target of c.targets) healing(c, target, dice(5 + c.up, 8));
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
};
