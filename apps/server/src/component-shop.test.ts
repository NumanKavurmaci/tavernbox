import { COMPONENT_ITEMS, carriedWeight, seededRng } from '@dnd/rules-engine';
import { SHOP_KINDS } from '@dnd/shared';
import { allComponents, findEquipment, srdContent } from '@dnd/srd-data';
import { describe, expect, it } from 'vitest';
import { EventLog } from './event-log.ts';
import { Game } from './game.ts';
import { gmActions } from './gm/actions.ts';
import { buildSystemPrompt } from './gm/prompt.ts';
import { GM_TOOL_NAMES, buildGmTools, gmToolNames } from './gm/tools.ts';
import { unsavedParty } from './party-save.ts';
import { hero, type HeroId } from './rules/helpers.ts';
import { paidFor, waresOf, type Shop } from './shop.ts';
import { GameStore } from './store.ts';

/** Material components at the sellers' and in the GM's hands, at a table with the spell components rule and at one without. */

const content = srdContent();
const COMPONENTS = Object.keys(COMPONENT_ITEMS);
const isComponent = (index: string) => COMPONENTS.includes(index);

function table(spellComponents: boolean, heroes: Array<[HeroId, number]> = [['maren', 5], ['lira', 5]], encumbrance = false) {
  const save = unsavedParty();
  const game = new Game({ log: new EventLog(save), rng: seededRng(7), store: new GameStore(save), language: 'en' });
  for (const [id, level] of heroes) game.createCharacter(hero(id, level).build);
  if (spellComponents || encumbrance) game.changeSettings({ ...game.settingsView().current, spellComponents, encumbrance });
  const view = (id: string) => game.views().find((entry) => entry.id === id)!;
  const has = (id: string, index: string): number => game.character(id).inventory.filter((item) => item.index === index).reduce((sum, item) => sum + item.count, 0);
  const ware = (index: string) => game.shopView()!.wares.find((entry) => entry.index === index);
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await buildGmTools(game).find((tool) => tool.name === name)!.handler(args as never, {} as never);
    return { text: (result.content[0] as { text: string }).text, isError: result.isError === true };
  };
  return { game, view, has, ware, call };
}

const stall = (kind: Shop['kind'], tier: number, prices: Shop['prices'] = 'fair'): Shop => ({ id: 's1', seller: 'Mirza', kind, prices, tier, special: [] });
const onSale = (shop: Shop, components = true) => waresOf(shop, content, { components: components }).filter((ware) => isComponent(ware.index));

