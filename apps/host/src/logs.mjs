import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

/** Earlier logs of each kind that are kept beside the one being written. */
const KEPT = 10;

const two = (value) => String(value).padStart(2, '0');
/** A moment as the names of files tell it, in this computer's time: 20270101-164210. */
export const stamp = (date = new Date()) => `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}-${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;

/** The earlier logs of this kind, newest first. */
export function earlierLogs(file) {
  const folder = dirname(file);
  const name = basename(file, '.log');
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((entry) => entry.startsWith(`${name}-`) && /^\d{8}-\d{6}\.log$/.test(entry.slice(name.length + 1)))
    .sort()
    .reverse()
    .map((entry) => join(folder, entry));
}

/**
 * Puts the last log aside under the time it ended, so that what went wrong can
 * still be read after the table was opened again. Write to the file by adding to
 * it: where it could not be moved, because something still uses it, it goes on.
 */
export function newLog(file) {
  mkdirSync(dirname(file), { recursive: true });
  try {
    if (existsSync(file) && statSync(file).size > 0) renameSync(file, join(dirname(file), `${basename(file, '.log')}-${stamp(statSync(file).mtime)}.log`));
    for (const old of earlierLogs(file).slice(KEPT)) rmSync(old);
  } catch (error) {
    console.error(`An old log stays where it is: ${error.message}`);
  }
  return file;
}
