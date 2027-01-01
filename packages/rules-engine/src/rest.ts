import { ABILITIES, ABILITY_NAMES, SKILL_ABILITY, type Ability, type Skill } from './abilities.ts';
import {
  addItems,
  afflict,
  cannotAct,
  conditionsThat,
  characterModifiers,
  settleAttunement,
  asksFirst,
  sheetOf,
  fastCraftingOptions,
  scrollCopy,
  hitPointMaximum,
  CURSES,
  bears,
  wastedOf,
  exhaust,
  relieve,
  shortRestRecovery,
  spanOf,
  validateBuild,
  type Character,
  type CharacterBuild,
  type CharacterSheet,
  type CompanionState,
  type ConditionSpan,
  type LongEffect,
  type RestChoice,
} from './character.ts';
import { classPart, classesOf, hitDiceOf, levelIn, withPart } from './class-parts.ts';
import { CLASSES, TOOLS, castingAt, type ClassId, type FeatureId } from './classes.ts';
import type { ConditionId, Content, DamageType, SaveConsequence } from './content.ts';
import { armorOf, coins, coinsText, isGearUse, itemKey, itemRef, itemTitle, regainCharges } from './gear.ts';
import { COPY_MINUTES_PER_LEVEL, scrollOf, type Scroll } from './scrolls.ts';
import { itemUse } from './items.ts';
import { DEADLY_EXHAUSTION, edgesFor, partsFor, totalOf, traitOf, type D20Kind } from './modifiers.ts';
import { combineRollModes, rollD20, type D20Roll, type RollMode } from './d20.ts';
import { rollDice } from './dice.ts';
import { aidBonuses, askToReact, askToReroll, askToRoll, type Decisions, type RollAid, type RollAsked } from './decisions.ts';
import { title } from './names.ts';
import { cryptoRng, type Rng } from './rng.ts';
import { DEFAULT_TABLE_RULES, type TableRules } from './table-rules.ts';

/**
 * What a character does between fights: rests, ability checks and saving
 * throws. Every function returns a new character and leaves its input alone.
 */

/* ------------------------------------------------------------------ */
/* Rests                                                                */
/* ------------------------------------------------------------------ */

export interface ShortRestChoices {
  /** Hit Point Dice to spend. Dice the character does not need are not spent. */
  hitDice?: number;
  /** Arcane Recovery (Wizard) or Natural Recovery (Circle of the Land): spell slot levels to recover, for example [1, 1] or [2]. */
  slotRecovery?: number[];
}

export interface RestResult {
  character: Character;
  /** Each Hit Point Die rolled, with the Constitution modifier already added (minimum 1). */
  hitDiceRolls: number[];
  hpRegained: number;
  /** Spell slots recovered, as slot levels. */
  slotsRecovered: number[];
  /** Feature uses recovered, by resource id. */
  resourcesRecovered: Record<string, number>;
  /** Conditions the rest ended, such as Poisoned from a poison that works for an hour. */
  conditionsEnded: ConditionId[];
  /** After a Long Rest that took a level of Exhaustion off: the level that is left. */
  exhaustion?: number;
  /** The magic items the character became attuned to over the rest, by name. */
  attuned?: string[];
  /** After a Long Rest: the charges the dawn gave back, by the name of the item. */
  recharged?: Record<string, number>;
  /** After a Long Rest: the saves the turning day asked for, from a poison that lingers or one that waited for midnight. */
  lingering?: LingeringSave[];
  /** The curse that kept the rest from giving Hit Points, or from giving anything at all, by its name. */
  cursed?: string;
}

/** A saving throw a poison in the blood asked for when the day turned. The rules roll it: the character sleeps. */
export interface LingeringSave {
  source: string;
  ability: Ability;
  dc: number;
  natural: number;
  total: number;
  success: boolean;
  /** What it cost: on a failure, or half of it on a success where the poison says so. */
  damage?: { taken: number; type?: DamageType; hp: number; down: boolean; dead: boolean };
  /** The poison is over. */
  ended: boolean;
}

/* ------------------------------ the game's clock ------------------------------ */

/** Minutes in a day of the game's clock, and the minute a new game begins at: eight in the morning of the first day. */
export const DAY_MINUTES = 24 * 60;
export const FIRST_MINUTE = 8 * 60;
/** What the two rests take, and how long after a Long Rest the next one can begin. */
export const SHORT_REST_MINUTES = 60;
export const LONG_REST_MINUTES = 8 * 60;
export const TRANCE_MINUTES = 4 * 60;
export const BETWEEN_LONG_RESTS = 16 * 60;

export const DAY_PARTS = ['night', 'morning', 'afternoon', 'evening'] as const;
export type DayPart = (typeof DAY_PARTS)[number];
/** The hour each part of the day begins at; the night runs over midnight. */
const PART_FROM: ReadonlyArray<readonly [number, DayPart]> = [
  [21, 'night'],
  [17, 'evening'],
  [12, 'afternoon'],
  [5, 'morning'],
];

/** A minute of the game's clock as the table reads it: the first day is day 1. */
export function timeOfDay(time: number): { day: number; hour: number; minute: number; part: DayPart } {
  const hour = Math.floor((time % DAY_MINUTES) / 60);
  return { day: Math.floor(time / DAY_MINUTES) + 1, hour, minute: time % 60, part: PART_FROM.find(([from]) => hour >= from)?.[1] ?? 'night' };
}

/** How often midnight comes between two minutes of the clock. */
export const midnightsBetween = (from: number, to: number): number => Math.floor(to / DAY_MINUTES) - Math.floor(from / DAY_MINUTES);

/** What a Long Rest takes those who rest together: four hours only where every one of them has Trance. */
export function longRestMinutes(party: readonly Character[], content: Content): number {
  return party.length > 0 && party.every((character) => sheetOf(character, content).traits.includes('trance')) ? TRANCE_MINUTES : LONG_REST_MINUTES;
}

/** How long each effect that outlasts a fight lasts. */
export const LONG_EFFECT_MINUTES: Readonly<Record<LongEffect['id'], number>> = {
  'mage-armor': 8 * 60,
  'death-ward': 8 * 60,
  aid: 8 * 60,
  'heroes-feast': DAY_MINUTES,
  'mind-blank': DAY_MINUTES,
  foresight: 8 * 60,
  inspired: 60,
  antitoxin: 60,
  'giant-strength': 60,
  darkvision: 8 * 60,
  'water-breathing': DAY_MINUTES,
  regenerate: 60,
};

/** Hit Points Regenerate gives back in a minute: 1 at the start of each turn of six seconds. */
const REGENERATE_A_MINUTE = 10;
/** The dead a spell raised obey for a day, and for a day more from when the spell is cast again. */
const RAISED_MINUTES = DAY_MINUTES;

/**
 * Sets the clock on what the character has that runs by it and has no end
 * yet: the effects that outlast a fight, and raised undead. A spell cast again
 * to keep the undead (`renewed`) gives them a day from now.
 */
export function clocked(character: Character, now: number): Character {
  // One that is its master's for good (no `untilRest`) runs by no clock.
  const unset = (kept: CompanionState): boolean => kept.kind === 'undead' && kept.untilRest === true && (kept.endsAt === undefined || kept.renewed === true);
  if (!character.longEffects.some((effect) => effect.endsAt === undefined) && !character.companions?.some(unset)) return character;
  const companions = character.companions?.map((kept) => {
    if (!unset(kept)) return kept;
    const { renewed: _again, ...raised } = kept;
    return { ...raised, endsAt: now + RAISED_MINUTES };
  });
  return {
    ...character,
    longEffects: character.longEffects.map((effect) => (effect.endsAt === undefined ? { ...effect, endsAt: now + LONG_EFFECT_MINUTES[effect.id] } : effect)),
    ...(companions ? { companions } : {}),
  };
}

/** The character when the clock stands at `now`: what has run out is gone, and Hit Points above a maximum that fell with it. */
export function timePasses(earlier: Character, now: number, content: Content): Character {
  const character = regrown(earlier, now, content);
  const over = (endsAt: number | undefined): boolean => endsAt !== undefined && endsAt <= now;
  if (!character.longEffects.some((effect) => over(effect.endsAt)) && !character.companions?.some((kept) => over(kept.endsAt)) && !character.running?.some((spell) => over(spell.endsAt))) return character;
  const { companions: before, running: cast, ...rest } = character;
  const running = (cast ?? []).filter((spell) => !over(spell.endsAt));
  const companions = (before ?? []).filter((kept) => !over(kept.endsAt));
  const next: Character = { ...rest, longEffects: character.longEffects.filter((effect) => !over(effect.endsAt)), ...(companions.length > 0 ? { companions } : {}), ...(running.length > 0 ? { running } : {}) };
  next.hp = Math.min(next.hp, hitPointMaximum(sheetOf(next, content), next.longEffects));
  return next;
}

/**
 * Regenerate between fights: the Hit Points of the minutes that have passed
 * since they were last counted, up to the end of the spell's hour.
 */
