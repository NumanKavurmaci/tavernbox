import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { seededRng, type Encounter, type Rng } from '@dnd/rules-engine';
import { DEFAULT_TABLE_SETTINGS, tableSettings, type AccountHome, type GameEvent, type TableSettings, type TableSettingsView } from '@dnd/shared';
import { loadScenario, scenarioIds } from '@dnd/scenarios';
import type { WebSocket } from 'ws';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.ts';
import { EventLog } from './event-log.ts';
import { Game, type GameChange } from './game.ts';
import { buildSystemPrompt, buildTurnPrompt } from './gm/prompt.ts';
import { buildGmTools, gmToolNames } from './gm/tools.ts';
import { Hub } from './hub.ts';
import { PartySave, unsavedParty } from './party-save.ts';
import { hero, knowing, type HeroId } from './rules/helpers.ts';
import { SAMPLE_BUILDS } from './sample-party.ts';
import { Seat, ada, bora, fight, move, quiet } from './seats.ts';
import { GameStore } from './store.ts';
import { joinParty, newParty, newPlayer } from './test-client.ts';

/**
 * How a table plays is its founder's to choose. The choices are saved with
 * the party, count from the end of a fight when they are made during one,
 * and a table that never chose plays as the game always did.
 */

const set = (changes: Partial<TableSettings>): TableSettings => ({ ...DEFAULT_TABLE_SETTINGS, ...changes });

function table(options: { rng?: Rng; save?: ReturnType<typeof unsavedParty>; heroes?: Array<[HeroId, number]>; settings?: Partial<TableSettings> } = {}) {
  const save = options.save ?? unsavedParty();
  const log = new EventLog(save);
  const store = new GameStore(save);
  const game = new Game({ log, rng: options.rng ?? seededRng(2), store, language: 'en' });
  game.attended = () => true;
  const events: GameEvent[] = [];
  log.subscribe((event) => events.push(event));
  const changes: GameChange[] = [];
  game.subscribe((change) => changes.push(change));
  if (options.settings) game.changeSettings(set(options.settings));
  for (const [id, level] of options.heroes ?? []) game.createCharacter(hero(id, level).build);
  const lines = () => events.flatMap((event) => (event.type === 'combat' ? event.lines : event.type === 'character' ? [event.text] : []));
  return { game, events, changes, save, store, lines };
}

/** A save that keeps how the table plays, the way the database does, to open the game from again. */
function remembering() {
  const state: Record<string, unknown> = {};
  const db = {
    query: async () => [],
    batch: async (statements: ReadonlyArray<{ sql: string; params?: readonly unknown[] }>) => {
      for (const { sql, params = [] } of statements) {
        const key = String(params[1]);
        if (!key.startsWith('settings')) continue;
        if (sql.startsWith('INSERT INTO party_state')) state[key] = JSON.parse(String(params[2]));
        if (sql.startsWith('DELETE FROM party_state')) delete state[key];
      }
    },
    close: async () => {},
  };
  const open = () => new PartySave(db as never, 'p1', { characters: [], state: structuredClone(state), events: [], adventure: null });
  const save = open();
  /** The settings a game opened now would have. */
  const reopened = async (): Promise<TableSettingsView> => {
    await save.flush();
    return table({ save: open() }).game.settingsView();
  };
  /** What is saved right now. */
  const stored = async (): Promise<Record<string, unknown>> => {
    await save.flush();
    return structuredClone(state);
  };
  return { save, reopened, stored };
}

const goblins = { monsters: [{ monster: 'goblin-warrior', count: 2 }] };
/** A fight whose Initiative is rolled. */
function begun(game: Game): void {
  game.startCombat(goblins);
  while (game.rollRequest()?.kind === 'initiative') game.answerRoll(game.rollRequest()!.characterId, true);
}
const fighting = (game: Game): Encounter => (game as unknown as { encounter: Encounter }).encounter;

