import { storedSpell, type GearSpell, type KnownSpell } from '../character.ts';
import type { ConditionId, DamageType, ItemBoon, MonsterAction, StoredSpell } from '../content.ts';
import { roomIn, type GearPower, type SpellStore } from '../gear.ts';
import { GIANT_STRENGTH, ITEM_USES, TOLD_ITEMS, itemUse, type ItemCost, type ItemUse, type Lamp, type ToldItem, type UsableItem } from '../items.ts';
import {
  addCondition,
  addEffect,
  breatheWater,
  all,
  applyDamage,
  forOneMinute,
  giantStrength,
  resize,
  turnToMist,
  grantTempHp,
  heal,
  hostile,
  mod,
  removeConditions,
  burst,
  rollDamage,
  rollHealing,
  rollSave,
  sizeRank,
  steady,
  mayHarm,
  present,
  effect,
  has,
  payPower,
  powerPaid,
  reveal,
  quench,
  type Ctx,
} from './core.ts';
import { specialReach, specialRolls, useSpecial } from './monsters.ts';
import { callRoom, summon } from './summons.ts';
import { clearTo, distanceFeet, flying, within } from './space.ts';
import { RuleError, midTurn, type Aim, type CombatEvent, type Combatant, type Encounter, type LightSource, type RollPreview } from './types.ts';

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

/** Bead of Force. */
const BEAD_DC = 15;
const BEAD_DICE = '5d4';
const BEAD_FEET = 10;
/** Dust of Disappearance reaches this far around its user. */
const DUST_FEET = 10;

/** Nothing the rules play: the story tells what it does. */
const TOLD: ItemEffect = { use: () => undefined };

const EFFECTS: Record<UsableItem, ItemEffect> = {
  ...(Object.fromEntries(TOLD_ITEMS.map((index) => [index, TOLD])) as Record<ToldItem, ItemEffect>),
  // 1 Hit Point. That it also feeds its eater for a day is the story's to tell.
  goodberry: { fits: hurt, rolls: () => ({ healing: '1' }), use: (ctx, user, target, name) => void heal(ctx, target, 1, { source: name, sourceId: user.id }) },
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
      if (ctx.enc.mode === 'combat' && midTurn(ctx.enc, target)) target.turn.hasteAction = true;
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
  // A giant's Strength for the hour: it holds after the fight (`LongEffect`).
  ...(Object.fromEntries(Object.entries(GIANT_STRENGTH).map(([kind, score]) => [`potion-of-giant-strength-${kind}`, { fits: (target: Combatant) => target.abilities.str < score, use: (ctx: Ctx, _user: Combatant, target: Combatant) => giantStrength(ctx, target, score) } satisfies ItemEffect])) as unknown as Record<`potion-of-giant-strength-${keyof typeof GIANT_STRENGTH}`, ItemEffect>),
  // Enlarge and Reduce without Concentration, for as long as the fight lasts.
  'potion-of-growth': { fits: (target) => sizeRank(target.size) < sizeRank('gargantuan'), use: (ctx, _user, target) => void resize(ctx, target, false, { sourceId: target.id }) },
  'potion-of-diminution': { fits: (target) => sizeRank(target.size) > 0, use: (ctx, _user, target) => void resize(ctx, target, true, { sourceId: target.id }) },
  // Gaseous Form without Concentration: the drinker ends it when it wants to (`escape`).
  'potion-of-gaseous-form': { fits: (target) => target.hp > 0, use: (ctx, _user, target, name) => turnToMist(ctx, target, name, { sourceId: target.id }) },
  // It bursts where it lands: each creature within 10 feet makes a DC 15 Dexterity save or takes 5d4 Force damage. The sphere that shuts them in is the story's to tell.
  'bead-of-force': {
    rolls: () => ({ save: { ability: 'dex', dc: BEAD_DC }, damage: [{ dice: BEAD_DICE, type: 'force' }] }),
    // The damage is rolled once for everyone the burst catches.
    use(ctx, user, target, name) {
      const caught = all(ctx.enc).filter((other) => present(other) && !other.dead && (other.id === target.id || within(ctx.enc, target, other, BEAD_FEET)));
      burst(ctx, user, caught, [rollDamage(ctx, { dice: BEAD_DICE, type: 'force', label: name })], { name, source: name, ability: 'dex', dc: BEAD_DC, onSuccess: 'none', ...(target.at ? { at: target.at } : {}) });
    },
  },
  // Its user and every friend within 10 feet are Invisible: as with the spell, an attack or a spell of theirs ends it for them.
  'dust-of-disappearance': {
    use(ctx, user) {
      for (const hidden of all(ctx.enc).filter((other) => present(other) && !other.dead && !hostile(user, other) && (other.id === user.id || within(ctx.enc, user, other, DUST_FEET)))) {
        addCondition(ctx, hidden, { id: 'invisible', source: 'invisibility', sourceId: user.id });
      }
    },
  },
  'potion-of-water-breathing': { use: (ctx, _user, target) => breatheWater(ctx, target, target) },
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
    use(ctx, _user, target) {
      steady(target);
      ctx.events.push({ type: 'stabilized', combatantId: target.id });
    },
  },
};