function regrown(character: Character, now: number, content: Content): Character {
  const running = character.longEffects.find((effect) => effect.id === 'regenerate');
  if (running?.id !== 'regenerate' || running.endsAt === undefined) return character;
  const from = running.counted ?? running.endsAt - LONG_EFFECT_MINUTES.regenerate;
  const upTo = Math.min(now, running.endsAt);
  if (upTo <= from) return character;
  const { character: healed } = mend(character, content, (upTo - from) * REGENERATE_A_MINUTE);
  return { ...healed, longEffects: healed.longEffects.map((effect) => (effect.id === 'regenerate' ? { ...effect, counted: upTo } : effect)) };
}

/** A rest ends what lasts no longer than the rest: conditions of that span, and Antitoxin. */
function sleepOff(next: Character, spans: readonly ConditionSpan[]): ConditionId[] {
  next.longEffects = next.longEffects.filter((effect) => effect.id !== 'antitoxin');
  return relieve(next, (condition) => spans.includes(condition.ends)).map((condition) => condition.id);
}

export class RestError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'RestError';
  }
}

/** Combined slot levels Arcane Recovery or Natural Recovery brings back: half the level, rounded up. */
export function arcaneRecoveryBudget(level: number): number {
  return Math.ceil(level / 2);
}

/** Features that recover spell slots on a Short Rest once per Long Rest, with the resource that counts the use. */
const SLOT_RECOVERY = [
  { feature: 'arcane-recovery', resource: 'arcane-recovery', name: 'Arcane Recovery' },
  { feature: 'natural-recovery', resource: 'natural-recovery-rest', name: 'Natural Recovery' },
] as const;
/** What the character's slot recovery can bring back together: half its level in the class that has it. */
export const slotRecoveryBudget = (sheet: CharacterSheet, entry: (typeof SLOT_RECOVERY)[number]): number => arcaneRecoveryBudget(levelIn(sheet, entry.feature === 'arcane-recovery' ? 'wizard' : 'druid'));
/** Slots of this level and lower can be recovered. */
export const SLOT_RECOVERY_MAX_LEVEL = 5;

/** The slot recovery feature the character has and has not used since the last Long Rest. */
export function slotRecoveryOf(character: Character, sheet: CharacterSheet): (typeof SLOT_RECOVERY)[number] | undefined {
  return SLOT_RECOVERY.find((entry) => sheet.features.includes(entry.feature) && (character.resourcesUsed[entry.resource] ?? 0) < 1);
}

/** The slots worth recovering on this Short Rest: the highest expended ones the budget covers. Empty without such a feature. */
export function suggestSlotRecovery(character: Character, content: Content): number[] {
  const sheet = sheetOf(character, content);
  const feature = slotRecoveryOf(character, sheet);
  if (!feature) return [];
  const levels: number[] = [];
  let budget = slotRecoveryBudget(sheet, feature);
  const spent = [...character.slotsUsed];
  for (let level = Math.min(spent.length, SLOT_RECOVERY_MAX_LEVEL); level >= 1; level -= 1) {
    while (level <= budget && (spent[level - 1] ?? 0) > 0) {
      levels.push(level);
      spent[level - 1]! -= 1;
      budget -= level;
    }
  }
  return levels;
}

/** Dice a feature rolls at the end of a Long Rest and keeps for the day: the feature and the sides of each die. */
const DAY_DICE: ReadonlyArray<readonly [FeatureId, readonly number[]]> = [
  // Greater Portent: a third die.
  ['greater-portent', [20, 20, 20]],
  ['portent', [20, 20]],
  ['cosmic-omen', [6]],
];

/** Celestial Resilience: a Celestial Warlock ends a rest with Temporary Hit Points, its level + its Charisma modifier. */
function celestialResilience(next: Character, sheet: CharacterSheet): void {
  if (sheet.features.includes('celestial-resilience')) next.tempHp = Math.max(next.tempHp, levelIn(sheet, 'warlock') + Math.max(0, sheet.abilityModifiers.cha));
}

/**
 * Gives the character Heroic Inspiration, up to what the table's rules let
 * one character hold. Returns the character with it, or nothing when it
 * already holds all it can.
 */
export function inspiredOnce(character: Character, rules: TableRules = DEFAULT_TABLE_RULES): Character | undefined {
  const held = Number(character.heroicInspiration);
  return held < rules.heroicInspirationLimit ? { ...structuredClone(character), heroicInspiration: held + 1 } : undefined;
}

/**
 * Celestial Resilience for the others who rested with the Warlock: up to five
 * get half its level + its Charisma modifier in Temporary Hit Points. An
 * Inspiring Leader gives six characters Temporary Hit Points, and a Musician
 * gives its allies Heroic Inspiration. Returns the characters that gained
 * something, changed.
 */
export function sharedRestBenefits(party: readonly Character[], content: Content, rules: TableRules = DEFAULT_TABLE_RULES): Character[] {
  const changed = new Map<string, Character>();
  const now = (c: Character): Character => changed.get(c.id) ?? c;
  const tempHp = (to: Character, amount: number): void => {
    if (now(to).tempHp < amount) changed.set(to.id, { ...structuredClone(now(to)), tempHp: amount });
  };
  for (const giver of party) {
    if (giver.dead) continue;
    const sheet = sheetOf(giver, content);
    const others = party.filter((c) => c.id !== giver.id && !c.dead);
    if (sheet.features.includes('celestial-resilience')) {
      for (const other of others.slice(0, 5)) tempHp(other, Math.floor(levelIn(sheet, 'warlock') / 2) + Math.max(0, sheet.abilityModifiers.cha));
    }
    // Inspiring Leader: its level + the modifier of the ability the feat raised, for six who watched, itself among them.
    const leading = sheet.featAbilities['inspiring-leader'];
    if (leading) for (const c of [giver, ...others].slice(0, 6)) tempHp(c, sheet.level + sheet.abilityModifiers[leading]);
    // Musician: Heroic Inspiration for as many allies as its Proficiency Bonus.
    if (sheet.feats.includes('musician')) {
      const inspired = others.flatMap((other) => inspiredOnce(now(other), rules) ?? []);
      for (const c of inspired.slice(0, sheet.proficiencyBonus)) changed.set(c.id, c);
    }
  }
  return [...changed.values()];
}

/** Opens the build choices a rest allows again, for the features the character has. */
function openRestChoices(next: Character, sheet: CharacterSheet, rest: 'short' | 'long'): void {
  const open: RestChoice[] = [];
  if (rest === 'long' && sheet.features.includes('circle-of-the-land-spells')) open.push('landType');
  if (sheet.features.includes('fiendish-resilience')) open.push('fiendishResilience');
  if (rest === 'long' && sheet.features.includes('primal-companion')) open.push('companion');
  // Weapon drills: one of the Weapon Mastery choices can change.
  if (rest === 'long' && classesOf(next.build).some((part) => (part.weaponMasteries?.length ?? 0) > 0)) open.push('weaponMasteries');
  // Boon of Energy Resistance: both damage types can change.
  if (rest === 'long' && sheet.energyResistances) open.push('energyResistances');
  // Spell Mastery: a study of the spellbook replaces one of the two spells.
  if (rest === 'long' && sheet.features.includes('spell-mastery')) open.push('spellMastery');
  if (open.length > 0) next.restChoices = open;
  else delete next.restChoices;
}

/** The build with a rest's choice made anew, in the class it belongs to. */
function rechosen(build: CharacterBuild, field: RestChoice, value: CharacterBuild[RestChoice]): CharacterBuild {
  if (!build.classes?.length || field === 'energyResistances') return { ...build, [field]: value };
  if (field !== 'weaponMasteries') {
    const part = classesOf(build).find((entry) => entry[field] !== undefined) ?? build;
    return withPart(build, { ...part, [field]: value });
  }
  let at = 0;
  const all = (value ?? []) as string[];
  const parts = classesOf(build);
  return parts.reduce((whole, part, index) => {
    const count = part.weaponMasteries?.length ?? 0;
    const own = all.slice(at, index === parts.length - 1 ? undefined : at + count);
    at += count;
    return count > 0 || own.length > 0 ? withPart(whole, { ...part, weaponMasteries: own }) : whole;
  }, build);
}

/** The lists of which a Long Rest changes one entry and leaves the others. */
const ONE_A_REST = [
  ['weaponMasteries', 'Weapon Mastery choice'],
  ['spellMastery', 'Spell Mastery spell'],
] as const;

/**
 * Makes the build choices a rest opened: a Circle of the Land Druid picks its
 * land after a Long Rest, a Fiend Warlock its Fiendish Resilience after any
 * rest, one who has Weapon Mastery swaps one of its weapons after a Long Rest, a
 * Boon of Energy Resistance takes two damage types anew after one, and a Wizard
 * with Spell Mastery replaces one of its two spells. Of a character of several
 * classes, "weaponMasteries" are those of all of them, in the order of the classes.
 */
