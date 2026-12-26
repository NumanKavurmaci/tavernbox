import { seededRng } from '@dnd/rules-engine';
import { ClientMessageSchema } from '@dnd/shared';
import { describe, expect, it } from 'vitest';
import { EventLog } from './event-log.ts';
import { Game } from './game.ts';
import { pantry } from './gm/pantry.ts';
import { unsavedParty } from './party-save.ts';
import { hero } from './rules/helpers.ts';
import { GameStore } from './store.ts';

/** What a player does with a button on a thing in the bag, and what the screen says of the stores. */

function table() {
  const save = unsavedParty();
  const log = new EventLog(save);
  const game = new Game({ log, rng: seededRng(7), store: new GameStore(save), language: 'en' });
  for (const id of ['aldric', 'korg'] as const) game.createCharacter(hero(id, 1).build);
  const bag = (id: string) => game.views().find((view) => view.id === id)!.inventory;
  const count = (id: string, key: string) => bag(id).find((item) => item.key === key)?.count ?? 0;
  return { game, log, bag, count };
}

describe('handing something to a friend', () => {
  it('moves it from one bag to the other and says so', () => {
    const { game, count } = table();
    game.giveItems('aldric', [{ index: 'potion-of-healing', count: 3 }]);
    const [mine, theirs] = [count('aldric', 'potion-of-healing'), count('korg', 'potion-of-healing')];
    expect(game.handItem('aldric', 'potion-of-healing', 'korg', 2)).toMatch(/^Aldric handed Korg: 2 x Potion of Healing/);
    expect(count('aldric', 'potion-of-healing')).toBe(mine - 2);
    expect(count('korg', 'potion-of-healing')).toBe(theirs + 2);
    expect(() => game.handItem('aldric', 'potion-of-healing', 'korg', 99)).toThrow('has only');
    expect(() => game.handItem('aldric', 'potion-of-healing', 'aldric')).toThrow('to themselves');
    expect(() => game.handItem('aldric', 'dragon-orb', 'korg')).toThrow('has no "dragon-orb"');
  });

  it('leaves on what is worn', () => {
    const { game, bag, count } = table();
    const armor = bag('aldric').find((item) => item.wear === 'armor' && item.on)!;
    expect(() => game.handItem('aldric', armor.key, 'korg')).toThrow('cannot be handed over');
    expect(count('aldric', armor.key)).toBe(1);
    game.equip('aldric', { armor: null });
    game.handItem('aldric', armor.key, 'korg');
    expect(count('aldric', armor.key)).toBe(0);
  });

  it('passes coins on, or splits them evenly with everybody alive', () => {
    const { game } = table();
    const purse = (id: string) => game.character(id).gp;
    game.giveItems('aldric', [], 101);
    const [mine, theirs] = [purse('aldric'), purse('korg')];
    expect(game.handGold('aldric', 'korg', 1)).toMatch(/^Aldric handed Korg: 1 GP/);
    expect([purse('aldric'), purse('korg')]).toEqual([mine - 1, theirs + 1]);
    expect(game.handGold('aldric', null, 11)).toBe('Aldric split 11 GP evenly with the party: 5 GP each.');
    expect([purse('aldric'), purse('korg')]).toEqual([mine - 6, theirs + 6]);
    expect(() => game.handGold('aldric', null, 1)).toThrow('cannot be split');
    expect(() => game.handGold('aldric', 'korg', 1_000_000)).toThrow('has only');
    expect(() => game.handGold('aldric', null, 1_000_000)).toThrow('has only');
    expect(ClientMessageSchema.safeParse({ type: 'give_gold', characterId: 'aldric', to: null, gp: 5 }).success).toBe(true);
    expect(ClientMessageSchema.safeParse({ type: 'give_gold', characterId: 'aldric', to: 'korg', gp: -5 }).success).toBe(false);
  });

  it('leaves the dead out of the share, and gives them nothing', () => {
    const { game } = table();
    const third = game.createCharacter(hero('suna', 1).build).id;
    game.giveItems('aldric', [], 90);
    game.damage('korg', 200, 'a dragon');
    expect(game.character('korg').dead).toBe(true);
    const purses = () => ['aldric', 'korg', third].map((id) => game.character(id).gp);
    const [mine, dead, theirs] = purses();
    expect(game.handGold('aldric', null, 90)).toMatch(/45 GP each/);
    expect(purses()).toEqual([mine! - 45, dead, theirs! + 45]);
    expect(() => game.handGold('aldric', 'korg', 1)).toThrow('is dead');
    expect(() => game.handGold('korg', 'aldric', 1)).toThrow();
    expect(purses()).toEqual([mine! - 45, dead, theirs! + 45]);
  });

  it('tells every friend whose purse it filled, as something handed over', () => {
    const { game, log } = table();
    game.giveItems('aldric', [], 20);
    const before = log.lastSeq;
    game.handGold('aldric', null, 20);
    game.handGold('aldric', 'korg', 2);
    const told = log.recent(20).filter((event) => event.seq > before && event.type === 'character');
    expect(told.length).toBeGreaterThanOrEqual(2);
    for (const event of told) expect(event).toMatchObject({ kind: 'items', by: 'hand' });
    // What the Game Master gives is a find, not a friend's hand.
    game.giveItems('aldric', [], 5);
    expect(log.recent(1)[0]).not.toHaveProperty('by');
  });

  it('waits for the end of a fight', () => {
    const { game } = table();
    game.startCombat({ monsters: [{ monster: 'rat' }] });
    expect(() => game.handGold('aldric', 'korg', 1)).toThrow();
  });

  it('is a message a browser can send', () => {
    expect(ClientMessageSchema.safeParse({ type: 'give', characterId: 'aldric', item: 'dagger', to: 'korg', count: 2 }).success).toBe(true);
    expect(ClientMessageSchema.safeParse({ type: 'give', characterId: 'aldric', item: 'dagger', to: 'korg', count: 0 }).success).toBe(false);
  });
});

describe('food and fuel', () => {
  it('are shown only where the scenario counts them, as they were last written down', () => {
    const { game } = table();
    game.startScenario('dying-light');
    expect(game.scenarioView()).not.toHaveProperty('supplies');
    game.startScenario('only-way-is-down');
    expect(game.scenarioView()!.supplies).toEqual({ food: 2, fuel: 1 });
    game.recordWorld({ id: 'kiler', kind: 'thread', name: 'Kiler', note: 'Food 1, Fuel 0' });
    expect(game.scenarioView()!.supplies).toEqual({ food: 1, fuel: 0 });
    expect(pantry(game)).toMatchObject({ names: ['Food', 'Fuel'] });
  });
});
