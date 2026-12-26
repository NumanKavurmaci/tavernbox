import { scrollOf, seededRng, type Rng } from '@dnd/rules-engine';
import { ClientMessageSchema, type GameEvent, type ShopView } from '@dnd/shared';
import { srdContent } from '@dnd/srd-data';
import { describe, expect, it } from 'vitest';
import { EventLog } from './event-log.ts';
import { Game, type GameChange } from './game.ts';
import { buildGmTools, gmToolNames } from './gm/tools.ts';
import { buildSystemPrompt, buildTurnPrompt } from './gm/prompt.ts';
import { unsavedParty } from './party-save.ts';
import { hero, type HeroId } from './rules/helpers.ts';
import { RARITY_GP, SHOP_WAITS, askedFor, drawSpecial, paidFor, tierOf, worthOf } from './shop.ts';
import { GameStore } from './store.ts';

/**
 * Sellers: what they have for a party of a level, what things cost, and how
 * the players buy and sell. The GM only says who sells and what kind of
 * seller it is.
 */

function table(heroes: Array<[HeroId, number]>, rng: Rng = seededRng(7)) {
  const save = unsavedParty();
  const log = new EventLog(save);
  const store = new GameStore(save);
  const game = new Game({ log, rng, store, language: 'en' });
  const events: GameEvent[] = [];
  const changes: GameChange[] = [];
  log.subscribe((event) => events.push(event));
  game.subscribe((change) => changes.push(change));
  for (const [id, level] of heroes) game.createCharacter(hero(id, level).build);
  const lines = () => events.flatMap((event) => (event.type === 'character' ? [event.text] : []));
  const view = (id: string) => game.views().find((entry) => entry.id === id)!;
  const shop = (): ShopView => game.shopView()!;
  const ware = (key: string) => shop().wares.find((entry) => entry.key === key);
  /** Coins straight into the purse, without a line in the log. */
  const rich = (id: string, gp: number): void => void (gp !== view(id).gp && game.giveItems(id, [], gp - view(id).gp));
  const narrate = (text = 'The seller waits.') => log.append({ type: 'narration', text });
  return { game, log, store, save, lines, view, shop, ware, rich, narrate, changes };
}

const content = srdContent();

describe('what things are worth', () => {
  it('takes the price of the equipment list, and for a magic item the value of its rarity', () => {
    expect(worthOf({ index: 'longsword' }, content)).toBe(15);
    // Twenty Arrows cost 1 GP: one is a twentieth of it.
    expect(worthOf({ index: 'arrows' }, content)).toBeCloseTo(0.05);
    expect(worthOf({ index: 'cloak-of-protection' }, content)).toBe(RARITY_GP.uncommon);
    // What is used up is worth half.
    expect(worthOf({ index: 'potion-of-heroism' }, content)).toBe(RARITY_GP.rare! / 2);
    expect(worthOf({ index: 'potion-of-healing-greater' }, content)).toBe(200);
    // The plain piece a magic item is made from is paid for as well.
    expect(worthOf({ index: 'weapon-1', base: 'longsword' }, content)).toBe(415);
    expect(worthOf({ index: 'armor-1', base: 'plate-armor' }, content)).toBe(5500);
    expect(worthOf({ index: 'found-3', gp: 12 }, content)).toBe(12);
    expect(worthOf({ index: 'dragon-orb' }, content)).toBeUndefined();
  });

  it('asks whole GP and never nothing, and pays half', () => {
    expect(askedFor(0.01, 1, 'fair')).toBe(1);
    expect(askedFor(0.05, 20, 'fair')).toBe(1);
    expect(askedFor(15, 1, 'low')).toBe(12);
    expect(askedFor(15, 1, 'high')).toBe(19);
    expect(paidFor({ index: 'longsword' }, content)).toBe(7);
    expect(paidFor({ index: 'torch' }, content)).toBe(0);
    // A thing of the story's own is a valuable: it keeps its worth.
    expect(paidFor({ index: 'found-1', gp: 9 }, content)).toBe(9);
  });
});

