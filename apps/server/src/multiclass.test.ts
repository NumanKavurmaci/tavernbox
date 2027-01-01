import type { AddressInfo } from 'node:net';
import { seededRng, type Character, type Rng } from '@dnd/rules-engine';
import { CharacterBuildSchema, CharacterDraftSchema, DEFAULT_TABLE_SETTINGS, LevelUpChoicesSchema, diceOf, type AccountHome, type TableSettings } from '@dnd/shared';
import { describe, expect, it } from 'vitest';
import { buildApp } from './app.ts';
import { EventLog } from './event-log.ts';
import { Game } from './game.ts';
import { gmActions } from './gm/actions.ts';
import { buildSystemPrompt } from './gm/prompt.ts';
import { unsavedParty } from './party-save.ts';
import { refusal } from './refusals.ts';
import { choicesAt, hero } from './rules/helpers.ts';
import { mixed } from './rules/duo.ts';
import { GameStore } from './store.ts';
import { newParty, newPlayer } from './test-client.ts';

/** The table rule `multiclass`, on unless the table turns it off, and characters of several classes at the table. */

function table(settings: Partial<TableSettings> = {}, rng: Rng = seededRng(3)) {
  const save = unsavedParty();
  const log = new EventLog(save);
  const game = new Game({ log, rng, store: new GameStore(save), language: 'en' });
  game.changeSettings({ ...DEFAULT_TABLE_SETTINGS, ...settings });
  const lines: string[] = [];
  log.subscribe((event) => {
    if (event.type === 'character') lines.push(event.text);
  });
  const view = (id: string) => game.views().find((entry) => entry.id === id)!;
  /** Brings a character that was played elsewhere to this table. */
  const bring = (character: Character): string => game.addCharacter({ uid: character.id, character, ownerId: null }).id;
  const ready = (id: string): void => {
    if (!view(id).canLevelUp) game.awardXp(game.views().length * 900, 'the road');
  };
  return { game, lines, view, bring, ready };
}

/** What a Fighter who is good at everything takes up with a level of Wizard. */
const WIZARD = { ...(({ cantrips, spellbook, preparedSpells }) => ({ cantrips, spellbook, preparedSpells }))(hero('tavi', 1).build), classId: 'wizard' as const };

describe('the table rule', () => {
  it('is on unless the table turns it off, also for a table from before it', () => {
    expect(DEFAULT_TABLE_SETTINGS.multiclass).toBe(true);
  });

  it('offers the classes a new level can be in, and why one cannot be taken up', () => {
    const { game, view, ready } = table();
    const { id } = game.createCharacter({ ...hero('lira', 1).build, abilityMethod: 'rolled', baseAbilities: { str: 15, dex: 12, con: 14, int: 14, wis: 10, cha: 8 } });
    expect(view(id).levelUpClasses).toBeUndefined();
    ready(id);
    const offered = view(id).levelUpClasses!;
    expect(offered).toHaveLength(12);
    expect(offered[0]).toMatchObject({ classId: 'fighter', level: 2 });
    expect(offered.find(({ classId }) => classId === 'wizard')).toMatchObject({ level: 1, fields: expect.arrayContaining(['spellbook', 'cantrips']) });
    expect(offered.find(({ classId }) => classId === 'wizard')!.lacks).toBeUndefined();
    expect(offered.find(({ classId }) => classId === 'bard')!.lacks).toEqual(['bard']);
    expect(() => game.levelUp(id, { classId: 'bard' })).toThrow();
    expect(view(id).sheet.level).toBe(1);
  });

  it('takes a level in a new class, and says so', () => {
    const { game, lines, view, bring, ready } = table();
    const id = bring(mixed([['fighter', 1]]));
    ready(id);
    game.levelUp(id, LevelUpChoicesSchema.parse(WIZARD));
    expect(lines.at(-1)).toContain('Fighter 1 / Wizard 1');
    expect(view(id).sheet.classes).toHaveLength(2);
    // The build it leaves is one the wire and the saves take.
    expect(CharacterBuildSchema.parse(game.character(id).build)).toEqual(game.character(id).build);
  });

  it('off: no new class, and those who have several go on in them', () => {
    const { game, view, bring, ready } = table({ multiclass: false });
    const single = bring(mixed([['fighter', 1]]));
    const several = bring(mixed([['fighter', 1], ['barbarian', 1]]));
    ready(single);
    ready(several);
    expect(view(single).levelUpClasses).toBeUndefined();
    expect(() => game.levelUp(single, WIZARD)).toThrow('stays with the class it has');
    expect(view(several).levelUpClasses!.map(({ classId }) => classId)).toEqual(['fighter', 'barbarian']);
    expect(() => game.levelUp(several, WIZARD)).toThrow('stays with the class it has');
    game.levelUp(several, { ...choicesAt('korg', 2), classId: 'barbarian' });
    expect(view(several).sheet.classes!.map(({ level }) => level)).toEqual([1, 2]);
    expect(refusal('tr', 'At this table a character stays with the class it has')).toBe('Bu masada karakterler tek sınıfta kalır.');
  });

  it('off: no character is made with several classes', () => {
    const { build } = mixed([['fighter', 1], ['barbarian', 1]]);
    expect(() => table({ multiclass: false }).game.createCharacter(build)).toThrow('stays with the class it has');
  });
});

