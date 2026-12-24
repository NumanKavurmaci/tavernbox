import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { seededRng } from '@dnd/rules-engine';
import { loadScenario, scenarioIds } from '@dnd/scenarios';
import { DEFAULT_TABLE_SETTINGS, mayRule, type AccountHome, type GmScenario, type ServerMessage, type TableSettings, type User } from '@dnd/shared';
import type { WebSocket } from 'ws';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.ts';
import { EventLog } from './event-log.ts';
import { GM_SEAT_KEY, Game, SETTINGS_KEY } from './game.ts';
import { gmToolNames } from './gm/tools.ts';
import { Hub } from './hub.ts';
import { unsavedParty } from './party-save.ts';
import { SAMPLE_BUILDS } from './sample-party.ts';
import { Seat, ada, bora, quiet } from './seats.ts';
import { GameStore } from './store.ts';
import { joinParty, newPlayer } from './test-client.ts';

/**
 * A table where one of the players is the Game Master. That player sits without a character, is told what only a GM
 * may know, and tells and acts whenever they like with the actions the AI has; the players are never locked out.
 */

const cem: User = { id: 'u-cem', username: 'cem' };
const set = (changes: Partial<TableSettings>): TableSettings => ({ ...DEFAULT_TABLE_SETTINGS, ...changes });
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Ada founded the table and is its GM; Bora and Cem play Lira and Maren. */
function seated(options: { gm?: boolean; holdSeatMs?: number } = {}) {
  const save = unsavedParty();
  const store = new GameStore(save);
  if (options.gm !== false) {
    store.set(SETTINGS_KEY, set({ gm: 'player' }));
    store.set(GM_SEAT_KEY, ada.id);
  }
  const game = new Game({ log: new EventLog(save), rng: seededRng(5), store, language: 'en' });
  let turns = 0;
  const hub = new Hub(
    game,
    { id: 'p1', name: 'Masa', members: [ada, bora, cem] },
    quiet,
    async () => {
      turns += 1;
      return { narration: 'The AI tells.', suggestions: [], durationMs: 0, costUsd: 0 } as never;
    },
    undefined,
    options.holdSeatMs,
  );
  const lira = game.createCharacter(SAMPLE_BUILDS.lira, bora.id).id;
  const maren = game.createCharacter(SAMPLE_BUILDS.maren, cem.id).id;
  const sit = (user: User, characterId?: string): Seat => {
    const seat = new Seat();
    hub.connect(seat as unknown as WebSocket, user, characterId);
    return seat;
  };
  const seats = { ada: sit(ada), bora: sit(bora, lira), cem: sit(cem, maren) };
  /** Sends one of the GM's actions and returns what came back for it. */
  let asked = 0;
  const act = async (seat: Seat, name: string, args: Record<string, unknown>, force?: boolean) => {
    asked += 1;
    const id = asked;
    seat.say({ type: 'gm_action', id, name, args, ...(force ? { force } : {}) });
    for (let waited = 0; waited < 20; waited += 1) {
      const result = seat.got.find((message) => message.type === 'gm_result' && message.id === id);
      if (result) return result as Extract<ServerMessage, { type: 'gm_result' }>;
      // A roll the action waits for is made, as if its player had made it.
      if (game.rollRequest()) game.settleRoll();
      await settled();
    }
    throw new Error(`No answer to ${name}`);
  };
  return { game, hub, seats, sit, act, lira, maren, aiTurns: () => turns };
}

const narrations = (game: Game) => game.log.recent(50).flatMap((event) => (event.type === 'narration' ? [event.text] : []));

describe('who the Game Master is', () => {
  it('is the AI at every table that did not choose otherwise, one from before the choice included', () => {
    const save = unsavedParty();
    const store = new GameStore(save);
    const { gm: _gm, ...before } = DEFAULT_TABLE_SETTINGS;
    store.set(SETTINGS_KEY, { ...before, tone: 'dark' });
    const game = new Game({ log: new EventLog(save), rng: seededRng(1), store });
    expect(game.settingsView().current).toMatchObject({ gm: 'ai', tone: 'dark' });
    expect(game.humanGm).toBe(false);
    expect(game.gmSeat).toBeNull();
  });

  it('changes with the seat and never with the settings form', () => {
    const { game } = seated();
    expect(game.changeSettings(set({ gm: 'ai', tone: 'dark' })).current).toMatchObject({ gm: 'player', tone: 'dark' });
    expect(game.gmSeat).toBe(ada.id);
    const ai = seated({ gm: false }).game;
    expect(ai.changeSettings(set({ gm: 'player' })).current.gm).toBe('ai');
  });

  it('is named to the table, and rules it in the founder\'s place', () => {
    const { seats } = seated();
    const table = seats.bora.last('table')!.table;
    expect(table).toMatchObject({ founder: 'ada', gm: 'ada' });
    expect(mayRule(table, 'ada')).toBe(true);
    expect(mayRule({ founder: 'ada', gm: 'bora' }, 'ada')).toBe(false);
    expect(mayRule({ founder: 'ada' }, 'ada')).toBe(true);
    expect(seated({ gm: false }).seats.bora.last('table')!.table).not.toHaveProperty('gm');
  });
});

