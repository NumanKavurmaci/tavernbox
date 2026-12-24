import { findPlace, type ChronicleEntry, type Scenario } from '@dnd/scenarios';
import type { ScenarioJournal } from '@dnd/shared';

/**
 * What the party has done in a scenario. The game writes it down itself as it
 * happens, so it does not hang on what the GM remembers: the GM reads it on
 * every turn, also when the log of a long game no longer fits, and the players
 * see it on their screens.
 */

/** Ways a fight ends: won, lost, or ended without a winner. `unwon` is from a game saved before results were kept. */
const RESULTS = ['won', 'lost', 'left', 'unwon'] as const;
type Result = (typeof RESULTS)[number];

export interface JournalEntry {
  kind: Result | 'fact' | 'reward' | 'place' | 'settled';
  /** Id in the scenario or, for what the scenario does not hold, the name itself. */
  id: string;
  /** Set where `id` is a name: a fight the GM made up, a place or a matter of its own. */
  own?: true;
  /** How often, when more than once. */
  times?: number;
}

const isResult = (kind: JournalEntry['kind']): kind is Result => (RESULTS as readonly string[]).includes(kind);
const same = (a: JournalEntry, b: JournalEntry): boolean => a.kind === b.kind && a.id === b.id;

/** The journal with one more entry. A fight that comes again moves to the end with its count; all else is written once. */
export function written(journal: readonly JournalEntry[], entry: JournalEntry): JournalEntry[] {
  const known = journal.find((old) => same(old, entry));
  if (!known) return [...journal, entry];
  if (!isResult(entry.kind)) return [...journal];
  return [...journal.filter((old) => old !== known), { ...known, times: (known.times ?? 1) + 1 }];
}

/** The journal of a game saved before there was one, as far as the rest of its state tells. */
export function rebuilt(state: { locationId: string; flags: readonly string[]; rewards: readonly string[] }, fought: readonly string[], won: readonly string[]): JournalEntry[] {
  return [
    ...fought.map((id): JournalEntry => ({ kind: won.includes(id) ? 'won' : 'unwon', id })),
    ...state.flags.map((id): JournalEntry => ({ kind: 'fact', id })),
    ...state.rewards.map((id): JournalEntry => ({ kind: 'reward', id })),
  ];
}

/** Free fights the GM reads about: a long sandbox has too many to list on every turn. */
const OWN_FIGHTS_TOLD = 8;

const count = (entries: readonly JournalEntry[], kind: Result, id: string): number => {
  const entry = entries.find((one) => one.kind === kind && one.id === id);
  return entry ? (entry.times ?? 1) : 0;
};

/** How the fights over one encounter went, in words. */
function results(journal: readonly JournalEntry[], id: string): string {
  const said: Record<Result, string> = { won: 'won', lost: 'lost', left: 'broken off', unwon: 'fought but not won' };
  return RESULTS.flatMap((kind) => {
    const times = count(journal, kind, id);
    return times === 0 ? [] : [`${said[kind]}${times > 1 ? ` ${times} times` : ''}`];
  }).join(', ');
}

/** The journal for the GM's turn prompt. Empty when nothing has happened yet. */
export function journalForGm(scenario: Scenario, journal: readonly JournalEntry[]): string {
  if (journal.length === 0) return '';
  const fights = journal.filter(({ kind }) => isResult(kind));
  const nameOf = (id: string): string => scenario.encounters.find((encounter) => encounter.id === id)?.name ?? id;
  const planned = [...new Set(fights.filter(({ own }) => !own).map(({ id }) => id))];
  const own = [...new Set(fights.filter((entry) => entry.own).map(({ id }) => id))].slice(-OWN_FIGHTS_TOLD);
  const ready = scenario.encounters.filter(({ again }) => again);
  const open = ready.filter(({ id }) => count(journal, 'won', id) === 0);
  const facts = journal.filter(({ kind }) => kind === 'fact').map(({ id }) => scenario.flags.find((flag) => flag.id === id)?.description ?? id);
  const names = (kind: 'place' | 'settled'): string[] =>
    journal.filter((entry) => entry.kind === kind).map(({ id }) => scenario.locations.find((location) => location.id === id)?.name ?? id);
  const last = fights.at(-1);
  const lines = [
    ...(planned.length > 0 ? [`Fights: ${planned.map((id) => `${nameOf(id)} (${id}): ${results(journal, id)}`).join('; ')}.`] : []),
    ...(own.length > 0 ? [`Other fights: ${own.map((id) => `${id}: ${results(journal, id)}`).join('; ')}.`] : []),
    ...(ready.length > 0
      ? [`Of the ${ready.length} fights that stand ready again and again, ${ready.length - open.length} won. ${open.length > 0 ? `Not won yet: ${open.map(({ name }) => name).join('; ')}.` : 'None is left unwon.'}`]
      : []),
    ...(last ? [`Last fight: ${last.own ? last.id : nameOf(last.id)}.`] : []),
    ...(facts.length > 0 ? [`Come true: ${facts.join(' ')}`] : []),
    ...(names('settled').length > 0 ? [`Settled: ${names('settled').join('; ')}.`] : []),
    ...(names('place').length > 0 ? [`Places reached: ${names('place').join(', ')}.`] : []),
  ];
  return `What the party has done. The game itself keeps this record, and it holds even where the log or somebody in the story says otherwise: never tell a thing in it as still to come, and answer from it when a player asks what is done or what is left.\n${lines.map((line) => `- ${line}`).join('\n')}`;
}

