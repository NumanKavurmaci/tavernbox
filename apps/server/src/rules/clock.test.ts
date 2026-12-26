import {
  BETWEEN_LONG_RESTS,
  DAY_MINUTES,
  FIRST_MINUTE,
  LONG_EFFECT_MINUTES,
  LONG_REST_MINUTES,
  TRANCE_MINUTES,
  clocked,
  longRest,
  longRestMinutes,
  midnightsBetween,
  seededRng,
  timeOfDay,
  timePasses,
  turnOfDay,
  DEFAULT_TABLE_RULES,
  type Character,
} from '@dnd/rules-engine';
import { loadScenario } from '@dnd/scenarios';
import type { GameEvent } from '@dnd/shared';
import { describe, expect, it } from 'vitest';
import { EventLog } from '../event-log.ts';
import { Game, type GameChange } from '../game.ts';
import { buildSystemPrompt, buildTurnPrompt } from '../gm/prompt.ts';
import { buildGmTools } from '../gm/tools.ts';
import { unsavedParty } from '../party-save.ts';
import { GameStore } from '../store.ts';
import { cast, content, d20s, hero, knowing, noDice } from './helpers.ts';

describe("the game's clock in the rules", () => {
  it('reads a minute as a day, an hour and a part of the day', () => {
    expect(timeOfDay(FIRST_MINUTE)).toEqual({ day: 1, hour: 8, minute: 0, part: 'morning' });
    expect(timeOfDay(12 * 60)).toMatchObject({ part: 'afternoon' });
    expect(timeOfDay(17 * 60 + 5)).toMatchObject({ hour: 17, minute: 5, part: 'evening' });
    expect(timeOfDay(21 * 60)).toMatchObject({ part: 'night' });
    expect(timeOfDay(DAY_MINUTES + 4 * 60 + 59)).toEqual({ day: 2, hour: 4, minute: 59, part: 'night' });
    expect(timeOfDay(DAY_MINUTES + 5 * 60)).toMatchObject({ day: 2, part: 'morning' });
    expect(midnightsBetween(FIRST_MINUTE, DAY_MINUTES - 1)).toBe(0);
    expect(midnightsBetween(FIRST_MINUTE, DAY_MINUTES)).toBe(1);
    expect(midnightsBetween(FIRST_MINUTE, 3 * DAY_MINUTES + 1)).toBe(3);
  });

  it('sets the clock on what lasts, once, and ends it when its time is over', () => {
    const tavi: Character = { ...hero('tavi', 5), longEffects: [{ id: 'mage-armor' }, { id: 'aid', hpBonus: 5 }, { id: 'inspired', die: 8 }] };
    const hpMax = tavi.hp;
    const now = FIRST_MINUTE;
    const set = clocked({ ...tavi, hp: hpMax + 5 }, now);
    expect(set.longEffects).toEqual([
      { id: 'mage-armor', endsAt: now + 8 * 60 },
      { id: 'aid', hpBonus: 5, endsAt: now + 8 * 60 },
      { id: 'inspired', die: 8, endsAt: now + 60 },
    ]);
    // What has its hour keeps it: nothing is set twice, and a character with nothing open is the same record.
    expect(clocked(set, now + 30)).toBe(set);
    expect(timePasses(set, now + 59, content)).toBe(set);
    const later = timePasses(set, now + 60, content);
    expect(later.longEffects.map((effect) => effect.id)).toEqual(['mage-armor', 'aid']);
    expect(later.hp).toBe(hpMax + 5);
    // The Hit Points Aid gave go with it.
    expect(timePasses(set, now + LONG_EFFECT_MINUTES.aid, content)).toMatchObject({ longEffects: [], hp: hpMax });
  });

  it('gives raised undead a day, and a day more from when the spell is cast again', () => {
    const maren: Character = { ...hero('maren', 9), companions: [{ kind: 'undead', form: 'zombie', nth: 1, untilRest: true }, { kind: 'familiar', form: 'owl' }] };
    const set = clocked(maren, 100);
    expect(set.companions).toEqual([{ kind: 'undead', form: 'zombie', nth: 1, untilRest: true, endsAt: 100 + DAY_MINUTES }, { kind: 'familiar', form: 'owl' }]);
    const again = clocked({ ...set, companions: [{ ...set.companions![0]!, renewed: true }, set.companions![1]!] }, 900);
    expect(again.companions![0]).toEqual({ kind: 'undead', form: 'zombie', nth: 1, untilRest: true, endsAt: 900 + DAY_MINUTES });
    expect(timePasses(again, 900 + DAY_MINUTES - 1, content)).toBe(again);
    expect(timePasses(again, 900 + DAY_MINUTES, content).companions).toEqual([{ kind: 'familiar', form: 'owl' }]);
    expect(timePasses({ ...again, companions: [again.companions![0]!] }, 900 + DAY_MINUTES, content)).not.toHaveProperty('companions');
  });

  it('lets a Long Rest keep what outlasts it where a clock runs, and end everything where none does', () => {
    const fed: Character = { ...hero('lira', 5), longEffects: [{ id: 'heroes-feast', hpBonus: 9, endsAt: 2000 }, { id: 'mage-armor', endsAt: 900 }, { id: 'death-ward' }] };
    const rested = longRest(fed, content, seededRng(1), undefined, 960).character;
    expect(rested.longEffects).toEqual([{ id: 'heroes-feast', hpBonus: 9, endsAt: 2000 }]);
    expect(rested.hp).toBe(hero('lira', 5).hp + 9);
    expect(longRest(fed, content, seededRng(1)).character).toMatchObject({ longEffects: [], hp: hero('lira', 5).hp });
  });

  it('takes eight hours for a Long Rest, four where every sleeper has Trance', () => {
    expect(longRestMinutes([hero('suna', 3)], content)).toBe(TRANCE_MINUTES);
    expect(longRestMinutes([hero('suna', 3), hero('lira', 3)], content)).toBe(LONG_REST_MINUTES);
    expect(longRestMinutes([], content)).toBe(LONG_REST_MINUTES);
  });
});