describe('a player in the Game Master\'s seat', () => {
  it('plays no character and is shown every character with what it has left', () => {
    const { seats, lira, maren, game } = seated();
    expect(seats.ada.last('welcome')).toMatchObject({ characterId: null });
    const party = (seats.ada.last('party') ?? seats.ada.last('welcome'))!.party;
    expect(party.find((view) => view.id === lira)).toHaveProperty('resources');
    expect(party.find((view) => view.id === maren)).toHaveProperty('casts');
    // The players still see of each other only what the table shows.
    expect(seats.bora.last('party')!.party.find((view) => view.id === maren)).not.toHaveProperty('casts');

    seats.ada.say({ type: 'claim', characterId: lira });
    expect(seats.ada.last('error')).toMatchObject({ code: 'not-your-character', message: expect.stringMatching(/plays no character/) });
    seats.ada.say({ type: 'create_character', build: SAMPLE_BUILDS.tavi });
    expect(seats.ada.last('error')).toMatchObject({ code: 'not-your-character' });
    expect(game.party).toHaveLength(2);
  });

  it('finds what the players do in the inbox, while they write on without waiting', () => {
    const { game, seats } = seated();
    seats.bora.say({ type: 'action', text: 'I look around.' });
    seats.cem.say({ type: 'action', text: 'I listen at the door.' });
    // Nobody was told to wait, and no AI was asked.
    expect(seats.cem.last('error')).toBeUndefined();
    expect(seats.bora.last('gm_status')).toBeUndefined();
    expect(seats.ada.last('gm_inbox')!.inbox).toMatchObject([
      { kind: 'action', actor: 'bora', characterId: 'lira', text: 'I look around.' },
      { kind: 'action', actor: 'cem', text: 'I listen at the door.' },
    ]);

    seats.ada.say({ type: 'gm_narrate', text: 'The hall is empty, and behind the door somebody snores.', suggestions: ['Open the door', 'Go back'] });
    expect(narrations(game)).toEqual(['The hall is empty, and behind the door somebody snores.']);
    expect(seats.bora.last('suggestions')).toMatchObject({ actions: ['Open the door', 'Go back'] });
    expect(seats.ada.last('gm_inbox')!.inbox).toEqual([]);
    seats.ada.say({ type: 'gm_narrate', text: '' });
    expect(seats.ada.last('error')).toMatchObject({ code: 'rule' });
  });

  it('acts with the AI\'s tools, and nobody else does', async () => {
    const { game, seats, act, lira } = seated();
    seats.bora.say({ type: 'gm_action', id: 1, name: 'deal_damage', args: { character: lira, amount: 3, reason: 'a trap' } });
    expect(seats.bora.last('error')).toMatchObject({ code: 'not-gm' });
    seats.bora.say({ type: 'gm_narrate', text: 'I am the GM now.' });
    expect(seats.bora.last('error')).toMatchObject({ code: 'not-gm' });
    expect(narrations(game)).toEqual([]);

    const before = game.character(lira).hp;
    expect(await act(seats.ada, 'deal_damage', { character: lira, amount: 3, reason: 'a trap' })).toMatchObject({ ok: true });
    expect(game.character(lira).hp).toBe(before - 3);
    // What the game cannot do is refused, with no way around it.
    expect(await act(seats.ada, 'deal_damage', { character: lira, amount: 3 })).toMatchObject({ ok: false, text: expect.stringMatching(/fields of the action/) });
    expect(await act(seats.ada, 'cast_fireball', {})).toMatchObject({ ok: false });
    expect(await act(seats.ada, 'start_combat', { monsters: [{ monster: 'dragon-of-nowhere' }] }, true)).toMatchObject({ ok: false });
    expect(seats.ada.last('gm_result')).not.toHaveProperty('warning');
    // The AI is offered what it always was: what sets a wrong click right is for a player alone.
    expect(gmToolNames(game)).toHaveLength(15);
    expect(seats.ada.last('gm_state')!.state.actions).toEqual([...gmToolNames(game).map((name) => name.replace('mcp__game__', '')), 'take_items']);
  });

  it('is warned where the AI is refused, and goes through with it on saying so', async () => {
    const { game, seats, act } = seated();
    // An ogre is far above what two level 1 characters can take.
    const warned = await act(seats.ada, 'start_combat', { monsters: [{ monster: 'ogre' }] });
    expect(warned).toMatchObject({ ok: false, warning: true, text: expect.stringMatching(/above this party's fight budget/) });
    expect(game.inCombat).toBe(false);
    seats.ada.say({ type: 'gm_action', id: 99, name: 'start_combat', args: { monsters: [{ monster: 'ogre' }] }, force: true });
    await settled();
    expect(game.inCombat).toBe(true);
    expect(seats.ada.last('gm_result')).not.toMatchObject({ id: 99, ok: false });
  });

  it('takes back what a wrong click gave', async () => {
    const { game, seats, act, lira } = seated();
    await act(seats.ada, 'give_items', { character: lira, items: [{ index: 'rope', count: 2 }], gp: 10 });
    const had = game.character(lira).gp;
    expect(await act(seats.ada, 'take_items', { character: lira, items: [{ index: 'rope', count: 2 }], gp: 10 })).toMatchObject({ ok: true });
    expect(game.character(lira).gp).toBe(had - 10);
    expect(game.character(lira).inventory.find((item) => item.index === 'rope')).toBeUndefined();
    expect(await act(seats.ada, 'take_items', { character: lira, items: [{ index: 'rope', count: 1 }] })).toMatchObject({ ok: false });
  });

  it('keeps a find and a seller for as long as the GM likes, however much is told', async () => {
    const { game, seats, act, lira } = seated();
    // A find is rolled until one waits.
    for (const place of ['wardrobe', 'chest', 'shelf', 'cellar', 'attic']) {
      if (game.pendingFinds.length > 0) break;
      await act(seats.ada, 'find_item', { character: lira, what: 'an old coat', place });
    }
    await act(seats.ada, 'show_wares', { seller: 'Old Marta', kind: 'general' });
    expect(game.shopView()).not.toBeNull();
    const waiting = game.pendingFinds.length;
    for (let told = 0; told < 6; told += 1) seats.ada.say({ type: 'gm_narrate', text: `Line ${told}.` });
    expect(game.pendingFinds).toHaveLength(waiting);
    expect(game.shopView()).not.toBeNull();
    expect(seats.ada.last('gm_state')!.state.finds).toHaveLength(waiting);
  });

  it('chooses the scenario and sets it right, which the founder no longer does', async () => {
    const { game, hub, seats, act } = seated();
    // Bora founded nothing and is no GM; neither may the founder once another player is the GM.
    seats.bora.say({ type: 'start_scenario', id: 'sonen-fener' });
    expect(seats.bora.last('error')).toMatchObject({ code: 'rule', message: expect.stringMatching(/Only the Game Master/) });
    seats.ada.say({ type: 'start_scenario', id: 'sonen-fener' });
    expect(game.scenario?.id).toBe('sonen-fener');
    expect(seats.ada.last('gm_inbox')!.inbox).toMatchObject([{ kind: 'scenario' }]);
    await settled();
    const flag = loadScenario('sonen-fener', 'en').flags[0]!.id;
    expect(await act(seats.ada, 'mark_flag', { flag })).toMatchObject({ ok: true });
    expect(seats.ada.last('gm_state')!.state.scenario!.flags).toContain(flag);
    expect(await act(seats.ada, 'amend_scenario', { flag: { id: flag, on: false } })).toMatchObject({ ok: true });
    expect(game.scenario!.flags).not.toContain(flag);
    expect(await act(seats.ada, 'amend_scenario', { clock: { id: 'no-such-clock', step: 1 } })).toMatchObject({ ok: false });
    void hub;
  });
});

describe('what only the Game Master is told', () => {
  const told = (seat: Seat): string => JSON.stringify(seat.got);

  it('never reaches a player: no GM message, no enemy number, no secret of any scenario', async () => {
    const { game, seats, act } = seated();
    for (const id of scenarioIds()) {
      seats.ada.say({ type: 'start_scenario', id });
      const scenario = loadScenario(id, 'en');
      const sent = (seats.ada.last('gm_scenario')!.scenario as GmScenario).scenario as typeof scenario;
      expect(sent.id).toBe(id);
      // What the notes keep from the players, long enough not to turn up by chance.
      const secrets = [...scenario.npcs.map((npc) => npc.secret), ...scenario.locations.map((location) => location.gmNotes), ...scenario.clues.map((clue) => clue.pointsTo)].filter(
        (text): text is string => text !== undefined && text.length >= 40,
      );
      expect(told(seats.ada)).toContain(JSON.stringify(secrets[0] ?? scenario.title).slice(1, -1));
      const heard = told(seats.bora) + told(seats.cem);
      for (const secret of secrets) expect(heard.includes(JSON.stringify(secret).slice(1, -1))).toBe(false);
      seats.ada.got.length = 0;
    }
    seats.ada.say({ type: 'start_scenario', id: null });

    await act(seats.ada, 'start_combat', { monsters: [{ monster: 'goblin-warrior', count: 2 }] });
    const behind = seats.ada.last('combat')!.combat!;
    const foe = behind.combatants.find((combatant) => combatant.side === 'enemy')!;
    expect(foe).toMatchObject({ hp: expect.any(Number), hpMax: expect.any(Number), armorClass: expect.any(Number) });
    // The GM takes no turn of the party's.
    expect(behind).not.toHaveProperty('options');
    for (const seat of [seats.bora, seats.cem]) {
      for (const message of seat.got) {
        expect(message.type.startsWith('gm_') && message.type !== 'gm_status').toBe(false);
        if (message.type !== 'combat' || !message.combat) continue;
        for (const combatant of message.combat.combatants.filter((entry) => entry.side === 'enemy')) {
          expect(combatant).not.toHaveProperty('hp');
          expect(combatant).not.toHaveProperty('armorClass');
        }
      }
    }
  });
});

describe('the seat changing hands', () => {
  it('goes to another player by the GM\'s word, with everything that comes with it', async () => {
    const { game, seats, act, lira } = seated();
    seats.bora.say({ type: 'gm_seat', to: { username: 'bora' } });
    expect(seats.bora.last('error')).toMatchObject({ code: 'not-gm' });
    seats.ada.say({ type: 'gm_seat', to: { username: 'nobody' } });
    expect(seats.ada.last('error')).toMatchObject({ code: 'not-gm', message: expect.stringMatching(/not a member/) });

    seats.ada.say({ type: 'gm_seat', to: { username: 'bora' } });
    expect(game.gmSeat).toBe(bora.id);
    expect(seats.cem.last('table')!.table).toMatchObject({ founder: 'ada', gm: 'bora' });
    // Bora's character stays at the table for someone else to play; Bora plays none.
    expect(seats.bora.last('party')).toMatchObject({ characterId: null });
    expect(seats.bora.last('gm_state')).toBeDefined();
    seats.cem.say({ type: 'claim', characterId: lira });
    expect(seats.cem.last('party')).toMatchObject({ characterId: lira });
    expect(seats.cem.last('error')).toBeUndefined();
    // The one who gave it away is a player like any other again.
    expect(await act(seats.ada, 'award_xp', { amount: 50, reason: 'x' }).catch(() => seats.ada.last('error'))).toMatchObject({ code: 'not-gm' });
    expect(await act(seats.bora, 'award_xp', { amount: 50, reason: 'a riddle solved' })).toMatchObject({ ok: true });
  });

  it('goes to the AI with what was told aloud written down, and the AI answers what waited', async () => {
    const { game, seats, aiTurns } = seated();
    seats.bora.say({ type: 'action', text: 'I knock.' });
    seats.ada.say({ type: 'gm_seat', to: 'ai', summary: 'The party reached the mill at dusk.' });
    await settled();
    expect(game.humanGm).toBe(false);
    expect(seats.bora.last('table')!.table).not.toHaveProperty('gm');
    expect(narrations(game)).toEqual(['The story so far: The party reached the mill at dusk.', 'The AI tells.']);
    expect(aiTurns()).toBe(1);
    expect(game.gmInbox).toEqual([]);
    // Now the founder rules again, and may seat a player.
    seats.bora.say({ type: 'gm_seat', to: { username: 'bora' } });
    expect(seats.bora.last('error')).toMatchObject({ code: 'not-gm' });
    seats.ada.say({ type: 'gm_seat', to: { username: 'cem' } });
    expect(game.gmSeat).toBe(cem.id);
  });

  it('can be taken by the founder only once the GM is gone from the table', () => {
    const { game, seats } = seated({ holdSeatMs: 0 });
    seats.ada.say({ type: 'gm_seat', to: { username: 'bora' } });
    seats.ada.say({ type: 'gm_seat', to: { username: 'ada' } });
    expect(seats.ada.last('error')).toMatchObject({ code: 'not-gm' });
    seats.bora.drop();
    seats.ada.say({ type: 'gm_seat', to: { username: 'ada' } });
    expect(game.gmSeat).toBe(ada.id);
  });

  it('waits for the end of a fight', async () => {
    const { game, seats, act } = seated();
    await act(seats.ada, 'start_combat', { monsters: [{ monster: 'goblin-warrior' }] });
    seats.ada.say({ type: 'gm_seat', to: 'ai' });
    expect(seats.ada.last('error')).toMatchObject({ code: 'in-combat' });
    expect(game.gmSeat).toBe(ada.id);
  });
});

describe('a table with a player as its Game Master, over HTTP', () => {
  let folder: string;
  const cleanUp: Array<() => Promise<unknown>> = [];
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'dnd-'));
  });
  afterEach(async () => {
    for (const step of cleanUp.splice(0).reverse()) await step();
    rmSync(folder, { recursive: true, force: true });
  });

  async function start() {
    const app = await buildApp({ database: join(folder, 'dnd.db'), webOrigins: [], logger: false });
    await app.listen({ host: '127.0.0.1', port: 0 });
    cleanUp.push(() => app.close());
    return { app, url: `ws://127.0.0.1:${(app.server.address() as AddressInfo).port}/ws` };
  }
  const summary = async (player: Awaited<ReturnType<typeof newPlayer>>, partyId: string) =>
    (await player.call<AccountHome>('GET', '/api/me')).parties.find((party) => party.id === partyId)!;

  it('seats its founder as the GM, takes four players beside the GM, and lets the GM alone change its settings', async () => {
    const { app, url } = await start();
    const host = await newPlayer(app, 'ada');
    const players = await Promise.all(['bora', 'cem', 'deniz', 'ece', 'fatma'].map((name) => newPlayer(app, name)));
    const { partyId } = await host.call<{ partyId: string }>('POST', '/api/parties', { name: 'İnsan GM', settings: set({ gm: 'player' }) });
    for (const player of players.slice(0, 4)) await joinParty(host, player, partyId);
    await expect(joinParty(host, players[4]!, partyId)).rejects.toThrow('party-full');
    expect(await summary(host, partyId)).toMatchObject({ isFounder: true, mayRule: true, gm: 'ada', members: ['ada', 'bora', 'cem', 'deniz', 'ece'] });
    expect(await summary(players[0]!, partyId)).toMatchObject({ isFounder: false, mayRule: false, gm: 'ada' });

    // A table of the AI's takes four, as ever.
    const { partyId: plain } = await host.call<{ partyId: string }>('POST', '/api/parties', { name: 'Yapay zekâ' });
    for (const player of players.slice(0, 3)) await joinParty(host, player, plain);
    await expect(joinParty(host, players[3]!, plain)).rejects.toThrow('party-full');
    expect(await summary(host, plain)).toMatchObject({ mayRule: true, gm: null });

    const gm = await host.sit(url, partyId);
    expect(gm.welcome).toMatchObject({ characterId: null, table: { gm: 'ada' } });
    // The seat goes to Bora: the settings go with it, the table's address and its deletion stay with the founder.
    gm.send({ type: 'gm_seat', to: { username: 'bora' } });
    await gm.until('table');
    await expect(host.call('POST', `/api/parties/${partyId}/settings`, set({ gm: 'player', tone: 'dark' }))).rejects.toThrow('not-founder');
    expect((await players[0]!.call<{ current: TableSettings }>('POST', `/api/parties/${partyId}/settings`, set({ gm: 'player', tone: 'dark' }))).current.tone).toBe('dark');
    expect(await summary(host, partyId)).toMatchObject({ isFounder: true, mayRule: false, gm: 'bora' });
    await host.call('POST', `/api/parties/${partyId}/invite`, { slug: 'insan-gm-masasi', signupCode: 'ABCD1234' });
  });
});
