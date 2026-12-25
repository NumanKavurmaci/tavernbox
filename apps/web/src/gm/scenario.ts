import type { GmScenario } from '@dnd/shared';

/** The parts of a scenario file the GM screen reads. The file itself is described in packages/scenarios. */
export interface Check {
  purpose: string;
  skill: string;
  alternatives?: string[];
  dc: number;
  onSuccess: string;
  onFailure: string;
}

export interface ScenarioNotes {
  id: string;
  title: string;
  npcs: Array<{ id: string; name: string; role: string; appearance: string; voice: string; line: string; wants: string; fears?: string; secret?: string; knows: string[]; location?: string }>;
  locations: Array<{
    id: string;
    name: string;
    description: string;
    gmNotes?: string;
    features: Array<{ id: string; name: string; description: string; hidden?: string; check?: Check }>;
    exits: Array<{ to: string; description: string; obstacle?: string }>;
  }>;
  clues: Array<{ id: string; text: string; pointsTo: string; foundAt: string[] }>;
  encounters: Array<{ id: string; name: string; kind: string; location: string; trigger: string; situation: string; tactics?: string; otherWays: string[]; checks: Check[]; aftermath?: string; again?: boolean }>;
  clocks: Array<{ id: string; name: string; advancesWhen: string; steps: string[] }>;
  flags: Array<{ id: string; description: string }>;
  rewards: Array<{ id: string; when: string; description: string; xp?: number; gp?: number }>;
}

/** Where somebody can be: the scenario's places, and those the GM wrote down since (`record_world`). */
export const placesOf = (notes: ScenarioNotes | null, chronicle: readonly unknown[] = []): Array<{ id: string; name: string }> => [
  ...(notes?.locations ?? []).map(({ id, name }) => ({ id, name })),
  ...(chronicle as ReadonlyArray<{ id: string; kind: string; name: string }>).filter(({ kind }) => kind === 'place').map(({ id, name }) => ({ id, name })),
];

export const notesOf = (scenario: GmScenario | null): ScenarioNotes | null => (scenario ? (scenario.scenario as ScenarioNotes) : null);

/** One thing of the scenario that a search found: what it is, its name, and the words that say most about it. */
export interface NoteHit {
  kind: 'location' | 'npc' | 'clue' | 'encounter' | 'feature';
  id: string;
  name: string;
  text: string;
  /** Where it is, for what has a place. */
  locationId?: string;
}

/**
 * Looks through the whole scenario for these words, whatever place the party is in: places and what stands in
 * them, people, clues and encounters. Every word must be there, in any order and in any case.
 */
export function searchNotes(notes: ScenarioNotes, text: string, fold: (words: string) => string = (words) => words.toLowerCase()): NoteHit[] {
  const wanted = fold(text).split(/\s+/).filter(Boolean);
  if (wanted.length === 0) return [];
  const all: Array<NoteHit & { words: string }> = [
    ...notes.locations.flatMap((place) => [
      { kind: 'location' as const, id: place.id, name: place.name, text: place.description, locationId: place.id, words: [place.name, place.description, place.gmNotes ?? ''].join(' ') },
      ...place.features.map((feature) => ({ kind: 'feature' as const, id: feature.id, name: feature.name, text: [feature.description, feature.hidden].filter(Boolean).join(' '), locationId: place.id, words: [feature.name, feature.description, feature.hidden ?? ''].join(' ') })),
    ]),
    ...notes.npcs.map((npc) => ({
      kind: 'npc' as const,
      id: npc.id,
      name: npc.name,
      text: [npc.role, npc.wants, npc.secret].filter(Boolean).join(' · '),
      ...(npc.location ? { locationId: npc.location } : {}),
      words: [npc.name, npc.role, npc.appearance, npc.voice, npc.line, npc.wants, npc.fears ?? '', npc.secret ?? '', ...npc.knows].join(' '),
    })),
    ...notes.clues.map((clue) => ({ kind: 'clue' as const, id: clue.id, name: clue.pointsTo, text: clue.text, words: [clue.text, clue.pointsTo].join(' ') })),
    ...notes.encounters.map((encounter) => ({
      kind: 'encounter' as const,
      id: encounter.id,
      name: encounter.name,
      text: [encounter.trigger, encounter.situation].join(' '),
      locationId: encounter.location,
      words: [encounter.name, encounter.trigger, encounter.situation, encounter.tactics ?? '', encounter.aftermath ?? '', ...encounter.otherWays].join(' '),
    })),
  ];
  return all.filter((entry) => wanted.every((word) => fold(entry.words).includes(word))).map(({ words: _words, ...hit }) => hit);
}
