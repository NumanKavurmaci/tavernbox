import type { AddressInfo } from 'node:net';
import { MAX_LEVEL } from '@dnd/rules-engine';
import { PRACTICE_THEMES, type PracticeOptions, type PracticeSetup } from '@dnd/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.ts';
import { READY_HEROES, hero } from './heroes.ts';
import { mixed } from './rules/duo.ts';
import { PRACTICE_ID, Practice } from './practice.ts';
import { Seat, ada, move, quiet } from './seats.ts';
import { newParty, newPlayer } from './test-client.ts';

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

const setup = (changes: Partial<PracticeSetup> = {}): PracticeSetup => ({
  heroes: [{ ready: 'lira' }, { ready: 'lira-battle-master' }],
  level: 5,
  monsters: [{ monster: 'goblin-warrior', count: 2 }],
  theme: 'grass',
  light: 'bright',
  ...changes,
});

const alone = (): Practice => new Practice({ logger: quiet, language: 'tr', charactersOf: async () => [] });

async function start() {
  const gmTurn = vi.fn();
  const app = await buildApp({ database: ':memory:', webOrigins: [], logger: false, gmTurn, language: 'tr' });
  await app.listen({ host: '127.0.0.1', port: 0 });
  close = () => app.close();
  return { app, gmTurn, url: `ws://127.0.0.1:${(app.server.address() as AddressInfo).port}/ws` };
}

/** Answers every roll and plays the party's turns until the fight is over. */
function playOut(seat: Seat): void {
  for (let steps = 0; steps < 800; steps += 1) {
    const roll = seat.last('roll_request')?.request;
    if (roll) {
      seat.say({ type: 'answer_roll', characterId: roll.characterId, accept: true });
      continue;
    }
    const combat = seat.last('combat')?.combat;
    if (!combat) return;
    const before = seat.got.length;
    seat.say({ type: 'command', command: move({ combatView: () => combat } as Parameters<typeof move>[0]) } as Parameters<Seat['say']>[0]);
    if (seat.got.slice(before).some((message) => message.type === 'error')) seat.say({ type: 'command', command: { type: 'end_turn', actorId: combat.currentId } });
  }
  throw new Error('The fight did not end');
}

describe('practice fight', () => {
  it('begins when its player sits down, asks them for Initiative and is played to its end without a Game Master', async () => {
    const practice = alone();
    await practice.prepare(ada, setup());
    const seat = new Seat();
    practice.seat(seat as never, ada);
    expect(seat.last('welcome')).toMatchObject({ combat: null, gmBusy: false, party: [{ build: { name: 'Lira', level: 5 } }, { build: { name: 'Lira 2', level: 5 } }] });
    expect(seat.last('roll_request')?.request).toMatchObject({ roll: 'initiative' });
    playOut(seat);
    const ends = seat.got.flatMap((message) => (message.type === 'event' && message.event.type === 'combat' ? message.event.events.filter(({ type }) => type === 'combat_end') : []));
    expect(ends).toHaveLength(1);
    expect(seat.got.some((message) => message.type === 'gm_status' || (message.type === 'event' && message.event.type === 'narration'))).toBe(false);
  });

  it('lists a character of several classes with each of them', async () => {
    const character = mixed([['fighter', 5], ['wizard', 3]]);
    const practice = new Practice({ logger: quiet, language: 'tr', charactersOf: async () => [{ uid: 'c1', character }] as never });
    expect((await practice.options(ada)).characters).toEqual([expect.objectContaining({ level: 8, classLine: 'Fighter 5 / Wizard 3' })]);
  });

  it('refuses what only a Game Master could answer', async () => {
    const practice = alone();
    await practice.prepare(ada, setup());
    const seat = new Seat();
    practice.seat(seat as never, ada);
    seat.say({ type: 'action', text: 'Kapıyı açıyorum' });
    expect(seat.last('error')).toMatchObject({ code: 'rule', message: expect.stringContaining('Game Master yok') });
    seat.say({ type: 'gm_seat', to: { username: 'ada' } });
    expect(seat.got.filter((message) => message.type === 'error')).toHaveLength(2);
  });

  it('sends the connection of the earlier fight away when another one is drawn up', async () => {
    const practice = alone();
    await practice.prepare(ada, setup());
    const seat = new Seat();
    practice.seat(seat as never, ada);
    await practice.prepare(ada, setup());
    expect(seat.readyState).toBe(3);
    expect((await practice.options(ada)).running).toBe(false);
  });

  it('has a map for every kind of ground, in the light that was asked for', async () => {
    const practice = alone();
    for (const theme of PRACTICE_THEMES) {
      await practice.prepare(ada, setup({ theme, light: 'dark' }));
      const seat = new Seat();
      practice.seat(seat as never, ada);
      for (let roll; (roll = seat.last('roll_request')?.request) && !seat.last('combat')?.combat; ) seat.say({ type: 'answer_roll', characterId: roll.characterId, accept: true });
      expect(seat.last('combat')?.combat, theme).toMatchObject({ board: { theme }, light: 'dark' });
    }
  });

  it('has every ready hero at the lowest and the highest level', () => {
    for (const id of READY_HEROES) expect([hero(id, 1).build.level, hero(id, MAX_LEVEL).build.level], id).toEqual([1, MAX_LEVEL]);
  });

  it('takes a copy of the player\'s own character and leaves the character itself alone', async () => {
    const { app, gmTurn, url } = await start();
    const player = await newPlayer(app, 'Ada');
    const partyId = await newParty(player);
    const table = await player.sit(url, partyId);
    table.send({ type: 'create_character', build: hero('maren').build });
    await table.until('party');
    const { characters, heroes, monsters } = await player.call<PracticeOptions>('GET', '/api/practice');
    expect(characters).toMatchObject([{ name: 'Maren', level: 1, dead: false }]);
    expect(heroes).toContainEqual({ id: 'lira-battle-master', className: 'Fighter', subclassName: 'Battle Master' });
    expect(monsters.length).toBeGreaterThan(300);
    const before = await player.call<{ characters: unknown[] }>('GET', '/api/me');

    await player.call('POST', '/api/practice', setup({ heroes: [{ character: characters[0]!.id }], monsters: [{ monster: 'ogre', count: 3 }] }));
    const seat = await player.sit(url, PRACTICE_ID);
    expect(seat.welcome).toMatchObject({ party: [{ build: { name: 'Maren' } }], owners: { 'hero-1': 'Ada' } });
    expect((await player.call<{ characters: unknown[] }>('GET', '/api/me')).characters).toEqual(before.characters);
    expect(gmTurn).not.toHaveBeenCalled();
  });

  it('lets nobody in without an account, and nobody bring another player\'s character', async () => {
    const { app, url } = await start();
    expect((await app.inject({ method: 'GET', url: '/api/practice' })).statusCode).toBe(401);
    const [one, two] = [await newPlayer(app, 'Ada'), await newPlayer(app, 'Bora')];
    const partyId = await newParty(one);
    const table = await one.sit(url, partyId);
    table.send({ type: 'create_character', build: hero('maren').build });
    await table.until('party');
    const { characters } = await one.call<PracticeOptions>('GET', '/api/practice');
    await expect(two.call('POST', '/api/practice', setup({ heroes: [{ character: characters[0]!.id }] }))).rejects.toThrow('no-character');
    await expect(one.call('POST', '/api/practice', setup({ monsters: [{ monster: 'yok-boyle-biri', count: 1 }] }))).rejects.toThrow('invalid');
    await expect(one.call('POST', '/api/practice', setup({ monsters: [{ monster: 'ogre', count: 13 }] }))).rejects.toThrow('invalid');
  });
});
