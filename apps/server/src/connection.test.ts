import { seededRng } from '@dnd/rules-engine';
import { LEFT_TABLE, type User } from '@dnd/shared';
import type { WebSocket } from 'ws';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventLog } from './event-log.ts';
import { Game } from './game.ts';
import { Hub } from './hub.ts';
import { unsavedParty } from './party-save.ts';
import { SAMPLE_BUILDS } from './sample-party.ts';
import { Seat, ada, bora, quiet } from './seats.ts';
import { GameStore } from './store.ts';

/**
 * A phone that sleeps takes its connection with it, without a word. The table
 * keeps that player's place for a while, and finds out by asking which of its
 * connections are still there.
 */

function seated(holdSeatMs?: number) {
  const save = unsavedParty();
  const game = new Game({ log: new EventLog(save), rng: seededRng(5), store: new GameStore(save) });
  let finish: () => void = () => {};
  // A GM turn that lasts until the test ends it.
  const gm = () => new Promise<never>((resolve) => (finish = () => resolve({ narration: 'Bitti.', suggestions: [], durationMs: 0, costUsd: 0 } as never)));
  const hub = new Hub(game, { id: 'p1', name: 'Masa', members: [ada, bora] }, quiet, gm, undefined, holdSeatMs);
  const lira = game.createCharacter(SAMPLE_BUILDS.lira, ada.id).id;
  const maren = game.createCharacter(SAMPLE_BUILDS.maren, bora.id).id;
  const seats = { ada: new Seat(), bora: new Seat() };
  const sit = (user: User, characterId?: string): Seat => {
    const seat = new Seat();
    hub.connect(seat as unknown as WebSocket, user, characterId);
    return seat;
  };
  hub.connect(seats.ada as unknown as WebSocket, ada, lira);
  hub.connect(seats.bora as unknown as WebSocket, bora, maren);
  return { game, hub, seats, sit, lira, maren, finish: () => finish() };
}

const members = (seat: Seat) => seat.last('table')!.table.members;

afterEach(() => vi.useRealTimers());

describe('a connection that asks whether the server still hears it', () => {
  it('is answered, alone, without a line in the log, and while the GM works too', async () => {
    const { game, seats, finish } = seated();
    const logged = game.log.recent(50).length;
    seats.ada.say({ type: 'ping' });
    expect(seats.ada.got.at(-1)).toEqual({ type: 'pong' });
    expect(seats.bora.last('pong')).toBeUndefined();
    expect(game.log.recent(50)).toHaveLength(logged);

    seats.bora.say({ type: 'action', text: 'Etrafa bakıyorum.' });
    expect(seats.bora.last('gm_status')).toMatchObject({ busy: true });
    seats.ada.say({ type: 'ping' });
    expect(seats.ada.got.at(-1)).toEqual({ type: 'pong' });
    finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});

describe('a player whose connection dropped', () => {
  it('keeps the place and the character: nobody stands in, and the table is told they are away', () => {
    const { seats, lira } = seated();
    seats.ada.drop();
    expect(members(seats.bora)).toEqual([{ username: 'ada', online: true, away: true }, { username: 'bora', online: true }]);
    seats.bora.say({ type: 'claim', characterId: lira });
    expect(seats.bora.last('error')).toMatchObject({ code: 'not-your-character' });
    expect(seats.bora.last('party')!.claims).toMatchObject({ [lira]: 'ada' });
  });

  it('is back in that place with the next connection, with the character played from it', () => {
    const { game, seats, sit, lira } = seated();
    // Ada plays a character that is nobody's, not her own.
    const spare = game.createCharacter(SAMPLE_BUILDS.doran, null).id;
    seats.ada.say({ type: 'claim', characterId: spare });
    expect(seats.ada.last('party')).toMatchObject({ characterId: spare });
    seats.ada.drop();
    const again = sit(ada);
    expect(again.last('welcome')).toMatchObject({ characterId: spare, claims: { [spare]: 'ada' } });
    expect(members(seats.bora)).toEqual([{ username: 'ada', online: true }, { username: 'bora', online: true }]);
    // The browser that names a character gets that one.
    again.drop();
    expect(sit(ada, lira).last('welcome')).toMatchObject({ characterId: lira });
  });

  it('gives the place up when the time is over: then a friend may stand in', async () => {
    const { seats, lira } = seated(20);
    seats.ada.drop();
    expect(members(seats.bora)[0]).toEqual({ username: 'ada', online: true, away: true });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(members(seats.bora)[0]).toEqual({ username: 'ada', online: false });
    seats.bora.say({ type: 'claim', characterId: lira });
    expect(seats.bora.last('party')).toMatchObject({ characterId: lira, claims: { [lira]: 'bora' } });
  });

  it('keeps no place for one who says they leave, or for a second tab that closes', () => {
    const { seats, sit, lira } = seated();
    const tab = sit(ada, lira);
    tab.drop();
    expect(members(seats.bora)).toEqual([{ username: 'ada', online: true }, { username: 'bora', online: true }]);
    seats.ada.emit('close', 1000, Buffer.from(LEFT_TABLE));
    expect(members(seats.bora)[0]).toEqual({ username: 'ada', online: false });
    seats.bora.say({ type: 'claim', characterId: lira });
    expect(seats.bora.last('party')).toMatchObject({ characterId: lira });
  });
});

describe('a connection that died without a word', () => {
  it('is found by asking every one of them now and then: one that did not answer is closed, and its player keeps the place', () => {
    vi.useFakeTimers();
    const { seats } = seated();
    seats.ada.answers = false;
    vi.advanceTimersByTime(30_000);
    expect([seats.ada.pings, seats.bora.pings]).toEqual([1, 1]);
    expect(seats.ada.readyState).toBe(1);
    vi.advanceTimersByTime(30_000);
    expect(seats.ada.readyState).toBe(3);
    expect(seats.bora.readyState).toBe(1);
    expect(seats.bora.pings).toBe(2);
    expect(members(seats.bora)[0]).toEqual({ username: 'ada', online: true, away: true });
  });

  it('is asked at once when its player arrives on a new one, and makes way; a tab that answers stays', () => {
    vi.useFakeTimers();
    const { seats, sit, lira } = seated();
    seats.ada.answers = false;
    const phone = sit(ada, lira);
    expect(seats.ada.pings).toBe(1);
    expect(phone.last('welcome')).toMatchObject({ characterId: lira });
    vi.advanceTimersByTime(5_000);
    expect(seats.ada.readyState).toBe(3);
    expect(phone.readyState).toBe(1);
    expect(members(seats.bora)[0]).toEqual({ username: 'ada', online: true });

    const tab = sit(ada, lira);
    expect(phone.pings).toBe(1);
    vi.advanceTimersByTime(5_000);
    expect([phone.readyState, tab.readyState]).toEqual([1, 1]);
  });
});
