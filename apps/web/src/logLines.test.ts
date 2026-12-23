import type { CombatLogEvent } from '@dnd/shared';
import { describe, expect, it } from 'vitest';
import { logLines, type Someone } from './logLines.ts';

const people: Record<string, Someone> = { lira: { name: 'Lira', side: 'party' }, ogre: { name: 'Ogre', side: 'enemy' } };
const told = (events: object[], lines: string[]) => logLines({ type: 'combat', seq: 1, at: '', events, lines } as unknown as CombatLogEvent, (id) => people[id]);

describe('the lines of a fight', () => {
  it('says what each line tells, under whose turn it is', () => {
    const at = { x: 1, y: 0 };
    const events = [
      { type: 'turn_start', round: 1, combatantId: 'ogre' },
      { type: 'move', combatantId: 'ogre', from: 'z', to: 'z', how: 'walk', at },
      { type: 'engage', combatantId: 'ogre', targetId: 'lira' },
      { type: 'attack', attackerId: 'ogre', targetId: 'lira', hit: true, critical: true },
      { type: 'damage', targetId: 'lira', amount: 9 },
      { type: 'turn_end', combatantId: 'ogre' },
      { type: 'round_start', round: 2 },
      { type: 'turn_start', round: 2, combatantId: 'lira' },
    ];
    expect(told(events, ['engages', 'attacks', '9 damage', 'Round 2.'])).toEqual([
      { turn: people.ogre },
      { kind: 'quiet', text: 'engages' },
      { kind: 'critical', text: 'attacks' },
      { kind: 'damage', text: '9 damage' },
      { kind: 'round', text: 'Round 2.' },
      { turn: people.lira },
    ]);
  });

  it('keeps the words where they do not go with what happened', () => {
    expect(told([{ type: 'damage', targetId: 'lira', amount: 9 }], ['one', 'two'])).toEqual([{ kind: null, text: 'one' }, { kind: null, text: 'two' }]);
  });
});
