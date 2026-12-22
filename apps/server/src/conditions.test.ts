import { fixedRng, seededRng, type Rng } from '@dnd/rules-engine';
import type { GameEvent } from '@dnd/shared';
import { describe, expect, it } from 'vitest';
import { EventLog } from './event-log.ts';
import { Game, GameError } from './game.ts';
import { buildGmTools } from './gm/tools.ts';
import { buildSystemPrompt } from './gm/prompt.ts';
import { unsavedParty } from './party-save.ts';
import { GameStore } from './store.ts';

/**
 * Poisoned outside a fight, on the server: the GM names what failing a save
 * does before the roll, the game applies it, and the table sees it.
 */

function table(rng: Rng = seededRng(1), language: 'tr' | 'en' = 'tr') {
  const save = unsavedParty();
  const log = new EventLog(save);
  const game = new Game({ log, rng, store: new GameStore(save), seedParty: true, language });
  const events: GameEvent[] = [];
  log.subscribe((event) => events.push(event));
  const tools = buildGmTools(game);
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await tools.find((entry) => entry.name === name)!.handler(args as never, {} as never);
    return { text: (result.content[0] as { text: string }).text, failed: result.isError === true };
  };
  const view = (id: string) => game.views().find((entry) => entry.id === id)!;
  return { game, events, call, view };
}

