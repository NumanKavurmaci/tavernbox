/** Spells that call something to fight beside the caster. */
import { hasSubclass } from '../../class-parts.ts';
import type { DamageType } from '../../content.ts';
import { addCondition, addEffect, bestType, forOneMinute, hasFeature, hostile, isSorcery, present, removeEffects, rollAttack, rollSave, shove, untilStartOfNextTurn, levelAs } from '../core.ts';
import { squareOf } from '../areas.ts';
import { canLandOn, landingNear, squaresNear, squaresOf, standingOn } from '../space.ts';
import { FAMILIAR_FORMS, STEED_SPELL, callRoom, keep, raise, raisedBy, renew, summon, type Joining } from '../summons.ts';
import { RuleError, type Combatant } from '../types.ts';
import { healing } from './healing.ts';
import { areaDamage, concentrate, damage, dice, emanation, hazard, held, keepRunning, saveForDamage, shine, spiritualWeaponAttack, standing, steerable, transmuted } from './helpers.ts';
import { DRACONIC_TYPES, spirit, spiritForms } from './spirits.ts';
import type { CastContext, SpellMechanics } from './types.ts';

/** How far away a Summon spell can set its creature down. */
const CALL_FEET = 90;
/** How far from its caster the watchdog of Faithful Hound appears, and how far it moves at a time. */
const HOUND_FEET = 30;

/**
 * Calls what the spell's stat block describes, in the form its caster chose
 * (the first one when none was named): up to `count` creatures, as many as the
 * table lets its caster keep, on the free squares nearest to the one the
 * command aimed at, held by the spell and its caster's Concentration unless
 * something else is said to hold them (`stays`).
 */
function call(c: CastContext, feet: number, count = 1, stays?: NonNullable<Joining['held']>): Combatant[] {
  const held = stays ?? { origin: { spell: c.spell.index, level: c.castLevel }, ...(c.unbound ? {} : { concentrationOf: c.caster.id }) };
  const forms = spiritForms(c.spell.index) ?? [];
  const form = forms.find((entry) => entry === c.choice) ?? forms[0] ?? '';
  const def = spirit(c.spell.index, form, c.castLevel, { attack: c.attackBonus, dc: c.dc, proficiency: c.caster.proficiencyBonus });
  if (!def) throw new Error(`The spell "${c.spell.index}" calls nothing`);
  const near = c.ctx.enc.board && c.at ? squareOf(c.at) : undefined;
  if (near && !canLandOn(c.ctx.enc, c.caster, near, standing(c.caster, feet))) {
    throw new RuleError('out-of-range', `${c.caster.name} calls the ${def.name} to a free square within ${feet} feet that it can see`);
  }
  const room = Math.min(count, callRoom(c.ctx.enc, c.caster));
  if (room < 1) throw new RuleError('too-many', `${c.caster.name} already keeps as many creatures as this table allows one character`);
  if (held.concentrationOf) concentrate(c);
  return Array.from({ length: room }, (_, at) => summon(c.ctx, c.caster, def, { ...(near ? { near } : {}), ...(count > 1 ? { name: `${def.name} ${at + 1}` } : {}), held }));
}

/** A Summon spell: one spirit in the form its caster chooses, for as long as the caster concentrates. */
const calling = (spell: string, also?: (c: CastContext) => void): SpellMechanics => {
  const forms = spiritForms(spell)!;
  return {
    time: 'action',
    target: { type: 'self' },
    calls: CALL_FEET,
    ...(forms.length > 1 ? { choices: forms } : {}),
    cast(c) {
      // Create Thrall: a Great Old One Warlock's Aberration needs no Concentration, and has Temporary Hit Points: the Warlock's level + its Charisma modifier.
      const thrall = spell === 'summon-aberration' && hasFeature(c.caster, 'create-thrall');
      for (const called of call(c, CALL_FEET, 1, thrall ? { origin: { spell, level: c.castLevel } } : undefined)) {
        // Phantasmal Creatures: an illusion that cost no spell slot has half the Hit Points.
        if (!c.usedSlot && c.caster.sheet !== undefined && hasSubclass(c.caster.sheet, 'illusionist') && (spell === 'summon-beast' || spell === 'summon-fey')) called.hpMax = called.hp = Math.max(1, Math.floor(called.hpMax / 2));
        if (thrall) called.tempHp = levelAs(c.caster, 'warlock') + Math.max(0, c.abilityModifier);
      }
      also?.(c);
    },
  };
};

/** The choice that casts a raising spell again to keep control of its undead, in place of raising new ones. */
const RENEW = 'renew';

