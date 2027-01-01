/** Spells that restore Hit Points, end conditions and bring back the dead. */
import { diceOf, hitDiceOf } from '../../class-parts.ts';
import type { ConditionId } from '../../content.ts';
import { accursed, addEffect, canReactNow, endOn, forOneMinute, has, hasFeat, hasFeature, heal, mendWorst, removeConditions, removeEffects, revive, rollDamage, rollHealing, steady, tire, uncurse, vitalize, type Ctx } from '../core.ts';
import { RuleError, type Combatant, type EffectId } from '../types.ts';
import { anyone, concentrate, dice, spoken } from './helpers.ts';
import type { CastContext, SpellMechanics } from './types.ts';

const hurt = (target: Combatant): boolean => target.hp < target.hpMax;

/** The conditions Heal and Mass Heal end. */
const HEAL_ENDS: readonly ConditionId[] = ['blinded', 'deafened', 'poisoned'];
/** The conditions Power Word Heal ends. */
const WORD_ENDS: readonly ConditionId[] = ['charmed', 'frightened', 'paralyzed', 'poisoned', 'stunned'];
/** Mass Heal: the Hit Points it has to give. */
const MASS_HEAL = 700;

const suffering =
  (ids: readonly string[]) =>
  (target: Combatant): boolean =>
    target.conditions.some((state) => ids.includes(state.id));

/** Disciple of Life: 2 + the slot level on top of the Hit Points a spell cast with a spell slot restores. */
const disciple = (c: CastContext): number => (c.usedSlot && hasFeature(c.caster, 'disciple-of-life') ? 2 + c.castLevel : 0);

/** Hit Points from a spell's dice: with the caster's spellcasting modifier on top, or what the spell says in its place (`plus`). */
export function healing(c: CastContext, target: Combatant, dice: string, plus = c.abilityModifier): void {
  // Healer: a healing die that shows a 1 is rolled again.
  const rolled = rollHealing(c.ctx, target, dice, c.spell.name, hasFeat(c.caster, 'healer'));
  heal(c.ctx, target, rolled + plus + disciple(c), { source: c.spell.name, sourceId: c.caster.id });
}

/** What a spell's curse leaves on its victim: Bestow Curse and Hex. */
const CURSE_EFFECTS: readonly EffectId[] = ['cursed', 'hex'];
/** Something for Remove Curse to lift: a spell's curse, a curse the creature bears, or its bond with a cursed item. */
const underCurse = (target: Combatant): boolean => target.effects.some((state) => CURSE_EFFECTS.includes(state.id)) || accursed(target);

const RESTORABLE: readonly ConditionId[] = ['paralyzed', 'blinded', 'poisoned', 'deafened'];

const GREATLY_RESTORABLE: readonly ConditionId[] = ['charmed', 'petrified'];

/** What Greater Restoration can be asked for: one level of Exhaustion, one of its conditions, what curses the creature, or its Befuddlement. */
const GREAT_CHOICES: readonly string[] = ['exhaustion', ...GREATLY_RESTORABLE, 'curse', 'befuddlement'];
/** Whether the creature suffers from what this choice of Greater Restoration lifts. */
const lifts = (choice: string, target: Combatant): boolean =>
  choice === 'exhaustion' ? (target.exhaustion ?? 0) > 0 : choice === 'curse' ? accursed(target) : choice === 'befuddlement' ? befuddled(target) : target.conditions.some((state) => state.id === choice);

/** Befuddlement ends with a Greater Restoration and with a Heal. */
const befuddled = (target: Combatant): boolean => target.effects.some((state) => state.id === 'befuddled');
const unbefuddle = (ctx: Ctx, target: Combatant): void => removeEffects(ctx, target, (state) => state.id === 'befuddled');

/** A spell that takes an hour and brings back one who is dead and was not Undead: with 1 Hit Point, or `whole`. */
const raisingDead = (whole: boolean): SpellMechanics => ({
  time: 'minutes',
  target: { type: 'creatures', count: 1, who: 'any', range: 'touch', dead: true },
  fits: (target) => target.creatureType !== 'undead',
  outside: anyone,
  cast(c) {
    const target = c.targets[0]!;
    if (target.creatureType === 'undead') throw new RuleError('invalid-target', `${c.spell.name} does not work on a creature that was Undead`);
    revive(c.ctx, target, c.spell.name, whole ? target.hpMax : 1);
  },
});

