import { describe, expect, it } from 'vitest';
import battle from './battle/en.json';
import english from './en.json';
import gm from './gm/en.json';
import guide from './guide/en.json';
import practice from './practice/en.json';

const TURKISH = /[çğıöşüÇĞİÖŞÜ]/;
/** The demo table's story exists in Turkish only; keywords.ts reads what the server wrote and castWords.ts and guide/spellNames.ts what a player writes, in both languages. */
const LEFT_OUT = /^\.\/mock\/|^\.\/(?:keywords|castWords|guide\/spellNames)\.ts$|\.test\.ts$/;

const files = Object.entries(import.meta.glob<string>('./**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }))
  .filter(([file]) => !LEFT_OUT.test(file))
  .map(([file, source]) => ({ file, code: source.replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm, '') }));

const CALL = /\btx?\(\s*'((?:[^'\\]|\\.)*)'/g;
const used = new Set(files.flatMap(({ code }) => [...code.matchAll(CALL)].map((call) => call[1]!.replaceAll("\\'", "'"))));

const texts: Readonly<Record<string, string>> = { ...english, ...battle, ...gm, ...guide, ...practice };

/** What the server and the shared schemas say to players, with their numbers and values as slots. */
const fromServer = Object.values(
  import.meta.glob<string>(['../../server/src/{accounts,account-routes,gateway,parties,practice}.ts', '../../../packages/shared/src/account.ts'], { query: '?raw', import: 'default', eager: true }),
)
  .join('\n')
  .replace(/\$\{\w+\}|\d+/g, '{0}');

describe('English texts', () => {
  it('has English for every text on the screens', () => {
    expect([...used].filter((text) => !(text in texts))).toEqual([]);
  });

  it('keeps no English whose Turkish is gone', () => {
    expect(Object.keys(texts).filter((text) => !used.has(text) && !fromServer.includes(text))).toEqual([]);
  });

  it('fills the same slots in both languages', () => {
    const slots = (text: string) => [...new Set([...text.matchAll(/\{(\w+)/g)].map((slot) => slot[1]))].sort();
    expect(Object.entries(texts).filter(([turkish, translation]) => String(slots(turkish)) !== String(slots(translation)))).toEqual([]);
  });

  it('leaves no Turkish outside t()', () => {
    const left = files.flatMap(({ file, code }) => code.replace(CALL, '').split('\n').filter((line) => TURKISH.test(line)).map((line) => `${file}: ${line.trim()}`));
    expect(left).toEqual([]);
  });
});