/** The DC of the Strength (Athletics) check that gets a creature out of a net. */
export const NET_ESCAPE_DC = 10;

/** A potion is a magic item: it does nothing for whoever drinks it in an Antimagic Field. */
const inert = (use: ItemUse | undefined, drinker: Combatant): boolean => use?.aim === 'drink' && drinker.nulled === true;

/**
 * The creatures an item can be used on right now. Undefined for an item its
 * user takes itself, which needs no choice.
 */
export function itemTargets(enc: Encounter, user: Combatant, index: string): Combatant[] | undefined {
  const use = itemUse(index);
  if (!use || use.aim === 'self') return undefined;
  const fits = (c: Combatant): boolean => !inert(use, c) && (EFFECTS[index as UsableItem].fits?.(c) ?? true);
  const here = (c: Combatant): boolean => present(c) && fits(c);
  if (use.aim === 'throw') return all(enc).filter((c) => hostile(user, c) && mayHarm(enc, user, c) === undefined && fits(c) && distanceFeet(enc, user, c) <= (use.feet ?? 0) && clearTo(enc, user, c, 'missile'));
  const friends = all(enc).filter((c) => c.id !== user.id && !hostile(user, c) && here(c) && within(enc, c, user, 5));
  if (use.aim === 'tend') return friends.filter((c) => c.hp === 0 && !c.stable && c.kind === 'character');
  return [...(here(user) ? [user] : []), ...friends];
}

/** Whether the item does anything for a user who takes it itself. */
export const itemFits = (user: Combatant, index: string): boolean => !inert(itemUse(index), user) && (EFFECTS[index as UsableItem]?.fits?.(user) ?? true);

/** The dice the item rolls when this creature uses it. Undefined for an item that rolls none. */
export const itemRolls = (user: Combatant, index: string): RollPreview | undefined => EFFECTS[index as UsableItem]?.rolls?.(user);

/** What the item does. The caller has checked the target, paid the cost and taken the item out of the pack. */
export function applyItem(ctx: Ctx, user: Combatant, target: Combatant, index: UsableItem): string | undefined {
  return EFFECTS[index].use(ctx, user, target, ITEM_USES[index].name) ?? undefined;
}

/* ------------------------------ lights ------------------------------ */

/** The light of a lit Torch or Lamp in its bearer's hand. */
export const carriedLight = (bearer: Combatant, lamp: Lamp): LightSource => ({ source: lamp.item, name: lamp.name, bright: lamp.bright, dim: lamp.dim, carriedBy: bearer.id });

/** A light in the pack is something to use: the fight is in a place that is not in Bright Light, and the creature has its own hands. */
export const lampAtHand = (enc: Encounter, c: Combatant): boolean => c.lamp !== undefined && !c.form && enc.mode === 'combat' && enc.light !== undefined;

/** The light the creature carries lit from its own pack. */
export const litLamp = (enc: Encounter, c: Combatant): LightSource | undefined => (enc.lights ?? []).find((light) => light.carriedBy === c.id && light.source === c.lamp?.item);

/** What lighting or putting out a light costs: a Bonus Action, as the Tinderbox has it. */
export const LAMP_COST: ItemCost = 'bonus';