export function changeRestChoices(character: Character, content: Content, choices: Partial<Pick<CharacterBuild, RestChoice>>): Character {
  const next = structuredClone(character);
  const made = (Object.keys(choices) as RestChoice[]).filter((field) => choices[field] !== undefined);
  if (made.length === 0) throw new RestError('no-rest-choice', 'Name the choice to change');
  for (const field of made) {
    if (!character.restChoices?.includes(field)) throw new RestError('no-rest-choice', `${field} can be chosen again after a rest, once`);
    next.build = rechosen(next.build, field, choices[field]);
  }
  for (const [field, what] of ONE_A_REST) {
    const fresh = (choices[field] ?? []).filter((entry) => !classesOf(character.build).some((part) => part[field]?.includes(entry)));
    if (fresh.length > 1) throw new RestError('bad-rest-choice', `A Long Rest changes one ${what}, not more`);
  }
  const issues = validateBuild(next.build, content).filter((issue) => (made as string[]).includes(issue.field));
  if (issues.length > 0) throw new RestError('bad-rest-choice', issues.map((issue) => issue.message).join('; '));
  const left = (character.restChoices ?? []).filter((field) => !made.includes(field));
  if (left.length > 0) next.restChoices = left;
  else delete next.restChoices;
  return next;
}

/**
 * Fast Crafting: a Crafter makes one item after a Long Rest, with Artisan's
 * Tools it is proficient with and carries. The item lasts until its next
 * Long Rest.
 */
export function fastCraft(character: Character, content: Content, item: string): Character {
  if (!character.crafting?.open) throw new RestError('no-crafting', 'Fast Crafting makes one item after a Long Rest');
  const options = fastCraftingOptions(character, sheetOf(character, content));
  if (!options.includes(item)) {
    throw new RestError('bad-crafting', options.length > 0 ? `The character's tools make: ${options.join(', ')}` : "The character carries none of the Artisan's Tools it is trained with");
  }
  const next = structuredClone(character);
  addItems(next.inventory, [{ index: item, count: 1 }]);
  next.crafting = { item };
  return next;
}

/** What copying a Spell Scroll into a spellbook is about to take: the scroll, the coins, the time and the check that decides it. */
export interface ScrollCopying {
  scroll: Scroll;
  /** What the scroll is called: "Spell Scroll (Fireball)". */
  item: string;
  gp: number;
  minutes: number;
  /** The Intelligence (Arcana) check: 10 plus the level of the spell. */
  dc: number;
}

/**
 * A Wizard sets out to copy the spell of a Spell Scroll into its spellbook.
 * `key` names the scroll in the bag ("spell-scroll:fireball"). Throws
 * RestError when this character cannot copy this scroll; nothing is spent yet.
 */
export function copyingScroll(character: Character, content: Content, key: string): ScrollCopying {
  const held = character.inventory.find((item) => itemKey(item) === key && item.count > 0);
  const scroll = held ? scrollOf(held, content) : undefined;
  if (!held || !scroll) throw new RestError('unknown-item', `${character.build.name} carries no Spell Scroll by the key "${key}"`);
  const copy = scrollCopy(character, scroll);
  if (!copy) {
    throw new RestError(
      'no-spellbook',
      !classesOf(character.build).some((part) => part.classId === 'wizard') ? 'Only a Wizard copies spells into a spellbook' : scroll.level < 1 ? 'A spellbook holds spells of level 1 or higher: a cantrip is not copied into it' : `${scroll.name} is not a Wizard spell`,
    );
  }
  if (copy.bar === 'known') throw new RestError('spell-known', `${scroll.name} is in the spellbook already`);
  if (copy.bar === 'level') throw new RestError('spell-level', `${character.build.name} has no spell slots of level ${scroll.level} yet: ${scroll.name} cannot be copied`);
  if (copy.bar === 'gold') throw new RestError('no-gold', `Copying ${scroll.name} costs ${copy.gp} GP: ${character.build.name} has ${coinsText(character.gp)}`);
  return { scroll, item: itemTitle(held, content), gp: copy.gp, minutes: scroll.level * COPY_MINUTES_PER_LEVEL, dc: copy.dc };
}

/**
 * The copying is done. The scroll is gone and the inks are paid for whether
 * the check held or not; with `success` the spell is in the spellbook, to be
 * prepared like any other from the next change of prepared spells on.
 */
export function copyScroll(character: Character, content: Content, key: string, success: boolean): Character {
  const { scroll, gp } = copyingScroll(character, content, key);
  const next = structuredClone(character);
  const ref = itemRef(key);
  next.inventory = next.inventory.map((item) => (itemKey(item) === itemKey(ref) ? { ...item, count: item.count - 1 } : item)).filter((item) => item.count > 0);
  next.gp = coins(next.gp - gp);
  if (success) {
    const wizard = classPart(next.build, 'wizard');
    next.build = withPart(next.build, { ...wizard, copiedSpells: [...(wizard.copiedSpells ?? []), scroll.spell] });
  }
  return next;
}

/** Takes one of an item out of the pack, if there is one. */
function takeOne(next: Character, index: string | undefined): boolean {
  const held = next.inventory.find((entry) => entry.index === index && entry.count > 0);
  if (!held) return false;
  held.count -= 1;
  next.inventory = next.inventory.filter((entry) => entry.count > 0);
  return true;
}

/** Yesterday's Fast Crafting item falls apart, and a Crafter can make another. */
function openCrafting(next: Character, sheet: CharacterSheet): void {
  takeOne(next, next.crafting?.item);
  if (sheet.feats.includes('crafter')) next.crafting = { open: true };
  else delete next.crafting;
}

function wake(character: Character): void {
  // A stable character at 0 Hit Points comes round with 1 Hit Point before resting.
  if (character.hp <= 0) character.hp = 1;
  character.deathSaves = { successes: 0, failures: 0 };
}

/**
 * Changes the prepared spells, which a rest allows once: any of them after a
 * Long Rest (one of them for a Paladin or a Ranger), one of them after a Short
 * Rest with the Wizard's Memorize Spell.
 * `classId`: of a character of several classes, whose spells they are. `spells` is the full new list, checked against the same rules as character
 * creation; always-prepared spells are not part of it.
 */
export function changePreparedSpells(character: Character, content: Content, spells: readonly string[], classId: ClassId = character.build.classId): Character {
  const open = spellChanges(character);
  const mine = open.find((entry) => entry.classId === classId);
  if (!mine) {
    throw new RestError('no-spell-change', 'Prepared spells can be changed after a Long Rest, before a spell slot is spent');
  }
  const part = classPart(character.build, classId);
  const before = part.preparedSpells ?? [];
  if (mine.how === 'one' && before.filter((index) => !spells.includes(index)).length > 1) {
    throw new RestError('one-spell', 'Only one prepared spell can be replaced now');
  }
  const next = structuredClone(character);
  next.build = withPart(next.build, { ...part, preparedSpells: [...spells] });
  const issues = validateBuild(next.build, content).filter((issue) => issue.field === 'preparedSpells' && (issue.classId ?? next.build.classId) === classId);
  if (issues.length > 0) throw new RestError('bad-prepared-spells', issues.map((issue) => issue.message).join('; '));
  // Another class of the character may still change its own.
  if (open.length > 1) next.spellChanged = [...(next.spellChanged ?? []), classId];
  else {
    delete next.spellChange;
    delete next.spellChanged;
  }
  return next;
}

/** The classes of a build that change prepared spells with a Long Rest, and how many: all of them, or one. */
function preparers(build: CharacterBuild): Array<{ classId: ClassId; how: 'all' | 'one' }> {
  return classesOf(build).flatMap((part) => {
    const casting = castingAt(part.classId, part.level, part.subclassId);
    return casting && casting.preparedSpells > 0 && casting.preparation !== 'level-up' ? [{ classId: part.classId, how: casting.preparation === 'long-rest-one' ? ('one' as const) : ('all' as const) }] : [];
  });
}

/** The classes whose prepared spells the character may change now, each with how many. */
export function spellChanges(character: Pick<Character, 'build' | 'spellChange' | 'spellChanged'>): Array<{ classId: ClassId; how: 'all' | 'one' }> {
  const { build, spellChange } = character;
  if (!spellChange) return [];
  if (!build.classes?.length) return [{ classId: build.classId, how: spellChange }];
  const open = preparers(build);
  // Memorize Spell, after a Short Rest: one spell, and the Wizard's.
  const rested = spellChange === 'one' && open.some((part) => part.how === 'all') ? open.filter((part) => part.classId === 'wizard').map((part) => ({ ...part, how: 'one' as const })) : open;
  return rested.filter((part) => !character.spellChanged?.includes(part.classId));
}

/**
 * A Short Rest: spend Hit Point Dice to heal, and recover the features that
 * return on a Short Rest. A Wizard can use Arcane Recovery once per Long Rest.
 */
