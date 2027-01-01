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
import { pathToFileURL } from 'node:url';
import { Accounts } from '../accounts.ts';
import { backupDatabase, copyDatabase, databaseInfo } from '../db-copy.ts';
import { openDatabase } from '../db.ts';

async function newPassword(target: string, username: string): Promise<string | null> {
  // The saves stay in the form they have: only the game itself brings them up to date, after a backup.
  const db = await openDatabase(target, { asIs: true });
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