/** Lights the creature's Torch or Lamp, or puts it out. Returns whether it burns now. */
export function toggleLamp(enc: Encounter, c: Combatant): boolean {
  const burning = litLamp(enc, c);
  if (burning) quench(enc, (light) => light === burning);
  else enc.lights = [...(enc.lights ?? []), carriedLight(c, c.lamp!)];
  return !burning;
}

/* ------------------------------ the powers of magic items ------------------------------ */

/** The powers the creature's magic items give its turn; the Reactions they take by themselves are not among them. */
export const powersOf = (c: Combatant): GearPower[] => (c.form || c.nulled ? [] : (c.sheet?.gearPowers ?? []).filter((power) => power.time !== 'reaction'));

/** What a power does to others, as the special action of whoever uses the item. */
export const powerAction = (power: GearPower): MonsterAction | undefined => power.action && { ...power.action, name: power.title, time: 'action' };

/** The highest level, up to this one, of which the creature has a spell slot expended. */
function spentSlot(c: Combatant, upTo: number): number | undefined {
  const most = c.sheet?.spellcasting?.slotsMax ?? [];
  for (let level = Math.min(upTo, most.length); level >= 1; level -= 1) if ((c.slots?.[level - 1] ?? 0) < most[level - 1]!) return level;
  return undefined;
}

/** Whether what a power does to its user would be anything new. */
const boonFits = (c: Combatant, boon: ItemBoon): boolean =>
  (boon.fly !== undefined && !flying(c)) ||
  (boon.swift === true && !effect(c, 'boots-of-speed')) ||
  (boon.invisible === true && !has(c, 'invisible')) ||
  (boon.slot !== undefined && spentSlot(c, boon.slot) !== undefined) ||
  (boon.heal !== undefined && c.hp < c.hpMax) ||
  // In a fight there is someone to fight for; between fights the story has it.
  boon.summon !== undefined ||
  boon.told === true;

function grantBoon(ctx: Ctx, user: Combatant, boon: ItemBoon, power: GearPower): string | undefined {
  if (boon.fly !== undefined) addEffect(ctx, user, { id: 'fly', sourceId: user.id, value: boon.fly });
  if (boon.swift) addEffect(ctx, user, { id: 'boots-of-speed', sourceId: user.id });
  // Not the spell's kind: it stays through an attack.
  if (boon.invisible) addCondition(ctx, user, { id: 'invisible', source: power.item, sourceId: user.id });
  if (boon.heal !== undefined) heal(ctx, user, rollHealing(ctx, user, boon.heal, power.item), { source: power.item, sourceId: user.id });
  if (boon.summon && ctx.enc.mode === 'combat') return callCreatures(ctx, user, boon.summon, power);
  const level = boon.slot === undefined ? undefined : spentSlot(user, boon.slot);
  if (level === undefined) return undefined;
  user.slots![level - 1]! += 1;
  return `level ${level} spell slot`;
}

/** The creatures a magic item calls come to its user's side, as many as the table lets one character keep. Returns their name for the log. */
function callCreatures(ctx: Ctx, user: Combatant, call: NonNullable<ItemBoon['summon']>, power: GearPower): string {
  const index = call.creatures.length > 1 ? call.creatures[ctx.rng.die(call.creatures.length) - 1]! : call.creatures[0]!;
  const def = user.callable?.[index];
  if (!def) throw new Error(`${power.item} calls "${index}", which the rule data does not have`);
  const count = Math.min(call.count ?? 1, callRoom(ctx.enc, user));
  if (count < 1) throw new RuleError('too-many', `${user.name} already keeps as many creatures as this table allows one character`);
  for (let at = 0; at < count; at += 1) summon(ctx, user, def, { held: {}, ...(count > 1 ? { name: `${def.name} ${at + 1}` } : {}) });
  return count > 1 ? `${count} x ${def.name}` : def.name;
}

/** Everyone the power could be used on from here; undefined for one that works on its user alone. */
export function powerTargets(enc: Encounter, user: Combatant, power: GearPower): Combatant[] | undefined {
  const action = powerAction(power);
  return action && specialReach(enc, user, action);
}

