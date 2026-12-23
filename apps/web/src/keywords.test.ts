import { describe, expect, it } from 'vitest';
import { readerOf, type Named, type WordKind } from './keywords.ts';

const named: Named = new Map<string, WordKind>([['Lira', 'friend'], ['Can', 'friend'], ['Ogre 1', 'foe'], ['Ogre', 'foe'], ['Fire Bolt', 'spell'], ["Hunter's Mark", 'spell'], ['Greatclub', 'attack']]);
const read = readerOf(named);
const told = (text: string, rules = true) => read(text, rules).flatMap(({ text: word, kind }) => (kind ? [`${kind}:${word}`] : []));

describe('the words that have a colour', () => {
  it('reads a line of the rules, in either language, and loses none of it', () => {
    const line = "Ogre 1, Lira'ya Greatclub ile saldırıyor: d20 14 + 6 = 20, AC 17, isabet.";
    expect(told(line)).toEqual(['foe:Ogre 1', 'friend:Lira', 'attack:Greatclub', 'math:d20 14 + 6 = 20', 'math:AC 17', 'good:isabet']);
    expect(read(line, true).map(({ text }) => text).join('')).toBe(line);
    expect(told('Ogre 1 attacks Lira with Greatclub: d20 3, miss.')).toEqual(['foe:Ogre 1', 'friend:Lira', 'attack:Greatclub', 'math:d20 3', 'bad:miss']);
    expect(told('Lira: d20 11/1 (Disadvantage) + 8 = 9, ıska.')).toEqual(['friend:Lira', 'math:d20 11/1 (Disadvantage) + 8 = 9', 'bad:ıska']);
    expect(told('Lira, 12 Bludgeoning damage alıyor (Greatclub).')).toEqual(['friend:Lira', 'damage:12 Bludgeoning damage', 'attack:Greatclub']);
    expect(told('Lira, 0 Hit Points: yere düştü.')).toEqual(['friend:Lira', 'bad:0 Hit Points', 'bad:yere düştü']);
    expect(told('Lira, 9 Hit Points kazanıyor (Cure Wounds).')).toEqual(['friend:Lira', 'heal:9 Hit Points']);
    expect(told('Lira, 13 Temporary Hit Points kazanıyor.')).toEqual(['friend:Lira', 'heal:13 Temporary Hit Points']);
    expect(told('Ogre 1 artık Prone.')).toEqual(['foe:Ogre 1', 'condition:Prone']);
  });

  it('takes the longest name, and either apostrophe', () => {
    expect(told('Lira Fire Bolt ve Hunter’s Mark kullandı.')).toEqual(['friend:Lira', 'spell:Fire Bolt', 'spell:Hunter’s Mark']);
  });

  it('leaves the words of a story alone', () => {
    expect(told('Canavar başarılı bir hamleyle Lira’nın üstüne atladı. She was hit, and Ogres laughed.', false)).toEqual(['friend:Lira']);
  });
});
