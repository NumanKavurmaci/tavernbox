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
import type { Database } from './db.ts';
import { EVENTS_KEPT, EventLog } from './event-log.ts';
import { GM_SEAT_KEY, Game, SETTINGS_KEY } from './game.ts';
import { gmToolNames } from './gm/tools.ts';
import { Hub } from './hub.ts';
import { PartySave, unsavedParty } from './party-save.ts';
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
    // One that starts with a character's name is for its player alone.
    seats.ada.say({ type: 'gm_narrate', text: '', suggestions: ['Open the door', 'Lira: look for tracks'] });
    expect(seats.bora.last('suggestions')).toMatchObject({ actions: ['Look for tracks', 'Open the door'], own: 1 });
    expect(seats.cem.last('suggestions')).toEqual({ type: 'suggestions', actions: ['Open the door'] });
    expect(seats.ada.last('suggestions')).toMatchObject({ actions: ['Open the door', 'Lira: look for tracks'] });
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
    expect(gmToolNames(game)).toHaveLength(16);
    expect(seats.ada.last('gm_state')!.state.actions).toEqual([...gmToolNames(game).map((name) => name.replace('mcp__game__', '')), 'grant', 'secret_roll', 'take_items', 'stock_shop', 'story_item', 'npc_roll', 'area_damage', 'give_condition', 'end_rest', 'withdraw_roll']);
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
    // Read and put away: it does not come back.
    seats.ada.say({ type: 'gm_done', ids: [seats.ada.last('gm_inbox')!.inbox[0]!.id] });
    await settled();
    expect(seats.ada.last('gm_inbox')!.inbox).toEqual([]);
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
    // The GM takes no turn of the party's: the options that come are those of an enemy that is up.
    const up = behind.combatants.find((combatant) => combatant.id === behind.currentId)!;
    expect('options' in behind).toBe(up.side === 'enemy');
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

describe('a roll behind the screen', () => {
  it('tells the GM alone what came up', async () => {
    const { game, seats, act } = seated();
    const before = game.log.recent(50).length;
    const rolled = await act(seats.ada, 'secret_roll', { expression: '2d6+1' });
    expect(rolled).toMatchObject({ ok: true });
    expect(rolled.text).toMatch(/^2d6\+1: \d+ \(\d, \d\)$/);
    expect(game.log.recent(50)).toHaveLength(before);
    for (const seat of [seats.bora, seats.cem]) expect(seat.got.some((message) => message.type === 'gm_result')).toBe(false);
    expect(await act(seats.ada, 'secret_roll', { expression: '7' })).toMatchObject({ ok: false });
  });
});

describe('the Game Master\'s own notebook and the past', () => {
  it('keeps notes for the seat, shows them to no player, and hands them on with the seat', async () => {
    const { game, seats } = seated();
    const notes = [{ id: 1, kind: 'person' as const, title: 'Mirela the innkeeper', text: 'Knows who took the ledger. Lies about it.', later: true }];
    seats.ada.say({ type: 'gm_notes', notes });
    expect(game.gmNotes).toEqual(notes);
    seats.bora.say({ type: 'gm_notes', notes: [] });
    expect(seats.bora.last('error')).toMatchObject({ code: 'not-gm' });
    expect(game.gmNotes).toEqual(notes);
    for (const seat of [seats.bora, seats.cem]) expect(JSON.stringify(seat.got)).not.toContain('Mirela');
    seats.ada.say({ type: 'gm_seat', to: { username: 'bora' } });
    await settled();
    expect(seats.bora.last('gm_notes')!.notes).toEqual(notes);
  });

  it('finds what was said and rolled, and only for the GM', async () => {
    const { seats, act } = seated();
    seats.ada.say({ type: 'gm_narrate', text: 'A red lantern swings over the harbour gate.' });
    seats.bora.say({ type: 'action', text: 'I ask the guard about the lantern.' });
    await act(seats.ada, 'roll_dice', { expression: '1d6', reason: 'weather' });
    seats.ada.say({ type: 'gm_search', id: 1, text: 'LANTERN', kind: 'all' });
    await settled();
    const all = seats.ada.last('gm_found')!;
    expect(all.lines.map((line) => line.kind).sort()).toEqual(['players', 'story']);
    // Newest first.
    expect(all.lines[0]!.kind).toBe('players');
    seats.ada.say({ type: 'gm_search', id: 2, text: '', kind: 'dice' });
    await settled();
    expect(seats.ada.last('gm_found')!.lines.some((line) => line.text.includes('weather'))).toBe(true);
    seats.ada.say({ type: 'gm_search', id: 3, text: 'no such word anywhere', kind: 'all' });
    await settled();
    expect(seats.ada.last('gm_found')).toMatchObject({ id: 3, lines: [], more: false });
    seats.cem.say({ type: 'gm_search', id: 4, text: 'lantern', kind: 'all' });
    expect(seats.cem.last('error')).toMatchObject({ code: 'not-gm' });
    expect(seats.cem.last('gm_found')).toBeUndefined();
  });
});

