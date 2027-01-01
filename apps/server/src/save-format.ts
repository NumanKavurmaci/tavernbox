import type { Database, SqlValue, Statement } from './db.ts';

/**
 * The form the saved games are stored in, by number, and the way from each form
 * to the next. The number stands in the database itself (`save_info`), so a
 * program knows what it opens: an older save is brought up to date step by step,
 * and one written by a newer program is left alone.
 *
 * An optional field that a save may lack needs no step. A field that changes its
 * name, its place or its meaning does, and so does a change to the tables:
 * add a step to SAVE_STEPS with the next number, and a sample of the new form
 * with `pnpm save:sample` (old-saves.test.ts opens every sample there is).
 */
export interface SaveStep {
  /** The form the save is in after this step. Each step is one higher than the last. */
  to: number;
  /** What changes in the tables, in the SQL that SQLite and Postgres share. */
  schema?: readonly string[];
  /** A character, in a party or outside one: what the column `data` holds. */
  character?: (character: Json) => unknown;
  /** Everything a party keeps in `party_state`, by key. A key left out of the answer is deleted. */
  state?: (state: Record<string, unknown>) => Record<string, unknown>;
  /** One line of a party's log, without its number and time. */
  event?: (event: Json & { type: string }) => Json & { type: string };
}

// A save of an earlier form has no type of its own any more.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

/** The form of every save up to 1.0.14 Alpha, which carries no number. */
export const FIRST_FORMAT = 1;

/** The changes since the first form, oldest first. None so far. */
export const SAVE_STEPS: readonly SaveStep[] = [];

export const newestFormat = (steps: readonly SaveStep[] = SAVE_STEPS): number => steps.at(-1)?.to ?? FIRST_FORMAT;

/** The saved games were written by a newer program, which alone knows how to read them. */
export class SaveTooNewError extends Error {
  constructor(format: number, known: number) {
    super(`SAVE_TOO_NEW: these saved games have format ${format}, and this version of Tavernbox knows formats up to ${known}. Nothing was changed. Update Tavernbox to open them.`);
    this.name = 'SaveTooNewError';
  }
}

/** One party's save, or characters without one, as far as the steps change it. */
export interface SavedGame {
  characters: unknown[];
  state: Record<string, unknown>;
  events: Array<Json & { type: string }>;
}

/** Takes a game saved in the first form, such as one from before there were users, to the newest. */
export const bringUpToDate = (save: SavedGame, steps: readonly SaveStep[] = SAVE_STEPS): SavedGame =>
  steps.reduce<SavedGame>(
    (game, step) => ({
      characters: step.character ? game.characters.map((character) => step.character!(character as Json)) : game.characters,
      state: step.state ? step.state(game.state) : game.state,
      events: step.event ? game.events.map(step.event) : game.events,
    }),
    save,
  );

/** What the database says about itself. Null for what it does not say. */
export async function saveInfo(db: Pick<Database, 'query'>): Promise<{ format: number | null; version: string | null }> {
  const rows = await db.query<{ key: string; value: string }>('SELECT key, value FROM save_info');
  const value = (key: string) => rows.find((row) => row.key === key)?.value ?? null;
  const format = value('format');
  return { format: format === null ? null : Number(format), version: value('version') };
}

export const noteInSave = (key: 'format' | 'version', value: string): Statement => ({
  sql: 'INSERT INTO save_info (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
  params: [key, value],
});

/** Brings the whole database from `format` to the newest form. A step lands whole or not at all, its number with it. */
export async function upgradeSaves(db: Database, format: number, steps: readonly SaveStep[] = SAVE_STEPS): Promise<void> {
  for (const step of steps) {
    if (step.to <= format) continue;
    const changes: Statement[] = [];
    if (step.character) {
      for (const { id, data } of await db.query<{ id: string; data: string }>('SELECT id, data FROM characters')) {
        const next = JSON.stringify(step.character(JSON.parse(data) as Json));
        if (next !== data) changes.push({ sql: 'UPDATE characters SET data = ? WHERE id = ?', params: [next, id] });
      }
    }
    if (step.state) changes.push(...(await stateChanges(db, step.state)));
    if (step.event) {
      for (const row of await db.query<{ party_id: string; seq: number; type: string; payload: string }>('SELECT party_id, seq, type, payload FROM party_events')) {
        const { type, ...payload } = step.event({ ...(JSON.parse(row.payload) as Json), type: row.type });
        const next = JSON.stringify(payload);
        if (type !== row.type || next !== row.payload) changes.push({ sql: 'UPDATE party_events SET type = ?, payload = ? WHERE party_id = ? AND seq = ?', params: [type, next, row.party_id, row.seq] });
      }
    }
    await db.batch([...(step.schema ?? []).map((sql) => ({ sql })), ...changes, noteInSave('format', String(step.to))]);
  }
}

async function stateChanges(db: Database, change: NonNullable<SaveStep['state']>): Promise<Statement[]> {
  const parties = new Map<string, Map<string, string>>();
  for (const { party_id, key, value } of await db.query<{ party_id: string; key: string; value: string }>('SELECT party_id, key, value FROM party_state')) {
    parties.set(party_id, (parties.get(party_id) ?? new Map<string, string>()).set(key, value));
  }
  const changes: Statement[] = [];
  const write = (sql: string, ...params: SqlValue[]) => changes.push({ sql, params });
  for (const [partyId, before] of parties) {
    const after = change(Object.fromEntries([...before].map(([key, value]) => [key, JSON.parse(value) as unknown])));
    for (const key of before.keys()) if (after[key] === undefined) write('DELETE FROM party_state WHERE party_id = ? AND key = ?', partyId, key);
    for (const [key, value] of Object.entries(after)) {
      if (value === undefined || JSON.stringify(value) === before.get(key)) continue;
      write('INSERT INTO party_state (party_id, key, value) VALUES (?, ?, ?) ON CONFLICT (party_id, key) DO UPDATE SET value = excluded.value', partyId, key, JSON.stringify(value));
    }
  }
  return changes;
}
