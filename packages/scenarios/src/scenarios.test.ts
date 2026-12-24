import { describe, expect, it } from 'vitest';
import { getMonster, trDescription } from '@dnd/srd-data';
import {
  CHARACTER_XP_FOR_LEVEL,
  PARTY_SIZES,
  SCENE_TAGS,
  ScenarioError,
  XP_BUDGET_PER_CHARACTER,
  creatureCount,
  creaturesAt,
  encounterLevels,
  encounterXp,
  listScenarios,
  loadScenario,
  nextTeam,
  ofTeam,
  parseScenario,
  partyBudget,
  partyRollAdvice,
  rateEncounter,
  renderGmBrief,
  renderGmNotes,
  renderLocation,
  renderOverview,
  resolveEncounter,
  runAfter,
  scenarioIds,
  suggestScenarios,
  teamsOf,
  validateScenario,
  type Encounter,
  type PartySize,
  type Scenario,
  type ScenarioInput,
} from './index.ts';

const minimal = (): ScenarioInput => ({
  id: 'test',
  title: 'Test',
  teaser: 'Bir deneme.',
  levels: { min: 1, max: 1 },
  estimatedMinutes: 30,
  premise: 'Gizli gerçek.',
  start: { location: 'a', opening: 'Başlangıç.', hooks: ['Bir neden.'] },
  locations: [
    { id: 'a', name: 'A', scene: 'village-square', description: 'İlk yer.', exits: [{ to: 'b', description: 'Kapı.' }] },
    { id: 'b', name: 'B', scene: 'tunnel', description: 'İkinci yer.' },
  ],
  encounters: [
    {
      id: 'fight',
      name: 'Dövüş',
      kind: 'combat',
      location: 'b',
      trigger: 'Girince.',
      situation: 'Bekliyorlar.',
      zones: ['Giriş', 'Dip'],
      creatures: [{ monster: 'zombie', count: [1, 2, 3, 4], zone: 1 }],
    },
  ],
  endings: [
    { id: 'good', title: 'İyi', when: 'Kazanınca.', outcome: 'Biter.' },
    { id: 'bad', title: 'Kötü', when: 'Kaybedince.', outcome: 'Biter.' },
  ],
});

const issuesOf = (change: (scenario: ScenarioInput) => void): string[] => {
  const input = minimal();
  change(input);
  try {
    parseScenario(input);
    return [];
  } catch (error) {
    if (!(error instanceof ScenarioError)) throw error;
    return error.issues.map((issue) => `${issue.path}: ${issue.message}`);
  }
};

