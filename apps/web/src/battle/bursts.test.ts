import type { CombatView } from '@dnd/shared';
import { expect, it } from 'vitest';
import { lastingAreas } from './bursts.ts';

const area = (source: string, more: object = {}) => ({ source, name: source, casterId: 'tavi', side: 'party', cells: [{ x: 1, y: 1 }], who: 'enemies', ...more });
const shown = (...areas: object[]) => lastingAreas(areas as CombatView['areas']);

it('draws a Prismatic Wall once, by its layers, with the glow around it', () => {
  const areas = shown(area('prismatic-wall', { wall: 'prismatic' }), area('prismatic-wall', { layers: 2 }), area('prismatic-wall'));
  expect(areas.map(({ area: { layers, glow } }) => [layers, glow])).toEqual([[2, false], [undefined, true]]);
});

it('gives every area a key of its own', () => {
  const keys = shown(area('wall-of-fire', { wall: 'fire' }), area('wall-of-fire'), area('web')).map(({ key }) => key);
  expect(new Set(keys).size).toBe(3);
});
