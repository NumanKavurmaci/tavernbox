import { seededRng } from '@dnd/rules-engine';
import { DEFAULT_TABLE_SETTINGS, type AccountHome, type ServerMessage, type TableSettings, type User } from '@dnd/shared';
import type { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { EventLog } from './event-log.ts';
import { GM_SEAT_KEY, Game, SETTINGS_KEY } from './game.ts';
import { Hub } from './hub.ts';
import { unsavedParty } from './party-save.ts';
import { SAMPLE_BUILDS } from './sample-party.ts';
import { Seat, ada, bora, quiet } from './seats.ts';
import { GameStore } from './store.ts';
import { joinParty, newParty, newPlayer } from './test-client.ts';
import { DATABASES, startServer } from './testing/databases.ts';

/** Leaving a party, and being taken out of it. */

describe.each(DATABASES)('a party on %s', (_name, newDatabase) => {
  it('lets a player go with their character, and come back', async () => {
    const { app, url } = await startServer(await newDatabase());
    const [host, guest] = [await newPlayer(app, 'Ada'), await newPlayer(app, 'Bora')];
    const partyId = await newParty(host);
    await joinParty(host, guest, partyId);
    const seats = [await host.sit(url, partyId), await guest.sit(url, partyId)] as const;
    seats[1].send({ type: 'create_character', build: SAMPLE_BUILDS.lira });
    await seats[1].until('party');

    await expect(host.call('DELETE', `/api/parties/${partyId}/members/Ada`)).rejects.toThrow('invalid');
    await expect(guest.call('DELETE', `/api/parties/${partyId}/members/Ada`)).rejects.toThrow('not-founder');
    await guest.call('DELETE', `/api/parties/${partyId}/members/Bora`);
    expect(await seats[1].until('error')).toMatchObject({ code: 'no-party', message: 'Bu masadan ayrıldın. Karakterin seninle gelir.' });
    await seats[1].closed;
    let table: Extract<ServerMessage, { type: 'table' }>;
    do table = await seats[0].until('table');
    while (table.table.members.length > 1);

    const home = await guest.call<AccountHome>('GET', '/api/me');
    expect([home.parties, home.characters]).toMatchObject([[], [{ name: 'Lira', party: null }]]);
    await expect(guest.call('DELETE', `/api/parties/${partyId}/members/Bora`)).rejects.toThrow('no-party');
    // Who left of their own will is not kept out.
    await joinParty(host, guest, partyId);
    await guest.call('POST', `/api/parties/${partyId}/characters/${home.characters[0]!.id}`);
    expect((await host.call<AccountHome>('GET', '/api/me')).parties).toMatchObject([{ members: ['Ada', 'Bora'], removed: [], characters: [{ name: 'Lira' }] }]);
  });

  it('leaves the character at the table where the table plays it so, or asks each time', async () => {
    const database = await newDatabase();
    const first = await startServer(database);
    const [host, guest] = [await newPlayer(first.app, 'Ada'), await newPlayer(first.app, 'Bora')];
    const partyId = await newParty(host);
    const join = async () => {
      await joinParty(host, guest, partyId);
      const seat = await guest.sit(first.url, partyId);
      seat.send({ type: 'create_character', build: SAMPLE_BUILDS.lira });
      await seat.until('party');
      return seat;
    };
    const play = (leavers: TableSettings['leavers']) => host.call('POST', `/api/parties/${partyId}/settings`, { ...DEFAULT_TABLE_SETTINGS, leavers });
    const mine = `/api/parties/${partyId}/members/Bora`;
    const left = async () => [(await guest.call<AccountHome>('GET', '/api/me')).characters.length, (await host.call<AccountHome>('GET', '/api/me')).parties[0]!.characters.length];

    await play('ask');
    await join();
    await expect(guest.call('DELETE', mine)).rejects.toThrow('invalid');
    await guest.call('DELETE', `${mine}?character=goes`);
    expect(await left()).toEqual([1, 0]);
    await join();
    await host.call('DELETE', `${mine}?character=stays`);
    expect(await left()).toEqual([1, 1]);
    await host.call('DELETE', `/api/parties/${partyId}/removed/Bora`);

    await play('stays');
    const seat = await join();
    await guest.call('DELETE', mine);
    expect(await seat.until('error')).toMatchObject({ message: 'Bu masadan ayrıldın. Karakterin masada kaldı.' });
    await first.stop();

    // After a restart the characters are still there, and belong to nobody: Ada plays one and may level it up.
    const { app, url } = await startServer(database);
    const back = await newPlayer(app, 'Ada', 'login');
    const table = await back.sit(url, partyId);
    expect([table.welcome.party.length, table.welcome.owners]).toEqual([2, {}]);
    table.send({ type: 'claim', characterId: table.welcome.party[1]!.id });
    expect((await table.until('party')).characterId).toBe(table.welcome.party[1]!.id);
  });

  it('keeps out whom the founder took out until they are let in again, also after a restart', async () => {
    const database = await newDatabase();
    const first = await startServer(database, { openTables: true });
    const [host, guest] = [await newPlayer(first.app, 'Ada'), await newPlayer(first.app, 'Bora')];
    const partyId = await newParty(host);
    await joinParty(host, guest, partyId);
    await host.call('DELETE', `/api/parties/${partyId}/members/Bora`);
    await first.stop();

    const { app } = await startServer(database, { openTables: true });
    const [back, other] = [await newPlayer(app, 'Ada', 'login'), await newPlayer(app, 'Bora', 'login')];
    await expect(joinParty(back, other, partyId)).rejects.toThrow('no-party');
    expect((await other.call<AccountHome>('GET', '/api/me')).openTables).toEqual([]);
    expect((await back.call<AccountHome>('GET', '/api/me')).parties).toMatchObject([{ members: ['Ada'], removed: ['Bora'] }]);

    await expect(other.call('DELETE', `/api/parties/${partyId}/removed/Bora`)).rejects.toThrow('not-founder');
    await back.call('DELETE', `/api/parties/${partyId}/removed/Bora`);
    await joinParty(back, other, partyId);
    expect((await back.call<AccountHome>('GET', '/api/me')).parties).toMatchObject([{ members: ['Ada', 'Bora'], removed: [] }]);
  });
});

const soon = () => new Promise((resolve) => setImmediate(() => setImmediate(resolve)));

function table(gm: User | null) {
  const store = new GameStore(unsavedParty());
  if (gm) {
    store.set(SETTINGS_KEY, { gm: 'player', enemies: 'gm' });
    store.set(GM_SEAT_KEY, gm.id);
  }
  const game = new Game({ log: new EventLog(unsavedParty()), rng: seededRng(5), store, language: 'en' });
  const hub = new Hub(game, { id: 'p1', name: 'Masa', members: [ada, bora] }, quiet, async () => ({ narration: '', suggestions: [], durationMs: 0, costUsd: 0 }) as never);
  const sit = (user: User): Seat => {
    const seat = new Seat();
    hub.connect(seat as unknown as WebSocket, user);
    return seat;
  };
  return { game, hub, sit };
}

it('plays a fight to its end before the character goes', async () => {
  const { game, hub, sit } = table(null);
  const lira = game.createCharacter(SAMPLE_BUILDS.lira, ada.id).id;
  const maren = game.createCharacter(SAMPLE_BUILDS.maren, bora.id).id;
  const seats = [sit(ada), sit(bora)] as const;
  game.startCombat({ monsters: [{ monster: 'ogre' }] });
  // Bora goes before the fight has even begun: their Initiative is rolled for them.
  game.settleRoll(lira);

  hub.dismiss(bora, [ada], 'Gone.');
  await soon();
  expect(seats[1].last('error')).toMatchObject({ code: 'no-party', message: 'Gone.' });
  expect(game.combatView()).not.toBeNull();
  // A page that was just being opened is turned away as well, and what it sends is not heard.
  expect(sit(bora).last('welcome')).toBeUndefined();
  expect(game.party.map(({ id }) => id).sort()).toEqual([lira, maren].sort());
  // Ada may play the one left behind meanwhile.
  seats[0].say({ type: 'claim', characterId: maren });
  expect(seats[0].last('party')?.characterId).toBe(maren);

  game.endCombat('party');
  await soon();
  expect(game.party.map(({ id }) => id)).toEqual([lira]);
  expect(seats[0].last('party')?.characterId).toBeNull();
});

it('empties the seat of a Game Master who leaves, and the game plays the enemies on', async () => {
  const { game, hub, sit } = table(bora);
  game.createCharacter(SAMPLE_BUILDS.lira, ada.id);
  const seats = [sit(ada), sit(bora)] as const;
  hub.dismiss(bora, [ada], 'Gone.');
  expect([game.humanGm, game.gmSeat]).toEqual([true, null]);
  expect(seats[0].last('table')?.table).toMatchObject({ founder: 'ada', members: [{ username: 'ada' }] });
  expect(seats[0].last('table')?.table.gm).toBeUndefined();
  // The founder takes the seat that stands empty.
  seats[0].say({ type: 'gm_seat', to: { username: 'ada' } });
  expect(game.gmSeat).toBe(ada.id);
});