describe('the settings of a table', () => {
  it('are the game as it always was until the founder chooses otherwise', () => {
    const { game } = table();
    expect(game.settingsView()).toEqual({ current: DEFAULT_TABLE_SETTINGS, pending: null });
    // A table saved before a setting existed, or with something unreadable in one, plays that one by the default.
    expect(tableSettings({ defeat: 'deadly', finds: 'heaps', highGround: 'yes' })).toEqual(set({ defeat: 'deadly' }));
    expect(tableSettings(undefined)).toEqual(DEFAULT_TABLE_SETTINGS);
    expect(tableSettings({ abilityMethods: [] }).abilityMethods).toEqual(DEFAULT_TABLE_SETTINGS.abilityMethods);
  });

  it('count at once between fights, are told to the table and are saved with the party', async () => {
    const { save, reopened } = remembering();
    const { game, changes } = table({ save });
    expect(game.changeSettings(set({ tone: 'dark', finds: 'few' }))).toEqual({ current: set({ tone: 'dark', finds: 'few' }), pending: null });
    expect(changes).toEqual(['settings']);
    expect(await reopened()).toEqual({ current: set({ tone: 'dark', finds: 'few' }), pending: null });
  });

  it('play at standard speed until the founder chooses the fast one, a table from before the choice included', async () => {
    expect(DEFAULT_TABLE_SETTINGS.gameSpeed).toBe('standard');
    // A table saved before the setting existed keeps what it chose and plays at standard speed.
    const { gameSpeed: _unsaved, ...old } = set({ tone: 'dark' });
    const opened = new PartySave({ query: async () => [], batch: async () => {}, close: async () => {} } as never, 'p1', { characters: [], state: { settings: old }, events: [], adventure: null });
    expect(table({ save: opened }).game.settingsView()).toEqual({ current: set({ tone: 'dark', gameSpeed: 'standard' }), pending: null });
    expect(tableSettings({ gameSpeed: 'ludicrous' }).gameSpeed).toBe('standard');
    const { save, reopened } = remembering();
    const { game, changes } = table({ save });
    expect(game.changeSettings(set({ gameSpeed: 'fast' }))).toEqual({ current: set({ gameSpeed: 'fast' }), pending: null });
    expect(changes).toEqual(['settings']);
    expect((await reopened()).current.gameSpeed).toBe('fast');
  });

  it('let the enemies speak unless the founder has them quieter, at a table from before the choice too', async () => {
    const { voices: _unsaved, ...old } = DEFAULT_TABLE_SETTINGS;
    expect(tableSettings(old).voices).toBe('speech');
    expect(tableSettings({ voices: 'song' }).voices).toBe('speech');
    const { save, reopened } = remembering();
    expect(table({ save }).game.changeSettings(set({ voices: 'sounds' })).current.voices).toBe('sounds');
    expect((await reopened()).current.voices).toBe('sounds');
  });

  it('wait for the end of a fight when they are changed during one, Initiative included', async () => {
    const { save, reopened, stored } = remembering();
    const { game, changes } = table({ save, heroes: [['doran', 3], ['maren', 3]] });
    game.startCombat(goblins);
    // Initiative is being rolled: the fight is on.
    expect(game.rollRequest()?.kind).toBe('initiative');
    const deadly = set({ defeat: 'deadly', highGround: false });
    expect(game.changeSettings(deadly)).toEqual({ current: DEFAULT_TABLE_SETTINGS, pending: deadly });
    while (game.rollRequest()?.kind === 'initiative') game.answerRoll(game.rollRequest()!.characterId, true);
    // Choosing again replaces what waits; choosing what is in force already leaves nothing waiting.
    expect(game.changeSettings(set({ tone: 'family' })).pending).toEqual(set({ tone: 'family' }));
    expect(game.changeSettings(DEFAULT_TABLE_SETTINGS)).toEqual({ current: DEFAULT_TABLE_SETTINGS, pending: null });
    game.changeSettings(deadly);
    // What waits is saved: the table can be closed and opened in the middle of the fight.
    expect(await stored()).toEqual({ 'settings-pending': deadly });
    changes.length = 0;
    game.endCombat('none');
    expect(game.settingsView()).toEqual({ current: deadly, pending: null });
    expect(changes).toContain('settings');
    expect(await reopened()).toEqual({ current: deadly, pending: null });
  });
});

