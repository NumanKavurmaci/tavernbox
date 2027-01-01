import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach } from 'vitest';
import { buildApp, type AppOptions } from '../app.ts';
import { openDatabase } from '../db.ts';

/** Databases and servers of a test's own, cleaned up after it. */

/** A folder of the test that runs now. */
export let folder: string;
const cleanUp: Array<() => Promise<unknown>> = [];

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'dnd-'));
});
afterEach(async () => {
  for (const step of cleanUp.splice(0).reverse()) await step();
  rmSync(folder, { recursive: true, force: true });
});

/**
 * Every test runs on SQLite, and on Postgres too when TEST_POSTGRES_URL names a
 * server to try it on. Each test gets a database, or a schema, of its own.
 */
export const DATABASES: Array<[string, () => Promise<string>]> = [['SQLite', async () => join(folder, 'dnd.db')]];
const postgres = process.env.TEST_POSTGRES_URL;
if (postgres) {
  DATABASES.push([
    'Postgres',
    async () => {
      const schema = `test_${randomUUID().replaceAll('-', '')}`;
      const admin = await openDatabase(postgres);
      await admin.query(`CREATE SCHEMA ${schema}`);
      cleanUp.push(async () => {
        await admin.query(`DROP SCHEMA ${schema} CASCADE`);
        await admin.close();
      });
      return `${postgres}?options=${encodeURIComponent(`-c search_path=${schema}`)}`;
    },
  ]);
}

export async function startServer(database: string, options: Partial<AppOptions> = {}) {
  const app = await buildApp({ database, webOrigins: [], logger: false, ...options });
  await app.listen({ host: '127.0.0.1', port: 0 });
  let open = true;
  const stop = async () => {
    if (open) await app.close();
    open = false;
  };
  cleanUp.push(stop);
  return { app, stop, url: `ws://127.0.0.1:${(app.server.address() as AddressInfo).port}/ws` };
}
