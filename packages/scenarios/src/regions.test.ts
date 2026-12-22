import { describe, expect, it } from 'vitest';
import { levelsAt, renderGmBrief, renderOverview, resolveEncounter } from './brief.ts';
import { ChronicleEntrySchema, findPlace, recordEntry, renderChronicle, type ChronicleEntry } from './chronicle.ts';
import { milestoneXp } from './difficulty.ts';
import { ScenarioError, parseScenario } from './load.ts';
import type { ScenarioInput } from './schema.ts';

const npc = (id: string, location: string) => ({ id, name: id, role: `Role of ${id}.`, appearance: 'x', voice: 'x', line: 'x', wants: `Wish of ${id}.`, location });

/** Two regions of one place each, and an open world around them. */
const long = (): ScenarioInput => ({
  id: 'long',
  title: 'Long',
  teaser: 'x',
  levels: { min: 1, max: 6 },
  estimatedMinutes: 600,
  premise: 'The truth.',
  start: { location: 'harbour', opening: 'Opening scene.', hooks: ['A hook.'] },
  regions: [
    { id: 'coast', name: 'Coast', levels: { min: 1, max: 2 }, situation: 'Coast situation.', locations: ['harbour'] },
    { id: 'hills', name: 'Hills', levels: { min: 4, max: 6 }, situation: 'Hill situation.', locations: ['cave'] },
  ],
  openWorld: {
    premise: 'The fog answers.',
    principles: ['Ask what they left behind.'],
    steps: [{ question: 'What is its law?', examples: ['No names.', 'No doors.'] }],
    palettes: [
      { name: 'Shore', levels: { min: 1, max: 4 }, monsters: ['crab', 'zombie'] },
      { name: 'Peaks', levels: { min: 5, max: 6 }, monsters: ['troll', 'wyvern'] },
    ],
  },
  npcs: [npc('sailor', 'harbour'), npc('hermit', 'cave')],
  locations: [
    { id: 'harbour', name: 'Harbour', scene: 'coastal-village', description: 'x', exits: [{ to: 'cave', description: 'x' }] },
    { id: 'cave', name: 'Cave', scene: 'sea-cave', description: 'x', exits: [{ to: 'harbour', description: 'x' }] },
  ],
  clues: [
    { id: 'near', text: 'Near clue.', pointsTo: 'x', foundAt: ['sailor'] },
    { id: 'far', text: 'Far clue.', pointsTo: 'x', foundAt: ['cave'] },
  ],
  encounters: [{ id: 'troll', name: 'Troll', kind: 'combat', location: 'cave', trigger: 'x', situation: 'x', creatures: [{ monster: 'troll', count: [1, 1, 1, 1] }] }],
  rewards: [
    { id: 'coast-done', region: 'coast', when: 'x', description: 'x' },
    { id: 'hills-done', region: 'hills', when: 'x', description: 'x' },
  ],
  endings: [
    { id: 'a', title: 'A', when: 'x', outcome: 'x' },
    { id: 'b', title: 'B', when: 'x', outcome: 'x' },
  ],
});

const island: ChronicleEntry = { id: 'glass-island', kind: 'place', name: 'Glass Island', note: 'Nobody lies here.', scene: 'open-sea' };

describe('regions', () => {
  const scenario = parseScenario(long());

  it('builds each fight for the levels of its region', () => {
    expect(levelsAt(scenario, 'harbour')).toEqual({ min: 1, max: 2 });
    expect(levelsAt(scenario, 'cave')).toEqual({ min: 4, max: 6 });
    // A troll is worth 1,800 XP, which is over the budget of one level 4 character.
    expect(resolveEncounter(scenario, 'troll', { partySize: 4 }).rating?.difficulty).toBe('high');
  });

  it('gives the GM the region at hand in full and the others in short', () => {
    const atCoast = renderOverview(scenario, { partySize: 2, locationId: 'harbour' });
    for (const text of ['Opening scene.', 'Wish of sailor.', 'Near clue.', 'coast-done', 'Role of hermit.', 'Hill situation.']) expect(atCoast).toContain(text);
    for (const text of ['Wish of hermit.', 'Far clue.', 'hills-done']) expect(atCoast).not.toContain(text);
    const inHills = renderOverview(scenario, { partySize: 2, locationId: 'cave' });
    for (const text of ['Wish of hermit.', 'Far clue.', 'hills-done', 'Coast situation.']) expect(inHills).toContain(text);
    expect(inHills).not.toContain('Opening scene.');
    const everything = renderOverview(scenario, { partySize: 2 });
    for (const text of ['Wish of sailor.', 'Wish of hermit.', 'Near clue.', 'Far clue.']) expect(everything).toContain(text);
  });

  it('wants every place in exactly one region', () => {
    const missing = long();
    missing.regions![1]!.locations = ['harbour'];
    expect(() => parseScenario(missing)).toThrow(ScenarioError);
    const typo = long();
    typo.openWorld!.palettes[0]!.monsters = ['crab', 'crabb'];
    expect(() => parseScenario(typo)).toThrow('crabb');
  });
});

describe('an open world', () => {
  const scenario = parseScenario(long());

  it('offers the creatures and the XP of the party level', () => {
    const low = renderOverview(scenario, { partySize: 1, level: 2 });
    expect(low).toContain('crab, zombie');
    expect(low).not.toContain('wyvern');
    const { minor, major, great } = milestoneXp(2);
    expect([minor, major, great]).toEqual([60, 180, 300]);
    expect(low).toContain(`${major} for settling`);
  });

  it('keeps what the GM made and lets the party go there', () => {
    const debt: ChronicleEntry = { id: 'debt', kind: 'thread', name: 'The debt', note: 'They owe the glassmaker a song.' };
    const smith: ChronicleEntry = { id: 'smith', kind: 'person', name: 'Smith', note: 'Cannot lie.', at: 'glass-island' };
    const chronicle = [island, debt, smith].reduce(recordEntry, [] as ChronicleEntry[]);
    expect(findPlace(scenario, chronicle, 'glass-island')).toEqual({ id: 'glass-island', name: 'Glass Island', scene: 'open-sea' });
    expect(findPlace(scenario, chronicle, 'cave')?.name).toBe('Cave');
    expect(findPlace(scenario, chronicle, 'debt')).toBeUndefined();

    const brief = renderGmBrief(scenario, { partySize: 2, locationId: 'glass-island', chronicle });
    expect(brief).toContain('CURRENT PLACE: Glass Island');
    expect(() => renderGmBrief(scenario, { partySize: 2, locationId: 'glass-island' })).toThrow();

    const there = renderChronicle(chronicle, 'glass-island');
    for (const text of ['Nobody lies here.', 'Cannot lie.', 'a song']) expect(there).toContain(text);
    const away = renderChronicle(chronicle, 'harbour');
    expect(away).toContain('a song');
    expect(away).toContain('Smith (smith, person, at glass-island)');
    expect(away).not.toContain('Cannot lie.');
    expect(renderChronicle(recordEntry(chronicle, { ...debt, closed: true }), 'harbour')).not.toContain('a song');
    expect(renderChronicle([])).toBe('');
  });

  it('wants a scene for every place', () => {
    expect(ChronicleEntrySchema.safeParse(island).success).toBe(true);
    expect(ChronicleEntrySchema.safeParse({ ...island, scene: undefined }).success).toBe(false);
  });
});
