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

it('hears a Rage begin, and neither what keeps it going nor its end', () => {
  const rage = (seq: number, ...more: object[]) => ({ seq, type: 'combat', events: [...more] });
  const used = { type: 'feature', combatantId: 'korg', feature: 'rage', targets: [] };
  const effect = (added: boolean) => ({ type: 'effect', targetId: 'korg', effect: 'rage', added });
  const lines = [rage(1, used, effect(true)), rage(2, used), rage(3, effect(false))] as unknown as GameView['events'];
  expect(cuesOf(lines, 0, true)).toEqual(['rage']);
  expect(cuesOf(lines, 1, true)).toEqual([]);
});

it('leaves a drink in a fight to the turn it belongs to', () => {
  expect(cuesOf(events, 3, true)).toEqual([]);
});
