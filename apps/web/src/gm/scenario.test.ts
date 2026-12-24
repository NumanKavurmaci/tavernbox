import { describe, expect, it } from 'vitest';
import { searchNotes, type ScenarioNotes } from './scenario.ts';

const notes: ScenarioNotes = {
  id: 's',
  title: 'The Dark Lighthouse',
  npcs: [{ id: 'mirela', name: 'Mirela', role: 'innkeeper', appearance: 'grey braid', voice: 'low', line: 'Not tonight.', wants: 'her ledger back', secret: 'She put the light out herself.', knows: ['who has the key'], location: 'inn' }],
  locations: [
    { id: 'inn', name: 'The Gull Inn', description: 'A low room that smells of tar.', gmNotes: 'The cellar door is nailed shut.', features: [{ id: 'hearth', name: 'Hearth', description: 'Cold ashes.', hidden: 'A key under the grate.' }], exits: [] },
    { id: 'tower', name: 'Lighthouse', description: 'The lamp room is dark.', features: [], exits: [] },
  ],
  clues: [{ id: 'oil', text: 'The oil was poured out on the rocks.', pointsTo: 'sabotage', foundAt: ['tower'] }],
  encounters: [{ id: 'smugglers', name: 'Smugglers on the stair', kind: 'fight', location: 'tower', trigger: 'The party climbs.', situation: 'Three men carry crates.', otherWays: ['Bribe them'], checks: [] }],
  clocks: [],
  flags: [],
  rewards: [],
};

describe('searching a whole scenario', () => {
  it('finds places, what stands in them, people, clues and encounters, wherever the party is', () => {
    expect(searchNotes(notes, 'key').map((hit) => `${hit.kind}:${hit.id}`).sort()).toEqual(['feature:hearth', 'npc:mirela']);
    expect(searchNotes(notes, 'OIL rocks')).toMatchObject([{ kind: 'clue', id: 'oil' }]);
    expect(searchNotes(notes, 'crates')).toMatchObject([{ kind: 'encounter', id: 'smugglers', locationId: 'tower' }]);
    expect(searchNotes(notes, 'cellar')).toMatchObject([{ kind: 'location', id: 'inn' }]);
  });

  it('finds nothing for no words, and nothing where a word is missing', () => {
    expect(searchNotes(notes, '  ')).toEqual([]);
    expect(searchNotes(notes, 'key dragon')).toEqual([]);
  });
});
