import type { TurnOptions } from '@dnd/shared';
import { expect, it } from 'vitest';
import { nothingLeft } from './turnOver.ts';

const spent = { combatantId: 'a', canAct: true, movement: 0, canStand: false, steps: [], attacks: [], spells: [], features: [], items: [], standardActions: [] };
const over = (more: object = {}) => nothingLeft({ ...spent, ...more } as unknown as TurnOptions);

it('knows a turn with nothing left in it', () => {
  expect(over()).toBe(true);
  // Out of reach, out of sight, and what is always there.
  expect(over({ attacks: [{ targets: [] }], spells: [{ target: { type: 'creatures', count: 1 }, targets: [] }], drops: 'bless' })).toBe(true);
  expect(over({ features: [{ feature: 'font-of-magic', cost: 'free' }] })).toBe(true);
  expect(over({ canAct: false, steps: [[1, 1, 5]] })).toBe(true);
});

it('leaves a turn alone while anything can still be done', () => {
  for (const more of [
    { steps: [[1, 1, 5]] },
    { canStand: true },
    { attacks: [{ targets: [{ id: 'b' }] }] },
    { spells: [{ target: { type: 'self' }, targets: [] }] },
    { spells: [{ target: { type: 'creatures', count: 1 }, targets: ['b'] }] },
    { features: [{ feature: 'font-of-magic', cost: 'bonus' }] },
    { features: [{ feature: 'action-surge', cost: 'free' }] },
    { items: [{ item: 'potion-of-healing' }] },
    { standardActions: [{ action: 'dash', bonus: true }] },
    { riding: { on: 'c', actions: [], dismount: true } },
  ]) expect(over(more), JSON.stringify(more)).toBe(false);
});
