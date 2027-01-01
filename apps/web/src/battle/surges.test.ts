import { expect, it } from 'vitest';
import { PLAYED_SURGES, TAMED_SURGES } from '../../../../packages/rules-engine/src/combat/wild-magic.ts';
import { PLAYED, SURGE_NAMES } from './surges.ts';

it('names every surge a Sorcerer can call, and knows which of them the engine plays', () => {
  expect(Object.keys(SURGE_NAMES)).toEqual([...TAMED_SURGES]);
  expect([...PLAYED].sort()).toEqual([...PLAYED_SURGES].sort());
});
