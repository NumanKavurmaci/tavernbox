import { useCallback, useEffect, useRef, useState } from 'react';

/** Where the player is: at the table /games/<slug>, or with no slug in the lobby. */
export interface Route {
  slug: string | null;
  /** The code an invitation link carries; empty when there is none. */
  signupCode: string;
}

const TABLE_PATH = /^\/games\/([a-z0-9-]{3,40})\/?$/i;
const CODE = 'signup-code';

export function parseRoute(url: URL): Route {
  const slug = TABLE_PATH.exec(url.pathname)?.[1]?.toLowerCase() ?? null;
  return { slug, signupCode: slug ? (url.searchParams.get(CODE) ?? '') : '' };
}

/** Every other parameter, such as the server's address, stays. */
function addressOf({ slug, signupCode }: Route): string {
  const url = new URL(window.location.href);
  url.pathname = slug ? `/games/${slug}` : '/';
  if (signupCode) url.searchParams.set(CODE, signupCode);
  else url.searchParams.delete(CODE);
  return url.pathname + url.search;
}

/** An invitation to a table on the page at `base`; without a code where having the link is enough. */
export function inviteLink(base: string, slug: string, signupCode: string | null): string {
  const url = new URL(`/games/${slug}`, base);
  const server = new URLSearchParams(window.location.search).get('server');
  if (server && url.origin === window.location.origin) url.searchParams.set('server', server);
  if (signupCode) url.searchParams.set(CODE, signupCode);
  return url.toString();
}

/** The invitation in what a player pasted, if it is one. */
export function readInviteLink(text: string): { url: URL; route: Route } | null {
  try {
    const url = new URL(text.trim());
    const route = parseRoute(url);
    return /^https?:$/.test(url.protocol) && route.slug ? { url, route } : null;
  } catch {
    return null;
  }
}

export function useRoute() {
  const [route, setRoute] = useState(() => parseRoute(new URL(window.location.href)));
  useEffect(() => {
    const follow = () => setRoute(parseRoute(new URL(window.location.href)));
    window.addEventListener('popstate', follow);
    return () => window.removeEventListener('popstate', follow);
  }, []);
  const goTo = useCallback((slug: string | null, signupCode = '') => {
    const next = { slug, signupCode };
    window.history.pushState(null, '', addressOf(next));
    setRoute(next);
  }, []);
  /** Takes the code out of the address bar once it has done its work, so it is not passed on by accident. */
  const forgetCode = useCallback(() => {
    setRoute((route) => {
      const next = { ...route, signupCode: '' };
      window.history.replaceState(null, '', addressOf(next));
      return next;
    });
  }, []);
  return { route, goTo, forgetCode };
}

/** What the phone's Back closes, the topmost last. They share one entry of the browser's history. */
const covers: Array<() => void> = [];
let leaving = false;

const holdsEntry = (): boolean => (window.history.state as { cover?: boolean } | null)?.cover === true;

/** After the screens of this moment have come and gone: one entry while something is open, none otherwise. */
function settleEntry(): void {
  setTimeout(() => {
    if (leaving) return;
    if (covers.length > 0 && !holdsEntry()) window.history.pushState({ cover: true }, '');
    else if (covers.length === 0 && holdsEntry()) {
      leaving = true;
      window.history.back();
    }
  });
}

function onBack(): void {
  if (!leaving && !holdsEntry()) covers.at(-1)?.();
  leaving = false;
  settleEntry();
}

/** While `open`, the browser's Back calls `close` instead of leaving the table. */
export function useBack(open: boolean, close: () => void): void {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    if (covers.length === 0) window.addEventListener('popstate', onBack);
    const cover = () => closeRef.current();
    covers.push(cover);
    settleEntry();
    return () => {
      covers.splice(covers.indexOf(cover), 1);
      settleEntry();
    };
  }, [open]);
}
