import { describe, expect, it } from 'vitest';
import { drawItems, listScenarios, loadScenario, parseScenario, renderOverview, withDraws, type Scenario, type ScenarioInput } from './index.ts';

const option = (index: string, note = `Note on ${index}.`) => ({ index, note });
const scenario = (draws: ScenarioInput['draws'], rewards: ScenarioInput['rewards'] = []): Scenario =>
  parseScenario({
    id: 'test',
    title: 'Test',
    teaser: 'x',
    levels: { min: 1, max: 1 },
    estimatedMinutes: 30,
    premise: 'x',
    start: { location: 'a', opening: 'x', hooks: ['x'] },
    locations: [{ id: 'a', name: 'A', scene: 'tunnel', description: 'x' }],
    draws,
    rewards,
    endings: ['one', 'two'].map((id) => ({ id, title: id, when: 'x', outcome: 'x' })),
  } satisfies ScenarioInput);

/** The same numbers in the same order for the same seed. */
const dice = (seed: number) => () => (seed = (seed * 48271 + 11) % 2147483647) / 2147483647;
const seeds = Array.from({ length: 60 }, (_, index) => (index + 1) * 7919 * 7919);

describe('draws', () => {
  const chest = { id: 'chest', name: 'In the chest', count: [1, 1, 2, 2] as [number, number, number, number], from: ['gem-of-brightness', 'immovable-rod', 'robe-of-useful-items', 'staff-of-healing', 'wand-of-web'].map((index) => option(index)) };
  const shelf = { ...chest, id: 'shelf', name: 'On the shelf' };

  it('holds as many items as the party size asks for, and none twice', () => {
    const both = scenario([chest, shelf]);
    for (const seed of seeds) {
      const drawn = drawItems(both, { partySize: 3, random: dice(seed) });
      expect(drawn.chest).toHaveLength(2);
      expect(new Set([...drawn.chest!, ...drawn.shelf!]).size).toBe(4);
    }
    expect(drawItems(both, { partySize: 1, random: dice(1) }).chest).toHaveLength(1);
  });

  it('differs from game to game', () => {
    const games = seeds.map((seed) => drawItems(scenario([chest]), { partySize: 4, random: dice(seed) }).chest!.toSorted().join());
    expect(new Set(games).size).toBeGreaterThan(6);
  });

  it('leaves what nobody could attune to and what the party already has for last', () => {
    const drawn = (options: { classes?: string[]; owned?: string[] }) => new Set(seeds.flatMap((seed) => drawItems(scenario([chest]), { partySize: 1, random: dice(seed), ...options }).chest!));
    expect(drawn({ classes: ['fighter'] })).toEqual(new Set(['gem-of-brightness', 'immovable-rod', 'robe-of-useful-items']));
    expect(drawn({ classes: ['fighter', 'wizard'] })).toContain('wand-of-web');
    expect(drawn({ classes: ['wizard'] })).not.toContain('staff-of-healing');
    expect(drawn({ classes: ['cleric'], owned: ['immovable-rod', 'wand-of-web'] })).toEqual(new Set(['gem-of-brightness', 'robe-of-useful-items', 'staff-of-healing']));
  });

  it('shows the GM only what is in this game, and puts it in the rewards that name it', () => {
    const played = withDraws(scenario([chest, shelf], [{ id: 'r', when: 'x', description: 'x', items: [{ index: 'rations' }], draws: ['chest'] }]), { chest: ['immovable-rod'], shelf: ['wand-of-web'] });
    expect(played.rewards[0]!.items).toEqual([{ index: 'rations', count: 1 }, { index: 'immovable-rod', count: 1 }]);
    const notes = renderOverview(played, { partySize: 1 });
    expect(notes).toContain('1 x immovable-rod. Note on immovable-rod.');
    expect(notes).toContain('1 x wand-of-web');
    expect(notes).not.toContain('gem-of-brightness');
  });

  it('leaves a scenario without draws as it is', () => {
    const plain = loadScenario('sonen-fener');
    expect(withDraws(plain, drawItems(plain, { partySize: 2, random: dice(1) }))).toBe(plain);
  });

  it('fills every draw of the shipped scenarios, whoever plays', () => {
    for (const { id } of listScenarios()) {
      const shipped = loadScenario(id);
      for (const [index, classes] of [['fighter'], ['wizard', 'cleric'], ['rogue', 'druid', 'monk'], ['paladin', 'bard', 'warlock', 'ranger']].entries()) {
        const drawn = drawItems(shipped, { partySize: (index + 1) as 1 | 2 | 3 | 4, classes, random: dice(index + 7) });
        for (const draw of shipped.draws) expect(drawn[draw.id], `${id}/${draw.id}`).toHaveLength(draw.count[index]!);
      }
    }
  });
});
