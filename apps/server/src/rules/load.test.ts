import { carriedWeight, carryingCapacity, seededRng, sheetOf, type Character } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { EventLog } from '../event-log.ts';
import { Game } from '../game.ts';
import { unsavedParty } from '../party-save.ts';
import { GameStore } from '../store.ts';
import { content, hero } from './helpers.ts';

describe('Carrying Capacity in the rules', () => {
  it('is Strength times 15 pounds, and a size more for Powerful Build', () => {
    const lira = sheetOf(hero('lira', 3), content);
    expect(carryingCapacity(lira)).toBe(lira.abilities.str * 15);
    const goliath = sheetOf(hero('yaren-goliath', 3), content);
    expect(goliath.traits).toContain('powerful-build');
    expect(carryingCapacity(goliath)).toBe(goliath.abilities.str * 30);
    expect(carryingCapacity({ abilities: { ...lira.abilities, str: 10 }, size: 'small', traits: [] })).toBe(150);
    expect(carryingCapacity({ abilities: { ...lira.abilities, str: 10 }, size: 'tiny', traits: [] })).toBe(75);
    expect(carryingCapacity({ abilities: { ...lira.abilities, str: 10 }, size: 'gargantuan', traits: ['powerful-build'] })).toBe(1200);
  });

  it('weighs the pack by the rule data: each arrow, the plain piece under a magic one, and fifty coins to the pound', () => {
    const carrying = (gp: number, ...inventory: Character['inventory']) => carriedWeight({ inventory, gp }, content);
    expect(carrying(0, { index: 'longsword', count: 2 }, { index: 'chain-mail', count: 1 })).toBe(61);
    expect(carrying(0, { index: 'arrows', count: 20 })).toBe(1);
    expect(carrying(0, { index: 'weapon-1', base: 'longsword', count: 1 })).toBe(3);
    expect(carrying(125)).toBe(2.5);
    // What the rule data does not know weighs nothing: a thing the GM named, a berry of a spell.
    expect(carrying(0, { index: 'found-3', count: 1 }, { index: 'goodberry', count: 10 })).toBe(0);
  });
});

describe('Carrying Capacity at the table', () => {
  function table() {
    const save = unsavedParty();
    const game = new Game({ log: new EventLog(save), rng: seededRng(4), store: new GameStore(save), seedParty: true, language: 'en' });
    const view = (id: string) => game.views().find((entry) => entry.id === id)!;
    const has = (id: string, index: string): number => game.character(id).inventory.find((item) => item.index === index)?.count ?? 0;
    return { game, view, has };
  }

  it('is not counted unless the table asks for it', () => {
    const { game, view, has } = table();
    expect(view('tavi')).not.toHaveProperty('load');
    game.giveItems('tavi', [{ index: 'plate-armor', count: 5 }]);
    expect(has('tavi', 'plate-armor')).toBe(5);
  });

  it('shows the load on the sheet and refuses what would go over it, from the GM or from a friend', () => {
    const { game, view, has } = table();
    game.changeSettings({ ...game.settingsView().current, encumbrance: true });
    const { carried, capacity } = view('tavi').load!;
    expect(capacity).toBe(view('tavi').sheet.abilities.str * 15);
    expect(carried).toBe(carriedWeight(game.character('tavi'), content));
    // Plate Armor is 65 lb: as many as fit are taken, one more is refused and nothing changes.
    const fit = Math.floor((capacity - carried) / 65);
    if (fit > 0) game.giveItems('tavi', [{ index: 'plate-armor', count: fit }]);
    expect(() => game.giveItems('tavi', [{ index: 'plate-armor', count: 1 }])).toThrow(/^Tavi cannot carry that: the load would be [\d.]+ lb, and Tavi carries \d+ lb at most\. Give it to someone else/);
    expect(has('tavi', 'plate-armor')).toBe(fit);
    expect(view('tavi').load).toEqual({ carried: carried + fit * 65, capacity });
    // From a friend: the same limit, and the giver keeps what was not taken.
    game.giveItems('lira', [{ index: 'plate-armor', count: 1 }], 0, undefined, false);
    expect(() => game.giveItems('tavi', [{ index: 'plate-armor', count: 1 }], 0, 'lira')).toThrow('Tavi cannot carry that');
    expect([has('lira', 'plate-armor'), has('tavi', 'plate-armor')]).toEqual([1, fit]);
    // Coins weigh too; coins spent never trip the limit.
    expect(() => game.giveItems('tavi', [], 5000)).toThrow('Tavi cannot carry that');
    expect(() => game.giveItems('tavi', [], -1)).not.toThrow();
  });

  it('lets a reward through whatever it weighs', () => {
    const { game, has } = table();
    game.changeSettings({ ...game.settingsView().current, encumbrance: true });
    expect(() => game.giveItems('tavi', [{ index: 'plate-armor', count: 9 }], 0, undefined, false)).not.toThrow();
    expect(has('tavi', 'plate-armor')).toBe(9);
    // Over the limit already: lighter is fine, heavier is not.
    expect(() => game.giveItems('tavi', [{ index: 'dagger', count: 1 }])).toThrow('Tavi cannot carry that');
  });
});
