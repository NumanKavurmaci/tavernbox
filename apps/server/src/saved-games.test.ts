import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCharacter, fixedRng } from '@dnd/rules-engine';
import { LEFT_TABLE, type AccountHome } from '@dnd/shared';
import { srdContent } from '@dnd/srd-data';
import Sqlite from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp, type AppOptions } from './app.ts';
import { openDatabase, type Database, type Statement } from './db.ts';
import { loadParty } from './party-save.ts';
import { SAMPLE_BUILDS } from './sample-party.ts';
import { client, joinParty, newParty, newPlayer } from './test-client.ts';

let folder: string;
const cleanUp: Array<() => Promise<unknown>> = [];

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'dnd-'));
});
afterEach(async () => {
  for (const step of cleanUp.splice(0).reverse()) await step();
  rmSync(folder, { recursive: true, force: true });
});

/**
 * Every test runs on SQLite, and on Postgres too when TEST_POSTGRES_URL names a
 * server to try it on. Each test gets a database, or a schema, of its own.
 */
const DATABASES: Array<[string, () => Promise<string>]> = [['SQLite', async () => join(folder, 'dnd.db')]];
const postgres = process.env.TEST_POSTGRES_URL;
if (postgres) {
  DATABASES.push([
    'Postgres',
    async () => {
      const schema = `test_${randomUUID().replaceAll('-', '')}`;
      const admin = await openDatabase(postgres);
      await admin.query(`CREATE SCHEMA ${schema}`);
      cleanUp.push(async () => {
        await admin.query(`DROP SCHEMA ${schema} CASCADE`);
        await admin.close();
      });
      return `${postgres}?options=${encodeURIComponent(`-c search_path=${schema}`)}`;
    },
  ]);
}

async function start(database: string, options: Partial<AppOptions> = {}) {
  const app = await buildApp({ database, webOrigins: [], logger: false, ...options });
  await app.listen({ host: '127.0.0.1', port: 0 });
  let open = true;
  const stop = async () => {
    if (open) await app.close();
    open = false;
  };
  cleanUp.push(stop);
  return { app, stop, url: `ws://127.0.0.1:${(app.server.address() as AddressInfo).port}/ws` };
}

