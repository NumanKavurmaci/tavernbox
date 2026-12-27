/** Spells that harm: attacks, blasts, strikes that ride on a weapon, and the areas that go on burning. */
import { ABILITIES } from '../../abilities.ts';
import { DAMAGE_TYPES, SIZES, type AreaShape, type DamageType } from '../../content.ts';
import { GUARDIAN_DAMAGE, POTENT_CANTRIP, PRISMATIC_COLORS, PRISMATIC_RAYS, evades, forTenMinutes, rollDamage, type Ctx, addCondition, addEffect, all, applyDamage, bestType, breakConcentration, clearHazards, draw, effectiveSpeed, flee, forOneMinute, hasFeature, heal, hitRiders, hostile, isActive, isIncapacitated, isSorcery, kill, present, removeConditions, removeEffects, rollAttack, rollSave, shove, sizeRank, untilEndOfNextTurn, untilStartOfNextTurn, type AttackOutcome } from '../core.ts';
import { squareOf } from '../areas.ts';
import { distanceFeet, engagePair, neighbours, sameSquare, squaresNear, squaresOf, within } from '../space.ts';
import { raise } from '../summons.ts';
import { RuleError, type Combatant, type Hazard } from '../types.ts';
import { areaDamage, banish, beamCount, bind, bound, concentrate, damage, damageAfterSave, damageBonus, dice, emanation, empower, hazard, keepRunning, payPoint, potent, saveForDamage, shine, spellRange, touch, transmuted, wall } from './helpers.ts';
import type { CastContext, SpellMechanics } from './types.ts';

/** Cantrip damage grows at character levels 5, 11 and 17. */
function cantripDice(caster: Combatant, sides: number): string {
  const count = caster.level >= 17 ? 4 : caster.level >= 11 ? 3 : caster.level >= 5 ? 2 : 1;
  return `${count}d${sides}`;
}

function spellAttack(c: CastContext, target: Combatant, how: { melee: true; afar?: true } | { melee: false; range: number }): AttackOutcome {
  // A melee spell attack is made from next to its target, unless the spell carries the caster there itself (`afar`).
  if (how.melee && !how.afar) touch(c, target);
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

/** A spell attack that deals damage on a hit. Potent Cantrip deals half on a miss. */
function attackForDamage(
  c: CastContext,
  target: Combatant,
  how: Parameters<typeof spellAttack>[2],
  dice: string,
  type: DamageType,
): AttackOutcome {
  const outcome = spellAttack(c, target, how);
  if (outcome.hit) {
    damage(c, target, dice, type, { critical: outcome.critical, attackRoll: true });
    // Repelling Blast pushes a Large or smaller creature away.
    if (present(target) && bound(c.caster, 'repelling-blast', c.spell.index) && SIZES.indexOf(target.size) <= SIZES.indexOf('large')) shove(c.ctx, target, c.caster, 10, 'Repelling Blast');
  } else if (potent(c)) damage(c, target, dice, type, { halved: true, boosts: [POTENT_CANTRIP] });
  return outcome;
}

/** Splits darts or rays over the named targets; the last target takes what is left over. */
function assign(targets: Combatant[], count: number): Combatant[] {
  return Array.from({ length: count }, (_, i) => targets[Math.min(i, targets.length - 1)]!);
}

/**
 * A smite: extra damage on a hit with a Melee weapon or an Unarmed Strike, of
 * `count` dice at the spell's own level and one more for each slot level
 * above, then what the spell does to the creature it hit.
 */
function smite(
  count: number | ((c: CastContext) => number),
  sides: number,
  type: DamageType,
  then: (c: CastContext, target: Combatant) => void = () => {},
): SpellMechanics {
  return {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'any', range: 5 },
    onHit: { melee: true, damage: (c) => ({ dice: dice((typeof count === 'number' ? count : count(c)) + c.up, sides), type }) },
    cast: (c) => then(c, c.targets[0]!),
  };
}

/** The Hit Points a creature must be down to for Banishing Smite to send it away. */
const BANISH_HP = 50;

const ORB_TYPES: readonly DamageType[] = ['acid', 'cold', 'fire', 'lightning', 'poison', 'thunder'];

const BURST_TYPES: readonly DamageType[] = ['acid', 'cold', 'fire', 'lightning', 'poison', 'psychic', 'thunder'];

const AFFINITY_TYPES: readonly DamageType[] = ['acid', 'cold', 'fire', 'lightning', 'poison'];

/** Creature types that plausibly wear or hold metal, for Heat Metal. */
const METAL_BEARERS: readonly string[] = ['humanoid', 'giant', 'fiend', 'celestial', 'construct', 'undead', 'fey'];

/** Prismatic Wall: the plane of light, or the globe 30 feet across whose shell it is; how near it blinds. */
const PRISMATIC_SHAPES = ['wall', 'globe'] as const;
const PRISMATIC_GLOBE: AreaShape = { kind: 'sphere', feet: 15 };
const PRISMATIC_GLARE = 20;

