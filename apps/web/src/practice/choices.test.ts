import type { PracticeOptions } from '@dnd/shared';
import { describe, expect, it } from 'vitest';
import { drawFoes, worthOf } from './choices.ts';

const options: PracticeOptions = {
  running: false,
  maxLevel: 20,
  maxMonsters: 12,
  heroes: [{ id: 'lira', className: 'Fighter', subclassName: 'Champion' }],
  characters: [{ id: 'mine', name: 'Bora', className: 'Fighter', level: 2, dead: false }],
  monsters: [
    { index: 'rat', name: 'Rat', cr: 0, xp: 10 },
    { index: 'goblin-warrior', name: 'Goblin Warrior', cr: 0.25, xp: 50 },
    { index: 'ogre', name: 'Ogre', cr: 2, xp: 450 },
    { index: 'lich', name: 'Lich', cr: 21, xp: 33000 },
  ],
  budgets: [
    { low: 50, moderate: 75, high: 100 },
    { low: 100, moderate: 150, high: 200 },
  ],
};

describe('practice setup', () => {
  it('adds up what the party can take, an own character by its own level', () => {
    const setup = { heroes: [{ ready: 'lira' }, { character: 'mine' }], level: 1, monsters: [{ monster: 'goblin-warrior', count: 3 }], theme: 'grass', light: 'bright' } as const;
    expect(worthOf({ ...setup, heroes: [...setup.heroes], monsters: [...setup.monsters] }, options)).toEqual({ budget: { low: 150, moderate: 225, high: 300 }, xp: 150 });
  });

  it('draws enemies that fit the budget', () => {
    for (let seed = 0; seed < 50; seed += 1) {
      let at = seed;
      const random = () => (at = (at * 7 + 3) % 101) / 101;
      const foes = drawFoes(options, 900, random);
      const { xp } = worthOf({ heroes: [], level: 1, monsters: foes, theme: 'grass', light: 'bright' }, options);
      expect(foes.length).toBeGreaterThan(0);
      expect(xp).toBeLessThanOrEqual(900);
      expect(foes.reduce((sum, { count }) => sum + count, 0)).toBeLessThanOrEqual(8);
    }
  });
});