describe('saving_throw with on_fail', () => {
  it('applies the damage and the condition, and tells the GM and the table', async () => {
    // Lira: d20 2 fails DC 14; 2d6 comes up 3 and 4.
    const { events, call, view } = table(fixedRng([2, 3, 4]));
    const hp = view('lira').hp;
    const result = await call('saving_throw', { character: 'lira', ability: 'con', dc: 14, on_fail: { damage: '2d6', damage_type: 'poison', half: true, condition: 'poisoned', hours: 24 }, reason: 'zehirli iğne' });
    expect(result.failed).toBe(false);
    expect(result.text).toMatch(/FAILURE\nLira takes 7 Poison damage \(rolled 7\) and has \d+ Hit Points left\.\nLira now has the Poisoned condition until a spell, a potion or your end_condition cures it\./);
    expect(view('lira')).toMatchObject({ hp: hp - 7, conditions: [{ id: 'poisoned', source: 'zehirli iğne', ends: 'cure' }] });
    expect(events.find((event) => event.type === 'saving_throw')).toMatchObject({ success: false, outcome: { damage: { taken: 7, hp: hp - 7 }, condition: { id: 'poisoned', applied: true } } });
    const notes = events.filter((event) => event.type === 'character');
    expect(notes.map((event) => event.kind)).toEqual(['damage', 'condition']);
    expect(notes.map((event) => event.text)).toEqual([`Lira 7 damage aldı (zehirli iğne). Hit Points: ${hp - 7}.`, 'Lira artık Poisoned (zehirli iğne). Tedavi edilene kadar sürer.']);
  });

  it('says so when the save spares the character', async () => {
    const { call, view } = table(fixedRng([19, 3, 4]));
    const hp = view('lira').hp;
    const result = await call('saving_throw', { character: 'lira', ability: 'con', dc: 14, on_fail: { damage: '2d6', half: true, condition: 'poisoned' }, reason: 'zehirli iğne' });
    expect(result.text).toMatch(/SUCCESS\nLira takes 3 damage \(rolled 7, halved by the save\)/);
    expect(result.text).not.toMatch(/Poisoned/);
    expect(view('lira')).toMatchObject({ hp: hp - 3 });
    expect(view('lira').conditions).toBeUndefined();
  });

  it('takes a poison of the rules by name, with its own DC and damage', async () => {
    // Doran: d20 4 + 0 fails Serpent Venom's DC 11; 3d6 comes up 2, 2, 2.
    const { call, view, events } = table(fixedRng([4, 2, 2, 2]), 'en');
    const hp = view('doran').hp;
    const result = await call('saving_throw', { character: 'doran', poison: 'Serpent Venom', reason: 'a snake in the chest' });
    expect(result.text).toMatch(/Doran con saving throw.*against DC 11: FAILURE\nDoran takes 6 Poison damage/);
    expect(result.text).toMatch(/The poison as the rules give it: A creature subjected to Serpent Venom/);
    expect(view('doran').hp).toBe(hp - 6);
    expect(events.find((event) => event.type === 'character')).toMatchObject({ kind: 'damage', text: `Doran took 6 damage (a snake in the chest). Hit Points: ${hp - 6}.` });
    // A poison with rules of its own is refused with what to do instead, and so is a name the rules do not know.
    expect(await call('saving_throw', { character: 'doran', poison: 'Midnight Tears', reason: 'x' })).toMatchObject({ failed: true, text: expect.stringMatching(/rules of its own/) });
    expect(await call('saving_throw', { character: 'doran', poison: 'Kara Zehir', reason: 'x' })).toMatchObject({ failed: true, text: expect.stringMatching(/not an SRD poison/) });
    expect(await call('saving_throw', { character: 'doran', reason: 'x' })).toMatchObject({ failed: true, text: expect.stringMatching(/needs an ability and a DC/) });
  });

  it('lists the ready poisons in the tool and names the condition rule in the prompt', () => {
    const { game } = table();
    const tool = buildGmTools(game).find((entry) => entry.name === 'saving_throw')!;
    expect((tool.inputSchema as unknown as Record<string, { description?: string }>).poison!.description).toMatch(/Assassin's Blood, Purple Worm Poison, Serpent Venom, Truth Serum, Wyvern Poison$/);
    expect(buildSystemPrompt(game)).toMatch(/give it on_fail/);
    expect(buildSystemPrompt(game)).not.toMatch(/nothing applies a condition/);
  });
});

describe('A character who is Poisoned between fights', () => {
  const sick = async (rng: Rng, hours = 24) => {
    const made = table(rng);
    await made.call('saving_throw', { character: 'lira', ability: 'con', dc: 20, on_fail: { condition: 'poisoned', hours }, reason: 'kadeh' });
    expect(made.view('lira').conditions).toHaveLength(1);
    return made;
  };

  it('rolls ability checks with Disadvantage, and the roll says why', async () => {
    const { game } = await sick(fixedRng([2, 15, 4]));
    expect(await game.askAbilityCheck({ characterId: 'lira', skill: 'athletics', dc: 10 })).toMatchObject({ mode: 'disadvantage', disadvantage: ['Poisoned'], natural: 4 });
  });

  it('is cured by the GM when the story does it, once', async () => {
    const { call, view, events } = await sick(fixedRng([2]));
    expect(await call('end_condition', { character: 'lira', condition: 'poisoned', reason: 'şifacının panzehiri' })).toEqual({ failed: false, text: 'Lira artık Poisoned değil (şifacının panzehiri).' });
    expect(view('lira').conditions).toBeUndefined();
    expect(events.at(-1)).toMatchObject({ type: 'character', kind: 'condition' });
    expect((await call('end_condition', { character: 'lira', condition: 'poisoned', reason: 'yine' })).failed).toBe(true);
  });

  it('sleeps off a poison of an hour, and is told so', async () => {
    const { game, view } = await sick(fixedRng([2]), 1);
    expect(view('lira').conditions).toEqual([{ id: 'poisoned', source: 'kadeh', ends: 'short' }]);
    expect(game.shortRest().find((line) => line.startsWith('Lira'))).toMatch(/geçenler: Poisoned/);
    expect(view('lira').conditions).toBeUndefined();
  });

  it('is cured by a potion a companion hands over, outside a fight', async () => {
    const { game, view } = await sick(fixedRng([2]));
    game.giveItems('maren', [{ index: 'potion-of-vitality', count: 1 }]);
    // The sheet offers the potion for the one it would help.
    expect(view('maren').inventory.find((item) => item.index === 'potion-of-vitality')).toMatchObject({ use: 'drink', drinkers: ['lira'] });
    game.command({ type: 'item', actorId: 'maren', item: 'potion-of-vitality', targetId: 'lira' });
    expect(view('lira').conditions).toBeUndefined();
    expect(view('maren').inventory.some((item) => item.index === 'potion-of-vitality')).toBe(false);
  });

  it('keeps the condition through a fight', async () => {
    const { game, view } = await sick(seededRng(3));
    game.startCombat({ monsters: [{ monster: 'rat' }] });
    expect(game.combatView()!.combatants.find((c) => c.id === 'lira')!.conditions).toContain('poisoned');
    expect(() => game.savingThrow({ characterId: 'lira', ability: 'con', dc: 10, onFail: { condition: 'poisoned' } })).toThrow(GameError);
    game.endCombat('none');
    expect(view('lira').conditions).toEqual([{ id: 'poisoned', source: 'kadeh', ends: 'cure' }]);
  });
});
