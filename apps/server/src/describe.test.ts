import { describe, expect, it } from 'vitest';
import { withSuffix } from './describe.ts';

describe('Turkish suffixes on names', () => {
  it('follows vowel harmony and the buffer letter', () => {
    expect(['Lira', 'Doran', 'Maren', 'Tavi', 'Ogre', 'Wolf', 'Zombie', 'Gül'].map((name) => withSuffix(name, 'dative'))).toEqual([
      "Lira'ya", "Doran'a", "Maren'e", "Tavi'ye", "Ogre'ye", "Wolf'a", "Zombie'ye", "Gül'e",
    ]);
    expect(withSuffix('Lira', 'genitive')).toBe("Lira'nın");
    expect(withSuffix('Doran', 'accusative')).toBe("Doran'ı");
    expect(withSuffix('Gül', 'genitive')).toBe("Gül'ün");
  });

  it('reads the number at the end of a name', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => withSuffix(`Goblin ${n}`, 'dative'))).toEqual([
      "Goblin 1'e", "Goblin 2'ye", "Goblin 3'e", "Goblin 4'e", "Goblin 5'e", "Goblin 6'ya", "Goblin 7'ye", "Goblin 8'e", "Goblin 9'a", "Goblin 10'a",
    ]);
  });
});
