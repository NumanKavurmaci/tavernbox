import { existsSync } from 'node:fs';
import Sqlite from 'better-sqlite3';
import { connect, isPostgres, openDatabase, schemaOf, type Database, type SqlValue, type Statement } from './db.ts';
import { FIRST_FORMAT, newestFormat, saveInfo } from './save-format.ts';

/** Every table, parents before the rows that point at them. A test compares this list with the real schema. */
export const TABLES = ['save_info', 'users', 'sessions', 'parties', 'party_members', 'characters', 'party_events', 'party_state', 'adventures'] as const;

const ROWS_PER_INSERT = 200;

export interface DatabaseInfo {
  users: string[];
  /** Oldest first. The code goes into the invitation the panel shows. */
  parties: Array<{ name: string; slug: string; signupCode: string }>;
  characters: number;
  /** The form of the saves (save-format.ts). */
  format: number;
  /** Whether a newer version of the game wrote them, which this one cannot read. */
  tooNew: boolean;
  /** The version of the game that last opened them; null before 1.0.15, which was the first to write it down. */
  version: string | null;
}

interface Reader {
  query: Database['query'];
  has: (table: string) => Promise<boolean>;
}

const sqliteHas = (query: Database['query']) => async (table: string) => (await query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", [table])).length > 0;
const postgresHas = (query: Database['query']) => async (table: string) => (await query<{ name: string | null }>('SELECT CAST(to_regclass(?) AS TEXT) AS name', [table]))[0]?.name != null;

async function readInfo({ query, has }: Reader): Promise<DatabaseInfo> {
  const { format, version } = (await has('save_info')) ? await saveInfo({ query }) : { format: null, version: null };
  const users = await query<{ username: string }>('SELECT username FROM users ORDER BY created_at');
  const parties = await query<{ name: string; slug: string; signup_code: string }>('SELECT name, slug, signup_code FROM parties ORDER BY created_at');
  const [characters] = await query<{ n: number | string }>('SELECT COUNT(*) AS n FROM characters');
  return {
    users: users.map((row) => row.username),
    parties: parties.map(({ name, slug, signup_code }) => ({ name, slug, signupCode: signup_code })),
    characters: Number(characters?.n ?? 0),
    format: format ?? FIRST_FORMAT,
    tooNew: (format ?? FIRST_FORMAT) > newestFormat(),
    version,
  };
}

/** Looks without touching: no table is created, and a SQLite file is opened for reading only. */
export async function databaseInfo(target: string): Promise<DatabaseInfo> {
  const nothing: DatabaseInfo = { users: [], parties: [], characters: 0, format: newestFormat(), tooNew: false, version: null };
  if (isPostgres(target)) {
    const db = connect(target);
    try {
      const has = postgresHas(db.query);
      return (await has('users')) ? await readInfo({ query: db.query, has }) : nothing;
    } finally {
      await db.close();
    }
  }
  if (!existsSync(target)) return nothing;
  const file = new Sqlite(target, { readonly: true });
  try {
    const query: Database['query'] = async <Row>(sql: string, params: readonly SqlValue[] = []) => file.prepare(sql).all(...params) as Row[];
    return await readInfo({ query, has: sqliteHas(query) });
  } finally {
    file.close();
  }
}

/** Children are read before their parents, so a row added meanwhile never points at one that was missed. */
async function readTables(db: Database): Promise<Map<string, Array<Record<string, SqlValue>>>> {
  const rows = new Map<string, Array<Record<string, SqlValue>>>();
  for (const table of [...TABLES].reverse()) rows.set(table, await db.query(`SELECT * FROM ${table}`));
  return rows;
}

/**
 * Replaces everything in `to` with what is in `from`, in one transaction. The
 * tables are made anew in the form the saves have, so the copy is as old as
 * what it was made from, and is brought up to date when a game is opened on it.
 */
export async function copyDatabase(from: string, to: string): Promise<void> {
  const source = await openDatabase(from, { asIs: true });
  let tables;
  let format;
  try {
    tables = await readTables(source);
    ({ format } = await saveInfo(source));
  } finally {
    await source.close();
  }
  const statements: Statement[] = [...[...TABLES].reverse().map((table) => ({ sql: `DROP TABLE IF EXISTS ${table}` })), ...schemaOf(format ?? FIRST_FORMAT), { sql: 'DELETE FROM save_info' }];
  for (const table of TABLES) {
    const rows = tables.get(table) ?? [];
    const columns = Object.keys(rows[0] ?? {});
    const oneRow = `(${columns.map(() => '?').join(', ')})`;
    for (let start = 0; start < rows.length; start += ROWS_PER_INSERT) {
      const chunk = rows.slice(start, start + ROWS_PER_INSERT);
      statements.push({
        sql: `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${chunk.map(() => oneRow).join(', ')}`,
        params: chunk.flatMap((row) => columns.map((column) => row[column] ?? null)),
      });
    }
  }
  const target = connect(to);
  try {
    await target.batch(statements);
  } finally {
    await target.close();
  }
}

/** One self-contained file with everything stored so far, in the form it has. The game can go on meanwhile. */
export async function backupDatabase(from: string, file: string): Promise<void> {
  if (isPostgres(from)) return copyDatabase(from, file);
  const source = new Sqlite(from, { readonly: true });
  try {
    source.prepare('VACUUM INTO ?').run(file);
  } finally {
    source.close();
  }
}
