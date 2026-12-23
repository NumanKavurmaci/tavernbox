import { currentLanguage } from '../i18n.ts';
import all from './shots/shots.json';

/** A picture of the game as its players see it, in the table's language. */
export interface Shot {
  url: string;
  /** Its size on a screen; the file itself is sharper. */
  width: number;
  height: number;
  /** Where the numbers go that the text explains, in percent from the left and the top. */
  marks: readonly (readonly number[])[];
}

type Sized = Omit<Shot, 'url' | 'marks'> & { marks?: number[][] };

const FILES = import.meta.glob<string>('./shots/*/*.webp', { query: '?url', import: 'default', eager: true });

export const SHOTS: Readonly<Record<string, Readonly<Record<string, Sized>>>> = all;

/** The picture of that name, or null when there is none. "-phone" is the same screen on a phone. */
export function shot(name: string, language: string = currentLanguage()): Shot | null {
  const size = SHOTS[language]?.[name];
  const url = FILES[`./shots/${language}/${name}.webp`];
  return size && url ? { marks: [], ...size, url } : null;
}