describe('a picture on the table', () => {
  it('is shown to everyone by the GM alone, stays for who joins later, and goes when the GM takes it away', async () => {
    const { game, seats, sit } = seated();
    seats.bora.say({ type: 'gm_show', picture: { scene: 'lighthouse' } });
    expect(seats.bora.last('error')).toMatchObject({ code: 'not-gm' });
    expect(game.shown).toBeNull();
    seats.ada.say({ type: 'gm_show', picture: { scene: 'lighthouse', caption: 'The light is out.' } });
    for (const seat of [seats.ada, seats.bora, seats.cem]) expect(seat.last('shown')).toMatchObject({ picture: { scene: 'lighthouse', caption: 'The light is out.' } });
    expect(sit(cem).last('shown')).toMatchObject({ picture: { scene: 'lighthouse' } });
    // Only https, and one of the two.
    for (const picture of [{ url: 'http://example.com/a.jpg' }, { url: 'javascript:alert(1)' }, { scene: 'lighthouse', url: 'https://example.com/a.jpg' }, {}]) {
      seats.ada.say({ type: 'gm_show', picture } as never);
      expect(game.shown).toMatchObject({ scene: 'lighthouse' });
    }
    seats.ada.say({ type: 'gm_show', picture: { url: 'https://example.com/map.jpg' } });
    expect(game.shown).toEqual({ url: 'https://example.com/map.jpg' });
    seats.ada.say({ type: 'gm_show', picture: null });
    expect(game.shown).toBeNull();
    expect(seats.bora.last('shown')).toMatchObject({ picture: null });
  });
});

describe('what a play-test of two found', () => {
  it('pays the Experience Points the GM wrote for a fight nobody won, and none unasked', async () => {
    const { game, seats, act, lira } = seated();
    await act(seats.ada, 'start_combat', { monsters: [{ monster: 'goblin-warrior' }] }, true);
    expect(seats.ada.last('gm_state')!.state.fightXp).toBeGreaterThan(0);
    const before = game.character(lira).xp;
    expect(await act(seats.ada, 'end_combat', { outcome: 'no_winner', xp: 120 })).toMatchObject({ ok: true });
    expect(game.character(lira).xp).toBe(before + 60);
    await act(seats.ada, 'start_combat', { monsters: [{ monster: 'goblin-warrior' }] }, true);
    await act(seats.ada, 'end_combat', { outcome: 'no_winner' });
    expect(game.character(lira).xp).toBe(before + 60);
  });

  it('lets a failed save the GM asked for in a fight hurt, and ends a condition there', async () => {
    const { game, seats, act, lira } = seated();
    await act(seats.ada, 'start_combat', { monsters: [{ monster: 'goblin-warrior' }] }, true);
    const hp = () => game.combatView()!.combatants.find((c) => c.id === lira)!.hp;
    const before = hp()!;
    // DC 30: nobody makes it.
    const failed = await act(seats.ada, 'saving_throw', { character: lira, ability: 'dex', dc: 30, on_fail: { damage: '1d4', condition: 'blinded' }, reason: 'a net of chains' });

    expect(failed).toMatchObject({ ok: true });
    expect(hp()).toBeLessThan(before);
    const conditions = (): string[] => game.combatView()!.combatants.find((c) => c.id === lira)!.conditions;
    expect(conditions()).toContain('blinded');
    expect(await act(seats.ada, 'end_condition', { character: lira, condition: 'blinded', reason: 'wipes the eyes' })).toMatchObject({ ok: true });
    expect(conditions()).not.toContain('blinded');
  });
});