const quietGm: AppOptions['gmTurn'] = async (game) => ({
  narration: `Rüzgâr ${game.scenarioView()?.locationName} üzerinde uğulduyor.`,
  suggestions: ['Limana in', 'Hancıyla konuş'],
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

describe.each(DATABASES)('accounts and saved games on %s', (_name, newDatabase) => {
  it('deletes a table for good, for its founder only, and leaves the characters with their players', async () => {
    const database = await newDatabase();
    let narrate = () => {};
    const slow = new Promise<void>((resolve) => (narrate = resolve));
    const { app, url, stop } = await start(database, {
      gmTurn: async (game, onDelta, ...rest) => {
        await slow;
        return quietGm!(game, onDelta, ...rest);
      },
    });
    const ada = await newPlayer(app, 'Ada');
    const bora = await newPlayer(app, 'Bora');
    const partyId = await newParty(ada, 'Gidecek');
    const kept = await newParty(ada, 'Kalacak');
    await joinParty(ada, bora, partyId);
    const seats = [await ada.sit(url, partyId), await bora.sit(url, partyId)] as const;
    seats[0].send({ type: 'create_character', build: SAMPLE_BUILDS.lira });
    await seats[0].until('party');
    // The GM is still telling the first scene when the table goes.
    seats[0].send({ type: 'start_scenario', id: 'sonen-fener' });
    await seats[0].until('gm_status');

    await expect(bora.call('DELETE', `/api/parties/${partyId}`)).rejects.toThrow('not-founder');
    await ada.call('DELETE', `/api/parties/${partyId}`);
    for (const seat of seats) {
      expect(await seat.until('error')).toMatchObject({ code: 'no-party', message: 'Bu masa silindi.' });
      await seat.closed;
    }
    narrate();
    await expect(ada.call('DELETE', `/api/parties/${partyId}`)).rejects.toThrow('no-party');

    const home = await ada.call<AccountHome>('GET', '/api/me');
    expect(home.parties.map(({ id }) => id)).toEqual([kept]);
    expect(home.characters).toMatchObject([{ party: null }]);
    expect(home.adventures).toEqual([]);
    expect((await bora.call<AccountHome>('GET', '/api/me')).parties).toEqual([]);
    // The character can go on at another table, and a restart finds nothing of the old one.
    await ada.call('POST', `/api/parties/${kept}/characters/${home.characters[0]!.id}`);
    await stop();
    const db = await openDatabase(database);
    for (const table of ['party_events', 'party_state', 'adventures', 'party_members']) {
      expect(await db.query(`SELECT party_id FROM ${table} WHERE party_id = ?`, [partyId])).toEqual([]);
    }
    await db.close();
  });

  it('registers a player once and lets only the right password in', async () => {
    const { app } = await start(await newDatabase());
    await newPlayer(app, 'Işıl');
    const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });

    // The same name in other letter case, or typed on another keyboard, is taken.
    expect((await post('/api/auth/register', { username: 'IŞIL', password: 'uzun bir şifre' })).json()).toMatchObject({ code: 'username-taken' });
    expect((await post('/api/auth/register', { username: 'Bora', password: 'kısa' })).json()).toMatchObject({ code: 'invalid', error: /en az 8/ });
    expect((await post('/api/auth/register', { username: 'a b', password: 'uzun bir şifre' })).statusCode).toBe(400);
    expect((await post('/api/auth/login', { username: 'ışıl', password: 'Işıl-parolası' })).statusCode).toBe(200);

    const wrong = await post('/api/auth/login', { username: 'Işıl', password: 'yanlış şifre' });
    const unknown = await post('/api/auth/login', { username: 'Kimse', password: 'yanlış şifre' });
    expect(wrong.statusCode).toBe(401);
    expect(unknown.json()).toEqual(wrong.json());
  });

  it('refuses requests and tables without a session, and ends the session on signing out', async () => {
    const { app, url } = await start(await newDatabase());
    expect((await app.inject({ method: 'GET', url: '/api/me' })).statusCode).toBe(401);
    const ada = await newPlayer(app, 'Ada');
    const bora = await newPlayer(app, 'Bora');
    const partyId = await newParty(ada);

    const knock = async (token: string) => {
      const seat = client(url);
      await seat.opened;
      seat.send({ type: 'hello', token, partyId });
      const answer = await seat.next();
      await seat.closed;
      return answer;
    };
    expect(await knock('uydurma')).toMatchObject({ type: 'error', code: 'auth' });
    expect(await knock(bora.token)).toMatchObject({ type: 'error', code: 'no-party' });
    await ada.call('POST', '/api/auth/logout');
    await expect(ada.call('GET', '/api/me')).rejects.toThrow('auth');
    expect(await knock(ada.token)).toMatchObject({ type: 'error', code: 'auth' });
  });

  it('goes on after a restart exactly where the party stopped, in the middle of a fight', async () => {
    const database = await newDatabase();
    const first = await start(database, { gmTurn: quietGm });
    const ada = await newPlayer(first.app, 'Ada');
    const partyId = await newParty(ada, 'Gece Bekçileri');
    let seat = await ada.sit(first.url, partyId);
    seat.send({ type: 'create_character', build: SAMPLE_BUILDS.lira });
    await seat.until('party');
    seat.send({ type: 'start_scenario', id: 'sonen-fener' });
    const { actions } = await seat.until('suggestions');
    await first.stop();

    // The GM starts a fight in the next run.
    const second = await start(database, {
      gmTurn: async (game, onDelta) => {
        game.startCombat({ monsters: [{ monster: 'skeleton' }] });
        return quietGm!(game, onDelta);
      },
    });
    seat = await ada.sit(second.url, partyId);
    expect(seat.welcome).toMatchObject({
      characterId: 'lira',
      owners: { lira: 'Ada' },
      table: { name: 'Gece Bekçileri', members: [{ username: 'Ada', online: true }] },
      scenario: { id: 'sonen-fener' },
      suggestions: actions,
    });
    expect(seat.welcome.history.map((event) => event.type)).toEqual(['character', 'narration']);
    seat.send({ type: 'action', text: 'Kapıyı açıyorum' });
    // The GM's turn ends with the fight waiting for Initiative: it begins once Lira's player has rolled hers.
    while ((await seat.until('roll_request')).request === null);
    while ((await seat.until('gm_status')).busy);
    seat.send({ type: 'answer_roll', characterId: 'lira', accept: true });
    const { combat } = await seat.until('combat');
    await second.stop();

    const third = await start(database);
    seat = await ada.sit(third.url, partyId);
    expect(combat).not.toBeNull();
    expect(seat.welcome.combat).toEqual(combat);
    const seqs = seat.welcome.history.map((event) => event.seq);
    expect(seqs).toEqual(seqs.map((_, index) => index + 1));

    const home = await (await newPlayer(third.app, 'Ada', 'login')).call<AccountHome>('GET', '/api/me');
    expect(home.parties).toMatchObject([
      { name: 'Gece Bekçileri', members: ['Ada'], characters: [{ name: 'Lira', className: 'Fighter', level: 1 }], inCombat: true, lastStory: expect.stringMatching(/^Rüzgâr/) },
    ]);
    expect(home.adventures).toMatchObject([{ partyName: 'Gece Bekçileri', heroes: [{ name: 'Lira' }], endedAt: null }]);
  });

  it('keeps parties apart, and seats at most four players in one', async () => {
    const { app, url } = await start(await newDatabase(), { rng: fixedRng([7]) });
    const [ada, bora, cem, derya, ece] = await Promise.all(['Ada', 'Bora', 'Cem', 'Derya', 'Ece'].map((name) => newPlayer(app, name)));
    const first = await newParty(ada!);
    const second = await newParty(bora!);
    const adaSeat = await ada!.sit(url, first);
    adaSeat.send({ type: 'roll', expression: 'd20' });
    await adaSeat.until('event');
    expect((await bora!.sit(url, second)).welcome.history).toEqual([]);

    await expect(bora!.call('POST', '/api/parties/join', { game: 'deneme-partisi', code: 'YOKYOK22' })).rejects.toThrow('wrong-code');
    for (const player of [bora!, cem!, derya!]) await joinParty(ada!, player, first);
    await joinParty(ada!, bora!, first); // joining again changes nothing
    await expect(joinParty(ada!, ece!, first)).rejects.toThrow('party-full');
    expect((await adaSeat.until('table')).table.members[1]).toEqual({ username: 'Bora', online: false });
    expect((await ece!.call<AccountHome>('GET', '/api/me')).parties).toEqual([]);
  });

  it('gives a character back to its player when it leaves a party, ready for the next one', async () => {
    const { app, url } = await start(await newDatabase());
    const ada = await newPlayer(app, 'Ada');
    const bora = await newPlayer(app, 'Bora');
    const first = await newParty(ada, 'İlk');
    const second = await newParty(ada, 'İkinci');
    const seat = await ada.sit(url, first);
    seat.send({ type: 'create_character', build: SAMPLE_BUILDS.lira });
    await seat.until('party');
    const lira = (await ada.call<AccountHome>('GET', '/api/me')).characters[0]!;
    expect(lira).toMatchObject({ name: 'Lira', party: { name: 'İlk' } });
    await expect(ada.call('DELETE', `/api/characters/${lira.id}`)).rejects.toThrow('no-character');
    await expect(ada.call('POST', `/api/parties/${second}/characters/${lira.id}`)).rejects.toThrow('no-character');

    seat.send({ type: 'remove_character', characterId: 'lira' });
    while ((await seat.until('party')).party.length > 0);
    expect((await ada.call<AccountHome>('GET', '/api/me')).characters).toMatchObject([{ id: lira.id, party: null }]);
    await expect(bora.call('DELETE', `/api/characters/${lira.id}`)).rejects.toThrow('no-character');

    await ada.call('POST', `/api/parties/${second}/characters/${lira.id}`);
    const next = await ada.sit(url, second);
    expect(next.welcome).toMatchObject({ characterId: 'lira', party: [{ id: 'lira' }], owners: { lira: 'Ada' } });
    next.send({ type: 'remove_character', characterId: 'lira' });
    while ((await next.until('party')).party.length > 0);
    await ada.call('DELETE', `/api/characters/${lira.id}`);
    expect((await ada.call<AccountHome>('GET', '/api/me')).characters).toEqual([]);
  });

  it('lets a friend stand in for a player who is away, until they are back', async () => {
    const { app, url } = await start(await newDatabase());
    const ada = await newPlayer(app, 'Ada');
    const bora = await newPlayer(app, 'Bora');
    const partyId = await newParty(ada);
    await joinParty(ada, bora, partyId);
    const adaSeat = await ada.sit(url, partyId);
    const boraSeat = await bora.sit(url, partyId);
    adaSeat.send({ type: 'create_character', build: SAMPLE_BUILDS.lira });
    while ((await boraSeat.until('party')).claims.lira !== 'Ada');
    boraSeat.send({ type: 'claim', characterId: 'lira' });
    expect(await boraSeat.next()).toMatchObject({ type: 'error', code: 'not-your-character' });

    // Ada says she leaves; a connection that only dropped would keep her place for a while.
    adaSeat.socket.close(1000, LEFT_TABLE);
    while ((await boraSeat.until('table')).table.members[0]!.online);
    boraSeat.send({ type: 'claim', characterId: 'lira' });
    expect(await boraSeat.next()).toMatchObject({ type: 'party', characterId: 'lira', claims: { lira: 'Bora' } });
    boraSeat.send({ type: 'remove_character', characterId: 'lira' });
    expect(await boraSeat.next()).toMatchObject({ type: 'error', code: 'not-your-character', message: /yalnızca sahibi/ });

    expect((await ada.sit(url, partyId)).welcome).toMatchObject({ characterId: 'lira', claims: { lira: 'Ada' } });
    expect(await boraSeat.until('party')).toMatchObject({ characterId: null });
  });

  it('writes the adventures a party plays into its history', async () => {
    const { app, url } = await start(await newDatabase(), { gmTurn: quietGm });
    const ada = await newPlayer(app, 'Ada');
    const partyId = await newParty(ada);
    const seat = await ada.sit(url, partyId);
    seat.send({ type: 'create_character', build: SAMPLE_BUILDS.lira });
    seat.send({ type: 'start_scenario', id: 'sonen-fener' });
    while ((await seat.until('gm_status')).busy);
    seat.send({ type: 'start_scenario', id: null });
    expect((await seat.until('scenario')).scenario).toBeNull();
    seat.send({ type: 'start_scenario', id: 'uyurgezerler' });
    await seat.until('scenario');
    seat.send({ type: 'create_character', build: SAMPLE_BUILDS.doran });
    while ((await seat.until('party')).party.length < 2);
    const { adventures, parties } = await ada.call<AccountHome>('GET', '/api/me');
    expect(adventures.map((entry) => [entry.heroes.map((hero) => hero.name), entry.endedAt === null])).toEqual([
      [['Lira', 'Doran'], true],
      [['Lira'], false],
    ]);
    expect(parties[0]!.adventure).toBe(adventures[0]!.title);
  });

  it('copies the save from before there were users, once, for the first player', async () => {
    const legacySavePath = join(folder, 'game.db');
    const old = new Sqlite(legacySavePath);
    old.exec(`CREATE TABLE events (seq INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, type TEXT NOT NULL, payload TEXT NOT NULL);
      CREATE TABLE characters (id TEXT PRIMARY KEY, position INTEGER NOT NULL, data TEXT NOT NULL);
      CREATE TABLE state (key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
    old.prepare('INSERT INTO characters VALUES (?, ?, ?)').run('lira', 0, JSON.stringify(createCharacter('lira', SAMPLE_BUILDS.lira, srdContent())));
    old.prepare('INSERT INTO events (at, type, payload) VALUES (?, ?, ?)').run('2026-12-21T20:00:00.000Z', 'narration', JSON.stringify({ text: 'Eski hikâye.' }));
    old.close();

    const database = await newDatabase();
    const first = await start(database, { legacySavePath });
    const ada = await newPlayer(first.app, 'Ada');
    await first.stop();
    const { app, url } = await start(database, { legacySavePath });
    const bora = await newPlayer(app, 'Bora');
    expect((await bora.call<AccountHome>('GET', '/api/me')).parties).toEqual([]);
    const again = await newPlayer(app, 'Ada', 'login');
    const { parties } = await again.call<AccountHome>('GET', '/api/me');
    expect(parties).toHaveLength(1);
    expect((await ada.sit(url, parties[0]!.id)).welcome).toMatchObject({ characterId: 'lira', history: [{ text: 'Eski hikâye.' }] });
  });
});

describe('who may register', () => {
  const register = { method: 'POST', url: '/api/auth/register' } as const;
  const body = { username: 'Yabancı', password: 'uzun bir şifre' };
  const tunnel = { 'x-forwarded-for': '203.0.113.7' };

  /** Ada's table, with the address and code she chose. */
  async function numansGame(options: Partial<AppOptions> = {}) {
    const { app } = await start(':memory:', options);
    const ada = await newPlayer(app, 'Ada');
    const partyId = await newParty(ada, "Numan's Game");
    const [party] = (await ada.call<AccountHome>('GET', '/api/me')).parties;
    expect(party).toMatchObject({ slug: 'numans-game', isFounder: true, signupCode: expect.stringMatching(/^[A-Z0-9]{8}$/) });
    await ada.call('POST', `/api/parties/${partyId}/invite`, { slug: 'numans-game', signupCode: '1234' });
    const signUp = (payload: object) => app.inject({ ...register, headers: tunnel, payload: { ...body, ...payload } });
    return { app, ada, partyId, signUp };
  }

  it('lets only the host computer register without an invitation', async () => {
    const { app } = await start(':memory:');
    expect((await app.inject({ ...register, headers: tunnel, payload: body })).json()).toMatchObject({ code: 'signup-closed' });
    expect((await app.inject({ url: '/api/auth/signup', headers: tunnel })).json()).toEqual({ open: false });
    expect((await app.inject({ url: '/api/auth/signup' })).json()).toEqual({ open: true });
    expect((await app.inject({ ...register, payload: body })).statusCode).toBe(200);
  });

  it('registers a friend with the code of one table and seats them there', async () => {
    const { app, ada, partyId, signUp } = await numansGame();
    const other = await newParty(ada, 'Başka masa');
    await ada.call('POST', `/api/parties/${other}/invite`, { slug: 'baska-masa', signupCode: 'ejderha' });
    expect((await app.inject({ url: '/api/games/numans-game', headers: tunnel })).json()).toEqual({ slug: 'numans-game', name: "Numan's Game", open: false });
    expect((await app.inject({ url: '/api/games/yok-boyle', headers: tunnel })).statusCode).toBe(404);

    expect((await signUp({ game: 'numans-game' })).json()).toMatchObject({ code: 'wrong-code' });
    expect((await signUp({ game: 'numans-game', code: 'ejderha' })).json()).toMatchObject({ code: 'wrong-code' });
    expect((await signUp({ game: 'numans-game', code: '1234' })).statusCode).toBe(200);
    const friend = await app.inject({ method: 'POST', url: '/api/auth/login', payload: body });
    const home = await app.inject({ url: '/api/me', headers: { authorization: `Bearer ${friend.json<{ token: string }>().token}` } });
    expect(home.json()).toMatchObject({ publicUrl: null, parties: [{ id: partyId, isFounder: false, members: ['Ada', 'Yabancı'] }] });
  });

  it('takes everyone who has the link of a host with an address of their own', async () => {
    const { app, partyId, signUp } = await numansGame({ openTables: true });
    expect((await app.inject({ url: '/api/games/numans-game', headers: tunnel })).json()).toMatchObject({ open: true });
    expect((await app.inject({ url: '/api/auth/signup', headers: tunnel })).json()).toEqual({ open: true });
    const homeOf = async (answer: Awaited<ReturnType<typeof signUp>>) => {
      const headers = { ...tunnel, authorization: `Bearer ${answer.json<{ token: string }>().token}` };
      return { headers, home: (await app.inject({ url: '/api/me', headers })).json<AccountHome>() };
    };
    // A table's link leads to a seat at it, an old code in it or not.
    expect((await homeOf(await signUp({ username: 'Bora', game: 'numans-game' }))).home).toMatchObject({ open: true, parties: [{ id: partyId }], openTables: [] });
    expect((await signUp({ username: 'Cem', game: 'numans-game', code: 'eski' })).statusCode).toBe(200);
    expect((await signUp({ game: 'yok-boyle' })).json()).toMatchObject({ code: 'no-party' });
    // From the front page the player picks a table.
    const { headers, home } = await homeOf(await signUp({}));
    expect(home).toMatchObject({ parties: [], openTables: [{ slug: 'numans-game', name: "Numan's Game" }] });
    expect((await app.inject({ method: 'POST', url: '/api/parties/join', headers, payload: { game: 'numans-game' } })).json()).toEqual({ partyId });
    expect((await signUp({ username: 'Beşinci', game: 'numans-game' })).json()).toMatchObject({ code: 'party-full' });
  });

  it('keeps the first account, and the earlier save with it, for the host computer', async () => {
    const { app } = await start(':memory:', { openTables: true });
    for (const payload of [body, { ...body, game: 'eski-masa' }]) {
      expect((await app.inject({ ...register, headers: tunnel, payload })).json()).toMatchObject({ code: 'signup-closed' });
    }
    expect((await app.inject({ url: '/api/auth/signup', headers: tunnel })).json()).toEqual({ open: false });
  });

  it('makes no account for a table that is full', async () => {
    const { app, signUp } = await numansGame();
    for (const username of ['Bora', 'Cem', 'Derya']) expect((await signUp({ username, game: 'numans-game', code: '1234' })).statusCode).toBe(200);
    expect((await signUp({ game: 'numans-game', code: '1234' })).json()).toMatchObject({ code: 'party-full' });
    expect((await app.inject({ method: 'POST', url: '/api/auth/login', payload: body })).statusCode).toBe(401);
  });

  it('keeps addresses apart, and lets only the founder change them', async () => {
    const { app, ada, partyId } = await numansGame();
    const bora = await newPlayer(app, 'Bora');
    const boras = await newParty(bora, "Numan's Game");
    expect((await bora.call<AccountHome>('GET', '/api/me')).parties[0]!.slug).toBe('numans-game-2');
    await expect(bora.call('POST', `/api/parties/${boras}/invite`, { slug: 'numans-game', signupCode: '1234' })).rejects.toThrow('slug-taken');
    await expect(bora.call('POST', `/api/parties/${boras}/invite`, { slug: '../admin', signupCode: '1234' })).rejects.toThrow('invalid');
    await joinParty(ada, bora, partyId);
    await expect(bora.call('POST', `/api/parties/${partyId}/invite`, { slug: 'boranin', signupCode: '1234' })).rejects.toThrow('not-founder');
  });

  it('stops guessing at a signup code', async () => {
    const { signUp } = await numansGame();
    for (let guess = 0; guess < 20; guess += 1) await signUp({ game: 'numans-game', code: String(guess).padStart(4, '0') });
    expect((await signUp({ game: 'numans-game', code: '1234' })).json()).toMatchObject({ code: 'too-many-attempts' });
  });

  it('stops guessing at a password', async () => {
    const { app } = await start(':memory:');
    await newPlayer(app, 'Ada');
    const login = (password: string) => app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'ada', password } });
    const tries = await Promise.all(Array.from({ length: 14 }, (_, n) => login(`deneme-${n}`)));
    expect(tries.filter((answer) => answer.statusCode === 401)).toHaveLength(10);
    expect((await login('Ada-parolası')).statusCode).toBe(429);
  });
});

describe('a party save', () => {
  it('writes one move at a time, in order, and tries again when the database fails', async () => {
    const written: string[][] = [];
    let broken = true;
    const db: Database = {
      query: async () => [],
      close: async () => {},
      async batch(statements: readonly Statement[]) {
        if (broken) {
          broken = false;
          throw new Error('connection lost');
        }
        written.push(statements.map((statement) => statement.sql));
      },
    };
    const errors: unknown[] = [];
    const save = await loadParty(db, 'p', (error) => errors.push(error));
    save.write('1');
    save.write('2');
    await Promise.resolve();
    await Promise.resolve();
    save.write('3');
    await save.flush();
    expect(errors).toHaveLength(1);
    expect(written).toEqual([['1', '2', '3']]);
    save.write('4');
    await save.flush();
    expect(written.at(-1)).toEqual(['4']);
  });
});