describe('what the settings change in play', () => {
  it('leaves high ground out of a fight at a table that plays without it', () => {
    const { game } = table({ heroes: [['doran', 3]] });
    begun(game);
    expect(fighting(game)).not.toHaveProperty('levelGround');
    game.endCombat('none');
    game.changeSettings(set({ highGround: false }));
    begun(game);
    expect(fighting(game).levelGround).toBe(true);
  });

  it('counts arrows unless the table plays without Ammunition', () => {
    const { game } = table({ heroes: [['doran', 3]] });
    begun(game);
    expect(fighting(game).combatants.doran!.ammo).toEqual({ arrows: 20 });
    game.endCombat('none');
    game.changeSettings(set({ ammunition: 'free' }));
    begun(game);
    expect(fighting(game).combatants.doran).not.toHaveProperty('ammo');
    expect(tableSettings({ ammunition: 'plenty' }).ammunition).toBe('tracked');
  });

  it('keeps an enemy nobody sees off the map unless the table shows it as a shadow', () => {
    const { game } = table({ heroes: [['doran', 3]] });
    const stalker = () => {
      game.startCombat({ monsters: [{ monster: 'invisible-stalker' }] });
      while (game.rollRequest()?.kind === 'initiative') game.answerRoll(game.rollRequest()!.characterId, true);
      return game.combatView()!.combatants.find((c) => c.ref === 'invisible-stalker')!;
    };
    const hidden = stalker();
    expect(hidden).toMatchObject({ unseen: true, engaged: [] });
    expect(hidden).not.toHaveProperty('at');
    expect(hidden).not.toHaveProperty('feet');
    game.endCombat('none');
    game.changeSettings(set({ unseenFoes: 'shadow' }));
    expect(stalker()).toMatchObject({ unseen: true, at: { x: expect.any(Number), y: expect.any(Number) } });
    expect(tableSettings({ unseenFoes: 'fog' }).unseenFoes).toBe('hidden');
  });

  it('lets one character keep any number of called creatures unless the table limits them to four', () => {
    const { game } = table({ heroes: [['doran', 3]] });
    begun(game);
    expect(fighting(game)).not.toHaveProperty('controlLimit');
    game.endCombat('none');
    game.changeSettings(set({ controlledLimit: 4 }));
    begun(game);
    expect(fighting(game).controlLimit).toBe(4);
    expect(tableSettings({ controlledLimit: 7 }).controlledLimit).toBeNull();
  });

  it('lets one Long Rest follow another where the table set no limit, and says so to the GM', () => {
    const { game } = table({ heroes: [['doran', 3]] });
    game.longRest();
    expect(game.timeView().longRestIn).toBe(16 * 60);
    expect(() => game.longRest()).toThrow('No Long Rest can begin yet');
    expect(buildSystemPrompt(game)).not.toContain('between two Long Rests');
    game.changeSettings(set({ longRests: 'anytime' }));
    expect(game.timeView()).not.toHaveProperty('longRestIn');
    expect(buildSystemPrompt(game)).toContain('no time has to lie between two Long Rests');
    game.longRest();
    // Only the rest itself takes time: eight hours each.
    expect(game.timeView()).toMatchObject({ day: 2, hour: 0 });
    expect(tableSettings({ longRests: 'never' }).longRests).toBe('daily');
  });

  it('multiplies every gain of Experience Points by what the table chose, and nothing else', () => {
    const { game, lines } = table({ heroes: [['doran', 1], ['maren', 1], ['lira', 1]] });
    expect(tableSettings({}).xpMultiplier).toBe(1);
    expect(tableSettings({ xpMultiplier: 10 }).xpMultiplier).toBe(1);
    expect(game.awardXp(90, 'the bridge')).toBe('Each of 3 characters earns 30 XP.');
    game.changeSettings(set({ xpMultiplier: 1.5 }));
    expect(game.awardXp(100, 'the bridge')).toBe("Each of 3 characters earns 50 XP (this table's XP multiplier of ×1.5 is already in that number).");
    expect(lines().at(-1)).toBe('Lira gained 50 XP (the bridge).');
    expect(game.character('lira').xp).toBe(80);
    game.changeSettings(set({ xpMultiplier: 0.5 }));
    game.awardXp(90, 'the ford');
    expect(game.character('lira').xp).toBe(95);
    // A fight's Experience Points come the same way.
    game.changeSettings(set({ xpMultiplier: 3 }));
    begun(game);
    game.endCombat('party', 60);
    expect(game.character('lira').xp).toBe(95 + 60);
    // What a newcomer is given to keep up with the party is not a gain: it is not multiplied.
    game.removeCharacter('doran');
    expect(game.createCharacter({ ...SAMPLE_BUILDS.lira, name: 'Kestrel' }).xp).toBe(game.character('lira').xp);
  });

  it('lets the party search as often as the table chose', () => {
    const searches = (finds: TableSettings['finds']): number => {
      const { game } = table({ heroes: [['doran', 3]], settings: { finds } });
      for (let n = 0; n < 10; n += 1) {
        try {
          game.findItem('doran', 'a coin', `room ${n}`);
        } catch (error) {
          expect(String(error)).toMatch(/found enough for now/);
          return n;
        }
      }
      return 10;
    };
    expect([searches('few'), searches('normal'), searches('many')]).toEqual([1, 3, 6]);
  });

  it('holds as much Heroic Inspiration as the table allows', () => {
    const { game } = table({ heroes: [['doran', 3]], settings: { heroicInspirationLimit: 2 } });
    game.grantInspiration('doran');
    game.grantInspiration('doran');
    expect(() => game.grantInspiration('doran')).toThrow(/2 at most/);
  });

  it('leaves to the players the d20s the table chose', () => {
    const asked = (playerRolls: TableSettings['playerRolls']): string[] => {
      const { game } = table({ rng: seededRng(4), heroes: [['doran', 3], ['maren', 3]], settings: { playerRolls } });
      game.startCombat({ monsters: [{ monster: 'giant-spider', count: 2 }] });
      return [...new Set(fight(game).map((request) => request.roll))].sort();
    };
    expect(asked('none')).toEqual([]);
    const some = asked('saves-and-checks');
    expect(some.length).toBeGreaterThan(0);
    expect(some.filter((roll) => roll !== 'save' && roll !== 'check')).toEqual([]);
    expect(asked('all')).toEqual(expect.arrayContaining(['attack', 'initiative']));
  });

  it('makes a new character the way the table allows, and takes an old one as it is', () => {
    const { game } = table({ settings: { abilityMethods: ['point-buy'] } });
    const rolled = { ...SAMPLE_BUILDS.lira, abilityMethod: 'rolled' as const };
    expect(() => game.checkAbilityMethod(rolled, ada.id)).toThrow(/does not use the "rolled" way/);
    expect(() => game.checkAbilityMethod({ ...rolled, abilityMethod: 'point-buy' }, ada.id)).not.toThrow();
  });
});

