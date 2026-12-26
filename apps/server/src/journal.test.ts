import { seededRng } from '@dnd/rules-engine';
import { loadScenario, scenarioIds } from '@dnd/scenarios';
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
    game.startScenario('when-the-bell-rings');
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
    game.startScenario('dying-light');
    game.markFlag('nazende-sirri-duyuldu');
    expect(promptText(buildTurnPrompt([], game))).toMatch(/Come true: Köy, fenercinin yağ sattığını/);
  });

  it('keeps events, places, fights of the GM and settled matters in order, each once, and shows no reward text or open matter', () => {
    const { game } = table();
    game.startScenario('dying-light');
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
    game.startScenario('when-the-bell-rings');
    fight(game, 'kum-kapisi', 'party');
    game.startScenario('when-the-bell-rings');
    expect(game.scenarioView()!.journal!.done).toEqual([]);
    expect(game.scenarioProgress()).not.toMatch(/What the party has done/);
  });

  it('goes on from its record when the party comes back to a scenario it had left', () => {
    const { game } = table();
    game.startScenario('when-the-bell-rings');
    fight(game, 'kum-kapisi', 'party');
    const before = game.scenarioView()!.journal;
    game.startScenario('dying-light');
    expect(game.scenarioView()!.journal!.done).toEqual([]);
    game.resumeScenario('when-the-bell-rings');
    expect(game.scenarioView()!.journal).toEqual(before);
  });

  it('works out the record of a game that was saved without one, and counts on from there', () => {
    const { game, store, open } = table();
    game.startScenario('when-the-bell-rings');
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

describe('what the party knows', () => {
  const tell = (game: Game, text: string) => void game.log.append({ type: 'narration', text });
  const known = (game: Game) => game.scenarioView()!.journal!;

  it('keeps the people the story names, with their looks only once the party stands before them', () => {
    const { game, open } = table();
    game.startScenario('dying-light');
    const { npcs } = loadScenario('dying-light', 'tr');
    const here = npcs.find(({ location }) => location === game.scenario!.locationId)!;
    const away = npcs.find(({ location }) => location !== undefined && location !== here.location)!;
    expect(known(game)).not.toHaveProperty('people');
    tell(game, `${here.name}’ın kapısı açık. ${away.name}lar gelmedi.`);
    expect(known(game).people).toEqual([{ name: here.name, text: here.appearance, place: expect.any(String) }]);
    tell(game, `Size ${away.name}'dan söz ediyor.`);
    expect(known(open()).people).toEqual([
      { name: away.name, place: expect.any(String) },
      { name: here.name, text: here.appearance, place: expect.any(String) },
    ]);
  });

  it('shows of what the GM recorded only the line written for the players', () => {
    const { game } = table();
    game.startScenario('dying-light');
    game.recordWorld({ id: 'borc', kind: 'thread', name: 'Kayıkçının borcu', note: 'Kayıkçı aslında casus.' });
    game.recordWorld({ id: 'kayikci', kind: 'person', name: 'Kayıkçı Temel', note: 'Casus.', told: 'Sizi karşıya geçiren kayıkçı.' });
    expect(known(game)).not.toHaveProperty('matters');
    game.recordWorld({ id: 'borc', kind: 'thread', name: 'Kayıkçının borcu', note: 'Kayıkçı aslında casus.', told: 'Kayıkçıya 5 GP sözünüz var.' });
    // A new note keeps the line the players have.
    game.recordWorld({ id: 'borc', kind: 'thread', name: 'Kayıkçının borcu', note: 'Casus olduğu anlaşıldı.' });
    expect(known(game).matters).toEqual([{ name: 'Kayıkçının borcu', text: 'Kayıkçıya 5 GP sözünüz var.' }]);
    expect(known(game).people).toEqual([{ name: 'Kayıkçı Temel', text: 'Sizi karşıya geçiren kayıkçı.' }]);
    expect(JSON.stringify(known(game))).not.toMatch(/casus/i);
    game.recordWorld({ id: 'borc', kind: 'thread', name: 'Kayıkçının borcu', note: 'Ödendi.', closed: true });
    expect(known(game)).not.toHaveProperty('matters');
  });

  it('keeps a clue the GM says they found, and lets a GM take it back', () => {
    const { game } = table();
    game.startScenario('dying-light');
    const [clue] = loadScenario('dying-light', 'tr').clues;
    game.markFlag(clue!.id);
    game.markFlag(clue!.id);
    expect(known(game).clues).toEqual([clue!.text]);
    expect(game.scenario!.flags).toEqual([]);
    game.amendScenario({ clue: { id: clue!.id, on: false } });
    expect(known(game)).not.toHaveProperty('clues');
  });

  it('never tells a secret of anybody in any scenario', () => {
    for (const id of scenarioIds()) {
      const { game } = table();
      game.startScenario(id);
      const { npcs, clues } = loadScenario(id, 'tr');
      tell(game, npcs.map(({ name }) => name).join('. '));
      const shown = JSON.stringify(known(game));
      for (const npc of npcs) for (const words of [npc.role, npc.secret, npc.wants]) if (words) expect(shown).not.toContain(JSON.stringify(words).slice(1, -1));
      for (const clue of clues) expect(shown).not.toContain(JSON.stringify(clue.pointsTo).slice(1, -1));
    }
  });
});
