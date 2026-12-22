import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import type { AccountErrorCode, User } from '@dnd/shared';
import type { Database } from './db.ts';

/** A refusal the player can read and act on. */
export class AccountError extends Error {
  constructor(
    readonly code: AccountErrorCode,
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = 'AccountError';
  }
}

const SESSION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

/* ------------------------------ passwords ------------------------------ */

const COST = { N: 2 ** 15, r: 8, p: 3 };
const KEY_LENGTH = 32;

const derive = (password: string, salt: Buffer, cost: typeof COST): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const options: ScryptOptions = { ...cost, maxmem: 256 * cost.N * cost.r };
    scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, options, (error, key) => (error ? reject(error) : resolve(key)));
  });

/** The stored form carries its own salt and cost, so the cost can be raised later without breaking old passwords. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, COST);
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [, N, r, p, salt, key] = stored.split('$');
  const expected = Buffer.from(key ?? '', 'base64');
  const actual = await derive(password, Buffer.from(salt ?? '', 'base64'), { N: Number(N), r: Number(r), p: Number(p) });
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/* ------------------------------ limits ------------------------------ */

/** Counts failures by key and refuses more once there are too many in the window. */
export class FailureLimit {
  private readonly failures = new Map<string, { count: number; until: number }>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  check(key: string): void {
    const entry = this.failures.get(key);
    if (entry && entry.until > Date.now() && entry.count >= this.max) {
      throw new AccountError('too-many-attempts', 'Çok fazla hatalı deneme oldu. 15 dakika sonra yeniden dene.', 429);
    }
  }

  fail(key: string): void {
    const now = Date.now();
    for (const [other, entry] of this.failures) if (entry.until <= now) this.failures.delete(other);
    const entry = this.failures.get(key);
    if (entry) entry.count += 1;
    else this.failures.set(key, { count: 1, until: now + this.windowMs });
  }

  clear(key: string): void {
    this.failures.delete(key);
  }
}

/* ------------------------------ accounts ------------------------------ */

/** Two names that differ only in case, or in the dot of an i, are the same name: phones and Turkish keyboards change both. */
export const usernameKey = (username: string): string =>
  username.normalize('NFKC').toLowerCase().replace(/\u0307/g, '').replace(/ı/g, 'i');

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

interface UserRow {
  id: string;
  username: string;
  password_hash: string;
}

/** Users, their passwords and their sessions. */
export class Accounts {
  private readonly loginFailures = new FailureLimit(10, 15 * 60 * 1000);
  /** Checked when a name is unknown, so that the answer takes as long as for a wrong password. */
  private readonly decoy = hashPassword(randomUUID());

  constructor(private readonly db: Database) {}

  /** Whether nobody has registered yet: the first user gets the earlier save, so that must be the host. */
  async isEmpty(): Promise<boolean> {
    return (await this.db.query('SELECT id FROM users LIMIT 1')).length === 0;
  }

  /** Adds a user. Whether the player may register at all is the caller's question. */
  async register(input: { username: string; password: string }): Promise<{ token: string; user: User }> {
    const user: User = { id: randomUUID(), username: input.username.normalize('NFKC') };
    const added = await this.db.query(
      `INSERT INTO users (id, username, username_key, password_hash, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (username_key) DO NOTHING RETURNING id`,
      [user.id, user.username, usernameKey(user.username), await hashPassword(input.password), new Date().toISOString()],
    );
    if (added.length === 0) throw new AccountError('username-taken', 'Bu kullanıcı adı alınmış. Başka bir ad seç.', 409);
    await this.adoptOldSaves(user);
    return { token: await this.openSession(user.id), user };
  }

  /** The very first user gets the save that was made before there were users. */
  private async adoptOldSaves(user: User): Promise<void> {
    const [others] = await this.db.query('SELECT id FROM users WHERE id <> ? LIMIT 1', [user.id]);
    if (others) return;
    await this.db.batch([
      {
        sql: `INSERT INTO party_members (party_id, user_id, joined_at)
              SELECT id, CAST(? AS TEXT), created_at FROM parties WHERE NOT EXISTS (SELECT 1 FROM party_members WHERE party_id = parties.id)`,
        params: [user.id],
      },
      { sql: 'UPDATE characters SET user_id = ? WHERE user_id IS NULL', params: [user.id] },
    ]);
  }

  async login(input: { username: string; password: string }): Promise<{ token: string; user: User }> {
    const key = usernameKey(input.username);
    this.loginFailures.check(key);
    // Counted before the slow check, so that many tries at once do not slip past the limit.
    this.loginFailures.fail(key);
    const [row] = await this.db.query<UserRow>('SELECT id, username, password_hash FROM users WHERE username_key = ?', [key]);
    const right = await verifyPassword(input.password, row?.password_hash ?? (await this.decoy));
    if (!row || !right) throw new AccountError('wrong-login', 'Kullanıcı adı ya da şifre yanlış.', 401);
    this.loginFailures.clear(key);
    return { token: await this.openSession(row.id), user: { id: row.id, username: row.username } };
  }

  private async openSession(userId: string): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    await this.db.batch([
      { sql: 'DELETE FROM sessions WHERE expires_at < ?', params: [new Date(now).toISOString()] },
      {
        sql: 'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
        params: [hashToken(token), userId, new Date(now).toISOString(), new Date(now + SESSION_DAYS * DAY_MS).toISOString()],
      },
    ]);
    return token;
  }

  /** The user a session token belongs to. Throws when it is unknown or has expired. */
  async authenticate(token: string | undefined): Promise<User> {
    const [user] = token
      ? await this.db.query<User>(
          'SELECT users.id, users.username FROM sessions JOIN users ON users.id = sessions.user_id WHERE token_hash = ? AND expires_at > ?',
          [hashToken(token), new Date().toISOString()],
        )
      : [];
    if (!user) throw new AccountError('auth', 'Oturumun kapanmış. Yeniden giriş yap.', 401);
    return user;
  }

  async logout(token: string): Promise<void> {
    await this.db.query('DELETE FROM sessions WHERE token_hash = ?', [hashToken(token)]);
  }

  /** Gives a user a new password and signs them out everywhere. False when there is no such user. */
  async resetPassword(username: string, password: string): Promise<boolean> {
    const [row] = await this.db.query<{ id: string }>('SELECT id FROM users WHERE username_key = ?', [usernameKey(username)]);
    if (!row) return false;
    await this.db.batch([
      { sql: 'UPDATE users SET password_hash = ? WHERE id = ?', params: [await hashPassword(password), row.id] },
      { sql: 'DELETE FROM sessions WHERE user_id = ?', params: [row.id] },
    ]);
    return true;
  }
}
