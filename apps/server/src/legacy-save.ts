import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import Sqlite from 'better-sqlite3';
import type { Database, Statement } from './db.ts';
import { newSignupCode, slugOf } from './invites.ts';

/**
 * Copies the save made before there were users into a party of its own. The
 * first user to register becomes its member. The old file is only read, and it
 * is read once: a database that already has a party is left alone.
 */
export async function importLegacySave(db: Database, path: string): Promise<boolean> {
  if (!existsSync(path)) return false;
  const [known] = await db.query('SELECT id FROM parties UNION SELECT id FROM users LIMIT 1');
  if (known) return false;

  const old = new Sqlite(path, { readonly: true });
  try {
    const characters = old.prepare('SELECT position, data FROM characters ORDER BY position').all() as Array<{ position: number; data: string }>;
    if (characters.length === 0) return false;
    const events = old.prepare('SELECT seq, at, type, payload FROM events').all() as Array<{ seq: number; at: string; type: string; payload: string }>;
    const state = old.prepare('SELECT key, value FROM state').all() as Array<{ key: string; value: string }>;
    const partyId = randomUUID();
    const statements: Statement[] = [
      { sql: 'INSERT INTO parties (id, name, slug, signup_code, created_at) VALUES (?, ?, ?, ?, ?)', params: [partyId, 'Eski masa', slugOf('Eski masa'), newSignupCode(), new Date().toISOString()] },
      ...characters.map(({ position, data }) => ({
        sql: 'INSERT INTO characters (id, party_id, position, data) VALUES (?, ?, ?, ?)',
        params: [randomUUID(), partyId, position, data],
      })),
      ...events.map(({ seq, at, type, payload }) => ({
        sql: 'INSERT INTO party_events (party_id, seq, at, type, payload) VALUES (?, ?, ?, ?, ?)',
        params: [partyId, seq, at, type, payload],
      })),
      ...state.map(({ key, value }) => ({ sql: 'INSERT INTO party_state (party_id, key, value) VALUES (?, ?, ?)', params: [partyId, key, value] })),
    ];
    await db.batch(statements);
    return true;
  } finally {
    old.close();
  }
}
