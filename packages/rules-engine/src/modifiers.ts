import type { Ability, AbilityScores, Skill } from './abilities.ts';
import type { ConditionId, DamageType } from './content.ts';

/**
 * Everything that reaches a creature's numbers from outside its own sheet:
 * what it wears and carries, what wears it down. A source (an item, a level
 * of Exhaustion) makes one `Modifiers`; `combine` adds the sources up; the
 * rules read the sum and never ask where a part came from. Every part keeps
 * the name its player knows it by, for the breakdown of a roll.
 *
 * A field is added here in the step that first reads it, so that nothing can
 * be set that no rule looks at.
 */

/** A number with the name of what gives it. */
export interface Named {
  label: string;
  value: number;
}

/** A d20 Test, as far as a modifier can tell one from another. */
export type D20Kind =
  /** `spell`: the attack roll of a spell. */
  | { on: 'attack'; spell?: boolean }
  /** `ability`: left out for a Death Saving Throw, the saving throw of no ability. `magic`: against a spell or another magical effect. `against`: to avoid or end these conditions. */
  | { on: 'save'; ability?: Ability; magic?: boolean; against?: readonly ConditionId[]; /** A save to keep Concentration. */ focus?: boolean }
  | { on: 'check'; ability: Ability; skill?: Skill }
  /** Initiative is a Dexterity check with a name of its own. */
  | { on: 'initiative' };

/** A named reason for Advantage or Disadvantage. */
export interface Edge {
  label: string;
  mode: 'advantage' | 'disadvantage';
  /** The rolls it is about. `attacked`: attack rolls against the creature. */
  on: 'attack' | 'attacked' | 'save' | 'check' | 'initiative';
  /** Only saves and checks of this ability. */
  ability?: Ability;
  /** Only checks of this skill. */
  skill?: Skill;
  /** Only saves against spells and other magical effects. */
  magic?: true;
  /** Only saves to avoid or end this condition. */
  against?: ConditionId;
  /** Only the attack rolls of spells. */
  spell?: true;
}

/** An ability score from outside: raised `by` so much and no further than `max`, or set `to` a score where it is lower. */
export interface ScoreChange {
  label: string;
  ability: Ability;
  by?: number;
  max?: number;
  to?: number;
}

/** Weapons of some kinds in the creature's hands: damage added to their hits, and proficiency with them. */
export interface WeaponBoon {
  label: string;
  /** The plain weapons it is about: "longbow". */
  kinds: readonly string[];
  damage?: number;
  proficient?: true;
}

/** Dice that come off the damage of some types before Resistance halves it: a Ring of Warmth. */
export interface Soak {
  label: string;
  types: readonly DamageType[];
  dice: string;
  /** It works once on each turn, whoever's turn it is: the Resistance cantrip. */
  once?: true;
}

/**
 * What a source does that no number says. Each is read in one place, where
 * its rule is.
 */
export type Trait =
  /** Difficult Terrain costs nothing extra, and nothing leaves the creature Paralyzed or Restrained: Freedom of Movement, worn. */
  | 'free-moving'
  /** A fall deals no damage. */
  | 'feather-fall'
  /** A Death Saving Throw of 9 or lower counts as a 10. */
  | 'life-preservation'
  /** A Hit Point Die restores twice what it rolls. */
  | 'healing-boost'
  /** Attack rolls against the creature have Disadvantage until it takes damage, and again from the start of its next turn; not while its Speed is 0. */
  | 'displacement'
  /** Heavy armor does not slow the creature. */
  | 'striding';

export interface Modifiers {
  /** Added to Armor Class. */
  ac?: Named[];
  /** Added to attack rolls. */
  attack?: Named[];
  /** Added to every saving throw, and to those of one ability. */
  saves?: Named[];
  saveOf?: Partial<Record<Ability, Named[]>>;
  /** Added to every ability check (Initiative too), and to those of one ability or skill. */
  checks?: Named[];
  checkOf?: Partial<Record<Ability | Skill, Named[]>>;
  /** Added to Speed, in feet. */
  speed?: Named[];
  /** Added to every d20 Test. */
  d20?: Named[];
  /** Added to the attack rolls of the creature's spells, and to the DC of the saves against them. */
  spellAttack?: Named[];
  spellDc?: Named[];
  edges?: Edge[];
  weapons?: WeaponBoon[];
  soaks?: Soak[];
  /** Each trait with the name of what gives it. */
  traits?: Partial<Record<Trait, string>>;
  /** Hit Points that come back over every hour the creature has at least 1 of them, as dice. */
  mends?: Array<{ label: string; dice: string }>;
  /** What turns Critical Hits against the creature into normal hits, by name. */
  critProof?: string[];
  /*
   * What changes the sheet itself. `sheetOf` reads these where the sheet is
   * made, so that everything worked out from a score follows: modifiers,
   * saves, Hit Points, the DC of spells.
   */
  scores?: ScoreChange[];
  resistances?: DamageType[];
  vulnerabilities?: DamageType[];
  immunities?: DamageType[];
  conditionImmunities?: ConditionId[];
  /** A Swim Speed: water does not slow the creature. */
  swims?: true;
  /** Added to the reach of Darkvision, in feet. */
  darkvision?: Named[];
}