/** Somebody of the scenario the story has named to the players. */
export interface Met {
  /** Id in the scenario. */
  id: string;
  /** Where the party was when the name last came up. */
  at: string;
  /** The party has stood before them: it was where they live when they were named. */
  seen?: true;
}

/** Whether the name stands in the text by itself; a suffix goes behind an apostrophe. */
function named(text: string, name: string): boolean {
  for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
    if (!/[\p{L}\p{M}]/u.test(text[at - 1] ?? ' ') && !/[\p{L}\p{M}]/u.test(text[at + name.length] ?? ' ')) return true;
  }
  return false;
}

/** The people met so far, with those a narration names. The one named last goes last. */
export function meeting(scenario: Scenario, met: readonly Met[], narration: string, locationId: string): Met[] {
  let next = [...met];
  for (const { id, name, location } of scenario.npcs) {
    if (!named(narration, name)) continue;
    const known = next.find((one) => one.id === id);
    const seen = known?.seen || location === locationId;
    next = [...next.filter((one) => one !== known), { id, at: locationId, ...(seen ? { seen: true as const } : {}) }];
  }
  return next;
}

/**
 * What the party knows: whom it has met, what is open and which clues it holds. A scenario's own words on a
 * person's part in it are often the secret itself, so of somebody the party has seen it gives only the looks, and of
 * somebody it has only heard of, the name. What the GM recorded shows by the line written for the players, never by
 * its note.
 */
export function knowledge(scenario: Scenario, met: readonly Met[], clues: readonly string[], chronicle: readonly ChronicleEntry[]): Pick<ScenarioJournal, 'people' | 'matters' | 'clues'> {
  const placeOf = (id: string | undefined): { place?: string } => {
    const place = id === undefined ? undefined : findPlace(scenario, chronicle, id);
    return place ? { place: place.name } : {};
  };
  const own = chronicle.filter(({ told }) => told !== undefined);
  const theirs = met.flatMap(({ id, at, seen }) => {
    const npc = scenario.npcs.find((one) => one.id === id);
    // The GM's own line on the same person says it better.
    if (!npc || own.some(({ kind, name }) => kind === 'person' && name === npc.name)) return [];
    return [{ name: npc.name, ...(seen ? { text: npc.appearance } : {}), ...placeOf(at) }];
  });
  const made = own.filter(({ kind }) => kind === 'person').map(({ name, told, at }) => ({ name, text: told!, ...placeOf(at) }));
  const people = [...theirs, ...made].reverse();
  const matters = own.filter(({ kind, closed }) => kind === 'thread' && !closed).map(({ name, told }) => ({ name, text: told! })).reverse();
  const found = clues.flatMap((id) => scenario.clues.find((clue) => clue.id === id)?.text ?? []);
  return { ...(people.length > 0 ? { people } : {}), ...(matters.length > 0 ? { matters } : {}), ...(found.length > 0 ? { clues: found } : {}) };
}

/** The journal as the players see it: only what has happened, and of what is left only the fights the scenario offers openly. */
export function journalForPlayers(scenario: Scenario, journal: readonly JournalEntry[]): ScenarioJournal {
  const done = journal.flatMap(({ kind, id, own, times }): ScenarioJournal['done'] => {
    const text =
      kind === 'fact'
        ? scenario.flags.find((flag) => flag.id === id)?.description
        : kind === 'place'
          ? (scenario.locations.find((location) => location.id === id)?.name ?? (own && id))
          : kind === 'settled'
            ? id
            : isResult(kind)
              ? (scenario.encounters.find((encounter) => encounter.id === id)?.name ?? (own && id))
              : undefined;
    // What a reward gave is in the bags; the scenario's words on it are the GM's.
    return text && kind !== 'reward' ? [{ kind, text, ...(times ? { times } : {}) }] : [];
  });
  const ready = scenario.encounters.filter(({ again }) => again);
  return { done, ...(ready.length > 0 ? { ready: ready.map(({ id, name }) => ({ name, won: count(journal, 'won', id) > 0 })) } : {}) };
}
