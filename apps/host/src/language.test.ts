import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { chosenLanguage, say } from './language.mjs';
import { translate } from '../page/translate.mjs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const words = JSON.parse(read('../page/en.json')) as Record<string, string>;
const env = (GAME_LANGUAGE?: string) => ({ values: () => ({ GAME_LANGUAGE }) });

/** Seen by nobody who uses the panel, the same in every language, or shown next to its translation. */
const LEFT_AS_IS = new Set(['Türkçe', 'Hangi dilde oynayalım?', 'Yalnız bu bilgisayardan açılır.', 'Dil / Language', 'Online', 'Model', 'Which language shall we play in?', 'Tavernbox', 'Game Master', 'Registered tunnel connection', 'Available on the internet', 'Saved games', 'Last problem shown']);

/** What the code says to people: the literals with Turkish letters or that begin like a sentence, and those handed to something that shows them. */
function textsOfCode(code: string) {
  const literals = [...code.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map((match) => match[1]!).filter((text) => /[çğıöşüÇĞİÖŞÜ’“]|^[A-Z][a-z]+ [a-z]/.test(text));
  const shown = [...code.matchAll(/(?:\bt|say|step|Problem)\((?:env, )?'([^']+)'/g)].map((match) => match[1]!);
  return [...literals, ...shown];
}

function textsOfPage(html: string) {
  const body = html.slice(html.indexOf('<body>'));
  const labels = [...body.matchAll(/aria-label="([^"]+)"/g)].map((match) => match[1]!);
  return [...body.replace(/<[^>]+>/g, '\n').split('\n').map((line) => line.trim()).filter(Boolean), ...labels];
}

const sources = readdirSync(new URL('.', import.meta.url)).filter((name) => name.endsWith('.mjs')).map((name) => read(name));
const texts = new Set([...[...sources, read('../page/panel.js')].flatMap(textsOfCode), ...textsOfPage(read('../page/index.html'))].filter((text) => !LEFT_AS_IS.has(text)));

it('has every text in English', () => {
  expect([...texts].filter((text) => !Object.hasOwn(words, text))).toEqual([]);
});

it('fills the same places in both languages', () => {
  const places = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(String).sort();
  for (const [turkish, english] of Object.entries(words)) expect(places(english), turkish).toEqual(places(turkish));
  expect(translate({ '{name} geldi': '{name} is here' }, '{name} geldi', { name: 'Ada' })).toBe('Ada is here');
  expect(translate({}, 'constructor')).toBe('constructor');
});

it('keeps no translation that nothing shows', () => {
  const all = [...sources, read('../page/panel.js'), read('../page/index.html')].join('\n');
  expect(Object.keys(words).filter((text) => !all.includes(text))).toEqual([]);
});

it('knows the language the host chose', () => {
  expect([env('en'), env(' TR '), env(''), env('xx'), env()].map(chosenLanguage)).toEqual(['en', 'tr', null, null, null]);
  const failure = 'Tavernbox açılamadı. Bilgisayarı yeniden başlatıp bir daha dene.';
  expect(say(env('tr'), failure)).toBe(failure);
  expect(say(env('en'), failure)).toMatch(/^Tavernbox could not/);
});
