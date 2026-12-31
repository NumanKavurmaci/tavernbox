import { seededRng, type Encounter } from '@dnd/rules-engine';
import { DEFAULT_TABLE_SETTINGS, tableSettings, type GameEvent, type TableSettings } from '@dnd/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { EventLog } from './event-log.ts';
import { Game } from './game.ts';
import { PartySave, unsavedParty } from './party-save.ts';
import { refusal } from './refusals.ts';
import { hero, type HeroId } from './rules/helpers.ts';
import type { Language } from '@dnd/srd-data';
import { Hub } from './hub.ts';
import type { WebSocket } from 'ws';
import { Seat, ada, quiet } from './seats.ts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from './app.ts';
import { joinParty, newParty, newPlayer } from './test-client.ts';
import { GameStore } from './store.ts';

/** The spell components rule at the table: S1 to S4, S10, S11, M16 and R3, R8 to R10 of its plan. */

const set = (changes: Partial<TableSettings>): TableSettings => ({ ...DEFAULT_TABLE_SETTINGS, ...changes });
const ON = set({ spellComponents: true });

function table(options: { heroes?: Array<[HeroId, number]>; settings?: TableSettings; save?: ReturnType<typeof unsavedParty>; language?: Language } = {}) {
  const save = options.save ?? unsavedParty();
  const log = new EventLog(save);
  const store = new GameStore(save);
  const game = new Game({ log, rng: seededRng(4), store, language: options.language ?? 'en' });
  game.attended = () => true;
  const events: GameEvent[] = [];
  log.subscribe((event) => events.push(event));
  if (options.settings) game.changeSettings(options.settings);
  /** The same table after the server was stopped and started: from what is saved, as JSON. */
  const reopened = (from: (state: Record<string, unknown>) => Record<string, unknown> = (state) => state) => {
    const state = Object.fromEntries((store as unknown as { state: Map<string, unknown> }).state);
    const saved = JSON.parse(JSON.stringify({ state: from(state), characters: game.views().map(({ id }) => ({ uid: id, ownerId: null, character: game.character(id) })) }));
    return table({ save: new PartySave({ query: async () => [], batch: async () => {}, close: async () => {} } as never, 'p1', { ...saved, events: [], adventure: null }) });
  };
  for (const [id, level] of options.heroes ?? []) game.createCharacter(hero(id, level).build);
  const view = (id: string) => game.views().find((entry) => entry.id === id)!;
  const told = () => events.flatMap((event) => (event.type === 'character' ? [event.text] : []));
  const has = (id: string, index: string): number => game.character(id).inventory.filter((item) => item.index === index).reduce((sum, item) => sum + item.count, 0);
  const strip = (id: string, ...indexes: string[]) => { game.character(id).inventory = game.character(id).inventory.filter((item) => !indexes.includes(item.index)); };
  return { game, events, reopened, view, told, has, strip };
}
const fighting = (game: Game): Encounter => (game as unknown as { encounter: Encounter }).encounter;
function begin(game: Game): void {
  game.startCombat({ monsters: [{ monster: 'goblin-warrior', count: 2 }] });
  while (game.rollRequest()?.kind === 'initiative') game.answerRoll(game.rollRequest()!.characterId, true);
}

/** Ends the turns of the others until it is this character's. */
function until(game: Game, id: string): void {
  for (let guard = 0; guard < 40 && game.combatView()?.currentId !== id; guard += 1) {
    // An enemy's turn can wait for a roll of a player's.
    const roll = game.rollRequest();
    if (roll) game.answerRoll(roll.characterId, true);
    else game.command({ type: 'end_turn', actorId: game.combatView()!.currentId });
  }
  expect(game.combatView()?.currentId).toBe(id);
}
const offered = (game: Game): string[] => game.combatView()!.options!.spells.map((spell) => spell.spell);

