/**
 * Gives a player who forgot their password a new one, and signs them out everywhere.
 *
 *   pnpm user:password <kullanıcı adı>
 */
import { randomBytes } from 'node:crypto';
import { Accounts } from '../accounts.ts';
import { config } from '../config.ts';
import { openDatabase } from '../db.ts';

const username = process.argv[2];
if (!username) {
  console.error('Kullanım: pnpm user:password <kullanıcı adı>');
  process.exitCode = 1;
} else {
  const db = await openDatabase(config.database, { asIs: true });
  const password = randomBytes(9).toString('base64url');
  if (await new Accounts(db).resetPassword(username, password)) console.log(`${username} için yeni şifre: ${password}`);
  else {
    console.error(`"${username}" adında bir kullanıcı yok.`);
    process.exitCode = 1;
  }
  await db.close();
}