describe('a lost fight', () => {
  /** One level 1 character against an ogre, fought until it is over. */
  const lost = (defeat: TableSettings['defeat'], seed: number) => {
    const made = table({ rng: seededRng(seed), heroes: [['doran', 1], ['lira', 1]], settings: { defeat, playerRolls: 'none' } });
    made.game.startCombat({ monsters: [{ monster: 'ogre', count: 2 }] });
    fight(made.game);
    const told = made.lines();
    return { ...made, after: told.slice(told.findIndex((line) => /the party was defeated/.test(line)) + 1) };
  };
  const SEEDS = [1, 2, 3, 4, 5, 6];

  it('leaves the fallen for someone to find at a table that plays rescue', () => {
    for (const seed of SEEDS) {
      const { game, after } = lost('rescue', seed);
      // Nothing more is rolled once the fight is lost.
      expect(after, `seed ${seed}`).toEqual([]);
      expect(game.party.some((character) => character.hp === 0), `seed ${seed}`).toBe(true);
    }
  });

  it('has the fallen roll their Death Saving Throws to the end at a table that plays it deadly', () => {
    const ends = new Set<string>();
    for (const seed of SEEDS) {
      const { game, events, after } = lost('deadly', seed);
      const saves = events.flatMap((event) => (event.type === 'combat' ? event.events : [])).filter((event) => event.type === 'death_save');
      for (const character of game.party) {
        const last = saves.findLast((event) => event.combatantId === character.id)?.result;
        // Dead, steady, or on its feet again: nobody is left between life and death.
        const end = character.dead ? 'dead' : character.hp > 0 ? 'up' : 'stable';
        if (end === 'stable') expect(last, `seed ${seed}, ${character.id}`).toBe('stable');
        if (last) expect(['dead', 'stable', 'revived'], `seed ${seed}, ${character.id}`).toContain(last);
        ends.add(end);
      }
      // The rolls are told with the defeat.
      expect(after.some((line) => /Death Saving Throw|died/.test(line)), `seed ${seed}`).toBe(true);
    }
    expect([...ends]).toEqual(expect.arrayContaining(['dead', 'stable']));
    expect(buildSystemPrompt(lost('deadly', 1).game)).toMatch(/A lost fight is lost: .* invent no rescuer/);
  });

  it('leaves those rolls to their players, and is not over until they are made', () => {
    let rolledAfter = 0;
    for (const seed of SEEDS) {
      const { game, lines } = table({ rng: seededRng(seed), heroes: [['doran', 1], ['lira', 1]], settings: { defeat: 'deadly' } });
      game.startCombat({ monsters: [{ monster: 'ogre', count: 2 }] });
      fight(game, (request) => {
        if (!lines().some((line) => /the party was defeated/.test(line))) return true;
        // The fight is lost and waits for the roll: nothing else goes on, and a change of the settings still waits.
        expect(request.roll, `seed ${seed}`).toBe('death');
        expect(game.inCombat).toBe(true);
        expect(game.changeSettings(set({ defeat: 'deadly', tone: 'dark' })).pending).not.toBeNull();
        rolledAfter += 1;
        return true;
      });
      expect(game.inCombat).toBe(false);
      if (game.settingsView().current.tone === 'dark') expect(game.settingsView().pending).toBeNull();
    }
    expect(rolledAfter).toBeGreaterThan(0);

    // A fight the GM ends over the players' heads asks nobody.
    const { game } = table({ rng: seededRng(4), heroes: [['doran', 1]], settings: { defeat: 'deadly' } });
    begun(game);
    fighting(game).combatants['doran']!.hp = 0;
    expect(game.endCombat('enemy').over).toMatchObject({ winner: 'enemy' });
    expect(game.rollRequest()).toBeNull();
    expect(game.inCombat).toBe(false);
    const doran = game.character('doran');
    expect(doran.dead || doran.hp > 0 || doran.deathSaves.successes === 0).toBe(true);
  });
});