export function shortRest(character: Character, content: Content, rng: Rng, choices: ShortRestChoices = {}): RestResult {
  if (character.dead) throw new RestError('dead', 'A dead character cannot rest');
  const sheet = sheetOf(character, content);
  const next = structuredClone(character);
  wake(next);
  const barren = unrested(character);
  if (barren) return barren;
  const attuned = settleAttunement(next).map((key) => itemTitle(key, content));
  // One that regains no Hit Points spends no Hit Point Dice either.
  const withered = cursedBy(next, 'noHealing');
  const hpMax = withered ? next.hp : hitPointMaximum(sheet, next.longEffects);

  const wanted = choices.hitDice ?? 0;
  if (!Number.isInteger(wanted) || wanted < 0) throw new RestError('bad-hit-dice', 'Hit Dice to spend must be a whole number');
  const available = sheet.level - next.hitDiceSpent;
  if (wanted > available) {
    throw new RestError('no-hit-dice', `Only ${available} Hit Point ${available === 1 ? 'Die' : 'Dice'} left`);
  }
  const hitDiceRolls: number[] = [];
  const hpBefore = next.hp;
  const mods = characterModifiers(character, content);
  // A Periapt of Wound Closure doubles what a Hit Point Die restores.
  const boost = traitOf(mods, 'healing-boost') ? 2 : 1;
  const dice = hitDiceOf(sheet);
  for (let spent = 0; spent < wanted && next.hp < hpMax; spent += 1) {
    const roll = Math.max(1, rng.die(dice[next.hitDiceSpent]!) + sheet.abilityModifiers.con) * boost;
    hitDiceRolls.push(roll);
    next.hitDiceSpent += 1;
    next.hp = Math.min(hpMax, next.hp + roll);
  }
  // What mends its wearer by the hour does so through the rest: a Ring of Regeneration.
  for (const mend of mods.mends ?? []) next.hp = Math.min(hpMax, next.hp + rollDice(mend.dice, rng).total);

  const resourcesRecovered: Record<string, number> = {};
  for (const [id, amount] of Object.entries(shortRestRecovery(sheet))) {
    const used = next.resourcesUsed[id] ?? 0;
    if (sheet.resourcesMax[id] === undefined || used <= 0) continue;
    const back = amount === 'all' ? used : Math.min(used, amount);
    next.resourcesUsed[id] = used - back;
    resourcesRecovered[id] = back;
  }

  // Sorcerous Restoration: Sorcery Points up to half the Sorcerer level come back, once per Long Rest.
  const pointsUsed = next.resourcesUsed['sorcery-points'] ?? 0;
  if (sheet.features.includes('sorcerous-restoration') && pointsUsed > 0 && (next.resourcesUsed['sorcerous-restoration'] ?? 0) < 1) {
    const back = Math.min(pointsUsed, Math.floor(levelIn(sheet, 'sorcerer') / 2));
    next.resourcesUsed['sorcery-points'] = pointsUsed - back;
    next.resourcesUsed['sorcerous-restoration'] = 1;
    resourcesRecovered['sorcery-points'] = back;
  }

  const slotsRecovered: number[] = [];
  // Pact Magic: every slot returns.
  const pact = sheet.spellcasting?.pact;
  if (pact) {
    // Beside another casting class, as many as were spent at their level.
    const back = Math.min(pact.slots, Math.max(0, next.slotsUsed[pact.level - 1] ?? 0));
    if (back > 0) next.slotsUsed[pact.level - 1]! -= back;
    slotsRecovered.push(...Array<number>(back).fill(pact.level));
  } else if (CLASSES[sheet.classId].pactMagic) {
    next.slotsUsed = next.slotsUsed.map((used, index) => {
      for (let n = 0; n < used; n += 1) slotsRecovered.push(index + 1);
      return Math.min(0, used);
    });
  }
  const recovery = choices.slotRecovery ?? [];
  if (recovery.length > 0) {
    const feature = slotRecoveryOf(next, sheet);
    if (!feature) {
      const has = SLOT_RECOVERY.find((entry) => sheet.features.includes(entry.feature));
      if (!has) throw new RestError('no-arcane-recovery', `${sheet.name} has no feature that recovers spell slots on a Short Rest`);
      throw new RestError('arcane-recovery-used', `${has.name} was already used since the last Long Rest`);
    }
    const budget = slotRecoveryBudget(sheet, feature);
    const total = recovery.reduce((sum, level) => sum + level, 0);
    if (recovery.some((level) => !Number.isInteger(level) || level < 1 || level > SLOT_RECOVERY_MAX_LEVEL)) {
      throw new RestError('bad-slot-level', `${feature.name} recovers slots of level 1 to ${SLOT_RECOVERY_MAX_LEVEL}`);
    }
    if (total > budget) throw new RestError('over-budget', `${feature.name} can recover ${budget} combined slot level(s)`);
    for (const level of recovery) {
      const used = next.slotsUsed[level - 1] ?? 0;
      if (used <= 0) throw new RestError('slot-not-spent', `No expended level ${level} slot to recover`);
      next.slotsUsed[level - 1] = used - 1;
      slotsRecovered.push(level);
    }
    next.resourcesUsed[feature.resource] = 1;
  }

  // Memorize Spell: the Wizard may swap one prepared spell for another from the spellbook.
  if (sheet.features.includes('memorize-spell') && !next.spellChange) next.spellChange = 'one';
  openRestChoices(next, sheet, 'short');
  celestialResilience(next, sheet);

  return { character: next, hitDiceRolls, hpRegained: next.hp - hpBefore, slotsRecovered, resourcesRecovered, conditionsEnded: sleepOff(next, ['short']), ...(attuned.length > 0 ? { attuned } : {}), ...(withered ? { cursed: withered } : {}) };
}

/** The name of the curse on the character that does this, when one does. */
const cursedBy = (character: Pick<Character, 'curses'>, what: 'noHealing' | 'noRest'): string | undefined => {
  const curse = character.curses?.find((held) => CURSES[held.id][what]);
  return curse && CURSES[curse.id].name;
};

/** A rest that gives nothing, for one under a curse that takes rests away: the character as it was. */
function unrested(character: Character): RestResult | undefined {
  const cursed = cursedBy(character, 'noRest');
  return cursed ? { character: structuredClone(character), hitDiceRolls: [], hpRegained: 0, slotsRecovered: [], resourcesRecovered: {}, conditionsEnded: [], cursed } : undefined;
}

/**
 * A Long Rest: all Hit Points, Hit Point Dice, spell slots and feature uses
 * return. Temporary Hit Points and lasting spells such as Mage Armor and Aid
 * end. A character who prepares spells after a Long Rest may then change them
 * (`changePreparedSpells`): all of them, one for a Paladin or a Ranger, none
 * for the classes that change a spell when they gain a level.
 */
export function longRest(character: Character, content: Content, rng: Rng = cryptoRng(), rules: TableRules = DEFAULT_TABLE_RULES, until?: number): RestResult {
  if (character.dead) throw new RestError('dead', 'A dead character cannot rest');
  const sheet = sheetOf(character, content);
  const next = structuredClone(character);
  wake(next);
  const barren = unrested(character);
  if (barren) return barren;
  const withered = cursedBy(next, 'noHealing');
  const attuned = settleAttunement(next).map((key) => itemTitle(key, content));
  const hpBefore = next.hp;
  const slotsRecovered = next.slotsUsed.flatMap((used, index) => Array.from({ length: Math.max(0, used) }, () => index + 1));
  // What takes more than this Long Rest to come back stays spent, and counts the rest off.
  const waiting = Object.entries(next.waits ?? {}).flatMap(([id, rests]): Array<[string, number, number]> => (rests > 1 ? [[id, rests - 1, next.resourcesUsed[id] ?? 0]] : []));
  const resourcesRecovered = Object.fromEntries(Object.entries(next.resourcesUsed).filter(([id, used]) => used > 0 && !isGearUse(id) && !waiting.some(([kept]) => kept === id)));
  // Where a clock runs (`until`: the minute the rest is over), what has not run out by then stays: Heroes' Feast lasts a day.
  next.longEffects = until === undefined ? [] : next.longEffects.filter((effect) => effect.endsAt !== undefined && effect.endsAt > until);
  // Without a clock the Long Rest ends the day, and what a spell made for it is gone: the berries of Goodberry.
  if (until === undefined) next.inventory = next.inventory.filter((item) => !fades(item));
  // A night mends the creatures that stay with the character.
  // Companions are whole again, a Primal Companion that died too. What was there for a day is gone: the familiar of
  // Wild Companion, and the undead of a spell that was not cast again to keep them.
  const companions = (next.companions ?? []).flatMap(({ hp: _hurt, renewed, ...companion }) => (companion.untilRest && !renewed && companion.endsAt === undefined ? [] : [companion]));
  if (companions.length > 0) next.companions = companions;
  else delete next.companions;
  next.tempHp = 0;
  if (!withered) next.hp = hitPointMaximum(sheet, next.longEffects);
  next.hitDiceSpent = 0;
  next.slotsUsed = [];
  // Dawn comes with the rest: a magic item regains the charges its dice give, not all of them.
  const charges = regainCharges(next, next.resourcesUsed, content, rng);
  next.resourcesUsed = charges.spent;
  for (const [id, , used] of waiting) next.resourcesUsed[id] = used;
  if (waiting.length > 0) next.waits = Object.fromEntries(waiting.map(([id, rests]) => [id, rests]));
  else delete next.waits;
  if (sheet.traits.includes('resourceful')) next.heroicInspiration = inspiredOnce(next, rules)?.heroicInspiration ?? next.heroicInspiration;
  // Portent, Cosmic Omen: dice for the day; unused ones are lost.
  const kept = DAY_DICE.find(([feature]) => sheet.features.includes(feature));
  if (kept) next.portent = kept[1].map((sides) => rng.die(sides));
  else delete next.portent;
  const preparations = preparers(next.build).map((part) => part.how);
  if (preparations.length > 0) next.spellChange = preparations.includes('all') ? 'all' : 'one';
  else delete next.spellChange;
  delete next.spellChanged;
  openRestChoices(next, sheet, 'long');
  openCrafting(next, sheet);
  celestialResilience(next, sheet);
  const hpRegained = next.hp - hpBefore;
  const conditionsEnded = sleepOff(next, ['short', 'long']);
  // A Long Rest takes one level of Exhaustion off, but none from one who has not eaten or drunk since.
  const exhaustion = next.exhaustion && !(rules.provisions && (next.hunger || next.thirst)) ? exhaust(next, -1) : undefined;
  // Without a clock the Long Rest is the turn of the day; with one, midnight is (`turnOfDay`).
  const lingering = until === undefined ? dayTurns(next, sheet, rng) : [];
  return {
    character: next,
    hitDiceRolls: [],
    hpRegained,
    slotsRecovered,
    resourcesRecovered,
    conditionsEnded,
    ...(exhaustion !== undefined ? { exhaustion } : {}),
    ...(attuned.length > 0 ? { attuned } : {}),
    ...(Object.keys(charges.back).length > 0 ? { recharged: charges.back } : {}),
    ...(lingering.length > 0 ? { lingering } : {}),
    ...(withered ? { cursed: withered } : {}),
  };
}

