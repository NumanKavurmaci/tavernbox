import { useEffect, useRef } from 'react';
import { isTyping } from '../typing.ts';

/** What a number picks: a move of the open tab or, once one is chosen, a creature it can be aimed at. The same buttons count themselves in turn.css. */
const NUMBERED = '.layout-battle .turn-group button:not(:disabled), .bt-aiming .bt-target';
/** The button that does what has been chosen. */
const CONFIRM = '.bt-main :is(.turn-target, .turn-walk) button:not(.ghost, :disabled)';

/** The fight from the keyboard: numbers pick, left and right turn the tabs, Enter does it and Escape lets go of it. */
export function useFightKeys(active: boolean, { cancel, turnTab }: { cancel: () => boolean; turnTab: (by: 1 | -1) => void }): void {
  const act = useRef({ cancel, turnTab });
  act.current = { cancel, turnTab };
  useEffect(() => {
    if (!active) return;
    const press = (key: string): boolean => {
      if (key === 'Escape') return act.current.cancel();
      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        act.current.turnTab(key === 'ArrowRight' ? 1 : -1);
        return true;
      }
      const button = key === 'Enter' ? document.querySelector<HTMLElement>(CONFIRM) : /^[1-9]$/.test(key) ? document.querySelectorAll<HTMLElement>(NUMBERED)[Number(key) - 1] : null;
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
