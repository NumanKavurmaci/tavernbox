import { seededRng, type Character, type PlayerRoll } from '@dnd/rules-engine';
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
function seated(rolls: readonly PlayerRoll[] = ['initiative', 'save', 'check'], seed = 5, enemies: 'gm' | 'server' = 'gm') {
  const save = unsavedParty();
  const store = new GameStore(save);
  store.set(SETTINGS_KEY, { ...DEFAULT_TABLE_SETTINGS, gm: 'player', enemies, playerRolls: [...rolls] });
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
  return { game, seats, sit, act, asked, lira, tavi };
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

  it('takes a second press of the Initiative die for what it is, and not for a yes to the Reaction asked about next', async () => {
    // An enemy is first and hits Tavi: his Shield is asked about right after the last Initiative roll.
    for (let seed = 1; seed < 60; seed += 1) {
      const { game, seats, act, asked, lira, tavi } = seated(['initiative'], seed, 'server');
      act('start_combat', { monsters: [{ monster: 'scout', count: 4 }] });
      await settled();
      const first = asked(seats.cem)!;
      seats.bora.say({ type: 'answer_roll', characterId: lira, accept: true, askId: asked(seats.bora)!.askId });
      // The same question is told anew when somebody else has rolled.
      expect(asked(seats.cem)!.askId).toBe(first.askId);
      seats.cem.say({ type: 'answer_roll', characterId: tavi, accept: true, askId: first.askId });
      const shield = game.rollRequest();
      if (shield?.reaction?.id !== 'autoShield') continue;
      seats.cem.say({ type: 'answer_roll', characterId: tavi, accept: true, askId: first.askId });
      expect(game.rollRequest()).toMatchObject({ askId: shield.askId, kind: 'reaction' });
      expect(game.character(tavi).slotsUsed.every((used) => used === 0)).toBe(true);
      seats.cem.say({ type: 'answer_roll', characterId: tavi, accept: false, askId: shield.askId });
      expect(game.rollRequest()?.askId).not.toBe(shield.askId);
      return;
    }
    expect.fail('No fight asked about Shield before the first turn of the party');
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

describe('the spell slots of a Short Rest', () => {
  /** Tavi has cast one spell, and nobody is hurt. */
  async function spent() {
    const table = seated();
    const { game, act, tavi } = table;
    (game as unknown as { put(character: Character): void }).put({ ...structuredClone(game.character(tavi)), slotsUsed: [1] });
    expect(game.character(tavi).slotsUsed[0]).toBe(1);
    return { ...table, rest: () => act('rest', { kind: 'short' }) };
  }

  it('come back as their player says, and no more than Arcane Recovery gives', async () => {
    const { game, seats, rest, tavi } = await spent();
    rest();
    await settled();
    // Whoever has nothing to choose is not asked and not waited for.
    expect(seats.bora.last('rest_asked')!.rest).toMatchObject({ offers: [], waiting: ['Tavi'] });
    expect(seats.cem.last('rest_asked')!.rest).toMatchObject({ offers: [{ characterId: tavi, hitDiceLeft: 0, recovery: { feature: 'Arcane Recovery', budget: 1, spent: [{ level: 1, count: 1 }] } }] });
    for (const slots of [[1, 1], [2]]) {
      seats.cem.say({ type: 'short_rest', characterId: tavi, hitDice: 0, slots });
      expect(seats.cem.last('error'), JSON.stringify(slots)).toBeDefined();
      expect(game.restAsked()).not.toBeNull();
    }
    seats.cem.say({ type: 'short_rest', characterId: tavi, hitDice: 0, slots: [1] });
    await settled();
    expect(game.character(tavi).slotsUsed[0]).toBe(0);
    // Once between two Long Rests: there is nothing left to choose next time.
    seats.bora.got.length = 0;
    rest();
    await settled();
    expect(game.restAsked()).toBeNull();
  });

  it('stay spent when their player keeps Arcane Recovery for later', async () => {
    const { game, seats, rest, tavi } = await spent();
    rest();
    await settled();
    seats.cem.say({ type: 'short_rest', characterId: tavi, hitDice: 0, slots: [] });
    await settled();
    expect(game.character(tavi).slotsUsed[0]).toBe(1);
    rest();
    await settled();
    expect(game.restAsked()!.offers).toEqual([expect.objectContaining({ characterId: tavi, recovery: expect.anything() })]);
  });

  it('are still to be chosen by a player whose connection was gone for a moment', async () => {
    const { game, rest, sit, tavi, seats } = await spent();
    rest();
    await settled();
    seats.cem.drop();
    await settled();
    expect(game.restAsked()).not.toBeNull();
    const back = sit(cem, tavi);
    await settled();
    expect(back.last('rest_asked')!.rest).toMatchObject({ offers: [{ characterId: tavi }] });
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