describe('what a seller has', () => {
  it('follows from the kind of seller', () => {
    const { game, ware, shop } = table([['aldric', 1]]);
    game.showWares('Halim', { kind: 'smith' });
    expect(shop()).toMatchObject({ id: 's1', seller: 'Halim', kind: 'smith', prices: 'fair' });
    expect(ware('longsword')).toMatchObject({ name: 'Longsword', group: 'weapon', price: 15 });
    expect(ware('chain-mail')).toMatchObject({ group: 'armor', price: 75 });
    expect(ware('arrows')).toMatchObject({ group: 'ammunition', price: 1, bundle: 20 });
    // No rope at the smith's, no firearms anywhere.
    expect(ware('rope')).toBeUndefined();
    expect(ware('musket')).toBeUndefined();
    game.showWares('Zehra', { kind: 'general' });
    expect(shop().id).toBe('s2');
    expect(ware('rope')).toMatchObject({ group: 'gear', price: 1 });
    expect(ware('potion-of-healing')).toMatchObject({ group: 'potion', price: 50 });
    expect(ware('longsword')).toBeUndefined();
    expect(ware('spell-scroll-level-1')).toBeUndefined();
    expect(shop().wares.every((entry) => entry.magic === undefined)).toBe(true);
  });

  it('offers special wares by the tier the party plays in, and never a Legendary one', () => {
    expect([1, 4, 5, 10, 11, 16, 17, 20].map(tierOf)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
    const rarities = (level: number, kind: 'magic' | 'smith' | 'alchemist' | 'temple' | 'peddler', seed: number): string[] => {
      const { game } = table([['aldric', level], ['tavi', level]], seededRng(seed));
      return drawSpecial(kind, tierOf(level), game.party, content, seededRng(seed)).map((piece) => scrollOf(piece, content)?.rarity ?? content.magicItem?.(piece.index)?.rarity ?? 'healing');
    };
    for (const seed of [1, 2, 3, 4, 5]) {
      expect(rarities(2, 'magic', seed).every((rarity) => ['common', 'uncommon'].includes(rarity))).toBe(true);
      expect(rarities(2, 'smith', seed)).toEqual(['uncommon']);
      expect(rarities(6, 'smith', seed).sort()).toEqual(['rare', 'uncommon', 'uncommon']);
      expect(rarities(12, 'magic', seed)).toContain('very-rare');
      // From level 17 every seller of magic has something Very Rare, and the smith more of it than before.
      for (const kind of ['magic', 'smith', 'alchemist', 'peddler'] as const) expect(rarities(18, kind, seed)).toContain('very-rare');
      // A temple sells its healing, and two Spell Scrolls of its own lists after it.
      expect(rarities(18, 'temple', seed).slice(0, 3)).toEqual(['healing', 'healing', 'healing']);
      expect(rarities(18, 'temple', seed)).toHaveLength(5);
      for (const kind of ['magic', 'smith', 'alchemist', 'temple', 'peddler'] as const) for (const level of [12, 18]) expect(rarities(level, kind, seed)).not.toContain('legendary');
    }
  });

  it('makes magic arms and armor of a kind someone in the party uses', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { game, shop } = table([['aldric', 6]], seededRng(seed));
      game.showWares('Halim', { kind: 'smith' });
      const special = shop().wares.filter((entry) => entry.magic);
      expect(special.length).toBeGreaterThanOrEqual(2);
      for (const piece of special) {
        expect(piece.left).toBe(1);
        expect(piece.price).toBeGreaterThanOrEqual(400);
        // Whatever it is made from, the rules know it as a weapon or as armor.
        expect(piece.key).toBe(piece.base ? `${piece.index}:${piece.base}` : piece.index);
      }
    }
  });

  it('keeps a seller\'s special wares for the next visit, and draws new ones for a party that has outgrown them', () => {
    const { game, shop } = table([['aldric', 4]]);
    game.showWares('Mirza', { kind: 'magic' });
    const first = shop().wares.filter((entry) => entry.magic).map((entry) => entry.key);
    expect(first.length).toBeGreaterThan(0);
    game.showWares('Halim', { kind: 'smith' });
    // The same name in other letters is the same seller, and needs no kind again.
    game.showWares('  MIRZA ');
    expect(shop()).toMatchObject({ id: 's1', seller: 'Mirza', kind: 'magic' });
    expect(shop().wares.filter((entry) => entry.magic).map((entry) => entry.key)).toEqual(first);
    expect(() => game.showWares('Somebody new')).toThrow('is a new seller: say in kind');
    // A companion of level 12 joins: the party now plays in the next tier.
    game.createCharacter(hero('tavi', 12).build);
    game.showWares('Mirza');
    expect(shop().wares.some((entry) => entry.magic?.rarity === 'rare')).toBe(true);
    expect(shop().wares.filter((entry) => entry.magic).map((entry) => entry.key)).not.toEqual(first);
  });

  it('gives a peddler a handful of cheap things', () => {
    const { game, shop } = table([['aldric', 1]]);
    game.showWares('Tıngır', { kind: 'peddler' });
    const plain = shop().wares.filter((entry) => entry.left === undefined);
    expect(plain).toHaveLength(13);
    expect(plain.every((entry) => entry.price <= 50)).toBe(true);
    const before = plain.map((entry) => entry.key);
    game.showWares('Tıngır');
    expect(shop().wares.filter((entry) => entry.left === undefined).map((entry) => entry.key)).toEqual(before);
  });

  it('changes its prices when the GM says so', () => {
    const { game, ware } = table([['aldric', 1]]);
    game.showWares('Halim', { kind: 'smith', prices: 'high' });
    expect(ware('longsword')!.price).toBe(19);
    game.showWares('Halim', { prices: 'low' });
    expect(ware('longsword')!.price).toBe(12);
    // And stays there.
    game.showWares('Halim');
    expect(ware('longsword')!.price).toBe(12);
  });
});

