import pg from 'pg';
import type { Database, SqlValue } from './db.ts';

/** Postgres numbers its placeholders. No statement here holds a literal question mark. */
const numbered = (sql: string): string => {
  let count = 0;
  return sql.replace(/\?/g, () => `$${(count += 1)}`);
};

/** A Postgres database, such as one hosted by Neon. */
export function openPostgres(url: string): Database {
  const pool = new pg.Pool({ connectionString: url, max: 5 });
  // A hosted database drops idle connections; the pool opens a new one for the next query.
  pool.on('error', () => {});
  return {
    async query<Row>(sql: string, params: readonly SqlValue[] = []) {
      return (await pool.query(numbered(sql), [...params])).rows as Row[];
    },
    async batch(statements) {
      const client = await pool.connect();
      let failure: Error | undefined;
      try {
        await client.query('BEGIN');
        for (const { sql, params = [] } of statements) await client.query(numbered(sql), [...params]);
        await client.query('COMMIT');
      } catch (error) {
        failure = error as Error;
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release(failure);
      }
    },
    async close() {
      await pool.end();
    },
  };
}
