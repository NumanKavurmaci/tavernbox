import { expect, it } from 'vitest';
import en from '@dnd/srd-data/en/glossary.json' with { type: 'json' };
import tr from '@dnd/srd-data/tr/glossary.json' with { type: 'json' };
import { termReader } from '@dnd/srd-data/terms';
import { DAMAGE_TYPES, dealtType, paragraphsOf, readRules, withEnglish } from './ruleWords.ts';

const turkish = termReader(withEnglish(tr));
const english = termReader(withEnglish(en));
const marked = (text: string, read = turkish) => readRules(text, read).filter(({ kind }) => kind).map(({ text: words, kind, term }) => `${kind === 'damage' ? term : kind}: ${words}`);

it('finds terms, dice, Difficulty Classes and types of damage in both languages', () => {
  expect(marked('Her yaratık Çeviklik Kurtarma Atışı yapar (Zorluk Derecesi 15): başaramazsa 8d6 Ateş hasarı alır.')).toEqual(['term: Çeviklik', 'term: Kurtarma Atışı', 'dc: Zorluk Derecesi 15', 'dice: 8d6', 'fire: Ateş']);
  expect(marked('taking 5d6 Fire damage and 5d6 Radiant damage on a failed DC 15 Dexterity saving throw', english)).toEqual(['dice: 5d6', 'fire: Fire', 'dice: 5d6', 'radiant: Radiant', 'dc: DC 15', 'term: Dexterity', 'term: saving throw']);
  expect(marked('1d4 + 1 Güç hasarı verir')).toEqual(['dice: 1d4 + 1', 'force: Güç']);
});

it('also knows the English names in a Turkish text', () => {
  expect(marked('Dexterity saving throw atar, 8d6 Fire hasar alır; DC 15')).toEqual(['term: Dexterity', 'term: saving throw', 'dice: 8d6', 'fire: Fire', 'dc: DC 15']);
});

it('leaves names and plain words alone, and loses nothing', () => {
  expect(marked('Fire Bolt yaparsın; a cold wind, a fire. Light')).toEqual([]);
  const text = 'Zorluk Derecesi 15 olan 2d8 + 3 Ateş hasarı; Fire Bolt, Zorluk Derecesi 12.';
  expect(readRules(text, turkish).map((piece) => piece.text).join('')).toBe(text);
  expect(marked('Hedef 2d8 + büyü bonusun kadar iyileşir.', undefined)).toEqual(['dice: 2d8']);
});

it('has every type of damage in the glossary', () => {
  for (const type of DAMAGE_TYPES) expect(tr).toHaveProperty(type);
});

it('knows what a spell deals, and where its higher slots begin', () => {
  expect(dealtType('8d6 Ateş hasarı', turkish)).toBe('fire');
  expect(dealtType('Ateş Direnci', turkish)).toBeUndefined();
  expect(paragraphsOf('Bir. Üst seviye spell slot her seviye için 1d6 ekler.')).toEqual(['Bir.', 'Üst seviye spell slot her seviye için 1d6 ekler.']);
});