/** A day that ended without food or without water, where the table counts provisions. */
export interface WentWithout {
  /** No food: the days in a row, and the save rolled against the hunger. From the fifth day there is none: the level comes by itself. */
  food?: { days: number; save?: { natural: number; total: number; success: boolean } };
  water?: true;
  /** The level of Exhaustion the day left the character with, where it gave any. */
  exhaustion?: number;
  dead?: true;
}

export interface DayTurn {
  character: Character;
  lingering: LingeringSave[];
  went?: WentWithout;
  /** Mummy Rot: what the day took off the Hit Point maximum, and the maximum that is left. */
  wasted?: { curse: string; lost: number; hpMax: number };
}

/** What a day's food is taken from, in this order: the berries of Goodberry are gone with the day anyway. */
const FOOD = ['goodberry', 'rations'] as const;
/** Who carries one has water for the day: it is filled along the way. */
const WATER = 'waterskin';
const HUNGER_DC = 10;
/** From this day without food on, Exhaustion comes without a save. */
const STARVING_DAYS = 5;

const fades = (item: { index: string }): boolean => itemUse(item.index)?.fades === true;

/**
 * Midnight on the game's clock for one character. A poison in the blood asks
 * for its save. Where the table counts provisions, the character eats and
 * drinks from its pack: a day without food asks for a DC 10 Constitution
 * save or gives a level of Exhaustion (from the fifth day without a save), a
 * day without water gives one. What a spell made for the day is gone with it.
 */
export function turnOfDay(character: Character, content: Content, rng: Rng = cryptoRng(), rules: TableRules = DEFAULT_TABLE_RULES): DayTurn {
  const owes = character.conditions?.some((held) => held.latent ?? held.daily) ?? false;
  const counted = rules.provisions || character.hunger !== undefined || character.thirst !== undefined;
  const wasting = character.curses?.some((curse) => CURSES[curse.id].wastes) ?? false;
  if (character.dead || !(owes || counted || wasting || character.inventory.some(fades))) return { character, lingering: [] };
  const next = structuredClone(character);
  const sheet = sheetOf(next, content);
  const lingering = dayTurns(next, sheet, rng);
  const went = rules.provisions && !next.dead ? dayFare(next, sheet, content, rng) : undefined;
  // A table that stopped counting forgets who went without.
  if (!rules.provisions) {
    delete next.hunger;
    delete next.thirst;
  }
  next.inventory = next.inventory.filter((item) => !fades(item));
  const wasted = next.dead ? undefined : waste(next, sheet, rng);
  return { character: next, lingering, ...(went ? { went } : {}), ...(wasted ? { wasted } : {}) };
}

/** A curse that wastes, as a day turns: its dice come off the Hit Point maximum, and the Hit Points follow the maximum down. */
function waste(next: Character, sheet: CharacterSheet, rng: Rng): DayTurn['wasted'] {
  let wasted: DayTurn['wasted'];
  for (const curse of next.curses ?? []) {
    const dice = CURSES[curse.id].wastes;
    if (!dice) continue;
    const lost = rollDice(dice, rng).total;
    curse.lost = (curse.lost ?? 0) + lost;
    const hpMax = Math.max(0, hitPointMaximum(sheet, next.longEffects) - wastedOf(next));
    next.hp = Math.min(next.hp, hpMax);
    wasted = { curse: CURSES[curse.id].name, lost, hpMax };
  }
  return wasted;
}

/** A save the rules roll for a character that is not asked: it sleeps, or the hour simply comes. */
function quietSave(next: Character, sheet: CharacterSheet, ability: Ability, dc: number, rng: Rng, against: readonly ConditionId[] = []): { natural: number; total: number; success: boolean } {
  const { advantage, disadvantage } = saveEdges(next, sheet, ability, against);
  const roll = rollD20(combineRollModes(advantage.length > 0, disadvantage.length > 0), rng, { rerollOnes: sheet.traits.includes('luck') });
  const total = roll.natural + sheet.savingThrows[ability];
  return { natural: roll.natural, total, success: total >= dc };
}

/** Opens the equipment packs that hold one of the things looked for: each becomes what was in it. */
function unpack(next: Character, content: Content, wanted: readonly string[]): void {
  for (const pack of [...next.inventory]) {
    const holds = content.gear?.(pack.index)?.contents;
    if (!holds?.some((item) => wanted.includes(item.index))) continue;
    next.inventory = next.inventory.filter((item) => item !== pack);
    addItems(next.inventory, holds.map(({ index, count }) => ({ index, count: count * pack.count })));
  }
}

/** The day's food and water out of the pack, and what going without costs. */
function dayFare(next: Character, sheet: CharacterSheet, content: Content, rng: Rng): WentWithout | undefined {
  const carries = (index: string): boolean => next.inventory.some((item) => item.index === index && item.count > 0);
  // An Explorer's Pack still tied up is opened when its Rations or its Waterskin are needed.
  if (!FOOD.some(carries) || !carries(WATER)) unpack(next, content, [...FOOD, WATER]);
  const ate = FOOD.some((index) => takeOne(next, index));
  const drank = carries(WATER);
  if (ate) delete next.hunger;
  else next.hunger = (next.hunger ?? 0) + 1;
  if (drank) delete next.thirst;
  else next.thirst = true;
  if (ate && drank) return undefined;
  const save = ate || next.hunger! >= STARVING_DAYS ? undefined : quietSave(next, sheet, 'con', HUNGER_DC, rng);
  const levels = (drank ? 0 : 1) + (ate || save?.success ? 0 : 1);
  const exhaustion = levels > 0 ? exhaust(next, levels) : undefined;
  return {
    ...(ate ? {} : { food: { days: next.hunger!, ...(save ? { save } : {}) } }),
    ...(drank ? {} : { water: true as const }),
    ...(exhaustion !== undefined ? { exhaustion } : {}),
    ...(next.dead ? { dead: true as const } : {}),
  };
}

/**
 * The day turns. A poison that waited for midnight asks for its save now, and
 * one that lingers asks for the day's: enough successes end it, a failure
 * costs Hit Points, also those a rest had just given back.
 */
function dayTurns(next: Character, sheet: CharacterSheet, rng: Rng): LingeringSave[] {
  const saves: LingeringSave[] = [];
  for (const held of [...(next.conditions ?? [])]) {
    const owed = held.latent ?? held.daily;
    if (!owed || next.dead || !next.conditions?.includes(held)) continue;
    const { natural, total, success } = quietSave(next, sheet, owed.ability, owed.dc, rng, [held.id]);
    const dealt = owed.damage && (!success || owed.damage.half) ? harm(next, sheet, owed.damage, success, rng) : undefined;
    if (held.daily && success) held.daily.left -= 1;
    const ended = held.latent !== undefined || (held.daily?.left ?? 1) <= 0;
    if (ended) relieve(next, (condition) => condition === held);
    saves.push({
      source: held.source,
      ability: owed.ability,
      dc: owed.dc,
      natural,
      total,
      success,
      ...(dealt ? { damage: { taken: dealt.taken, ...(owed.damage?.type ? { type: owed.damage.type } : {}), hp: next.hp, down: dealt.down, dead: next.dead } } : {}),
      ended,
    });
  }
  return saves;
}

/* ------------------------------------------------------------------ */
/* Ability checks and saving throws outside combat                      */
/* ------------------------------------------------------------------ */

/**
 * What the rules themselves give a check Advantage or Disadvantage for, where
 * whoever asks for the check names it: the attitude of the creature being
 * influenced, or the pace the party travels at.
 */
