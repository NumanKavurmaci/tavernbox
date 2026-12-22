import type { ConditionId, DamageType } from '../content.ts';
import { ITEM_USES, itemUse, type UsableItem } from '../items.ts';
import {
  addCondition,
  addEffect,
  all,
  applyDamage,
  forOneMinute,
  grantTempHp,
  heal,
  hostile,
  mod,
  removeConditions,
  rollDamage,
  rollHealing,
  rollSave,
  sizeRank,
  steady,
  type Ctx,
} from './core.ts';
import { clearTo, distanceFeet, within } from './space.ts';
import type { Combatant, Encounter, RollPreview } from './types.ts';

/**
 * What the items of ../items.ts do when a creature uses one in a fight. The
 * command that uses an item pays for it and takes it out of the pack; here is
 * only who it can be used on and what happens to them.
 */

interface ItemEffect {
  /** Creatures it would be wasted on are not offered and cannot be chosen. */
  fits?: (target: Combatant) => boolean;
  /** Returns a word for the log when the item itself decides something: the damage type of a Potion of Resistance. */
  use(ctx: Ctx, user: Combatant, target: Combatant, name: string): string | void;
  /** The dice it rolls, for the preview of the turn options. */
  rolls?: (user: Combatant) => RollPreview;
}

const hurt = (target: Combatant): boolean => target.hp < target.hpMax;

const healing = (dice: string): ItemEffect => ({
  fits: hurt,
  rolls: () => ({ healing: dice }),
  use: (ctx, user, target, name) => void heal(ctx, target, rollHealing(ctx, target, dice, name), { source: name, sourceId: user.id }),
});

/** A flask or a net thrown at a creature: a Dexterity save against 8 + the thrower's Dexterity modifier and Proficiency Bonus. */
const thrown = (
  onFail: (ctx: Ctx, user: Combatant, target: Combatant, name: string) => void,
  fits?: (target: Combatant) => boolean,
  damage?: { dice: string; type: DamageType },
): ItemEffect => ({
  ...(fits ? { fits } : {}),
  use(ctx, user, target, name) {
    if (!rollSave(ctx, target, 'dex', throwDc(user), { source: name, from: user.id })) onFail(ctx, user, target, name);
  },
  rolls: (user) => ({ save: { ability: 'dex', dc: throwDc(user) }, ...(damage ? { damage: [damage] } : {}) }),
});
const throwDc = (user: Combatant): number => 8 + mod(user, 'dex') + user.proficiencyBonus;

/** A flask whose contents hurt whoever fails the save, and maybe do `more` to them. */
const splash = (dice: string, type: DamageType, fits?: (target: Combatant) => boolean, more?: (ctx: Ctx, user: Combatant, target: Combatant) => void): ItemEffect =>
  thrown(
    (ctx, user, target, name) => {
      applyDamage(ctx, target, [rollDamage(ctx, { dice, type, label: name })], { source: name, sourceId: user.id });
      if (more && !target.dead) more(ctx, user, target);
    },
    fits,
    { dice, type },
  );

const ends = (...ids: ConditionId[]): ItemEffect => ({
  fits: (target) => target.conditions.some((state) => ids.includes(state.id)),
  use: (ctx, _user, target) => removeConditions(ctx, target, (state) => ids.includes(state.id)),
});

/** The table of a Potion of Resistance, in the order of its d10. */
const RESISTANCE_TABLE: readonly DamageType[] = ['acid', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'poison', 'psychic', 'radiant', 'thunder'];