describe('what the GM can take back', () => {
  it('takes Experience Points back, gives a thing of the story, and takes back a roll that waits', async () => {
    const { game, seats, act, lira } = seated();
    await act(seats.ada, 'award_xp', { amount: 100, reason: 'a riddle' });
    const had = game.character(lira).xp;
    expect(await act(seats.ada, 'take_items', { character: lira, xp: 30 })).toMatchObject({ ok: true });
    expect(game.character(lira).xp).toBe(had - 30);
    expect(await act(seats.ada, 'story_item', { character: lira, name: 'The harbourmaster\'s letter', note: 'Sealed with green wax.' })).toMatchObject({ ok: true });
    expect(game.character(lira).inventory.find((item) => item.name === 'The harbourmaster\'s letter')).toMatchObject({ index: 'found-s1', count: 1, note: 'Sealed with green wax.' });
    // A check that waits for its player is taken back: no die is rolled and the game waits for nothing.
    const before = game.log.lastSeq;
    seats.ada.say({ type: 'gm_action', id: 950, name: 'ability_check', args: { character: lira, skill: 'perception', dc: 10, reason: 'a noise' } });
    await settled();
    expect(game.rollRequest()?.characterId).toBe(lira);
    seats.ada.say({ type: 'gm_action', id: 951, name: 'withdraw_roll', args: {} });
    await settled();
    expect(game.rollRequest()).toBeNull();
    expect(seats.ada.got.find((message) => message.type === 'gm_result' && message.id === 951)).toMatchObject({ ok: true });
    expect(seats.ada.got.find((message) => message.type === 'gm_result' && message.id === 950)).toMatchObject({ ok: false });
    expect(game.log.recent(20).some((event) => event.seq > before && event.type === 'ability_check')).toBe(false);
    // The game goes on: the next check is asked and made.
    expect(await act(seats.ada, 'ability_check', { character: lira, skill: 'perception', dc: 10, reason: 'a noise' })).toMatchObject({ ok: true });
  });

  it('keeps a note for one player\'s eyes for the two of them', () => {
    const { seats, game } = seated();
    seats.ada.say({ type: 'gm_note', to: 'bora', text: 'The seal is forged.' });
    expect(game.secretNotes).toEqual([{ to: 'bora', from: 'ada', text: 'The seal is forged.' }]);
    expect(game.gmState().sentNotes).toEqual([{ to: 'bora', text: 'The seal is forged.' }]);
  });
});

describe('a roll for the whole party', () => {
  it('asks every player for their own die, and the lowest or the highest stands for the group', async () => {
    const { game, seats, act, lira, maren } = seated();
    const living = game.party.filter((character) => !character.dead).length;
    const before = game.log.lastSeq;
    const each = await act(seats.ada, 'group_roll', { kind: 'check', skill: 'stealth', dc: 12, reason: 'past the guards' });
    expect(each).toMatchObject({ ok: true });
    const checks = game.log.recent(50).filter((event) => event.seq > before && event.type === 'ability_check');
    expect(checks).toHaveLength(living);
    expect(new Set(checks.map((event) => (event.type === 'ability_check' ? event.characterId : ''))).size).toBe(living);
    expect(game.rollRequest()).toBeNull();
    // Each player at the table rolls their own die: the game waits for one, then for the next.
    seats.ada.say({ type: 'gm_action', id: 900, name: 'group_roll', args: { kind: 'check', skill: 'perception', dc: 10, reason: 'a noise' } });
    await settled();
    const first = game.rollRequest();
    expect([lira, maren]).toContain(first?.characterId);
    expect(seats.bora.last('roll_request')).toMatchObject({ request: { characterId: first!.characterId } });
    expect(seats.ada.got.some((message) => message.type === 'gm_result' && message.id === 900)).toBe(false);
    const player = (id: string) => (id === lira ? seats.bora : seats.cem);
    player(first!.characterId).say({ type: 'answer_roll', characterId: first!.characterId, accept: true });
    await settled();
    const second = game.rollRequest();
    expect([lira, maren].filter((id) => id !== first!.characterId)).toContain(second?.characterId);
    player(second!.characterId).say({ type: 'answer_roll', characterId: second!.characterId, accept: true });
    await settled();
    expect(game.rollRequest()).toBeNull();
    expect(seats.ada.got.find((message) => message.type === 'gm_result' && message.id === 900)).toMatchObject({ ok: true });
    const mark = game.log.lastSeq;
    const lowest = await act(seats.ada, 'group_roll', { kind: 'save', ability: 'dex', dc: 13, take: 'lowest', reason: 'the bridge gives way' });
    expect(lowest).toMatchObject({ ok: true });
    const saves = game.log.recent(50).flatMap((event) => (event.seq > mark && event.type === 'saving_throw' ? [event] : []));
    expect(saves).toHaveLength(living);
    const least = Math.min(...saves.map((event) => event.total));
    expect(lowest.text).toContain(`with ${least}`);
    expect(narrations(game).at(-1)).toContain(String(least));
    const highest = await act(seats.ada, 'group_roll', { kind: 'check', ability: 'wis', skill: 'perception', dc: 15, take: 'highest', reason: 'who hears it' });
    const most = Math.max(...game.log.recent(50).flatMap((event) => (event.seq > game.log.lastSeq - living - 1 && event.type === 'ability_check' ? [event.total] : [])));
    expect(highest.text).toContain(`with ${most}`);
    expect(await act(seats.ada, 'group_roll', { kind: 'save', dc: 13, reason: 'no ability' })).toMatchObject({ ok: false });
    await act(seats.ada, 'start_combat', { monsters: [{ monster: 'goblin-warrior' }] }, true);
    expect(await act(seats.ada, 'group_roll', { kind: 'check', skill: 'stealth', dc: 12, reason: 'in a fight' })).toMatchObject({ ok: false });
  });
});