const LISTS = ['ac', 'attack', 'saves', 'checks', 'speed', 'd20', 'spellAttack', 'spellDc', 'darkvision'] as const;
const BY_KEY = ['saveOf', 'checkOf'] as const;
/** Lists in which a thing is there or not: twice is once. */
const SETS = ['resistances', 'vulnerabilities', 'immunities', 'conditionImmunities'] as const;

/** The name Exhaustion carries in every breakdown of a roll. */
export const EXHAUSTION = 'Exhaustion';
/** The level of Exhaustion a creature dies at. */
export const DEADLY_EXHAUSTION = 6;

/**
 * The sum as it is with so many levels of Exhaustion, whatever it held of
 * them before: each level takes 2 from every d20 Test and 5 feet of Speed.
 */
export function exhausted(mods: Modifiers, level = 0): Modifiers {
  const next: Modifiers = { ...mods };
  const takes = { d20: -2 * level, speed: -5 * level };
  for (const key of ['d20', 'speed'] as const) {
    const parts = [...(mods[key] ?? []).filter((part) => part.label !== EXHAUSTION), ...(level > 0 ? [{ label: EXHAUSTION, value: takes[key] }] : [])];
    if (parts.length > 0) next[key] = parts;
    else delete next[key];
  }
  return next;
}

/** What is left of the sum where no magic item works (an Antimagic Field): the weight of Exhaustion. */
export function unaided(mods: Modifiers | undefined): Modifiers | undefined {
  const kept = (parts: readonly Named[] | undefined): Named[] => (parts ?? []).filter((part) => part.label === EXHAUSTION);
  const d20 = kept(mods?.d20);
  const speed = kept(mods?.speed);
  return d20.length + speed.length === 0 ? undefined : { ...(d20.length > 0 ? { d20 } : {}), ...(speed.length > 0 ? { speed } : {}) };
}

/**
 * What one source gives, before the source has a name: the numbers as a
 * table of rule data writes them down. `named` makes `Modifiers` of them.
 */
export interface Bonuses {
  ac?: number;
  attack?: number;
  saves?: number;
  saveOf?: Partial<Record<Ability, number>>;
  checks?: number;
  checkOf?: Partial<Record<Ability | Skill, number>>;
  speed?: number;
  d20?: number;
  spellAttack?: number;
  spellDc?: number;
  edges?: ReadonlyArray<Omit<Edge, 'label'>>;
  weapons?: ReadonlyArray<Omit<WeaponBoon, 'label'>>;
  soaks?: ReadonlyArray<Omit<Soak, 'label'>>;
  traits?: readonly Trait[];
  mends?: string;
  critProof?: true;
  scores?: ReadonlyArray<Omit<ScoreChange, 'label'>>;
  resistances?: readonly DamageType[];
  /** Damage the wearer takes twice of: a curse. Nothing lists it for the player before the item works. */
  vulnerabilities?: readonly DamageType[];
  immunities?: readonly DamageType[];
  conditionImmunities?: readonly ConditionId[];
  swims?: true;
  darkvision?: number;
}

/** The bonuses of one source under its name: every part and every edge is called what the source is called. */
export function named(label: string, bonuses: Bonuses): Modifiers {
  const mods: Modifiers = {};
  for (const key of LISTS) {
    const value = bonuses[key];
    if (value) mods[key] = [{ label, value }];
  }
  for (const key of BY_KEY) {
    const parts = Object.entries(bonuses[key] ?? {}).filter(([, value]) => value);
    if (parts.length > 0) mods[key] = Object.fromEntries(parts.map(([name, value]) => [name, [{ label, value }]]));
  }
  if (bonuses.edges?.length) mods.edges = bonuses.edges.map((edge) => ({ ...edge, label }));
  if (bonuses.weapons?.length) mods.weapons = bonuses.weapons.map((boon) => ({ ...boon, label }));
  if (bonuses.soaks?.length) mods.soaks = bonuses.soaks.map((soak) => ({ ...soak, label }));
  if (bonuses.traits?.length) mods.traits = Object.fromEntries(bonuses.traits.map((trait) => [trait, label]));
  if (bonuses.mends) mods.mends = [{ label, dice: bonuses.mends }];
  if (bonuses.scores?.length) mods.scores = bonuses.scores.map((change) => ({ ...change, label }));
  if (bonuses.critProof) mods.critProof = [label];
  for (const key of SETS) if (bonuses[key]?.length) (mods[key] as string[] | undefined) = [...bonuses[key]];
  if (bonuses.swims) mods.swims = true;
  return mods;
}

/**
 * Parts of the same name do not add up: the strongest of them counts, as two
 * effects of one name never combine.
 */
function merged(parts: readonly Named[]): Named[] {
  const byLabel = new Map<string, Named>();
  for (const part of parts) {
    const held = byLabel.get(part.label);
    if (!held || Math.abs(part.value) > Math.abs(held.value)) byLabel.set(part.label, part);
  }
  return [...byLabel.values()];
}