describe('scenario format', () => {
  it('accepts a minimal scenario and fills in the defaults', () => {
    const scenario = parseScenario(minimal());
    expect(scenario.npcs).toEqual([]);
    expect(scenario.locations[1]!.exits).toEqual([]);
    expect(validateScenario(scenario)).toEqual([]);
  });

  it('rejects unknown keys, so a typo in a data file is caught', () => {
    expect(issuesOf((s) => Object.assign(s, { premis: 'x' }))).not.toEqual([]);
  });

  it('reports references that lead nowhere', () => {
    expect(issuesOf((s) => (s.start.location = 'nowhere')).join()).toContain('start.location');
    expect(issuesOf((s) => (s.locations[0]!.exits = [{ to: 'c', description: 'x' }])).join()).toContain('"c" is not a location');
    expect(issuesOf((s) => (s.encounters![0]!.creatures![0]!.monster = 'gazebo')).join()).toContain('not an SRD monster');
    expect(issuesOf((s) => (s.encounters![0]!.creatures![0]!.zone = 2)).join()).toContain('zone 2 does not exist');
    expect(issuesOf((s) => (s.endings[0]!.sets = ['missing'])).join()).toContain('is not a flag');
    expect(issuesOf((s) => (s.rewards = [{ id: 'r', when: 'x', description: 'x', items: [{ index: 'vorpal-spoon' }] }])).join()).toContain(
      'neither SRD equipment',
    );
    expect(issuesOf((s) => (s.rewards = [{ id: 'r', when: 'x', description: 'x', items: [{ index: 'ring-of-resistance' }] }])).join()).toContain('name one of ring-of-resistance-acid');
    const reward = (index: string, base: string) => issuesOf((s) => (s.rewards = [{ id: 'r', when: 'x', description: 'x', items: [{ index, base }] }])).join();
    expect(reward('weapon-1', 'longsword')).toBe('');
    expect(reward('weapon-1', 'plate-armor')).toContain('cannot be made from "plate-armor"');
    expect(reward('cloak-of-protection', 'longsword')).toContain('leaves no choice');
    const follows = (what: { flags?: string[]; location?: string }) => issuesOf((s) => (s.rewards = [{ id: 'r', when: 'x', description: 'x', follows: what }])).join();
    expect(follows({ location: 'b' })).toBe('');
    expect(follows({ location: 'nowhere' })).toContain('is not a location');
    expect(follows({ location: 'a' })).toContain('never arrives there');
    expect(follows({ flags: ['missing'] })).toContain('is not a flag');
    expect(follows({})).toContain('neither a flag nor a location');
    expect(issuesOf((s) => (s.clues = [{ id: 'c', text: 'x', pointsTo: 'y', foundAt: ['ghost'] }])).join()).toContain('neither a location nor an NPC');
  });

  it('reports draws that hold nothing new, twice the same or an unknown item', () => {
    const draw = (count: number, ...indexes: string[]) =>
      issuesOf((s) => (s.draws = [{ id: 'd', name: 'x', count: [1, 1, 1, count], from: indexes.map((index) => ({ index, note: 'x' })) }])).join();
    expect(draw(1, 'gem-of-brightness', 'immovable-rod')).toBe('');
    expect(draw(2, 'gem-of-brightness', 'immovable-rod')).toContain('takes everything there is');
    expect(draw(1, 'gem-of-brightness', 'gem-of-brightness', 'immovable-rod')).toContain('listed more than once');
    expect(draw(1, 'gem-of-brightness', 'vorpal-spoon')).toContain('neither SRD equipment');
    expect(issuesOf((s) => (s.rewards = [{ id: 'r', when: 'x', description: 'x', draws: ['d'] }])).join()).toContain('is not a draw');
  });

  it('reports locations that cannot be reached and ids used twice', () => {
    expect(issuesOf((s) => (s.locations[0]!.exits = [])).join()).toContain('cannot be reached');
    expect(issuesOf((s) => s.endings.push({ ...s.endings[0]! })).join()).toContain('used more than once');
  });
});

