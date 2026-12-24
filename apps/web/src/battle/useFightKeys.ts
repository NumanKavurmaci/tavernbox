import { useEffect, useRef } from 'react';
import { isTyping } from '../typing.ts';

const TILES = '.layout-battle .move-bar .tile';
const TABS = '.layout-battle .move-tabs .tab';
/** What a number picks: a move of the bar or, once one is chosen, a creature it can be aimed at. The same buttons count themselves in moveBar.css and turn.css. */
const numbered = () => {
  const targets = document.querySelectorAll<HTMLElement>('.bt-aiming .bt-target');
  return targets.length > 0 ? targets : document.querySelectorAll<HTMLElement>(`${TILES}:not([aria-disabled="true"])`);
};
/** The button that does what has been chosen. */
const CONFIRM = '.bt-main :is(.turn-target, .turn-walk) button:not(.ghost, :disabled)';

/** The fight from the keyboard: numbers pick, left and right go along the icons, up and down along the tabs, Enter does it and Escape lets go of it. */
export function useFightKeys(active: boolean, { cancel }: { cancel: () => boolean }): void {
  const act = useRef(cancel);
  act.current = cancel;
  useEffect(() => {
    if (!active) return;
    const press = (key: string): boolean => {
      if (key === 'Escape') return act.current();
      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        const tiles = [...document.querySelectorAll<HTMLElement>(TILES)];
        const at = tiles.indexOf(document.activeElement as HTMLElement);
        const next = tiles[at < 0 ? 0 : (at + (key === 'ArrowRight' ? 1 : -1) + tiles.length) % tiles.length];
        next?.focus();
        return Boolean(next);
      }
      if (key === 'ArrowUp' || key === 'ArrowDown') {
        const tabs = [...document.querySelectorAll<HTMLElement>(TABS)];
        const at = tabs.findIndex((tab) => tab.ariaSelected === 'true');
        const next = tabs[(at + (key === 'ArrowDown' ? 1 : -1) + tabs.length) % tabs.length];
        next?.click();
        return Boolean(next);
      }
      const button = key === 'Enter' ? document.querySelector<HTMLElement>(CONFIRM) : /^[1-9]$/.test(key) ? numbered()[Number(key) - 1] : null;
      button?.click();
      return Boolean(button);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || event.defaultPrevented || isTyping(event.target)) return;
      // A card or a panel over the fight has the keys.
      if (document.querySelector('dialog[open], .dice-moment, .side-open')) return;
      // Enter on a button presses that button, and the arrows on the map scroll it.
      if (event.target instanceof Element && event.target !== document.body && (event.key === 'Enter' || (event.key.startsWith('Arrow') && event.target.closest('.map-frame, .story-scroll')))) return;
      if (press(event.key)) event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);
}
