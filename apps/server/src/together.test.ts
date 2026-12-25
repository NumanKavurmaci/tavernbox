import { seededRng, type PlayerRoll } from '@dnd/rules-engine';
import { DEFAULT_TABLE_SETTINGS, type ClientMessage, type User } from '@dnd/shared';
import type { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { EventLog } from './event-log.ts';
import { GM_SEAT_KEY, Game, SETTINGS_KEY } from './game.ts';
import { Hub } from './hub.ts';
import { unsavedParty } from './party-save.ts';
import { SAMPLE_BUILDS } from './sample-party.ts';
import { Seat, ada, bora, quiet } from './seats.ts';
import { GameStore } from './store.ts';

/** What the players of a table answer at the same time: Initiative, a group's rolls, the choices of a Short Rest. */

const cem: User = { id: 'u-cem', username: 'cem' };
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Ada is the GM; Bora plays Lira, a Fighter, and Cem plays Tavi, a Wizard. */
function seated(rolls: readonly PlayerRoll[] = ['initiative', 'save', 'check'], seed = 5) {
  const save = unsavedParty();
  const store = new GameStore(save);
  store.set(SETTINGS_KEY, { ...DEFAULT_TABLE_SETTINGS, gm: 'player', playerRolls: [...rolls] });
  store.set(GM_SEAT_KEY, ada.id);
  const game = new Game({ log: new EventLog(save), rng: seededRng(seed), store, language: 'en' });
  const hub = new Hub(game, { id: 'p1', name: 'Masa', members: [ada, bora, cem] }, quiet, async () => ({ narration: '', suggestions: [], durationMs: 0, costUsd: 0 }) as never, 60_000, 60_000);
  const lira = game.createCharacter(SAMPLE_BUILDS.lira, bora.id).id;
  const tavi = game.createCharacter(SAMPLE_BUILDS.tavi, cem.id).id;
  const sit = (user: User, characterId?: string): Seat => {
    const seat = new Seat();
    hub.connect(seat as unknown as WebSocket, user, characterId);
    return seat;
  };
  const seats = { ada: sit(ada), bora: sit(bora, lira), cem: sit(cem, tavi) };
  const act = (name: string, args: Record<string, unknown>) => seats.ada.say({ type: 'gm_action', id: 1, name, args, force: true } as ClientMessage);
  const asked = (seat: Seat) => seat.last('roll_request')?.request ?? null;
  return { game, seats, act, asked, lira, tavi };
}

describe('rolls that everyone makes at once', () => {
  it('asks every player for Initiative at the same time, and starts when the last one has rolled', async () => {
    const { game, seats, act, asked, lira, tavi } = seated();
    act('start_combat', { monsters: [{ monster: 'goblin-warrior' }] });
    await settled();
    expect(asked(seats.bora)).toMatchObject({ kind: 'initiative', characterId: lira, others: ['Tavi'] });
    expect(asked(seats.cem)).toMatchObject({ kind: 'initiative', characterId: tavi, others: ['Lira'] });
    // The second in the list may well be the first to roll.
    seats.cem.say({ type: 'answer_roll', characterId: tavi, accept: true });
    expect(game.combatView()).toBeNull();
    expect(asked(seats.cem)).toMatchObject({ characterId: lira });
    expect(asked(seats.cem)).not.toHaveProperty('others');
    seats.bora.say({ type: 'answer_roll', characterId: lira, accept: true });
    await settled();
    expect(game.combatView()).not.toBeNull();
  });

  it('asks the whole party for a group roll at once', async () => {
    const { game, seats, act, asked, lira, tavi } = seated();
    act('group_roll', { kind: 'check', skill: 'stealth', dc: 12, take: 'each', reason: 'the guard' });
    await settled();
    expect(asked(seats.bora)).toMatchObject({ kind: 'check', characterId: lira });
    expect(asked(seats.cem)).toMatchObject({ kind: 'check', characterId: tavi });
    seats.cem.say({ type: 'answer_roll', characterId: tavi, accept: true });
    seats.bora.say({ type: 'answer_roll', characterId: lira, accept: true });
    await settled();
    expect(game.rollRequest()).toBeNull();
    expect(seats.ada.last('gm_result')).toMatchObject({ id: 1, ok: true });
  });

  it('goes on without a player who does not roll', async () => {
    const { game, act, seats, asked, lira } = seated();
    act('start_combat', { monsters: [{ monster: 'goblin-warrior' }] });
    await settled();
    game.settleRoll(lira);
    expect(asked(seats.bora)).toMatchObject({ kind: 'initiative' });
    game.settleRoll();
    await settled();
    expect(game.combatView()).not.toBeNull();
  });
});

describe('a Short Rest at a table with a player as its Game Master', () => {
  async function hurt() {
    const table = seated();
    const { game, act, lira, tavi } = table;
    for (const character of [lira, tavi]) act('deal_damage', { character, amount: 4, reason: 'a fall' });
    await settled();
    return { ...table, rest: () => act('rest', { kind: 'short' }), hp: (id: string) => game.character(id).hp };
  }

  it('asks each player how many Hit Dice to spend, and heals by what they say', async () => {
    const { game, seats, rest, hp, lira, tavi } = await hurt();
    const before = [hp(lira), hp(tavi)];
    rest();
    await settled();
    const offer = seats.bora.last('rest_asked')!.rest!;
    expect(offer).toMatchObject({ offers: [{ characterId: lira, hitDiceLeft: 1 }], waiting: ['Tavi'] });
    expect(seats.ada.last('rest_asked')!.rest).toMatchObject({ offers: [], waiting: ['Lira', 'Tavi'] });
    // More than the character has is refused, and it may choose again.
    seats.bora.say({ type: 'short_rest', characterId: lira, hitDice: 5, slots: [] });
    expect(seats.bora.last('error')).toBeDefined();
    // Nobody chooses for somebody else.
    seats.bora.say({ type: 'short_rest', characterId: tavi, hitDice: 0, slots: [] });
    expect(game.restAsked()!.offers).toHaveLength(2);
    seats.bora.say({ type: 'short_rest', characterId: lira, hitDice: 1, slots: [] });
    expect([hp(lira), hp(tavi)], 'nothing happens until all have chosen').toEqual(before);
    seats.cem.say({ type: 'short_rest', characterId: tavi, hitDice: 0, slots: [] });
    await settled();
    expect(hp(lira)).toBeGreaterThan(before[0]!);
    expect(hp(tavi)).toBe(before[1]);
    expect(game.character(tavi).hitDiceSpent).toBe(0);
    expect(seats.bora.last('rest_asked')!.rest).toBeNull();
    expect(seats.ada.last('gm_result')).toMatchObject({ ok: true });
  });

  it('is ended by the GM, who does not wait for a silent player', async () => {
    const { game, seats, act, rest, lira } = await hurt();
    rest();
    await settled();
    seats.bora.say({ type: 'short_rest', characterId: lira, hitDice: 0, slots: [] });
    act('end_rest', {});
    await settled();
    expect(game.restAsked()).toBeNull();
    expect(game.character(lira).hitDiceSpent).toBe(0);
  });

  it('does not wait for a player who left', async () => {
    const { game, seats, rest, lira } = await hurt();
    rest();
    await settled();
    seats.cem.leave();
    await settled();
    seats.bora.say({ type: 'short_rest', characterId: lira, hitDice: 0, slots: [] });
    await settled();
    expect(game.restAsked()).toBeNull();
  });

  it('is off when a fight breaks out', async () => {
    const { game, act, rest, lira, hp } = await hurt();
    const before = hp(lira);
    rest();
    await settled();
    act('start_combat', { monsters: [{ monster: 'goblin-warrior' }] });
    await settled();
    expect(game.restAsked()).toBeNull();
    expect(hp(lira)).toBe(before);
  });
});

describe('an enemy whose Reaction the Game Master decides', () => {
  /** A Gladiator hit by a melee attack that its Parry would turn. */
  async function parried() {
    for (let seed = 1; seed < 80; seed += 1) {
      const table = seated([], seed);
      const { game, act, lira } = table;
      act('start_combat', { monsters: [{ monster: 'bandit-captain' }] });
      await settled();
      for (let steps = 0; game.inCombat && steps < 12; steps += 1) {
        const view = game.combatView(true);
        const request = game.rollRequest();
        if (request?.reaction?.id === 'monster') return { ...table, request };
        if (request) {
          game.settleRoll();
          continue;
        }
        if (!view) break;
        if (game.gmPlays(view.currentId)) {
          table.seats.ada.say({ type: 'gm_auto' });
          continue;
        }
        const attack = view.currentId === lira ? view.options?.attacks.find((entry) => !entry.extra && entry.targets.length > 0) : undefined;
        try {
          game.command(attack ? { type: 'attack', actorId: lira, targetId: attack.targets[0]!.id, weapon: attack.weapon } : { type: 'end_turn', actorId: view.currentId });
        } catch {
          game.command({ type: 'end_turn', actorId: view.currentId });
        }
      }
    }
    throw new Error('No seed had the captain parry');
  }

  it('asks the GM, tells the players only that the GM decides, and keeps the Reaction on a no', async () => {
    const { game, seats, asked, request } = await parried();
    expect(asked(seats.ada)).toMatchObject({ characterId: request.characterId, reaction: { id: 'monster', name: 'Parry' } });
    expect(asked(seats.bora)).not.toHaveProperty('reaction');
    expect(JSON.stringify(asked(seats.bora))).not.toMatch(/Parry|Bandit/);
    seats.bora.say({ type: 'answer_roll', characterId: request.characterId, accept: true });
    expect(game.rollRequest()).not.toBeNull();
    const before = game.log.recent(500).length;
    seats.ada.say({ type: 'answer_roll', characterId: request.characterId, accept: false });
    const told = JSON.stringify(game.log.recent(500).slice(before));
    expect(told).not.toMatch(/Parry/);
  });
});
