import { seededRng } from '@dnd/rules-engine';
import { DEFAULT_TABLE_SETTINGS, type TableSettings } from '@dnd/shared';
import type { WebSocket } from 'ws';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { config } from './config.ts';
import { EventLog } from './event-log.ts';
import { Game, SETTINGS_KEY } from './game.ts';
import type { runGmTurn } from './gm/gm.ts';
import { toolLoop, type ModelReply } from './gm/backends/loop.ts';
import { Hub } from './hub.ts';
import { PartySave, unsavedParty } from './party-save.ts';
import { SAMPLE_BUILDS } from './sample-party.ts';
import { Seat, ada, bora, quiet } from './seats.ts';
import { GameStore } from './store.ts';

/** What a table may set for the AI in the Game Master's seat: how long a turn lasts, who stops it, and what a day costs. */

type GmTurn = typeof runGmTurn;
const settled = () => new Promise((resolve) => setImmediate(resolve));
const told = (costUsd = 0, modelCalls = 1) => ({ narration: 'The door opens.', suggestions: [], durationMs: 0, costUsd, modelCalls }) as never;

function table(settings: Partial<TableSettings>, gmTurn: GmTurn, save = unsavedParty()) {
  const store = new GameStore(save);
  store.set(SETTINGS_KEY, { ...DEFAULT_TABLE_SETTINGS, ...settings });
  const game = new Game({ log: new EventLog(save), rng: seededRng(5), store, language: 'en' });
  const hub = new Hub(game, { id: 'p1', name: 'Masa', members: [ada, bora] }, quiet, gmTurn);
  const lira = game.createCharacter(SAMPLE_BUILDS.lira, bora.id).id;
  const sit = (user: typeof ada, characterId?: string): Seat => {
    const seat = new Seat();
    hub.connect(seat as unknown as WebSocket, user, characterId);
    return seat;
  };
  const seats = { ada: sit(ada), bora: sit(bora, lira) };
  return { game, seats };
}

/** A turn that waits until it is told to end, or for good. */
function slow() {
  const turns: { end: (result: never) => void; fail: (error: Error) => void; delta: (text: string) => void; signal: AbortSignal; trace: Parameters<GmTurn>[3] }[] = [];
  const gmTurn: GmTurn = (_game, onDelta, _settings, trace, signal) => new Promise((end, fail) => turns.push({ end, fail, delta: onDelta!, signal: signal!, trace }));
  return { turns, gmTurn };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('the time limit of a GM turn', () => {
  it('stops a turn that lasts longer, says so, and lets the players go on', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { turns, gmTurn } = slow();
    const { game, seats } = table({ gmTurnLimit: 60 }, gmTurn);
    seats.bora.say({ type: 'action', text: 'I open the door.' });
    vi.advanceTimersByTime(59_000);
    expect(turns[0]!.signal.aborted).toBe(false);
    vi.advanceTimersByTime(1_000);
    await settled();
    expect(turns[0]!.signal.aborted).toBe(true);
    expect(seats.ada.last('gm_status')).toMatchObject({ busy: false });
    expect(seats.ada.last('error')).toMatchObject({ code: 'gm-stopped', message: expect.stringContaining('60 seconds') });
    // What comes after the stop is not shown, and the end of the turn is not told.
    const before = seats.ada.got.length;
    turns[0]!.delta('Too late.');
    turns[0]!.end(told());
    await settled();
    expect(seats.ada.got).toHaveLength(before);
    expect(game.log.latest(1000).some((event) => event.type === 'narration')).toBe(false);
    seats.bora.say({ type: 'action', text: 'Once more.' });
    expect(turns).toHaveLength(2);
  });

  it('leaves a turn alone without the limit, which is how a table starts', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { turns, gmTurn } = slow();
    const { seats } = table({}, gmTurn);
    seats.bora.say({ type: 'action', text: 'I open the door.' });
    vi.advanceTimersByTime(3_600_000);
    await settled();
    expect(turns[0]!.signal.aborted).toBe(false);
    turns[0]!.end(told());
    await settled();
    expect(seats.ada.last('event')).toMatchObject({ event: { type: 'narration' } });
  });

  it('does not stop the next turn with the clock of the last one', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { turns, gmTurn } = slow();
    const { seats } = table({ gmTurnLimit: 60 }, gmTurn);
    seats.bora.say({ type: 'action', text: 'One.' });
    vi.advanceTimersByTime(50_000);
    turns[0]!.end(told());
    await settled();
    seats.bora.say({ type: 'action', text: 'Two.' });
    vi.advanceTimersByTime(50_000);
    await settled();
    expect(turns[1]!.signal.aborted).toBe(false);
  });
});

