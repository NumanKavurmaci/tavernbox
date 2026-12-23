/** Spells that move the caster about. */
import { hasFeature } from '../core.ts';
import { FEY_STEPS, LEAPS, mistyStep, teleport } from './helpers.ts';
import type { SpellMechanics } from './types.ts';

export const UTILITY_MOVES: Readonly<Record<string, SpellMechanics>> = {
  'misty-step': {
    time: 'bonus',
    target: { type: 'self' },
    leap: 'near',
    choices: (caster) => (hasFeature(caster, 'steps-of-the-fey') ? FEY_STEPS.slice(0, hasFeature(caster, 'misty-escape') ? 4 : 2) : undefined),
    cast: mistyStep,
  },
  'dimension-door': {
    time: 'action',
    target: { type: 'self' },
    leap: 'any',
    cast(c) {
      teleport(c.ctx, c.caster, c.at, LEAPS.any);
    },
  },
};