export const CHECK_GIVENS = ['friendly', 'hostile', 'fast-pace', 'normal-pace', 'slow-pace'] as const;
export type CheckGiven = (typeof CHECK_GIVENS)[number];

/** The skills of the Influence action. */
const INFLUENCE_SKILLS: readonly Skill[] = ['deception', 'intimidation', 'performance', 'persuasion', 'animal-handling'];
const GIVEN_RULES: Readonly<Record<CheckGiven, { skills: readonly Skill[]; edge: 'advantage' | 'disadvantage'; label: string }>> = {
  friendly: { skills: INFLUENCE_SKILLS, edge: 'advantage', label: 'Friendly' },
  hostile: { skills: INFLUENCE_SKILLS, edge: 'disadvantage', label: 'Hostile' },
  'fast-pace': { skills: ['perception', 'survival', 'stealth'], edge: 'disadvantage', label: 'Fast pace' },
  'normal-pace': { skills: ['stealth'], edge: 'disadvantage', label: 'Normal pace' },
  'slow-pace': { skills: ['perception', 'survival'], edge: 'advantage', label: 'Slow pace' },
};

export interface SheetCheckInput {
  /** Defaults to the skill's own ability. */
  ability?: Ability;
  skill?: Skill;
  /** The tool the check is made with, by its index. */
  tool?: string;
  dc: number;
  /** Advantage or Disadvantage the GM grants for the circumstances. */
  mode?: RollMode;
  /** A rule for the circumstances: it counts only for the skills it speaks of. */
  given?: CheckGiven;
  /** Spend Heroic Inspiration to reroll the d20 if the check fails, when there is no player to ask. */
  useInspiration?: boolean;
  /** What the roll is for, shown to the player who rolls it. */
  source?: string;
  /** Dice friends added to this one check before it is rolled. */
  aid?: readonly RollAid[];
}

export interface SheetRoll extends D20Roll {
  modifier: number;
  /** Dice and bonuses on top of the modifier, such as Tactical Mind. */
  extra: Array<{ label: string; value: number }>;
  total: number;
  dc: number;
  success: boolean;
  /** Why the roll had Advantage or Disadvantage. */
  advantage: string[];
  disadvantage: string[];
}

export interface SheetCheckResult extends SheetRoll {
  ability: Ability;
  skill?: Skill;
  tool?: string;
  /** The character after the check; it differs when a resource was spent. */
  character: Character;
}

function assertDc(dc: number): void {
  if (!Number.isInteger(dc) || dc < 1 || dc > 40) throw new RangeError(`DC must be 1-40, got ${dc}`);
}

/** The dice friends added to the roll, rolled with it. A d20 rolled again keeps them. */
function rollAid(aid: readonly RollAid[] | undefined, rng: Rng): SheetRoll['extra'] {
  return (aid ?? []).map(({ label, dice }) => ({ label, value: rollDice(dice, rng).total }));
}

const sumOf = (extra: SheetRoll['extra']): number => extra.reduce((sum, die) => sum + die.value, 0);

function gmMode(mode: RollMode | undefined, advantage: string[], disadvantage: string[]): void {
  if (mode === 'advantage') advantage.push('GM');
  if (mode === 'disadvantage') disadvantage.push('GM');
}

/**
 * Dice the character can add to a d20 Test that fell short by `miss`: a Bardic
 * Inspiration die someone gave it, then a Fiend Warlock's Dark One's Own Luck.
 * A die is spent only when it could make up what is missing.
 */
function luckyDice(next: Character, sheet: CharacterSheet, miss: number, rng: Rng): SheetRoll['extra'] {
  const extra: SheetRoll['extra'] = [];
  const inspired = next.longEffects.find((effect) => effect.id === 'inspired');
  if (miss > 0 && inspired?.id === 'inspired' && miss <= inspired.die) {
    next.longEffects = next.longEffects.filter((effect) => effect !== inspired);
    extra.push({ label: 'Bardic Inspiration', value: rng.die(inspired.die) });
  }
  const left = miss - extra.reduce((total, die) => total + die.value, 0);
  const luckUsed = next.resourcesUsed['dark-ones-own-luck'] ?? 0;
  if (left > 0 && left <= 10 && next.settings.autoDarkOnesLuck !== false && luckUsed < (sheet.resourcesMax['dark-ones-own-luck'] ?? 0)) {
    next.resourcesUsed['dark-ones-own-luck'] = luckUsed + 1;
    extra.push({ label: "Dark One's Own Luck", value: rng.die(10) });
  }
  return extra;
}

/** Skill check modifier when a skill is used with an ability other than its own. */
export function checkModifier(sheet: CharacterSheet, ability: Ability, skill?: Skill): number {
  if (!skill) return sheet.abilityModifiers[ability];
  return sheet.skills[skill] - sheet.abilityModifiers[SKILL_ABILITY[skill]] + sheet.abilityModifiers[ability];
}

/**
 * What a tool does for an ability check made with it. One who is proficient
 * with the tool adds the Proficiency Bonus, once: where the skill of the check
 * is a proficiency too, the bonus is in the number already and the tool gives
 * Advantage instead. Jack of All Trades has put half the bonus into a skill
 * the Bard is not proficient in; the tool fills it up.
 */
export function toolTraining(sheet: CharacterSheet, tool: string, skill?: Skill): { proficient: boolean; bonus: number; advantage: boolean } {
  if (!TOOLS.includes(tool)) throw new RestError('unknown-tool', `"${tool}" is not a tool`);
  if (!sheet.tools.includes(tool)) return { proficient: false, bonus: 0, advantage: false };
  if (skill && sheet.skillProficiencies.includes(skill)) return { proficient: true, bonus: 0, advantage: true };
  const counted = skill && sheet.features.includes('jack-of-all-trades') ? Math.floor(sheet.proficiencyBonus / 2) : 0;
  return { proficient: true, bonus: sheet.proficiencyBonus - counted, advantage: false };
}

/** Dice a character adds to a check that failed by no more than the die can cover. */
const CHECK_RESCUES: ReadonlyArray<{
  feature: FeatureId;
  label: string;
  resource: string;
  sides(sheet: CharacterSheet): number;
  fits(character: Character, sheet: CharacterSheet, skill?: Skill): boolean;
}> = [
  { feature: 'tactical-mind', label: 'Tactical Mind', resource: 'second-wind', sides: () => 10, fits: (character) => character.settings.autoTacticalMind },
  // Psi-Bolstered Knack: a Psionic Energy Die on a check with a skill the Soulknife is proficient in.
  {
    // (Psionic Power is a Psi Warrior's feature too, with other uses for the dice: Psychic Blades tells the Soulknife.)
    feature: 'psychic-blades',
    label: 'Psi-Bolstered Knack',
    resource: 'psionic-dice',
    sides: (sheet) => sheet.psionicDie ?? 6,
    fits: (_character, sheet, skill) => skill !== undefined && sheet.skillProficiencies.includes(skill),
  },
];

/**
 * An ability check from the character sheet, with what the sheet adds on its
 * own: Remarkable Athlete, Halfling Luck, armor that hampers Stealth, and
 * Tactical Mind on a failed check.
 */
