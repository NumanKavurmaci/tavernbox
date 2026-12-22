/**
 * What the setup panel (apps/host) asks of the database. The panel itself has no
 * dependencies, so everything that needs a database driver runs here, as its own
 * process. The last line printed is the answer, as JSON.
 *
 *   info                 who and what is in HOST_DB; a database that is not there yet is empty
 *   backup               HOST_DB into the new SQLite file HOST_DB_TO, also while a game runs
 *   copy                 replaces everything in HOST_DB_TO with what is in HOST_DB
 *   password <username>  gives a player a new password
 *
 * Databases come in through the environment, because an address can hold a password.
 */
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import Sqlite from 'better-sqlite3';
import { Accounts } from '../accounts.ts';
import { openPostgres } from '../db-postgres.ts';
import { openDatabase, type Database, type SqlValue, type Statement } from '../db.ts';

/** Every table, parents before the rows that point at them. A test compares this list with the real schema. */
export const TABLES = ['users', 'sessions', 'parties', 'party_members', 'characters', 'party_events', 'party_state', 'adventures'] as const;

const ROWS_PER_INSERT = 200;
const isPostgres = (target: string): boolean => /^postgres(ql)?:\/\//.test(target);

export interface DatabaseInfo {
  users: string[];
  /** Oldest first. The code goes into the invitation the panel shows. */
  parties: Array<{ name: string; slug: string; signupCode: string }>;
  characters: number;
}

type Read = <Row>(sql: string) => Promise<Row[]>;

async function readInfo(read: Read): Promise<DatabaseInfo> {
  const users = await read<{ username: string }>('SELECT username FROM users ORDER BY created_at');
  const parties = await read<{ name: string; slug: string; signup_code: string }>('SELECT name, slug, signup_code FROM parties ORDER BY created_at');
  const [characters] = await read<{ n: number | string }>('SELECT COUNT(*) AS n FROM characters');
  return {
    users: users.map((row) => row.username),
    parties: parties.map(({ name, slug, signup_code }) => ({ name, slug, signupCode: signup_code })),
    characters: Number(characters?.n ?? 0),
  };
}

/** Looks without touching: no table is created, and a SQLite file is opened for reading only. */
export async function databaseInfo(target: string): Promise<DatabaseInfo> {
  const nothing: DatabaseInfo = { users: [], parties: [], characters: 0 };
  if (isPostgres(target)) {
    const db = openPostgres(target);
    try {
      const [found] = await db.query<{ name: string | null }>("SELECT to_regclass('users')::text AS name");
      return found?.name ? await readInfo((sql) => db.query(sql)) : nothing;
    } finally {
      await db.close();
    }
  }
  if (!existsSync(target)) return nothing;
  const file = new Sqlite(target, { readonly: true });
  try {
    return await readInfo(async <Row>(sql: string) => file.prepare(sql).all() as Row[]);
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

/** Replaces everything in `to` with what is in `from`, in one transaction. */
export async function copyDatabase(from: string, to: string): Promise<void> {
  const source = await openDatabase(from);
  let tables;
  try {
    tables = await readTables(source);
  } finally {
    await source.close();
  }
  const statements: Statement[] = [...TABLES].reverse().map((table) => ({ sql: `DELETE FROM ${table}` }));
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
  const target = await openDatabase(to);
  try {
    await target.batch(statements);
  } finally {
    await target.close();
  }
}

/** One self-contained file with everything stored so far. The game can go on meanwhile. */
export async function backupDatabase(from: string, file: string): Promise<void> {
  if (isPostgres(from)) return copyDatabase(from, file);
  const source = new Sqlite(from, { readonly: true });
  try {
    source.prepare('VACUUM INTO ?').run(file);
  } finally {
    source.close();
  }
}

async function newPassword(target: string, username: string): Promise<string | null> {
  const db = await openDatabase(target);
  try {
    const password = randomBytes(9).toString('base64url');
    return (await new Accounts(db).resetPassword(username, password)) ? password : null;
  } finally {
    await db.close();
  }
}

function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

async function run(command: string | undefined, argument: string | undefined): Promise<unknown> {
  switch (command) {
    case 'info':
      return databaseInfo(setting('HOST_DB'));
    case 'backup':
      await backupDatabase(setting('HOST_DB'), setting('HOST_DB_TO'));
      return { ok: true };
    case 'copy':
      await copyDatabase(setting('HOST_DB'), setting('HOST_DB_TO'));
      return { ok: true };
    case 'password':
      return { password: await newPassword(setting('HOST_DB'), argument ?? '') };
    default:
      throw new Error(`Unknown command: ${command}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run(process.argv[2], process.argv[3]).then(
    (answer) => console.log(JSON.stringify(answer)),
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    },
  );
}
