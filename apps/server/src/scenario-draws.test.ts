import { seededRng } from '@dnd/rules-engine';
import { parseScenario, type ScenarioInput } from '@dnd/scenarios';
import { describe, expect, it, vi } from 'vitest';
import { EventLog } from './event-log.ts';
import { Game } from './game.ts';
import { unsavedParty } from './party-save.ts';
import { GameStore } from './store.ts';

const CHEST = ['immovable-rod', 'wand-of-web', 'bag-of-holding', 'cloak-of-protection'];

/** A scenario whose chest holds one of four items, which its one reward hands out. */
const written = parseScenario({
  id: 'sandik',
  title: 'Sandık',
  teaser: 'x',
  levels: { min: 1, max: 1 },
  estimatedMinutes: 30,
  premise: 'x',
  start: { location: 'a', opening: 'x', hooks: ['x'] },
  locations: [{ id: 'a', name: 'A', scene: 'tunnel', description: 'x' }],
  draws: [{ id: 'chest', name: 'What lies in the chest', count: [1, 1, 1, 1], from: CHEST.map((index) => ({ index, note: `Note on ${index}.` })) }],
  rewards: [{ id: 'opened', when: 'x', description: 'x', items: [{ index: 'rations' }], draws: ['chest'] }],
  endings: ['one', 'two'].map((id) => ({ id, title: id, when: 'x', outcome: 'x' })),
} satisfies ScenarioInput);

vi.mock('@dnd/scenarios', async (original) => {
  const real = await original<typeof import('@dnd/scenarios')>();
  return { ...real, loadScenario: (id: string, language?: Parameters<typeof real.loadScenario>[1]) => (id === 'sandik' ? written : real.loadScenario(id, language)) };
});

function table(seed: number) {
  const save = unsavedParty();
  const store = new GameStore(save);
  const game = new Game({ log: new EventLog(save), rng: seededRng(seed), store, seedParty: true });
  return { game, store };
}

describe('the items a game draws for its scenario', () => {
  it('settles them when the scenario starts, and gives them with the reward that names them', () => {
    const { game } = table(3);
    game.startScenario('sandik');
    const [drawn] = game.scenario!.draws!.chest!;
    expect(CHEST).toContain(drawn);
    expect(game.scenario!.draws).toEqual({ chest: [drawn] });

    // The GM reads about the one item of this game, not about the other three.
    const notes = game.scenarioBrief();
    expect(notes).toContain(`Note on ${drawn}.`);
    for (const other of CHEST.filter((index) => index !== drawn)) expect(notes).not.toContain(other);

    const keeper = game.party.find((character) => !character.dead)!;
    game.grantReward('opened', keeper.id);
    expect(game.character(keeper.id).inventory.map((item) => item.index)).toEqual(expect.arrayContaining(['rations', drawn]));
  });

  it('keeps them for a game that is opened again, and draws anew when the scenario is started again', () => {
    const { game, store } = table(3);
    game.startScenario('sandik');
    const first = game.scenario!.draws;

    const reopened = new Game({ log: game.log, rng: seededRng(99), store });
    expect(reopened.scenario!.draws).toEqual(first);
    expect(reopened.scenarioBrief()).toContain(`Note on ${first!.chest![0]}.`);

    const seen = new Set<string>();
    for (let round = 0; round < 12; round++) {
      game.startScenario('sandik');
      seen.add(game.scenario!.draws!.chest![0]!);
      expect(game.scenarioBrief()).toContain(`Note on ${game.scenario!.draws!.chest![0]}.`);
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('leaves a scenario without draws as it was', () => {
    const { game } = table(3);
    game.startScenario('sonen-fener');
    expect(game.scenario).not.toHaveProperty('draws');
  });
});
