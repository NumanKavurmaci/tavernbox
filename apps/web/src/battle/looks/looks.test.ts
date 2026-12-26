import { expect, it } from 'vitest';
import type { Creature } from '../contract.ts';
import challenge from './challenge.json';
import english from './en/looks.json';
import { challengeOf, kindOf, measuresOf } from './looks.ts';
import measures from './measures.json';
import turkish from './tr/looks.json';

/** Those the summoning spells call: they have no stat block in the SRD's list. */
const CALLED = ['aberrant-spirit', 'animated-object', 'beast-of-the-land', 'beast-of-the-sea', 'beast-of-the-sky', 'bestial-spirit', 'celestial-spirit', 'construct-spirit', 'draconic-spirit', 'elemental-spirit', 'fey-spirit', 'fiendish-spirit', 'giant-insect', 'otherworldly-steed', 'undead-spirit'];

it('knows the looks of every monster, in both languages', () => {
  const monsters = Object.values(import.meta.glob<Array<{ index: string; challenge_rating: number }>>('../../../../../packages/srd-data/{data/5e-SRD-Monsters,data-extra/monsters}.json', { import: 'default', eager: true })).flat();
  const all = [...monsters.map(({ index }) => index), ...CALLED].sort();
  for (const file of [turkish, english, measures]) expect(Object.keys(file).sort()).toEqual(all);
  expect(challenge).toEqual(Object.fromEntries(monsters.map(({ index, challenge_rating }) => [index, challenge_rating])));
});

it('tells nothing the players have to find out', () => {
  const words = /(?<!\p{L})(HP|AC|CR|DC|XP|Hit Points|Armor Class|hasar|bağışık|direnç|damage|immune|resistan|vulnerab)(?!\p{L})/u;
  expect([...Object.values(turkish), ...Object.values(english)].filter((text) => words.test(text))).toEqual([]);
});

it('measures in words a table uses', () => {
  expect(measuresOf('ogre')).toEqual([['Boyu', 'yaklaşık 3 m'], ['Ağırlığı', 'yaklaşık 280 kg']]);
  expect(measuresOf('adult-red-dragon')).toEqual([['Uzunluğu', 'yaklaşık 15 m'], ['Ağırlığı', 'yaklaşık 9 ton']]);
  expect(measuresOf('ghost')[1]).toEqual(['Ağırlığı', 'yok gibi']);
  expect(measuresOf('somebody')).toEqual([]);
});

it('rates a monster as the rules write it', () => {
  expect(['ogre', 'goblin-warrior', 'adult-red-dragon', 'fey-spirit'].map(challengeOf)).toEqual(['2', '1/4', '17', null]);
});

it('looks at what a creature is now', () => {
  expect(kindOf({ kind: 'character', ref: 'mira' } as Creature)).toBeNull();
  expect(kindOf({ kind: 'character', ref: 'mira', form: { index: 'brown-bear', name: 'Brown Bear' } } as Creature)).toBe('brown-bear');
  expect(kindOf({ kind: 'monster', ref: 'ogre' } as Creature)).toBe('ogre');
});
