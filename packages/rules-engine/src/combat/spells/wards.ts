/** Spells that help and protect: bonuses to rolls, Armor Class and Speed, Temporary Hit Points, and what hides a creature. */
import { SKILLS, type Ability } from '../../abilities.ts';
import { SIZES, type DamageType } from '../../content.ts';
import { DISPELLED_TYPES, addCondition, addEffect, all, breakConcentration, breatheWater, dismiss, effect, hostile, rollSave, sizeRank, effectiveSpeed, forOneMinute, grantTempHp, hasInvocation, heal, removeConditions, removeEffects, rollDamage, takeForm, type SpellAura } from '../core.ts';
import { clearEngagements, settle } from '../space.ts';
import { RuleError, currentId, type Combatant, type ConditionState, type EffectId, type Encounter } from '../types.ts';
import { anyone, concentrate, held, keepRunning, shine, wall } from './helpers.ts';
import type { CastContext, SpellMechanics } from './types.ts';

const without =
  (id: EffectId) =>
  (target: Combatant): boolean =>
    !target.effects.some((effect) => effect.id === id);

/** Charmed or Frightened by a creature of the types Dispel Evil and Good works against. */
const enthralled = (enc: Encounter, state: ConditionState): boolean =>
  (state.id === 'charmed' || state.id === 'frightened') && DISPELLED_TYPES.includes(enc.combatants[state.sourceId ?? '']?.creatureType ?? '');

const ENERGY_TYPES: readonly DamageType[] = ['acid', 'cold', 'fire', 'lightning', 'thunder'];
/** The damage types the Resistance cantrip can be cast against. */
const RESISTANCE_TYPES: readonly DamageType[] = ['acid', 'bludgeoning', 'cold', 'fire', 'lightning', 'necrotic', 'piercing', 'poison', 'radiant', 'slashing', 'thunder'];
/** The abilities Enhance Ability can be cast for. */
const ENHANCED: readonly Ability[] = ['str', 'dex', 'int', 'wis', 'cha'];

const currentOf = (c: CastContext): string | undefined => (c.ctx.enc.mode === 'combat' ? currentId(c.ctx.enc) : undefined);

/** Gaseous Form: the Fly Speed of the mist, in feet. */
const MIST_SPEED = 10;

/** An aura the caster carries for as long as it concentrates: what it does is where the rules ask who stands in it (`inSpellAura`, `keptOut`). */
const aura = (id: SpellAura | 'antilife-shell' | 'antimagic-field'): SpellMechanics => ({
  time: 'action',
  target: { type: 'self' },
  cast(c) {
    concentrate(c);
    addEffect(c.ctx, c.caster, { id, sourceId: c.caster.id, concentrationOf: c.caster.id, dc: c.dc });
  },
});