describe('the setting', () => {
  it('S1, R8: is off at a new table, and at one saved before there was such a rule', () => {
    expect(table().game.settingsView().current.spellComponents).toBe(false);
    const { spellComponents: _new, ...old } = DEFAULT_TABLE_SETTINGS;
    expect(tableSettings(old).spellComponents).toBe(false);
    expect(tableSettings({ ...old, spellComponents: 'yes' }).spellComponents).toBe(false);
    const again = table({ heroes: [['tavi', 5]] }).reopened((state) => ({ ...state, settings: old }));
    expect(again.game.settingsView()).toEqual({ current: DEFAULT_TABLE_SETTINGS, pending: null });
  });

  it('S3: counts from the end of the fight when it is changed during one', () => {
    const { game, view } = table({ heroes: [['tavi', 5], ['lira', 5]] });
    begin(game);
    expect(game.changeSettings(ON)).toMatchObject({ current: { spellComponents: false }, pending: { spellComponents: true } });
    expect(Object.values(fighting(game).combatants).every((c) => c.kit === undefined)).toBe(true);
    game.endCombat('party');
    expect(game.settingsView()).toEqual({ current: ON, pending: null });
    expect(view('tavi').inventory.some((item) => item.casting)).toBe(true);
  });

  it('S4: tells whoever has nothing to cast with, as it begins and not again', () => {
    const { game, told, strip } = table({ heroes: [['tavi', 5], ['kaan', 5], ['lira', 5]] });
    strip('kaan', 'crystal');
    const before = told().length;
    game.changeSettings(ON);
    game.changeSettings({ ...ON, tone: 'dark' });
    expect(told().slice(before)).toEqual(['Spells ask for their components at this table now. Kaan carries neither a Spellcasting Focus nor a Component Pouch, and cannot cast the spells that need one until it has either.']);
    expect(game.character('kaan').inventory.some((item) => item.index === 'crystal')).toBe(false);
  });

  it('R3, R5: leaves no trace while it is off, and whoever has empty pockets casts', () => {
    const { game, view, strip } = table({ heroes: [['tavi', 5]] });
    strip('tavi', 'quarterstaff', 'spellbook', 'crystal', 'component-pouch');
    expect(view('tavi').inventory.every((item) => item.casting === undefined)).toBe(true);
    expect(view('tavi')).not.toHaveProperty('lacking');
    begin(game);
    until(game, 'tavi');
    expect(offered(game)).toContain('fireball');
    expect(JSON.stringify([fighting(game), game.combatView(), game.views()])).not.toMatch(/"(kit":\{|hands":|handled":|swap":|lacking":)/);
  });
});