describe('encounters', () => {
  const scenario = parseScenario(minimal());

  it('resolves the creatures for a party size', () => {
    const solo = resolveEncounter(scenario, 'fight', { partySize: 1 });
    expect(solo.creatures).toEqual([{ monster: 'zombie', name: 'Zombie', count: 1, zone: 1 }]);
    expect(solo.zones).toEqual(['Giriş', 'Dip']);
    expect(resolveEncounter(scenario, 'fight', { partySize: 4 }).creatures[0]!.count).toBe(4);
  });

  it('meets a party with the creatures of its level', () => {
    const groups = (first: number, second: number): ScenarioInput => {
      const input = minimal();
      input.levels = { min: 1, max: 4 };
      input.encounters![0]!.creatures = [
        { monster: 'zombie', count: [1, 1, 1, 1] },
        { monster: 'skeleton', count: [1, 1, 1, 1], levels: { min: 1, max: first } },
        { monster: 'ghoul', count: [1, 1, 1, 1], levels: { min: second, max: 4 } },
      ];
      return input;
    };
    const arena = parseScenario(groups(2, 3));
    const met = (level?: number) => resolveEncounter(arena, 'fight', { partySize: 1, ...(level ? { level } : {}) }).creatures.map(({ monster }) => monster);
    expect(met()).toEqual(['zombie', 'skeleton']);
    expect(met(3)).toEqual(['zombie', 'ghoul']);
    // A party that has outgrown the encounter meets its strongest creatures.
    expect(met(9)).toEqual(['zombie', 'ghoul']);
    expect(resolveEncounter(arena, 'fight', { partySize: 1, level: 3 }).rating?.xp).toBe(250);
    const brief = renderLocation(arena, 'b', { partySize: 1, level: 1 });
    expect(brief).toContain('skeleton');
    expect(brief).not.toContain('ghoul');
    const gap = groups(1, 3);
    gap.encounters![0]!.creatures!.shift();
    expect(() => parseScenario(gap)).toThrow('nobody to meet at level 2');
  });

  it('sends another team each time an encounter comes again', () => {
    const input = minimal();
    input.encounters![0]!.creatures = [
      { monster: 'zombie', count: [1, 1, 1, 1] },
      ...(['skeleton', 'ghoul', 'wolf'] as const).map((monster, index) => ({ monster, count: [1, 1, 1, 1] as [number, number, number, number], team: index + 1 })),
    ];
    expect(() => parseScenario(input)).toThrow('take turns only in an encounter that comes "again"');
    input.encounters![0]!.again = true;
    const arena = parseScenario(input);
    const party = { partySize: 2 } as const;
    const met = (team?: number) => resolveEncounter(arena, 'fight', { ...party, ...(team ? { team } : {}) }).creatures.map(({ monster }) => monster);
    expect(met()).toEqual(['zombie', 'skeleton']);
    expect(met(3)).toEqual(['zombie', 'wolf']);

    const next = (last?: number, roll = 0) => nextTeam(arena, 'fight', party, last, () => roll);
    expect([next(undefined, 0), next(undefined, 0.5), next(undefined, 0.99)]).toEqual([1, 2, 3]);
    expect([next(1), next(2), next(3)]).toEqual([2, 3, 1]);
    // A team that this level does not meet any more starts the round again.
    expect(next(9)).toBe(1);
    expect(nextTeam(parseScenario(minimal()), 'fight', party, undefined, () => 0.5)).toBeUndefined();

    // The GM cannot name an enemy before the fight has started.
    expect(renderLocation(arena, 'b', party)).not.toMatch(/Zombie|Skeleton|Ghoul|Wolf/);
  });

  it('makes an encounter that comes again harder with every win in a row', () => {
    const arena = loadScenario('zil-calinca');
    const xpAfter = (encounterId: string, level: number, partySize: PartySize, team: number, wins?: number) =>
      resolveEncounter(arena, encounterId, { partySize, level, team, ...(wins !== undefined ? { wins } : {}) }).creatures.reduce((sum, { monster, count }) => sum + count * getMonster(monster).xp, 0);
    for (const { id } of arena.encounters.filter(({ again }) => again)) {
      for (const level of [1, 5]) {
        for (const partySize of [1, 4] as const) {
          for (const team of [1, 2, 3]) {
            const run = [0, 1, 3, 6].map((wins) => xpAfter(id, level, partySize, team, wins));
            const where = `${id} team ${team} at level ${level} for ${partySize}: ${run.join(' ')}`;
            expect(run, where).toEqual([...new Set(run)].sort((a, b) => a - b));
          }
        }
      }
    }
    // Two wins in, the party meets what the counts say; without a run it does so at once.
    expect(xpAfter('kum-kapisi', 5, 4, 2, 2)).toBe(xpAfter('kum-kapisi', 5, 4, 2));
    expect([runAfter(0, true), runAfter(5, true), runAfter(5, false), runAfter(1, false)]).toEqual([1, 6, 3, 0]);
  });

  it('has a line for the start, the win and the defeat of every fight that comes again', () => {
    for (const language of ['tr', 'en'] as const) {
      for (const id of scenarioIds()) {
        for (const { again, told, id: encounter } of loadScenario(id, language).encounters.filter((one) => one.again)) {
          expect(again && told, `${id} ${encounter}`).toBeTruthy();
          for (const line of Object.values(told!).flat()) expect(line.split(/\s+/).length, line).toBeLessThanOrEqual(25);
        }
      }
    }
  });

  it('rates a fight by the XP budget of the SRD', () => {
    const creatures = scenario.encounters[0]!.creatures;
    // Zombies are worth 50 XP each; a level 1 character has a budget of 50 / 75 / 100.
    expect(rateEncounter(creatures, 1, 1)).toEqual({ xp: 50, budget: { low: 50, moderate: 75, high: 100 }, difficulty: 'low' });
    expect(rateEncounter([{ monster: 'zombie', count: [2, 2, 2, 2] }], 1, 1).difficulty).toBe('high');
    expect(rateEncounter([{ monster: 'ogre', count: [1, 1, 1, 1] }], 2, 1).difficulty).toBe('over');
    expect(XP_BUDGET_PER_CHARACTER[3]).toEqual({ low: 150, moderate: 225, high: 400 });
    // Characters of different levels each bring their own share.
    expect(partyBudget([3, 1])).toEqual({ low: 200, moderate: 300, high: 500 });
    expect(() => partyBudget([0])).toThrow(RangeError);
  });
});

