import type { CombatView } from '@dnd/shared';
import { describe, expect, it } from 'vitest';
import { foesOf } from './foes.ts';

const one = (name: string, ref: string, more: object = {}) => ({ id: name, name, ref, side: 'enemy', ...more });
const fight = (...combatants: object[]) => ({ combatants }) as unknown as CombatView;

describe('foesOf', () => {
  it('counts the enemies of a kind and leaves out friends and whoever is not seen', () => {
    const combat = fight(one('Lira', 'lira', { side: 'party' }), one('Goblin 1', 'goblin-warrior'), one('Goblin 2', 'goblin-warrior'), one('Spy', 'spy', { unseen: true }));
    expect(foesOf(combat, null)).toEqual([{ ref: 'goblin-warrior', name: 'Goblin', count: 2 }]);
  });

  it('keeps somebody with a name apart from their kind', () => {
    const combat = fight(one('Mordo', 'bandit', { look: 'Tek gözlü.' }), one('Bandit 1', 'bandit'));
    expect(foesOf(combat, null).map(({ name, look }) => [name, look])).toEqual([['Mordo', 'Tek gözlü.'], ['Bandit', undefined]]);
  });

  it('knows nobody before the fight unless the Initiative roll tells', () => {
    expect(foesOf(null, null)).toEqual([]);
    expect(foesOf(null, { foes: [{ ref: 'ogre', name: 'Ogre', count: 1 }] } as never)).toHaveLength(1);
  });
});
