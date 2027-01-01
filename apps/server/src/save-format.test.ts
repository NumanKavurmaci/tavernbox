import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { connect, openDatabase, type Database } from './db.ts';
import { bringUpToDate, saveInfo, type SaveStep } from './save-format.ts';
import { restoreSample } from './testing/samples.ts';

let folder: string;
const cleanUp: Array<() => Promise<unknown>> = [];
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'dnd-format-'));
});
afterEach(async () => {
  for (const step of cleanUp.splice(0).reverse()) await step();
  rmSync(folder, { recursive: true, force: true });
});

const DATABASES: Array<[string, () => Promise<string>]> = [['SQLite', async () => join(folder, 'dnd.db')]];
const postgres = process.env.TEST_POSTGRES_URL;
if (postgres) {
  DATABASES.push([
    'Postgres',
    async () => {
      const schema = `test_${randomUUID().replaceAll('-', '')}`;
      const admin = connect(postgres);
      await admin.query(`CREATE SCHEMA ${schema}`);
      cleanUp.push(async () => {
        await admin.query(`DROP SCHEMA ${schema} CASCADE`);
        await admin.close();
      });
      return `${postgres}?options=${encodeURIComponent(`-c search_path=${schema}`)}`;
    },
  ]);
}

/** Two changes of the kinds a later version may make. */
const STEPS: readonly SaveStep[] = [
  {
    to: 2,
    schema: ['ALTER TABLE parties ADD COLUMN motto TEXT'],
    character: (character) => ({ ...character, purse: { gp: character.gp } }),
    state: ({ suggestions, ...state }) => (suggestions === undefined ? state : { ...state, ideas: suggestions }),
  },
  { to: 3, character: ({ gp: _gp, ...character }) => character, event: (event) => (event.type === 'narration' ? { ...event, type: 'telling' } : event) },
];

const values = async (db: Database, sql: string) => (await db.query<{ v: string }>(sql)).map((row) => row.v);

describe.each(DATABASES)('the form of the saves on %s', (_name, newDatabase) => {
  it('takes an old save through every step, once', async () => {
    const database = await newDatabase();
    await restoreSample('1.0.0-alpha', database);
    let db = await openDatabase(database, { steps: STEPS });
    for (const character of (await values(db, 'SELECT data AS v FROM characters')).map((data) => JSON.parse(data) as object)) {
      expect(character).toHaveProperty('purse.gp');
      expect(character).not.toHaveProperty('gp');
    }
    expect(await values(db, "SELECT value AS v FROM party_state WHERE key = 'suggestions'")).toEqual([]);
    expect(await values(db, "SELECT value AS v FROM party_state WHERE key = 'ideas'")).not.toEqual([]);
    expect(await values(db, "SELECT payload AS v FROM party_events WHERE type = 'narration'")).toEqual([]);
    expect(await values(db, "SELECT payload AS v FROM party_events WHERE type = 'telling'")).not.toEqual([]);
    expect(await saveInfo(db)).toMatchObject({ format: 3 });
    const after = await values(db, 'SELECT data AS v FROM characters ORDER BY id');
    await db.close();

    // The second time there is nothing left to do: adding the column again would fail.
    db = await openDatabase(database, { steps: STEPS });
    expect(await values(db, 'SELECT data AS v FROM characters ORDER BY id')).toEqual(after);
    await db.close();
  });

  it('makes a new database in the newest form', async () => {
    const db = await openDatabase(await newDatabase(), { steps: STEPS });
    expect(await db.query('SELECT motto FROM parties')).toEqual([]);
    expect(await saveInfo(db)).toEqual({ format: 3, version: null });
    await db.close();
  });

  it('leaves the save as it was when a step fails', async () => {
    const database = await newDatabase();
    await restoreSample('1.0.0-alpha', database);
    const broken: readonly SaveStep[] = [{ to: 2, schema: ['ALTER TABLE parties ADD COLUMN motto TEXT', 'ALTER TABLE nowhere ADD COLUMN motto TEXT'], character: () => ({}) }];
    await expect(openDatabase(database, { steps: broken })).rejects.toThrow();
    const db = await openDatabase(database);
    expect(await saveInfo(db)).toMatchObject({ format: 1 });
    expect(await values(db, 'SELECT data AS v FROM characters')).not.toContain('{}');
    await expect(db.query('SELECT motto FROM parties')).rejects.toThrow();
    await db.close();
  });

  it('does not touch the saves of a newer version', async () => {
    const database = await newDatabase();
    await (await openDatabase(database, { steps: STEPS })).close();
    await expect(openDatabase(database)).rejects.toThrow('SAVE_TOO_NEW');
    await expect(openDatabase(database, { asIs: true })).rejects.toThrow('SAVE_TOO_NEW');
    await (await openDatabase(database, { steps: STEPS })).close();
  });

  it('copies old saves without changing them', async () => {
    const database = await newDatabase();
    await restoreSample('1.0.0-alpha', database);
    const db = await openDatabase(database, { asIs: true, steps: STEPS });
    expect(await saveInfo(db)).toMatchObject({ format: 1 });
    expect((await values(db, 'SELECT data AS v FROM characters')).every((data) => 'gp' in (JSON.parse(data) as object))).toBe(true);
    await db.close();
  });
});

it('takes a game from a file of the first form through the same steps', () => {
  const save = bringUpToDate({ characters: [{ gp: 5 }], state: { suggestions: ['a'], time: 3 }, events: [{ type: 'narration', text: 'x' }, { type: 'combat', lines: [] }] }, STEPS);
  expect(save).toEqual({ characters: [{ purse: { gp: 5 } }], state: { ideas: ['a'], time: 3 }, events: [{ type: 'telling', text: 'x' }, { type: 'combat', lines: [] }] });
});