/**
 * What the indigo and the violet light do to a creature that failed its save
 * against them: Restrained and turning to stone, or Blinded and, on a failed
 * Wisdom save at the start of the caster's next turn, gone to another plane
 * (`startOfTurnEffects`).
 */
function prismaticCurse(ctx: Ctx, target: Combatant, color: 'indigo' | 'violet', from: { spell: string; caster: Combatant; dc: number }): void {
  const state = { source: from.spell, sourceId: from.caster.id };
  if (color === 'indigo') addCondition(ctx, target, { id: 'restrained', ...state, save: { ability: 'con', dc: from.dc }, becomes: 'petrified' });
  else {
    addCondition(ctx, target, { id: 'blinded', ...state, until: untilStartOfNextTurn(from.caster) });
    addEffect(ctx, target, { id: 'prismatic-spray', sourceId: from.caster.id, dc: from.dc });
  }
}

/**
 * A creature passes through a Prismatic Wall: each layer that still stands
 * asks for a Dexterity save of its own, from red to violet. The first five
 * deal 12d6 damage of their type, half on a success; the last two are the
 * indigo and the violet light of Prismatic Spray.
 */
export function prismaticLayers(ctx: Ctx, target: Combatant, wall: Hazard, caster: Combatant): void {
  for (let layer = wall.layers ?? 0; layer < PRISMATIC_COLORS.length && !target.dead && present(target); layer += 1) {
    const type = PRISMATIC_RAYS[layer];
    const saved = rollSave(ctx, target, 'dex', wall.dc, { source: wall.spell, ...(type ? {} : { against: [layer === 5 ? ('restrained' as const) : ('blinded' as const)] }) });
    if (!type) {
      if (!saved) prismaticCurse(ctx, target, layer === 5 ? 'indigo' : 'violet', { spell: wall.spell, caster, dc: wall.dc });
      continue;
    }
    const nimble = evades(target, 'dex');
    if (saved && nimble) continue;
    applyDamage(ctx, target, [rollDamage(ctx, { dice: '12d6', type, label: wall.name })], { source: wall.name, sourceId: caster.id, halved: saved || nimble });
  }
}