/** A turn that asks Lira's player for two checks at once, as an AI does that calls both tools in one step. */
function rolling() {
  const results: string[] = [];
  const gmTurn: GmTurn = async (game) => {
    const check = (skill: 'stealth' | 'perception') => game.askAbilityCheck({ characterId: 'lira', skill, dc: 10, reason: skill }).then(() => results.push(skill), (error: Error) => results.push(error.message));
    await Promise.all([check('stealth'), check('perception')]);
    return told();
  };
  return { results, gmTurn };
}

describe('a GM turn that waits for a player to roll', () => {
  it('does not run out of time meanwhile', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { results, gmTurn } = rolling();
    const { game, seats } = table({ gmTurnLimit: 60, rollTimeoutSeconds: 120 }, gmTurn);
    seats.bora.say({ type: 'action', text: 'I sneak in.' });
    await settled();
    expect(game.rollRequest()).not.toBeNull();
    vi.advanceTimersByTime(90_000);
    await settled();
    expect(seats.ada.last('error')).toBeUndefined();
    for (let i = 0; i < 2; i++) {
      seats.bora.say({ type: 'answer_roll', characterId: 'lira', accept: true });
      await settled();
    }
    expect(results).toEqual(['stealth', 'perception']);
    expect(seats.ada.last('gm_status')).toMatchObject({ busy: false });
  });

  it('asks for no roll any more once it is stopped', async () => {
    const { results, gmTurn } = rolling();
    const { game, seats } = table({ gmCancel: true }, gmTurn);
    seats.bora.say({ type: 'action', text: 'I sneak in.' });
    await settled();
    seats.bora.say({ type: 'gm_stop' });
    await settled();
    expect(game.rollRequest()).toBeNull();
    expect(results).toHaveLength(2);
    expect(game.log.latest(1000).some((event) => event.type === 'ability_check')).toBe(false);
    // The next turn may ask again.
    seats.bora.say({ type: 'action', text: 'Once more.' });
    await settled();
    expect(game.rollRequest()).not.toBeNull();
  });
});

describe('stopping a GM turn by hand', () => {
  it('is refused where the table does not allow it', async () => {
    const { turns, gmTurn } = slow();
    const { seats } = table({}, gmTurn);
    seats.bora.say({ type: 'action', text: 'I open the door.' });
    seats.bora.say({ type: 'gm_stop' });
    expect(seats.bora.last('error')).toMatchObject({ code: 'rule' });
    expect(turns[0]!.signal.aborted).toBe(false);
  });

  it('ends the turn and tells everyone who did it', async () => {
    const { turns, gmTurn } = slow();
    const { seats } = table({ gmCancel: true }, gmTurn);
    seats.bora.say({ type: 'action', text: 'I open the door.' });
    seats.bora.say({ type: 'gm_stop' });
    // The provider notices it a little later: nobody is told of a failure.
    turns[0]!.fail(new Error('aborted'));
    await settled();
    expect(seats.ada.got.filter((message) => message.type === 'error')).toEqual([expect.objectContaining({ code: 'gm-stopped', message: expect.stringContaining('bora') })]);
    expect(seats.ada.last('gm_status')).toMatchObject({ busy: false });
  });

  it('does nothing when no turn runs', () => {
    const { seats } = table({ gmCancel: true }, slow().gmTurn);
    seats.bora.say({ type: 'gm_stop' });
    expect(seats.bora.last('error')).toBeUndefined();
  });
});

