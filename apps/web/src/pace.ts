import type { TableSettingsView } from '@dnd/shared';

/**
 * How fast this table plays: 'standard' gives everyone time to see and hear what happens, 'fast'
 * goes straight to what came of it. The table decides it, so it is the same on every screen.
 */
let fast = false;

/** Takes over what the table at hand has decided; a page has one table at a time. */
export function setPace(settings: TableSettingsView | undefined): void {
  const wanted = settings?.current.gameSpeed === 'fast';
  if (wanted === fast) return;
  fast = wanted;
  document.documentElement.toggleAttribute('data-fast', fast);
}

export const isFast = (): boolean => fast;

/** What the player picked for flashing lights; appearance.ts writes it there. */
const lights = (): string | undefined => document.documentElement.dataset['lights'];

/** Nothing moves: the player or this device asks for it, or the table does. */
export const stillness = (): boolean => fast || lights() === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Nothing flashes or shakes, though it may move. The rest of it is in calm.css. */
export const calmly = (): boolean => (lights() ?? 'full') !== 'full';