export function characterCheck(character: Character, content: Content, input: SheetCheckInput, rng: Rng, decisions?: Decisions): SheetCheckResult {
  const ability = input.ability ?? (input.skill ? SKILL_ABILITY[input.skill] : undefined);
  if (!ability || !ABILITIES.includes(ability)) throw new Error('An ability check needs an ability or a skill');
  assertDc(input.dc);
  const sheet = sheetOf(character, content);
  const helpless = cannotAct(character);
  if (helpless) throw new RestError('helpless', `${character.build.name} is ${helpless} and cannot attempt anything`);
  const next = structuredClone(character);
  const kind: D20Kind = { on: 'check', ability, ...(input.skill ? { skill: input.skill } : {}) };
  const outside = characterModifiers(character, content);
  const given = partsFor(outside, kind);
  const own = checkModifier(sheet, ability, input.skill);
  const tool = input.tool ? { ...toolTraining(sheet, input.tool, input.skill), name: itemTitle(input.tool, content) } : undefined;
  const modifier = own + (tool?.bonus ?? 0) + totalOf(given);

  const { advantage, disadvantage } = edgesFor(outside, kind);
  gmMode(input.mode, advantage, disadvantage);
  const rule = input.given ? GIVEN_RULES[input.given] : undefined;
  if (rule && input.skill && rule.skills.includes(input.skill)) (rule.edge === 'advantage' ? advantage : disadvantage).push(rule.label);
  if (tool?.advantage) advantage.push(tool.name);
  if (input.skill === 'athletics' && sheet.features.includes('remarkable-athlete')) advantage.push('Remarkable Athlete');
  const armor = next.equipped.armor ? armorOf(next.equipped.armor, content) : undefined;
  if (input.skill === 'stealth' && armor?.stealthDisadvantage) disadvantage.push(armor.name);
  // Poisoned: Disadvantage on ability checks. Saving throws are not touched.
  disadvantage.push(...conditionsThat(next, (rule) => rule.hampers).map(title));

  const options = { rerollOnes: sheet.traits.includes('luck') };
  const mode = combineRollModes(advantage.length > 0, disadvantage.length > 0);
  // The check is its player's to roll, and Heroic Inspiration its player's to spend.
  const asked = {
    characterId: character.id,
    roll: 'check',
    ability,
    ...(input.skill ? { skill: input.skill } : {}),
    source: input.source ?? '',
    bonuses: [
      { label: ABILITY_NAMES[ability], value: sheet.abilityModifiers[ability] },
      { label: input.skill && sheet.skillExpertise.includes(input.skill) ? 'Expertise' : 'Proficiency', value: own - sheet.abilityModifiers[ability] },
      ...(tool ? [{ label: tool.name, value: tool.bonus }] : []),
      ...given,
      ...aidBonuses(input.aid),
    ].filter((bonus) => bonus.value !== 0),
    mode,
    advantage,
    disadvantage,
  } as const satisfies RollAsked;
  askToRoll(decisions, asked);
  let roll = rollD20(mode, rng, options);
  const extra: SheetRoll['extra'] = rollAid(input.aid, rng);
  const lift = sumOf(extra);
  // Reliable Talent: with a skill or a tool the Rogue is proficient in, a d20 of 9 or lower counts as a 10.
  const trained = (input.skill !== undefined && sheet.skillProficiencies.includes(input.skill)) || tool?.proficient === true;
  const reliable = trained && sheet.features.includes('reliable-talent');
  const floor = (natural: number): number => (reliable ? Math.max(10, natural) : natural);
  let total = floor(roll.natural) + modifier + lift;

  if (total < input.dc && next.heroicInspiration && askToReroll(decisions, asked, { rolls: roll.rolls, natural: roll.natural, total }, input.useInspiration === true)) {
    next.heroicInspiration = Number(next.heroicInspiration) - 1;
    roll = rollD20(mode, rng, options);
    total = floor(roll.natural) + modifier + lift;
    extra.push({ label: 'Heroic Inspiration (reroll)', value: 0 });
  }
  if (reliable && roll.natural < 10) extra.push({ label: 'Reliable Talent', value: 10 - roll.natural });

  for (const die of luckyDice(next, sheet, input.dc - total, rng)) {
    extra.push(die);
    total += die.value;
  }
  for (const rescue of CHECK_RESCUES) {
    const miss = input.dc - total;
    const sides = rescue.sides(sheet);
    const spent = next.resourcesUsed[rescue.resource] ?? 0;
    if (miss <= 0 || miss > sides || !sheet.features.includes(rescue.feature) || !rescue.fits(next, sheet, input.skill)) continue;
    const uses = sheet.resourcesMax[rescue.resource] ?? 0;
    if (spent >= uses) continue;
    // Tactical Mind is its player's to spend: asked first, unless they told the game to use it unasked.
    if (rescue.feature === 'tactical-mind' && asksFirst(next.settings, 'autoTacticalMind') && !askToReact(decisions, character.id, { id: 'autoTacticalMind', when: 'failed', target: character.build.name, left: uses - spent, test: { roll: 'check', ...(input.skill ? { skill: input.skill } : { ability }), source: '', total, dc: input.dc } })) continue;
    const bonus = rng.die(sides);
    extra.push({ label: rescue.label, value: bonus });
    total += bonus;
    // The use is spent only when the die turns the check into a success.
    if (total >= input.dc) next.resourcesUsed[rescue.resource] = spent + 1;
  }

  return {
    ...roll,
    modifier,
    extra,
    total,
    dc: input.dc,
    success: total >= input.dc,
    advantage,
    disadvantage,
    ability,
    ...(input.skill ? { skill: input.skill } : {}),
    ...(input.tool ? { tool: input.tool } : {}),
    character: next,
  };
}

export interface SheetSaveInput {
  ability: Ability;
  dc: number;
  mode?: RollMode;
  /** Conditions a failure would impose; some species have Advantage against them. */
  against?: readonly ConditionId[];
  /** What a failure does: the rules apply it as soon as the save is rolled. */
  onFail?: SaveConsequence;
  /** What the roll is against, shown to the player who rolls it. */
  source?: string;
  /** Dice friends added to this one save before it is rolled. */
  aid?: readonly RollAid[];
}

/** What a saving throw's consequence did to the character. */
export interface SaveOutcome {
  damage?: {
    /** The dice as rolled, before halving. */
    rolled: number;
    /** What the character lost after a halving success and Resistance. */
    taken: number;
    type?: DamageType;
    resisted: boolean;
    /** Hit Points left. */
    hp: number;
    down: boolean;
    dead: boolean;
  };
  /** The condition a failure gave. `applied` is false when the character is immune or already had it for as long. `hours` when dice decided them. */
  condition?: { id: ConditionId; ends: ConditionSpan; applied: boolean; immune: boolean; hours?: number };
  /** Conditions that came with it and hold while it does. */
  also?: ConditionId[];
  /** Exhaustion a failure gave: the level the character has now, and whether it was the sixth. */
  exhaustion?: { level: number; dead: boolean };
  /**
   * The effect asked for the save again turn after turn, and outside a fight
   * that is over within the minute: it was played out at once. `conditions`
   * held for those rounds and are gone again.
   */
  played?: { rounds: number; failures: number; damage: number; conditions: ConditionId[]; hp: number; down: boolean; dead: boolean };
}

export interface SheetSaveResult extends SheetRoll {
  ability: Ability;
  /** The character after the save; it differs when a die or a use was spent, or when the save had a consequence. */
  character: Character;
  /** With `onFail`: what happened to the character. Empty when a success spared it everything. */
  outcome?: SaveOutcome;
}

type SaveDamage = NonNullable<SaveConsequence['damage']>;

/** The dice of a save's damage against the character: half on a success, half again with Resistance. */
function harm(next: Character, sheet: CharacterSheet, damage: SaveDamage, success: boolean, rng: Rng): { rolled: number; taken: number; resisted: boolean; down: boolean } {
  const rolled = rollDice(damage.dice, rng).total;
  const resisted = damage.type !== undefined && sheet.resistances.includes(damage.type);
  const taken = Math.max(0, Math.floor(Math.floor(rolled / (success ? 2 : 1)) / (resisted ? 2 : 1)));
  return { rolled, taken, resisted, down: wound(next, sheet, taken) };
}

/** The save as it was made, for what follows from it. */
interface SaveMade {
  ability: Ability;
  dc: number;
  total: number;
  success: boolean;
  /** The same save once more, rolled by the rules. */
  again(): boolean;
}

/** A minute is ten rounds; damage that keeps coming goes on until the saves are made or the character drops. */
const MINUTE_ROUNDS = 10;
const PLAYED_ROUNDS = 100;

/**
 * Applies what a saving throw was about. Damage comes first, half of it on a
 * success when the effect says so. A failure then gives the condition, with
 * whatever holds while it does. Saves repeated turn by turn are played out
 * here, because outside a fight nobody acts between them; saves repeated day
 * by day stay on the condition for the Long Rests to come.
 */
function suffer(next: Character, sheet: CharacterSheet, consequence: SaveConsequence, save: SaveMade, source: string, rng: Rng): SaveOutcome {
  const outcome: SaveOutcome = {};
  const { damage, condition, repeat } = consequence;
  if (damage && (!save.success || damage.half)) {
    const dealt = harm(next, sheet, damage, save.success, rng);
    outcome.damage = { rolled: dealt.rolled, taken: dealt.taken, ...(damage.type ? { type: damage.type } : {}), resisted: dealt.resisted, hp: next.hp, down: dealt.down, dead: next.dead };
  }
  if (save.success || next.dead) return outcome;
  if (consequence.exhaustion) {
    outcome.exhaustion = { level: exhaust(next, consequence.exhaustion), dead: next.dead };
    if (next.dead) return outcome;
  }
  const immune = condition !== undefined && sheet.conditionImmunities.includes(condition);
  // What comes with the condition holds while it does: nothing of it reaches a creature the condition cannot touch.
  const riders = immune ? [] : (consequence.also ?? []).filter((rider) => save.dc - save.total >= (rider.by ?? 0) && !sheet.conditionImmunities.includes(rider.id));
  if (condition && immune) {
    outcome.condition = { id: condition, ends: 'short', applied: false, immune };
  } else if (repeat?.every === 'turn') {
    let successes = 0;
    let failures = 0;
    let dealt = 0;
    let rounds = 0;
    const up = next.hp > 0;
    // Damage stops coming once the character is down; a condition runs its minute either way.
    while (successes < repeat.successes && rounds < (condition ? MINUTE_ROUNDS : PLAYED_ROUNDS) && (next.hp > 0 || !repeat.damage) && !next.dead) {
      rounds += 1;
      if (save.again()) successes += 1;
      else {
        failures += 1;
        if (repeat.damage) dealt += harm(next, sheet, { dice: repeat.damage, ...(damage?.type ? { type: damage.type } : {}) }, false, rng).taken;
      }
    }
    if (rounds > 0) outcome.played = { rounds, failures, damage: dealt, conditions: condition ? [condition, ...riders.map((rider) => rider.id)] : [], hp: next.hp, down: up && next.hp === 0, dead: next.dead };
  } else if (condition) {
    const hours = typeof consequence.hours === 'string' ? rollDice(consequence.hours, rng).total : (consequence.hours ?? 1);
    const daily = repeat?.every === 'day' ? { ability: save.ability, dc: save.dc, left: repeat.successes, ...(repeat.damage ? { damage: { dice: repeat.damage, ...(damage?.type ? { type: damage.type } : {}) } } : {}) } : undefined;
    // What asks for a save every day lasts until the saves are made.
    const ends = daily ? 'cure' : spanOf(hours);
    const applied = afflict(next, sheet, { id: condition, source, ends, ...(consequence.slows ? { slows: true } : {}), ...(daily ? { daily } : {}) });
    outcome.condition = { id: condition, ends, applied, immune, ...(typeof consequence.hours === 'string' ? { hours } : {}) };
    const came = riders.filter((rider) => afflict(next, sheet, { id: rider.id, source, ends, rides: condition, ...(rider.wakes ? { wakes: true } : {}) })).map((rider) => rider.id);
    if (came.length > 0) outcome.also = came;
  }
  return outcome;
}

