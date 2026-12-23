/** Spells that call something to fight beside the caster. */
import type { DamageType } from '../../content.ts';
import { addCondition, addEffect, bestType, forOneMinute, hostile, isSorcery, rollAttack, rollSave, shove, untilStartOfNextTurn } from '../core.ts';
import { areaDamage, concentrate, damage, dice, emanation, hazard, held, keepRunning, saveForDamage, spiritualWeaponAttack, transmuted } from './helpers.ts';
import type { SpellMechanics } from './types.ts';

export const SUMMON_SPELLS: Readonly<Record<string, SpellMechanics>> = {
  'spiritual-weapon': {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'any', range: 60, unseen: true },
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

  'conjure-minor-elementals': {
    time: 'action',
    target: { type: 'self' },
    cast(c) {
      concentrate(c);
      addEffect(c.ctx, c.caster, { id: 'minor-elementals', sourceId: c.caster.id, concentrationOf: c.caster.id, value: 2 + c.up });
    },
  },
  'conjure-woodland-beings': emanation('woodland-beings', 5),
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
};
