import { useSyncExternalStore } from 'react';

/** How this browser shows the game, and how loud. It belongs to the device and not to the player: a phone and a desk want different letters. */
export interface Look {
  theme: 'night' | 'day' | 'device';
  /** Every letter of the screens, in percent. */
  text: 90 | 100 | 115 | 130;
  /** The story alone, on top of that. */
  story: 100 | 115 | 130 | 150;
  /** How loud the small sounds are, in percent. */
  sound: 0 | 40 | 100;
}

const KEY = 'dnd.look';
const USUAL: Look = { theme: 'night', text: 100, story: 100, sound: 100 };
const VALUES: { readonly [K in keyof Look]: readonly Look[K][] } = { theme: ['night', 'day', 'device'], text: [90, 100, 115, 130], story: [100, 115, 130, 150], sound: [0, 40, 100] };
/** The colour of the browser's own bar around the page. */
const BAR = { night: '#0f0e13', day: '#ece3d0' };

const daylight = window.matchMedia('(prefers-color-scheme: light)');
const listeners = new Set<() => void>();

function read(): Look {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Partial<Look>;
    const known = <K extends keyof Look>(key: K): Look[K] => VALUES[key].find((value) => value === saved[key]) ?? USUAL[key];
    return { theme: known('theme'), text: known('text'), story: known('story'), sound: known('sound') };
  } catch {
    return USUAL;
  }
}

let look = read();

function apply(): void {
  const theme = look.theme === 'device' ? (daylight.matches ? 'day' : 'night') : look.theme;
  const root = document.documentElement;
  root.dataset['theme'] = theme;
  root.style.fontSize = look.text === 100 ? '' : `${look.text}%`;
  root.style.setProperty('--story-size', `${look.story / 100}`);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[theme]);
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme === 'day' ? 'light' : 'dark');
}

// Loading this file is enough to put the look on, before anything is drawn.
apply();
daylight.addEventListener('change', apply);
// The same game in another tab follows.
window.addEventListener('storage', (event) => {
  if (event.key !== KEY) return;
  look = read();
  apply();
  for (const listener of listeners) listener();
});

export function changeLook(change: Partial<Look>): void {
  look = { ...look, ...change };
  apply();
  try {
    window.localStorage.setItem(KEY, JSON.stringify(look));
  } catch {
    // Private browsing: the look lasts for this visit.
  }
  for (const listener of listeners) listener();
}

export const currentLook = (): Look => look;

export const useLook = (): Look =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => look,
  );