describe('Material components at a seller', () => {
  it('S5: each is for sale at one kind of seller at least, from the tier on in which its spell is cast', () => {
    const last = SHOP_KINDS.flatMap((kind) => onSale(stall(kind, 4)).map((ware) => ware.index));
    expect([...new Set(last)].sort()).toEqual([...COMPONENTS].sort());
    const first = (index: string) => [1, 2, 3, 4].find((tier) => onSale(stall('magic', tier)).some((ware) => ware.index === index));
    // Find Familiar and Identify; Revivify and Raise Dead; Resurrection's stone serves Planar Binding (level 5) too; Holy Aura; Gate and Astral Projection.
    expect(Object.fromEntries(['incense-10', 'pearl', 'diamond-300', 'diamond-500', 'diamond-1000', 'reliquary-1000', 'diamond-5000', 'jacinth'].map((index) => [index, first(index)]))).toEqual({
      'incense-10': 1, pearl: 1, 'diamond-300': 2, 'diamond-500': 2, 'diamond-1000': 2, 'reliquary-1000': 3, 'diamond-5000': 4, jacinth: 4,
    });
  });

  it('S5: a temple has what its clerics cast with, an alchemist what is measured out, and the others none', () => {
    const at = (kind: Shop['kind']) => onSale(stall(kind, 2)).map((ware) => ware.index);
    expect(at('temple')).toEqual(expect.arrayContaining(['diamond-300', 'incense-25', 'diamond-dust-100']));
    expect(at('temple')).not.toContain('pearl');
    expect(at('alchemist')).toEqual(expect.arrayContaining(['gold-dust', 'rare-oil', 'rare-ink', 'powdered-silver']));
    expect(at('alchemist')).not.toContain('diamond-300');
    for (const kind of ['general', 'smith', 'peddler'] as const) expect(at(kind), kind).toEqual([]);
  });

  it('S6: is bought, sold and handed from one character to another', () => {
    const { game, view, has, ware } = table(true);
    game.giveItems('maren', [], 2000);
    game.showWares('Mirza', { kind: 'magic' });
    expect(ware('diamond-300')).toMatchObject({ name: 'Diamond (300 GP)', price: 300, group: 'gear' });
    const purse = view('maren').gp;
    game.buy('maren', 'diamond-300', 2);
    game.buy('maren', 'diamond-dust-100');
    expect([has('maren', 'diamond-300'), has('maren', 'diamond-dust-100'), view('maren').gp]).toEqual([2, 1, purse - 700]);
    game.giveItems('lira', [{ index: 'diamond-300', count: 1 }], 0, 'maren');
    expect([has('maren', 'diamond-300'), has('lira', 'diamond-300')]).toEqual([1, 1]);
    // A gem keeps its worth in a sale; dust fetches half, as equipment does.
    expect(game.shopView()!.offers.maren).toMatchObject({ 'diamond-300': 300, 'diamond-dust-100': 50 });
    game.sell('maren', 'diamond-300');
    game.sell('maren', 'diamond-dust-100');
    expect([has('maren', 'diamond-300'), has('maren', 'diamond-dust-100'), view('maren').gp]).toEqual([0, 0, purse - 350]);
  });

  it('tells the GM what a seller pays for a gem, and nothing new without the rule', () => {
    for (const on of [true, false]) {
      const { game } = table(on);
      expect(game.showWares('Mirza', { kind: 'magic' }).includes("half the rulebook's price, and the full worth of a gem.")).toBe(on);
    }
  });

  it('S6: earns nobody anything by buying and selling, however good the price', () => {
    for (const prices of ['low', 'fair', 'high'] as const) {
      for (const ware of onSale(stall('magic', 4, prices))) expect(paidFor(ware, content), `${ware.index}, ${prices}`).toBeLessThanOrEqual(ware.price);
    }
    // Haggling helps with dust, not with a gem.
    const low = Object.fromEntries(onSale(stall('magic', 2, 'low')).map((ware) => [ware.index, ware.price]));
    expect(low).toMatchObject({ 'diamond-dust-100': 80, 'diamond-300': 300 });
  });

  it('S7: is on no counter while the rule is off, and is there again at a seller met before it began', () => {
    const { game, ware } = table(false);
    for (const kind of SHOP_KINDS) {
      game.showWares(`Mirza ${kind}`, { kind });
      expect(game.shopView()!.wares.filter((entry) => isComponent(entry.index)), kind).toEqual([]);
    }
    game.showWares('Mirza magic');
    game.changeSettings({ ...game.settingsView().current, spellComponents: true });
    expect(ware('pearl')).toMatchObject({ price: 100 });
    game.changeSettings({ ...game.settingsView().current, spellComponents: false });
    expect(ware('pearl')).toBeUndefined();
  });

  it('S7: a Game Master who puts one on the counter by hand finds it there, whatever the rule', () => {
    const { game, ware } = table(false);
    game.showWares('Mirza', { kind: 'general' });
    game.stockShop('pearl', {});
    expect(ware('pearl')).toMatchObject({ price: 100 });
    game.stockShop('pearl', { remove: true });
    expect(ware('pearl')).toBeUndefined();
  });

  it('R6: the rule changes nothing else on a counter: the same seed draws the same wares', () => {
    for (const kind of SHOP_KINDS) {
      const [off, on] = [table(false), table(true)].map(({ game }) => {
        game.showWares('Mirza', { kind });
        return game.shopView()!.wares;
      });
      expect(on!.filter((entry) => !isComponent(entry.index)), kind).toEqual(off);
    }
  });

  it('S12: weighs what the rule data says where the table counts the load', () => {
    const { game, view } = table(true, [['maren', 5]], true);
    const { carried, capacity } = view('maren').load!;
    game.giveItems('maren', [{ index: 'rare-chest', count: 1 }, { index: 'diamond-300', count: 3 }]);
    expect(findEquipment('rare-chest')!.weight).toBe(25);
    expect(view('maren').load).toEqual({ carried: carried + 25, capacity });
    expect(carriedWeight(game.character('maren'), content)).toBe(carried + 25);
    expect(() => game.giveItems('maren', [{ index: 'sealable-vessel', count: 5 }])).toThrow(/cannot carry that/);
    expect(allComponents().every((gear) => gear.weight >= 0)).toBe(true);
  });
});

