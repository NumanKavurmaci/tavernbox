import { Fragment, createElement, type ReactNode } from 'react';

/**
 * The table's language. The host picks it when setting Tavernbox up and the server says which one it is,
 * so nothing here asks the player. The Turkish text itself is the key; en.json holds the English for it.
 * Names (spells, classes, monsters, items, features) are English in both; rules terms are Turkish in Turkish,
 * as the glossary of srd-data names them.
 */
export type Language = 'tr' | 'en';

const REMEMBERED = 'dnd.language';

let language: Language = 'tr';
let texts: Readonly<Record<string, string>> = {};
let ruleNames: Readonly<Record<string, string>> = {};

export const currentLanguage = (): Language => language;

/** For dates, times and speech recognition. */
export const locale = (): string => (language === 'en' ? 'en-US' : 'tr-TR');

/** Has to finish before the screens are imported: some of them build their labels as they load. */
export async function loadLanguage(next: Language): Promise<void> {
  if (next === 'en') {
    const files = await Promise.all(Object.values(import.meta.glob<Record<string, string>>(['./en.json', './battle/en.json', './gm/en.json', './guide/en.json', './practice/en.json'], { import: 'default' })).map((load) => load()));
    texts = Object.assign({}, ...files) as Record<string, string>;
    ruleNames = {};
  } else {
    texts = {};
    const { default: glossary } = await import('@dnd/srd-data/tr/glossary.json');
    ruleNames = Object.fromEntries(Object.entries(glossary).flatMap(([id, { name, english }]) => [[id, name], [`en:${english}`, name]]));
  }
  language = next;
  document.documentElement.lang = next;
  localStorage.setItem(REMEMBERED, next);
}

/** The language of the server; without an answer the one it had last time, or else the browser's. */
export async function findLanguage(serverUrl: Promise<string>): Promise<Language> {
  try {
    const answer = await fetch(new URL('/health', await serverUrl), { signal: AbortSignal.timeout(4000) });
    return ((await answer.json()) as { language?: Language }).language === 'en' ? 'en' : 'tr';
  } catch {
    const known = localStorage.getItem(REMEMBERED) ?? navigator.language;
    return known.startsWith('tr') ? 'tr' : 'en';
  }
}

/** The server turned out to speak another language than this page was loaded in. */
export function switchLanguage(next: Language): void {
  localStorage.setItem(REMEMBERED, next);
  window.location.reload();
}

/** What the table's language calls a rules term of the glossary: "prone" is "Düşmüş". Nothing where the rulebook's own word is used. */
export const ruleTerm = (id: string): string | undefined => ruleNames[id];

/** The same for a term known by what the rulebooks call it: "Difficulty Class" is "Zorluk Derecesi". */
export const ruleTermOf = (english: string): string => ruleNames[`en:${english}`] ?? english;

type Values = Readonly<Record<string, string | number | null | undefined>>;

/** "{n}" is a value; "{n?spell|spells}" is the word that goes with the number n. */
const SLOT = /\{(\w+)(?:\?([^|}]*)\|([^}]*))?\}/g;

/** The text in the table's language. */
export function t(text: string, values: Values | readonly string[] = {}): string {
  const all = values as Values;
  return (texts[text] ?? text).replace(SLOT, (_, name: string, one?: string, many?: string) =>
    many === undefined ? String(all[name] ?? '') : String(all[name]) === '1' ? one! : many,
  );
}

/** The same for a sentence with elements in it. */
export function tx(text: string, values: Readonly<Record<string, ReactNode>>): ReactNode {
  const parts: ReactNode[] = [];
  const source = texts[text] ?? text;
  let at = 0;
  for (const slot of source.matchAll(SLOT)) {
    const [whole, name = '', one, many] = slot;
    parts.push(source.slice(at, slot.index), many === undefined ? values[name] : String(values[name]) === '1' ? one : many);
    at = slot.index + whole.length;
  }
  return createElement(Fragment, null, ...parts, source.slice(at));
}

/** What the server answers when a purchase is too heavy (`mustCarry` in game.ts); it words it for the GM too, in English. */
const TOO_HEAVY = /^(.+) cannot carry that: the load would be ([\d.]+) lb, and .+ carries (\d+) lb at most/;

/** A message the server wrote for the player. Numbers in it can differ, so they are not part of the key. */
export function fromServer(message: string): string {
  const heavy = TOO_HEAVY.exec(message);
  if (heavy) {
    const [, name = '', load = '', capacity = ''] = heavy;
    return t('{name} bunu taşıyamaz: yükü {load} lb olur, en çok {capacity} lb taşıyabilir. Başka biri alsın ya da {name} önce bir şey satsın.', { name, load: Number(load).toLocaleString(locale()), capacity });
  }
  const numbers: string[] = [];
  return t(
    message.replace(/\d+/g, (number) => `{${numbers.push(number) - 1}}`),
    numbers,
  );
}
