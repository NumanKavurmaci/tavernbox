import { openPostgres } from './db-postgres.ts';
import { openSqlite } from './db-sqlite.ts';

export type SqlValue = string | number | null;

export interface Statement {
  /** SQL with `?` placeholders, in the dialect SQLite and Postgres share. */
  sql: string;
  params?: readonly SqlValue[];
}

/**
 * The database, seen through the two calls the server needs. Everything is
 * asynchronous, because a hosted database answers over the network.
 */
export interface Database {
  query<Row = Record<string, SqlValue>>(sql: string, params?: readonly SqlValue[]): Promise<Row[]>;
  /** Runs the statements in order in one transaction: all of them are stored, or none. */
  batch(statements: readonly Statement[]): Promise<void>;
  close(): Promise<void>;
}

/**
 * The tables. They hold only text and integers, so the same SQL runs on SQLite
 * and Postgres: times are ISO strings, structured values are JSON text.
 */
const SCHEMA: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    username_key TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  // A session is stored as the hash of its token: a copy of the database signs nobody in.
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  )`,
  // A party is one saved game: its members, characters, log and state. Its table is at /games/<slug>,
  // and the signup code lets friends in there and nowhere else.
  `CREATE TABLE IF NOT EXISTS parties (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    signup_code TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS party_members (
    party_id TEXT NOT NULL REFERENCES parties(id),
    user_id TEXT NOT NULL REFERENCES users(id),
    joined_at TEXT NOT NULL,
    PRIMARY KEY (party_id, user_id)
  )`,
  // A character belongs to a user and is in one party at most. `data` is the rules engine's Character.
  `CREATE TABLE IF NOT EXISTS characters (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id),
    party_id TEXT REFERENCES parties(id),
    position INTEGER NOT NULL,
    data TEXT NOT NULL
  )`,
  // Append-only game log. Everything that happens at a table is one row here.
  `CREATE TABLE IF NOT EXISTS party_events (
    party_id TEXT NOT NULL REFERENCES parties(id),
    seq INTEGER NOT NULL,
    at TEXT NOT NULL,
    type TEXT NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY (party_id, seq)
  )`,
  // Single values a saved game needs, such as the fight in progress and the scenario's state.
  `CREATE TABLE IF NOT EXISTS party_state (
    party_id TEXT NOT NULL REFERENCES parties(id),
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    PRIMARY KEY (party_id, key)
  )`,
  // The scenarios a party has played. One without an end is still being played.
  `CREATE TABLE IF NOT EXISTS adventures (
    id TEXT PRIMARY KEY,
    party_id TEXT NOT NULL REFERENCES parties(id),
    scenario_id TEXT NOT NULL,
    title TEXT NOT NULL,
    heroes TEXT NOT NULL,
    started_at TEXT NOT NULL,
    ended_at TEXT
  )`,
  'CREATE INDEX IF NOT EXISTS characters_by_user ON characters (user_id)',
  'CREATE INDEX IF NOT EXISTS characters_by_party ON characters (party_id)',
  'CREATE INDEX IF NOT EXISTS members_by_user ON party_members (user_id)',
  'CREATE INDEX IF NOT EXISTS adventures_by_party ON adventures (party_id)',
];

/** Opens a database and creates the tables that are missing: a `postgres://` address, or the path of a SQLite file. */
export async function openDatabase(target: string): Promise<Database> {
  const db = /^postgres(ql)?:\/\//.test(target) ? openPostgres(target) : openSqlite(target);
  await db.batch(SCHEMA.map((sql) => ({ sql })));
  return db;
}
