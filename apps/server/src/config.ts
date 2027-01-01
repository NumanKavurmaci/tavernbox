import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gmSettings } from './gm/settings.ts';
import { installLanguage } from './phrases.ts';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));

// Settings come from the .env file at the repository root, when there is one.
// Variables already set in the environment win. Loading it here instead of with
// a command-line flag lets every script, and Node's own watch mode, start the same way.
const envFile = `${repoRoot}.env`;
if (existsSync(envFile)) process.loadEnvFile(envFile);

function list(value: string | undefined, fallback: string[]): string[] {
  const items = (value ?? '').split(',').map((item) => item.trim()).filter(Boolean);
  return items.length > 0 ? items : fallback;
}

export const config = {
  /** Loopback by default. A tunnel or the LAN reaches the server only when you change this. */
  host: process.env.HOST ?? '127.0.0.1',
  port: Number(process.env.PORT ?? 8787),
  /** Browser origins that may connect: the Vite dev server and your Vercel address. */
  webOrigins: list(process.env.WEB_ORIGINS, ['http://localhost:5173']),
  /**
   * On the host's own address everyone who has the link may play. On a website
   * shared with other hosts a table's name can be guessed, so its code is needed.
   */
  openTables: !process.env.SITE_URL?.trim() || process.env.SITE_OWN === '1',
  /** A hosted Postgres database when DATABASE_URL is set, otherwise a SQLite file on this computer. */
  database: process.env.DATABASE_URL || process.env.DATABASE_PATH || `${repoRoot}data/dnd.db`,
  /** Where the setup panel keeps its backups. The copy made before an update goes there too. */
  backupFolder: `${repoRoot}data/backups`,
  /** The save from before there were users. It is only read. */
  legacySavePath: `${repoRoot}data/game.db`,
  webDistPath: `${repoRoot}apps/web/dist`,
  /** The language the game is played in: GAME_LANGUAGE, tr or en. Turkish when it is not set. */
  language: installLanguage(process.env),
  /** Which AI is the Game Master, and its model, effort and key. */
  gm: gmSettings(process.env),
} as const;
