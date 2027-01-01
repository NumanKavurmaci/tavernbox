import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AccountHome } from '@dnd/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.ts';
import { TABLES, backupDatabase, copyDatabase, databaseInfo } from '../db-copy.ts';
import { openDatabase } from '../db.ts';
import { newParty, newPlayer } from '../test-client.ts';

let folder: string;
const cleanUp: Array<() => Promise<unknown>> = [];

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'dnd-host-'));
});
afterEach(async () => {
  for (const step of cleanUp.splice(0).reverse()) await step();
  rmSync(folder, { recursive: true, force: true });
});

const file = (name: string) => join(folder, name);
const openApp = async (database: string) => {
  const app = await buildApp({ database, webOrigins: [], logger: false, seedParty: true });
  cleanUp.push(() => app.close());
  return app;
};

/** A game with one player and four characters, still running. */
async function runningGame(database: string) {
  const app = await openApp(database);
  await app.listen({ host: '127.0.0.1', port: 0 });
  const ada = await newPlayer(app, 'Ada');
  const partyId = await newParty(ada, 'Gece Bekçileri');
  const address = app.server.address() as { port: number };
  (await ada.sit(`ws://127.0.0.1:${address.port}/ws`, partyId)).socket.close();
  await ada.call('GET', '/api/me');
  return app;
}

const homeIn = async (database: string) => (await newPlayer(await openApp(database), 'Ada', 'login')).call<AccountHome>('GET', '/api/me');

describe('host tools', () => {
  it('knows every table of the schema', async () => {
    const db = await openDatabase(':memory:');
    const rows = await db.query<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'");
    await db.close();
    expect(rows.map((row) => row.name).sort()).toEqual([...TABLES].sort());
  });

  it('counts what is there, and calls a missing database empty', async () => {
    expect(await databaseInfo(file('yok.db'))).toMatchObject({ users: [], parties: [], characters: 0, tooNew: false });
    await runningGame(file('dnd.db'));
    expect(await databaseInfo(file('dnd.db'))).toMatchObject({ users: ['Ada'], parties: [{ name: 'Gece Bekçileri', slug: 'gece-bekcileri' }], characters: 4 });
  });

  it('refuses a file that is not a saved game', async () => {
    copyFileSync(new URL(import.meta.url), file('metin.db'));
    await expect(databaseInfo(file('metin.db'))).rejects.toThrow();
  });

  it('backs up a running game into one file that opens on its own', async () => {
    await runningGame(file('dnd.db'));
    await backupDatabase(file('dnd.db'), file('yedek.db'));
    expect((await homeIn(file('yedek.db'))).parties).toMatchObject([{ name: 'Gece Bekçileri', members: ['Ada'], characters: [{}, {}, {}, {}] }]);
  });

  it('replaces what was in the target', async () => {
    await runningGame(file('dnd.db'));
    const other = await openApp(file('hedef.db'));
    await newParty(await newPlayer(other, 'Bora'), 'Silinecek');
    await other.close();
    await copyDatabase(file('dnd.db'), file('hedef.db'));
    expect(await databaseInfo(file('hedef.db'))).toEqual(await databaseInfo(file('dnd.db')));
  });

  it.runIf(process.env.TEST_POSTGRES_URL)('takes the saved games to Postgres and back', async () => {
    const schema = `test_${randomUUID().replaceAll('-', '')}`;
    const admin = await openDatabase(process.env.TEST_POSTGRES_URL!);
    await admin.query(`CREATE SCHEMA ${schema}`);
    cleanUp.push(async () => {
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.close();
    });
    const cloud = `${process.env.TEST_POSTGRES_URL}?options=${encodeURIComponent(`-c search_path=${schema}`)}`;
    expect((await databaseInfo(cloud)).users).toEqual([]);
    await runningGame(file('dnd.db'));
    const home = await homeIn(file('dnd.db'));
    await copyDatabase(file('dnd.db'), cloud);
    await copyDatabase(file('dnd.db'), cloud);
    expect(await homeIn(cloud)).toEqual(home);
    await backupDatabase(cloud, file('geri.db'));
    expect(await homeIn(file('geri.db'))).toEqual(home);
  });
});
