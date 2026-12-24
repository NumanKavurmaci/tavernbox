import { seededRng } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { EventLog } from './event-log.ts';
import { Game } from './game.ts';
import { buildTurnPrompt, promptText } from './gm/prompt.ts';
import { unsavedParty } from './party-save.ts';
import { SAMPLE_BUILDS } from './sample-party.ts';
import { GameStore } from './store.ts';

function table() {
  const save = unsavedParty();
  const store = new GameStore(save);
  const open = () => new Game({ log: new EventLog(save), rng: seededRng(3), store, seedParty: true });
  return { game: open(), store, open };
}

const fight = (game: Game, id: string, winner: 'party' | 'enemy' | 'none') => {
  game.startScenarioEncounter(id);
  game.endCombat(winner);
};

describe('what the party has done', () => {
  it('counts the gates of an arena, won and lost, for the GM and for the players', () => {
    const { game, open } = table();
    game.startScenario('zil-calinca');
    expect(game.scenarioView()!.journal!.done).toEqual([]);
    expect(game.scenarioView()!.journal!.ready).toHaveLength(6);
    fight(game, 'kum-kapisi', 'party');
    fight(game, 'su-kapisi', 'enemy');
    fight(game, 'yay-kapisi', 'none');
    fight(game, 'kum-kapisi', 'party');

    const told = game.scenarioProgress()!;
    expect(told).toMatch(/Kum Kapısı[^;]* \(kum-kapisi\): won 2 times/);
    expect(told).toMatch(/\(su-kapisi\): lost;/);
    expect(told).toMatch(/\(yay-kapisi\): broken off/);
    expect(told).toMatch(/Of the 6 fights [^\n]* 1 won\. Not won yet: Yay Kapısı[^\n]*Su Kapısı/);
    expect(told).toMatch(/Last fight: Kum Kapısı/);

    const { done, ready } = open().scenarioView()!.journal!;
    expect(ready!.filter(({ won }) => won).map(({ name }) => name)).toEqual([expect.stringMatching(/^Kum Kapısı/)]);
    expect(done).toContainEqual({ kind: 'won', text: expect.stringMatching(/^Kum Kapısı/), times: 2 });
    expect(done).toContainEqual({ kind: 'lost', text: expect.stringMatching(/^Su Kapısı/) });
  });

  it('reaches the GM on every turn, however little of the log is left', () => {
    const { game } = table();
    game.startScenario('sonen-fener');
    game.markFlag('nazende-sirri-duyuldu');
    expect(promptText(buildTurnPrompt([], game))).toMatch(/Come true: Köy, fenercinin yağ sattığını/);
  });

  it('keeps events, places, fights of the GM and settled matters in order, each once, and shows no reward text or open matter', () => {
    const { game } = table();
    game.startScenario('sonen-fener');
    game.moveParty('sarp-fener');
    game.moveParty('martidere');
    game.moveParty('sarp-fener');
    game.markFlag('nazende-sirri-duyuldu');
    game.markFlag('nazende-sirri-duyuldu');
    game.grantReward('nazende-ozgur');
    game.recordWorld({ id: 'borc', kind: 'thread', name: 'Şarkı borcu', note: 'Bir şarkı borçlular.' });
    expect(game.scenarioView()!.journal!.done.map(({ kind }) => kind)).toEqual(['place', 'place', 'fact']);
    game.recordWorld({ id: 'borc', kind: 'thread', name: 'Şarkı borcu', note: 'Ödendi.', closed: true });
    game.startCombat({ monsters: [{ monster: 'goblin-warrior', count: 2 }] });
    game.endCombat('party');
    const { done, ready } = game.scenarioView()!.journal!;
    expect(ready).toBeUndefined();
    expect(done.map(({ kind }) => kind)).toEqual(['place', 'place', 'fact', 'settled', 'won']);
    expect(done.slice(-2)).toEqual([{ kind: 'settled', text: 'Şarkı borcu' }, { kind: 'won', text: 'Goblin Warrior' }]);
  });

  it('starts empty with a new scenario', () => {
    const { game } = table();
    game.startScenario('zil-calinca');
    fight(game, 'kum-kapisi', 'party');
    game.startScenario('zil-calinca');
    expect(game.scenarioView()!.journal!.done).toEqual([]);
    expect(game.scenarioProgress()).not.toMatch(/What the party has done/);
  });

  it('goes on from its record when the party comes back to a scenario it had left', () => {
    const { game } = table();
    game.startScenario('zil-calinca');
    fight(game, 'kum-kapisi', 'party');
    const before = game.scenarioView()!.journal;
    game.startScenario('sonen-fener');
    expect(game.scenarioView()!.journal!.done).toEqual([]);
    game.resumeScenario('zil-calinca');
    expect(game.scenarioView()!.journal).toEqual(before);
  });

  it('works out the record of a game that was saved without one, and counts on from there', () => {
    const { game, store, open } = table();
    game.startScenario('zil-calinca');
    fight(game, 'kum-kapisi', 'party');
    fight(game, 'su-kapisi', 'enemy');
    const { journal: _, ...old } = game.scenario!;
    store.set('scenario', old);

    const later = open();
    expect(later.scenarioProgress()).toMatch(/\(kum-kapisi\): won; [^\n]*\(su-kapisi\): fought but not won/);
    // The table in this test keeps no characters.
    later.createCharacter(Object.values(SAMPLE_BUILDS)[0]!);
    fight(later, 'yay-kapisi', 'party');
    const { done } = later.scenarioView()!.journal!;
    expect(done.filter(({ text }) => text.startsWith('Yay Kapısı'))).toEqual([{ kind: 'won', text: expect.any(String) }]);
    expect(done.filter(({ text }) => text.startsWith('Kum Kapısı'))).toHaveLength(1);
  });
});