describe('a character of several classes at the table', () => {
  it('prepares the spells of each class apart after a Long Rest', async () => {
    const { game, view, bring } = table();
    const id = bring(mixed([['cleric', 3], ['wizard', 3]]));
    expect(view(id).spellChanges).toBeUndefined();
    await gmActions(game).find(({ name }) => name === 'rest')!.run({ kind: 'long' } as never);
    expect(view(id).spellChanges!.map(({ classId }) => classId)).toEqual(['cleric', 'wizard']);
    const { build } = game.character(id);
    game.prepareSpells(id, build.preparedSpells!, 'cleric');
    expect(view(id).spellChanges!.map(({ classId }) => classId)).toEqual(['wizard']);
    expect(() => game.prepareSpells(id, build.preparedSpells!, 'cleric')).toThrow();
    game.prepareSpells(id, build.classes![0]!.preparedSpells!, 'wizard');
    expect(view(id).spellChanges).toBeUndefined();
  });

  it('is offered the dice it has left on a Short Rest, the biggest first', async () => {
    const { game, bring } = table();
    const id = bring(mixed([['wizard', 3], ['fighter', 2]]));
    game.damage(id, 20, 'a fall');
    game.attended = () => true;
    const resting = game.askShortRest();
    const offer = game.restAsked()!.offers[0]!;
    expect(offer).toMatchObject({ dice: [10, 10, 6, 6, 6], hitDiceLeft: 5 });
    expect(diceOf(offer.dice!)).toBe('2d10+3d6');
    // 20 missing: two d10 (7.5 each with CON 14) and one d6 more.
    expect(offer.hitDice).toBe(3);
    game.chooseRest(id, { hitDice: 2, slotRecovery: [] });
    await resting;
    expect(game.character(id).hitDiceSpent).toBe(2);
  });

  it('copies a scroll into the spellbook of its Wizard levels', async () => {
    const { game, view, bring } = table({}, { ...seededRng(3), die: (sides: number) => sides } as Rng);
    const id = bring(mixed([['fighter', 1], ['wizard', 5]]));
    const spell = ['fly', 'haste', 'slow', 'blink'].find((index) => !view(id).sheet.spellbook.includes(index))!;
    game.giveItems(id, [{ index: 'spell-scroll', count: 1, base: spell }]);
    await game.copyScroll(id, `spell-scroll:${spell}`);
    expect(game.character(id).build.classes![0]).toMatchObject({ classId: 'wizard', copiedSpells: [spell] });
    expect(view(id).sheet.spellbook).toContain(spell);
    // The screen asks for the sheet of the next level with the build as it is, the copied spells included.
    expect(CharacterDraftSchema.parse(game.character(id).build)).toEqual(game.character(id).build);
  });

  it('is told to the GM with the level in each class', () => {
    const { game, bring } = table();
    bring(mixed([['fighter', 3], ['wizard', 3]]));
    bring(mixed([['rogue', 2]]));
    const prompt = buildSystemPrompt(game);
    expect(prompt).toMatch(/level 6 \S+ Fighter 3 \([A-Z][^)]+\) \/ Wizard 3 \([A-Z][^)]+\), /);
    expect(prompt).toMatch(/level 2 \S+ Rogue, /);
  });
});

describe('over the wire', () => {
  it('the lists of characters and adventures name both', async () => {
    const app = await buildApp({ database: ':memory:', webOrigins: [], logger: false, openTables: true, rng: seededRng(7), gmTurn: async () => ({ narration: 'Kapı açılır.', suggestions: [], modelCalls: 1 }) as never });
    try {
      await app.listen({ host: '127.0.0.1', port: 0 });
      const ada = await newPlayer(app, 'Ada');
      const partyId = await newParty(ada);
      const url = `ws://127.0.0.1:${(app.server.address() as AddressInfo).port}/ws`;
      const seat = await ada.sit(url, partyId);
      const { abilityMethod, baseAbilities } = hero('maren', 1).build;
      const { build } = mixed([['cleric', 2], ['druid', 1]], { abilityMethod, baseAbilities });
      seat.send({ type: 'create_character', build });
      const made = await seat.until('party');
      expect(made.party[0]!.sheet.classes).toHaveLength(2);
      // With the Experience Points for it missing, the choice of a class gets as far as any other.
      seat.send({ type: 'level_up', characterId: 'maren', choices: { classId: 'bard' } });
      expect((await seat.until('error')).code).not.toBe('bad-message');
      seat.send({ type: 'start_scenario', id: 'dying-light' });
      await seat.until('scenario');
      const home = await ada.call<AccountHome>('GET', '/api/me');
      const told = { name: 'Maren', className: 'Cleric', level: 3, classLine: 'Cleric 2 / Druid 1' };
      expect(home.characters[0]).toMatchObject(told);
      expect(home.parties[0]!.characters[0]).toMatchObject(told);
      expect(home.adventures[0]!.heroes).toEqual([told]);
      seat.socket.close();
    } finally {
      await app.close();
    }
  });
});
