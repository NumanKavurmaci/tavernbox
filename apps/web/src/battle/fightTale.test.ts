import type { GameEvent } from '@dnd/shared';
import { describe, expect, it } from 'vitest';
import { fightTale } from './fightTale.ts';

const fight = (...events: object[]): GameEvent => ({ type: 'combat', seq: 1, at: '', events, lines: [] }) as unknown as GameEvent;
const start = { type: 'combat_start', order: [{ id: 'lira', name: 'Lira', side: 'party' }, { id: 'bram', name: 'Bram', side: 'party' }, { id: 'ogre', name: 'Ogre', side: 'enemy' }] };

describe('what a fight is remembered for', () => {
  it('tells the heaviest blow, who healed the most and who landed Critical Hits', () => {
    const tale = fightTale([
      // An older fight does not count.
      fight(start, { type: 'damage', sourceId: 'bram', targetId: 'ogre', source: 'fireball', amount: 99 }),
      fight(start, { type: 'attack', attackerId: 'lira', targetId: 'ogre', critical: true }, { type: 'damage', sourceId: 'lira', targetId: 'ogre', source: 'longsword', amount: 14 }),
      fight({ type: 'damage', sourceId: 'bram', targetId: 'ogre', source: 'fire-bolt', amount: 9 }, { type: 'heal', sourceId: 'bram', targetId: 'lira', amount: 5 }, { type: 'heal', sourceId: 'bram', targetId: 'bram', amount: 4 }, { type: 'heal', sourceId: 'lira', targetId: 'lira', amount: 6 }),
    ]);
    expect(tale.map(({ text }) => text)).toEqual(['En ağır vuruş: Lira, Longsword ile 14 hasar', 'En çok iyileştiren: Bram, 9 Sağlık Puanı', 'Kritik Vuruş: Lira']);
  });

  it('says nothing of the enemies, of a blow at a friend, or of a fight whose start is not in the log', () => {
    const blows = [
      { type: 'attack', attackerId: 'ogre', targetId: 'lira', critical: true },
      { type: 'damage', sourceId: 'ogre', targetId: 'lira', source: 'Greatclub', amount: 20 },
      { type: 'damage', sourceId: 'bram', targetId: 'lira', source: 'fireball', amount: 20 },
      { type: 'heal', sourceId: 'ogre', targetId: 'ogre', amount: 20 },
    ];
    expect(fightTale([fight(start, ...blows)])).toEqual([]);
    expect(fightTale([fight({ type: 'damage', sourceId: 'bram', targetId: 'ogre', source: 'fireball', amount: 20 })])).toEqual([]);
  });
});
