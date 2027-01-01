import { seededRng } from '@dnd/rules-engine';
import { DEFAULT_TABLE_SETTINGS, type TableSettings, type User } from '@dnd/shared';
import type { WebSocket } from 'ws';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { config } from './config.ts';
import { EventLog } from './event-log.ts';
import { Game, SETTINGS_KEY } from './game.ts';
import { buildTurnPrompt } from './gm/prompt.ts';
import { Hub } from './hub.ts';
import { unsavedParty } from './party-save.ts';
import { SAMPLE_BUILDS } from './sample-party.ts';
import { Seat, ada, bora, quiet } from './seats.ts';
import { GameStore } from './store.ts';

/** The table rule `gatherActions`: the party speaks first, and the GM answers everyone at once. */

const cem: User = { id: 'u-cem', username: 'cem' };
const settled = () => new Promise((resolve) => setImmediate(resolve));

/** Ada, Bora and Cem play Maren, Lira and Tavi; the AI is the GM, and its turns are counted. */
function table(settings: Partial<TableSettings> = { gatherActions: 120 }) {
  const save = unsavedParty();
  const store = new GameStore(save);
  store.set(SETTINGS_KEY, { ...DEFAULT_TABLE_SETTINGS, ...settings });
  const game = new Game({ log: new EventLog(save), rng: seededRng(5), store, language: 'en' });
  const answered: string[][] = [];
  const said = () => game.log.latest(1000).filter((event) => event.type === 'player_action').map(({ text }) => text);
  const hub = new Hub(
    game,
    { id: 'p1', name: 'Masa', members: [ada, bora, cem] },
    quiet,
    async () => {
      answered.push(said());
      return { narration: 'So it goes.', suggestions: [], durationMs: 0, costUsd: 0, modelCalls: 1 } as never;
    },
    60_000,
    0,
  );
  const ids = { maren: game.createCharacter(SAMPLE_BUILDS.maren, ada.id).id, lira: game.createCharacter(SAMPLE_BUILDS.lira, bora.id).id, tavi: game.createCharacter(SAMPLE_BUILDS.tavi, cem.id).id };
  const sit = (user: User, characterId?: string): Seat => {
    const seat = new Seat();
    hub.connect(seat as unknown as WebSocket, user, characterId);
    return seat;
  };
  const seats = { ada: sit(ada, ids.maren), bora: sit(bora, ids.lira), cem: sit(cem, ids.tavi) };
  return { game, seats, sit, ids, said, answered };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('collecting the actions of a party', () => {
  it('waits for everyone, shows what was said, and has them answered in one turn', async () => {
    const { seats, ids, said, answered } = table();
    seats.ada.say({ type: 'action', text: 'I listen at the door.' });
    seats.bora.say({ type: 'action', text: 'I lift the bar.' });
    await settled();
    expect(answered).toHaveLength(0);
    expect(said()).toEqual([]);
    expect(seats.cem.last('round')!.round).toMatchObject({ said: [{ characterId: ids.maren, text: 'I listen at the door.' }, { characterId: ids.lira, text: 'I lift the bar.' }], total: 3, mine: null });
    expect(seats.bora.last('round')!.round).toMatchObject({ mine: 'I lift the bar.' });
    seats.cem.say({ type: 'action', text: 'I hold the lamp.' });
    await settled();
    expect(answered).toEqual([['I listen at the door.', 'I lift the bar.', 'I hold the lamp.']]);
    expect(seats.cem.last('round')!.round).toBeNull();
  });

  it('answers each of them at once without the rule, which is how a table starts', async () => {
    const { seats, answered } = table({});
    seats.ada.say({ type: 'action', text: 'I listen at the door.' });
    await settled();
    expect(answered).toHaveLength(1);
    expect(seats.ada.last('round')).toBeUndefined();
  });

  it('does not wait at a table with one player', async () => {
    const { seats, answered } = table();
    seats.bora.leave();
    seats.cem.leave();
    seats.ada.say({ type: 'action', text: 'Alone I go.' });
    await settled();
    expect(answered).toHaveLength(1);
  });

  it('goes on when the time is up', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { seats, answered } = table({ gatherActions: 60 });
    seats.ada.say({ type: 'action', text: 'I listen at the door.' });
    vi.advanceTimersByTime(59_000);
    await settled();
    expect(answered).toHaveLength(0);
    vi.advanceTimersByTime(1_000);
    await settled();
    expect(answered).toEqual([['I listen at the door.']]);
  });

  it('goes on when somebody who has spoken asks for it, and not for one who has not', async () => {
    const { seats, answered } = table();
    seats.ada.say({ type: 'action', text: 'I listen at the door.' });
    seats.cem.say({ type: 'round', do: 'proceed' });
    await settled();
    expect(answered).toHaveLength(0);
    seats.ada.say({ type: 'round', do: 'proceed' });
    await settled();
    expect(answered).toHaveLength(1);
  });

  it('gives the words back to be changed, and refuses a second action before that', async () => {
    const { seats, answered } = table();
    seats.ada.say({ type: 'action', text: 'I listen at the door.' });
    seats.ada.say({ type: 'action', text: 'I kick it in.' });
    expect(seats.ada.last('error')).toMatchObject({ code: 'rule' });
    seats.ada.say({ type: 'round', do: 'retract' });
    expect(seats.bora.last('round')!.round).toBeNull();
    seats.ada.say({ type: 'action', text: 'I kick it in.' });
    seats.bora.say({ type: 'action', text: 'I wait.' });
    seats.cem.say({ type: 'action', text: 'I wait too.' });
    await settled();
    expect(answered).toEqual([['I kick it in.', 'I wait.', 'I wait too.']]);
  });

  it('casts a spell at once, and does not take it back', async () => {
    const { game, seats, ids, said } = table();
    seats.cem.say({ type: 'action', text: 'I cast Mage Armor on myself.', cast: { spell: 'mage-armor', targets: [ids.tavi] } });
    expect(seats.cem.last('error')).toBeUndefined();
    expect(game.character(ids.tavi).slotsUsed[0]).toBe(1);
    expect(seats.cem.last('round')!.round).toMatchObject({ mine: 'I cast Mage Armor on myself.', fixed: true });
    seats.cem.say({ type: 'round', do: 'retract' });
    seats.cem.say({ type: 'round', do: 'proceed' });
    await settled();
    // Logged once, with the spell.
    expect(said()).toEqual(['I cast Mage Armor on myself.']);
  });

  it('does not wait for a player who left', async () => {
    const { seats, answered } = table();
    seats.ada.say({ type: 'action', text: 'I listen at the door.' });
    seats.bora.say({ type: 'action', text: 'I lift the bar.' });
    seats.cem.leave();
    await settled();
    expect(answered).toHaveLength(1);
  });

  it('does not wait for a player who plays nobody any more', async () => {
    const { seats, answered } = table();
    seats.ada.say({ type: 'action', text: 'I listen at the door.' });
    seats.bora.say({ type: 'action', text: 'I lift the bar.' });
    seats.cem.say({ type: 'claim', characterId: null });
    await settled();
    expect(answered).toHaveLength(1);
  });

  it('hands over what was said when the rule is switched off meanwhile', async () => {
    const { game, seats, answered } = table();
    seats.ada.say({ type: 'action', text: 'I listen at the door.' });
    game.changeSettings({ ...DEFAULT_TABLE_SETTINGS });
    await settled();
    expect(answered).toHaveLength(1);
  });

  it('shows a player who comes back what the others have said', () => {
    const { seats, sit, ids } = table();
    seats.ada.say({ type: 'action', text: 'I listen at the door.' });
    seats.bora.drop();
    expect(sit(bora, ids.lira).last('round')!.round).toMatchObject({ said: [{ characterId: ids.maren }], mine: null });
  });

  describe('with a model on this computer', () => {
    const { provider } = config.gm;
    beforeEach(() => void Object.assign(config.gm, { provider: 'local' }));
    afterEach(() => void Object.assign(config.gm, { provider }));
    const spoken = ({ seats }: ReturnType<typeof table>): void => {
      seats.ada.say({ type: 'action', text: 'I listen at the door.' });
      seats.bora.say({ type: 'action', text: 'I lift the bar.' });
      seats.cem.say({ type: 'action', text: 'I hold the lamp.' });
    };

    it('has each line answered in a turn of its own, in the order they were said', async () => {
      const at = table();
      spoken(at);
      for (let turn = 0; turn < 4; turn += 1) await settled();
      expect(at.answered).toEqual([['I listen at the door.'], ['I listen at the door.', 'I lift the bar.'], ['I listen at the door.', 'I lift the bar.', 'I hold the lamp.']]);
      expect(at.seats.ada.last('gm_status')).toMatchObject({ busy: false });
    });

    it('keeps the lines no turn is left for', async () => {
      const at = table({ gatherActions: 120, gmTurnsPerDay: 50 });
      for (let turn = 0; turn < 49; turn += 1) at.game.countGmTurn(0);
      spoken(at);
      for (let turn = 0; turn < 4; turn += 1) await settled();
      expect(at.answered).toHaveLength(1);
      expect(at.said()).toEqual(['I listen at the door.', 'I lift the bar.', 'I hold the lamp.']);
    });

    it('tells a spell that was cast first, and then the others', async () => {
      const at = table();
      at.seats.ada.say({ type: 'action', text: 'I listen at the door.' });
      at.seats.cem.say({ type: 'action', text: 'I cast Mage Armor on myself.', cast: { spell: 'mage-armor', targets: [at.ids.tavi] } });
      at.seats.ada.say({ type: 'round', do: 'proceed' });
      for (let turn = 0; turn < 4; turn += 1) await settled();
      expect(at.answered).toEqual([['I cast Mage Armor on myself.'], ['I cast Mage Armor on myself.', 'I listen at the door.']]);
    });
  });

  it('asks the GM to resolve them together', () => {
    const { game, ids } = table();
    const say = (text: string, characterId: string) => game.log.append({ type: 'player_action', actor: 'x', characterId, text });
    say('Before.', ids.lira);
    game.log.append({ type: 'narration', text: 'So it goes.' });
    say('I listen.', ids.maren);
    expect(JSON.stringify(buildTurnPrompt(game.log.latest(1000), game))).toContain('Resolve the latest player action');
    say('I lift the bar.', ids.lira);
    expect(JSON.stringify(buildTurnPrompt(game.log.latest(1000), game))).toContain('the last 2 player actions all happen now');
  });
});
