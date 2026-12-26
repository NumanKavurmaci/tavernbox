import type { CombatView, TurnOptions } from '@dnd/shared';
import { expect, it } from 'vitest';
import { rageOf, withoutKeptRage } from './rage.ts';

const fight = (effects: string[], turns?: number) =>
  ({ combatants: [{ id: 'korg', effects, ...(turns ? { states: [{ id: 'rage', until: { at: 'end', of: 'korg', turns } }] } : {}) }] }) as unknown as CombatView;
const options = { combatantId: 'korg', features: [{ feature: 'rage', cost: 'bonus' }, { feature: 'second-wind', cost: 'bonus' }] } as unknown as TurnOptions;
const offered = (combat: CombatView) => withoutKeptRage(options, combat).features.map(({ feature }) => feature);

it('offers to enter a Rage, and to keep going one that ends with this turn', () => {
  expect(rageOf(fight([]), 'korg')).toBe('off');
  expect(rageOf(fight(['rage'], 1), 'korg')).toBe('on');
  expect(offered(fight([]))).toEqual(['rage', 'second-wind']);
  expect(offered(fight(['rage'], 1))).toEqual(['rage', 'second-wind']);
});

it('offers nothing for a Rage an attack has kept going already, or one that needs nothing', () => {
  expect(rageOf(fight(['rage'], 2), 'korg')).toBe('kept');
  expect(offered(fight(['rage'], 2))).toEqual(['second-wind']);
  expect(offered(fight(['rage']))).toEqual(['second-wind']);
});
