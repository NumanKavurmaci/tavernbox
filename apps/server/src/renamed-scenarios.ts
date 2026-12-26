import { currentScenarioId } from '@dnd/scenarios';

/** "scenario:encounter" with the scenario's present id. */
const encounterKey = (key: string): string => {
  const [scenario = '', ...rest] = key.split(':');
  return [currentScenarioId(scenario), ...rest].join(':');
};
const keys = <T>(record: Record<string, T>, rename: (key: string) => string): Record<string, T> => Object.fromEntries(Object.entries(record).map(([key, value]) => [rename(key), value]));
const withId = <T extends { id: string }>(state: T): T => ({ ...state, id: currentScenarioId(state.id) });

/** What of a party's saved state names a scenario, by the state's keys (game.ts). */
const RENAMES: Readonly<Record<string, (value: never) => unknown>> = {
  scenario: withId,
  fought: (played: string[]) => played.map(encounterKey),
  won: (played: string[]) => played.map(encounterKey),
  fighting: encounterKey,
  teams: (teams: Record<string, number>) => keys(teams, encounterKey),
  shelved: (shelf: Record<string, { state: { id: string } }>) =>
    keys(Object.fromEntries(Object.entries(shelf).map(([id, left]) => [id, { ...left, state: withId(left.state) }])), currentScenarioId),
};

/** The saved state of a party with every scenario under the id it has now. Until 1.0.10 the ids were Turkish. */
export const withScenarioIds = (state: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(state).map(([key, value]) => [key, value !== null && Object.hasOwn(RENAMES, key) ? RENAMES[key]!(value as never) : value]));
