import { readSession } from './account/session.ts';
import { parseRoute } from './route.ts';
import { findServer } from './serverUrl.ts';

/** The version this page was built from; nothing while developing without a build. */
export const VERSION: string = import.meta.env.VITE_APP_VERSION ?? '';

const REPOSITORY = 'https://github.com/NumanKavurmaci/tavernbox';
/** What fits into an address every browser and GitHub take. */
const MAX_IN_ADDRESS = 2500;
/** An error that comes back with every frame is told to the server only so often. */
const MAX_TOLD = 5;

/** What went wrong in the page, in the words of the browser. */
export interface Crash {
  message: string;
  stack: string;
}

/** Firefox and Safari leave the message out of the stack, Chrome puts it first. `where` is React's list of the components around it. */
export function readCrash(error: unknown, where = ''): Crash {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const stack = error instanceof Error ? (error.stack ?? '').replace(message, '').trim() : '';
  // An address in it can hold the code of an invitation.
  const clean = (text: string) => text.replace(/([?&](?:signup-code|token)=)[^&\s)]+/gi, '$1…');
  return { message: clean(message).slice(0, 500), stack: clean([stack, where.trim()].filter(Boolean).join('\n')).slice(0, 6000) };
}

/** What a player copies for the host or puts into a report. */
export function crashText({ message, stack }: Crash): string {
  return [message, `Tavernbox ${VERSION || '?'}, ${window.location.pathname}`, navigator.userAgent, '', stack].join('\n').trim();
}

/** The form for reporting a mistake, filled in as far as the page knows. */
export function issueHref(crash: Crash): string {
  const query = new URLSearchParams({ template: 'bug_report.yml', version: VERSION, details: crashText(crash).slice(0, MAX_IN_ADDRESS) });
  return `${REPOSITORY}/issues/new?${query.toString()}`;
}

const told = new Set<string>();

/** Writes it into the host's log, because a player seldom says more than "it does not work". Silence when that fails too. */
export async function tellServer(crash: Crash): Promise<void> {
  if (told.has(crash.message) || told.size >= MAX_TOLD) return;
  told.add(crash.message);
  try {
    const { pathname, href } = window.location;
    const { url, id } = await findServer(parseRoute(new URL(href)).slug);
    const session = readSession(id);
    if (!session) return;
    await fetch(new URL('/api/crash', url), {
      method: 'POST',
      headers: { authorization: `Bearer ${session.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ...crash, version: VERSION, page: pathname.slice(0, 200), browser: navigator.userAgent.slice(0, 300) }),
    });
  } catch {
    // The screen still shows it.
  }
}

/** Also what goes wrong outside the screens, such as in a click: the page goes on, so only the log hears of it. */
export function listenForCrashes(): void {
  window.addEventListener('error', ({ error }) => {
    if (error) void tellServer(readCrash(error));
  });
  window.addEventListener('unhandledrejection', ({ reason }) => {
    if (reason instanceof Error) void tellServer(readCrash(reason));
  });
}
