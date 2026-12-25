import { loadScenario } from '@dnd/scenarios';
import type { Game } from '../game.ts';

/**
 * A scenario can have the GM count food and fuel by hand in one record, 'kiler'.
 * A small model loses count, so the code keeps it: it says the numbers each
 * turn and takes one of each for a Long Rest.
 */
const COUNTS = /(Yemek|Food)\s*:?\s*(\d+)[,;\s]+(Yakacak|Fuel)\s*:?\s*(\d+)/i;

export interface Pantry {
  names: [string, string];
  food: number;
  fuel: number;
}

const read = (text: string | undefined): Pantry | undefined => {
  const found = COUNTS.exec(text ?? '');
  return found ? { names: [found[1]!, found[3]!], food: Number(found[2]), fuel: Number(found[4]) } : undefined;
};

/** The count as it stands: what was last recorded, or what the scenario starts with. */
export function pantry(game: Game): Pantry | undefined {
  const state = game.scenario;
  if (!state) return undefined;
  const recorded = read(state.chronicle.find(({ id }) => id === 'kiler')?.note);
  if (recorded) return recorded;
  return loadScenario(state.id, game.language).locations.map((place) => read(place.gmNotes)).find(Boolean);
}

const counts = ({ names, food, fuel }: Pantry): string => `${names[0]} ${food}, ${names[1]} ${fuel}`;

export function pantryLine(game: Game): string {
  const now = pantry(game);
  return now
    ? `\n\nThe stores now (record 'kiler'): ${counts(now)}. These are the only true numbers. A Long Rest takes one of each, by itself. When the party gains or loses food or fuel in the story, call record_world with id kiler, kind thread and the note with the new numbers.`
    : '';
}

export const emptyStores = (game: Game): boolean => {
  const now = pantry(game);
  return now !== undefined && (now.food < 1 || now.fuel < 1);
};

const ASKS = /(?<!\p{L})(kaç(?!\p{L})|ne kadar|how (much|many))/iu;
const STORES = /(yemek|yemeğ|yakacak|yakacağ|kiler|erzak|food|fuel|stores)/i;

/** Asking how much is left is not buying: the answer once opened a seller's list and gave no number. */
export const storesAsked = (line: string): boolean => ASKS.test(line) && STORES.test(line);

/** The record to write after a Long Rest, and what is left, for the players to hear. */
export function afterLongRest(game: Game): { call: { name: string; args: Record<string, unknown> }; left: string } | undefined {
  const now = pantry(game);
  if (!now) return undefined;
  const left = counts({ ...now, food: Math.max(0, now.food - 1), fuel: Math.max(0, now.fuel - 1) });
  return { call: { name: 'record_world', args: { id: 'kiler', kind: 'thread', name: 'Kiler', note: left } }, left };
}
