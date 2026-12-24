import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { seededRng } from '@dnd/rules-engine';
import type { AccountHome } from '@dnd/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp, type AppOptions } from './app.ts';
import { EVENTS_KEPT, EventLog } from './event-log.ts';
import { Game } from './game.ts';
import { HISTORY_WINDOW, buildTurnPrompt, promptText } from './gm/prompt.ts';
import { PartySave } from './party-save.ts';
import { SAMPLE_BUILDS } from './sample-party.ts';
import { GameStore } from './store.ts';
import { joinParty, newParty, newPlayer } from './test-client.ts';

/** A table whose saved state can be opened again, as after a restart. */
function table() {
  const save = new PartySave({ query: async () => [], batch: async () => {}, close: async () => {} } as never, 'p1', { characters: [], state: {}, events: [], adventure: null });
  const store = new GameStore(save);
  const log = new EventLog(save);
  const open = () => new Game({ log, rng: seededRng(3), store, seedParty: true, language: 'tr' });
  const game = open();
  const tell = (text: string) => log.append({ type: 'narration', text });
  return { game, log, tell, open };
}
const prompt = (game: Game): string => promptText(buildTurnPrompt(game.log.recent(HISTORY_WINDOW), game));

describe('leaving a scenario and coming back', () => {
  it('goes on with the place, the flags, the rewards, the sellers and the fights won, and with the characters as they are now', () => {
    const { game } = table();
    game.startScenario('sonen-fener');
    game.moveParty('sarp-fener');
    game.markFlag('nazende-sirri-duyuldu');
    game.grantReward('fenere-varis');
    game.recordWorld({ id: 'eski-kuyu', kind: 'place', scene: 'cellar', name: 'Eski Kuyu', note: 'Kurumuş bir kuyu.', at: 'sarp-fener' });
    game.startScenarioEncounter('sisten-gelenler');
    expect(() => game.resumeScenario('sonen-fener')).toThrow(/middle of a fight/);
    game.endCombat('party');
    const left = game.scenario;

    game.startScenario('uyurgezerler');
    expect(game.scenario).toMatchObject({ id: 'uyurgezerler', flags: [], rewards: [], chronicle: [] });
    expect(game.shelvedScenarios()).toMatchObject([{ id: 'sonen-fener', locationName: 'Sarp Fener' }]);
    game.awardXp(400, 'elsewhere');
    const { xp } = game.character('lira');

    game.resumeScenario('sonen-fener');
    expect(game.scenario).toEqual(left);
    expect(() => game.startScenarioEncounter('sisten-gelenler')).toThrow(/already won/);
    expect(game.character('lira').xp).toBe(xp);
    expect(game.shelvedScenarios().map(({ id }) => id)).toEqual(['uyurgezerler']);
  });

  it('keeps the place through free play and a restart, and gives it up when the scenario starts anew', () => {
    const { game, open } = table();
    game.startScenario('sonen-fener');
    game.moveParty('sarp-fener');
    game.startScenario(null);
    expect(game.scenario).toBeNull();
    const again = open();
    expect(again.shelvedScenarios()).toMatchObject([{ id: 'sonen-fener' }]);
    again.resumeScenario('sonen-fener');
    expect(again.scenario).toMatchObject({ locationId: 'sarp-fener' });
    expect(again.shelvedScenarios()).toEqual([]);

    again.startScenario(null);
    again.startScenario('sonen-fener');
    expect(again.scenario).toMatchObject({ locationId: 'martidere' });
    expect(again.shelvedScenarios()).toEqual([]);
    expect(() => again.resumeScenario('uyurgezerler')).toThrow(/saklanan bir yeriniz yok/);
    expect(() => again.startScenario('yok-boyle')).toThrow();
    expect(again.scenario).toMatchObject({ id: 'sonen-fener' });
  });

  it('gives the GM only the story being played, and has it remind the players when they come back', () => {
    const { game, log, tell, open } = table();
    game.startScenario('sonen-fener');
    tell('Fenerin ışığı söndü.');
    log.append({ type: 'player_action', actor: 'Ada', text: 'Merdiveni çıkıyorum.' });
    tell('Basamaklar gıcırdıyor.');

    game.startScenario('uyurgezerler');
    expect(prompt(game)).toMatch(/Open the game/);
    expect(prompt(game)).not.toMatch(/Fenerin ışığı|Basamaklar/);
    tell('Köy uykuda yürüyor.');

    game.resumeScenario('sonen-fener');
    for (const table of [game, open()]) {
      expect(prompt(table)).toMatch(/Fenerin ışığı[\s\S]*Merdiveni[\s\S]*Basamaklar[\s\S]*comes back to this scenario/);
      expect(prompt(table)).not.toMatch(/Köy uykuda/);
    }
    // The players still see all of it, in the order it was told.
    expect(log.latest(10).filter((event) => event.type === 'narration')).toHaveLength(3);
    tell('Yine fenerdesiniz.');
    expect(prompt(game)).not.toMatch(/comes back to this scenario/);
    expect(prompt(game)).toMatch(/Basamaklar[\s\S]*Yine fenerdesiniz/);
    // Once the log has scrolled past the return, what came before it is left out rather than leaving a gap.
    for (let index = 0; index < EVENTS_KEPT; index++) tell(`Tur ${index}.`);
    expect(log.isWhole).toBe(false);
    expect(log.recent(HISTORY_WINDOW)[0]).toMatchObject({ text: 'Tur 0.' });
  });

  it('keeps of a fight only how it ended', () => {
    const { game, tell } = table();
    game.startScenario('sonen-fener');
    game.startScenarioEncounter('sisten-gelenler');
    game.endCombat('party');
    tell('Sis dağıldı.');
    game.startScenario('uyurgezerler');
    game.resumeScenario('sonen-fener');
    const fights = game.log.recent(HISTORY_WINDOW).filter((event) => event.type === 'combat');
    expect(fights).toHaveLength(1);
    expect(fights[0]).toMatchObject({ lines: [expect.any(String)] });
  });
});

