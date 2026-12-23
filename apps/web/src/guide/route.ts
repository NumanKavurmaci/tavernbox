import { useCallback, useEffect, useLayoutEffect, useState, type MouseEvent, type RefObject } from 'react';

const ROOT = '/guide';

/** Whether an address belongs to the guide and not to the game. */
export const isGuide = (pathname: string): boolean => pathname === ROOT || pathname.startsWith(`${ROOT}/`);

/** The parts of an address after /guide: "/guide/spells/fireball" is ["spells", "fireball"]. */
export const guideParts = (pathname: string): string[] =>
  pathname
    .slice(ROOT.length)
    .split('/')
    .filter(Boolean)
    .map((part) => part.toLowerCase());

/** The address of a page of the guide. It keeps saying which server to ask, if this one does. */
export function guideHref(parts: readonly string[] = [], filters: Readonly<Record<string, string>> = {}): string {
  const query = new URLSearchParams(filters);
  const server = new URLSearchParams(window.location.search).get('server');
  if (server) query.set('server', server);
  const search = query.toString();
  return [ROOT, ...parts].join('/') + (search ? `?${search}` : '');
}

export interface GuidePlace {
  parts: readonly string[];
  search: URLSearchParams;
}

const here = (): GuidePlace => ({ parts: guideParts(window.location.pathname), search: new URLSearchParams(window.location.search) });

interface Scrolled {
  scroll?: number;
}

/** Where the reader is. `scroller` is what scrolls: a new page opens at its top, Back returns to where the last one was left. */
export function useGuidePlace(scroller: RefObject<HTMLElement | null>) {
  const [place, setPlace] = useState(here);
  useEffect(() => {
    const follow = () => setPlace(here());
    window.addEventListener('popstate', follow);
    return () => window.removeEventListener('popstate', follow);
  }, []);
  const page = place.parts.join('/');
  useLayoutEffect(() => {
    scroller.current?.scrollTo(0, (window.history.state as Scrolled | null)?.scroll ?? 0);
  }, [page, scroller]);

  const open = useCallback(
    (href: string) => {
      window.history.replaceState({ scroll: scroller.current?.scrollTop ?? 0 }, '');
      window.history.pushState(null, '', href);
      setPlace(here());
    },
    [scroller],
  );
  /** Changes the filters of the page; Back leaves the page instead of undoing them one by one. */
  const filter = useCallback((href: string) => {
    window.history.replaceState(window.history.state, '', href);
    setPlace(here());
  }, []);
  /** Follows links inside the guide without loading the page again; put it around everything. */
  const onClick = useCallback(
    (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest('a');
      if (!link || link.target || link.origin !== window.location.origin || !isGuide(link.pathname)) return;
      event.preventDefault();
      open(link.href);
    },
    [open],
  );
  return { place, filter, onClick };
}