describe("the game's clock at the table", () => {
  function table() {
    const save = unsavedParty();
    const log = new EventLog(save);
    const store = new GameStore(save);
    const game = new Game({ log, rng: seededRng(4), store, seedParty: true, language: 'en' });
    const events: GameEvent[] = [];
    log.subscribe((event) => events.push(event));
    const changes: GameChange[] = [];
    game.subscribe((change) => changes.push(change));
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await buildGmTools(game).find((entry) => entry.name === name)!.handler(args as never, {} as never);
      return { text: (result.content[0] as { text: string }).text, failed: result.isError === true };
    };
    const inner = game as unknown as { put(character: Character): void };
    /** Tavi of the ready-made party, with Mage Armor prepared and cast on herself. */
    const armored = (): void => {
      inner.put(knowing(game.character('tavi'), 'mage-armor'));
      game.command(cast('tavi', 'mage-armor', { targets: ['tavi'] }));
    };
    const ac = (): number => game.views().find((view) => view.id === 'tavi')!.armorClass;
    return { game, store, log, events, changes, call, armored, ac };
  }

  it('begins on the morning of the first day and keeps the hour with the party', () => {
    const { game, store, log, changes } = table();
    expect(game.timeView()).toEqual({ day: 1, hour: 8, minute: 0, part: 'morning' });
    expect(game.passTime(0)).toEqual([]);
    expect(changes).toEqual([]);
    game.passTime(9 * 60 + 30);
    expect(changes).toEqual(['time']);
    expect(game.timeView()).toEqual({ day: 1, hour: 17, minute: 30, part: 'evening' });
    expect(buildTurnPrompt([], game).now).toContain('\n\nIt is day 1, 17:30 (evening).\n\n');
    // The same party opened again goes on from that hour.
    expect(new Game({ log, rng: seededRng(4), store, language: 'en' }).timeView()).toMatchObject({ day: 1, hour: 17, minute: 30 });
  });

  it('moves an hour with a Short Rest and eight with a Long Rest, and asks for sixteen hours between two Long Rests', () => {
    const { game } = table();
    game.shortRest();
    expect(game.timeView()).toEqual({ day: 1, hour: 9, minute: 0, part: 'morning' });
    game.longRest();
    expect(game.timeView()).toEqual({ day: 1, hour: 17, minute: 0, part: 'evening', longRestIn: BETWEEN_LONG_RESTS });
    expect(buildTurnPrompt([], game).now).toContain('It is day 1, 17:00 (evening). A Long Rest can begin in 16 h.');
    expect(() => game.longRest()).toThrow('No Long Rest can begin yet: the party finished one 0 min ago, and 16 hours lie between two (16 h to go).');
    game.passTime(10 * 60);
    expect(() => game.longRest()).toThrow('the party finished one 10 h ago, and 16 hours lie between two (6 h to go). It is day 2, 03:00 (night).');
    // Too little time told with the rest is refused as well, and the clock stays where it was.
    expect(() => game.longRest(5 * 60 + 59)).toThrow('(1 min to go)');
    expect(game.timeView()).toMatchObject({ day: 2, hour: 3, longRestIn: 6 * 60 });
    expect(() => game.shortRest()).not.toThrow();
    expect(() => game.longRest(5 * 60)).not.toThrow();
    expect(game.timeView()).toEqual({ day: 2, hour: 17, minute: 0, part: 'evening', longRestIn: BETWEEN_LONG_RESTS });
  });

  it('lets the hours to the next Long Rest go by over a party that is down to the last', () => {
    const { game } = table();
    game.longRest();
    for (const { id } of game.party.slice(1)) game.damage(id, game.character(id).hp, 'a fall');
    // One is still up: the party waits as ever.
    expect(() => game.longRest()).toThrow('No Long Rest can begin yet');
    const [last] = game.party;
    game.damage(last!.id, last!.hp, 'a fall');
    expect(game.party.every(({ hp }) => hp === 0)).toBe(true);
    game.longRest();
    expect(game.timeView()).toMatchObject({ day: 2, hour: 16, longRestIn: BETWEEN_LONG_RESTS });
    expect(game.views().every(({ hp, hpMax, dead }) => hp === hpMax && !dead)).toBe(true);
  });

  it('ends Mage Armor eight hours after it was cast, whatever the party did in them', () => {
    const { game, armored, ac } = table();
    const tavi = 'tavi';
    const bare = ac();
    game.passTime(45);
    armored();
    expect(ac()).toBeGreaterThan(bare);
    game.shortRest();
    game.passTime(6 * 60 + 59);
    expect(game.character(tavi).longEffects).toEqual([{ id: 'mage-armor', endsAt: FIRST_MINUTE + 45 + 8 * 60 }]);
    expect(ac()).toBeGreaterThan(bare);
    game.passTime(1);
    expect(game.character(tavi).longEffects).toEqual([]);
    expect(ac()).toBe(bare);
  });

  it('keeps the hour an effect runs out at through a fight', () => {
    const { game, armored } = table();
    const tavi = 'tavi';
    armored();
    game.passTime(60);
    const set = game.character(tavi).longEffects;
    expect(set).toEqual([{ id: 'mage-armor', endsAt: FIRST_MINUTE + 8 * 60 }]);
    game.startCombat({ monsters: [{ monster: 'goblin-warrior' }] });
    while (game.rollRequest()?.kind === 'initiative') game.answerRoll(game.rollRequest()!.characterId, true);
    game.endCombat('party');
    expect(game.character(tavi).longEffects).toEqual(set);
  });

  it('lets the GM say how long a way took or a wait lasted, outside a fight', async () => {
    const { game, call, changes } = table();
    game.startScenario('salt-and-seal');
    const [first, second] = loadScenario('salt-and-seal').locations;
    const moved = await call('move_party', { location: second!.id, minutes: 90 });
    expect(moved.text).toContain(`(${second!.id}). It is day 1, 09:30 (morning).`);
    // Without it the clock stands, and the result says nothing of the hour.
    expect((await call('move_party', { location: first!.id })).text).not.toContain('It is day');
    expect(game.timeView()).toMatchObject({ hour: 9, minute: 30 });
    // The place the party is in already: only time goes by.
    expect((await call('move_party', { location: first!.id, minutes: 30 })).text).toContain('It is day 1, 10:00 (morning).');
    expect(changes.filter((change) => change === 'time')).toHaveLength(2);
    const rest = buildGmTools(game).find((entry) => entry.name === 'rest')!;
    expect(rest.inputSchema).toHaveProperty('minutes');
    game.startCombat({ monsters: [{ monster: 'goblin-warrior' }] });
    expect(await call('move_party', { location: second!.id, minutes: 10 })).toMatchObject({ failed: true, text: expect.stringContaining('A way that takes time is not possible in the middle of a fight') });
    expect(game.timeView()).toMatchObject({ hour: 10, minute: 0 });
  });
});