describe('the whole past of a table', () => {
  it('is read from the save once the running game no longer holds it, newest first', async () => {
    const rows: Array<{ seq: number; at: string; type: string; payload: string }> = [];
    const db: Database = {
      query: async <T>(_sql: string, params: readonly unknown[] = []) =>
        rows.filter((row) => row.seq < (params[1] as number)).sort((x, y) => y.seq - x.seq).slice(0, params[2] as number) as T[],
      batch: async (statements) => {
        for (const { params = [] } of statements) rows.push({ seq: params[1] as number, at: params[2] as string, type: params[3] as string, payload: params[4] as string });
      },
      close: async () => {},
    };
    const log = new EventLog(new PartySave(db, 'party', { characters: [], state: {}, events: [], adventure: null }));
    const told = EVENTS_KEPT + 40;
    for (let n = 1; n <= told; n += 1) log.append({ type: 'narration', text: `day ${n}` });
    expect(log.latest(told)).toHaveLength(EVENTS_KEPT);
    const seen: number[] = [];
    for await (const page of log.history()) seen.push(...page.map((event) => event.seq));
    expect(seen).toEqual(Array.from({ length: told }, (_, n) => told - n));
    // Older than a line already shown.
    const older: number[] = [];
    for await (const page of log.history(11)) older.push(...page.map((event) => event.seq));
    expect(older).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
  });
});

describe('a note for one player alone', () => {
  it('reaches that player and nobody else, and is not logged', () => {
    const { game, seats } = seated();
    seats.ada.say({ type: 'gm_note', to: 'bora', text: 'Only you hear the scratching behind the wall.' });
    expect(seats.bora.last('secret_note')).toMatchObject({ from: 'ada', text: 'Only you hear the scratching behind the wall.' });
    expect(seats.cem.last('secret_note')).toBeUndefined();
    expect(JSON.stringify(game.log.recent(50))).not.toContain('scratching');
    // Only the GM writes one, and only to somebody who is there.
    seats.bora.say({ type: 'gm_note', to: 'cem', text: 'psst' });
    expect(seats.bora.last('error')).toMatchObject({ code: 'not-gm' });
    expect(seats.cem.last('secret_note')).toBeUndefined();
    seats.ada.say({ type: 'gm_note', to: 'nobody', text: 'hello' });
    expect(seats.ada.last('error')).toBeDefined();
  });
});