/** Advantage and Disadvantage the sheet and the circumstances give a saving throw. */
function saveEdges(character: Character, sheet: CharacterSheet, ability: Ability, against: readonly ConditionId[], mode?: RollMode): { advantage: string[]; disadvantage: string[] } {
  const advantage: string[] = [];
  const disadvantage: string[] = [];
  gmMode(mode, advantage, disadvantage);
  if (sheet.abilitySaveAdvantage.includes(ability)) advantage.push('Gnomish Cunning');
  if (against.some((id) => sheet.conditionSaveAdvantage.includes(id))) advantage.push('species trait');
  if (against.includes('poisoned') && character.longEffects.some((effect) => effect.id === 'antitoxin')) advantage.push('Antitoxin');
  return { advantage, disadvantage };
}

/**
 * A consequence that waits for midnight is put on the character without a
 * roll: nothing is felt until the next Long Rest asks for the save. Whatever
 * ends the Poisoned condition before then undoes it. Returns the character
 * unchanged when it is immune.
 */
export function lieInWait(character: Character, content: Content, save: { ability: Ability; dc: number; onFail: SaveConsequence; source: string }): { character: Character; taken: boolean } {
  const next = structuredClone(character);
  const { damage } = save.onFail;
  const taken = afflict(next, sheetOf(next, content), { id: 'poisoned', source: save.source, ends: 'cure', latent: { ability: save.ability, dc: save.dc, ...(damage ? { damage } : {}) } });
  return { character: next, taken };
}

/** A saving throw from the character sheet, outside combat (a trap, a poison, a hazard). */
export function characterSave(character: Character, content: Content, input: SheetSaveInput, rng: Rng, decisions?: Decisions): SheetSaveResult {
  assertDc(input.dc);
  const sheet = sheetOf(character, content);
  const against = [...(input.against ?? []), ...(input.onFail?.condition ? [input.onFail.condition] : [])];
  const { advantage, disadvantage } = saveEdges(character, sheet, input.ability, against, input.mode);
  const kind: D20Kind = { on: 'save', ability: input.ability, against };
  const outside = characterModifiers(character, content);
  const edges = edgesFor(outside, kind);
  advantage.push(...edges.advantage);
  disadvantage.push(...edges.disadvantage);
  const mode = combineRollModes(advantage.length > 0, disadvantage.length > 0);
  const given = partsFor(outside, kind);
  const own = sheet.savingThrows[input.ability];
  const modifier = own + totalOf(given);
  const options = { rerollOnes: sheet.traits.includes('luck') };
  const next = structuredClone(character);
  const again = (): boolean => rollD20(mode, rng, options).natural + modifier >= input.dc;
  const settle = (made: Pick<SheetSaveResult, 'rolls' | 'natural' | 'mode' | 'extra' | 'total'>): SheetSaveResult => {
    const success = made.rolls.length > 0 && made.total >= input.dc;
    const outcome = input.onFail ? suffer(next, sheet, input.onFail, { ability: input.ability, dc: input.dc, total: made.total, success, again }, input.source ?? '', rng) : undefined;
    return { ...made, modifier, dc: input.dc, success, advantage, disadvantage, ability: input.ability, character: next, ...(outcome ? { outcome } : {}) };
  };
  // Paralyzed, Petrified, Stunned, Unconscious: Strength and Dexterity saves fail, and no die is rolled.
  const limp = conditionsThat(character, (rule) => rule.failSaves?.includes(input.ability))[0];
  if (limp) return settle({ rolls: [], natural: 0, mode: 'normal', extra: [{ label: `${title(limp)}: fails automatically`, value: 0 }], total: 0 });
  const asked = {
    characterId: character.id,
    roll: 'save',
    ability: input.ability,
    source: input.source ?? '',
    bonuses: [
      { label: ABILITY_NAMES[input.ability], value: sheet.abilityModifiers[input.ability] },
      { label: 'Proficiency', value: own - sheet.abilityModifiers[input.ability] },
      ...given,
      ...aidBonuses(input.aid),
    ].filter((bonus) => bonus.value !== 0),
    mode,
    advantage,
    disadvantage,
  } as const satisfies RollAsked;
  askToRoll(decisions, asked);
  let helped: SheetRoll['extra'] | undefined;
  const attempt = (): Pick<SheetSaveResult, 'rolls' | 'natural' | 'mode' | 'extra' | 'total'> => {
    const roll = rollD20(mode, rng, options);
    helped ??= rollAid(input.aid, rng);
    const short = roll.natural + modifier + sumOf(helped);
    const extra = [...helped, ...luckyDice(next, sheet, input.dc - short, rng)];
    return { ...roll, extra, total: roll.natural + modifier + sumOf(extra) };
  };
  let result = attempt();
  // Heroic Inspiration: its player may roll a failed save again, and the new roll stands.
  if (result.total < input.dc && next.heroicInspiration && askToReroll(decisions, asked, { rolls: result.rolls, natural: result.natural, total: result.total }, false)) {
    next.heroicInspiration = Number(next.heroicInspiration) - 1;
    const again = attempt();
    result = { ...again, extra: [{ label: 'Heroic Inspiration (reroll)', value: 0 }, ...again.extra] };
  }
  return settle(result);
}

/* ------------------------------------------------------------------ */
/* Damage and healing outside combat                                    */
/* ------------------------------------------------------------------ */

/**
 * Damage from a trap, a fall or another hazard outside combat. Temporary Hit
 * Points go first. A character brought to 0 Hit Points is left stable and
 * unconscious rather than dying, except that damage left over that equals the
 * Hit Point maximum kills outright.
 */
export function hurt(character: Character, content: Content, amount: number, type?: DamageType): { character: Character; taken: number; down: boolean } {
  if (!Number.isInteger(amount) || amount < 0) throw new RangeError('Damage must be a whole number of 0 or more');
  const next = structuredClone(character);
  if (next.dead) return { character: next, taken: 0, down: false };
  const sheet = sheetOf(next, content);
  const taken = type !== undefined && sheet.resistances.includes(type) ? Math.floor(amount / 2) : amount;
  return { character: next, taken, down: wound(next, sheet, taken) };
}

/** Takes the Hit Points from the character itself. Damage ends what ends when the creature takes damage. Returns whether it went down. */
function wound(next: Character, sheet: CharacterSheet, amount: number): boolean {
  const absorbed = Math.min(next.tempHp, amount);
  next.tempHp -= absorbed;
  const rest = amount - absorbed;
  const overflow = Math.max(0, rest - next.hp);
  const wasUp = next.hp > 0;
  next.hp = Math.max(0, next.hp - rest);
  if (next.hp === 0 && overflow >= hitPointMaximum(sheet, next.longEffects)) next.dead = true;
  if (amount > 0) relieve(next, (condition) => condition.wakes === true);
  return wasUp && next.hp === 0;
}

/** A dead character comes back as Raise Dead leaves one: alive, with 1 Hit Point and nothing that ailed it. */
export function raiseDead(character: Character): Character {
  const { conditions: _gone, exhaustion, ...rest } = structuredClone(character);
  // One who died of Exhaustion comes back a level short of dying of it again.
  const tired = Math.min(exhaustion ?? 0, DEADLY_EXHAUSTION - 1);
  return { ...rest, ...(tired > 0 ? { exhaustion: tired } : {}), dead: false, hp: 1, tempHp: 0, deathSaves: { successes: 0, failures: 0 } };
}

/** Healing outside combat, such as a potion. Returns the Hit Points actually regained. */
export function mend(character: Character, content: Content, amount: number): { character: Character; healed: number } {
  if (!Number.isInteger(amount) || amount < 0) throw new RangeError('Healing must be a whole number of 0 or more');
  const next = structuredClone(character);
  if (next.dead || bears(next, 'noHealing')) return { character: next, healed: 0 };
  const hpMax = hitPointMaximum(sheetOf(next, content), next.longEffects);
  const before = next.hp;
  next.hp = Math.min(hpMax, next.hp + amount);
  if (next.hp > 0) next.deathSaves = { successes: 0, failures: 0 };
  return { character: next, healed: next.hp - before };
}
