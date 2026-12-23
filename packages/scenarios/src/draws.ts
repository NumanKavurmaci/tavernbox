import { findClassDef, findMagicItem } from '@dnd/srd-data';
import type { Draw, PartySize, Scenario } from './schema.ts';

/**
 * What differs from one game of a scenario to the next. A scenario may list
 * more items for a part of the story than one game uses; which of them turn up
 * is settled when the game starts, and stays settled. The server stores the
 * answer of `drawItems` and reads the scenario through `withDraws` from then on,
 * so the GM's notes and the rewards know only what is in this game.
 */

/** The items of a game by draw id, as SRD indexes. */
export type Drawn = Record<string, string[]>;

export interface DrawOptions {
  partySize: PartySize;
  /** Class indexes of the characters: items nobody could attune to come last. */
  classes?: readonly string[];
  /** Items the characters already carry: these come last as well. */
  owned?: readonly string[];
  /** A number from 0 up to 1, such as Math.random. */
  random: () => number;
}

function shuffled<T>(entries: readonly T[], random: () => number): T[] {
  const result = [...entries];
  for (let last = result.length - 1; last > 0; last--) {
    const other = Math.floor(random() * (last + 1));
    [result[last], result[other]] = [result[other]!, result[last]!];
  }
  return result;
}

/** Whether a character of one of these classes could make use of the item. */
function suits(index: string, classes: readonly string[]): boolean {
  const bond = findMagicItem(index)?.attunement;
  if (typeof bond !== 'object' || (!bond.classes && !bond.caster) || classes.length === 0) return true;
  const named: readonly string[] = bond.classes ?? [];
  return classes.some((name) => named.includes(name) || (bond.caster === true && findClassDef(name)?.spellcasting !== undefined));
}

/** Settles which items turn up in one game. No item turns up twice. */
export function drawItems(scenario: Scenario, { partySize, classes = [], owned = [], random }: DrawOptions): Drawn {
  const taken = new Set<string>();
  const drawn: Drawn = {};
  for (const draw of scenario.draws) {
    const last = (index: string) => Number(owned.includes(index)) + 2 * Number(!suits(index, classes));
    const free = shuffled(
      draw.from.map(({ index }) => index).filter((index) => !taken.has(index)),
      random,
    ).sort((a, b) => last(a) - last(b));
    drawn[draw.id] = free.slice(0, draw.count[partySize - 1]);
    for (const index of drawn[draw.id]!) taken.add(index);
  }
  return drawn;
}

/** The scenario as this game has it: each draw holds only its own items, and the rewards include them. */
export function withDraws(scenario: Scenario, drawn: Drawn = {}): Scenario {
  if (scenario.draws.length === 0) return scenario;
  const draws = scenario.draws.map((draw): Draw => ({ ...draw, from: draw.from.filter(({ index }) => drawn[draw.id]?.includes(index)) }));
  const held = (id: string) => draws.find((draw) => draw.id === id)?.from.map(({ note: _, ...item }) => item) ?? [];
  return {
    ...scenario,
    draws,
    rewards: scenario.rewards.map((reward) => (reward.draws.length === 0 ? reward : { ...reward, items: [...reward.items, ...reward.draws.flatMap(held)] })),
  };
}
