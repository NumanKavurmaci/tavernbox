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

/** The teams that take turns among these groups, in order. Empty when the encounter always has the same creatures. */
export function teamsOf(creatures: readonly CreatureGroup[]): number[] {
  return [...new Set(creatures.flatMap(({ team }) => team ?? []))].sort((a, b) => a - b);
}

/** The groups that take part when this team's turn comes: its own, and those that are there every time. The first team when left out. */
export function ofTeam(creatures: readonly CreatureGroup[], team: number | undefined = teamsOf(creatures)[0]): CreatureGroup[] {
  return creatures.filter((group) => group.team === undefined || group.team === team);
}

/** How many creatures of a group take part for a party of this size. */
export function creatureCount(group: CreatureGroup, partySize: PartySize): number {
  return group.count[partySize - 1] ?? 0;
}

/**
 * How hard a fight is next to what the creature counts say, by the fights won
 * in a row before it: 0.6, 0.8 and 1, and from there a tenth more each time.
 */
const RUN_STEP = 0.1;
const runFactor = (wins: number): number => Math.min(0.6 + 0.2 * wins, 0.8 + RUN_STEP * wins);
/** More creatures than this the rules engine does not put on the map. */
const MOST_CREATURES = 12;
/** A creature of the reserve is worth no more than this share of the written fight, so that it fills a gap and does not lead. */
const RESERVE_SHARE = 0.4;

/** The wins in a row after one more fight. A lost or broken off fight takes two back, so that a party that is stuck gets further. */
export function runAfter(wins: number, won: boolean): number {
  return won ? wins + 1 : Math.max(0, wins - 2);
}

/** How many of each group, in the order of the groups, and what they are worth. */
interface Mix {
  counts: number[];
  xp: number;
}

/** Every way to put up to MOST_CREATURES creatures together from these groups. */
function mixesOf(groups: readonly CreatureGroup[]): Mix[] {
  let mixes: { counts: number[]; heads: number; xp: number }[] = [{ counts: [], heads: 0, xp: 0 }];
  for (const { monster } of groups) {
    const worth = getMonster(monster).xp;
    mixes = mixes.flatMap(({ counts, heads, xp }) =>
      Array.from({ length: MOST_CREATURES + 1 - heads }, (_, count) => ({ counts: [...counts, count], heads: heads + count, xp: xp + count * worth })),
    );
  }
  return mixes;
}

/**
 * An encounter that comes again, for a party that has won this many fights in
 * a row: every win makes it heavier than it was, by about as much as
 * `runFactor` says, and the mix stays as close to the written one as that
 * allows. The reserve fills the gaps: a lone ogre cannot become a tenth
 * harder, but a wolf can come along.
 */
export function growCreatures(written: readonly CreatureGroup[], reserve: readonly Pick<CreatureGroup, 'monster' | 'zone'>[], partySize: PartySize, wins: number): CreatureGroup[] {
  const measured = encounterXp(written, partySize);
  const light = reserve
    .filter(({ monster }) => getMonster(monster).xp <= measured * RESERVE_SHARE && !written.some((group) => group.monster === monster))
    .slice(-2)
    .map((group): CreatureGroup => ({ ...group, count: [0, 0, 0, 0] }));
  const groups = [...written, ...light];
  const counted = groups.map((group) => creatureCount(group, partySize));
  const least = Math.min(partySize === 4 ? 2 : 1, counted.reduce((sum, count) => sum + count, 0));
  const mixes = mixesOf(groups).filter(({ counts }) => {
    const own = counts.slice(0, written.length);
    return own.some((count) => count > 0) && counts.reduce((sum, count) => sum + count, 0) >= least;
  });

  /** Between two that weigh the same to the party, the one that looks most like what was written. */
  const likest = (from: readonly Mix[], factor: number): Mix => {
    const strangeness = ({ counts }: Mix) => counts.reduce((sum, count, index) => sum + Math.abs(count - counted[index]! * factor), 0);
    return from.reduce((left, right) => (strangeness(right) < strangeness(left) ? right : left));
  };
  const lightest = (from: readonly Mix[]): Mix[] => {
    const xp = Math.min(...from.map((mix) => mix.xp));
    return from.filter((mix) => mix.xp === xp);
  };
  let chosen: Mix | undefined;
  for (let win = 0; win <= wins; win += 1) {
    const heavier = mixes.filter(({ xp }) => xp > (chosen?.xp ?? 0));
    if (heavier.length === 0) break;
    const aim = measured * runFactor(win);
    const near = heavier.filter(({ xp }) => xp <= aim && xp >= aim - (measured * RUN_STEP) / 2);
    const under = heavier.filter(({ xp }) => xp <= aim);
    const best = Math.max(...under.map(({ xp }) => xp));
    chosen = likest(near.length > 0 ? near : under.length > 0 ? under.filter(({ xp }) => xp === best) : lightest(heavier), runFactor(win));
  }
  return groups.flatMap((group, index) => {
    const count = chosen?.counts[index] ?? counted[index]!;
    return count > 0 ? [{ ...group, count: [count, count, count, count] }] : [];
  });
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