export const WARD_SPELLS: Readonly<Record<string, SpellMechanics>> = {
  // 1d4 on ability checks with one skill. What the effect does is in `TEST_DICE`.
  guidance: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch' },
    choices: SKILLS,
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.targets[0]!, { id: 'guidance', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster), choice: c.choice ?? 'athletics' });
    },
  },
  // A d4 off every attack roll made against the caster. The die is rolled with the attack (`rollAttack`).
  'blade-ward': {
    time: 'action',
    target: { type: 'self' },
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.caster, { id: 'blade-ward', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster) });
    },
  },
  // 1d4 off damage of one type, once a turn. What the effect does is in `EFFECT_BONUSES`, as for the three below.
  resistance: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch' },
    choices: RESISTANCE_TYPES,
    cast(c) {
      concentrate(c);
      const damageType = RESISTANCE_TYPES.find((entry) => entry === c.choice) ?? 'slashing';
      addEffect(c.ctx, c.targets[0]!, { id: 'resistance', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster), damageType });
    },
  },
  'enhance-ability': {
    time: 'action',
    target: { type: 'creatures', count: 1, perSlot: 1, who: 'ally', range: 'touch' },
    choices: ENHANCED,
    cast(c) {
      concentrate(c);
      // One ability for everyone the casting touches.
      for (const target of c.targets) addEffect(c.ctx, target, { id: 'enhance-ability', sourceId: c.caster.id, concentrationOf: c.caster.id, choice: c.choice ?? 'str' });
    },
  },
  'protection-from-poison': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch' },
    cast(c) {
      const target = c.targets[0]!;
      removeConditions(c.ctx, target, (state) => state.id === 'poisoned');
      addEffect(c.ctx, target, { id: 'poison-ward', sourceId: c.caster.id });
    },
  },
  // Attack rolls and damaging spells aimed at the warded creature have to get past a Wisdom save (`turnedAway`, `mayHarm`).
  sanctuary: {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'ally', range: 30 },
    cast(c) {
      addEffect(c.ctx, c.targets[0]!, { id: 'sanctuary', sourceId: c.caster.id, dc: c.dc, until: forOneMinute(c.caster) });
    },
  },
  'feather-fall': {
    // Cast as a Reaction by the engine when the caster or a friend within 60 feet falls (`REACTION_SPELLS` in core.ts).
    time: 'reaction',
    target: { type: 'creatures', count: 5, who: 'ally', range: 60 },
    cast: () => undefined,
  },
  // A day without fear or poison, and 2d10 Hit Points on top of the maximum (`EFFECT_BONUSES`). The bowl is its price.
  'heroes-feast': {
    time: 'minutes',
    target: { type: 'creatures', count: 12, who: 'any', range: 30 },
    outside: without('heroes-feast'),
    cast(c) {
      for (const target of c.targets) {
        if (effect(target, 'heroes-feast')) continue;
        removeConditions(c.ctx, target, (state) => state.id === 'frightened' || state.id === 'poisoned');
        const bonus = rollDamage(c.ctx, { dice: '2d10', type: 'radiant', label: c.spell.name }).total;
        target.hpMax += bonus;
        addEffect(c.ctx, target, { id: 'heroes-feast', sourceId: c.caster.id, value: bonus });
        heal(c.ctx, target, bonus, { source: c.spell.name, sourceId: c.caster.id });
      }
    },
  },
  // A leap of 30 feet, with a run-up or without (`jumpFeet`).
  jump: {
    time: 'bonus',
    target: { type: 'creatures', count: 1, perSlot: 1, who: 'ally', range: 'touch' },
    cast(c) {
      for (const target of c.targets) addEffect(c.ctx, target, { id: 'jump', sourceId: c.caster.id, until: forOneMinute(c.caster) });
    },
  },
  // A size larger or smaller for a minute: Strength checks and saves (`EFFECT_BONUSES`) and 1d4 on weapon damage (`weaponAttack`) follow.
  'enlarge-reduce': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 30 },
    choices: ['enlarge', 'reduce'],
    cast(c) {
      concentrate(c);
      const target = c.targets[0]!;
      const unwilling = hostile(c.caster, target);
      // Left to the caster's sense: a friend grows, an enemy shrinks.
      const shrinks = c.choice ? c.choice === 'reduce' : unwilling;
      if (unwilling && rollSave(c.ctx, target, 'con', c.dc, { source: c.spell.index })) return;
      // The spell that was on the creature gives way, and with it the size that spell gave.
      removeEffects(c.ctx, target, (state) => state.id === 'enlarged' || state.id === 'reduced');
      const size = SIZES[sizeRank(target.size) + (shrinks ? -1 : 1)];
      // Nothing is smaller than Tiny or larger than Gargantuan.
      if (!size) return;
      addEffect(c.ctx, target, { id: shrinks ? 'reduced' : 'enlarged', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster), choice: target.size });
      target.size = size;
      settle(c.ctx.enc, target);
    },
  },
  // +1 to Armor Class and saving throws and Resistance to all damage for the one warded, whose wounds its warden shares (`applyDamage`).
  'warding-bond': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch', other: true },
    cast(c) {
      const target = c.targets[0]!;
      // Cast again on either of the two, the bond that was there ends.
      for (const other of all(c.ctx.enc)) {
        removeEffects(c.ctx, other, (state) => state.id === 'warding-bond' && [other.id, state.sourceId].some((id) => id === target.id || id === c.caster.id));
      }
      addEffect(c.ctx, target, { id: 'warding-bond', sourceId: c.caster.id });
    },
  },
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
  'shield-of-faith': {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.targets[0]!, { id: 'shield-of-faith', sourceId: c.caster.id, ...held(c) });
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
  // 120 Temporary Hit Points for up to six creatures, shared out evenly among those named.
  'power-word-fortify': {
    time: 'action',
    target: { type: 'creatures', count: 6, who: 'ally', range: 60 },
    outside: anyone,
    cast(c) {
      for (const target of c.targets) grantTempHp(c.ctx, target, Math.floor(120 / c.targets.length), c.spell.name);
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
  // 1d4 Radiant on the weapon hits of the caster and of its allies within 30 feet of it (`spellsOnStrike`).
  'crusaders-mantle': {
    time: 'action',
    target: { type: 'self' },
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.caster, { id: 'crusaders-mantle', sourceId: c.caster.id, ...held(c) });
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
  // The Disadvantage of those creatures' attacks is in `rollAttack`. The repeated action touches a creature and ends the spell:
  // Dismissal sends an enemy of those types away for good unless it makes a Charisma save, Break Enchantment frees anyone else
  // of what such creatures charmed or frightened it with.
  'dispel-evil-and-good': {
    time: 'action',
    target: { type: 'self' },
    again: 'dispel-evil-and-good',
    againTarget: { type: 'creatures', count: 1, who: 'any', range: 'touch' },
    againFits: (target, caster, enc) =>
      hostile(caster, target) ? DISPELLED_TYPES.includes(target.creatureType) : target.conditions.some((state) => enthralled(enc, state)),
    cast(c) {
      if (!c.again) return keepRunning(c, 'dispel-evil-and-good');
      const target = c.targets[0]!;
      if (!hostile(c.caster, target)) removeConditions(c.ctx, target, (state) => enthralled(c.ctx.enc, state));
      else if (!rollSave(c.ctx, target, 'cha', c.dc, { source: c.spell.index })) dismiss(c.ctx, target);
      breakConcentration(c.ctx, c.caster);
    },
  },
  longstrider: {
    time: 'action',
    target: { type: 'creatures', count: 1, perSlot: 1, who: 'ally', range: 'touch' },
    cast(c) {
      for (const target of c.targets) addEffect(c.ctx, target, { id: 'longstrider', sourceId: c.caster.id });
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
  // A bonus to the attack rolls of a weapon and dice of one damage type on its hits: +1 and 1d4, +2 and 2d4 with a slot of level 5 or 6, +3 and 3d4 above.
  // Whose weapon it is stands for the weapon; that the weapon has no magic of its own is not asked.
  'elemental-weapon': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch' },
    choices: ENERGY_TYPES,
    cast(c) {
      concentrate(c);
      const value = c.castLevel >= 7 ? 3 : c.castLevel >= 5 ? 2 : 1;
      addEffect(c.ctx, c.targets[0]!, { id: 'elemental-weapon', sourceId: c.caster.id, concentrationOf: c.caster.id, value, damageType: (c.choice as DamageType | undefined) ?? 'fire' });
    },
  },
  barkskin: {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch' },
    cast(c) {
      addEffect(c.ctx, c.targets[0]!, { id: 'barkskin', sourceId: c.caster.id });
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
  // Eight hours of Darkvision, 150 feet far (`sight.ts` reads the effect).
  darkvision: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch' },
    fits: without('darkvision'),
    outside: without('darkvision'),
    cast(c) {
      addEffect(c.ctx, c.targets[0]!, { id: 'darkvision', sourceId: c.caster.id });
    },
  },
  // A day of breathing under water for up to ten: whoever was out of breath has it back.
  'water-breathing': {
    time: 'action',
    target: { type: 'creatures', count: 10, who: 'ally', range: 30 },
    outside: anyone,
    cast(c) {
      for (const target of c.targets) breatheWater(c.ctx, target, c.caster);
    },
  },
  // An hour of seeing whoever a spell made Invisible.
  'see-invisibility': {
    time: 'action',
    target: { type: 'self' },
    cast(c) {
      addEffect(c.ctx, c.caster, { id: 'see-invisibility', sourceId: c.caster.id });
    },
  },
  // An hour of Truesight, 120 feet far.
  'true-seeing': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch' },
    fits: without('true-seeing'),
    cast(c) {
      addEffect(c.ctx, c.targets[0]!, { id: 'true-seeing', sourceId: c.caster.id });
    },
  },
  // +10 to the Dexterity (Stealth) checks of the caster and of its friends within 30 feet of it (`veiledSteps`).
  'pass-without-trace': {
    time: 'action',
    target: { type: 'self' },
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.caster, { id: 'pass-without-trace', sourceId: c.caster.id, concentrationOf: c.caster.id });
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
  // A day of Immunity to Psychic damage and to the Charmed condition (`EFFECT_BONUSES`).
  'mind-blank': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch' },
    outside: without('mind-blank'),
    cast: (c) => addEffect(c.ctx, c.targets[0]!, { id: 'mind-blank', sourceId: c.caster.id }),
  },
  // Eight hours of Advantage on every D20 Test and of Disadvantage on the attack rolls against the creature (`EFFECT_BONUSES`). A
  // minute's casting, so never in a fight; casting it again ends the one before.
  foresight: {
    time: 'minutes',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch' },
    outside: without('foresight'),
    cast(c) {
      for (const other of all(c.ctx.enc)) removeEffects(c.ctx, other, (state) => state.id === 'foresight' && state.sourceId === c.caster.id);
      addEffect(c.ctx, c.targets[0]!, { id: 'foresight', sourceId: c.caster.id });
    },
  },
  // No spell is cast within 10 feet of the caster, its own included, and none reaches anyone there (`antimagic`).
  'antimagic-field': aura('antimagic-field'),
  // Advantage on every save for the caster's side within 30 feet, Disadvantage on attacks against them, and a blinding light for the Fiend or Undead that strikes one (`rollSave`, `attackModes`, `rollAttack`).
  'holy-aura': aura('holy-aura'),
  'aura-of-life': aura('aura-of-life'),
  // Resistance to Poison damage and Advantage on saves against seven conditions, for the caster and its allies within 30 feet (`inSpellAura`).
  'aura-of-purity': aura('aura-of-purity'),
  // Advantage on saves against spells and other magic, and no damage where such a save would halve it (`circled`).
  'circle-of-power': aura('circle-of-power'),
  // Light around the caster, Resistance to Radiant damage (`EFFECT_BONUSES`), 2d6 Radiant on its melee hits and a Reaction that blinds (`applyDamage`).
  'fount-of-moonlight': {
    time: 'action',
    target: { type: 'self' },
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.caster, { id: 'fount-of-moonlight', sourceId: c.caster.id, concentrationOf: c.caster.id, dc: c.dc });
      shine(c, { bright: 20, dim: 20 }, c.caster);
    },
  },
  // Nothing that lives comes within 10 feet of the caster, unless it is there already (`keptOut`, `dreaded`); the caster that walks the shell over such a creature ends the spell (`walk`).
  'antilife-shell': aura('antilife-shell'),
  'expeditious-retreat': {
    time: 'bonus',
    target: { type: 'self' },
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.caster, { id: 'expeditious-retreat', sourceId: c.caster.id, concentrationOf: c.caster.id });
      c.caster.turn.movement += effectiveSpeed(c.caster);
    },
  },
  'mirror-image': {
    time: 'action',
    target: { type: 'self' },
    cast(c) {
      addEffect(c.ctx, c.caster, { id: 'mirror-image', sourceId: c.caster.id, until: forOneMinute(c.caster), value: 3 });
    },
  },
  // A globe that stays where it was cast: spells of level 5 or lower from outside it do nothing to whoever stands in it (`shielded`).
  'globe-of-invulnerability': {
    time: 'action',
    target: { type: 'area', max: 4, range: 'self', shape: { kind: 'emanation', feet: 10 }, spares: true },
    cast(c) {
      concentrate(c);
      wall(c, 'globe');
    },
  },
  blink: {
    time: 'action',
    target: { type: 'self' },
    // The d6 is rolled as each of the caster's turns ends (`endOfTurn`).
    cast: (c) => addEffect(c.ctx, c.caster, { id: 'blink', sourceId: c.caster.id, until: forOneMinute(c.caster) }),
  },
  'gaseous-form': {
    time: 'action',
    target: { type: 'creatures', count: 1, perSlot: 1, who: 'ally', range: 'touch' },
    fits: (target) => target.hp > 0,
    cast(c) {
      concentrate(c);
      for (const target of c.targets) {
        // A cloud of mist: it flies 10 feet a turn and strikes at nothing; its numbers are the creature's own.
        const { str, dex, con } = target.abilities;
        const mist = { index: c.spell.index, name: c.spell.name, size: target.size, armorClass: target.ac, speed: MIST_SPEED, flies: true, abilities: { str, dex, con }, saves: { ...target.saveBonuses }, skills: { ...target.skillBonuses }, attacks: [] };
        takeForm(c.ctx, target, mist, { spell: 'gaseous-form', state: { sourceId: c.caster.id, ...held(c) } });
        if (currentOf(c) === target.id) target.turn.movement = Math.min(target.turn.movement, MIST_SPEED);
      }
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

  'armor-of-agathys': {
    time: 'bonus',
    target: { type: 'self' },
    cast(c) {
      // Frost that is Temporary Hit Points and bites back in melee while they last (`rollAttack`).
      const frost = 5 * c.castLevel;
      grantTempHp(c.ctx, c.caster, frost, c.spell.name);
      addEffect(c.ctx, c.caster, { id: 'armor-of-agathys', sourceId: c.caster.id, value: frost });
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

};
