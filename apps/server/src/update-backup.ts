import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { backupDatabase, databaseInfo } from './db-copy.ts';
import { newestFormat } from './save-format.ts';

const two = (value: number) => String(value).padStart(2, '0');
const stamp = (at: Date) => `${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}`;

/**
 * The first time a new version of the game opens the saved games, they are
 * copied before it touches them. The copy goes among the setup panel's backups
 * (apps/host/src/saves.mjs), where the host can go back to it, and is never
 * cleared away by itself. Returns the file, or undefined when nothing was due.
 *
 * Saves that are about to change their form are not opened without the copy;
 * otherwise a copy that fails does not keep anyone from playing, and is tried
 * again the next time.
 */
export async function backupBeforeUpdate(database: string, version: string, folder: string, at = new Date()): Promise<{ file?: string; failed?: unknown }> {
  const info = await databaseInfo(database);
  if (info.version === version || info.tooNew || (info.users.length === 0 && info.parties.length === 0)) return {};
  const name = `table-${stamp(at)}-before-update`;
  let file = join(folder, `${name}.db`);
  for (let count = 2; existsSync(file); count += 1) file = join(folder, `${name}-${count}.db`);
  try {
    mkdirSync(folder, { recursive: true });
    await backupDatabase(database, file);
    return { file };
  } catch (error) {
    if (existsSync(file)) rmSync(file);
    if (info.format < newestFormat()) throw error;
    return { failed: error };
  }
}