describe('the enemies in a fight at a table with a player as its Game Master', () => {
  /** A fight with one goblin, brought to the goblin's turn: whoever of the party is up before it ends their turn. */
  async function atFoesTurn(table: ReturnType<typeof seated>) {
    const { game, seats, act } = table;
    await act(seats.ada, 'start_combat', { monsters: [{ monster: 'goblin-warrior' }] }, true);
    for (let turn = 0; turn < 6; turn += 1) {
      const combat = game.combatView(true)!;
      const up = combat.combatants.find((combatant) => combatant.id === combat.currentId)!;
      if (up.side === 'enemy') return { foe: up.id, combat };
      game.command({ type: 'end_turn', actorId: up.id });
    }
    throw new Error('The goblin never came up');
  }

  it('stops at an enemy for the GM, who plays it with the commands of a player', async () => {
    const table = seated();
    const { game, seats } = table;
    const { foe } = await atFoesTurn(table);
    expect(game.gmPlays(foe)).toBe(true);
    // The options of the turn go to the GM alone.
    const mine = seats.ada.last('combat')!.combat!;
    expect(mine.options).toMatchObject({ combatantId: foe, canAct: true });
    expect(mine.options!.attacks.length).toBeGreaterThan(0);
    for (const seat of [seats.bora, seats.cem]) expect(seat.last('combat')!.combat).not.toHaveProperty('options');
    // A player commands no enemy.
    seats.bora.say({ type: 'command', command: { type: 'end_turn', actorId: foe } });
    expect(seats.bora.last('error')).toBeDefined();
    expect(game.combatView()!.currentId).toBe(foe);
    // The GM commands no character.
    seats.ada.say({ type: 'command', command: { type: 'end_turn', actorId: table.lira } });
    expect(game.combatView()!.currentId).toBe(foe);

    const attack = mine.options!.attacks.find((option) => option.targets.length > 0);
    const before = game.log.recent(200).length;
    if (attack) {
      seats.ada.say({ type: 'command', command: { type: 'attack', actorId: foe, targetId: attack.targets[0]!.id, weapon: attack.weapon } });
      for (let waited = 0; waited < 5 && game.rollRequest(); waited += 1) game.settleRoll();
      expect(game.log.recent(200).length).toBeGreaterThan(before);
    }
    if (game.combatView()?.currentId === foe) seats.ada.say({ type: 'command', command: { type: 'end_turn', actorId: foe } });
    expect(game.combatView()?.currentId).not.toBe(foe);
  });

  it('plays the rest of the turn itself when the GM says so', async () => {
    const table = seated();
    const { game, seats } = table;
    const { foe } = await atFoesTurn(table);
    seats.bora.say({ type: 'gm_auto' });
    expect(seats.bora.last('error')).toMatchObject({ code: 'not-gm' });
    expect(game.combatView()!.currentId).toBe(foe);
    seats.ada.say({ type: 'gm_auto' });
    for (let waited = 0; waited < 5 && game.rollRequest(); waited += 1) game.settleRoll();
    expect(game.combatView()?.currentId).not.toBe(foe);
  });

  it('plays the enemies itself at a table that says so', async () => {
    const table = seated();
    table.game.changeSettings(set({ gm: 'player', enemies: 'server' }));
    const { game, seats, act } = table;
    await act(seats.ada, 'start_combat', { monsters: [{ monster: 'goblin-warrior' }] }, true);
    for (let turn = 0; turn < 4 && game.combatView(); turn += 1) {
      const combat = game.combatView(true)!;
      const up = combat.combatants.find((combatant) => combatant.id === combat.currentId)!;
      expect(up.side).toBe('party');
      expect(seats.ada.last('combat')!.combat).not.toHaveProperty('options');
      game.command({ type: 'end_turn', actorId: up.id });
      for (let waited = 0; waited < 5 && game.rollRequest(); waited += 1) game.settleRoll();
    }
  });

  it('sets a creature right by hand, and the rules draw the consequences', async () => {
    const table = seated();
    const { game, seats, act } = table;
    const { foe } = await atFoesTurn(table);
    const numbers = () => game.combatView(true)!.combatants.find((combatant) => combatant.id === foe)!;
    expect(await act(seats.ada, 'adjust_combatant', { combatant: foe, hp: 3, add_condition: 'prone' })).toMatchObject({ ok: true });
    expect(numbers()).toMatchObject({ hp: 3 });
    expect(numbers().conditions).toContain('prone');
    expect(await act(seats.ada, 'adjust_combatant', { combatant: numbers().name, hp: 7, temp_hp: 4, end_condition: 'prone' })).toMatchObject({ ok: true });
    expect(numbers()).toMatchObject({ hp: 7, tempHp: 4 });
    expect(numbers().conditions).not.toContain('prone');
    // The players are told that it happened, never the numbers.
    expect(narrations(game).some((text) => text.includes('set it right'))).toBe(true);
    // Said as a correction, with what kind it was; the log has no blow of Force damage and nobody teleports.
    expect(narrations(game).some((text) => /set it right: .*\(Hit Points changed, Prone added\)/.test(text))).toBe(true);
    expect(narrations(game).some((text) => /\b(3|7) HP\b/.test(text))).toBe(false);
    const fought = game.log.recent(80).flatMap((event) => (event.type === 'combat' ? event.lines : []));
    expect(fought.some((line) => /Game Master|Force|teleport/i.test(line))).toBe(false);
    // The GM reads what the table was told; what an AI would read of it comes along as the detail.
    const answer = (await act(seats.ada, 'adjust_combatant', { combatant: foe, hp: 5 })) as { ok: boolean; text: string; told?: string[] };
    expect(answer.told?.join(' ')).toMatch(/The GM set it right/);
    const refused = (await act(seats.ada, 'adjust_combatant', { combatant: 'nobody at all', hp: 1 })) as { ok: boolean; told?: string[] };
    expect(refused).toMatchObject({ ok: false, told: [expect.stringMatching(/did not accept/)] });
    expect(await act(seats.ada, 'adjust_combatant', { combatant: 'nobody at all', hp: 1 })).toMatchObject({ ok: false });
    // A player's character stays in the fight; the last enemy taken out ends it.
    expect(await act(seats.ada, 'adjust_combatant', { combatant: table.lira, remove: true })).toMatchObject({ ok: false });
    expect(await act(seats.ada, 'adjust_combatant', { combatant: foe, remove: true })).toMatchObject({ ok: true });
    expect(game.combatView()).toBeNull();
  });

  it('makes a monster the GM\'s own: a name, Hit Points and an Armor Class, and never a character', async () => {
    const table = seated();
    const { game, seats, act } = table;
    const { foe } = await atFoesTurn(table);
    const numbers = () => game.combatView(true)!.combatants.find((combatant) => combatant.id === foe)!;
    expect(await act(seats.ada, 'adjust_combatant', { combatant: foe, name: 'Grishnak the Sly', hp_max: 60, ac: 17 })).toMatchObject({ ok: true });
    expect(numbers()).toMatchObject({ name: 'Grishnak the Sly', hp: 60, hpMax: 60, armorClass: 17 });
    // A wounded one keeps its wounds when the maximum goes up, and never has more than a lower maximum.
    await act(seats.ada, 'adjust_combatant', { combatant: foe, hp: 20 });
    await act(seats.ada, 'adjust_combatant', { combatant: foe, hp_max: 80 });
    expect(numbers()).toMatchObject({ hp: 20, hpMax: 80 });
    await act(seats.ada, 'adjust_combatant', { combatant: foe, hp_max: 10 });
    expect(numbers()).toMatchObject({ hp: 10, hpMax: 10 });
    expect(await act(seats.ada, 'adjust_combatant', { combatant: table.lira, hp_max: 500 })).toMatchObject({ ok: false });
    // One that walks in later, with numbers of its own. The players are shown none of them.
    expect(await act(seats.ada, 'add_monsters', { monsters: [{ monster: 'goblin-warrior', name: 'Old Bones', hp_max: 44, ac: 19 }] })).toMatchObject({ ok: true });
    expect(game.combatView(true)!.combatants.find((combatant) => combatant.name === 'Old Bones')).toMatchObject({ hp: 44, hpMax: 44, armorClass: 19 });
    const shown = game.combatView()!.combatants.find((combatant) => combatant.name === 'Old Bones')!;
    expect(shown.hp).toBeUndefined();
    expect(shown.armorClass).toBeUndefined();
  });

  it('gives a character its spell slots, its class points or its next level by the GM\'s word', async () => {
    const { game, seats, act, lira: id } = seated();
    const lira = { id, xp: game.party.find((character) => character.id === id)!.xp };
    const before = lira.xp;
    expect(await act(seats.ada, 'grant', { character: lira.id })).toMatchObject({ ok: false });
    expect(await act(seats.ada, 'grant', { character: lira.id, spell_slots: true, class_points: true, next_level: true })).toMatchObject({ ok: true });
    const after = game.party.find((character) => character.id === lira.id)!;
    expect(after.xp).toBeGreaterThan(before);
    expect(after.slotsUsed).toEqual([]);
    expect(after.resourcesUsed).toEqual({});
    expect(game.log.recent(20).filter((event) => event.type === 'character' && event.kind === 'xp')).toHaveLength(1);
    await act(seats.ada, 'start_combat', { monsters: [{ monster: 'goblin-warrior' }] }, true);
    expect(await act(seats.ada, 'grant', { character: lira.id, spell_slots: true })).toMatchObject({ ok: false });
  });

  it('brings more enemies into a fight that is going on', async () => {
    const table = seated();
    const { game, seats, act } = table;
    await atFoesTurn(table);
    const before = game.combatView(true)!;
    expect(await act(seats.ada, 'add_monsters', { monsters: [{ monster: 'goblin-warrior', count: 2 }] })).toMatchObject({ ok: true });
    const after = game.combatView(true)!;
    expect(after.combatants.filter((combatant) => combatant.side === 'enemy')).toHaveLength(3);
    expect(new Set(after.order).size).toBe(before.order.length + 2);
    // They roll Initiative and take their place in the order; whoever was up is still up, and the others keep their order.
    expect(after.order.filter((id) => before.order.includes(id))).toEqual(before.order);
    expect(after.currentId).toBe(before.currentId);
    for (const id of after.order) expect(after.combatants.find((combatant) => combatant.id === id)!.initiative).toBeGreaterThan(0);
    expect(await act(seats.ada, 'add_monsters', { monsters: [{ monster: 'goblin-warrior', count: 12 }] })).toMatchObject({ ok: false });
    // The round goes on through the newcomers without stopping the game.
    for (let turn = 0; turn < 8 && game.combatView(); turn += 1) {
      const up = game.combatView()!.currentId;
      if (game.gmPlays(up)) seats.ada.say({ type: 'gm_auto' });
      else game.command({ type: 'end_turn', actorId: up });
      for (let waited = 0; waited < 5 && game.rollRequest(); waited += 1) game.settleRoll();
    }
    expect(seats.ada.last('error')).toBeUndefined();
  });

  it('has an enemy cast one of its spells, aimed by the game', async () => {
    const table = seated();
    const { game, seats, act } = table;
    await act(seats.ada, 'start_combat', { monsters: [{ monster: 'mage' }] }, true);
    for (let turn = 0; turn < 6 && !game.gmPlays(game.combatView()?.currentId); turn += 1) game.command({ type: 'end_turn', actorId: game.combatView()!.currentId });
    const foe = game.combatView()!.currentId;
    const spells = game.foeSpells();
    expect(spells.length).toBeGreaterThan(0);
    await settled();
    expect(seats.ada.last('gm_state')!.state.foeSpells).toEqual(spells);
    for (const seat of [seats.bora, seats.cem]) expect(JSON.stringify(seat.got)).not.toContain('foeSpells');
    const before = game.log.recent(200).length;
    const cast = act(seats.ada, 'monster_spell', { spell: spells[0]!.index });
    expect(await cast).toMatchObject({ ok: true });
    for (let waited = 0; waited < 8 && game.rollRequest(); waited += 1) game.settleRoll();
    expect(game.log.recent(200).length).toBeGreaterThan(before);
    expect(await act(seats.ada, 'monster_spell', { spell: 'no-such-spell' })).toMatchObject({ ok: false });
    expect(foe).toBeDefined();
  });

  it('names whom the spell is for, where the spell is for one creature', async () => {
    const table = seated();
    const { game, seats, act } = table;
    await act(seats.ada, 'start_combat', { monsters: [{ monster: 'mage' }] }, true);
    for (let turn = 0; turn < 6 && !game.gmPlays(game.combatView()?.currentId); turn += 1) game.command({ type: 'end_turn', actorId: game.combatView()!.currentId });
    const spells = game.foeSpells();
    const aimed = spells.find((spell) => spell.pick);
    const area = spells.find((spell) => !spell.pick);
    if (area) expect(await act(seats.ada, 'monster_spell', { spell: area.index, target: table.lira })).toMatchObject({ ok: false });
    expect(await act(seats.ada, 'monster_spell', { spell: (aimed ?? spells[0]!).index, target: 'nobody at all' })).toMatchObject({ ok: false });
    if (aimed) {
      const before = game.log.recent(200).length;
      expect(await act(seats.ada, 'monster_spell', { spell: aimed.index, target: table.lira })).toMatchObject({ ok: true });
      for (let waited = 0; waited < 8 && game.rollRequest(); waited += 1) game.settleRoll();
      const told = game.log.recent(200).slice(before);
      expect(JSON.stringify(told)).toContain(table.lira);
    }
  });

  it('moves a creature on the map by hand, and only onto a square it can stand on', async () => {
    const table = seated();
    const { game, seats, act } = table;
    const { foe } = await atFoesTurn(table);
    const where = () => game.combatView(true)!.combatants.find((combatant) => combatant.id === foe)!.at!;
    const from = where();
    const tried = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
    let moved = false;
    for (const [dx, dy] of tried) {
      const result = await act(seats.ada, 'adjust_combatant', { combatant: foe, x: from.x + dx, y: from.y + dy });
      if (!result.ok) continue;
      expect(where()).toEqual({ x: from.x + dx, y: from.y + dy });
      moved = true;
      break;
    }
    expect(moved).toBe(true);
    expect(await act(seats.ada, 'adjust_combatant', { combatant: foe, x: 199, y: 199 })).toMatchObject({ ok: false });
    // Onto a square somebody stands on: refused.
    const lira = game.combatView(true)!.combatants.find((combatant) => combatant.id === table.lira)!.at!;
    expect(await act(seats.ada, 'adjust_combatant', { combatant: foe, x: lira.x, y: lira.y })).toMatchObject({ ok: false });
  });

  it('says which Legendary Action a monster takes, or that it takes none', async () => {
    const table = seated();
    const { game, seats, act } = table;
    await act(seats.ada, 'start_combat', { monsters: [{ monster: 'adult-red-dragon' }] }, true);
    const dragon = game.legendaries()[0]!;
    expect(dragon.options.length).toBeGreaterThan(0);
    expect(dragon.wish).toBeUndefined();
    await settled();
    for (const seat of [seats.bora, seats.cem]) expect(JSON.stringify(seat.got)).not.toContain(dragon.options[0]!);
    expect(await act(seats.ada, 'adjust_combatant', { combatant: dragon.id, legendary: 'no such action' })).toMatchObject({ ok: false });
    expect(await act(seats.ada, 'adjust_combatant', { combatant: dragon.id, legendary: 'none' })).toMatchObject({ ok: true });
    expect(game.legendaries()[0]!.wish).toBe('');
    // Told to take none, it has all of them left after a player's turn.
    const up = game.combatView()!.currentId;
    if (!game.gmPlays(up)) {
      game.command({ type: 'end_turn', actorId: up });
      for (let waited = 0; waited < 8 && game.rollRequest(); waited += 1) game.settleRoll();
      const now = game.legendaries()[0];
      if (now) expect(now.left).toBe(dragon.left);
    }
    expect(await act(seats.ada, 'adjust_combatant', { combatant: dragon.id, legendary: dragon.options[0]! })).toMatchObject({ ok: true });
    expect(game.legendaries()[0]!.wish).toBe(dragon.options[0]);
    expect(await act(seats.ada, 'adjust_combatant', { combatant: dragon.id, legendary: 'choose' })).toMatchObject({ ok: true });
    expect(game.legendaries()[0]!.wish).toBeUndefined();
    expect(await act(seats.ada, 'adjust_combatant', { combatant: table.lira, legendary: 'none' })).toMatchObject({ ok: false });
  });

  it('aims each attack of a Multiattack where the GM says', async () => {
    const table = seated();
    const { game, seats, act } = table;
    await act(seats.ada, 'start_combat', { monsters: [{ monster: 'bandit-captain' }] }, true);
    for (let turn = 0; turn < 6 && !game.gmPlays(game.combatView()?.currentId); turn += 1) game.command({ type: 'end_turn', actorId: game.combatView()!.currentId });
    const combat = game.combatView(true)!;
    const reach = combat.options?.multiattack ?? [];
    if (reach.length === 0) return;
    seats.ada.say({ type: 'command', command: { type: 'multiattack', actorId: combat.currentId, targetId: reach[0]!, targets: [reach[0]!, reach.at(-1)!] } });
    for (let waited = 0; waited < 8 && game.rollRequest(); waited += 1) game.settleRoll();
    expect(seats.ada.last('error')).toBeUndefined();
  });

  it('takes the last move back', async () => {
    const table = seated();
    const { game, seats, act } = table;
    const { foe } = await atFoesTurn(table);
    expect(game.undoable).toBeGreaterThan(0);
    const hp = () => game.combatView(true)!.combatants.find((combatant) => combatant.id === foe)!.hp;
    const full = hp();
    await act(seats.ada, 'adjust_combatant', { combatant: foe, hp: 1 });
    expect(hp()).toBe(1);
    expect(await act(seats.ada, 'undo_move', {})).toMatchObject({ ok: true });
    expect(hp()).toBe(full);
    expect(game.combatView()!.currentId).toBe(foe);
    // The turn that passed comes back too.
    seats.ada.say({ type: 'command', command: { type: 'end_turn', actorId: foe } });
    for (let waited = 0; waited < 5 && game.rollRequest(); waited += 1) game.settleRoll();
    if (game.combatView()?.currentId !== foe) {
      await act(seats.ada, 'undo_move', {});
      expect(game.combatView()!.currentId).toBe(foe);
    }
    // Outside a fight neither is offered.
    expect(await act(seats.ada, 'end_combat', { outcome: 'no_winner' })).toMatchObject({ ok: true });
    expect(await act(seats.ada, 'undo_move', {})).toMatchObject({ ok: false });
  });

  it('does not stand still while the GM is gone', async () => {
    const table = seated({ holdSeatMs: 0 });
    const { game, seats } = table;
    const { foe } = await atFoesTurn(table);
    seats.ada.drop();
    for (let waited = 0; waited < 5 && game.rollRequest(); waited += 1) game.settleRoll();
    expect(game.combatView()?.currentId).not.toBe(foe);
    // Back at the table, the next enemy's turn is theirs again.
    table.sit(ada);
    expect(game.gmPlays(foe)).toBe(true);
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
