import { getMonster } from '@dnd/srd-data';
import { CHARACTER_XP_FOR_LEVEL } from './levels.ts';
import type { CreatureGroup, PartySize } from './schema.ts';

/**
 * Combat encounter budgets of the SRD 5.2.1 ("Combat Encounter Difficulty"):
 * Experience Points per character for a Low, Moderate and High encounter.
 */
export const XP_BUDGET_PER_CHARACTER: Readonly<Record<number, EncounterBudget>> = {
  1: { low: 50, moderate: 75, high: 100 },
  2: { low: 100, moderate: 150, high: 200 },
  3: { low: 150, moderate: 225, high: 400 },
  4: { low: 250, moderate: 375, high: 500 },
  5: { low: 500, moderate: 750, high: 1100 },
  6: { low: 600, moderate: 1000, high: 1400 },
  7: { low: 750, moderate: 1300, high: 1700 },
  8: { low: 1000, moderate: 1700, high: 2100 },
  9: { low: 1300, moderate: 2000, high: 2600 },
  10: { low: 1600, moderate: 2300, high: 3100 },
  11: { low: 1900, moderate: 2900, high: 4100 },
  12: { low: 2200, moderate: 3700, high: 4700 },
  13: { low: 2600, moderate: 4200, high: 5400 },
  14: { low: 2900, moderate: 4900, high: 6200 },
  15: { low: 3300, moderate: 5400, high: 7800 },
  16: { low: 3800, moderate: 6100, high: 9800 },
  17: { low: 4500, moderate: 7200, high: 11700 },
  18: { low: 5000, moderate: 8700, high: 14200 },
  19: { low: 5500, moderate: 10700, high: 17200 },
  20: { low: 6400, moderate: 13200, high: 22000 },
};

/** "over" means more than a High encounter: likely lethal unless the party avoids a straight fight. */
export type Difficulty = 'low' | 'moderate' | 'high' | 'over';

export interface EncounterBudget {
  low: number;
  moderate: number;
  high: number;
}

export interface EncounterRating {
  /** Total Experience Points of the creatures that take part. */
  xp: number;
  budget: EncounterBudget;
  difficulty: Difficulty;
}

/** The groups of an encounter that a party of this level meets. A party outside the levels it is built for meets those of the nearest one. */
export function creaturesAt(creatures: readonly CreatureGroup[], level: number): CreatureGroup[] {
  const distance = ({ levels }: CreatureGroup) => (levels ? Math.max(levels.min - level, level - levels.max, 0) : 0);
  const nearest = Math.min(...creatures.filter(({ levels }) => levels).map(distance));
  return creatures.filter((group) => !group.levels || distance(group) === nearest);
}

/** How many creatures of a group take part for a party of this size. */
export function creatureCount(group: CreatureGroup, partySize: PartySize): number {
  return group.count[partySize - 1] ?? 0;
}

export function encounterXp(creatures: readonly CreatureGroup[], partySize: PartySize): number {
  return creatures.reduce((total, group) => total + getMonster(group.monster).xp * creatureCount(group, partySize), 0);
}

/** The party's Experience Point budget for one fight: the sum over its characters, whose levels may differ. */
export function partyBudget(levels: readonly number[]): EncounterBudget {
  const total: EncounterBudget = { low: 0, moderate: 0, high: 0 };
  for (const level of levels) {
    const perCharacter = XP_BUDGET_PER_CHARACTER[level];
    if (!perCharacter) throw new RangeError(`No encounter budget for level ${level}`);
    total.low += perCharacter.low;
    total.moderate += perCharacter.moderate;
    total.high += perCharacter.high;
  }
  return total;
}

/** Rates a set of creatures against a party, by the SRD's XP budget. */
export function rateEncounter(creatures: readonly CreatureGroup[], partySize: PartySize, level: number): EncounterRating {
  const budget = partyBudget(Array.from({ length: partySize }, () => level));
  const xp = encounterXp(creatures, partySize);
  const difficulty: Difficulty = xp <= budget.low ? 'low' : xp <= budget.moderate ? 'moderate' : xp <= budget.high ? 'high' : 'over';
  return { xp, budget, difficulty };
}

/**
 * Experience for goals the GM makes up during play, per character: shares of
 * the way to the next level, so that fights and goals together carry a party
 * one level further every few sessions.
 */
export function milestoneXp(level: number): { minor: number; major: number; great: number } {
  const gap = (CHARACTER_XP_FOR_LEVEL[level + 1] ?? Number.NaN) - (CHARACTER_XP_FOR_LEVEL[level] ?? Number.NaN);
  if (level < 1 || Number.isNaN(gap)) throw new RangeError(`No next level after level ${level}`);
  const share = (part: number) => Math.max(5, Math.round((gap * part) / 5) * 5);
  return { minor: share(0.1), major: share(0.3), great: share(0.5) };
}
