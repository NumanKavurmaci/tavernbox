import { expect, it } from 'vitest';
import type { GameView } from './model.ts';
import { cuesOf } from './cues.ts';

const events = [
  { seq: 1, type: 'character', kind: 'level_up' },
  { seq: 2, type: 'character', kind: 'items', by: 'trade' },
  { seq: 3, type: 'character', kind: 'items', by: 'hand' },
  { seq: 4, type: 'character', kind: 'items' },
  { seq: 5, type: 'combat', events: [{ type: 'item', item: 'potion-of-healing' }] },
  { seq: 6, type: 'combat', events: [{ type: 'item', item: 'acid' }] },
  { seq: 7, type: 'narration', text: '' },
] as unknown as GameView['events'];

it('hears deals, gifts, drinks and new levels, each once', () => {
  expect(cuesOf(events, 0, false)).toEqual(['level-up', 'trade', 'hand', 'potion']);
});

it('is silent about what was there before', () => {
  expect(cuesOf(events, 3, false)).toEqual(['potion']);
  expect(cuesOf(events, 7, false)).toEqual([]);
});

it('leaves a drink in a fight to the turn it belongs to', () => {
  expect(cuesOf(events, 3, true)).toEqual([]);
});