describe('a table that plays with components', () => {
  it('M16: a spell cast between fights, or in a message to the Game Master, uses up its component and no gold', async () => {
    const { game, has, view } = table({ heroes: [['maren', 10], ['lira', 5]], settings: ON });
    game.giveItems('maren', [{ index: 'diamond-500', count: 2 }], 2000);
    const purse = game.character('maren').gp;
    game.damage('lira', 400, 'a dragon');
    game.command({ type: 'cast', actorId: 'maren', spell: 'raise-dead', targets: ['lira'] });
    expect(game.character('lira').dead).toBe(false);
    expect(has('maren', 'diamond-500')).toBe(1);

    game.damage('lira', 400, 'a dragon');
    const hub = new Hub(game, { id: 'p1', name: 'Table', members: [ada] }, quiet, async () => ({ narration: 'Done.', suggestions: [], durationMs: 0, costUsd: 0 }) as never);
    const seat = new Seat();
    hub.connect(seat as unknown as WebSocket, ada, 'maren');
    const say = async () => {
      seat.say({ type: 'action', text: 'I raise Lira.', cast: { spell: 'raise-dead', targets: ['lira'] } });
      await new Promise((resolve) => setTimeout(resolve, 0));
    };
    await say();
    expect(seat.last('error')).toBeUndefined();
    expect(game.character('lira').dead).toBe(false);
    expect(has('maren', 'diamond-500')).toBe(0);
    expect(view('maren').lacking).toContainEqual(expect.objectContaining({ spell: 'raise-dead', code: 'no-material' }));

    // With the last one gone the message is not taken, whatever the purse holds.
    game.damage('lira', 400, 'a dragon');
    await say();
    expect(seat.last('error')).toMatchObject({ code: 'rule' });
    expect(game.character('lira').dead).toBe(true);
    expect(game.character('maren').gp).toBe(purse);
  });

  it('a diamond bought at a temple brings a companion back in the middle of a fight', () => {
    const { game, has } = table({ heroes: [['maren', 5], ['lira', 5]], settings: ON });
    game.giveItems('maren', [], 300);
    game.showWares('Mirza', { kind: 'temple' });
    game.buy('maren', 'diamond-300');
    const purse = game.character('maren').gp;
    begin(game);
    until(game, 'maren');
    const { lira } = fighting(game).combatants;
    const { x, y } = fighting(game).combatants.maren!.at!;
    Object.assign(lira!, { hp: 0, dead: true, at: { x: x + 1, y } });
    game.command({ type: 'cast', actorId: 'maren', spell: 'revivify', slotLevel: 3, targets: ['lira'] });
    expect(fighting(game).combatants.lira).toMatchObject({ dead: false, hp: 1 });
    expect(fighting(game).combatants.maren!.kit).toMatchObject({ held: [], bag: { 'diamond-300': 0 } });
    game.endCombat('party');
    expect([has('maren', 'diamond-300'), game.character('maren').gp]).toEqual([0, purse]);
  });

  it('S10: goes on after a restart with the setting, the components and what is in hand', () => {
    const first = table({ heroes: [['maren', 5], ['lira', 5]], settings: ON });
    first.game.giveItems('maren', [{ index: 'diamond-300', count: 2 }]);
    begin(first.game);
    until(first.game, 'maren');
    first.game.command({ type: 'cast', actorId: 'maren', spell: 'cure-wounds', slotLevel: 1, targets: ['maren'] });
    const kit = fighting(first.game).combatants.maren!.kit!;
    expect(kit).toMatchObject({ held: [], bag: { 'diamond-300': 2 } });
    const again = first.reopened();
    expect(again.game.settingsView().current.spellComponents).toBe(true);
    expect(fighting(again.game).combatants.maren!.kit).toEqual(kit);
    expect(again.game.combatView()).toEqual(first.game.combatView());
    expect(again.has('maren', 'diamond-300')).toBe(2);
    // The next turn finds the mace in hand again.
    again.game.command({ type: 'end_turn', actorId: 'maren' });
    until(again.game, 'maren');
    expect(offered(again.game)).toContain('bless');
  });

  it('R9, R10: a fight and a character saved before the rule go on without it', () => {
    const first = table({ heroes: [['tavi', 5], ['lira', 5]] });
    begin(first.game);
    const again = first.reopened((state) => { const { spellComponents: _new, ...old } = DEFAULT_TABLE_SETTINGS; return { ...state, settings: old }; });
    until(again.game, 'tavi');
    expect(offered(again.game)).toContain('fireball');
    again.game.command({ type: 'end_turn', actorId: 'tavi' });
    again.game.endCombat('party');
    // The rule that begins now finds the old character's pack as it is.
    again.game.changeSettings(ON);
    expect(again.view('tavi').inventory.some((item) => item.casting?.focus)).toBe(true);
  });

  it('S11: says each refusal in Turkish', () => {
    const { game, strip } = table({ heroes: [['maren', 5], ['kaan', 5]], settings: ON });
    begin(game);
    until(game, 'maren');
    const refused = (command: Parameters<Game['command']>[0]): string | undefined => {
      try {
        game.command(command);
      } catch (error) {
        return refusal('tr', (error as Error).message, (error as { code?: string }).code);
      }
      return undefined;
    };
    expect(refused({ type: 'cast', actorId: 'maren', spell: 'revivify', slotLevel: 3, targets: ['kaan'] })).toBe('Revivify için gereken malzeme Maren üzerinde yok: elmas (300 GP).');
    fighting(game).combatants.maren!.turn.handled = true;
    expect(refused({ type: 'cast', actorId: 'maren', spell: 'cure-wounds', slotLevel: 1, targets: ['maren'] })).toBe('Cure Wounds için boş bir el gerekir, Maren iki elini de kullanıyor.');
    game.endCombat('party');
    strip('kaan', 'crystal');
    begin(game);
    until(game, 'kaan');
    expect(refused({ type: 'cast', actorId: 'kaan', spell: 'fly', slotLevel: 3, targets: ['kaan'] })).toBe('Fly için büyü odağı ya da Component Pouch gerekir, Kaan üzerinde ikisi de yok.');
  });
});

describe('the setting over HTTP', () => {
  const cleanUp: Array<() => Promise<unknown>> = [];
  afterEach(async () => {
    for (const step of cleanUp.splice(0).reverse()) await step();
  });
  it('S2: is the founder\'s to change, and everybody sees it', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'dnd-'));
    cleanUp.push(async () => rmSync(folder, { recursive: true, force: true }));
    const app = await buildApp({ database: join(folder, 'dnd.db'), webOrigins: [], logger: false });
    cleanUp.push(() => app.close());
    const [host, guest] = [await newPlayer(app, 'ada'), await newPlayer(app, 'bora')];
    const party = await newParty(host);
    await joinParty(host, guest, party);
    await expect(guest.call('POST', `/api/parties/${party}/settings`, ON)).rejects.toThrow('not-founder');
    expect(await host.call('POST', `/api/parties/${party}/settings`, ON)).toEqual({ current: ON, pending: null });
    const home = await guest.call<{ parties: Array<{ id: string; settings: { current: TableSettings } }> }>('GET', '/api/me');
    expect(home.parties.find((entry) => entry.id === party)!.settings.current.spellComponents).toBe(true);
  });
});