describe('buying and selling', () => {
  it('takes the listed price and puts the ware in the bag', () => {
    const { game, view, rich, lines, changes } = table([['aldric', 1]]);
    game.showWares('Halim', { kind: 'smith' });
    rich('aldric', 40);
    changes.length = 0;
    expect(game.buy('aldric', 'dagger', 2)).toBe('Aldric bought from Halim for 4 GP: 2 x Dagger.');
    expect(view('aldric').gp).toBe(36);
    expect(view('aldric').inventory.find((item) => item.index === 'dagger')!.count).toBeGreaterThanOrEqual(2);
    expect(lines().at(-1)).toBe('Aldric bought from Halim for 4 GP: 2 x Dagger.');
    // The table hears of the bag and of the counter.
    expect(changes).toEqual(['party', 'shop']);
    // One purchase of Arrows is a bundle of twenty.
    const arrows = view('aldric').inventory.find((item) => item.index === 'arrows')?.count ?? 0;
    expect(game.buy('aldric', 'arrows')).toBe('Aldric bought from Halim for 1 GP: 20 x Arrows.');
    expect(view('aldric').inventory.find((item) => item.index === 'arrows')!.count).toBe(arrows + 20);
    expect(() => game.buy('aldric', 'plate-armor')).toThrow('Aldric has only 35 GP: 1 x Plate Armor costs 1500 GP');
    expect(() => game.buy('aldric', 'rope')).toThrow('Halim does not sell "rope"');
    expect(view('aldric').gp).toBe(35);
  });

  it('sells Spell Scrolls with their spell: a seller of magic has four, a temple two of its own lists, a peddler one', () => {
    for (const seed of [1, 2, 3]) {
      const scrolls = (kind: 'magic' | 'temple' | 'peddler' | 'smith' | 'alchemist', level = 6) => {
        const { game } = table([['tavi', level]], seededRng(seed));
        return drawSpecial(kind, tierOf(level), game.party, content, seededRng(seed)).flatMap((piece) => scrollOf(piece, content) ?? []);
      };
      expect(scrolls('magic')).toHaveLength(4);
      expect(scrolls('peddler')).toHaveLength(1);
      expect(scrolls('smith')).toEqual([]);
      expect(scrolls('alchemist')).toEqual([]);
      const temple = scrolls('temple');
      expect(temple).toHaveLength(2);
      for (const scroll of temple) expect(scroll.classes.some((id) => id === 'cleric' || id === 'paladin'), scroll.spell).toBe(true);
      // Nothing above what the tier plays with, and no two scrolls of one spell.
      for (const scroll of scrolls('magic', 2)) expect(scroll.level).toBeLessThanOrEqual(1);
      for (const scroll of scrolls('magic')) expect(scroll.level).toBeLessThanOrEqual(3);
      expect(new Set(scrolls('magic').map((scroll) => scroll.spell)).size).toBe(4);
    }
    // A cantrip is 30 GP and a level 1 spell 50 GP, as in the equipment list; above that half of what its rarity is worth.
    expect(worthOf({ index: 'spell-scroll', base: 'fire-bolt' }, content)).toBe(30);
    expect(worthOf({ index: 'spell-scroll', base: 'magic-missile' }, content)).toBe(50);
    expect(worthOf({ index: 'spell-scroll', base: 'fireball' }, content)).toBe(worthOf({ index: 'wand-of-web' }, content)! / 2);
    expect(worthOf({ index: 'spell-scroll' }, content)).toBeUndefined();
  });

  it('puts a bought Spell Scroll in the bag as the scroll of that spell, and buys it back', () => {
    const { game, shop, rich, view } = table([['tavi', 6]]);
    game.showWares('Selda', { kind: 'magic' });
    const scroll = shop().wares.find((entry) => entry.key.startsWith('spell-scroll:'))!;
    expect(scroll).toMatchObject({ name: expect.stringMatching(/^Spell Scroll \(.+\)$/), magic: expect.anything() });
    rich('tavi', 5000);
    game.buy('tavi', scroll.key);
    expect(view('tavi').inventory.find((item) => item.key === scroll.key)).toMatchObject({ count: 1, name: scroll.name, magic: { scroll: { spell: scroll.key.split(':')[1] } } });
    expect(view('tavi').gp).toBe(5000 - scroll.price);
    expect(shop().offers.tavi![scroll.key]).toBeGreaterThan(0);
  });

  it('sells a special ware only while it lasts', () => {
    const { game, shop, rich, view } = table([['aldric', 2]]);
    game.showWares('Halim', { kind: 'smith' });
    const [special] = shop().wares.filter((entry) => entry.magic);
    rich('aldric', 5000);
    game.buy('aldric', special!.key);
    expect(view('aldric').inventory.find((item) => item.key === special!.key)).toMatchObject({ count: 1, name: special!.name });
    expect(view('aldric').gp).toBe(5000 - special!.price);
    // Sold out: it is off the list, also after the party comes back.
    expect(shop().wares.find((entry) => entry.key === special!.key)).toBeUndefined();
    expect(() => game.buy('aldric', special!.key)).toThrow('Halim does not sell');
    game.showWares('Halim');
    expect(shop().wares.find((entry) => entry.key === special!.key)).toBeUndefined();
  });

  it('pays half for what a character sells, and leaves on what the character wears', () => {
    const { game, shop, view, lines } = table([['aldric', 1]]);
    game.showWares('Zehra', { kind: 'general' });
    const before = view('aldric').gp;
    const offers = shop().offers.aldric!;
    expect(offers.longsword).toBe(7);
    // The armor on Aldric's back is not for sale, nor is what is worth next to nothing.
    const armor = view('aldric').inventory.find((item) => item.wear === 'armor' && item.on)!;
    expect(offers[armor.key]).toBeUndefined();
    expect(() => game.sell('aldric', armor.key)).toThrow(`Aldric has ${armor.name} on: it comes off first`);
    expect(game.sell('aldric', 'longsword')).toBe('Aldric sold to Zehra for 7 GP: 1 x Longsword.');
    expect(view('aldric').gp).toBe(before + 7);
    expect(view('aldric').inventory.some((item) => item.index === 'longsword')).toBe(false);
    expect(shop().offers.aldric!.longsword).toBeUndefined();
    expect(lines().at(-1)).toBe('Aldric sold to Zehra for 7 GP: 1 x Longsword.');
    expect(() => game.sell('aldric', 'longsword')).toThrow('Aldric has no "longsword"');
    // Taken off, the armor can go.
    game.equip('aldric', { armor: null });
    expect(shop().offers.aldric![armor.key]).toBeGreaterThan(0);
    game.sell('aldric', armor.key);
    expect(view('aldric').inventory.some((item) => item.key === armor.key)).toBe(false);
  });

  it('sells a find for what the dice said it is worth, and a magic item for half its value', () => {
    const { game, shop, view } = table([['aldric', 5]]);
    game.giveItems('aldric', [{ index: 'cloak-of-protection', count: 1 }, { index: 'weapon-1', count: 1, base: 'longsword' }]);
    game.showWares('Zehra', { kind: 'general' });
    expect(shop().offers.aldric).toMatchObject({ 'cloak-of-protection': 200, 'weapon-1:longsword': 207 });
    const before = view('aldric').gp;
    // By its name, as a player would say it.
    game.trade('aldric', [], [{ index: 'Longsword +1' }]);
    expect(view('aldric').gp).toBe(before + 207);
  });

  it('trades in words through the GM: what is sold pays for what is bought', () => {
    const { game, view, rich } = table([['aldric', 1]]);
    expect(() => game.trade('aldric', [{ index: 'dagger' }], [])).toThrow('No seller has wares laid out');
    game.showWares('Halim', { kind: 'smith' });
    rich('aldric', 0);
    expect(game.trade('aldric', [{ index: 'Shortsword' }], [{ index: 'longsword' }, { index: 'javelin', count: 6 }])).toBe(
      // A Javelin costs half a GP: the seller has no coin small enough for half of that.
      'Aldric sold to Halim for 7 GP: 1 x Longsword.\nNot done: Halim pays nothing for Javelin: it is worth too little\nNot done: Aldric has only 7 GP: 1 x Shortsword costs 10 GP\nAldric now has 7 GP.',
    );
    expect(game.trade('aldric', [{ index: 'Shortsword' }], [{ index: 'shortbow' }])).toBe('Aldric sold to Halim for 12 GP: 1 x Shortbow.\nAldric bought from Halim for 10 GP: 1 x Shortsword.\nAldric now has 9 GP.');
    expect(view('aldric').gp).toBe(9);
    // When nothing comes of it, the GM is told so as a refusal.
    expect(() => game.trade('aldric', [{ index: 'plate-armor' }], [])).toThrow('Aldric has only 9 GP: 1 x Plate Armor costs 1500 GP');
    expect(() => game.trade('aldric', [], [])).toThrow('Nothing to trade');
  });

  it('is over when the party fights, rests or moves on, and after a few turns nobody trades in', () => {
    const { game, narrate, changes } = table([['aldric', 1]]);
    game.showWares('Halim', { kind: 'smith' });
    game.shortRest();
    expect(game.shopView()).toBeNull();
    expect(() => game.buy('aldric', 'dagger')).toThrow('No seller has wares laid out');
    game.showWares('Halim');
    game.startCombat({ monsters: [{ monster: 'goblin-warrior' }] });
    expect(game.shopView()).toBeNull();
    game.endCombat('none', 0);
    game.showWares('Halim');
    for (let turn = 1; turn < SHOP_WAITS; turn += 1) narrate();
    expect(game.shopView()).not.toBeNull();
    // A trade keeps the seller's attention.
    game.sell('aldric', 'longsword');
    for (let turn = 1; turn < SHOP_WAITS; turn += 1) narrate();
    expect(game.shopView()).not.toBeNull();
    changes.length = 0;
    narrate();
    expect(game.shopView()).toBeNull();
    expect(changes).toEqual(['shop']);
    game.showWares('Halim');
    expect(game.showWares('Halim', { closed: true })).toBe('Halim has put the wares away: nothing is bought or sold until show_wares lays them out again.');
    expect(game.shopView()).toBeNull();
  });

  it('survives a restart', () => {
    const { game, store, log, shop } = table([['aldric', 5]]);
    game.showWares('Mirza', { kind: 'magic', prices: 'low' });
    const before = shop();
    // The same store, as after a restart of the server.
    const again = new Game({ log, rng: seededRng(99), store, language: 'en' });
    expect(again.shopView()).toMatchObject({ id: 's1', seller: 'Mirza', prices: 'low', wares: before.wares });
  });
});