describe('at the table', () => {
  let folder: string;
  let stop: () => Promise<unknown>;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'dnd-'));
  });
  afterEach(async () => {
    await stop();
    rmSync(folder, { recursive: true, force: true });
  });
  const quietGm: AppOptions['gmTurn'] = async (game) => ({
    narration: `Yer: ${game.scenarioView()?.locationName}`,
    suggestions: [],
    durationMs: 1,
    costUsd: 0,
    modelCalls: 1,
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
    sessionTools: [],
    sessionMcpServers: [],
  });

  it('lets only the founder leave the scenario in play, tells everyone what can be resumed, and goes on in the same history entry', async () => {
    const app = await buildApp({ database: join(folder, 'dnd.db'), webOrigins: [], logger: false, gmTurn: quietGm });
    stop = () => app.close();
    await app.listen({ host: '127.0.0.1', port: 0 });
    const url = `ws://127.0.0.1:${(app.server.address() as AddressInfo).port}/ws`;
    const ada = await newPlayer(app, 'Ada');
    const partyId = await newParty(ada);
    const bora = await newPlayer(app, 'Bora');
    await joinParty(ada, bora, partyId);
    const founder = await ada.sit(url, partyId);
    founder.send({ type: 'create_character', build: SAMPLE_BUILDS.lira });
    const guest = await bora.sit(url, partyId);
    const told = async () => {
      while ((await founder.until('gm_status')).busy);
      while ((await guest.until('gm_status')).busy);
    };

    // With nothing on, anyone chooses.
    guest.send({ type: 'start_scenario', id: 'sonen-fener' });
    await told();
    guest.send({ type: 'start_scenario', id: 'uyurgezerler' });
    expect(await guest.until('error')).toMatchObject({ code: 'rule', message: expect.stringMatching(/partiyi kuran/) });
    founder.send({ type: 'start_scenario', id: 'uyurgezerler' });
    expect(await guest.until('scenario')).toMatchObject({ scenario: { id: 'uyurgezerler' }, shelved: [{ id: 'sonen-fener' }] });
    await told();
    founder.send({ type: 'start_scenario', id: 'sonen-fener', resume: true });
    expect(await guest.until('scenario')).toMatchObject({ scenario: { id: 'sonen-fener' }, shelved: [{ id: 'uyurgezerler' }] });
    await told();

    const { adventures, parties } = await ada.call<AccountHome>('GET', '/api/me');
    expect(adventures.map((entry) => entry.endedAt === null)).toEqual([false, true]);
    expect(parties[0]!.adventure).toBe(adventures[1]!.title);

    // A place that is kept is not a guest's to throw away, but anyone may go back to it.
    founder.send({ type: 'start_scenario', id: null });
    await guest.until('scenario');
    guest.send({ type: 'start_scenario', id: 'sonen-fener' });
    await guest.until('error');
    guest.send({ type: 'start_scenario', id: 'sonen-fener', resume: true });
    expect(await guest.until('scenario')).toMatchObject({ scenario: { id: 'sonen-fener' } });
    await told();
  });
});
