import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Sqlite from 'better-sqlite3';
import type { Database, SqlValue, Statement } from './db.ts';

/** A SQLite file on this computer, or `:memory:`. */
export function openSqlite(path: string): Database {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const sqlite = new Sqlite(path);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  const run = sqlite.transaction((statements: readonly Statement[]) => {
    for (const { sql, params = [] } of statements) sqlite.prepare(sql).run(...params);
  });
  return {
    async query<Row>(sql: string, params: readonly SqlValue[] = []) {
      const statement = sqlite.prepare(sql);
      if (statement.reader) return statement.all(...params) as Row[];
      statement.run(...params);
      return [];
    },
    async batch(statements) {
      run(statements);
    },
    async close() {
      sqlite.close();
    },
  };
}
