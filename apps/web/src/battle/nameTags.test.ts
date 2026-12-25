import { describe, expect, it } from 'vitest';
import { nameTags } from './nameTags.ts';

const one = (id: string, name: string, x: number, y: number, side = 1) => ({ id, name, at: { x, y }, side });

describe('the names under the discs', () => {
  it('are whole where they have the room', () => {
    expect([...nameTags([one('a', 'Pıtır Balyalanoğlu', 1, 1), one('b', 'Vızvız Çarkçıoğlu', 9, 1), one('c', 'Lira', 2, 5)]).values()]).toEqual(['Pıtır Balyalanoğlu', 'Vızvız Çarkçıoğlu', 'Lira']);
  });

  it('are first names side by side, and the later one gives way where not even those fit', () => {
    expect(Object.fromEntries(nameTags([one('a', 'Pıtır Balyalanoğlu', 5, 9), one('b', 'Vızvız Çarkçıoğlu', 7, 9)]))).toEqual({ a: 'Pıtır', b: 'Vızvız' });
    expect(Object.fromEntries(nameTags([one('a', 'Goblin Warrior 1', 5, 9), one('b', 'Goblin Warrior 2', 6, 9)]))).toEqual({ a: 'Goblin Warrior 1' });
  });
});
