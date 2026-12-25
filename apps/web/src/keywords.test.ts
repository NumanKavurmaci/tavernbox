import { describe, expect, it } from 'vitest';
import { namedAt, readerOf, type Named, type WordKind } from './keywords.ts';

const named: Named = new Map<string, WordKind>([['Lira', 'friend'], ['Can', 'friend'], ['Ogre 1', 'foe'], ['Ogre', 'foe'], ['Fire Bolt', 'spell'], ["Hunter's Mark", 'spell'], ['Greatclub', 'attack']]);
const read = readerOf(named);
const told = (text: string, rules = true) => read(text, rules).flatMap(({ text: word, kind }) => (kind ? [`${kind}:${word}`] : []));

describe('the words that have a colour', () => {
  it('reads a line of the rules, in either language, and loses none of it', () => {
    const line = "Ogre 1, Lira'ya Greatclub ile saldırıyor: d20 14 + 6 = 20, AC 17, isabet.";
    expect(told(line)).toEqual(['foe:Ogre 1', 'friend:Lira', 'attack:Greatclub', 'math:d20 14 + 6 = 20', 'math:AC 17', 'good:isabet']);
    expect(read(line, true).map(({ text }) => text).join('')).toBe(line);
    expect(told('Ogre 1 attacks Lira with Greatclub: d20 3, miss.')).toEqual(['foe:Ogre 1', 'friend:Lira', 'attack:Greatclub', 'math:d20 3', 'bad:miss']);
    expect(told('Lira: d20 11/1 (Disadvantage) + 8 = 9, ıska.')).toEqual(['friend:Lira', 'math:d20 11/1', 'feature:Disadvantage', 'math:+ 8 = 9', 'bad:ıska']);
    expect(told('Lira, 12 Bludgeoning damage alıyor (Greatclub).')).toEqual(['friend:Lira', 'damage:12 Bludgeoning damage', 'attack:Greatclub']);
    expect(told('Lira, 0 Hit Points: yere düştü.')).toEqual(['friend:Lira', 'bad:0 Hit Points', 'bad:yere düştü']);
    expect(told('Lira, 9 Hit Points kazanıyor (Cure Wounds).')).toEqual(['friend:Lira', 'heal:9 Hit Points']);
    expect(told('Lira, 13 Temporary Hit Points kazanıyor.')).toEqual(['friend:Lira', 'heal:13 Temporary Hit Points']);
    expect(told('Ogre 1 artık Prone.')).toEqual(['foe:Ogre 1', 'condition:Prone']);
  });

  it('knows the Turkish words of the log', () => {
    expect(told("Ogre 1, Lira'ya Greatclub ile saldırıyor: d20 12 + gizli bonus, Zırh Sınıfı 17, isabet.")).toEqual(['foe:Ogre 1', 'friend:Lira', 'attack:Greatclub', 'math:d20 12', 'math:+ gizli bonus', 'math:Zırh Sınıfı 17', 'good:isabet']);
    expect(told('Lira: d20 11/1 (Dezavantaj) + 8 = 9, Kritik Vuruş.')).toEqual(['friend:Lira', 'math:d20 11/1', 'feature:Dezavantaj', 'math:+ 8 = 9', 'good:Kritik Vuruş']);
    expect(told('Lira, 0 Sağlık Puanı: yere düştü.')).toEqual(['friend:Lira', 'bad:0 Sağlık Puanı', 'bad:yere düştü']);
  });

  it('takes the longest name, and either apostrophe', () => {
    expect(told('Lira Fire Bolt ve Hunter’s Mark kullandı.')).toEqual(['friend:Lira', 'spell:Fire Bolt', 'spell:Hunter’s Mark']);
  });

  it('leaves the words of a story alone', () => {
    expect(told('Canavar başarılı bir hamleyle Lira’nın üstüne atladı. She was hit, and Ogres laughed.', false)).toEqual(['friend:Lira']);
  });
});

describe('the features behind what happened', () => {
  it('are words of their own in a line of the rules, and ordinary words in a story', () => {
    const events = [{ type: 'damage', targetId: 'o1', source: 'Greatsword', parts: [{ label: 'Greatsword' }, { label: 'Sneak Attack' }], boosts: ['Rage'] }];
    const game = { party: [], combat: null, events: [{ type: 'combat', seq: 1, at: '', events, lines: [] }] } as unknown as Parameters<typeof namedAt>[0];
    const words = (text: string, rules: boolean) => readerOf(namedAt(game))(text, rules).flatMap(({ text: word, kind }) => (kind === 'feature' ? [word] : []));
    expect(words('Ogre, 12 Slashing damage alıyor (Greatsword + Rage + Sneak Attack).', true)).toEqual(['Rage', 'Sneak Attack']);
    expect(words('Ogre, 3 Slashing damage alıyor (Greatsword, Graze).', true)).toEqual(['Graze']);
    expect(words('d20 4/17 (Advantage: Vex) + 5 = 22, isabet.', true)).toEqual(['Advantage', 'Vex']);
    expect(words('Push the door, and let it Graze the floor.', false)).toEqual([]);
  });
});
