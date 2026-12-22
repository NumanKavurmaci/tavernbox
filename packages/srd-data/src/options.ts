import type { Ability } from './ids.ts';
import { lazyJson } from './json.ts';
import { SrdLookupError } from './raw.ts';

/**
 * Class options the 5e-bits files leave out: the Sorcerer's Metamagic options,
 * the Warlock's Eldritch Invocations (both SRD 5.2.1 content) and the Battle
 * Master's maneuvers (Player's Handbook 2024). The list in
 * ../data-extra/class-options.json was written for this project. See
 * ../NOTICE.md.
 */
export type ClassOptionKind = 'metamagic' | 'eldritch-invocation' | 'maneuver';

export interface ClassOptionDef {
  index: string;
  /** English name, as the players see it in the rulebooks. */
  name: string;
  kind: ClassOptionKind;
  /** Index of the class that offers the option. */
  class: string;
  /** Set when only one subclass offers the option. */
  subclass?: string;
  /** Metamagic only: Sorcery Points spent each time the option is used. */
  cost?: number;
  /** Invocations only: the lowest Warlock level that can pick the option. */
  minLevel?: number;
  /** Indexes of other options the character must already have. */
  requires?: string[];
  /** A prerequisite that is not another option, in the SRD's English wording. */
  requiresText?: string;
  /** True when the option can be picked more than once, each time for a different cantrip or feat. */
  repeatable?: boolean;
  /** Index of the spell the option lets the character cast without a spell slot. */
  spell?: string;
  /** Maneuvers only: what using it takes, when it isn't part of an attack or a roll. */
  action?: 'bonus' | 'reaction';
  /** Maneuvers only: the saving throw the target makes against the maneuver save DC. */
  save?: Ability;
  /** Maneuvers only: the rules in English. */
  description?: string;
}

/** One row of the Wild Magic Surge table; min and max are d100 results. */
export interface WildMagicSurgeRow {
  index: string;
  min: number;
  max: number;
  description: string;
}

export const allClassOptions = lazyJson<ClassOptionDef[]>('data-extra/class-options.json');

export function classOptionsOfKind(kind: ClassOptionKind): ClassOptionDef[] {
  return allClassOptions().filter((option) => option.kind === kind);
}

export function findClassOption(index: string): ClassOptionDef | undefined {
  return allClassOptions().find((option) => option.index === index);
}

export function getClassOption(index: string): ClassOptionDef {
  const option = findClassOption(index);
  if (!option) throw new SrdLookupError(`No "${index}" in class options`);
  return option;
}

/** The options a character of this class level may pick, ignoring `requires`. */
export function classOptionsForLevel(kind: ClassOptionKind, level: number): ClassOptionDef[] {
  return classOptionsOfKind(kind).filter((option) => (option.minLevel ?? 1) <= level);
}

/** The Wild Magic Surge table of the Wild Magic Sorcerer, in order. */
export const wildMagicSurgeTable = lazyJson<WildMagicSurgeRow[]>('data-extra/wild-magic-surge.json');

/** The row for a d100 result; 100 is the die's 00. */
export function wildMagicSurge(roll: number): WildMagicSurgeRow {
  const row = wildMagicSurgeTable().find((entry) => roll >= entry.min && roll <= entry.max);
  if (!row) throw new RangeError(`No Wild Magic Surge row for ${roll}`);
  return row;
}