describe('the limits of a day', () => {
  it('takes no action once the turns are used up, and keeps what was said out of the log', async () => {
    const { game, seats } = table({ gmTurnsPerDay: 50 }, async () => told());
    for (let turn = 0; turn < 49; turn += 1) game.countGmTurn(0);
    seats.bora.say({ type: 'action', text: 'The last one.' });
    await settled();
    expect(game.gmUse.turns).toBe(50);
    expect(seats.bora.last('error')).toBeUndefined();
    seats.bora.say({ type: 'action', text: 'One too many.' });
    await settled();
    expect(seats.bora.last('error')).toMatchObject({ code: 'gm-limit', message: expect.stringContaining('50') });
    expect(JSON.stringify(game.log.latest(1000))).not.toContain('One too many.');
  });

  it('adds up what the turns cost, and stops at the spending limit', async () => {
    const { game, seats } = table({ gmSpendLimit: 1 }, async () => told(0.6));
    for (const text of ['One.', 'Two.', 'Three.']) {
      seats.bora.say({ type: 'action', text });
      await settled();
    }
    expect(game.gmUse).toMatchObject({ turns: 2, usd: 1.2 });
    expect(seats.bora.last('error')).toMatchObject({ code: 'gm-limit' });
  });

  it('counts what a stopped turn has cost so far', async () => {
    const { turns, gmTurn } = slow();
    const { game, seats } = table({ gmCancel: true }, gmTurn);
    seats.bora.say({ type: 'action', text: 'I open the door.' });
    turns[0]!.trace!.usage({ inputTokens: 1_000_000, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 });
    seats.bora.say({ type: 'gm_stop' });
    await settled();
    expect(game.gmUse.turns).toBe(1);
    if (config.gm.provider !== 'local') expect(game.gmUse.usd).toBeGreaterThan(0);
  });

  it('does not count a turn that asked no model', async () => {
    const { game, seats } = table({ gmTurnsPerDay: 50 }, async () => told(0, 0));
    seats.bora.say({ type: 'action', text: 'Next round.' });
    await settled();
    expect(game.gmUse.turns).toBe(0);
  });

  it('survives a restart of the server, and begins anew the next day', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 5, 23, 50));
    const db = { query: async () => [], batch: async () => {}, close: async () => {} };
    const open = (state: Record<string, unknown>) => new PartySave(db as never, 'p1', { characters: [], state, events: [], adventure: null });
    const first = open({});
    const written = vi.spyOn(first, 'write');
    table({}, async () => told(), first).game.countGmTurn(0.25);
    const [, , value] = written.mock.calls.map(([, params]) => params!).find((params) => params[1] === 'gm-use')!;
    const save = open({ 'gm-use': JSON.parse(String(value)) });
    const again = new Game({ log: new EventLog(save), rng: seededRng(5), store: new GameStore(save), language: 'en' });
    expect(again.gmUse).toEqual({ day: '2027-01-05', turns: 1, usd: 0.25 });
    vi.setSystemTime(new Date(2027, 0, 6, 0, 10));
    expect(again.gmUse).toEqual({ day: '2027-01-06', turns: 0, usd: 0 });
  });
});

describe('the conversation with a provider', () => {
  it('asks no more and runs no tool once it is stopped', async () => {
    const { game } = table({}, async () => told());
    const halt = new AbortController();
    let asked = 0;
    const backend = toolLoop(() => async (): Promise<ModelReply> => {
      asked += 1;
      halt.abort(new Error('enough'));
      return { text: '', calls: [{ id: '1', name: 'roll_dice', args: { notation: '1d20' } }], usage: { inputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 1 } };
    });
    const before = game.log.latest(1000).length;
    await expect(backend({ game, system: '', prompt: [], settings: config.gm, onText: () => {}, signal: halt.signal } as never)).rejects.toThrow('enough');
    expect(asked).toBe(1);
    expect(game.log.latest(1000)).toHaveLength(before);
  });
});
