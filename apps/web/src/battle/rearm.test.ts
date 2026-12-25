import type { TurnOptions } from '@dnd/shared';
import { describe, expect, it } from 'vitest';
import type { Armed } from '../components/Combat.tsx';
import { rearm } from './rearm.ts';

const bless = { spell: 'bless', level: 1, slots: [1], targets: ['a', 'b'], maxTargets: 3 };
const options = (spells: object[], attacks: object[] = []) => ({ spells, attacks, features: [], items: [] }) as unknown as TurnOptions;
const armed = (picked: string[]) => ({ kind: 'spell', option: bless, picked }) as unknown as Armed;

describe('a move being chosen while the fight changes', () => {
  it('stays when others arrive', () => {
    const now = { ...bless, targets: ['a', 'b', 'c'] };
    expect(rearm(armed(['a']), options([now]))).toEqual({ armed: { kind: 'spell', option: now, picked: ['a'] }, dropped: 0 });
  });

  it('loses only the creatures that are out of the question', () => {
    expect(rearm(armed(['a', 'b']), options([{ ...bless, targets: ['b'] }]))).toMatchObject({ armed: { picked: ['b'] }, dropped: 1 });
  });

  it('is dropped when it can no longer be made, or costs something else', () => {
    expect(rearm(armed(['a']), options([]))).toEqual({ armed: null, dropped: 0 });
    expect(rearm(armed(['a']), options([{ ...bless, slots: [2] }]))).toEqual({ armed: null, dropped: 0 });
  });
});