export const HEALING_SPELLS: Readonly<Record<string, SpellMechanics>> = {
  'spare-the-dying': {
    time: 'action',
    // 15 feet, and twice as far at levels 5, 11 and 17 (`targetSpec`).
    target: { type: 'creatures', count: 1, who: 'any', range: 15 },
    fits: (target) => target.hp === 0 && !target.dead && !target.stable,
    outside: anyone,
    cast(c) {
      const target = c.targets[0]!;
      if (target.hp > 0 || target.dead) throw new RuleError('invalid-target', `${target.name} is not dying`);
      steady(target);
      c.ctx.events.push({ type: 'stabilized', combatantId: target.id });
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
  // One or two of the caster's Hit Point Dice, and one more for each slot level above 2, as many as it has left: their total and its spellcasting ability modifier in Hit Points.
  'arcane-vigor': {
    time: 'bonus',
    target: { type: 'self' },
    fits: (target) => hurt(target) && (target.hitDice ?? 0) > 0,
    outside: (target) => hurt(target) && (target.hitDice ?? 0) > 0,
    cast(c) {
      const left = c.caster.hitDice ?? 0;
      if (!c.caster.sheet || left < 1) throw new RuleError('no-uses', `${c.caster.name} has no Hit Point Dice left`);
      const spent = Math.min(left, 2 + c.up);
      c.caster.hitDice = left - spent;
      const rolled = rollDamage(c.ctx, { dice: diceOf(hitDiceOf(c.caster.sheet).slice(-left).slice(0, spent)), type: 'radiant', label: c.spell.name }).total;
      heal(c.ctx, c.caster, rolled + c.abilityModifier, { source: c.spell.name, sourceId: c.caster.id });
    },
  },
  // Ten berries in the caster's pack (`ITEM_USES`): each is a Bonus Action to eat and gives 1 Hit Point. The day's turn takes those that are left (`turnOfDay`).
  goodberry: {
    time: 'action',
    target: { type: 'self' },
    outside: anyone,
    cast(c) {
      const berries = 10;
      c.caster.items = { ...c.caster.items, goodberry: (c.caster.items?.goodberry ?? 0) + berries };
      c.caster.made = { ...c.caster.made, goodberry: (c.caster.made?.goodberry ?? 0) + berries };
    },
  },
  // A day's food for up to fifteen: one Rations in the pack of each character it is cast for. Water is where a Waterskin is (`turnOfDay`).
  'create-food-and-water': {
    time: 'action',
    target: { type: 'creatures', count: 15, who: 'ally', range: 30 },
    outside: anyone,
    cast(c) {
      for (const target of c.targets) if (target.sheet) target.made = { ...target.made, rations: (target.made?.rations ?? 0) + 1 };
    },
  },
  // 2d6 Hit Points for one creature within 30 feet when the spell is cast and as each of the caster's turns starts: the one that needs them most (`vitalize`).
  'aura-of-vitality': {
    time: 'action',
    target: { type: 'self' },
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.caster, { id: 'aura-of-vitality', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster) });
      vitalize(c.ctx, c.caster);
    },
  },
  // Ends every curse on the creature: what Bestow Curse and Hex laid, a curse it bears, and its bond with a cursed item (the item keeps its curse).
  'remove-curse': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 'touch' },
    fits: underCurse,
    outside: underCurse,
    cast(c) {
      endOn(c.ctx, c.targets[0]!, (state) => CURSE_EFFECTS.includes(state.id));
      uncurse(c.ctx, c.targets[0]!);
    },
  },
  'lesser-restoration': {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'any', range: 'touch' },
    choices: RESTORABLE,
    choiceHelps: (choice, target) => target.conditions.some((state) => state.id === choice),
    outside: suffering(RESTORABLE),
    cast(c) {
      const target = c.targets[0]!;
      // The condition asked for, or one the creature does have: nothing is spent on what it does not suffer from.
      const borne = RESTORABLE.filter((id) => target.conditions.some((s) => s.id === id));
      // A poison that lies in wait (Midnight Tears) does not show in a fight, and is cured all the same.
      const wanted = borne.find((id) => id === c.choice) ?? borne[0] ?? 'poisoned';
      removeConditions(c.ctx, target, (s) => s.id === wanted);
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
    choiceHelps: lifts,
    outside: (target) => (target.exhaustion ?? 0) > 0 || suffering(GREATLY_RESTORABLE)(target) || accursed(target),
    cast(c) {
      const target = c.targets[0]!;
      // What was asked for, where the creature suffers from it; otherwise whatever there is to lift.
      const choice = c.choice && lifts(c.choice, target) ? c.choice : undefined;
      const wanted = GREATLY_RESTORABLE.find((id) => id === choice) ?? GREATLY_RESTORABLE.find((id) => target.conditions.some((s) => s.id === id));
      // Asked for, or the one thing there is to lift: a shattered mind.
      if (choice === 'befuddlement' || (!choice && !wanted && befuddled(target))) return unbefuddle(c.ctx, target);
      // Asked for, or the one thing there is to lift: a curse.
      if (choice === 'curse' || (!choice && !wanted && !target.exhaustion && accursed(target))) return uncurse(c.ctx, target);
      // Asked for, or the one thing there is to lift: a level of Exhaustion.
      if (choice === 'exhaustion' || (!choice && !wanted)) return tire(c.ctx, target, -1);
      if (wanted) removeConditions(c.ctx, target, (s) => s.id === wanted || (wanted === 'charmed' && s.source === 'hypnotic-pattern'));
    },
  },
  'raise-dead': raisingDead(false),
  resurrection: raisingDead(true),
  // Any of the dead comes back whole. The new body where none is left and the Undead made a living creature again are the story's.
  'true-resurrection': raisingDead(true),
  // 4d8 + 15 Hit Points at once, and for an hour 1 more at the start of each of the creature's turns (`startOfTurnEffects`): between
  // fights that is 10 a minute by the game's clock (`timePasses`). A minute's casting, so never in a fight.
  regenerate: {
    time: 'minutes',
    target: { type: 'creatures', count: 1, who: 'any', range: 'touch' },
    outside: (target) => !target.effects.some((state) => state.id === 'regenerate'),
    cast(c) {
      const target = c.targets[0]!;
      healing(c, target, '4d8', 15);
      addEffect(c.ctx, target, { id: 'regenerate', sourceId: c.caster.id });
    },
  },
  heal: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    outside: (target) => hurt(target) || suffering(HEAL_ENDS)(target),
    cast(c) {
      const target = c.targets[0]!;
      heal(c.ctx, target, 70 + 10 * c.up + disciple(c), { source: c.spell.name, sourceId: c.caster.id });
      removeConditions(c.ctx, target, (s) => HEAL_ENDS.includes(s.id));
      unbefuddle(c.ctx, target);
    },
  },
  // 700 Hit Points among the creatures named, to whoever is hurt worst first, and the same three conditions end on each of them.
  'mass-heal': {
    time: 'action',
    target: { type: 'creatures', count: 12, who: 'any', range: 60 },
    outside: (target) => hurt(target) || suffering(HEAL_ENDS)(target),
    cast(c) {
      mendWorst(c.ctx, c.caster, c.targets, MASS_HEAL, c.spell.name);
      for (const target of c.targets) removeConditions(c.ctx, target, (s) => HEAL_ENDS.includes(s.id));
    },
  },
  // Every Hit Point back and five conditions ended; a creature that lies Prone stands up with its Reaction, when it has one to
  // take. A Bard with Words of Creation names a second creature within 10 feet of the first (`spoken`).
  'power-word-heal': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    outside: (target) => hurt(target) || suffering(WORD_ENDS)(target),
    cast(c) {
      for (const target of spoken(c)) {
        heal(c.ctx, target, target.hpMax - target.hp, { source: c.spell.name, sourceId: c.caster.id });
        removeConditions(c.ctx, target, (s) => WORD_ENDS.includes(s.id));
        if (has(target, 'prone') && canReactNow(target)) {
          target.reactionUsed = true;
          removeConditions(c.ctx, target, (s) => s.id === 'prone');
        }
      }
    },
  },
};