export const DAMAGE_SPELLS: Readonly<Record<string, SpellMechanics>> = {
  'fire-bolt': {
    time: 'action',
    ranged: true,
    target: { type: 'creatures', count: 1, who: 'any', range: 120, unseen: true },
    cast: (c) => void attackForDamage(c, c.targets[0]!, { melee: false, range: 120 }, cantripDice(c.caster, 10), 'fire'),
  },
  'ray-of-frost': {
    time: 'action',
    ranged: true,
    target: { type: 'creatures', count: 1, who: 'any', range: 60, unseen: true },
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
        addEffect(c.ctx, target, { id: 'no-opportunity', sourceId: c.caster.id, until: untilStartOfNextTurn(target) });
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
    ranged: true,
    target: { type: 'creatures', count: 1, who: 'any', range: 30, unseen: true },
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
  'mind-sliver': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    cast(c) {
      const target = c.targets[0]!;
      // The splinter stays in: the creature's next saving throw before the caster's next turn ends loses 1d4.
      if (!saveForDamage(c, target, 'int', cantripDice(c.caster, 6), 'psychic', 'none') && !target.dead) {
        addEffect(c.ctx, target, { id: 'mind-sliver', sourceId: c.caster.id, until: untilEndOfNextTurn(c.ctx, c.caster) });
      }
    },
  },
  'thorn-whip': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 30, unseen: true },
    cast(c) {
      const target = c.targets[0]!;
      // A melee spell attack from as far as the vine reaches; a Large or smaller creature it hits is dragged 10 feet closer.
      const outcome = attackForDamage(c, target, { melee: true, afar: true }, cantripDice(c.caster, 6), 'piercing');
      if (outcome.hit && !target.dead && sizeRank(target.size) <= sizeRank('large')) draw(c.ctx, target, c.caster, 10);
    },
  },
  thunderclap: {
    time: 'action',
    target: { type: 'area', max: 6, range: 'self', adjacent: true, shape: { kind: 'emanation', feet: 5 } },
    cast: (c) => void areaDamage(c, c.targets, 'con', cantripDice(c.caster, 6), 'thunder', 'none'),
  },
  'word-of-radiance': {
    time: 'action',
    target: { type: 'area', max: 6, range: 'self', adjacent: true, shape: { kind: 'emanation', feet: 5 }, choose: true },
    cast(c) {
      areaDamage(c, c.targets, 'con', cantripDice(c.caster, 6), 'radiant', 'none');
    },
  },
  'guiding-bolt': {
    time: 'action',
    ranged: true,
    target: { type: 'creatures', count: 1, who: 'any', range: 120, unseen: true },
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
  'ray-of-sickness': {
    time: 'action',
    ranged: true,
    target: { type: 'creatures', count: 1, who: 'any', range: 60, unseen: true },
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
    ranged: true,
    target: { type: 'creatures', count: 1, who: 'any', range: 90, unseen: true },
    choices: ORB_TYPES,
    cast(c) {
      const type = (DAMAGE_TYPES as readonly string[]).includes(c.choice ?? '') ? (c.choice as DamageType) : 'fire';
      // Two d8s of the same face: the orb leaps to another enemy within 30 feet of the one it hit, with a new attack and new damage,
      // as often as the slot has levels and never to the same creature twice.
      const struck = [c.targets[0]!];
      for (let leaps = c.castLevel; ; leaps -= 1) {
        const target = struck[struck.length - 1]!;
        const before = c.ctx.events.length;
        if (!attackForDamage(c, target, { melee: false, range: 90 }, dice(3 + c.up, 8), type).hit || leaps < 1) return;
        const hurt = c.ctx.events.slice(before).find((event) => event.type === 'damage' && event.targetId === target.id && event.source === c.spell.name);
        const rolls = hurt?.type === 'damage' ? (hurt.parts[0]?.rolls ?? []) : [];
        if (new Set(rolls).size === rolls.length) return;
        const next = all(c.ctx.enc)
          .filter((other) => hostile(c.caster, other) && isActive(other) && present(other) && !struck.includes(other) && within(c.ctx.enc, other, target, 30))
          .sort((a, b) => distanceFeet(c.ctx.enc, a, target) - distanceFeet(c.ctx.enc, b, target) || a.id.localeCompare(b.id))[0];
        if (!next) return;
        struck.push(next);
      }
    },
  },
  'arms-of-hadar': {
    time: 'action',
    target: { type: 'area', max: 4, range: 'self', shape: { kind: 'emanation', feet: 10 } },
    cast(c) {
      // Those who fail lose their Reactions until their next turn starts.
      for (const target of areaDamage(c, c.targets, 'str', dice(2 + c.up, 6), 'necrotic', 'half')) {
        if (!target.dead) addEffect(c.ctx, target, { id: 'no-reactions', sourceId: c.caster.id, until: untilStartOfNextTurn(target) });
      }
    },
  },
  'witch-bolt': {
    time: 'action',
    ranged: true,
    target: { type: 'creatures', count: 1, who: 'enemy', range: 60, unseen: true },
    again: 'witch-bolt',
    againTime: 'bonus',
    later: true,
    againFits: (target, caster) => target.id !== caster.id && target.effects.some((e) => e.id === 'witch-bolt' && e.sourceId === caster.id),
    cast(c) {
      const target = c.targets[0]!;
      // The arc holds whether or not the first attack hit: on later turns a Bonus Action deals 1d12 with no roll.
      if (c.again) return void damage(c, target, '1d12', 'lightning');
      keepRunning(c, 'witch-bolt');
      addEffect(c.ctx, target, { id: 'witch-bolt', sourceId: c.caster.id, concentrationOf: c.caster.id });
      attackForDamage(c, target, { melee: false, range: 60 }, dice(2 + c.up, 12), 'lightning');
    },
  },
  'ice-knife': {
    time: 'action',
    ranged: true,
    target: { type: 'creatures', count: 1, who: 'any', range: 60, unseen: true },
    cast(c) {
      const target = c.targets[0]!;
      const outcome = spellAttack(c, target, { melee: false, range: 60 });
      if (outcome.hit) damage(c, target, '1d10', 'piercing', { critical: outcome.critical, attackRoll: true });
      // The shard explodes whether it hit or not, catching the target and whoever stands next to it.
      const burst = [target, ...neighbours(c.ctx.enc, target)];
      areaDamage(c, burst, 'dex', dice(2 + c.up, 6), 'cold', 'none');
    },
  },
  // 2d8 Radiant, one more d8 for each slot level above 1 and against a Fiend or an Undead.
  'divine-smite': smite((c) => 2 + (['fiend', 'undead'].includes(c.targets[0]!.creatureType) ? 1 : 0), 8, 'radiant'),
  // The fire keeps burning at the start of the target's turns until it makes a Constitution save.
  'searing-smite': smite(1, 6, 'fire', (c, target) =>
    addEffect(c.ctx, target, { id: 'searing-smite', sourceId: c.caster.id, value: 1 + c.up, dc: c.dc, until: forOneMinute(c.caster) }),
  ),
  // A Strength save, or the thunder throws the creature 10 feet back and off its feet.
  'thunderous-smite': smite(2, 6, 'thunder', (c, target) => {
    if (rollSave(c.ctx, target, 'str', c.dc, { source: c.spell.index, against: ['prone'] })) return;
    shove(c.ctx, target, c.caster, 10);
    addCondition(c.ctx, target, { id: 'prone', source: c.spell.index, sourceId: c.caster.id });
  }),
  // A Wisdom save, or Frightened for a minute; the creature saves again at the end of each of its turns.
  'wrathful-smite': smite(1, 6, 'necrotic', (c, target) => {
    if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index, against: ['frightened'] })) return;
    addCondition(c.ctx, target, { id: 'frightened', source: c.spell.index, sourceId: c.caster.id, save: { ability: 'wis', dc: c.dc }, until: forOneMinute(c.caster) });
  }),
  // Blinded with no save at first: a Constitution save at the end of each of its turns ends it.
  'blinding-smite': smite(3, 8, 'radiant', (c, target) =>
    addCondition(c.ctx, target, { id: 'blinded', source: c.spell.index, sourceId: c.caster.id, save: { ability: 'con', dc: c.dc }, until: forOneMinute(c.caster) }),
  ),
  // A Wisdom save, or Stunned until the end of the caster's next turn.
  'staggering-smite': smite(4, 6, 'psychic', (c, target) => {
    if (rollSave(c.ctx, target, 'wis', c.dc, { source: c.spell.index, against: ['stunned'] })) return;
    addCondition(c.ctx, target, { id: 'stunned', source: c.spell.index, sourceId: c.caster.id, until: untilEndOfNextTurn(c.ctx, c.caster) });
  }),
  // A creature the blow leaves with 50 Hit Points or fewer makes a Charisma save or is gone while the caster concentrates.
  'banishing-smite': smite(5, 10, 'force', (c, target) => {
    concentrate(c);
    if (target.hp > BANISH_HP || rollSave(c.ctx, target, 'cha', c.dc, { source: c.spell.index })) return breakConcentration(c.ctx, c.caster);
    banish(c, target);
  }),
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
        // Breaking free is a Strength (Athletics) check with an action.
        escapeDc: c.dc,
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
  // The target glows: attack rolls against it have Advantage and it gains nothing from being Invisible.
  'shining-smite': smite(2, 6, 'radiant', (c, target) => {
    concentrate(c);
    addEffect(c.ctx, target, { id: 'shining-smite', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster) });
  }),
  // Thorns burst from the shot that hit: the creature and everyone next to it.
  'hail-of-thorns': {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'any', range: 5 },
    onHit: { melee: false, ranged: true, spreads: true },
    cast(c) {
      const target = c.targets[0]!;
      areaDamage(c, [target, ...neighbours(c.ctx.enc, target)], 'dex', dice(1 + c.up, 10), 'piercing', 'half');
    },
  },
  // The shot becomes lightning in place of the weapon's damage, and arcs to everyone within 10 feet of the creature it hit.
  'lightning-arrow': {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'any', range: 5 },
    onHit: { melee: false, ranged: true, replaces: true, spreads: true, damage: (c) => ({ dice: dice(4 + c.up, 8), type: 'lightning' }) },
    cast(c) {
      const target = c.targets[0]!;
      const near = all(c.ctx.enc).filter((other) => other.id !== target.id && present(other) && within(c.ctx.enc, other, target, 10));
      areaDamage(c, near, 'dex', dice(2 + c.up, 8), 'lightning', 'half');
    },
  },
  'scorching-ray': {
    time: 'action',
    ranged: true,
    target: { type: 'creatures', count: 3, perSlot: 1, who: 'any', range: 120, repeat: true, unseen: true },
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
  'acid-arrow': {
    time: 'action',
    ranged: true,
    target: { type: 'creatures', count: 1, who: 'any', range: 90, unseen: true },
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
  'spirit-guardians': emanation('spirit-guardians', 3),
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
  'ice-storm': {
    time: 'action',
    target: { type: 'area', max: 4, range: 300, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      areaDamage(c, c.targets, 'dex', [{ dice: dice(2 + c.up, 10), type: 'bludgeoning' }, { dice: '4d6', type: 'cold' }], 'cold', 'half');
    },
  },
  'vitriolic-sphere': {
    time: 'action',
    target: { type: 'area', max: 4, range: 150, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      for (const target of areaDamage(c, c.targets, 'dex', dice(10 + 2 * c.up, 4), 'acid', 'half')) {
        // Those who failed keep burning: 5d4 more at the end of their next turn.
        if (!target.dead) addEffect(c.ctx, target, { id: 'vitriolic-sphere', sourceId: c.caster.id, value: 5, until: untilEndOfNextTurn(c.ctx, target) });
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
  // Seven layers of light for 10 minutes, with no Concentration: a wall up to 90 feet long, or a globe 30 feet across of which the
  // shell is the wall. Nobody sees through it and no missile passes (`Barrier`, 'prismatic'). The caster's side walks through
  // unharmed; an enemy that does meets every layer that stands (`prismaticLayers`), and one that starts its turn within 20 feet of
  // the wall is Blinded for a minute on a failed Constitution save. It stands on no square a creature is on. The layers come down
  // in order, each by what it yields to (`wearWalls`); Dispel Magic does nothing but that to it.
  'prismatic-wall': {
    time: 'action',
    target: { type: 'area', max: 6, range: 60, shape: { kind: 'line', feet: 90 }, shapeOf: { globe: PRISMATIC_GLOBE }, spares: true },
    choices: PRISMATIC_SHAPES,
    cast(c) {
      const { enc } = c.ctx;
      const area = c.area ?? [];
      const inArea = (x: number, y: number): boolean => area.some((cell) => cell.x === x && cell.y === y);
      const shell = c.choice === 'globe' ? area.filter(({ x, y }) => !(inArea(x - 1, y) && inArea(x + 1, y) && inArea(x, y - 1) && inArea(x, y + 1))) : area;
      const taken = all(enc).filter(present).flatMap(squaresOf);
      const cells = shell.filter((cell) => !taken.some((own) => sameSquare(own, cell)));
      if (cells.length === 0) return;
      clearHazards(c.ctx, (entry) => entry.casterId === c.caster.id && entry.spell === c.spell.index);
      wall(c, 'prismatic', true, cells);
      shine({ ...c, at: c.at ?? cells[Math.floor(cells.length / 2)]! }, { bright: 100, dim: 100 });
      const laid = { spell: c.spell.index, castLevel: c.castLevel, name: c.spell.name, casterId: c.caster.id, dc: c.dc, who: 'enemies' as const };
      enc.hazards = [
        ...(enc.hazards ?? []),
        { ...laid, cells, save: 'dex', dice: '12d6', type: 'fire', layers: 0, until: forTenMinutes(c.caster) },
        { ...laid, cells: squaresNear(enc, cells, PRISMATIC_GLARE), save: 'con', dice: '', type: 'radiant', causes: 'blinded', atStart: true, until: forTenMinutes(c.caster) },
      ];
    },
  },

  // The ground cuts whoever crosses it: 2d4 Piercing for every 5 feet, and no save (`perStep`).
  'spike-growth': {
    time: 'action',
    target: { type: 'area', max: 4, range: 150, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      concentrate(c);
      hazard(c, 'dex', '2d4', 'piercing', 'all', false, { perStep: true, rough: true });
    },
  },
  // Tentacles hold and crush: 3d6 on a failed Strength save and Restrained, and the same save again for whoever ends a turn among them.
  'black-tentacles': {
    time: 'action',
    target: { type: 'area', max: 4, range: 90, shape: { kind: 'cube', feet: 20 } },
    cast(c) {
      concentrate(c);
      for (const target of areaDamage(c, c.targets, 'str', '3d6', 'bludgeoning', 'none')) if (!target.dead) bind(c, target);
      hazard(c, 'str', '3d6', 'bludgeoning', 'all', true, { causes: 'restrained', grinds: true, rough: true });
    },
  },
  // Cold of the void at the start of a turn in it, and acid on a failed Dexterity save at the end, in a Darkness no light gets into.
  'hunger-of-hadar': {
    time: 'action',
    target: { type: 'area', max: 4, range: 150, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      concentrate(c);
      hazard(c, 'dex', dice(2 + c.up, 6), 'acid', 'all', true, { endsOnly: true, chill: { dice: dice(2 + c.up, 6), type: transmuted(c, 'cold') }, rough: true, veil: 'darkness' });
    },
  },
  // A guardian that burns the enemies who come within 10 feet of it or start a turn there, until it has dealt 60 damage.
  'guardian-of-faith': {
    time: 'action',
    target: { type: 'area', max: 2, range: 30, shape: { kind: 'sphere', feet: 10 } },
    cast(c) {
      hazard(c, 'dex', '20', 'radiant', 'enemies', false, { atStart: true, budget: GUARDIAN_DAMAGE, who: 'enemies' });
    },
  },
  // The caster strikes up to five creatures within 30 feet and stands next to one of them afterwards.
  'steel-wind-strike': {
    time: 'action',
    target: { type: 'creatures', count: 5, who: 'any', range: 30 },
    cast(c) {
      const struck = [...new Set(c.targets)];
      for (const target of struck) {
        const outcome = spellAttack(c, target, { melee: true, afar: true });
        if (outcome.hit) damage(c, target, '6d10', 'force', { critical: outcome.critical, attackRoll: true });
      }
      const beside = struck.find((target) => present(target));
      if (beside) engagePair(c.ctx.enc, c.caster, beside);
    },
  },

  'conjure-barrage': {
    time: 'action',
    target: { type: 'area', max: 12, range: 'self', shape: { kind: 'cone', feet: 60 }, choose: true },
    cast: (c) => void areaDamage(c, c.targets, 'dex', dice(5 + c.up, 8), 'force', 'half'),
  },
  'conjure-volley': {
    time: 'action',
    target: { type: 'area', max: 12, range: 150, shape: { kind: 'sphere', feet: 40 }, choose: true },
    cast: (c) => void areaDamage(c, c.targets, 'dex', '8d8', 'force', 'half'),
  },
  'destructive-wave': {
    time: 'action',
    target: { type: 'area', max: 12, range: 'self', shape: { kind: 'emanation', feet: 30 }, choose: true },
    choices: ['radiant', 'necrotic'],
    cast(c) {
      // Thunder and the caster's pick of Radiant or Necrotic; those who fail also fall Prone.
      const holy = c.choice === 'necrotic' ? 'necrotic' : 'radiant';
      const waves = [{ dice: '5d6', type: 'thunder' as const }, { dice: '5d6', type: holy } as const];
      for (const target of areaDamage(c, c.targets, 'con', waves, 'thunder', 'half')) {
        if (!target.dead) addCondition(c.ctx, target, { id: 'prone', source: c.spell.index, sourceId: c.caster.id });
      }
    },
  },
  'jallarzis-storm-of-radiance': {
    time: 'action',
    target: { type: 'area', max: 4, range: 120, shape: { kind: 'sphere', feet: 10 } },
    cast(c) {
      concentrate(c);
      const bolts = dice(2 + c.up, 10);
      areaDamage(c, c.targets, 'con', [{ dice: bolts, type: 'radiant' }, { dice: bolts, type: 'thunder' }], 'radiant', 'half');
      hazard(c, 'con', bolts, 'radiant', 'all', false, { also: { dice: bolts, type: 'thunder' } });
    },
  },
  'synaptic-static': {
    time: 'action',
    target: { type: 'area', max: 4, range: 120, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      // Those who fail are dazed for a minute (`TEST_DICE`); an Intelligence save at the end of each of their turns clears it.
      for (const target of areaDamage(c, c.targets, 'int', '8d6', 'psychic', 'half')) {
        if (!target.dead) addEffect(c.ctx, target, { id: 'synaptic-static', sourceId: c.caster.id, save: { ability: 'int', dc: c.dc }, until: forOneMinute(c.caster) });
      }
    },
  },
  'yolandes-regal-presence': emanation('yolandes-regal-presence', 4, false),
  'grasping-vine': {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 60, unseen: true },
    again: 'grasping-vine',
    later: true,
    cast(c) {
      const target = c.targets[0]!;
      if (!c.again) keepRunning(c, 'grasping-vine');
      // The vine holds one creature at a time: lashing at another lets the first go.
      const vines = (state: { id: string; source?: string; sourceId?: string }): boolean => state.id === 'grappled' && state.source === c.spell.index && state.sourceId === c.caster.id;
      for (const other of all(c.ctx.enc)) if (other.id !== target.id) removeConditions(c.ctx, other, vines);
      const outcome = spellAttack(c, target, { melee: true, afar: true });
      if (!outcome.hit) return;
      damage(c, target, '4d8', 'bludgeoning', { critical: outcome.critical, attackRoll: true });
      if (target.dead) return;
      // It grows between the two and drags the creature up to 30 feet toward its caster.
      draw(c.ctx, target, c.caster, 30);
      if (sizeRank(target.size) <= sizeRank('huge') && !target.conditions.some(vines)) {
        addCondition(c.ctx, target, { id: 'grappled', source: c.spell.index, sourceId: c.caster.id, concentrationOf: c.caster.id, escapeDc: c.dc });
      }
    },
  },
  'cone-of-cold': {
    time: 'action',
    target: { type: 'area', max: 6, range: 'self', shape: { kind: 'cone', feet: 60 } },
    cast(c) {
      areaDamage(c, c.targets, 'con', dice(8 + c.up, 8), 'cold', 'half');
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
  cloudkill: {
    time: 'action',
    target: { type: 'area', max: 4, range: 120, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      concentrate(c);
      areaDamage(c, c.targets, 'con', dice(5 + c.up, 8), 'poison', 'half');
      hazard(c, 'con', dice(5 + c.up, 8), 'poison', 'all', false, c.aim?.at ? { drift: { at: c.aim.at, shape: { kind: 'sphere', feet: 20 }, feet: 10 } } : {});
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
    cast(c) {
      const target = c.targets[0]!;
      const before = c.ctx.events.length;
      if (saveForDamage(c, target, 'con', '14d6', 'necrotic', 'half') || target.dead) return;
      // The flesh that withered does not come back with healing: the Hit Point maximum drops by the damage taken, to 1 at the least.
      const taken = c.ctx.events.slice(before).reduce((sum, event) => sum + (event.type === 'damage' && event.targetId === target.id && event.source === c.spell.name ? event.amount : 0), 0);
      target.hpMax = Math.max(1, target.hpMax - taken);
      target.hp = Math.min(target.hp, target.hpMax);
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
  // 7d8 + 30 Necrotic damage, half on a save. A Humanoid the spell kills rises as a Zombie that is its caster's for good (`raise`):
  // in the caster's record, and beside it from the next fight on.
  'finger-of-death': {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'any', range: 60 },
    cast(c) {
      const target = c.targets[0]!;
      saveForDamage(c, target, 'con', '7d8+30', 'necrotic', 'half');
      if (target.dead && target.creatureType === 'humanoid' && !target.sheet && c.caster.sheet) raise(c.ctx, c.caster, 'zombie', 1, true);
    },
  },
  // Ten 10-foot Cubes laid as the caster likes: here nine of them, as one block 30 feet on a side.
  'fire-storm': {
    time: 'action',
    target: { type: 'area', max: 8, range: 150, shape: { kind: 'cube', feet: 30 } },
    cast(c) {
      areaDamage(c, c.targets, 'dex', '7d10', 'fire', 'half');
    },
  },
  // Four meteors come down as one here: a 40-foot Sphere, 20d6 Fire and 20d6 Bludgeoning damage, half on a Dexterity save. A creature
  // is hurt by the swarm only once however many of the meteors land on it, so the one sphere leaves nothing out but the spread.
  'meteor-swarm': {
    time: 'action',
    target: { type: 'area', max: 12, range: 5280, shape: { kind: 'sphere', feet: 40 } },
    cast(c) {
      areaDamage(c, c.targets, 'dex', [{ dice: '20d6', type: 'fire' }, { dice: '20d6', type: 'bludgeoning' }], 'fire', 'half');
    },
  },
  // Sunlight in a 60-foot Sphere: 12d6 Radiant damage, half on a Constitution save, and whoever fails is Blinded for a minute, with a
  // save at the end of each of its turns. The Darkness of a spell in the area is gone.
  sunburst: {
    time: 'action',
    target: { type: 'area', max: 12, range: 150, shape: { kind: 'sphere', feet: 60 } },
    cast(c) {
      for (const target of areaDamage(c, c.targets, 'con', '12d6', 'radiant', 'half')) {
        if (!target.dead) addCondition(c.ctx, target, { id: 'blinded', source: c.spell.index, sourceId: c.caster.id, until: forOneMinute(c.caster), save: { ability: 'con', dc: c.dc } });
      }
      const lit = c.area ?? [];
      clearHazards(c.ctx, (entry) => entry.veil === 'darkness' && entry.cells.some((cell) => lit.some((other) => other.x === cell.x && other.y === cell.y)));
    },
  },
  // A cloud of embers no eye gets through: 10d8 Fire damage, half on a Dexterity save, when it appears and for whoever walks in or ends a turn there.
  'incendiary-cloud': {
    time: 'action',
    target: { type: 'area', max: 4, range: 150, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      concentrate(c);
      areaDamage(c, c.targets, 'dex', '10d8', 'fire', 'half');
      hazard(c, 'dex', '10d8', 'fire', 'all', false, { veil: 'fog' });
    },
  },
  // One ray for each creature in the Cone, by a d8, and two for an 8: 12d6 of the ray's damage (half on the Dexterity save), or on a failure
  // what the indigo ray (Restrained, then stone: the tallies of three are one more save, as for Flesh to Stone) and the violet one do
  // (Blinded, and at the start of the caster's next turn a Wisdom save or gone to another plane: `startOfTurnEffects`).
  'prismatic-spray': {
    time: 'action',
    target: { type: 'area', max: 6, range: 'self', shape: { kind: 'cone', feet: 60 } },
    cast(c) {
      for (const target of c.targets) {
        if (target.dead || c.ctx.spared?.ids.includes(target.id)) continue;
        const saved = rollSave(c.ctx, target, 'dex', c.dc, { source: c.spell.index });
        const first = c.ctx.rng.die(8);
        // An 8 is two rays, and neither of them is an 8 again.
        for (const ray of first === 8 ? [c.ctx.rng.die(7), c.ctx.rng.die(7)] : [first]) {
          if (target.dead) break;
          const type = PRISMATIC_RAYS[ray - 1];
          if (type) damageAfterSave(c, target, 'dex', saved, '12d6', type, 'half');
          else if (!saved) prismaticCurse(c.ctx, target, ray === 6 ? 'indigo' : 'violet', { spell: c.spell.index, caster: c.caster, dc: c.dc });
        }
      }
    },
  },
  // The bead waits where it was set down, a d6 stronger after each of its caster's turns (`endOfTurn`), and bursts when the spell
  // ends: its caster lets go of it (`drop_concentration`), loses it, or the minute is over (`blast`). Nobody picks the bead up.
  'delayed-blast-fireball': {
    time: 'action',
    target: { type: 'area', max: 6, range: 150, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      concentrate(c);
      if (!c.aim?.at) return;
      addEffect(c.ctx, c.caster, { id: 'delayed-blast-fireball', sourceId: c.caster.id, concentrationOf: c.caster.id, until: forOneMinute(c.caster), value: 12 + c.up, dc: c.dc, at: squareOf(c.aim.at) });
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

  'eldritch-blast': {
    time: 'action',
    ranged: true,
    // One beam, two from level 5, three from level 11: `resolveTargets` lets the caster name as many targets as there are beams.
    target: { type: 'creatures', count: 1, who: 'any', range: 120, repeat: true, beams: true, unseen: true },
    cast(c) {
      for (const target of assign(c.targets, beamCount(c.caster))) {
        // A beam is not thrown at a creature an earlier one killed or sent away (Hurl Through Hell).
        if (present(target)) attackForDamage(c, target, { melee: false, range: 120 }, '1d10', 'force');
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
    ranged: true,
    target: { type: 'creatures', count: 1, who: 'any', range: 60, unseen: true },
    cast(c) {
      const target = c.targets[0]!;
      if (attackForDamage(c, target, { melee: false, range: 60 }, cantripDice(c.caster, 8), 'radiant').hit && !target.dead) {
        addEffect(c.ctx, target, { id: 'lit', sourceId: c.caster.id, until: untilEndOfNextTurn(c.ctx, c.caster) });
      }
    },
  },
  'sorcerous-burst': {
    time: 'action',
    ranged: true,
    target: { type: 'creatures', count: 1, who: 'any', range: 120, unseen: true },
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
      const boosts: string[] = [];
      const bonus = damageBonus(c, kind, boosts);
      const total = rolls.reduce((sum, roll) => sum + roll, 0) + bonus;
      const part = empower(c, { label: c.spell.name, dice: `${rolls.length}d8${bonus ? `+${bonus}` : ''}`, rolls, total, type: kind });
      applyDamage(c.ctx, target, [part, ...hitRiders(c.ctx, c.caster, target, outcome.critical)], { source: c.spell.name, sourceId: c.caster.id, boosts, critical: outcome.critical, attackRoll: true });
    },
  },
  'produce-flame': {
    // The flame is lit with a Bonus Action and hurled with an action; here both are one action.
    time: 'action',
    ranged: true,
    target: { type: 'creatures', count: 1, who: 'any', range: 60, unseen: true },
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

  hex: {
    time: 'bonus',
    target: { type: 'creatures', count: 1, who: 'enemy', range: 90 },
    // Eldritch Hex: the ability whose saves the target makes with Disadvantage.
    choices: (caster) => (hasFeature(caster, 'eldritch-hex') ? ABILITIES : undefined),
    // It moves on a later turn than the one the cursed creature fell on (`kill`).
    again: 'hex-free',
    later: true,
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
      if (saveForDamage(c, target, 'wis', dice(3 + c.up, 6), 'psychic', 'half') || target.dead || target.reactionUsed || isIncapacitated(target) || effectiveSpeed(target) === 0) return;
      // It spends its Reaction to run: as far from the caster as its Speed takes it.
      target.reactionUsed = true;
      flee(c.ctx, target, c.caster);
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
  'cloud-of-daggers': {
    time: 'action',
    target: { type: 'area', max: 1, range: 60, shape: { kind: 'cube', feet: 5 } },
    again: 'cloud-of-daggers',
    cast(c) {
      // No save: the daggers cut whoever is in the Cube, walks into it or ends a turn there. A Magic action moves it.
      if (!c.again) keepRunning(c, 'cloud-of-daggers');
      const blades = dice(2 * c.castLevel, 4);
      for (const target of c.targets) if (!target.dead) damage(c, target, blades, 'slashing');
      hazard(c, 'dex', blades, 'slashing', 'all', false, { sure: true });
    },
  },
  'cordon-of-arrows': {
    time: 'action',
    target: { type: 'area', max: 4, range: 'self', shape: { kind: 'emanation', feet: 30 }, spares: true },
    // Four arrows planted where the caster stands, two more for each slot level above 2: each shoots once at an enemy that comes within 30 feet or ends a turn there.
    cast: (c) => hazard(c, 'dex', '2d4', 'piercing', 'enemies', true, { shots: 4 + 2 * c.up }),
  },
  'flaming-sphere': {
    time: 'action',
    target: { type: 'area', max: 1, range: 60, shape: { kind: 'sphere', feet: 5 } },
    again: 'flaming-sphere',
    againTime: 'bonus',
    cast(c) {
      // It appears on free ground and burns nobody yet. Rolled on with a Bonus Action it rams one creature, the enemy nearest to where it
      // stops; and it burns whoever ends a turn within 5 feet of it.
      if (!c.again) keepRunning(c, 'flaming-sphere');
      else {
        const at = c.aim?.at;
        const off = ({ at: spot }: Combatant): number => (at && spot ? Math.hypot(spot.x + 0.5 - at.x, spot.y + 0.5 - at.y) : 0);
        const rammed = [...c.targets].sort((a, b) => Number(hostile(c.caster, b)) - Number(hostile(c.caster, a)) || off(a) - off(b))[0];
        if (rammed) areaDamage(c, [rammed], 'dex', dice(c.castLevel, 6), 'fire', 'half');
      }
      hazard(c, 'dex', dice(c.castLevel, 6), 'fire', 'enemies', false, { endsOnly: true });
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
    later: true,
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

  'call-lightning': {
    time: 'action',
    target: { type: 'area', max: 2, range: 120, shape: { kind: 'sphere', feet: 5 } },
    again: 'call-lightning',
    cast(c) {
      if (!c.again) keepRunning(c, 'call-lightning');
      areaDamage(c, c.targets, 'dex', dice(c.castLevel, 10), 'lightning', 'half');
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
};