/** Whether using the power now would do anything: someone is in its reach, or its user has something to gain. */
export const powerFits = (enc: Encounter, user: Combatant, power: GearPower): boolean =>
  (powerTargets(enc, user, power)?.length ?? 0) > 0 || (power.self !== undefined && boonFits(user, power.self));

/** The dice a power rolls and the save against it. */
export const powerRolls = (power: GearPower): RollPreview | undefined => power.action && specialRolls(power.action);

/**
 * Uses a power of a magic item: takes its charges or its use of the day, and
 * does what it does. The caller has paid the action it takes.
 */
export function usePower(ctx: Ctx, user: Combatant, power: GearPower, ids: readonly string[], aim: Aim): void {
  if (!powerPaid(user, power)) throw new RuleError('no-charges', `${power.item} has nothing left for that today`);
  if (!powerFits(ctx.enc, user, power)) throw new RuleError('invalid-target', `${power.title} would do nothing right now`);
  payPower(ctx, user, power);
  const action = powerAction(power);
  if (action) {
    // What is turned on an enemy gives its user away.
    reveal(ctx, user);
    useSpecial(ctx, user, action, ids, aim);
  }
  if (!power.self) return;
  const event: Extract<CombatEvent, { type: 'item' }> = { type: 'item', combatantId: user.id, item: power.from, name: power.title, targets: [] };
  if (!action) ctx.events.push(event);
  const detail = grantBoon(ctx, user, power.self, power);
  if (detail) event.detail = detail;
  // What the story tells is the GM's to tell anywhere. On the road nothing else of a boon is kept but a slot or Hit Points that came back.
  if (power.self.told || (!detail && power.self.heal === undefined && ctx.enc.mode !== 'combat')) event.narrative = true;
}

/* ------------------------------ spells that wait in an item ------------------------------ */

/** An item that holds spells, where a caster can reach it. */
export interface StoreInReach {
  holder: Combatant;
  key: string;
  store: SpellStore;
  /** The levels of spells it still has room for. */
  room: number;
}

/**
 * The items that hold spells a caster can touch as it casts: its own, and
 * those of the characters next to it. Whoever carries one can have a spell
 * cast into it; only the one it works for casts what waits there.
 */
export function storesInReach(enc: Encounter, actor: Combatant): StoreInReach[] {
  return Object.values(enc.combatants).flatMap((holder) => {
    if (!present(holder) || (holder.id !== actor.id && !within(enc, actor, holder, 5))) return [];
    return Object.entries(holder.sheet?.gearStores ?? {}).map(([key, store]) => ({ holder, key, store, room: roomIn(store, holder.stored?.[key]) }));
  });
}

/** A spell is cast into the item: it waits there, and the one the item works for has it to cast. */
export function keepSpell(into: StoreInReach, kept: StoredSpell, known: KnownSpell, caster: Combatant): void {
  const { holder, key, store } = into;
  ((holder.stored ??= {})[key] ??= []).push(kept);
  if (!store.works || !holder.sheet) return;
  holder.sheet = { ...holder.sheet, gearSpells: [...(holder.sheet.gearSpells ?? []), storedSpell(known, kept, key, store.item)] };
  const dice = caster.spellDice?.[known.index];
  if (dice) (holder.spellDice ??= {})[known.index] ??= dice;
}

/** A spell that waited in an item has been cast: it is no longer there. */
/** A Spell Scroll is read: one of the bag entry is gone, and with the last of them the spell. */
export function takeScroll(actor: Combatant, lent: GearSpell): void {
  // The spell stays among the item's: one that runs on (Call Lightning) keeps its action, and `itemLevels` offers no casting once the last scroll is read.
  actor.read = { ...actor.read, [lent.from]: (actor.read?.[lent.from] ?? 0) + 1 };
}

export function takeStored(actor: Combatant, lent: GearSpell): void {
  const kept = actor.stored?.[lent.from] ?? [];
  const at = kept.findIndex((spell) => spell.spell === lent.index && spell.level === lent.castLevel && spell.dc === lent.fixed?.dc && spell.attack === lent.fixed?.attack);
  if (at >= 0) kept.splice(at, 1);
  if (actor.sheet) actor.sheet = { ...actor.sheet, gearSpells: (actor.sheet.gearSpells ?? []).filter((spell) => spell !== lent) };
}