/** The sum of what several sources give. Only what is given is in it: nothing at all is `{}`. */
export function combine(sources: readonly Modifiers[]): Modifiers {
  const sum: Modifiers = {};
  for (const key of LISTS) {
    const parts = merged(sources.flatMap((source) => source[key] ?? []));
    if (parts.length > 0) sum[key] = parts;
  }
  for (const key of BY_KEY) {
    const names = [...new Set(sources.flatMap((source) => Object.keys(source[key] ?? {})))] as Array<Ability | Skill>;
    const lists = names.flatMap((name): Array<[string, Named[]]> => {
      const parts = merged(sources.flatMap((source) => (source[key] as Partial<Record<string, Named[]>> | undefined)?.[name] ?? []));
      return parts.length > 0 ? [[name, parts]] : [];
    });
    if (lists.length > 0) sum[key] = Object.fromEntries(lists);
  }
  const edges = new Map<string, Edge>();
  for (const edge of sources.flatMap((source) => source.edges ?? [])) edges.set(JSON.stringify(edge), edge);
  if (edges.size > 0) sum.edges = [...edges.values()];
  // The first to give a trait names it.
  const traits = Object.assign({}, ...sources.map((source) => source.traits ?? {}).reverse()) as NonNullable<Modifiers['traits']>;
  if (Object.keys(traits).length > 0) sum.traits = traits;
  // Two of one name are one, as with the numbers.
  for (const key of ['soaks', 'mends'] as const) {
    const byLabel = new Map(sources.flatMap((source): Array<{ label: string }> => source[key] ?? []).map((entry) => [entry.label, entry]));
    if (byLabel.size > 0) (sum[key] as unknown[] | undefined) = [...byLabel.values()];
  }
  for (const key of ['weapons', 'scores', 'critProof', ...SETS] as const) {
    const all = [...new Set(sources.flatMap((source): unknown[] => source[key] ?? []))];
    if (all.length > 0) (sum[key] as unknown[] | undefined) = all;
  }
  if (sources.some((source) => source.swims)) sum.swims = true;
  return sum;
}

/**
 * Ability scores with what comes from outside: first what raises a score,
 * then what sets it. An item that sets a score does nothing for a creature
 * whose score is that high without it.
 */
export function changedScores(scores: AbilityScores, changes: readonly ScoreChange[] | undefined): AbilityScores {
  if (!changes?.length) return scores;
  const next = { ...scores };
  for (const { ability, by, max = 20 } of changes) if (by) next[ability] = Math.max(next[ability], Math.min(max, next[ability] + by));
  for (const { ability, to } of changes) if (to) next[ability] = Math.max(next[ability], to);
  return next;
}

/** The name of what gives the creature the trait; undefined when nothing does. */
export const traitOf = (mods: Modifiers | undefined, trait: Trait): string | undefined => mods?.traits?.[trait];

export const totalOf = (parts: readonly Named[] | undefined): number => (parts ?? []).reduce((sum, part) => sum + part.value, 0);

/** What is added to one d20 Test, by name. */
export function partsFor(mods: Modifiers | undefined, test: D20Kind): Named[] {
  if (!mods) return [];
  const every = mods.d20 ?? [];
  if (test.on === 'attack') return [...every, ...(mods.attack ?? []), ...(test.spell ? (mods.spellAttack ?? []) : [])];
  if (test.on === 'save') return [...every, ...(mods.saves ?? []), ...(test.ability ? (mods.saveOf?.[test.ability] ?? []) : [])];
  const ability = test.on === 'initiative' ? 'dex' : test.ability;
  const skill = test.on === 'check' ? test.skill : undefined;
  return [...every, ...(mods.checks ?? []), ...(mods.checkOf?.[ability] ?? []), ...(skill ? (mods.checkOf?.[skill] ?? []) : [])];
}

/** The reasons for Advantage and Disadvantage on one d20 Test, or on an attack roll against the creature. */
export function edgesFor(mods: Modifiers | undefined, test: D20Kind | { on: 'attacked'; spell?: boolean }): { advantage: string[]; disadvantage: string[] } {
  const found = { advantage: [] as string[], disadvantage: [] as string[] };
  for (const edge of mods?.edges ?? []) {
    // Initiative is a Dexterity check: what helps those helps it, and so does what names it.
    const about = edge.on === test.on || (test.on === 'initiative' && edge.on === 'check' && !edge.skill);
    if (!about) continue;
    const ability = test.on === 'save' || test.on === 'check' ? test.ability : test.on === 'initiative' ? 'dex' : undefined;
    if (edge.ability && edge.ability !== ability) continue;
    if (edge.skill && (test.on !== 'check' || test.skill !== edge.skill)) continue;
    if (edge.magic && !(test.on === 'save' && test.magic)) continue;
    if (edge.against && !(test.on === 'save' && test.against?.includes(edge.against))) continue;
    if (edge.spell && !((test.on === 'attack' || test.on === 'attacked') && test.spell)) continue;
    found[edge.mode].push(edge.label);
  }
  return found;
}
