import { seededRng, type Rng } from '@dnd/rules-engine';
import { DEFAULT_TABLE_SETTINGS, type GameEvent } from '@dnd/shared';
import type { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { EventLog } from './event-log.ts';
import { Game } from './game.ts';
import { Hub } from './hub.ts';
import { unsavedParty } from './party-save.ts';
import { hero, type HeroId } from './rules/helpers.ts';
import { Seat, ada, bora, quiet } from './seats.ts';
import { GameStore } from './store.ts';

/**
 * Between fights, a friend's spell can still go into a roll that waits for
 * its player: Guidance before a check, Bless before a save the character saw
 * coming. The spell is cast and paid for like any other; its die is rolled
 * with the d20.
 */

function table(heroes: Array<[HeroId, number, string?]>, rng: Rng = seededRng(3)) {
  const save = unsavedParty();
  const log = new EventLog(save);
  const game = new Game({ log, rng, store: new GameStore(save), language: 'en' });
  game.changeSettings(DEFAULT_TABLE_SETTINGS);
  const events: GameEvent[] = [];
  log.subscribe((event) => events.push(event));
  for (const [id, level, owner] of heroes) game.createCharacter(hero(id, level).build, owner ?? null);
  // Everyone's player is at the table.
  game.attended = () => true;
  const view = (id: string) => game.views().find((entry) => entry.id === id)!;
  const lines = () => events.flatMap((event) => (event.type === 'combat' ? event.lines : []));
  return { game, events, view, lines };
}

/** Lets the roll the GM asked for reach the table. */
const asked = async (game: Game) => {
  for (let turns = 0; turns < 10 && !game.rollRequest(); turns += 1) await Promise.resolve();
  return game.rollRequest()!;
};

describe('a spell cast on a roll that waits, between fights', () => {
  it('offers Guidance before a check to whoever can cast it, and puts its d4 into the roll once', async () => {
    const { game, lines } = table([['korg', 3], ['maren', 3], ['melis', 3]]);
    const made = game.askAbilityCheck({ characterId: 'korg', skill: 'athletics', dc: 15, reason: 'The door' });
    const before = await asked(game);
    expect(before.bonuses.some((bonus) => bonus.dice)).toBe(false);
    expect(game.rollHelp()).toEqual([
      { casterId: 'maren', spell: 'guidance', name: 'Guidance', slotLevels: [], dice: '+1d4' },
      { casterId: 'melis', spell: 'guidance', name: 'Guidance', slotLevels: [], dice: '+1d4' },
    ]);
    // Bless is for saves, and Korg has no spell at all.
    expect(() => game.helpRoll('maren', 'bless')).toThrow(/cannot help/);
    expect(() => game.helpRoll('korg', 'guidance')).toThrow(/cannot help/);

    game.helpRoll('maren', 'guidance');
    expect(lines().at(-1)).toBe('Maren casts Guidance. Target: Korg.');
    const after = game.rollRequest()!;
    expect(after).toMatchObject({ kind: 'check', characterId: 'korg', skill: 'athletics' });
    expect(after.bonuses).toEqual([...before.bonuses, { label: 'Guidance (Maren)', dice: '+1d4' }]);
    // The same spell does not help a roll twice, whoever casts it.
    expect(game.rollHelp()).toEqual([]);
    expect(() => game.helpRoll('melis', 'guidance')).toThrow(/cannot help/);

    game.answerRoll('korg', true);
    const event = await made;
    const extras = event.extra ?? [];
    const die = extras.find((extra) => extra.label === 'Guidance (Maren)')!;
    expect(die.value).toBeGreaterThanOrEqual(1);
    expect(die.value).toBeLessThanOrEqual(4);
    expect(event.total).toBe(event.natural + event.modifier + extras.reduce((sum, extra) => sum + extra.value, 0));
    expect(game.rollHelp()).toEqual([]);
  });

  it('offers Bless only before a save the character saw coming, and spends the slot it is cast with', async () => {
    const sudden = table([['korg', 3], ['maren', 3]]);
    void sudden.game.askSavingThrow({ characterId: 'korg', ability: 'dex', dc: 13, reason: 'A dart trap' });
    await asked(sudden.game);
    expect(sudden.game.rollHelp()).toEqual([]);
    expect(() => sudden.game.helpRoll('maren', 'bless')).toThrow(/cannot help/);

    const { game, view } = table([['korg', 3], ['maren', 3]]);
    const slots = view('maren').slots!;
    const made = game.askSavingThrow({ characterId: 'korg', ability: 'con', dc: 13, reason: 'The cold river', foreseen: true });
    await asked(game);
    expect(game.rollHelp()).toEqual([{ casterId: 'maren', spell: 'bless', name: 'Bless', slotLevels: [1, 2], dice: '+1d4' }]);
    game.helpRoll('maren', 'bless', 2);
    expect(view('maren').slots).toEqual([slots[0], slots[1]! - 1]);
    expect(game.rollRequest()!.bonuses.at(-1)).toEqual({ label: 'Bless (Maren)', dice: '+1d4' });
    game.answerRoll('korg', true);
    const event = await made;
    expect(event.extra!.map((extra) => extra.label)).toContain('Bless (Maren)');
    expect(event.total).toBe(event.natural + event.modifier + event.extra!.reduce((sum, extra) => sum + extra.value, 0));
  });

  it('has nothing to offer in a fight, to one with no slot left, or to one who cannot act', async () => {
    const fight = table([['korg', 3], ['maren', 3]]);
    fight.game.startCombat({ monsters: [{ monster: 'goblin-warrior' }] });
    // Initiative first, and whatever the goblin's turn asks for.
    for (let request = fight.game.rollRequest(); request; request = fight.game.rollRequest()) fight.game.answerRoll(request.characterId, true);
    expect(fight.game.inCombat).toBe(true);
    void fight.game.askAbilityCheck({ characterId: 'korg', skill: 'athletics', dc: 15 });
    expect(await asked(fight.game)).toMatchObject({ kind: 'check', characterId: 'korg' });
    expect(fight.game.rollHelp()).toEqual([]);

    const spent = table([['korg', 1], ['aldric', 1]]);
    for (const character of spent.game.party) if (character.id === 'aldric') character.slotsUsed = [2];
    void spent.game.askSavingThrow({ characterId: 'korg', ability: 'con', dc: 13, foreseen: true });
    await asked(spent.game);
    expect(spent.game.rollHelp()).toEqual([]);

    const down = table([['korg', 3], ['maren', 3]]);
    for (const character of down.game.party) if (character.id === 'maren') character.hp = 0;
    void down.game.askAbilityCheck({ characterId: 'korg', skill: 'athletics', dc: 15 });
    await asked(down.game);
    expect(down.game.rollHelp()).toEqual([]);
  });
});

describe('the table while a roll could use help', () => {
  function seated() {
    const { game } = table([['korg', 3, ada.id], ['maren', 3, bora.id]]);
    const gm = async () => ({ narration: 'Bitti.', suggestions: [], durationMs: 0, costUsd: 0 }) as never;
    const hub = new Hub(game, { id: 'p1', name: 'Table', members: [ada, bora] }, quiet, gm);
    const seats = { ada: new Seat(), bora: new Seat() };
    hub.connect(seats.ada as unknown as WebSocket, ada, 'korg');
    hub.connect(seats.bora as unknown as WebSocket, bora, 'maren');
    return { game, hub, seats };
  }

  it('shows the spell to the caster\'s player alone, takes it from them, and tells everyone what the roll now holds', async () => {
    const { game, hub, seats } = seated();
    const made = game.askAbilityCheck({ characterId: 'korg', skill: 'athletics', dc: 15, reason: 'The door' });
    await asked(game);
    expect(seats.bora.last('roll_request')).toMatchObject({ request: { characterId: 'korg' }, help: [{ casterId: 'maren', spell: 'guidance', slotLevels: [], dice: '+1d4' }] });
    expect(seats.ada.last('roll_request')).not.toHaveProperty('help');
    // A player who comes in now is told the same.
    const late = new Seat();
    hub.connect(late as unknown as WebSocket, bora, 'maren');
    expect(late.last('welcome')).toMatchObject({ roll: { characterId: 'korg' }, rollHelp: [{ casterId: 'maren', spell: 'guidance' }] });

    seats.ada.say({ type: 'help_roll', characterId: 'maren', spell: 'guidance' });
    expect(seats.ada.last('error')).toMatchObject({ code: 'not-your-character' });
    seats.bora.say({ type: 'help_roll', characterId: 'maren', spell: 'guidance' });
    expect(seats.bora.last('error')).toBeUndefined();
    for (const seat of [seats.ada, seats.bora]) {
      expect(seat.last('roll_request')!.request!.bonuses.at(-1)).toEqual({ label: 'Guidance (Maren)', dice: '+1d4' });
      expect(seat.last('roll_request')).not.toHaveProperty('help');
    }
    seats.bora.say({ type: 'help_roll', characterId: 'maren', spell: 'guidance' });
    expect(seats.bora.last('error')).toMatchObject({ code: 'rule' });

    seats.ada.say({ type: 'answer_roll', characterId: 'korg', accept: true });
    expect((await made).extra!.map((extra) => extra.label)).toContain('Guidance (Maren)');
    expect(seats.ada.last('roll_request')).toMatchObject({ request: null });
  });
});
