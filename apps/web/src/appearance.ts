import { useSyncExternalStore } from 'react';

/** What the sounds of the game belong to; each has its own level. */
export const SOUND_KINDS = ['dice', 'blow', 'spell', 'step', 'event'] as const;
export type SoundKind = (typeof SOUND_KINDS)[number];

/** How this browser shows the game, and how loud. It belongs to the device and not to the player: a phone and a desk want different letters. */
export interface Look {
  theme: 'night' | 'day' | 'device';
  /** Every letter of the screens, in percent. */
  text: 90 | 100 | 115 | 130;
  /** The story alone, on top of that. */
  story: 100 | 115 | 130 | 150;
  /** How loud the game is as a whole, in percent. */
  sound: number;
  /** Silent for now; the levels are kept for when it is not. */
  muted: boolean;
  /** How loud each kind of sound is, in percent of the whole. */
  mix: Readonly<Record<SoundKind, number>>;
  /** Whether a fight stops for this player's own dice, or they are thrown by themselves. */
  fightDice: 'show' | 'hide';
  /** For eyes that flashes hurt: 'soft' leaves out what flashes, flickers and shakes, 'off' everything that moves on its own. */
  lights: 'full' | 'soft' | 'off';
  /** For ears that sudden sounds hurt: 'soft' lets every sound swell and takes the sharp notes out of it. */
  sounds: 'full' | 'soft';
  /** Whether feet are heard on the map; their level is kept for when they are again. */
  steps: 'on' | 'off';
  /** Whether creatures are shown with their pictures; without, each has its icon. */
  creatures: 'on' | 'off';
  /** Whether a turn with nothing left to do in it waits for the button, or ends by itself after a short count. */
  endTurn: 'press' | 'auto';
  /** Whether what the Game Master suggests stands above the box; its own button on the table folds it. */
  suggestions: 'show' | 'hide';
  /** Whether the card on the ground of a fight's map is unfolded; its own header folds it. */
  arena: 'show' | 'hide';
}

const KEY = 'dnd.look';
const USUAL: Look = { theme: 'night', text: 100, story: 100, sound: 100, muted: false, mix: { dice: 100, blow: 100, spell: 100, step: 100, event: 100 }, fightDice: 'show', lights: 'full', sounds: 'full', steps: 'on', creatures: 'on', endTurn: 'press', suggestions: 'show', arena: 'hide' };
type Picked = Exclude<keyof Look, 'sound' | 'muted' | 'mix'>;
const VALUES: { readonly [K in Picked]: readonly Look[K][] } = { theme: ['night', 'day', 'device'], text: [90, 100, 115, 130], story: [100, 115, 130, 150], fightDice: ['show', 'hide'], lights: ['full', 'soft', 'off'], sounds: ['full', 'soft'], steps: ['on', 'off'], creatures: ['on', 'off'], endTurn: ['press', 'auto'], suggestions: ['show', 'hide'], arena: ['show', 'hide'] };
/** The colour of the browser's own bar around the page. */
const BAR = { night: '#0f0e13', day: '#ece3d0' };

const daylight = window.matchMedia('(prefers-color-scheme: light)');
const listeners = new Set<() => void>();

const level = (saved: unknown): number => (typeof saved === 'number' && saved >= 0 && saved <= 100 ? saved : 100);

/** What a browser kept, with the usual for whatever it did not. Sounds that were switched off before there was a mute come back muted. */
export function lookFrom(saved: Partial<Look>): Look {
  const known = <K extends Picked>(key: K): Look[K] => VALUES[key].find((value) => value === saved[key]) ?? USUAL[key];
  const off = saved.sound === 0 && saved.muted === undefined;
  return {
    theme: known('theme'),
    text: known('text'),
    story: known('story'),
    sound: off ? USUAL.sound : level(saved.sound),
    muted: off || saved.muted === true,
    mix: { dice: level(saved.mix?.dice), blow: level(saved.mix?.blow), spell: level(saved.mix?.spell), step: level(saved.mix?.step), event: level(saved.mix?.event) },
    fightDice: known('fightDice'),
    lights: known('lights'),
    sounds: known('sounds'),
    steps: known('steps'),
    creatures: known('creatures'),
    endTurn: known('endTurn'),
    suggestions: known('suggestions'),
    arena: known('arena'),
  };
}

function read(): Look {
  try {
    return lookFrom((JSON.parse(window.localStorage.getItem(KEY) ?? '{}') ?? {}) as Partial<Look>);
  } catch {
    return USUAL;
  }
}

let look = read();

function apply(): void {
  const theme = look.theme === 'device' ? (daylight.matches ? 'day' : 'night') : look.theme;
  const root = document.documentElement;
  root.dataset['theme'] = theme;
  root.dataset['lights'] = look.lights;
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

/** Whether this kind of sound is wanted at all, however loud the game is. */
export const isWanted = ({ mix, steps }: Look, kind: SoundKind): boolean => mix[kind] > 0 && (kind !== 'step' || steps === 'on');

export const isSilent = ({ muted, sound }: Look): boolean => muted || sound === 0;

/** Off and on with one press. Coming back from a level of nothing, there has to be something to hear. */
export const toggleSound = (): void => changeLook(isSilent(look) ? { muted: false, sound: look.sound || USUAL.sound } : { muted: true });

export const useLook = (): Look =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => look,
  );
