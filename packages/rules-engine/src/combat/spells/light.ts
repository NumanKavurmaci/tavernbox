/** Spells of light and of what hides: lights, the Darkness of a spell, fog and Silence (`sight.ts`). */
import { clearHazards, clearLights, hasFeature } from '../core.ts';
import { shinesOn } from '../space.ts';
import { concentrate, shine, steerable, veil } from './helpers.ts';
import type { SpellMechanics } from './types.ts';

/** Darkness puts out the lights of spells of this level or lower that shine into it. */
const DARKNESS_QUENCHES = 2;
/** Daylight ends the Darkness of spells of this level or lower that it overlaps. */
const DAYLIGHT_CLEARS = 3;

export const LIGHT_SPELLS: Readonly<Record<string, SpellMechanics>> = {
  // An object in the hand of the creature touched shines like a Torch for an hour.
  light: {
    time: 'action',
    target: { type: 'creatures', count: 1, who: 'ally', range: 'touch' },
    cast(c) {
      shine(c, { bright: 20, dim: 20 }, c.targets[0]!);
    },
  },
  // Four lights that stay together: Dim Light around the point they hover at.
  'dancing-lights': {
    time: 'action',
    target: { type: 'area', max: 1, range: 120, shape: { kind: 'sphere', feet: 10 } },
    cast(c) {
      concentrate(c);
      shine(c, { bright: 0, dim: 20 });
    },
  },
  // Sunlight from a point, for an hour and without Concentration.
  daylight: {
    time: 'action',
    target: { type: 'area', max: 1, range: 60, shape: { kind: 'sphere', feet: 60 } },
    cast(c) {
      shine(c, { bright: 60, dim: 60, sun: true });
      const lit = c.area ?? [];
      clearHazards(c.ctx, (hazard) => hazard.veil === 'darkness' && hazard.castLevel <= DAYLIGHT_CLEARS && hazard.cells.some((cell) => lit.some((other) => other.x === cell.x && other.y === cell.y)));
    },
  },
  darkness: {
    time: 'action',
    target: { type: 'area', max: 3, range: 60, shape: { kind: 'sphere', feet: 15 } },
    again: 'darkness',
    againTime: 'free',
    later: true,
    cast(c) {
      if (!c.again) concentrate(c);
      // Shadow Arts: the Darkness the Monk paid for with Focus moves within 60 feet of it on each of its later turns.
      if (!c.usedSlot && hasFeature(c.caster, 'shadow-arts')) steerable(c, 'darkness');
      veil(c, 'darkness');
      const dark = c.area ?? [];
      clearLights(c.ctx, (light) => (light.castLevel ?? 0) <= DARKNESS_QUENCHES && shinesOn(c.ctx.enc, light, dark));
    },
  },
  'fog-cloud': {
    time: 'action',
    target: { type: 'area', max: 4, range: 120, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      concentrate(c);
      veil(c, 'fog');
    },
  },
  silence: {
    time: 'action',
    target: { type: 'area', max: 4, range: 120, shape: { kind: 'sphere', feet: 20 } },
    cast(c) {
      concentrate(c);
      veil(c, 'silence');
    },
  },
};
