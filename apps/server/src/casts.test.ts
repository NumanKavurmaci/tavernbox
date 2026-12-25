import { RuleError, seededRng } from '@dnd/rules-engine';
import type { GameEvent } from '@dnd/shared';
import type { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { EventLog } from './event-log.ts';
import { Game } from './game.ts';
import { buildTurnPrompt } from './gm/prompt.ts';
import { Hub } from './hub.ts';
import { unsavedParty } from './party-save.ts';
import { hero, knowing, type HeroId } from './rules/helpers.ts';
import { Seat, ada, bora, quiet } from './seats.ts';
import { GameStore } from './store.ts';

/**
 * Spells between fights. The sheet of a caster lists what it can cast and
 * how; the rules engine applies the few that mean something out there, and
 * the rest are cast in the story, for the GM to tell.
 */

function table(heroes: Array<[HeroId, number]> = [['maren', 10], ['yaren', 5], ['zehra', 5], ['lira', 5]], prepared: Partial<Record<HeroId, string[]>> = {}) {
  const save = unsavedParty();
  const log = new EventLog(save);
  const game = new Game({ log, rng: seededRng(3), store: new GameStore(save), language: 'en' });
  const events: GameEvent[] = [];
  log.subscribe((event) => events.push(event));
  // Gold for the Material components of their spells, as the heroes of the rule tests have.
  for (const [id, level] of heroes) game.giveItems(game.createCharacter(knowing(hero(id, level), ...(prepared[id] ?? [])).build).id, [], 2000);
  const casts = (id: string) => game.views().find((view) => view.id === id)!.casts ?? [];
  const cast = (id: string, spell: string) => casts(id).find((entry) => entry.spell === spell)!;
  const slots = (id: string) => game.views().find((view) => view.id === id)!.slots;
  return { game, events, casts, cast, slots };
}

describe('the spells a sheet offers between fights', () => {
  it('lists each with what pays for it and, where the engine applies it, whom it is for', () => {
    const { game, casts, cast } = table();
    game.damage('lira', 9, 'a fall');
    // Healing: anyone can be touched, the wounded are who it is for; the dice by slot level.
    expect(cast('maren', 'cure-wounds')).toEqual({
      spell: 'cure-wounds',
      slotLevels: [1, 2, 3, 4, 5],
      targets: { ids: ['maren', 'yaren', 'zehra', 'lira'], useful: ['lira'], max: 1 },
      rolls: { 1: { healing: '2d8+5' }, 2: { healing: '4d8+5' }, 3: { healing: '6d8+5' }, 4: { healing: '8d8+5' }, 5: { healing: '10d8+5' } },
    });
    expect(cast('maren', 'mass-healing-word').targets).toEqual({ ids: ['maren', 'yaren', 'zehra', 'lira'], useful: ['lira'], max: 6 });
    // What ends a condition is for those who have one; what lasts the day for those without it.
    expect(cast('maren', 'lesser-restoration')).toMatchObject({ targets: { useful: [] }, choices: ['paralyzed', 'blinded', 'poisoned', 'deafened'] });
    expect(cast('maren', 'death-ward').targets!.useful).toEqual(['maren', 'yaren', 'zehra', 'lira']);
    // A cantrip costs nothing. One without rules in the engine is the GM's to tell.
    expect(cast('maren', 'light')).toEqual({ spell: 'light', slotLevels: [], free: true, narrative: true });
    // What is all about a fight says so, and is the GM's to tell too if it is cast anyway.
    expect(cast('maren', 'bless')).toEqual({ spell: 'bless', slotLevels: [1, 2, 3, 4, 5], narrative: true, fightOnly: true });
    expect(cast('maren', 'sacred-flame')).toMatchObject({ free: true, narrative: true, fightOnly: true });
    expect(cast('maren', 'spirit-guardians')).toMatchObject({ narrative: true, fightOnly: true });
    // What lasts and harms nobody has its place in the story: Suggestion, a step through the mist. One that a fight
    // begins with, such as Fly, asks whom it is for.
    expect(cast('zehra', 'fly')).toMatchObject({ slotLevels: [3], narrative: true, targets: { useful: ['maren', 'yaren', 'zehra', 'lira'], max: 1 } });
    for (const spell of ['suggestion', 'charm-person', 'misty-step']) expect(cast('zehra', spell), spell).toEqual({ spell, slotLevels: [3], narrative: true });
    // A spell with the Ritual tag that is prepared: with a slot, or as a Ritual without one. A higher slot does nothing more for it, so only the lowest is offered.
    expect(cast('yaren', 'speak-with-animals')).toEqual({ spell: 'speak-with-animals', slotLevels: [1], free: true, ritual: true, narrative: true });
    // A Reaction and a smite have no moment outside a fight; one who casts nothing has no list.
    expect(casts('zehra').map((entry) => entry.spell)).not.toContain('hellish-rebuke');
    expect(game.views().find((view) => view.id === 'lira')).not.toHaveProperty('casts');
  });

  it('keeps a spell on the list when nothing can pay for it, and has no list in a fight or for one who is down', () => {
    const { game, casts, cast } = table([['maren', 1], ['lira', 1]]);
    game.damage('lira', 5, 'a fall');
    game.command({ type: 'cast', actorId: 'maren', spell: 'cure-wounds', targets: ['lira'] });
    game.command({ type: 'cast', actorId: 'maren', spell: 'bless' });
    expect(cast('maren', 'cure-wounds')).toMatchObject({ slotLevels: [] });
    expect(cast('maren', 'cure-wounds')).not.toHaveProperty('free');
    game.damage('maren', 99, 'a rockfall');
    expect(casts('maren')).toEqual([]);
    game.heal('maren', 5, 'a draught');
    game.startCombat({ monsters: [{ monster: 'goblin-warrior' }] });
    expect(game.views().every((view) => view.casts === undefined)).toBe(true);
  });
});

describe('casting between fights', () => {
  it('applies what the engine has rules for, and aims an unaimed spell at the one it is for', () => {
    const { game, slots } = table();
    game.damage('lira', 9, 'a fall');
    const report = game.command({ type: 'cast', actorId: 'maren', spell: 'cure-wounds' });
    expect(report.lines.join(' ')).toMatch(/Maren casts Cure Wounds \(level 1 spell slot\)\. Target: Lira\..*Lira regains/);
    expect(report.story).toBeUndefined();
    expect(slots('maren')![0]).toBe(3);
    // Nobody is hurt now; and with two who are, the spell has to be told whom.
    expect(() => game.command({ type: 'cast', actorId: 'maren', spell: 'cure-wounds' })).toThrow(/Nobody here needs Cure Wounds/);
    game.damage('lira', 3, 'a fall');
    game.damage('zehra', 3, 'a fall');
    expect(() => game.command({ type: 'cast', actorId: 'maren', spell: 'cure-wounds' })).toThrow(/Choose who Cure Wounds is for/);
    // One that takes many takes all who need it.
    expect(game.command({ type: 'cast', actorId: 'maren', spell: 'mass-healing-word' }).lines.join(' ')).toMatch(/Target: Zehra, Lira|Target: Lira, Zehra/);
    expect(slots('maren')![0]).toBe(3);
  });

  it('spends the slot of a spell made for a fight and leaves the rest to the GM', () => {
    const { game, slots, events } = table();
    const before = slots('maren')![0]!;
    const report = game.command({ type: 'cast', actorId: 'maren', spell: 'bless', targets: ['lira', 'maren'] });
    expect(report).toMatchObject({ story: true, lines: ['Maren casts Bless (level 1 spell slot). Target: Lira, Maren. The rules engine applies nothing here: the GM tells what comes of it.'] });
    expect(slots('maren')![0]).toBe(before - 1);
    expect(events.at(-1)).toMatchObject({ type: 'combat', events: [{ type: 'spell', spell: 'bless', narrative: true }] });
    // An attack spell needs no enemy to be cast at the barricade.
    expect(game.command({ type: 'cast', actorId: 'maren', spell: 'sacred-flame' }).story).toBe(true);
  });

  it('casts a prepared spell with the Ritual tag without a slot, between fights only', () => {
    const { game, events, slots } = table();
    const before = [...slots('yaren')!];
    const report = game.command({ type: 'cast', actorId: 'yaren', spell: 'speak-with-animals', free: true });
    expect(report).toMatchObject({ story: true, lines: [expect.stringContaining('Yaren casts Speak with Animals (as a Ritual, no slot).')] });
    expect(events.at(-1)).toMatchObject({ type: 'combat', events: [{ type: 'spell', spell: 'speak-with-animals', slotLevel: 0, ritual: true }] });
    expect(slots('yaren')).toEqual(before);
    // With a slot it is a spell like any other; one without the tag has no casting without a slot.
    game.command({ type: 'cast', actorId: 'yaren', spell: 'speak-with-animals' });
    expect(slots('yaren')![0]).toBe(before[0]! - 1);
    expect(() => game.command({ type: 'cast', actorId: 'yaren', spell: 'entangle', free: true })).toThrow(/no free casting/);
    // Ten minutes are more than a fight has.
    const solo = table([['yaren', 5]]).game;
    solo.startCombat({ monsters: [{ monster: 'goblin-warrior' }] });
    for (let request = solo.rollRequest(); request; request = solo.rollRequest()) solo.answerRoll(request.characterId, true);
    expect(solo.combatView()!.currentId).toBe('yaren');
    expect(() => solo.command({ type: 'cast', actorId: 'yaren', spell: 'speak-with-animals', free: true })).toThrow(/no free casting/);
  });

  it('has the spells of Ritual Adept, Pact of the Tome and Animal Speaker as Rituals only', () => {
    const tavi = hero('tavi', 5).build;
    const bookish = { ...tavi, spellbook: tavi.spellbook!.map((index) => (index === 'thunderwave' ? 'comprehend-languages' : index)) };
    const tome = { ...hero('zehra', 1).build, invocations: [{ id: 'pact-of-the-tome' as const, tome: { cantrips: ['druidcraft', 'guidance', 'mending'], rituals: ['detect-magic', 'identify'] } }] };
    const { game, cast, casts, slots } = table([['yaren', 5]]);
    game.createCharacter(bookish);
    // Identify asks for a pearl worth 100 GP, which a Warlock of level 1 has to come by first.
    const zehra = game.createCharacter(tome).id;
    expect(casts(zehra).map((entry) => entry.spell)).not.toContain('identify');
    expect(() => game.command({ type: 'cast', actorId: zehra, spell: 'identify', free: true })).toThrow(/needs Material components worth 100 GP/);
    game.giveItems(zehra, [], 100);
    game.createCharacter(hero('korg-wild-heart', 10).build);
    const only = (spell: string) => ({ spell, slotLevels: [], free: true, ritual: true, narrative: true });
    // A Wizard reads a Ritual from the spellbook without preparing it; what is not in the book is not offered.
    expect(cast('tavi', 'comprehend-languages')).toEqual(only('comprehend-languages'));
    expect(casts('tavi').filter((entry) => entry.slotLevels.length === 0 && entry.ritual).map((entry) => entry.spell)).toEqual(['comprehend-languages']);
    expect(cast('zehra', 'identify')).toEqual(only('identify'));
    // A Barbarian of the Wild Heart casts nothing else.
    expect(casts('korg')).toEqual(['beast-sense', 'speak-with-animals', 'commune-with-nature'].map(only));
    // No slot pays for one of these.
    expect(() => game.command({ type: 'cast', actorId: 'tavi', spell: 'comprehend-languages' })).toThrow(/only as a Ritual/);
    const before = [...slots('tavi')!];
    expect(game.command({ type: 'cast', actorId: 'tavi', spell: 'comprehend-languages', free: true }).story).toBe(true);
    expect(slots('tavi')).toEqual(before);
    expect(game.command({ type: 'cast', actorId: 'korg', spell: 'commune-with-nature', free: true }).story).toBe(true);
  });

  it('tells the GM the rule of a spell that is resolved in the story, when it is cast', () => {
    const { game, events } = table();
    game.command({ type: 'cast', actorId: 'yaren', spell: 'speak-with-animals', free: true });
    const logged = events.at(-1);
    expect(logged).toMatchObject({ type: 'combat', rules: [expect.stringMatching(/^Speak with Animals \(10 minutes\): The caster understands Beasts/)] });
    const { now } = buildTurnPrompt(game.log.recent(40), game);
    expect(now).toContain('[rules engine] Yaren casts Speak with Animals (as a Ritual, no slot).');
    expect(now).toContain('[spell rule] Speak with Animals (10 minutes): The caster understands Beasts');
    // A spell the engine resolves in a fight is the GM's to tell outside one, with no rule of the story to hand it.
    game.command({ type: 'cast', actorId: 'maren', spell: 'bless', targets: ['lira', 'maren'] });
    expect(events.at(-1)).not.toHaveProperty('rules');
  });

  it('raises a fallen companion with Raise Dead', () => {
    const { game, cast } = table();
    game.damage('lira', 400, 'a dragon');
    expect(game.character('lira').dead).toBe(true);
    expect(cast('maren', 'raise-dead').targets).toEqual({ ids: ['lira'], useful: ['lira'], max: 1 });
    // Revivify has its one minute, which is over.
    expect(cast('maren', 'revivify').targets).toEqual({ ids: ['lira'], useful: [], max: 1 });
    const purse = game.character('maren').gp;
    game.command({ type: 'cast', actorId: 'maren', spell: 'raise-dead' });
    expect(game.character('lira')).toMatchObject({ dead: false, hp: 1 });
    // The diamond worth 500 GP is gone with the casting.
    expect(game.character('maren').gp).toBe(purse - 500);
  });
});

describe('Darkvision', () => {
  it('lasts until the next Long Rest for whoever it is cast on', () => {
    const { game, cast } = table([['yaren', 5], ['lira', 5]], { yaren: ['darkvision'] });
    expect(cast('yaren', 'darkvision')).toMatchObject({ slotLevels: [2, 3], targets: { ids: ['yaren', 'lira'], useful: ['yaren', 'lira'], max: 1 } });
    game.command({ type: 'cast', actorId: 'yaren', spell: 'darkvision', targets: ['lira'], slotLevel: 2 });
    expect(game.character('lira').longEffects).toEqual([{ id: 'darkvision' }]);
    expect(cast('yaren', 'darkvision').targets!.useful).toEqual(['yaren']);
    game.longRest();
    expect(game.character('lira').longEffects).toEqual([]);
  });
});

describe("Heroes' Feast", () => {
  it('feeds the party for a day: more Hit Points, no fear and no poison, and the bowl is gone', () => {
    const { game, cast } = table([['maren', 11], ['lira', 5], ['korg', 5]], { maren: ['heroes-feast'] });
    const dart = (characterId: string) => game.savingThrow({ characterId, ability: 'con', dc: 40, onFail: { condition: 'poisoned', hours: 8 }, reason: 'a dart' });
    expect(dart('lira').outcome).toMatchObject({ condition: { applied: true } });
    expect(cast('maren', 'heroes-feast')).toEqual({ spell: 'heroes-feast', slotLevels: [6], targets: { ids: ['maren', 'lira', 'korg'], useful: ['maren', 'lira', 'korg'], max: 12 } });
    const before = game.views().map((view) => view.hpMax);
    const purse = game.character('maren').gp;
    game.command({ type: 'cast', actorId: 'maren', spell: 'heroes-feast' });
    expect(game.character('maren').gp).toBe(purse - 1000);
    const fed = game.views();
    for (const [index, view] of fed.entries()) {
      const bonus = view.hpMax - before[index]!;
      expect(bonus).toBeGreaterThanOrEqual(2);
      expect(bonus).toBeLessThanOrEqual(20);
      expect(view.hp).toBe(view.hpMax);
      expect(game.character(view.id).longEffects).toContainEqual({ id: 'heroes-feast', hpBonus: bonus, endsAt: 32 * 60 });
    }
    expect(game.character('lira').conditions ?? []).toEqual([]);
    // Nobody eats twice, and a poison that comes later finds no hold.
    expect(cast('maren', 'heroes-feast').targets!.useful).toEqual([]);
    expect(dart('korg').outcome).toMatchObject({ condition: { applied: false, immune: true } });
    expect(game.character('korg').conditions ?? []).toEqual([]);
    // The feast holds for a day: a Long Rest in it does not end it, the same hour of the next day does.
    game.longRest();
    expect(game.views().map((view) => [view.hp, view.hpMax])).toEqual(fed.map((view) => [view.hpMax, view.hpMax]));
    expect(game.character('lira').longEffects).toMatchObject([{ id: 'heroes-feast', endsAt: 32 * 60 }]);
    game.passTime(16 * 60);
    expect(game.views().map((view) => [view.hp, view.hpMax])).toEqual(before.map((hpMax) => [hpMax, hpMax]));
    expect(game.character('lira').longEffects).toEqual([]);
  });
});

describe('Goodberry', () => {
  it('fills the pack of its caster between fights too, until the day turns', () => {
    const { game, cast, slots } = table([['yaren', 3], ['lira', 3]], { yaren: ['goodberry'] });
    const berries = () => game.views().find((view) => view.id === 'yaren')!.inventory.find((entry) => entry.index === 'goodberry');
    expect(cast('yaren', 'goodberry')).toMatchObject({ spell: 'goodberry', slotLevels: [1, 2] });
    expect(cast('yaren', 'goodberry').narrative).toBeUndefined();
    const before = slots('yaren');
    game.command({ type: 'cast', actorId: 'yaren', spell: 'goodberry' });
    expect(slots('yaren')![0]).toBe(before![0]! - 1);
    // Nobody is hurt yet, so there is nobody to eat one.
    expect(berries()).toMatchObject({ name: 'Goodberry', count: 10, use: 'self', drinkers: [] });
    game.damage('yaren', 3, 'a fall');
    expect(berries()!.drinkers).toEqual(['yaren']);
    const hp = game.character('yaren').hp;
    game.command({ type: 'item', actorId: 'yaren', item: 'goodberry' });
    expect(game.character('yaren').hp).toBe(hp + 1);
    expect(berries()!.count).toBe(9);
    // A Long Rest in the day leaves them, midnight takes them.
    game.longRest();
    expect(berries()!.count).toBe(9);
    game.passTime(8 * 60);
    expect(berries()).toBeUndefined();
  });
});

describe('a spell in what a player says', () => {
  function seated() {
    const made = table([['maren', 3], ['lira', 3]]);
    const turns: string[] = [];
    const gm = async (game: Game) => {
      turns.push(buildTurnPrompt(game.log.recent(40), game).now);
      return { narration: 'Done.', suggestions: [], durationMs: 0, costUsd: 0 } as never;
    };
    const hub = new Hub(made.game, { id: 'p1', name: 'Table', members: [ada, bora] }, quiet, gm);
    const seats = { ada: new Seat(), bora: new Seat() };
    hub.connect(seats.ada as unknown as WebSocket, ada, 'maren');
    hub.connect(seats.bora as unknown as WebSocket, bora, 'lira');
    return { ...made, hub, seats, turns };
  }
  const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('is cast before the GM reads the words, and the GM is told it is done', async () => {
    const { game, seats, events, turns } = seated();
    game.damage('lira', 9, 'a fall');
    const from = events.length;
    seats.ada.say({ type: 'action', text: 'I kneel by Lira and cast Cure Wounds on her.', cast: { spell: 'cure-wounds', targets: ['lira'] } });
    await settled();
    expect(seats.ada.last('error')).toBeUndefined();
    expect(events.slice(from).map((event) => event.type)).toEqual(['player_action', 'combat', 'narration']);
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatch(/\[player ada, playing maren\] I kneel by Lira[^\n]*\n\[rules engine\] Maren casts Cure Wounds/);
    expect(turns[0]).toMatch(/Resolve the latest player action/);
    // The other player sees what happened, not what is left.
    expect(JSON.stringify(seats.bora.got.filter((message) => message.type === 'event'))).not.toMatch(/slotsLeft|"slots"/);
  });

  it('takes nothing of the message when the rules refuse the spell', async () => {
    const { game, seats, events, turns } = seated();
    const from = events.length;
    // Nobody is hurt.
    seats.ada.say({ type: 'action', text: 'I cast Cure Wounds.', cast: { spell: 'cure-wounds' } });
    // Lira casts nothing.
    seats.bora.say({ type: 'action', text: 'I cast Fireball.', cast: { spell: 'fireball' } });
    await settled();
    expect(seats.ada.last('error')).toMatchObject({ code: 'rule' });
    expect(seats.bora.last('error')).toMatchObject({ code: 'rule' });
    expect(events.slice(from)).toEqual([]);
    expect(turns).toEqual([]);
    // In a fight spells are cast on the character's turn.
    game.startCombat({ monsters: [{ monster: 'goblin-warrior' }] });
    seats.ada.say({ type: 'action', text: 'I cast Bless.', cast: { spell: 'bless' } });
    await settled();
    expect(turns).toEqual([]);
  });

  it('brings the GM in for a spell cast with the button that only the story can answer', async () => {
    const { game, seats, turns } = seated();
    game.damage('lira', 9, 'a fall');
    seats.ada.say({ type: 'command', command: { type: 'cast', actorId: 'maren', spell: 'cure-wounds', targets: ['lira'] } });
    await settled();
    expect(turns).toEqual([]);
    seats.ada.say({ type: 'command', command: { type: 'cast', actorId: 'maren', spell: 'light' } });
    await settled();
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatch(/\[rules engine\] Maren casts Light\. The rules engine applies nothing here/);
  });

  it('refuses a casting that is not a rule', () => {
    const { game } = table();
    expect(() => game.command({ type: 'cast', actorId: 'lira', spell: 'fireball' })).toThrow(RuleError);
  });
});
