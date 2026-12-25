import { t } from './i18n.ts';
const DEV_SERVER = 'http://localhost:8787';

function origin(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Where the game server lives, in order of preference:
 * 1. `?server=https://...` in the address bar, for a tunnel whose URL changes;
 * 2. `VITE_SERVER_URL`, set at build time (the Vercel deployment);
 * 3. the local server while developing;
 * 4. the origin that served this page (the server hosting its own web build).
 */
export function resolveServerUrl(): string {
  const fromQuery = origin(new URLSearchParams(window.location.search).get('server'));
  if (fromQuery) return fromQuery;
  const fromEnv = origin(import.meta.env.VITE_SERVER_URL);
  if (fromEnv) return fromEnv;
  return import.meta.env.DEV ? DEV_SERVER : window.location.origin;
}

/** A game server, and the name under which this browser remembers its session. */
export interface GameServer {
  url: string;
  /** Its address; or, when a directory finds it, the table's name, because the address behind it changes. */
  id: string;
}

/** Set in the build of the shared website, which serves many hosts: its directory knows where each table's server is. */
const HAS_DIRECTORY = Boolean(import.meta.env.VITE_DIRECTORY);
const LAST_TABLE = 'dnd.lastTable';

/** Finds the server of a table, or without one the server of the table this browser was at last. */
export async function findServer(slug: string | null): Promise<GameServer> {
  if (!HAS_DIRECTORY || isServerFromAddress()) {
    const url = resolveServerUrl();
    return { url, id: url };
  }
  const table = slug ?? localStorage.getItem(LAST_TABLE);
  if (!table) throw new Error(t('Masana davet linkinle gir. Link sende yoksa ev sahibinden iste.'));
  const answer = await fetch(`/api/where/${encodeURIComponent(table)}`).catch(() => undefined);
  if (answer?.status === 404) throw new Error(t('Bu adreste bir masa yok. Davet linkini kontrol et.'));
  const url = answer?.ok ? origin(((await answer.json()) as { server?: string }).server) : undefined;
  if (!url) throw new Error(t('Masanın yeri şu anda bulunamıyor. Birazdan yeniden dene.'));
  localStorage.setItem(LAST_TABLE, table);
  return { url, id: `games/${table}` };
}

/** Where invitations point: the shared website, or the host's own public address when it is open. */
export function inviteBase(publicUrl: string | null): string | null {
  const { hostname, origin: here } = window.location;
  if (HAS_DIRECTORY || isServerFromAddress()) return here;
  return publicUrl ?? (['localhost', '127.0.0.1'].includes(hostname) ? null : here);
}

/** Whether the address bar names the server, as in 1. */
export const isServerFromAddress = (): boolean => origin(new URLSearchParams(window.location.search).get('server')) !== undefined;

const mock = (): string | null => new URLSearchParams(window.location.search).get('mock');

/** `?mock=savas` opens the practice fight: the server's rules, and no Game Master. */
export const isPractice = (): boolean => mock() === 'savas';
export function practiceHref(): string {
  const query = new URLSearchParams({ mock: 'savas' });
  const server = new URLSearchParams(window.location.search).get('server');
  if (server) query.set('server', server);
  return `/?${query.toString()}`;
}

/** Any other `?mock` in the address bar runs the demo table in the browser instead of connecting to a server. */
export const isMockMode = (): boolean => mock() !== null && !isPractice();

/** The demo has no server to ask: `?mock&lang=en` shows it in English. */
export const mockLanguage = (): 'tr' | 'en' => (new URLSearchParams(window.location.search).get('lang') === 'en' ? 'en' : 'tr');

export function toWebSocketUrl(serverUrl: string): string {
  const url = new URL('/ws', serverUrl);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}