describe('food and water, where the table counts them', () => {
  const counted = { ...DEFAULT_TABLE_RULES, provisions: true };
  const packed = (...inventory: Array<[string, number]>): Character => ({ ...hero('lira', 3), inventory: inventory.map(([index, count]) => ({ index, count })) });
  const count = (character: Character, index: string): number => character.inventory.find((item) => item.index === index)?.count ?? 0;

  it('asks nothing of a table that does not count', () => {
    const lira = packed(['longsword', 1]);
    expect(turnOfDay(lira, content, noDice)).toEqual({ character: lira, lingering: [] });
    expect(turnOfDay(lira, content, noDice).character).toBe(lira);
  });

  it('has a character eat one Rations a day and drink where it carries a Waterskin', () => {
    const day = turnOfDay(packed(['rations', 2], ['waterskin', 1]), content, noDice, counted);
    expect(day).not.toHaveProperty('went');
    expect([count(day.character, 'rations'), count(day.character, 'waterskin')]).toEqual([1, 1]);
    const next = turnOfDay(day.character, content, noDice, counted);
    expect(next.character.inventory).toEqual([{ index: 'waterskin', count: 1 }]);
    expect(next).not.toHaveProperty('went');
  });

  it('eats a Goodberry before the Rations, and midnight takes the berries that are left', () => {
    const day = turnOfDay(packed(['rations', 2], ['goodberry', 4], ['waterskin', 1]), content, noDice, counted);
    expect(day).not.toHaveProperty('went');
    expect(day.character.inventory).toEqual([{ index: 'rations', count: 2 }, { index: 'waterskin', count: 1 }]);
    // The berries go with the day at any table.
    expect(turnOfDay(packed(['goodberry', 4]), content, noDice).character.inventory).toEqual([]);
  });

  it('opens an equipment pack for what is in it', () => {
    const day = turnOfDay(packed(['explorers-pack', 1], ['longsword', 1]), content, noDice, counted);
    expect(day).not.toHaveProperty('went');
    expect(count(day.character, 'explorers-pack')).toBe(0);
    expect(day.character.inventory).toEqual(expect.arrayContaining([{ index: 'rations', count: 9 }, { index: 'waterskin', count: 1 }, { index: 'torch', count: 10 }, { index: 'longsword', count: 1 }]));
    // A pack with neither stays tied up.
    expect(count(turnOfDay(packed(['scholars-pack', 1]), content, d20s([20]), counted).character, 'scholars-pack')).toBe(1);
  });

  it('asks for a DC 10 Constitution save on a day without food, and gives Exhaustion without one from the fifth day', () => {
    const bare = packed(['waterskin', 1]);
    const held = turnOfDay(bare, content, d20s([19]), counted);
    expect(held.went).toEqual({ food: { days: 1, save: { natural: 19, total: 23, success: true } } });
    expect(held.character).toMatchObject({ hunger: 1 });
    expect(held.character).not.toHaveProperty('exhaustion');
    const failed = turnOfDay(held.character, content, d20s([2]), counted);
    expect(failed.went).toMatchObject({ food: { days: 2, save: { success: false } }, exhaustion: 1 });
    expect(failed.character).toMatchObject({ hunger: 2, exhaustion: 1 });
    // No dice on the fifth day: the level comes by itself.
    const starving = turnOfDay({ ...failed.character, hunger: 4 }, content, noDice, counted);
    expect(starving.went).toEqual({ food: { days: 5 }, exhaustion: 2 });
    // Food ends the count.
    const fed = turnOfDay({ ...starving.character, inventory: [{ index: 'rations', count: 1 }, { index: 'waterskin', count: 1 }] }, content, noDice, counted);
    expect(fed.character).not.toHaveProperty('hunger');
    expect(fed.character.exhaustion).toBe(2);
  });

  it('gives a level of Exhaustion for a day without water, with no save', () => {
    const dry = turnOfDay(packed(['rations', 3]), content, noDice, counted);
    expect(dry.went).toEqual({ water: true, exhaustion: 1 });
    expect(dry.character).toMatchObject({ thirst: true, exhaustion: 1 });
    const both = turnOfDay(packed(), content, d20s([1]), counted);
    expect(both.went).toMatchObject({ food: { days: 1 }, water: true, exhaustion: 2 });
    // The sixth level kills.
    expect(turnOfDay({ ...packed(), exhaustion: 4 }, content, d20s([1]), counted)).toMatchObject({ went: { exhaustion: 6, dead: true }, character: { dead: true, hp: 0 } });
  });

  it('lets no Exhaustion leave over a Long Rest while the character goes without, and forgets it all at a table that stops counting', () => {
    const hungry: Character = { ...packed(['waterskin', 1]), hunger: 2, exhaustion: 2 };
    expect(longRest(hungry, content, seededRng(1), counted, 960).character.exhaustion).toBe(2);
    expect(longRest({ ...hungry, hunger: undefined }, content, seededRng(1), counted, 960).character.exhaustion).toBe(1);
    expect(longRest(hungry, content, seededRng(1), DEFAULT_TABLE_RULES, 960).character.exhaustion).toBe(1);
    const freed = turnOfDay({ ...hungry, thirst: true }, content, noDice).character;
    expect(freed).not.toHaveProperty('hunger');
    expect(freed).not.toHaveProperty('thirst');
  });

  it('is played at the table: midnight is told, and the sheet and the GM show who goes without', () => {
    const save = unsavedParty();
    const log = new EventLog(save);
    const game = new Game({ log, rng: seededRng(4), store: new GameStore(save), seedParty: true, language: 'en' });
    const events: GameEvent[] = [];
    log.subscribe((event) => events.push(event));
    const view = (id: string) => game.views().find((entry) => entry.id === id)!;
    const has = (id: string, index: string): number => view(id).inventory.find((item) => item.index === index)?.count ?? 0;
    // A night at a table that does not count: nothing is eaten, nothing is said.
    expect(buildSystemPrompt(game)).not.toContain('counts food and water');
    expect(game.passTime(16 * 60)).toEqual([]);
    expect(has('lira', 'dungeoneer-pack')).toBe(1);
    game.changeSettings({ ...game.settingsView().current, provisions: true });
    expect(buildSystemPrompt(game)).toContain("This table counts food and water. At each midnight of the game's clock");
    // Lira's and Doran's packs hold Rations and a Waterskin, Maren's only Rations, Tavi's neither.
    const told = game.passTime(24 * 60);
    expect([has('lira', 'rations'), has('doran', 'rations'), has('maren', 'rations')]).toEqual([9, 4, 6]);
    expect(told).toHaveLength(2);
    expect(told[0]).toMatch(/^Maren went the day without water\. Exhaustion 1\.$/);
    expect(told[1]).toMatch(/^Tavi went the day without food and water; (made|failed) the Constitution saving throw against the hunger\. Exhaustion [12]\.$/);
    expect(events.filter((event) => event.type === 'character').map((event) => event.kind)).toEqual(['condition', 'condition']);
    expect(view('maren')).toMatchObject({ thirst: true, exhaustion: 1 });
    expect(view('tavi')).toMatchObject({ hunger: 1, thirst: true });
    expect(view('lira')).not.toHaveProperty('hunger');
    expect(buildTurnPrompt([], game).now).toMatch(/- Tavi: \d+\/\d+ Hit Points; Exhaustion [12]; 1 day without food; without water;/);
  });

  it("puts a day's Rations in every pack with Create Food and Water", () => {
    const save = unsavedParty();
    const game = new Game({ log: new EventLog(save), rng: seededRng(4), store: new GameStore(save), language: 'en' });
    const maren = game.createCharacter(knowing(hero('maren', 5), 'create-food-and-water').build).id;
    const lira = game.createCharacter(hero('lira', 5).build).id;
    const rations = (id: string): number => game.character(id).inventory.find((item) => item.index === 'rations')?.count ?? 0;
    const before = [rations(maren), rations(lira)];
    const offered = game.views().find((view) => view.id === maren)!.casts!.find((entry) => entry.spell === 'create-food-and-water')!;
    expect(offered).toMatchObject({ slotLevels: [3], targets: { ids: [maren, lira], max: 15 } });
    expect(offered.narrative).toBeUndefined();
    game.command({ type: 'cast', actorId: maren, spell: 'create-food-and-water' });
    expect([rations(maren), rations(lira)]).toEqual(before.map((had) => had + 1));
    // What else was in the packs is as it was.
    expect(game.character(lira).inventory.filter((item) => item.count < 1)).toEqual([]);
  });
});
