import { describe, expect, it } from 'vitest';
import { srdContent } from './content.ts';
import { findPoison, plainPoisons } from './poisons.ts';

describe('SRD poisons', () => {
  it('reads the save, the damage and the condition from the rule text', () => {
    expect(findPoison("Assassin's Blood")).toMatchObject({
      index: 'assassins-blood',
      ability: 'con',
      dc: 10,
      onFail: { damage: { dice: '1d12', type: 'poison', half: true }, condition: 'poisoned', hours: 24 },
      special: false,
    });
    expect(findPoison('serpent-venom')).toMatchObject({ dc: 11, onFail: { damage: { dice: '3d6', type: 'poison', half: true } } });
    expect(findPoison('Truth Serum')?.onFail).toEqual({ condition: 'poisoned', hours: 1 });
    expect(findPoison('truth serum')?.text).toMatch(/can't knowingly communicate a lie/);
    expect(srdContent().poison?.('Wyvern Poison')?.dc).toBe(14);
    expect(findPoison('Zehir')).toBeUndefined();
  });

  it('marks the poisons that do more than one save settles', () => {
    expect(plainPoisons().map((poison) => poison.index)).toEqual(['assassins-blood', 'purple-worm-poison', 'serpent-venom', 'truth-serum', 'wyvern-poison']);
    for (const name of ['Burnt Othur Fumes', 'Crawler Mucus', 'Essence of Ether', 'Malice', 'Midnight Tears', 'Oil of Taggit', 'Pale Tincture', "Spider's Sting", 'Torpor']) {
      expect(findPoison(name), name).toMatchObject({ special: true });
    }
  });
});