/**
 * A spell that raises the dead to serve its caster: a minute's casting, so
 * never in a fight. `raised` says how many corpses a slot of each level makes
 * into which monster, `kept` over how many the spell cast again holds control.
 * The undead are in the caster's record and in its fights from then on, until
 * its next Long Rest; the same spell cast again before that (the choice
 * "renew") keeps them for the day after. Where the corpses come from is the
 * story's to say.
 */
function raising(raised: (level: number) => Record<string, number>, kept: (level: number) => number): SpellMechanics {
  const forms = Object.keys(raised(9));
  /** The highest spell level the caster has a slot for, or casts by a Mystic Arcanum. */
  const top = (caster: Combatant): number => Math.max(caster.slots?.length ?? 0, ...(caster.sheet?.spells ?? []).map((spell) => spell.level));
  return {
    time: 'minutes',
    target: { type: 'self' },
    // What the caster's highest slot can raise, and "renew" while it keeps undead of this spell.
    choices: (caster) => [...Object.keys(raised(top(caster))), ...(raisedBy(caster, forms).length > 0 ? [RENEW] : [])],
    outside: () => true,
    cast(c) {
      if (c.choice === RENEW) {
        if (renew(c.caster, forms, kept(c.castLevel)) === 0) throw new RuleError('nothing-to-renew', `${c.caster.name} keeps no undead of ${c.spell.name} that the spell has not been cast again for`);
        return;
      }
      const form = forms.find((entry) => entry === c.choice) ?? forms[0]!;
      const count = raised(c.castLevel)[form] ?? 0;
      if (count < 1) throw new RuleError('invalid-choice', `${c.spell.name} takes a higher spell slot to raise that`);
      if (raise(c.ctx, c.caster, form, count) < 1) throw new RuleError('too-many', `${c.caster.name} already keeps as many creatures as this table allows one character`);
    },
  };
}