describe('the GM and the seller', () => {
  it('has two tools for it, and is told what stands out', async () => {
    const { game, rich, view } = table([['aldric', 5], ['tavi', 5]]);
    expect(gmToolNames(game)).toEqual(expect.arrayContaining(['mcp__game__show_wares', 'mcp__game__trade']));
    const tools = buildGmTools(game) as unknown as Array<{ name: string; handler: (args: unknown, extra: unknown) => Promise<{ content: Array<{ text: string }>; isError?: boolean }> }>;
    const call = async (name: string, args: unknown) => {
      const result = await tools.find((tool) => tool.name === name)!.handler(args, {});
      return { text: result.content[0]!.text, failed: result.isError === true };
    };
    const shown = await call('show_wares', { seller: 'Halim', kind: 'smith' });
    expect(shown.failed).toBe(false);
    expect(shown.text).toMatch(/^Shop s1: Halim \(smith\), selling at the rulebook's prices\./);
    expect(shown.text).toMatch(/Plain wares, as many as anyone wants: \d+ weapons, \d+ armor and shields, \d+ ammunition/);
    expect(shown.text).toMatch(/Special wares, while they last: .+ \d+ GP \((Uncommon|Rare)/);
    expect(shown.text).toContain(`The party's coins: Aldric ${view('aldric').gp} GP, Tavi ${view('tavi').gp} GP.`);
    // Every price the GM is told is one the players see.
    const listed = game.shopView()!.wares;
    for (const [, name, price] of shown.text.matchAll(/([A-Z][\w' +,()-]*?) (\d+) GP(?= \(| left|[;,.])/g)) {
      const ware = listed.find((entry) => `${entry.name}${entry.bundle ? ` (${entry.bundle})` : ''}` === name);
      if (ware) expect(ware.price).toBe(Number(price));
    }
    expect(buildTurnPrompt([], game).now).toContain('Shop s1 is open: the players buy from and sell to Halim (smith) on their screens');
    rich('aldric', 20);
    expect((await call('trade', { character: 'aldric', buys: [{ index: 'dagger', count: 1 }] })).text).toBe('Aldric bought from Halim for 2 GP: 1 x Dagger.\nAldric now has 18 GP.');
    expect(await call('trade', { character: 'aldric', buys: [{ index: 'greatsword' }] })).toMatchObject({ failed: true, text: 'Aldric has only 18 GP: 1 x Greatsword costs 50 GP' });
    expect((await call('show_wares', { seller: 'Halim', closed: true })).text).toContain('has put the wares away');
    expect(buildTurnPrompt([], game).now).not.toContain('Shop s1');
    expect(buildSystemPrompt(game)).toContain('call show_wares');
  });

  it('takes the players\' messages', () => {
    expect(ClientMessageSchema.safeParse({ type: 'buy', characterId: 'aldric', item: 'weapon-1:longsword' }).success).toBe(true);
    expect(ClientMessageSchema.safeParse({ type: 'sell', characterId: 'aldric', item: 'dagger', count: 2 }).success).toBe(true);
    expect(ClientMessageSchema.safeParse({ type: 'buy', characterId: 'aldric', item: 'dagger', count: 0 }).success).toBe(false);
  });
});

describe('a counter the Game Master rearranges', () => {
  it('sells what was put on it at the price that was asked, and nothing that was taken off', () => {
    const { game, ware, rich, view } = table([['aldric', 1]]);
    expect(() => game.stockShop('dagger', { price: 5 })).toThrow('No seller has wares laid out');
    game.showWares('Mirza', { kind: 'smith' });
    rich('aldric', 100_000);

    expect(game.stockShop('longsword', { price: 40 })).toMatch(/Longsword, 40 GP\.$/);
    expect(ware('longsword')!.price).toBe(40);
    const before = view('aldric').gp;
    game.buy('aldric', 'longsword');
    expect(view('aldric').gp).toBe(before - 40);

    expect(game.stockShop('longsword', { remove: true })).toBe('Mirza no longer sells Longsword.');
    expect(ware('longsword')).toBeUndefined();
    expect(() => game.buy('aldric', 'longsword')).toThrow('does not sell');
    expect(() => game.stockShop('longsword', { remove: true })).toThrow('does not sell');

    // A thing no smith has: without a number it never runs out, with one it does.
    expect(ware('rope')).toBeUndefined();
    game.stockShop('rope', {});
    expect(ware('rope')).not.toHaveProperty('left');
    game.stockShop('rope', { count: 1, price: 3 });
    expect(ware('rope')).toMatchObject({ left: 1, price: 3, group: 'gear' });
    game.buy('aldric', 'rope');
    expect(ware('rope')).toBeUndefined();

    // What has no price in the rules needs one; it is a magic item, so there is one of it.
    expect(() => game.stockShop('dragon-orb', {})).toThrow('has no price in the rules');
    game.stockShop('dragon-orb', { price: 90_000 });
    expect(ware('dragon-orb')).toMatchObject({ left: 1, price: 90_000, group: 'magic' });
    expect(() => game.stockShop('moon-cheese', {})).toThrow('neither SRD equipment');

    // The seller keeps the counter as it was left.
    game.showWares('Mirza', { closed: true });
    game.showWares('Mirza');
    expect(ware('dragon-orb')).toMatchObject({ left: 1, price: 90_000 });
    expect(ware('longsword')).toBeUndefined();
  });

  it('counts down what there is only so much of, and takes a price of nothing', () => {
    const { game, ware, rich, view } = table([['aldric', 1]]);
    game.showWares('Mirza', { kind: 'smith' });
    rich('aldric', 500);
    game.stockShop('torch', { count: 3, price: 0 });
    const purse = view('aldric').gp;
    game.buy('aldric', 'torch', 2);
    expect(view('aldric').gp).toBe(purse);
    expect(ware('torch')).toMatchObject({ left: 1 });
    expect(() => game.buy('aldric', 'torch', 2)).toThrow();
    // Another price leaves the number as it is.
    game.stockShop('torch', { price: 4 });
    expect(ware('torch')).toMatchObject({ left: 1, price: 4 });
  });

  it('keeps what the Game Master did when the seller comes back to a stronger party, and when the server starts again', () => {
    const { game, ware, store, save } = table([['aldric', 1]]);
    game.showWares('Mirza', { kind: 'smith' });
    game.stockShop('longsword', { remove: true });
    game.stockShop('rope', { price: 9 });
    game.showWares('Mirza', { closed: true });
    game.awardXp(355_000, 'a long road');
    game.showWares('Mirza');
    expect(ware('longsword')).toBeUndefined();
    expect(ware('rope')).toMatchObject({ price: 9 });
    const again = new Game({ log: new EventLog(save), rng: seededRng(1), store, language: 'en' });
    expect(again.shopView()!.wares.find(({ key }) => key === 'longsword')).toBeUndefined();
    expect(again.shopView()!.wares.find(({ key }) => key === 'rope')).toMatchObject({ price: 9 });
  });

  it('is as closed in a fight as any other', () => {
    const { game } = table([['aldric', 1]]);
    game.showWares('Mirza', { kind: 'smith' });
    game.startCombat({ monsters: [{ monster: 'rat' }] });
    expect(() => game.stockShop('longsword', { price: 1 })).toThrow();
  });
});