/** The fights an encounter holds: one for each span of levels that meets creatures of its own, or a single one for all; and one for each team that takes turns. */
const fightsOf = (scenario: Scenario, encounter: Encounter) => {
  const spans = encounter.creatures.flatMap(({ levels }) => levels ?? []);
  const distinct = [...new Map(spans.map((span) => [span.min, span])).values()];
  return (distinct.length > 0 ? distinct : [encounterLevels(scenario, encounter)]).flatMap((levels) => {
    const met = creaturesAt(encounter.creatures, levels.min);
    const teams = teamsOf(met);
    return (teams.length > 0 ? teams : [undefined]).map((team) => ({ levels, team, creatures: ofTeam(met, team) }));
  });
};

/** Encounters whose creature is no enemy: a frightened ghost who wants to help, a mimic who only hides. */
const HARMLESS = new Set(['korkak-katip', 'altinci-sandik']);

describe('shipped scenarios', () => {
  const scenarios: Scenario[] = scenarioIds().map((id) => loadScenario(id));

  it('ships at least the starter', () => {
    expect(scenarioIds()).toContain('sonen-fener');
  });

  it('lists them without spoilers', () => {
    const list = listScenarios();
    expect(list.map((entry) => entry.id)).toEqual(scenarioIds());
    for (const entry of list) expect(Object.keys(entry).sort()).toEqual(['estimatedMinutes', 'id', 'kinds', 'levels', 'tags', 'teaser', 'title']);
  });

  it('says of every scenario what kind it is', () => {
    for (const { id, kinds } of scenarios) {
      expect(kinds.length, id).toBeGreaterThanOrEqual(2);
      expect(new Set(kinds).size, id).toBe(kinds.length);
    }
  });

  it.each(scenarios.map((scenario) => [scenario.id, scenario] as const))('%s is a situation with choices, not a script', (_id, scenario) => {
    expect(scenario.factions.length).toBeGreaterThanOrEqual(2);
    expect(scenario.endings.length).toBeGreaterThanOrEqual(3);
    expect(scenario.clocks.length).toBeGreaterThanOrEqual(1);
    // Every clue can be found in more than one place, so a missed roll never stops the story.
    for (const clue of scenario.clues) expect(clue.foundAt.length, clue.id).toBeGreaterThanOrEqual(2);
    // Every encounter with creatures offers a way through that is not a fight.
    for (const encounter of scenario.encounters) {
      if (encounter.creatures.length > 0) expect(encounter.otherWays.length, encounter.id).toBeGreaterThanOrEqual(2);
    }
  });

  it.each(scenarios.map((scenario) => [scenario.id, scenario] as const))('%s keeps its fights within the budget', (_id, scenario) => {
    for (const encounter of scenario.encounters) {
      if (encounter.creatures.length === 0) continue;
      for (const { levels, team, creatures } of fightsOf(scenario, encounter)) {
        for (const partySize of PARTY_SIZES) {
          const atStart = rateEncounter(creatures, partySize, levels.min).difficulty;
          const atEnd = rateEncounter(creatures, partySize, levels.max).difficulty;
          const where = `${encounter.id} team ${team} at level ${levels.min} for ${partySize}`;
          // An encounter meant as a fight is never beyond a High encounter, even at the lowest level.
          if (encounter.kind === 'combat') expect(atStart, where).not.toBe('over');
          // A full party at the scenario's top level can win any fight it picks.
          if (partySize === 4) expect(atEnd, where).not.toBe('over');
        }
      }
    }
  });

  // One creature gets one turn a round however many characters it faces, so a
  // lone enemy that is deadly for two is a formality for four.
  it.each(scenarios.map((scenario) => [scenario.id, scenario] as const))('%s gives a larger party more to fight', (_id, scenario) => {
    for (const encounter of scenario.encounters) {
      if (encounter.creatures.length === 0 || HARMLESS.has(encounter.id)) continue;
      for (const { levels, team, creatures } of fightsOf(scenario, encounter)) {
        const where = `${encounter.id} team ${team} at level ${levels.min}`;
        const heads = (partySize: PartySize) => creatures.reduce((sum, group) => sum + creatureCount(group, partySize), 0);
        for (const partySize of PARTY_SIZES) expect(heads(partySize), `${where} for ${partySize}`).toBeGreaterThanOrEqual(partySize === 4 ? 2 : 1);
        expect(encounterXp(creatures, 3), `${where} for 3`).toBeGreaterThanOrEqual(encounterXp(creatures, 2));
        expect(encounterXp(creatures, 4), `${where} for 4`).toBeGreaterThan(encounterXp(creatures, 2));
        expect(heads(4), `${where} fits the engine`).toBeLessThanOrEqual(12);
      }
    }
  });

  it('tells the GM how to keep checks tense for several players', () => {
    const scenario = loadScenario('sonen-fener');
    const advice = (partySize: PartySize) => renderOverview(scenario, { partySize });
    expect(advice(1)).not.toContain('One attempt is one roll');
    expect(advice(2)).toContain('One attempt is one roll');
    expect(advice(2)).not.toContain('divide its attention');
    expect(advice(4)).toContain('divide its attention');
    expect(advice(4)).toContain('already set for 4 players');
    expect(partyRollAdvice(1)).toEqual([]);
    for (const line of partyRollAdvice(4)) expect(advice(4)).toContain(line);
  });

  it('tells the GM which rewards the game gives by itself', () => {
    const reward = (id: string, name: string) => renderOverview(loadScenario(id), { partySize: 2 }).split('\n').find((line) => line.includes(`${name}. `));
    expect(reward('sonen-fener', 'koyun-odulu')).toMatch(/\[by itself: fener-yandi\]$/);
    expect(reward('sonen-fener', 'fenere-varis')).not.toContain('by itself');
    expect(reward('batik-can', 'kuleye-varis')).toContain('[by itself: arriving at batik-kule]');
  });

  it.each(scenarios.map((scenario) => [scenario.id, scenario] as const))('%s renders a GM brief for every place and party size', (_id, scenario) => {
    for (const partySize of PARTY_SIZES) {
      const overview = renderOverview(scenario, { partySize });
      expect(overview).toContain(scenario.premise);
      for (const ending of scenario.endings) expect(overview).toContain(ending.title);
      for (const reward of scenario.rewards) expect(overview).toContain(`${reward.id}.`);
      for (const location of scenario.locations) {
        const brief = renderLocation(scenario, location.id, { partySize, level: scenario.levels.max });
        expect(brief).toContain(location.description);
      }
    }
    const full = renderGmBrief(scenario, { partySize: 2, locationId: scenario.start.location });
    expect(full).toContain('CURRENT PLACE');
    expect(full).not.toContain('undefined');
  });

  it('leaves the shared world out of the notes of a story with a setting of its own', () => {
    const notes = (id: string) => renderGmNotes(loadScenario(id), { partySize: 2 });
    expect(notes('sonen-fener')).toContain('Faiths:');
    expect(notes('kusen-pinar')).toBe(renderGmBrief(loadScenario('kusen-pinar'), { partySize: 2 }));
    expect(notes('kusen-pinar')).not.toContain('SETTING:');
  });

  it('warns the GM when a straight fight would be lethal', () => {
    const brief = renderLocation(loadScenario('sonen-fener'), 'batik', { partySize: 1, level: 2 });
    expect(brief).toContain('a straight fight is likely lethal');
    expect(brief).toContain('1 x Yosun Ana [sea-hag, CR 2]');
  });

  it('lets the GM hear every character of a place', () => {
    const scenario = loadScenario('sonen-fener');
    const brief = renderLocation(scenario, 'martidere', { partySize: 1 });
    for (const npc of scenario.npcs.filter(({ location }) => location === 'martidere')) expect(brief).toContain(`Sounds like: ${npc.line}`);
  });

  it('refuses a scenario that does not exist', () => {
    expect(() => loadScenario('no-such-scenario')).toThrow(ScenarioError);
  });

  const totalXp = (scenario: Scenario) => scenario.rewards.reduce((sum, reward) => sum + (reward.xp ?? 0), 0);
  const levelFor = (xp: number) => CHARACTER_XP_FOR_LEVEL.findLastIndex((needed, level) => level >= 1 && xp >= needed);

  // In an open world most goals are the GM's own, and so is their XP (milestoneXp).
  it.each(scenarios.filter((scenario) => !scenario.openWorld).map((scenario) => [scenario.id, scenario] as const))('%s pays enough XP for its levels', (_id, scenario) => {
    const { min, max } = scenario.levels;
    const xpFor = (level: number) => CHARACTER_XP_FOR_LEVEL[level]!;
    // A short scenario leaves its party at least one level higher; one with regions carries it from its first level to its last.
    const promised = scenario.regions.length > 0 ? xpFor(max) - xpFor(min) : Math.max(xpFor(min + 1) - xpFor(min), xpFor(max + 1) - xpFor(max));
    expect(totalXp(scenario)).toBeGreaterThanOrEqual(promised);
  });

  it('gives every place a known scene tag', () => {
    for (const scenario of scenarios) {
      for (const location of scenario.locations) expect(SCENE_TAGS, `${scenario.id}: ${location.id}`).toContain(location.scene);
    }
  });

  it('has more than one team, and no two alike, behind every gate that opens again', () => {
    for (const scenario of scenarios) {
      for (const encounter of scenario.encounters.filter(({ again }) => again)) {
        const fights = fightsOf(scenario, encounter);
        for (const level of new Set(fights.map(({ levels }) => levels.min))) {
          const kinds = fights.filter(({ levels }) => levels.min === level).map(({ creatures }) => creatures.map(({ monster }) => monster).sort().join());
          expect(kinds.length, `${encounter.id} at level ${level}`).toBeGreaterThanOrEqual(2);
          expect(new Set(kinds).size, `${encounter.id} at level ${level}`).toBe(kinds.length);
        }
      }
    }
  });

  it('has a Turkish description for every monster it uses', () => {
    const missing = new Set<string>();
    for (const scenario of scenarios) {
      const used = [...scenario.encounters.flatMap((encounter) => [...encounter.creatures, ...(encounter.reserve ?? [])].map((group) => group.monster)), ...scenario.npcs.flatMap((npc) => npc.statBlock ?? []), ...(scenario.openWorld?.palettes ?? []).flatMap(({ monsters }) => monsters)];
      for (const monster of used) if (!trDescription('monsters', monster)) missing.add(monster);
    }
    expect([...missing]).toEqual([]);
  });

  it('covers every level from 1 to 12', () => {
    for (let level = 1; level <= 12; level++) expect(suggestScenarios({ level }).length, `level ${level}`).toBeGreaterThan(0);
    expect(suggestScenarios({ level: 13 })).toEqual([]);
  });

  it('suggests the scenario that starts at the character level first and skips finished ones', () => {
    expect(suggestScenarios({ level: 1 })[0]?.id).toBe('sonen-fener');
    expect(suggestScenarios({ level: 3 })[0]?.id).toBe('tuz-ve-muhur');
    expect(suggestScenarios({ level: 3, completed: ['tuz-ve-muhur'] }).map((entry) => entry.id)).not.toContain('tuz-ve-muhur');
  });

  it('carries one character from level 1 to level 12 without repeating a scenario', () => {
    const completed: string[] = [];
    let xp = 0;
    while (levelFor(xp) < 12) {
      const next = suggestScenarios({ level: levelFor(xp), completed })[0];
      expect(next, `nothing left to play at level ${levelFor(xp)}`).toBeDefined();
      xp += totalXp(loadScenario(next!.id));
      completed.push(next!.id);
    }
    // The level 11-12 finale is still open when the character gets there.
    expect(suggestScenarios({ level: 12, completed }).map((entry) => entry.id)).toContain('adsiz-derin');
  });
});