export const SUMMON_SPELLS: Readonly<Record<string, SpellMechanics>> = {
  // One Skeleton or Zombie from a level 3 slot and two more for each level above; cast again, the spell holds four and two more for each level.
  'animate-dead': raising(
    (level): Record<string, number> => (level < 3 ? {} : { skeleton: 1 + 2 * (level - 3), zombie: 1 + 2 * (level - 3) }),
    (level) => 4 + 2 * (level - 3),
  ),
  // Three Ghouls from a level 6 slot, four from level 7; from level 8 five Ghouls or two Ghasts or Wights; from level 9 six, three, or two Mummies.
  'create-undead': raising(
    (level): Record<string, number> => (level < 6 ? {} : { ghoul: level - 3, ...(level >= 8 ? { ghast: level - 6, wight: level - 6 } : {}), ...(level >= 9 ? { mummy: 2 } : {}) }),
    () => 3,
  ),
  'summon-beast': calling('summon-beast'),
  'summon-fey': calling('summon-fey'),
  'summon-undead': calling('summon-undead'),
  'summon-aberration': calling('summon-aberration'),
  'summon-construct': calling('summon-construct'),
  'summon-elemental': calling('summon-elemental'),
  'summon-celestial': calling('summon-celestial'),
  // Shared Resistances: the caster resists the damage type chosen for the dragon's breath for as long as the spell lasts.
  'summon-dragon': calling('summon-dragon', (c) => {
    const type = DRACONIC_TYPES.find((entry) => entry === c.choice) ?? DRACONIC_TYPES[0];
    addEffect(c.ctx, c.caster, { id: 'energy-protection', sourceId: c.caster.id, ...held(c), damageType: type });
  }),
  'summon-fiend': calling('summon-fiend'),
  'giant-insect': calling('giant-insect'),
  // One object for each point of the spellcasting modifier, each of them Medium or smaller: nothing on the map is an object to pick.
  'animate-objects': {
    time: 'action',
    target: { type: 'self' },
    calls: 120,
    cast: (c) => void call(c, 120, Math.max(1, c.abilityModifier)),
  },
  // The steed stays with its caster from fight to fight (`Character.companions`), until it drops to 0 Hit Points or its
  // caster dies; casting the spell again calls a new one in its place. Outside a fight only the record changes.
  [STEED_SPELL]: {
    time: 'action',
    target: { type: 'self' },
    calls: HOUND_FEET,
    choices: spiritForms(STEED_SPELL)!,
    outside: () => true,
    cast(c) {
      const form = spiritForms(STEED_SPELL)!.find((entry) => entry === c.choice) ?? spiritForms(STEED_SPELL)![0]!;
      const [body] = c.ctx.enc.mode === 'combat' ? call(c, HOUND_FEET, 1, {}) : [];
      keep(c.ctx, c.caster, { kind: 'steed', form, level: c.castLevel }, body);
    },
  },
  // An hour's casting, so never in a fight: the familiar is in its caster's record, and in the fights that follow.
  // Cast by one who has a familiar, the spell gives that one a new form.
  'find-familiar': {
    time: 'minutes',
    target: { type: 'self' },
    choices: FAMILIAR_FORMS,
    outside: () => true,
    cast(c) {
      keep(c.ctx, c.caster, { kind: 'familiar', form: FAMILIAR_FORMS.find((entry) => entry === c.choice) ?? FAMILIAR_FORMS[0] });
    },
  },
  // An unseen watchdog on a square of its own, for the whole fight: at the start of each of its caster's turns it bites
  // an enemy next to it (`houndBites`). The repeated action moves it; with no square named it takes the nearest one.
  'faithful-hound': {
    time: 'action',
    target: { type: 'self' },
    calls: HOUND_FEET,
    again: 'faithful-hound',
    later: true,
    cast(c) {
      const leap = standing(c.caster, HOUND_FEET, 'faithful-hound');
      const at = c.at ? squareOf(c.at) : landingNear(c.ctx.enc, c.caster, leap);
      if (!at || !canLandOn(c.ctx.enc, c.caster, at, leap)) {
        throw new RuleError('out-of-range', `The hound appears on a free square within ${HOUND_FEET} feet that ${c.caster.name} sees, and moves up to ${HOUND_FEET} feet at a time`);
      }
      removeEffects(c.ctx, c.caster, (state) => state.id === 'faithful-hound');
      addEffect(c.ctx, c.caster, { id: 'faithful-hound', sourceId: c.caster.id, dc: c.dc, at });
    },
  },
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
    // On a later turn the pack moves along when its caster does.
    again: 'conjure-animals',
    againTime: 'free',
    againWhen: (caster) => (caster.turn.walked ?? 0) > 0,
    later: true,
    cast(c) {
      // A spectral pack fills the area: creatures there save or are savaged, now and whenever they end a turn in it.
      if (!c.again) concentrate(c);
      steerable(c, 'conjure-animals');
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
      // The spirit stays where it appeared, whoever got out of its way, and reaches for the next that comes near (`Hazard.snares`).
      const near = [...squaresOf(target), ...squaresNear(c.ctx.enc, squaresOf(target), 5)];
      if (!saveForDamage(c, target, 'dex', dice(3 + c.castLevel, 8), type, 'none') && !target.dead) {
        addCondition(c.ctx, target, {
          id: 'restrained',
          source: c.spell.index,
          sourceId: c.caster.id,
          concentrationOf: c.caster.id,
          until: forOneMinute(c.caster),
          save: { ability: 'dex', dc: c.dc },
          damage: { dice: '4d8', type },
        });
      }
      hazard({ ...c, area: near, spares: true }, 'dex', dice(3 + c.castLevel, 8), type, 'enemies', true, { causes: 'restrained', atStart: true, snares: { dice: '4d8' } });
    },
  },
  // A pillar of light on a 10-foot radius, where it was set down: when it appears, and whenever a creature walks into it or ends its
  // turn there, it heals the caster's friends (4d12 + the spellcasting modifier) and sears its enemies (6d12 Radiant damage, half on a
  // Dexterity save). A d12 more of each for each slot level above 7.
  'conjure-celestial': {
    time: 'action',
    target: { type: 'area', max: 6, range: 90, shape: { kind: 'sphere', feet: 10 }, spares: true },
    cast(c) {
      concentrate(c);
      const caught = c.area ? standingOn(c.ctx.enc, c.area).filter(present) : c.targets;
      for (const friend of caught) if (!hostile(c.caster, friend) && friend.hp < friend.hpMax) healing(c, friend, dice(4 + c.up, 12));
      areaDamage(c, caught.filter((target) => hostile(c.caster, target)), 'dex', dice(6 + c.up, 12), 'radiant', 'half');
      hazard(c, 'dex', dice(6 + c.up, 12), 'radiant', 'enemies', false, { mends: { dice: dice(4 + c.up, 12), modifier: c.abilityModifier } });
      shine(c, { bright: 10, dim: 0 });
    },
  },
  // A melee spell attack when the sword appears, and with a Bonus Action on each later turn: 4d12 + the spellcasting modifier of Force
  // damage. Where the sword hangs is not kept: it strikes whoever is within the spell's range of its caster.
  'arcane-sword': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 90, unseen: true },
    again: 'arcane-sword',
    againTime: 'bonus',
    later: true,
    cast(c) {
      const target = c.targets[0]!;
      if (!c.again) keepRunning(c, 'arcane-sword');
      const outcome = rollAttack(c.ctx, c.caster, target, { name: c.spell.name, melee: true, bonus: c.attackBonus, spell: true, afar: true, ...(isSorcery(c.caster, c.spell) ? { sorcery: true } : {}) });
      if (outcome.hit) damage(c, target, '4d12', 'force', { modifier: c.abilityModifier, critical: outcome.critical, attackRoll: true });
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
