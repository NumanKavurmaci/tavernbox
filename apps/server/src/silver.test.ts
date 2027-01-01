import { carriedWeight, coins, coinsText, seededRng } from '@dnd/rules-engine';
import { DEFAULT_TABLE_SETTINGS, type TableSettings } from '@dnd/shared';
import { srdContent } from '@dnd/srd-data';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { EventLog } from './event-log.ts';
import { Game, SETTINGS_KEY } from './game.ts';
import { gmActions } from './gm/actions.ts';
import { LOCAL_GUIDE, WHOLE_GP } from './gm/backends/local-guide.ts';
import { wrongSum } from './gm/backends/local-guard.ts';
import { buildSystemPrompt, buildTurnPrompt } from './gm/prompt.ts';
import { unsavedParty } from './party-save.ts';
import { PHRASES } from './phrases.ts';
import { refusal } from './refusals.ts';
import { hero } from './rules/helpers.ts';
import { askedFor, paidFor } from './shop.ts';
import { GameStore } from './store.ts';

/** The table rule `silver`: purses and prices go by tenths of a GP, which are Silver Pieces. */

const content = srdContent();

function table(settings: Partial<TableSettings> = { silver: true }) {
  const save = unsavedParty();
  const store = new GameStore(save);
  store.set(SETTINGS_KEY, { ...DEFAULT_TABLE_SETTINGS, ...settings });
  const game = new Game({ log: new EventLog(save), rng: seededRng(7), store, language: 'en' });
  const ids = (['lira', 'maren', 'tavi'] as const).map((id) => game.createCharacter(hero(id, 1).build).id);
  const gp = (id: string) => game.views().find((view) => view.id === id)!.gp;
  for (const id of ids) if (gp(id) !== 10) game.giveItems(id, [], 10 - gp(id));
  const ware = (key: string) => game.shopView()!.wares.find((entry) => entry.key === key)!;
  const open = () => game.showWares('Mirza', { kind: 'general' });
  return { game, ids: ids as [string, string, string], gp, ware, open };
}

describe('a sum of money', () => {
  it('is read in GP and SP', () => {
    expect([12, 12.3, 0.3, 0, -2.5, -0.4, 1234.1].map(coinsText)).toEqual(['12 GP', '12 GP 3 SP', '3 SP', '0 GP', '-2 GP 5 SP', '-4 SP', '1234 GP 1 SP']);
  });

  it('does not drift, however often it is added to', () => {
    let purse = 0;
    for (let time = 0; time < 1000; time += 1) purse = coins(purse + 0.1);
    expect(purse).toBe(100);
  });

  it('weighs what its pieces weigh', () => {
    // Fifty coins to a pound: 45 GP and 5 SP are fifty of them.
    const weight = (gp: number) => carriedWeight({ inventory: [], gp }, content);
    expect(weight(50)).toBe(1);
    expect(weight(95.5)).toBe(2);
    expect(weight(45.5)).toBe(1);
  });
});

describe('prices with silver', () => {
  it('fall to what cheap things are worth, and round to whole SP', () => {
    expect(askedFor(0.01, 1, 'fair', true)).toBe(0.1);
    expect(askedFor(0.2, 1, 'fair', true)).toBe(0.2);
    expect(askedFor(0.5, 1, 'low', true)).toBe(0.4);
    expect(askedFor(15, 1, 'high', true)).toBe(18.8);
    expect(paidFor({ index: 'longsword' }, content, true)).toBe(7.5);
    expect(paidFor({ index: 'club' }, content, true)).toBe(0);
    expect(paidFor({ index: 'quarterstaff' }, content, true)).toBe(0.1);
  });

  it('are paid to the coin', () => {
    const { game, ids: [lira], gp, ware, open } = table();
    open();
    expect(ware('quarterstaff').price).toBe(0.2);
    game.buy(lira, 'quarterstaff', 3);
    expect(gp(lira)).toBe(9.4);
    game.sell(lira, 'quarterstaff', 2);
    expect(gp(lira)).toBe(9.6);
    expect(game.log.latest(10).map((event) => (event.type === 'character' ? event.text : ''))).toContain('Lira bought from Mirza for 6 SP: 3 x Quarterstaff.');
    expect(() => game.buy(lira, 'quarterstaff', 49)).toThrow('Lira has only 9 GP 6 SP: 49 x Quarterstaff costs 9 GP 8 SP');
  });

  it('stay whole GP at a table without the rule, which is how one starts', () => {
    const { game, ids: [lira, maren], gp, ware, open } = table({});
    open();
    expect(game.shopView()!.wares.every(({ price }) => Number.isInteger(price))).toBe(true);
    expect(ware('quarterstaff').price).toBe(1);
    expect(() => game.giveItems(lira, [], 0.5)).toThrow('This table counts whole GP only');
    expect(() => game.handGold(lira, maren, 2.5)).toThrow('whole GP');
    expect(gp(lira)).toBe(10);
  });
});