describe('the tone of a table', () => {
  it('adds nothing to the GM\'s instructions unless the founder chose one', () => {
    const usual = buildSystemPrompt(table({ heroes: [['doran', 3]] }).game);
    expect(usual).not.toMatch(/This table's own rules/);
    const family = buildSystemPrompt(table({ heroes: [['doran', 3]], settings: { tone: 'family' } }).game);
    expect(family).toMatch(/This table's own rules, chosen by its host:\n- This table plays for all ages/);
    // Everything else reads as it did.
    expect(family.replace(/\n\nThis table's own rules[^\n]*\n- [^\n]*/, '')).toBe(usual);
    expect(buildSystemPrompt(table({ heroes: [['doran', 3]], settings: { tone: 'dark', defeat: 'deadly' } }).game)).toMatch(/- This table plays a dark tone[^\n]*\n- A lost fight is lost/);
  });
});

describe('a character that joins the party', () => {
  const newcomer = { ...SAMPLE_BUILDS.lira, name: 'Kestrel' };
  const party: Array<[HeroId, number]> = [['doran', 5], ['maren', 3], ['lira', 3]];

  it('has the Experience Points of the furthest character of the party, and levels up the usual way', () => {
    const { game, events, lines } = table({ heroes: party });
    const most = game.character('doran').xp;
    game.removeCharacter('lira');
    const kestrel = game.createCharacter(newcomer);
    expect(kestrel).toMatchObject({ xp: most, build: { level: 1 } });
    expect(game.views().find((view) => view.id === kestrel.id)!.canLevelUp).toBe(true);
    expect(lines().slice(-3)).toEqual(['Lira left the party.', 'Kestrel joined the party: level 1 Fighter.', `Kestrel gained ${most} XP to keep up with the party.`]);
    expect(events.at(-1)).toMatchObject({ type: 'character', kind: 'xp', characterId: kestrel.id, amount: most });
    // Whoever sits down after it keeps up too.
    expect(game.createCharacter({ ...newcomer, name: 'Wren' }).xp).toBe(most);
  });

  it('keeps up as well when nobody left before it, and levels up together with the others', () => {
    const { game } = table({ heroes: [['doran', 1]] });
    game.awardXp(250, 'a quest done alone');
    const kestrel = game.createCharacter(newcomer);
    expect(kestrel.xp).toBe(250);
    game.awardXp(100, 'a quest done together');
    expect(game.views().map((view) => [view.xp, view.canLevelUp])).toEqual([[300, true], [300, true]]);
  });

  it('keeps up when its player brings it from another party', () => {
    const { game } = table({ heroes: party });
    const saved = { uid: 'saved', ownerId: null, character: { ...hero('tavi', 1), xp: 40 } };
    expect(game.addCharacter(saved).xp).toBe(game.character('doran').xp);
  });

  it('starts as it was made in a party that has earned nothing yet', () => {
    const { game, lines } = table({ heroes: [['doran', 1]] });
    expect(game.createCharacter(newcomer).xp).toBe(0);
    expect(lines().at(-1)).toBe('Kestrel joined the party: level 1 Fighter.');
  });

  it('keeps what it has when that is more', () => {
    const { game, lines } = table({ heroes: party });
    game.removeCharacter('lira');
    const veteran = game.createCharacter(hero('tavi', 7).build);
    expect(veteran.xp).toBeGreaterThan(game.character('doran').xp);
    expect(veteran.xp).toBe(table({ heroes: [['tavi', 7]] }).game.character('tavi').xp);
    expect(lines().at(-1)).toMatch(/joined the party/);
  });

  it('has nobody to keep up with once the whole party has gone', () => {
    const { game } = table({ heroes: [['doran', 5]] });
    game.removeCharacter('doran');
    expect(game.createCharacter(newcomer).xp).toBe(0);
    expect(game.createCharacter({ ...newcomer, name: 'Wren' }).xp).toBe(0);
  });
});

describe('a character that has died', () => {
  const party: Array<[HeroId, number]> = [['doran', 3], ['maren', 3], ['lira', 3], ['tavi', 3]];
  const fallen = (settings: Partial<TableSettings> = {}) => {
    const made = table({ heroes: party, settings });
    made.game.damage('lira', 200, 'a rockfall');
    expect(made.game.character('lira').dead).toBe(true);
    return made;
  };
  const newcomer = { ...SAMPLE_BUILDS.lira, name: 'Kestrel' };
  const now = (game: Game): string => buildTurnPrompt(game.log.recent(40), game).now;

  it('gives its place to a new character of its player, who takes up its Experience Points', () => {
    const { game, lines } = fallen();
    const before = game.character('lira').xp;
    expect(before).toBeGreaterThan(0);
    // The party is full: a character that replaces nobody finds no seat.
    expect(() => game.createCharacter(newcomer)).toThrow(/party is full/);
    const kestrel = game.createCharacter(newcomer, null, 'lira');
    expect(game.party.map((character) => character.id)).toEqual(['doran', 'maren', 'tavi', kestrel.id]);
    expect(kestrel).toMatchObject({ dead: false, xp: before, build: { level: 1 } });
    expect(game.views().find((view) => view.id === kestrel.id)!.canLevelUp).toBe(true);
    expect(lines().slice(-3)).toEqual([
      'Lira is dead and gives up its place in the party to a new character.',
      'Kestrel joined the party: level 1 Fighter.',
      `Kestrel gained ${before} XP to keep up with the party.`,
    ]);
  });

  it('gives its place to one that keeps up with the furthest of the party, not only with the dead', () => {
    const { game } = table({ heroes: [['doran', 5], ['lira', 3]] });
    game.damage('lira', 200, 'a rockfall');
    const kestrel = game.createCharacter(newcomer, null, 'lira');
    expect(kestrel.xp).toBe(game.character('doran').xp);
    expect(kestrel.xp).toBeGreaterThan(900);
  });

  it('keeps its place while it lives, in a fight, and from another player', () => {
    const { game } = fallen();
    expect(() => game.createCharacter(newcomer, null, 'doran')).toThrow(/Doran is alive/);
    expect(() => game.createCharacter(newcomer, null, 'nobody')).toThrow();
    // A build that breaks the rules changes nothing.
    expect(() => game.createCharacter({ ...newcomer, level: 99 }, null, 'lira')).toThrow();
    expect(game.character('lira').dead).toBe(true);
    begun(game);
    expect(() => game.createCharacter(newcomer, null, 'lira')).toThrow(/middle of a fight/);
    game.endCombat('none');

    const owned = table();
    owned.game.createCharacter(SAMPLE_BUILDS.lira, ada.id);
    owned.game.createCharacter(SAMPLE_BUILDS.maren, bora.id);
    owned.game.damage('lira', 200, 'a rockfall');
    expect(() => owned.game.createCharacter(newcomer, bora.id, 'lira')).toThrow(/belongs to another player/);
    expect(owned.game.createCharacter(newcomer, ada.id, 'lira').id).toBe('kestrel');
    expect(owned.game.ownerOf('kestrel')).toBe(ada.id);
  });

  it('waits for the story at a table where the dead are raised, unless nobody is left alive', () => {
    const { game } = fallen({ fallen: 'quest' });
    expect(() => game.createCharacter(newcomer, null, 'lira')).toThrow(/waits for the story to bring it back/);
    for (const id of ['doran', 'maren', 'tavi']) game.damage(id, 200, 'the rest of the rockfall');
    expect(game.createCharacter(newcomer, null, 'lira').id).toBe('kestrel');
  });

  it('is raised by the GM once the story has paid for it, where the table plays it so', async () => {
    const { game, lines } = fallen({ fallen: 'quest' });
    expect(game.raisable.map((character) => character.id)).toEqual(['lira']);
    const tools = buildGmTools(game);
    expect(tools.map((entry) => `mcp__game__${entry.name}`)).toEqual(gmToolNames(game));
    const revive = tools.find((entry) => entry.name === 'revive_character')!;
    const answer = await revive.handler({ character: 'lira', reason: 'the temple of the Dawn, for a debt' } as never, {} as never);
    expect(answer.content[0]).toMatchObject({ text: 'Lira is back among the living (the temple of the Dawn, for a debt). Hit Points: 1.' });
    expect(game.character('lira')).toMatchObject({ dead: false, hp: 1, deathSaves: { successes: 0, failures: 0 } });
    expect(lines().at(-1)).toMatch(/back among the living/);
    // Nobody is dead any more: the tool is gone, and so is the rule from the GM's turn.
    expect(buildGmTools(game).map((entry) => entry.name)).not.toContain('revive_character');
    expect(() => game.revive('lira', 'again')).toThrow(/is not dead/);
    expect(now(game)).not.toMatch(/Dead:/);
  });

  it('earns nothing while it is dead, and is level with the party again once the GM raises it', () => {
    const { game, lines } = fallen();
    const before = game.character('lira').xp;
    game.awardXp(300, 'the way out');
    expect(game.party.map((character) => character.xp - before)).toEqual([100, 100, 0, 100]);
    game.revive('lira', 'the temple');
    expect(new Set(game.party.map((character) => character.xp))).toEqual(new Set([before + 100]));
    expect(lines().at(-1)).toBe('Lira gained 100 XP to keep up with the party.');
  });

  it('is level with the party again after a Raise Dead the players cast themselves', () => {
    const { game } = table({ heroes: [['doran', 9], ['lira', 9]] });
    game.createCharacter(knowing(hero('maren', 9), 'raise-dead').build);
    game.giveItems('maren', [], 500);
    game.damage('lira', 400, 'a dragon');
    game.awardXp(200, 'the way out');
    const most = game.character('maren').xp;
    expect(game.character('lira').xp).toBe(most - 100);
    game.command({ type: 'cast', actorId: 'maren', spell: 'raise-dead', targets: ['lira'] });
    expect(game.character('lira')).toMatchObject({ dead: false, xp: most });
  });

  it('stays dead at a table that plays on with new characters', () => {
    const { game } = fallen({ fallen: 'new-character' });
    expect(game.raisable).toEqual([]);
    expect(buildGmTools(game).map((entry) => entry.name)).not.toContain('revive_character');
    expect(() => game.revive('lira', 'a miracle')).toThrow(/the dead stay dead/);
    expect(now(game)).toMatch(/Dead: Lira\. By this table's rule the dead stay dead/);
  });

  it('is told to the GM with the table\'s rule for as long as it is dead and no fight is on', () => {
    expect(now(table({ heroes: party }).game)).not.toMatch(/Dead:/);
    const both = fallen();
    expect(now(both.game)).toMatch(/Dead: Lira\. By this table's rule the player chooses: .*revive_character/);
    expect(now(fallen({ fallen: 'quest' }).game)).toMatch(/Dead: Lira\. By this table's rule the story can bring the dead back at a real price/);
    begun(both.game);
    expect(now(both.game)).not.toMatch(/Dead:/);
    both.game.endCombat('none');
    for (const id of ['doran', 'maren', 'tavi']) both.game.damage(id, 200, 'the rest of the rockfall');
    expect(now(both.game)).toMatch(/Dead: Doran, Maren, Lira, Tavi\. Nobody is left alive to pay for a raising/);
  });
});

describe('the table and its settings', () => {
  function seated(settings: Partial<TableSettings> = {}) {
    const made = table({ rng: seededRng(15), settings });
    const told: string[] = [];
    const gm = async (game: Game) => {
      told.push(game.inCombat ? 'in a fight' : 'after it');
      return { narration: 'Done.', suggestions: [], durationMs: 0, costUsd: 0 } as never;
    };
    const hub = new Hub(made.game, { id: 'p1', name: 'Table', members: [ada, bora] }, quiet, gm);
    const lira = made.game.createCharacter(SAMPLE_BUILDS.lira, ada.id).id;
    const maren = made.game.createCharacter(SAMPLE_BUILDS.maren, bora.id).id;
    const seats = { ada: new Seat(), bora: new Seat() };
    hub.connect(seats.ada as unknown as WebSocket, ada, lira);
    hub.connect(seats.bora as unknown as WebSocket, bora, maren);
    return { ...made, hub, seats, told };
  }

  it('tells everyone who founded it and how it plays, and again when that changes', () => {
    const { game, seats } = seated({ tone: 'dark' });
    for (const seat of [seats.ada, seats.bora]) {
      expect(seat.last('welcome')).toMatchObject({ table: { founder: 'ada' }, settings: { current: { tone: 'dark' }, pending: null } });
    }
    game.changeSettings(set({ gameSpeed: 'fast' }));
    expect(seats.bora.last('settings')).toEqual({ type: 'settings', current: set({ gameSpeed: 'fast' }), pending: null });
    game.changeSettings(set({ finds: 'many' }));
    expect(seats.bora.last('settings')).toEqual({ type: 'settings', current: set({ finds: 'many' }), pending: null });
    game.startCombat(goblins);
    game.changeSettings(set({ defeat: 'deadly' }));
    expect(seats.bora.last('settings')).toMatchObject({ current: { finds: 'many' }, pending: { defeat: 'deadly' } });
    while (game.rollRequest()?.kind === 'initiative') game.answerRoll(game.rollRequest()!.characterId, true);
    game.endCombat('none');
    expect(seats.bora.last('settings')).toEqual({ type: 'settings', current: set({ defeat: 'deadly' }), pending: null });
  });

  it('has the GM tell of a deadly defeat only once the last Death Saving Throw is rolled', async () => {
    const { game, seats, told, lines } = seated({ defeat: 'deadly' });
    game.startCombat({ monsters: [{ monster: 'ogre', count: 2 }] });
    const lost = () => lines().some((line) => /the party was defeated/.test(line));
    // The fight is played until it is lost and a roll of the fallen waits.
    for (let steps = 0; steps < 600 && !(lost() && game.rollRequest()); steps += 1) {
      const request = game.rollRequest();
      if (request) game.answerRoll(request.characterId, true);
      else if (game.inCombat) game.command(move(game));
      else throw new Error('The fight ended with nobody left to roll: try another seed');
    }
    expect(told).toEqual([]);
    // Their players make the rolls at the table.
    for (let request = game.rollRequest(); request; request = game.rollRequest()) {
      expect(request.roll).toBe('death');
      expect(told).toEqual([]);
      (game.ownerOf(request.characterId) === ada.id ? seats.ada : seats.bora).say({ type: 'answer_roll', characterId: request.characterId, accept: true });
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(told).toEqual(['after it']);
  });

  it('gives a roll the time the table chose, or all the time while its player is there', () => {
    const waiting = (rollTimeoutSeconds: TableSettings['rollTimeoutSeconds']) => {
      const made = seated({ rollTimeoutSeconds });
      made.game.startCombat(goblins);
      expect(made.game.rollRequest()?.kind).toBe('initiative');
      return made;
    };
    const short = waiting(60);
    const left = short.seats.ada.last('roll_request')!.deadline! - Date.now();
    expect(left).toBeGreaterThan(55_000);
    expect(left).toBeLessThanOrEqual(60_000);

    const open = waiting(null);
    expect(open.seats.ada.last('roll_request')).not.toHaveProperty('deadline');
    const late = new Seat();
    open.hub.connect(late as unknown as WebSocket, { id: 'u-cem', username: 'cem' });
    expect(late.last('welcome')).not.toHaveProperty('rollDeadline');
    // A player who leaves does not hold the table up: the roll is made.
    const owed = open.game.rollRequest()!.characterId;
    (open.game.ownerOf(owed) === ada.id ? open.seats.ada : open.seats.bora).leave();
    expect(open.game.rollRequest()?.characterId).not.toBe(owed);
  });

  it('makes a new character only the way the table allows, and seats it in its player\'s dead character\'s place', () => {
    const { game, seats } = seated({ abilityMethods: ['standard-array'] });
    seats.ada.say({ type: 'create_character', build: { ...SAMPLE_BUILDS.tavi, abilityMethod: 'rolled' } });
    expect(seats.ada.last('error')).toMatchObject({ code: 'rule', message: expect.stringMatching(/does not use the "rolled" way/) });
    expect(game.party).toHaveLength(2);

    game.damage('lira', 200, 'a rockfall');
    const build = { ...SAMPLE_BUILDS.tavi, name: 'Kestrel', abilityMethod: 'standard-array' as const };
    seats.bora.say({ type: 'create_character', build, replaces: 'lira' });
    expect(seats.bora.last('error')).toMatchObject({ code: 'rule', message: expect.stringMatching(/belongs to another player/) });
    seats.ada.say({ type: 'create_character', build, replaces: 'lira' });
    expect(game.party.map((character) => character.id)).toEqual(['maren', 'kestrel']);
    // The player goes on with the new character.
    expect(seats.ada.last('party')).toMatchObject({ characterId: 'kestrel' });
  });

  it('lets a player roll 4d6 as often as the table says, and takes one of the rolls and no other scores', () => {
    const { game, seats } = seated({ abilityRolls: 3 });
    const sets = () => seats.ada.last('ability_rolls')?.sets ?? [];
    for (let n = 1; n <= 3; n += 1) {
      seats.ada.say({ type: 'roll_abilities' });
      expect(sets()).toHaveLength(n);
    }
    for (const score of sets().flat()) expect(score >= 3 && score <= 18).toBe(true);
    seats.ada.say({ type: 'roll_abilities' });
    expect(seats.ada.last('error')).toMatchObject({ code: 'rule', message: expect.stringMatching(/allows 3 rolls/) });
    // The others have their own rolls, and see none of these.
    expect(seats.bora.last('ability_rolls')).toBeUndefined();

    const scores = ([str, dex, con, int, wis, cha]: number[]) => ({ str: str!, dex: dex!, con: con!, int: int!, wis: wis!, cha: cha! });
    const build = { ...SAMPLE_BUILDS.tavi, name: 'Kestrel', abilityMethod: 'rolled' as const };
    seats.ada.say({ type: 'create_character', build: { ...build, baseAbilities: scores([18, 18, 18, 18, 18, 18]) } });
    expect(game.party).toHaveLength(2);
    seats.ada.say({ type: 'create_character', build: { ...build, baseAbilities: scores([...sets()[1]!].reverse()) } });
    expect(game.party).toHaveLength(3);
    expect(sets()).toEqual([]);
  });

  it('brings a new character in with the Experience Points for the level the table starts at', () => {
    const { game, seats } = seated({ startingLevel: 7 });
    seats.ada.say({ type: 'create_character', build: { ...SAMPLE_BUILDS.tavi, name: 'Kestrel' } });
    // The level itself is its player's to take, one after another.
    expect(game.character('kestrel')).toMatchObject({ xp: 23000, build: { level: 1 } });

    const story = seated({ startingLevel: 'scenario' });
    const id = scenarioIds().find((one) => loadScenario(one).levels.min === 3)!;
    story.game.startScenario(id);
    story.seats.ada.say({ type: 'create_character', build: { ...SAMPLE_BUILDS.tavi, name: 'Kestrel' } });
    expect(story.game.character('kestrel').xp).toBeGreaterThanOrEqual(900);
  });
});

describe('a table that starts higher up', () => {
  it('lets a character take its levels one at a time, up to the one the table starts at', () => {
    const { game } = table({ rng: seededRng(15), settings: { startingLevel: 3 } });
    const { id } = game.createCharacter({ ...SAMPLE_BUILDS.lira, name: 'Kestrel' }, ada.id);
    expect(game.character(id)).toMatchObject({ xp: 900, build: { level: 1 } });
    game.levelUp(id, {});
    expect(game.character(id).build.level).toBe(2);
    game.levelUp(id, { subclassId: 'champion' });
    expect(game.character(id).build.level).toBe(3);
    expect(() => game.levelUp(id, {})).toThrow();
  });

  it('gives nobody less than the party has, and changes nobody who is there already', () => {
    const { game } = table({ rng: seededRng(15), settings: { startingLevel: 2 } });
    const first = game.createCharacter({ ...SAMPLE_BUILDS.lira, name: 'Kestrel' }, ada.id).id;
    expect(game.character(first).xp).toBe(300);
    game.awardXp(1000, 'a long road');
    const late = game.createCharacter({ ...SAMPLE_BUILDS.maren, name: 'Wren' }, bora.id).id;
    expect(game.character(late).xp).toBe(game.character(first).xp);
    const before = game.character(first).xp;
    game.changeSettings(set({ startingLevel: 10 }));
    expect(game.character(first).xp).toBe(before);
  });
});

describe('a limit on 4d6', () => {
  it('counts for each player and outlasts a restart, and none at all lets everybody roll on', () => {
    const { game, save, store } = table({ rng: seededRng(15), settings: { abilityRolls: 1 } });
    game.rollAbilities(ada.id);
    expect(() => game.rollAbilities(ada.id)).toThrow('allows 1');
    game.rollAbilities(bora.id);
    const again = new Game({ log: new EventLog(save), rng: seededRng(3), store, language: 'en' });
    expect(again.abilityRolls(ada.id)).toEqual(game.abilityRolls(ada.id));
    expect(() => again.rollAbilities(ada.id)).toThrow('allows 1');

    const free = table({ rng: seededRng(15), settings: { abilityRolls: null } }).game;
    for (let n = 0; n < 12; n += 1) free.rollAbilities(ada.id);
    expect(free.abilityRolls(ada.id)).toHaveLength(12);
  });
});

describe('the settings over HTTP', () => {
  let folder: string;
  const cleanUp: Array<() => Promise<unknown>> = [];
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'dnd-'));
  });
  afterEach(async () => {
    for (const step of cleanUp.splice(0).reverse()) await step();
    rmSync(folder, { recursive: true, force: true });
  });

  async function start() {
    const app = await buildApp({ database: join(folder, 'dnd.db'), webOrigins: [], logger: false });
    await app.listen({ host: '127.0.0.1', port: 0 });
    let open = true;
    const stop = async () => {
      if (open) await app.close();
      open = false;
    };
    cleanUp.push(stop);
    return { app, stop, url: `ws://127.0.0.1:${(app.server.address() as AddressInfo).port}/ws` };
  }
  const settingsOf = async (player: Awaited<ReturnType<typeof newPlayer>>, partyId: string): Promise<TableSettingsView> =>
    (await player.call<AccountHome>('GET', '/api/me')).parties.find((party) => party.id === partyId)!.settings;

  it('are chosen when the party is founded, changed by its founder alone and kept when the server starts again', async () => {
    const first = await start();
    const host = await newPlayer(first.app, 'ada');
    const guest = await newPlayer(first.app, 'bora');
    // A party founded without settings, like every party from before they existed, plays by the defaults.
    const plain = await newParty(host);
    expect(await settingsOf(host, plain)).toEqual({ current: DEFAULT_TABLE_SETTINGS, pending: null });

    const chosen = set({ defeat: 'deadly', fallen: 'quest', rollTimeoutSeconds: null });
    const { partyId } = await host.call<{ partyId: string }>('POST', '/api/parties', { name: 'Zorlu masa', settings: chosen });
    await joinParty(host, guest, partyId);
    expect(await settingsOf(guest, partyId)).toEqual({ current: chosen, pending: null });
    const seat = await guest.sit(first.url, partyId);
    expect(seat.welcome).toMatchObject({ table: { founder: 'ada' }, settings: { current: chosen, pending: null } });

    await expect(guest.call('POST', `/api/parties/${partyId}/settings`, set({ tone: 'family' }))).rejects.toThrow('not-founder');
    await expect(host.call('POST', `/api/parties/${partyId}/settings`, { ...chosen, finds: 'heaps' })).rejects.toThrow('invalid');
    await expect(host.call('POST', '/api/parties', { name: 'Eksik', settings: { tone: 'dark' } })).rejects.toThrow('invalid');
    const next = { ...chosen, tone: 'family' as const };
    expect(await host.call('POST', `/api/parties/${partyId}/settings`, next)).toEqual({ current: next, pending: null });
    expect(await seat.until('settings')).toEqual({ type: 'settings', current: next, pending: null });
    seat.socket.close();
    await first.stop();

    const second = await start();
    const again = await newPlayer(second.app, 'bora', 'login');
    expect(await settingsOf(again, partyId)).toEqual({ current: next, pending: null });
    expect(await settingsOf(again, plain).catch(() => 'not a member')).toBe('not a member');
  });
});