const EFFECTS: Record<UsableItem, ItemEffect> = {
  'potion-of-healing': healing('2d4+2'),
  'potion-of-healing-greater': healing('4d4+4'),
  'potion-of-healing-superior': healing('8d4+8'),
  'potion-of-healing-supreme': healing('10d4+20'),
  // 10 Temporary Hit Points and Bless for an hour, with no Concentration.
  'potion-of-heroism': {
    use(ctx, _user, target, name) {
      grantTempHp(ctx, target, 10, name);
      addEffect(ctx, target, { id: 'bless', sourceId: target.id });
    },
  },
  // Haste for a minute, with no Concentration and no lethargy when it ends.
  'potion-of-speed': {
    use(ctx, _user, target) {
      addEffect(ctx, target, { id: 'haste', sourceId: target.id, until: forOneMinute(target), choice: 'potion' });
      if (ctx.enc.mode === 'combat' && ctx.enc.order[ctx.enc.turnIndex] === target.id) target.turn.hasteAction = true;
    },
  },
  'potion-of-invulnerability': { use: (ctx, _user, target) => addEffect(ctx, target, { id: 'invulnerable', sourceId: target.id, until: forOneMinute(target) }) },
  'potion-of-resistance': {
    use(ctx, _user, target) {
      const type = RESISTANCE_TABLE[ctx.rng.die(10) - 1]!;
      addEffect(ctx, target, { id: 'energy-protection', sourceId: target.id, damageType: type });
      return type;
    },
  },
  // It ends early when the drinker attacks or casts a spell, as the spell's does.
  'potion-of-invisibility': { use: (ctx, _user, target) => void addCondition(ctx, target, { id: 'invisible', source: 'invisibility', sourceId: target.id }) },
  'potion-of-flying': { use: (ctx, _user, target) => addEffect(ctx, target, { id: 'fly', sourceId: target.id, value: target.speed }) },
  'potion-of-poison': {
    rolls: () => ({ damage: [{ dice: '4d6', type: 'poison' }], save: { ability: 'con', dc: 13 } }),
    use(ctx, user, target, name) {
      applyDamage(ctx, target, [rollDamage(ctx, { dice: '4d6', type: 'poison', label: name })], { source: name, sourceId: user.id });
      if (!target.dead && !rollSave(ctx, target, 'con', 13, { source: name, against: ['poisoned'] })) addCondition(ctx, target, { id: 'poisoned', source: name });
    },
  },
  // Exhaustion and the Hit Point Dice of the day after are not counted; the poison goes.
  'potion-of-vitality': ends('poisoned'),
  'elixir-of-health': ends('blinded', 'deafened', 'paralyzed', 'poisoned'),
  // Advantage on saves to avoid or end the Poisoned condition for an hour.
  antitoxin: { use: (ctx, user) => addEffect(ctx, user, { id: 'antitoxin', sourceId: user.id }) },
  // The next Piercing or Slashing hit of a weapon within a minute deals 1d4 Poison damage more.
  'poison-basic': { use: (ctx, user) => addEffect(ctx, user, { id: 'coated', sourceId: user.id, until: forOneMinute(user) }) },
  acid: splash('2d6', 'acid'),
  // 1d4 Fire damage, and the creature burns: 1d4 more at the start of each of its turns until it spends an action to put the fire out.
  'alchemists-fire': splash('1d4', 'fire', undefined, (ctx, user, target) => addEffect(ctx, target, { id: 'burning', sourceId: user.id, damage: { dice: '1d4', type: 'fire' } })),
  'holy-water': splash('2d8', 'radiant', (target) => target.creatureType === 'fiend' || target.creatureType === 'undead'),
  // Covered in oil for a minute: the first Fire damage it takes in that time burns for 5 more.
  oil: thrown((ctx, user, target) => addEffect(ctx, target, { id: 'oiled', sourceId: user.id, until: forOneMinute(user) })),
  // Restrained until it gets out with an action. A Huge or larger creature shrugs a net off.
  net: thrown(
    (ctx, user, target) => void addCondition(ctx, target, { id: 'restrained', source: 'net', sourceId: user.id, escapeDc: NET_ESCAPE_DC }),
    (target) => sizeRank(target.size) < sizeRank('huge') && !target.conditions.some((state) => state.source === 'net'),
  ),
  // A dying friend is stable without a Wisdom (Medicine) check.
  'healers-kit': {
    use(_ctx, _user, target) {
      steady(target);
    },
  },
};

/** The DC of the Strength (Athletics) check that gets a creature out of a net. */
export const NET_ESCAPE_DC = 10;

/**
 * The creatures an item can be used on right now. Undefined for an item its
 * user takes itself, which needs no choice.
 */
export function itemTargets(enc: Encounter, user: Combatant, index: string): Combatant[] | undefined {
  const use = itemUse(index);
  if (!use || use.aim === 'self') return undefined;
  const fits = EFFECTS[index as UsableItem].fits ?? (() => true);
  const here = (c: Combatant): boolean => !c.dead && !c.effects.some((e) => e.id === 'banished') && fits(c);
  if (use.aim === 'throw') return all(enc).filter((c) => c.id !== user.id && hostile(user, c) && here(c) && distanceFeet(enc, user, c) <= (use.feet ?? 0) && clearTo(enc, user, c));
  const friends = all(enc).filter((c) => c.id !== user.id && !hostile(user, c) && here(c) && within(enc, c, user, 5));
  if (use.aim === 'tend') return friends.filter((c) => c.hp === 0 && !c.stable && c.kind === 'character');
  return [...(here(user) ? [user] : []), ...friends];
}

/** Whether the item does anything for a user who takes it itself. */
export const itemFits = (user: Combatant, index: string): boolean => EFFECTS[index as UsableItem]?.fits?.(user) ?? true;

/** The dice the item rolls when this creature uses it. Undefined for an item that rolls none. */
export const itemRolls = (user: Combatant, index: string): RollPreview | undefined => EFFECTS[index as UsableItem]?.rolls?.(user);

/** What the item does. The caller has checked the target, paid the cost and taken the item out of the pack. */
export function applyItem(ctx: Ctx, user: Combatant, target: Combatant, index: UsableItem): string | undefined {
  return EFFECTS[index].use(ctx, user, target, ITEM_USES[index].name) ?? undefined;
}

