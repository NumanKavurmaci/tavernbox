import { readFileSync, readdirSync } from 'node:fs';
import { connect, schemaOf, type SqlValue } from '../db.ts';
import { TABLES } from '../db-copy.ts';
import { FIRST_FORMAT } from '../save-format.ts';

type Row = Record<string, SqlValue>;
const FOLDER = new URL('./saves/', import.meta.url);

/** The versions there is a sample of, made by that version itself with scripts/save-sample.ts. */
export const SAMPLES: readonly string[] = readdirSync(FOLDER).map((name) => name.replace(/\.json$/, ''));

export const readSample = (version: string): Record<string, Row[]> => JSON.parse(readFileSync(new URL(`${version}.json`, FOLDER), 'utf8')) as Record<string, Row[]>;

export const formatOf = (sample: Record<string, Row[]>): number => Number(sample.save_info?.find((row) => row.key === 'format')?.value ?? FIRST_FORMAT);

/** Makes the database that version left behind: in its own form, and without a number where it wrote none. */
export async function restoreSample(version: string, database: string): Promise<void> {
  const sample = readSample(version);
  const db = connect(database);
  await db.batch([
    ...schemaOf(formatOf(sample)),
    { sql: sample.save_info ? 'DELETE FROM save_info' : 'DROP TABLE save_info' },
    ...TABLES.flatMap((table) =>
      (sample[table] ?? []).map((row) => ({
        sql: `INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`,
        params: Object.values(row),
      })),
    ),
  ]);
  await db.close();
}