describe('silver changing hands', () => {
  it('is given to a friend, and split to the last coin that divides', () => {
    const { game, ids: [lira, maren, tavi], gp } = table();
    game.handGold(lira, maren, 2.5);
    expect([gp(lira), gp(maren)]).toEqual([7.5, 12.5]);
    game.handGold(lira, null, 1);
    // Three shares of 3 SP; the odd one stays with the giver.
    expect([gp(lira), gp(maren), gp(tavi)]).toEqual([6.9, 12.8, 10.3]);
    expect(() => game.handGold(lira, null, 0.2)).toThrow('2 SP cannot be split among 3');
    expect(() => game.giveItems(lira, [], 0.05)).toThrow('The smallest coin');
  });

  it('is spent and taken by the GM', () => {
    const { game, ids: [lira], gp } = table();
    expect(game.giveItems(lira, [], -0.5)).toContain('paid 5 SP');
    expect(gp(lira)).toBe(9.5);
    game.takeItems(lira, [], 0.3);
    expect(gp(lira)).toBe(9.2);
    expect(() => game.giveItems(lira, [], -9.3)).toThrow('Lira has only 9 GP 2 SP');
  });

  it('is kept when the rule is switched off, and a price asked in silver goes up to the next GP', () => {
    const { game, ids: [lira], gp, ware, open } = table();
    game.giveItems(lira, [], -0.5);
    open();
    game.stockShop('rope', { price: 1.4 });
    expect(ware('rope').price).toBe(1.4);
    game.changeSettings({ ...DEFAULT_TABLE_SETTINGS });
    expect(gp(lira)).toBe(9.5);
    expect(ware('rope').price).toBe(2);
  });
});

describe('what the GM is told of silver', () => {
  const takes = (game: Game, gp: number): boolean => {
    const give = gmActions(game).find(({ name }) => name === 'give_items')!;
    return z.object(give.schema).safeParse({ character: 'lira', gp }).success;
  };

  it('is said only where it counts, and the tools take it only there', () => {
    const [on, off] = [table().game, table({}).game];
    expect(buildSystemPrompt(on)).toContain('10 SP are 1 GP');
    expect(buildSystemPrompt(off)).not.toContain('SP are');
    expect([takes(on, 0.3), takes(off, 0.3), takes(off, 3)]).toEqual([true, false, true]);
  });

  it('shows the purses in coins', () => {
    const { game, ids: [lira] } = table();
    game.giveItems(lira, [], -0.5);
    expect(JSON.stringify(buildTurnPrompt(game.log.latest(50), game))).toContain('9 GP 5 SP');
  });

  it('leaves the sentence about whole GP to the tables it is true for', () => {
    expect(LOCAL_GUIDE).toContain(WHOLE_GP);
  });

  it('lets a local model pay in silver what the story has named', () => {
    const { game } = table();
    game.log.append({ type: 'narration', text: 'The innkeeper asks for 2 gold and 5 silver.' });
    expect(wrongSum(game, 'give_items', { character: 'lira', gp: -2.5 }, undefined)).toBeUndefined();
    expect(wrongSum(game, 'give_items', { character: 'lira', gp: -2.7 }, undefined) ?? '').toContain('Not done');
  });
});

describe('the sentences about coins', () => {
  it('name both kinds in both languages', () => {
    expect(PHRASES.tr.sharedOut('Lira', 1, 0.3)).toBe('Lira 1 GP’yi partiyle eşit paylaştı: herkese 3 SP düştü.');
    expect(PHRASES.en.sold('Lira', 'Mirza', '1 x Club', 0.5)).toBe('Lira sold to Mirza for 5 SP: 1 x Club.');
    for (const text of ['Lira has only 9 GP 6 SP', 'Lira has only 6 SP: 2 x Club costs 1 GP', '2 SP cannot be split among 3', 'This table counts whole GP only', 'The smallest coin is a Silver Piece: 0.1 GP', 'Revivify needs Material components worth 300 GP, and Lira has 9 GP 6 SP']) expect(refusal('tr', text), text).toMatch(/\.$/);
  });
});

it('says that coins were paid, and not that a debt was received', () => {
  const { game } = table();
  const [hero] = game.party;
  const before = hero!.gp;
  expect(game.giveItems(hero!.id, [], -0.3)).toBe(`${hero!.build.name} paid 3 SP.`);
  expect(game.giveItems(hero!.id, [{ index: 'torch', count: 2 }], -0.2)).toBe(`${hero!.build.name} paid 2 SP and received: 2 x Torch.`);
  expect(game.party[0]!.gp).toBeCloseTo(before - 0.5);
});
