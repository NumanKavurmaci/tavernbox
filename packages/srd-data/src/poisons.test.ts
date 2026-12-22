import { describe, expect, it } from 'vitest';
import { srdContent } from './content.ts';
import { allPoisons, findPoison } from './poisons.ts';

describe('SRD poisons', () => {
  it('reads the save, the damage and the condition from the rule text', () => {
    expect(findPoison("Assassin's Blood")).toMatchObject({
      index: 'assassins-blood',
      ability: 'con',
      dc: 10,
      onFail: { damage: { dice: '1d12', type: 'poison', half: true }, condition: 'poisoned', hours: 24 },
    });
    expect(findPoison('serpent-venom')).toMatchObject({ dc: 11, onFail: { damage: { dice: '3d6', type: 'poison', half: true } } });
    expect(findPoison('Truth Serum')?.onFail).toEqual({ condition: 'poisoned', hours: 1 });
    expect(findPoison('truth serum')?.text).toMatch(/can't knowingly communicate a lie/);
    expect(srdContent().poison?.('Wyvern Poison')?.dc).toBe(14);
    expect(findPoison('Zehir')).toBeUndefined();
  });

  it('reads what the poisons with rules of their own do', () => {
    expect(allPoisons()).toHaveLength(14);
    const onFail = (name: string) => findPoison(name)?.onFail;
    // Saves repeated turn by turn: three successes end the fumes, one ends the mucus.
    expect(onFail('Burnt Othur Fumes')).toEqual({ damage: { dice: '3d6', type: 'poison' }, repeat: { every: 'turn', successes: 3, damage: '1d6' } });
    expect(onFail('Crawler Mucus')).toEqual({ condition: 'poisoned', also: [{ id: 'paralyzed' }], repeat: { every: 'turn', successes: 1 } });
    // A second condition that holds while the creature is Poisoned; sleepers wake when they take damage.
    expect(onFail('Essence of Ether')).toEqual({ condition: 'poisoned', hours: 8, also: [{ id: 'unconscious', wakes: true }] });
    expect(onFail('Oil of Taggit')).toEqual({ condition: 'poisoned', hours: 24, also: [{ id: 'unconscious', wakes: true }] });
    expect(onFail('Malice')).toEqual({ condition: 'poisoned', hours: 1, also: [{ id: 'blinded' }] });
    expect(onFail("Spider's Sting")).toEqual({ condition: 'poisoned', hours: 1, also: [{ id: 'unconscious', by: 5, wakes: true }] });
    // A save every day, seven successes to be rid of it.
    expect(onFail('Pale Tincture')).toEqual({ damage: { dice: '1d6', type: 'poison' }, condition: 'poisoned', repeat: { every: 'day', successes: 7, damage: '1d6' } });
    // Hours that dice decide, and a halved Speed.
    expect(onFail('Torpor')).toEqual({ condition: 'poisoned', hours: '4d6', slows: true });
    // Nothing until midnight: no condition is felt, and the save comes later.
    expect(onFail('Midnight Tears')).toEqual({ damage: { dice: '9d6', type: 'poison', half: true }, delayed: true });
  });
});