describe('Material components in the hands of the GM', () => {
  it('S8: the AI gives a component and takes it back, and a caster without its focus casts nothing that needs one', async () => {
    const { game, view, has, call } = table(true);
    expect(await call('give_items', { character: 'maren', items: [{ index: 'diamond-300', count: 2 }] })).toMatchObject({ isError: false });
    expect(await call('take_items', { character: 'maren', items: [{ index: 'diamond-300', count: 1 }] })).toMatchObject({ isError: false });
    expect(has('maren', 'diamond-300')).toBe(1);
    expect(await call('take_items', { character: 'maren', items: [{ index: 'diamond-300', count: 2 }] })).toMatchObject({ isError: true });

    const noFocus = (id: string) => (view(id).lacking ?? []).filter((spell) => spell.code === 'no-focus');
    const casters = game.views().filter((entry) => (entry.sheet.spells.length > 0));
    expect(casters.length).toBeGreaterThan(0);
    let closed = 0;
    for (const { id } of casters) {
      const casting = view(id).inventory.filter((item) => item.casting?.focus);
      expect(noFocus(id), id).toEqual([]);
      if (casting.length === 0) continue;
      const items = casting.map((item) => ({ index: item.index, count: item.count }));
      expect(await call('take_items', { character: id, items }), id).toMatchObject({ isError: false });
      closed += noFocus(id).length;
      expect(await call('give_items', { character: id, items }), id).toMatchObject({ isError: false });
      expect(noFocus(id), id).toEqual([]);
    }
    expect(closed).toBeGreaterThan(0);
  });

  it('S9: is told of the rule in one line of the prompt, only where the table plays with it', () => {
    const [off, on] = [table(false).game, table(true).game].map(buildSystemPrompt);
    const added = on!.split('\n').filter((line) => !off!.split('\n').includes(line));
    expect(added.filter((line) => line.startsWith('- '))).toEqual([expect.stringContaining('Material components')]);
    // The heading of the table's own rules comes with the first of them.
    expect(added).toHaveLength(2);
    // Every item it names can be given.
    const named = added.join(' ').match(/\b[a-z]+(?:-[a-z]+)*-\d+\b|\bpearl\b/g)!;
    expect(named.length).toBeGreaterThan(4);
    expect(named.filter((index) => !isComponent(index))).toEqual([]);
  });

  it('R7: has the prompt and the tools it always had while the rule is off', () => {
    const { game } = table(false);
    expect(buildSystemPrompt(game)).not.toMatch(/Material component|take_items|Component Pouch/);
    const names = gmToolNames(game);
    expect(names).toEqual(GM_TOOL_NAMES.filter((name) => names.includes(name)));
    expect(buildGmTools(game).map((tool) => `mcp__game__${tool.name}`)).toEqual(names);
    const before = JSON.stringify([buildSystemPrompt(game), buildGmTools(game)]);
    // Switched on and off again, every byte is as before; switched on, one tool comes at the end.
    game.changeSettings({ ...game.settingsView().current, spellComponents: true });
    expect(gmToolNames(game)).toEqual([...names, 'mcp__game__take_items']);
    expect(buildGmTools(game).map((tool) => `mcp__game__${tool.name}`)).toEqual(gmToolNames(game));
    // The Game Master of flesh and blood had the tool all along, and has it once.
    expect(gmActions(game, 'player').filter((action) => action.name === 'take_items')).toHaveLength(1);
    game.changeSettings({ ...game.settingsView().current, spellComponents: false });
    expect(JSON.stringify([buildSystemPrompt(game), buildGmTools(game)])).toBe(before);
  });
});
