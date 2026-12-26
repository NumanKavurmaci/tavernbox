import { BuildError, RestError, RuleError, seededRng, type CombatCommand, type CombatEvent, type Rng } from '@dnd/rules-engine';
import type { GameEvent } from '@dnd/shared';
import { loadScenario } from '@dnd/scenarios';
import { getMonster } from '@dnd/srd-data';
import { describe, expect, it, vi } from 'vitest';
import { EventLog } from './event-log.ts';
import { Game, GameError } from './game.ts';
import { HISTORY_WINDOW, buildSystemPrompt, buildTurnPrompt as turnPrompt, condenseHistory, promptText } from './gm/prompt.ts';
import { NarrationStream, splitNarration } from './gm/suggestions.ts';
import { GM_TOOL_NAMES, buildGmTools, gmToolNames } from './gm/tools.ts';
import { unsavedParty } from './party-save.ts';
import { hero } from './rules/helpers.ts';
import { SAMPLE_BUILDS } from './sample-party.ts';
import { GameStore } from './store.ts';

const buildTurnPrompt = (...input: Parameters<typeof turnPrompt>): string => promptText(turnPrompt(...input));

function table(rng: Rng = seededRng(1), save = unsavedParty()) {
  const log = new EventLog(save);
  const game = new Game({ log, rng, store: new GameStore(save), seedParty: true });
  const events: GameEvent[] = [];
  log.subscribe((event) => events.push(event));
  return { game, events };
}

/** Plays the party's turns from the options the server offers, the way a client would. */
function playFight(game: Game): number {
  let steps = 0;
  while (game.inCombat && steps < 400) {
    steps += 1;
    const view = game.combatView()!;
    const options = view.options;
    expect(options, 'a party member is up whenever the fight waits').toBeDefined();
    const actorId = view.currentId;
    const attack = options!.actions > 0 ? options!.attacks.find((entry) => !entry.extra && entry.targets.length > 0) : undefined;
    const command: CombatCommand = attack
      ? { type: 'attack', actorId, targetId: attack.targets[0]!.id, weapon: attack.weapon }
      : { type: 'end_turn', actorId };
    try {
      game.command(command);
    } catch (error) {
      if (!(error instanceof RuleError)) throw error;
      game.command({ type: 'end_turn', actorId });
    }
  }
  return steps;
}

describe('levels and prepared spells', () => {
  it('lets the party enter a scenario as it is, or come up to its lowest level first', () => {
    const { game, events } = table();
    game.startScenario('salt-and-seal'); // for levels 3 and 4
    expect(game.scenario).toMatchObject({ id: 'salt-and-seal' });
    expect(game.views().map((view) => [view.xp, view.canLevelUp])).toEqual(Array(4).fill([0, false]));
    expect(events.filter((event) => event.type === 'character' && event.kind === 'xp')).toHaveLength(0);

    game.startScenario(null);
    game.raiseParty('salt-and-seal');
    expect(game.scenario).toBeNull();
    expect(game.views().map((view) => [view.xp, view.canLevelUp])).toEqual(Array(4).fill([900, true]));
    const notes = events.filter((event) => event.type === 'character' && event.kind === 'xp');
    expect(notes).toHaveLength(4);
    expect(notes[0]).toMatchObject({ text: "Lira'ya bu senaryo için 3. seviyeye yetecek XP verildi: seviye atlayabilir.", amount: 900 });

    // The player makes the choices of each level on the way up.
    game.levelUp('lira', {});
    game.levelUp('lira', {});
    expect(game.views().find((view) => view.id === 'lira')).toMatchObject({ canLevelUp: false, sheet: { level: 3, subclassId: 'champion' } });
    expect(() => game.levelUp('lira', {})).toThrow(GameError);
    // A character already at the level, or above it, is left alone.
    game.raiseParty('dying-light');
    expect(game.character('lira').xp).toBe(900);
    expect(events.filter((event) => event.type === 'character' && event.kind === 'xp')).toHaveLength(4);
  });

  it('lets a Cleric change prepared spells once after a Long Rest', () => {
    const { game, events } = table();
    const wanted = ['bless', 'cure-wounds', 'healing-word', 'inflict-wounds'];
    expect(() => game.prepareSpells('maren', wanted)).toThrow(RestError);
    const rest = game.longRest();
    expect(rest.find((line) => line.startsWith('Maren'))).toMatch(/hazır büyülerini değiştirebilir/);
    expect(rest.find((line) => line.startsWith('Lira'))).not.toMatch(/hazır büyü/);
    expect(game.views().find((view) => view.id === 'maren')!.spellChange).toBe('all');
    game.prepareSpells('maren', wanted);
    expect(game.character('maren').build.preparedSpells).toEqual(wanted);
    expect(events.at(-1)).toMatchObject({ type: 'character', kind: 'spells', text: 'Maren hazırladığı büyüleri değiştirdi: Bless, Cure Wounds, Healing Word, Inflict Wounds.' });
    expect(game.views().find((view) => view.id === 'maren')!.spellChange).toBeUndefined();
    expect(() => game.prepareSpells('maren', wanted)).toThrow(RestError);
  });

  it('writes the fight log in Turkish, the rules terms as well', () => {
    const { game } = table(seededRng(4));
    const report = game.startCombat({ monsters: [{ monster: 'goblin-warrior', count: 2 }] });
    const lines: string[] = [...report.lines];
    for (let turn = 0; turn < 12 && game.inCombat; turn += 1) {
      const view = game.combatView()!;
      const attack = view.options!.attacks.find((entry) => entry.targets.length > 0);
      if (attack && view.options!.actions > 0) lines.push(...game.command({ type: 'attack', actorId: view.currentId, targetId: attack.targets[0]!.id, weapon: attack.weapon }).lines);
      if (game.inCombat && game.combatView()!.currentId === view.currentId) lines.push(...game.command({ type: 'end_turn', actorId: view.currentId }).lines);
    }
    const text = lines.join('\n');
    expect(text).toMatch(/^Öncelik sırası: /);
    // The fight is on a map: Lira walks up to the goblins on the far side and strikes.
    expect(text).toMatch(/Lira "Far" bölgesine geçiyor\.\nLira, Goblin Warrior 1 ile yakın dövüşe giriyor\./);
    expect(text).toMatch(/Lira, Goblin Warrior 1'e Greatsword ile saldırıyor: d20 .* = \d+, (isabet|ıska|Kritik Vuruş)\./);
    // An enemy's numbers stay out of the log: its Armor Class, and what it adds to its die.
    expect(text).toMatch(/Goblin Warrior 2, Lira'ya Scimitar ile saldırıyor: d20 \d+ \+ gizli bonus, Zırh Sınıfı 17, (isabet|ıska|Kritik Vuruş)\./);
    expect(text).not.toMatch(/Goblin Warrior \d'[^\n]*Zırh Sınıfı \d+/);
    expect(text).toMatch(/Lira, \d+ Kesme hasarı alıyor \(Scimitar\)\./);
    expect(text).not.toMatch(/ attacks | takes \d+ | moves to /);
  });
});

describe('the party', () => {
  it('starts a new table with the four sample characters when asked to', () => {
    expect(table().game.views().map((view) => view.id)).toEqual(['lira', 'doran', 'maren', 'tavi']);
  });

  it('creates a character from a valid build and refuses a broken one', () => {
    const { game, events } = table();
    game.removeCharacter('tavi');
    const made = game.createCharacter({ ...SAMPLE_BUILDS.tavi, name: 'Ilgın Su' });
    expect(made.id).toBe('ilgin-su');
    expect(events.at(-1)).toMatchObject({ type: 'character', kind: 'created', characterId: 'ilgin-su' });
    game.removeCharacter('lira');
    expect(() => game.createCharacter({ ...SAMPLE_BUILDS.lira, fightingStyle: undefined })).toThrow(BuildError);
    game.createCharacter(SAMPLE_BUILDS.lira);
    expect(() => game.createCharacter({ ...SAMPLE_BUILDS.lira, name: 'Beşinci' })).toThrow(/full/);
  });

  it('levels a character up once it has the Experience Points', () => {
    const { game } = table();
    expect(() => game.levelUp('lira', {})).toThrow(GameError);
    expect(game.awardXp(1200, 'saving the village')).toMatch(/Ready to level up: Lira, Doran, Maren, Tavi/);
    expect(game.levelUp('lira', {}).build.level).toBe(2);
    expect(() => game.levelUp('tavi', {})).toThrow(BuildError);
  });

  it('rolls checks from the sheet and logs them', () => {
    const { game, events } = table();
    const check = game.abilityCheck({ characterId: 'doran', skill: 'stealth', dc: 10, reason: 'sneaking past' });
    expect(check.modifier).toBe(7);
    expect(check.total).toBe(check.natural + 7);
    expect(game.savingThrow({ characterId: 'maren', ability: 'wis', dc: 10 }).modifier).toBe(5);
    expect(events.map((event) => event.type)).toEqual(['ability_check', 'saving_throw']);
  });

  it('rests the whole party', () => {
    const { game } = table();
    game.damage('lira', 8, 'a trap');
    game.command({ type: 'cast', actorId: 'tavi', spell: 'mage-armor', targets: ['tavi'] });
    expect(game.views().find((view) => view.id === 'tavi')).toMatchObject({ armorClass: 15, slots: [1] });
    const short = game.shortRest();
    expect(short[0]).toMatch(/Lira Kısa Dinlenme yaptı: 1 Sağlık Zarı harcayıp/);
    expect(game.character('lira').hitDiceSpent).toBe(1);
    expect(game.views().find((view) => view.id === 'tavi')!.slots).toEqual([2]); // Arcane Recovery
    // With no Hit Point Dice left, the rest says that it healed nothing and what would, to the table and to the GM.
    game.damage('lira', 5, 'another trap');
    const hp = game.character('lira').hp;
    expect(game.shortRest()[0]).toMatch(/^Lira Kısa Dinlenme yaptı: harcayacak Sağlık Zarı kalmadı.*Uzun Dinlenme hepsini geri getirir\)\. Sağlık Puanı: \d+\.$/);
    expect(game.character('lira').hp).toBe(hp);
    game.longRest();
    expect(game.views().find((view) => view.id === 'lira')).toMatchObject({ hp: 12, hitDiceLeft: 1 });
    expect(game.views().find((view) => view.id === 'tavi')!.armorClass).toBe(12);
  });
});

describe('a table without ready-made characters', () => {
  it('starts empty, and lets a rested character make the choices the rest opened', () => {
    const save = unsavedParty();
    const log = new EventLog(save);
    const game = new Game({ log, rng: seededRng(1), store: new GameStore(save) });
    expect(game.party).toEqual([]);
    const zehra = game.createCharacter(hero('zehra', 10).build);
    expect(() => game.restChoice(zehra.id, { fiendishResilience: 'cold' })).toThrow(RestError);

    // A Warlock's Pact Magic slots come back on a Short Rest, and a Fiend Warlock picks its Fiendish Resilience again.
    game.command({ type: 'cast', actorId: zehra.id, spell: 'fly', targets: [zehra.id] });
    expect(game.views()[0]!.slots).toEqual([0, 0, 0, 0, 1]);
    const [line] = game.shortRest();
    expect(line).toMatch(/geri gelen Büyü Haneleri: 5\. seviye/);
    expect(line).toMatch(/Fiendish Resilience seçimini değiştirebilir/);
    expect(game.views()[0]).toMatchObject({ slots: [0, 0, 0, 0, 2], restChoices: ['fiendishResilience'] });
    game.restChoice(zehra.id, { fiendishResilience: 'cold' });
    expect(game.views()[0]!.sheet.resistances).toContain('cold');
    expect(game.views()[0]!.restChoices).toBeUndefined();
    expect(log.recent(1)[0]).toMatchObject({ type: 'character', text: 'Zehra seçimini değiştirdi: Fiendish Resilience: Cold.' });
    expect(() => game.restChoice(zehra.id, { fiendishResilience: 'fire' })).toThrow(RestError);
  });

  it('lets a Crafter make its item after a Long Rest', () => {
    const save = unsavedParty();
    const log = new EventLog(save);
    const game = new Game({ log, rng: seededRng(1), store: new GameStore(save) });
    const { humanFeat: _feat, speciesSkill: _skill, size: _size, ...lira } = hero('lira').build;
    const usta = game.createCharacter({
      ...lira,
      name: 'Usta',
      speciesId: 'orc',
      backgroundId: 'artisan',
      backgroundIncreases: { str: 2, dex: 1 },
      backgroundTool: 'woodcarvers-tools',
      backgroundFeat: { id: 'crafter', tools: ['woodcarvers-tools', 'potters-tools', 'tinkers-tools'] },
    });
    expect(() => game.craft(usta.id, 'club')).toThrow(RestError);
    expect(game.longRest()[0]).toMatch(/Fast Crafting ile bir eşya yapabilir/);
    expect(game.views()[0]!.crafting).toEqual({ options: ['club', 'greatclub', 'quarterstaff'] });
    game.craft(usta.id, 'greatclub');
    expect(game.views()[0]).toMatchObject({ crafting: { item: 'greatclub' }, inventory: expect.arrayContaining([expect.objectContaining({ index: 'greatclub', count: 1 })]) });
    expect(log.recent(1)[0]).toMatchObject({ type: 'character', text: "Usta Fast Crafting ile bir eşya yaptı: Greatclub. Bir sonraki Uzun Dinlenmeye kadar dayanır." });
    game.longRest(16 * 60);
    expect(game.views()[0]!.inventory.some((item) => item.index === 'greatclub')).toBe(false);
  });
});

describe('a fight on the server', () => {
  it('rolls Initiative, hides enemy numbers and offers the current character its options', () => {
    const { game, events } = table(seededRng(5));
    const report = game.startCombat({ monsters: [{ monster: 'Goblin Warrior', count: 2 }], zones: ['Avlu', 'Kapı'] });
    expect(report.lines[0]).toMatch(/^Öncelik sırası: /);
    expect(events[0]).toMatchObject({ type: 'combat' });
    const view = game.combatView()!;
    expect(view.zones.map((zone) => zone.name)).toEqual(['Avlu', 'Kapı']);
    const goblin = view.combatants.find((entry) => entry.id === 'goblin-warrior-1')!;
    expect(goblin).toMatchObject({ name: 'Goblin Warrior 1', side: 'enemy', zone: 'z2' });
    expect(goblin.hp).toBeUndefined();
    expect(['healthy', 'wounded', 'bloodied', 'down', 'dead']).toContain(goblin.health);
    const current = view.combatants.find((entry) => entry.id === view.currentId)!;
    expect(current.side).toBe('party');
    expect(current.hp).toBeTypeOf('number');
    expect(view.options?.combatantId).toBe(view.currentId);
    expect(() => game.command({ type: 'end_turn', actorId: 'goblin-warrior-1' })).toThrow(RuleError);
    expect(() => game.longRest()).toThrow(/fight/);
    expect(() => game.startCombat({ monsters: [{ monster: 'gobblin' }] })).toThrow(GameError);
  });

  it('is fought to the end from the offered options and written back to the characters', () => {
    for (const seed of [1, 2, 3]) {
      const { game, events } = table(seededRng(seed));
      game.awardXp(4 * 900, 'a head start');
      game.startCombat({ monsters: [{ monster: 'goblin-warrior', count: 3 }] });
      const steps = playFight(game);
      expect(steps).toBeLessThan(400);
      expect(game.combatView()).toBeNull();
      const end = events.filter((event) => event.type === 'combat').at(-1)!;
      expect(end.type === 'combat' && end.lines.at(-1)).toMatch(/Savaş bitti/);
      const won = end.type === 'combat' && /parti kazandı/.test(end.lines.at(-1)!);
      for (const view of game.views()) {
        expect(view.hp).toBeGreaterThanOrEqual(0);
        if (won && !view.dead) expect(view.xp).toBe(900 + Math.floor(150 / game.views().filter((v) => !v.dead).length));
      }
    }
  });

  it('lets the GM end a fight early', () => {
    const { game } = table(seededRng(4));
    game.startCombat({ monsters: [{ monster: 'bandit', count: 2 }] });
    const report = game.endCombat('party', 40);
    expect(report.over).toEqual({ winner: 'party', xp: 40 });
    expect(game.inCombat).toBe(false);
    expect(game.character('lira').xp).toBe(10);
  });
});

describe('scenarios', () => {
  it('tracks the place, the flags, the clocks and the rewards, and keeps the characters', () => {
    const { game } = table(seededRng(6));
    expect(game.scenarioBrief()).toBeUndefined();
    game.awardXp(400, 'an earlier adventure');
    game.startScenario('dying-light');
    expect(game.scenarioView()).toMatchObject({ id: 'dying-light', locationId: 'martidere' });
    expect(game.character('lira').xp).toBe(100);
    expect(game.scenarioBrief()).toMatch(/CURRENT PLACE: Martıdere/);

    expect(game.moveParty('sarp-fener')).toMatch(/sarp-fener/);
    expect(() => game.moveParty('ay')).toThrow(/not a location/);
    expect(game.markFlag('nazende-sirri-duyuldu')).toMatch(/^Recorded: [^:]+$/);
    expect(game.advanceClock('sis-yukseliyor')).toMatch(/step 1 of/);
    const reward = loadScenario('dying-light').rewards.find((entry) => entry.id === 'fenere-varis')!.xp!;
    expect(game.grantReward('fenere-varis')).toContain(`earns ${reward} XP`);
    // Asked for twice, it is given once, and the GM is told so without an error to stumble over.
    expect(game.grantReward('fenere-varis')).toMatch(/already given/);
    expect(game.character('lira').xp).toBe(100 + reward);
    expect(game.scenario).toMatchObject({ locationId: 'sarp-fener', flags: ['nazende-sirri-duyuldu'], rewards: ['fenere-varis'], clocks: { 'sis-yukseliyor': 1 } });

    const fight = game.startScenarioEncounter('sisten-gelenler');
    expect(fight.lines[0]).toMatch(/Boğulmuş 1/);
    expect(game.combatView()!.zones).toHaveLength(3);
    game.endCombat('none');
    // What was fought is on record, so the GM is told not to start it again.
    expect(game.encountersFought).toEqual(['sisten-gelenler']);
    expect(game.scenarioProgress()).toMatch(/Encounters already fought, not to be started again: sisten-gelenler\./);
    // A fight that was broken off can come again; one the party won cannot.
    game.startScenarioEncounter('sisten-gelenler');
    game.endCombat('party');
    expect(() => game.startScenarioEncounter('sisten-gelenler')).toThrow(/already won "sisten-gelenler".*use start_combat/);
    expect(game.inCombat).toBe(false);

    // The game counts the gates: a lost fight and the same gate twice are no second one, whatever the GM says.
    game.startScenario('when-the-bell-rings');
    const play = (gate: string, winner: 'party' | 'enemy') => {
      game.startScenarioEncounter(gate);
      game.endCombat(winner);
      return game.scenario!.flags;
    };
    expect(play('su-kapisi', 'enemy')).toEqual([]);
    expect(() => game.markFlag('ilk-kapi')).toThrow(/Not yet: that takes 1 .* has won 0/);
    expect(play('kum-kapisi', 'party')).toEqual(['ilk-kapi']);
    expect(game.scenario!.rewards).toEqual(['merhem-dolabi']);
    play('kum-kapisi', 'party');
    expect(play('yay-kapisi', 'party')).toEqual(['ilk-kapi']);
    expect(() => game.markFlag('uc-kapi')).toThrow(/Not yet/);
    expect(() => game.grantReward('emanet-esya')).toThrow(/Not yet/);
    expect(play('su-kapisi', 'party')).toEqual(['ilk-kapi', 'uc-kapi']);
    expect(game.scenario!.rewards).toEqual(['merhem-dolabi', 'emanet-esya']);

    // The same gate sends another team each time, and the first returns after the last.
    const start = vi.spyOn(game, 'startCombat').mockReturnValue({ lines: [] });
    const visit = (times: number) => {
      start.mockClear();
      for (let visited = 0; visited < times; visited++) game.startScenarioEncounter('yay-kapisi');
      return start.mock.calls.map(([{ monsters }]) => monsters);
    };
    const kindsAndCounts = visit(4).map((monsters) => JSON.stringify(monsters));
    expect(new Set(kindsAndCounts).size).toBe(3);
    expect(kindsAndCounts[3]).toBe(kindsAndCounts[0]);

    // Four wins in a row have made the gates harder than they are for a party that has only come in.
    const xpOf = (fights: ReturnType<typeof visit>) => fights.flat().reduce((sum, { monster, count }) => sum + getMonster(monster).xp * (count ?? 1), 0);
    const afterFourWins = xpOf(visit(3));
    game.startScenario('when-the-bell-rings');
    expect(xpOf(visit(3))).toBeLessThan(afterFourWins);
    start.mockRestore();

    // The gates of an arena stand ready again, but not its last fight.
    game.startScenario('when-the-bell-rings');
    for (const gate of ['kum-kapisi', 'kum-kapisi', 'yedinci-kapi']) {
      game.startScenarioEncounter(gate);
      game.endCombat('party');
    }
    expect(() => game.startScenarioEncounter('yedinci-kapi')).toThrow(/already won/);
    expect(game.scenarioProgress()).toMatch(/not to be started again: yedinci-kapi\. Encounters that can be started again and again, won or not: kum-kapisi, yay-kapisi/);

    game.startScenario('sleepwalkers');
    expect(game.scenario).toMatchObject({ id: 'sleepwalkers', flags: [] });
    expect(game.encountersFought).toEqual([]);
    // The scenario that was left starts whole when it is started again: the fight that was won is there to be fought.
    game.startScenario('dying-light');
    expect(game.encountersFought).toEqual([]);
    expect(game.scenarioProgress()).not.toMatch(/already fought/);
    expect(game.startScenarioEncounter('sisten-gelenler').lines[0]).toMatch(/Boğulmuş 1/);
    game.endCombat('none');
    game.startScenario('sleepwalkers');
    expect(game.character('lira').xp).toBe(100 + reward);
    // Each scenario stands on its own: only the characters carry over.
    expect(game.scenarioBrief()).not.toMatch(/Sarp Fener yeniden yanıyor/);
  });

  it('gives the rewards that follow a flag or an arrival by themselves, once, and tells the GM what was given', () => {
    const { game, events } = table(seededRng(6));
    game.startScenario('dying-light');
    const gold = () => game.party.reduce((sum, character) => sum + (character.gp ?? 0), 0);
    const [xp, gp] = [game.character('lira').xp, gold()];
    const logged = events.length;
    // The lantern burns: the cove pays, whether or not the GM remembers to ask for it.
    const told = game.markFlag('fener-yandi');
    expect(told).toMatch(/^Recorded: .*Sarp Fener.* Reward koyun-odulu given: .*earns 400 XP/);
    expect(game.character('lira').xp).toBe(xp + 400);
    expect(gold()).toBe(gp + 40);
    expect(game.scenario).toMatchObject({ flags: ['fener-yandi'], rewards: ['koyun-odulu'] });
    expect(events.length).toBeGreaterThan(logged);
    // The same turn's grant_reward finds it given, and the flag marked again brings nothing more.
    expect(game.grantReward('koyun-odulu')).toMatch(/already given/);
    expect(game.markFlag('fener-yandi')).not.toMatch(/Reward/);
    expect(game.character('lira').xp).toBe(xp + 400);
    // A reward that follows nothing stays the GM's to give.
    expect(game.moveParty('sarp-fener')).not.toMatch(/Reward/);
    expect(game.scenario!.rewards).toEqual(['koyun-odulu']);
  });

  it('gives every reward a flag brings, a reward of two flags once, and the one that waits at a place on arrival', () => {
    const { game } = table(seededRng(6));
    game.startScenario('sunken-bell');
    expect(game.moveParty('batik-kule')).toMatch(/Reward kuleye-varis given: .*1500 XP/);
    expect(game.moveParty('batik-kule')).not.toMatch(/Reward/);
    const freed = game.markFlag('dalga-ozgur');
    expect(freed).toMatch(/Reward canin-kaderi given/);
    expect(freed).toMatch(/Reward denizin-tesekkuru given: .*Trident of Fish Command/);
    expect(game.markFlag('batik-mercek-cikarildi')).not.toMatch(/Reward/);
    expect(game.scenario!.rewards).toEqual(['kuleye-varis', 'canin-kaderi', 'denizin-tesekkuru']);
  });

  it('records the flag when nobody stands to take what it brings, and gives it when the flag is marked again', () => {
    const { game } = table(seededRng(6));
    game.startScenario('dying-light');
    for (const character of game.party) character.dead = true;
    expect(game.markFlag('fener-yandi')).toMatch(/^Recorded: [^:]+$/);
    expect(game.scenario).toMatchObject({ flags: ['fener-yandi'], rewards: [] });
    // A save from before this rule looks the same: the flag is there, the reward is not.
    for (const character of game.party) character.dead = false;
    expect(game.markFlag('fener-yandi')).toMatch(/Reward koyun-odulu given/);
    expect(game.scenario!.rewards).toEqual(['koyun-odulu']);
  });

  it('draws the items of a scenario that has more of them than one game shows', () => {
    const { game } = table(seededRng(8));
    game.startScenario('clatters-load');
    const drawn = game.scenario!.draws!.bulunanlar!;
    const offered = loadScenario('clatters-load').draws!.find((draw) => draw.id === 'bulunanlar')!.from.map((item) => item.index);
    expect(drawn.length).toBeGreaterThanOrEqual(2);
    expect(drawn.length).toBeLessThan(offered.length);
    expect(offered).toEqual(expect.arrayContaining(drawn));
    // The GM is told of what was drawn and of nothing else.
    const brief = game.scenarioBrief()!;
    for (const index of offered) expect(brief.includes(index)).toBe(drawn.includes(index));
  });

  it('keeps what the GM adds to the world, and lets the party go to a place it made', () => {
    const save = unsavedParty();
    const store = new GameStore(save);
    const game = new Game({ log: new EventLog(save), rng: seededRng(6), store, seedParty: true });
    game.startScenario('dying-light');
    const island = { id: 'cam-adasi', kind: 'place', name: 'Cam Adası', note: 'Burada kimse yalan söyleyemez.', scene: 'open-sea' };
    expect(game.recordWorld(island)).toBe('Recorded: Cam Adası (cam-adasi, place).');
    expect(game.recordWorld({ id: 'camci', kind: 'person', name: 'Camcı Usta', note: 'Bir şarkı karşılığı yol gösterir.', at: 'cam-adasi' })).toMatch(/^Recorded/);
    expect(game.recordWorld({ id: 'borc', kind: 'thread', name: 'Şarkı borcu', note: 'Parti Camcı Usta\'ya bir şarkı borçlu.' })).toMatch(/^Recorded/);
    // A place needs its picture, an entry has to be somewhere real, and the scenario's own places are not the GM's to rewrite.
    expect(() => game.recordWorld({ ...island, id: 'kule', scene: undefined })).toThrow(/scene/);
    expect(() => game.recordWorld({ id: 'kedi', kind: 'person', name: 'Kedi', note: 'Miyavlar.', at: 'ay' })).toThrow(/not a location/);
    expect(() => game.recordWorld({ ...island, id: 'martidere' })).toThrow(/pick another id/);
    expect(game.scenario!.chronicle).toHaveLength(3);

    // Away from the island the GM is reminded of the open thread in full and of the rest by name.
    expect(game.scenarioProgress()).toMatch(/Şarkı borcu[^\n]*bir şarkı borçlu[\s\S]*Elsewhere: [^\n]*Cam Adası/);
    expect(game.scenarioProgress()).not.toContain('yalan söyleyemez');
    expect(game.moveParty('cam-adasi')).toBe('The party is now at Cam Adası (cam-adasi).');
    expect(game.scenarioView()).toMatchObject({ locationId: 'cam-adasi', locationName: 'Cam Adası', scene: 'open-sea' });
    expect(game.scenarioBrief()).toMatch(/CURRENT PLACE: Cam Adası/);
    expect(game.scenarioProgress()).toMatch(/yalan söyleyemez[\s\S]*Camcı Usta[^\n]*yol gösterir/);

    // Writing under the same id replaces the entry; a settled thread drops to a name.
    expect(game.recordWorld({ id: 'borc', kind: 'thread', name: 'Şarkı borcu', note: 'Ödendi.', closed: true })).toMatch(/^Updated/);
    expect(game.scenario!.chronicle).toHaveLength(3);
    expect(game.scenarioProgress()).not.toContain('Ödendi.');

    // The chronicle is saved with the scenario, and a game saved before it existed loads with an empty one.
    const reopened = () => new Game({ log: game.log, rng: seededRng(6), store });
    expect(reopened().scenario!.chronicle).toHaveLength(3);
    const { chronicle: _, ...old } = game.scenario!;
    store.set('scenario', { ...old, locationId: 'martidere' });
    expect(reopened().scenario).toMatchObject({ locationId: 'martidere', chronicle: [] });
  });
});

describe('items on the server', () => {
  const count = (game: Game, id: string, index: string): number => game.character(id).inventory.find((item) => item.index === index)?.count ?? 0;

  it('hands out the magic potions of a reward, and refuses what the rule data does not know', () => {
    const { game } = table(seededRng(4));
    game.startScenario('forty-days');
    // The reward names "Potions of Healing", the entry of the rule data for every grade: a plain Potion of Healing goes into the pack.
    expect(game.grantReward('ilk-gece')).toMatch(/1 x Potion of Healing[,.]/);
    expect(count(game, 'lira', 'potion-of-healing')).toBe(1);
    expect(game.giveItems('lira', [{ index: 'potion-of-flying', count: 2 }])).toMatch(/2 x Potion of Flying/);
    expect(game.giveItems('lira', [{ index: 'potion-of-healing-greater', count: 1 }])).toMatch(/Potion of Healing \(Greater\)/);
    expect(() => game.giveItems('lira', [{ index: 'vorpal-spoon', count: 1 }])).toThrow(/neither SRD equipment nor an SRD magic item/);
    // Nothing at all is not a gift, and a number without dice is not a roll: neither is written to the log.
    expect(() => game.giveItems('lira', [], 0)).toThrow(/Nothing to give/);
    // Coins that are not there cannot be spent.
    expect(() => game.giveItems('lira', [], -(game.character('lira').gp + 1))).toThrow(/has only \d+ GP/);
  });

  it('rolls what a player says their character finds, and gives it only when it is taken', () => {
    // d20 by d20: nothing, an ordinary thing (1d15), useful gear (1d15), a curiosity (2d10+10), a magic item twice.
    const dice = [3, 9, 5, 17, 7, 19, 4, 6, 20, 2, 1, 1, 1];
    const { game } = table({ die: (sides) => Math.min(sides, dice.shift() ?? 1) });
    expect(game.findItem('lira', 'a golden crown', 'throne')).toMatch(/^Nothing of use \(d20 3\)/);
    expect(game.pendingFinds).toEqual([]);
    expect(() => game.findItem('tavi', 'a ruby', ' Throne ')).toThrow(/already been searched/);
    expect(game.findItem('lira', 'an old coat', 'wardrobe')).toMatch(/^Find f1 \(d20 9\): an ordinary thing worth 5 GP/);
    expect(game.pendingFinds).toMatchObject([{ id: 'f1', tier: 'plain', gp: 5, what: 'an old coat', place: 'wardrobe' }]);
    expect(game.findItem('lira', 'a knife', 'kitchen')).toMatch(/^Find f2 \(d20 17\): useful gear/);
    // Three finds between two rests, and none in a fight.
    expect(() => game.findItem('lira', 'a ring', 'cellar')).toThrow(/found enough for now/);
    expect(() => game.takeFind('lira', 'f9', { name: 'Crown' })).toThrow(/No find "f9" is waiting/);
    expect(() => game.takeFind('lira', 'f1')).toThrow(/needs a name/);
    expect(() => game.takeFind('lira', 'f1', { index: 'dagger' })).toThrow(/not a piece of SRD equipment/);
    const gp = game.character('lira').gp;
    expect(game.takeFind('lira', 'f1', { name: 'Worn wizard robe' })).toMatch(/Worn wizard robe \(5 GP\)/);
    expect(game.views().find((view) => view.id === 'lira')!.inventory.find((item) => item.index === 'found-1')).toMatchObject({ name: 'Worn wizard robe', gp: 5, count: 1 });
    expect(game.character('lira').gp).toBe(gp);
    expect(() => game.takeFind('lira', 'f1', { name: 'Again' })).toThrow(/No find/);
    expect(() => game.takeFind('lira', 'f2', { index: 'plate-armor' })).toThrow(/25 GP or less/);
    const daggers = count(game, 'lira', 'dagger');
    game.takeFind('lira', 'f2', { index: 'dagger' });
    expect(count(game, 'lira', 'dagger')).toBe(daggers + 1);
    // A Short Rest lets the party find again; a Long Rest also frees the places and clears what was left lying.
    game.shortRest();
    expect(game.findItem('doran', 'a strange coin', 'well')).toMatch(/^Find f3 \(d20 19\): a Common curiosity worth 20 GP/);
    game.takeFind('doran', 'F3', { name: 'Humming coin', note: 'Hums softly near running water' });
    expect(game.character('doran').inventory.find((item) => item.index === 'found-3')).toMatchObject({ note: 'Hums softly near running water', gp: 20 });
    const lucky = game.findItem('doran', 'a wand', 'altar');
    expect(lucky).toMatch(/^Find f4 \(d20 20, then 2\): an Uncommon magic item, one of: /);
    const offers = game.pendingFinds[0]!.offers!;
    expect(offers).toHaveLength(3);
    expect(() => game.takeFind('doran', 'f4', { name: 'Wand of Everything' })).toThrow(/is one of/);
    game.longRest();
    expect(game.pendingFinds).toEqual([]);
    expect(() => game.takeFind('doran', 'f4', { index: offers[0]! })).toThrow(/No find/);
    expect(() => game.findItem('lira', 'a golden crown', 'throne')).not.toThrow();
    game.startCombat({ monsters: [{ monster: 'goblin-warrior', count: 1 }] });
    expect(() => game.findItem('lira', 'a sword', 'floor')).toThrow(/middle of a fight/);
  });

  it('lets go of a find its player did not take, once the GM has heard the answer and told on', () => {
    const dice = [9, 5];
    const { game } = table({ die: (sides) => Math.min(sides, dice.shift() ?? 1) });
    game.findItem('lira', 'an old coat', 'wardrobe');
    // The turn that asks "do you take it?", then the turn that hears "leave it".
    game.log.append({ type: 'narration', text: 'Eski bir cübbe. Alıyor musun?' });
    expect(game.pendingFinds).toMatchObject([{ id: 'f1' }]);
    game.log.append({ type: 'narration', text: 'Cübbeyi dolapta bırakıyorsun.' });
    expect(game.pendingFinds).toEqual([]);
    expect(() => game.takeFind('lira', 'f1', { name: 'Old Coat' })).toThrow(/No find "f1" is waiting/);
  });

  it('passes items and coins from one character to another, and only what the giver has', () => {
    const { game } = table(seededRng(4));
    game.giveItems('lira', [{ index: 'javelin', count: 2 }], 5);
    const before = { lira: game.character('lira').gp, tavi: game.character('tavi').gp, javelins: count(game, 'tavi', 'javelin'), held: count(game, 'lira', 'javelin') };
    expect(game.giveItems('tavi', [{ index: 'javelin', count: 1 }], 5, 'lira')).toMatch(/Lira.*Tavi.*1 x Javelin, 5 GP/);
    expect(game.character('lira').gp).toBe(before.lira - 5);
    expect(game.character('tavi').gp).toBe(before.tavi + 5);
    expect(count(game, 'lira', 'javelin')).toBe(before.held - 1);
    expect(count(game, 'tavi', 'javelin')).toBe(before.javelins + 1);
    // Nothing changes hands when one piece of it is missing.
    expect(() => game.giveItems('tavi', [{ index: 'javelin', count: 1 }, { index: 'potion-of-flying', count: 1 }], 0, 'lira')).toThrow(/Lira has no potion-of-flying/);
    expect(() => game.giveItems('tavi', [{ index: 'javelin', count: before.held }], 0, 'lira')).toThrow(/only \d+ x javelin/);
    expect(() => game.giveItems('tavi', [], game.character('lira').gp + 1, 'lira')).toThrow(/Lira has only/);
    expect(() => game.giveItems('tavi', [], -1, 'lira')).toThrow(/positive/);
    expect(() => game.giveItems('lira', [], 1, 'lira')).toThrow(/themselves/);
    expect(count(game, 'lira', 'javelin')).toBe(before.held - 1);
    expect(game.character('lira').gp).toBe(before.lira - 5);
    expect(() => game.rollDice('GM', '520')).toThrow(/no dice/);
    expect(game.rollDice('GM', '2d6+3').result.terms).toHaveLength(1);
  });

  it('lets a player drink a potion outside a fight, and use what the GM hands over in one', () => {
    const { game, events } = table(seededRng(4));
    game.giveItems('lira', [{ index: 'potion-of-healing', count: 2 }, { index: 'potion-of-heroism', count: 1 }]);
    const sheet = (index: string) => game.views().find((view) => view.id === 'lira')!.inventory.find((entry) => entry.index === index)!;
    // Nobody is hurt: the potion would be wasted on everyone. Heroism suits the whole party.
    expect(sheet('potion-of-healing')).toMatchObject({ use: 'drink', drinkers: [] });
    expect(sheet('potion-of-heroism').drinkers).toEqual(['lira', 'doran', 'maren', 'tavi']);
    game.damage('lira', 6, 'a fall');
    expect(sheet('potion-of-healing').drinkers).toEqual(['lira']);
    const before = game.character('lira').hp;
    const report = game.command({ type: 'item', actorId: 'lira', item: 'potion-of-healing' });
    expect(report.lines[0]).toBe('Lira Potion of Healing kullanıyor.');
    expect(game.character('lira').hp).toBeGreaterThan(before);
    expect(count(game, 'lira', 'potion-of-healing')).toBe(1);
    expect(events.some((event) => event.type === 'combat' && event.events.some((entry) => entry.type === 'item'))).toBe(true);
    // A flask of acid needs an enemy: outside a fight there is none.
    game.giveItems('lira', [{ index: 'acid', count: 1 }]);
    expect(() => game.command({ type: 'item', actorId: 'lira', item: 'acid' })).toThrow(RuleError);

    game.startCombat({ monsters: [{ monster: 'goblin-warrior', count: 1 }] });
    expect(sheet('potion-of-healing').drinkers).toBeUndefined();
    // Whoever is up gets a potion from the GM in the middle of the fight, and drinks it.
    const up = game.combatView()!.currentId;
    game.giveItems(up, [{ index: 'potion-of-heroism', count: 1 }]);
    expect(game.combatView()!.options!.items.find((option) => option.item === 'potion-of-heroism')).toMatchObject({ name: 'Potion of Heroism', count: 1, cost: 'bonus' });
    game.command({ type: 'item', actorId: up, item: 'potion-of-heroism' });
    expect(game.combatView()!.combatants.find((c) => c.id === up)!.tempHp).toBe(10);
    // Coins handed over in the fight are still in the purse after it.
    const purse = game.character(up).gp;
    game.giveItems(up, [], 7);
    expect(game.views().find((view) => view.id === up)!.gp).toBe(purse + 7);
    game.endCombat('party');
    expect(game.character(up).gp).toBe(purse + 7);
    expect(count(game, up, 'potion-of-heroism')).toBe(0);
    expect(count(game, 'lira', 'potion-of-healing')).toBe(1);
  });
});

describe('the GM side', () => {
  it('describes the party, the scenario and the fight in the prompts', () => {
    const { game, events } = table(seededRng(7));
    const free = buildSystemPrompt(game);
    expect(free).toMatch(/Lira \(id: lira\): level 1 human Fighter/);
    expect(free).toMatch(/Rules terms are Turkish and capitalised/);
    expect(free).not.toMatch(/GM NOTES/);
    expect(free).not.toMatch(/\d+\/\d+ Hit Points/);
    // Four level 1 characters: the fight budget and the shared rolls are sized for all of them.
    expect(free).toMatch(/Fight budget for this party, total monster XP: low 200, moderate 300, high 400\./);
    expect(free).toMatch(/Rolls with several characters at the table:\n- One attempt is one roll/);
    expect(buildTurnPrompt([], game)).toMatch(/Lira: \d+\/\d+ Hit Points[\s\S]*Open the game/);

    game.startScenario('dying-light');
    const told = buildSystemPrompt(game);
    expect(told).toMatch(/===== GM NOTES =====/);
    // The scenario's notes carry the roll rules themselves; the budget stays for fights the GM improvises.
    expect(told).toMatch(/Fight budget for this party/);
    expect(told.match(/One attempt is one roll/g)).toHaveLength(1);
    game.startCombat({ monsters: [{ monster: 'wolf' }] });
    const prompt = buildTurnPrompt(events, game);
    expect(prompt).toMatch(/\[rules engine\] Öncelik sırası:/);
    expect(prompt).toMatch(/A fight is in progress[\s\S]*Wolf \(enemy, id wolf-1\)/);
  });

  it('shows the GM a fight in full until its end is told, then only how it ended', () => {
    const { game, events } = table(seededRng(3));
    const fightLines = () => buildTurnPrompt(events, game).split('\n').filter((line) => line.startsWith('[rules engine]'));
    game.log.append({ type: 'player_action', actor: 'Lira', text: 'Kapıyı tekmeliyorum.' });
    game.startCombat({ monsters: [{ monster: 'goblin-warrior', count: 2 }] });
    game.log.append({ type: 'narration', text: 'İki goblin karanlıktan fırlıyor.' });
    expect(fightLines()[0]).toMatch(/Öncelik sırası:/);
    playFight(game);
    const whole = fightLines();
    expect(whole.length).toBeGreaterThan(5);
    expect(whole.at(-1)).toMatch(/Savaş bitti/);

    game.log.append({ type: 'narration', text: 'Son goblin de düşüyor.' });
    expect(fightLines()).toEqual([whole.at(-1)]);
    expect(buildTurnPrompt(events, game)).toMatch(/Kapıyı tekmeliyorum[\s\S]*İki goblin[\s\S]*Savaş bitti[\s\S]*Son goblin/);

    game.startCombat({ monsters: [{ monster: 'wolf' }] });
    expect(fightLines()[1]).toMatch(/Öncelik sırası:/);
  });

  it('starts the log at the same event for several turns, so what was told stays in the prompt cache', () => {
    const { game } = table(seededRng(3));
    let before: string[] = [];
    let kept = 0;
    const turns = 150;
    for (let turn = 0; turn < turns; turn += 1) {
      game.log.append({ type: 'player_action', actor: 'Ada', text: `Hamle ${turn}` });
      const history = game.log.recent(HISTORY_WINDOW);
      const { told, now } = turnPrompt(history, game);
      expect(now).toMatch(new RegExp(`Hamle ${turn}\\n\\nThe party right now`));
      const events = condenseHistory(history).length;
      expect(events).toBeGreaterThanOrEqual(Math.min(40, history.length));
      expect(events).toBeLessThan(40 + 32);
      if (before.every((piece, index) => piece === told[index])) kept += 1;
      before = told;
      game.log.append({ type: 'dice_roll', actor: 'GM', result: { expression: '1d4', terms: [], modifier: 0, total: 2 } });
      game.log.append({ type: 'narration', text: `Anlatım ${turn}` });
    }
    expect(kept / turns).toBeGreaterThan(0.9);
  });

  it('still starts at a steady event when a long fight fills the log', () => {
    const lines = ['Vuruş'];
    const history = (first: number): GameEvent[] =>
      Array.from({ length: 500 }, (_, index) => {
        const seq = first + index;
        const base = { seq, at: '2026-12-22T00:00:00.000Z' };
        if (index === 499) return { ...base, type: 'narration', text: 'Bitti.' };
        const events: CombatEvent[] = seq > 520 && index === 498 ? [{ type: 'combat_end', winner: 'party', xp: 0 }] : [];
        return index > 30 ? { ...base, type: 'combat', events, lines } : { ...base, type: 'player_action', actor: 'Ada', text: `${seq}` };
      });
    const starts = [101, 102, 110].map((first) => condenseHistory(history(first))[0]!.seq);
    expect(new Set(starts)).toEqual(new Set([128]));
  });

  it('tells the GM what each character is trained with and speaks', () => {
    const { game } = table(seededRng(8));
    // Doran, a Rogue: his tools for a check made with them, and Thieves' Cant beside Common and the two languages of a Halfling.
    expect(buildSystemPrompt(game)).toMatch(/Proficient skills: [^\n]+\. Tools: thieves-tools\. Languages: Common, Halfling, Gnomish, Thieves' Cant\./);
  });

  it('exposes the game through tools that report refusals instead of throwing', async () => {
    const { game } = table(seededRng(8));
    const tools = buildGmTools(game);
    // Scenario tools are offered only while a scenario is loaded.
    expect(tools.map((entry) => `mcp__game__${entry.name}`)).toEqual(gmToolNames(game));
    expect(tools).toHaveLength(16);
    expect(GM_TOOL_NAMES).toHaveLength(23);
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await tools.find((entry) => entry.name === name)!.handler(args as never, {} as never);
      return { text: (result.content[0] as { text: string }).text, isError: result.isError === true };
    };
    expect(await call('ability_check', { character: 'Doran', skill: 'stealth', dc: 12, reason: 'gizlice geçiş' })).toMatchObject({ isError: false });
    // A tool goes by its index or by its English name; the result names it by its index.
    const lock = await call('ability_check', { character: 'Doran', ability: 'dex', tool: "Thieves' Tools", dc: 12, reason: 'kilit' });
    expect(lock).toMatchObject({ isError: false, text: expect.stringMatching(/^Doran dex check with thieves-tools, /) });
    expect(game.log.recent(5).findLast((event) => event.type === 'ability_check')).toMatchObject({ tool: 'thieves-tools' });
    expect(await call('ability_check', { character: 'Doran', ability: 'dex', tool: 'crowbar', dc: 12, reason: 'kilit' })).toMatchObject({ isError: true, text: expect.stringMatching(/"crowbar" is not a tool/) });
    expect((await call('start_combat', { monsters: [{ monster: 'goblin' }] })).text).toMatch(/Close matches: .*goblin-warrior/);
    // An ogre is worth 450 XP: too much for four level 1 characters unless the GM means it.
    const tooMuch = await call('start_combat', { monsters: [{ monster: 'ogre' }] });
    expect(tooMuch).toMatchObject({ isError: true });
    expect(tooMuch.text).toMatch(/worth 450 XP, above this party's fight budget \(low 200, moderate 300, high 400\)/);
    expect(game.inCombat).toBe(false);
    const fight = await call('start_combat', { monsters: [{ monster: 'goblin-warrior', count: 2 }], surprised: 'enemy' });
    expect(fight.text).toMatch(/Öncelik sırası:[\s\S]*The fight goes on[\s\S]*worth 100 XP against a fight budget of low 200/);
    expect(await call('rest', { kind: 'long' })).toMatchObject({ isError: true });
    expect((await call('end_combat', { outcome: 'party_wins', xp: 100 })).text).toMatch(/Savaş bitti/);
    expect((await call('give_items', { character: 'lira', items: [{ index: 'excalibur', count: 1 }] })).isError).toBe(true);

    game.startScenario('dying-light');
    const withScenario = buildGmTools(game);
    // All of them but the one that waits for a character to die.
    expect(withScenario.map((entry) => `mcp__game__${entry.name}`)).toEqual(GM_TOOL_NAMES.filter((name) => !name.endsWith('revive_character')));
    const moved = await withScenario.find((entry) => entry.name === 'move_party')!.handler({ location: 'x' } as never, {} as never);
    expect(moved.isError).toBe(true);
    const record = withScenario.find((entry) => entry.name === 'record_world')!;
    expect((await record.handler({ id: 'cam-adasi', kind: 'place', name: 'Cam Adası', note: 'Kimse yalan söyleyemez.' } as never, {} as never)).isError).toBe(true);
    expect((await record.handler({ id: 'cam-adasi', kind: 'place', name: 'Cam Adası', note: 'Kimse yalan söyleyemez.', scene: 'open-sea' } as never, {} as never)).isError).toBeFalsy();
    expect(game.scenario!.chronicle).toHaveLength(1);
  });

  it('cuts the options for the players off the narration', () => {
    const text = 'Kapı gıcırdayarak açılıyor.\n\n>>>\n- Kapıyı dinle\n- Geri çekil\n3. Meşaleyi yak';
    expect(splitNarration(text)).toEqual({ narration: 'Kapı gıcırdayarak açılıyor.', suggestions: ['Kapıyı dinle', 'Geri çekil', 'Meşaleyi yak'] });
    expect(splitNarration('Yalnızca anlatım > burada.')).toEqual({ narration: 'Yalnızca anlatım > burada.', suggestions: [] });

    // However the stream is cut up, the players see the narration and never the marker or the options.
    for (const size of [1, 2, 3, 7, 200]) {
      const stream = new NarrationStream();
      let shown = '';
      for (let i = 0; i < text.length; i += size) shown += stream.push(text.slice(i, i + size));
      shown += stream.end();
      expect(shown.trim()).toBe('Kapı gıcırdayarak açılıyor.');
    }
    // Some models put the marker in front of every option, or close the list with one.
    const loose = 'Kapı açıldı.\n\n>>> Kapıyı dinle\n>>> Geri çekil\n<<<';
    expect(splitNarration(loose)).toEqual({ narration: 'Kapı açıldı.', suggestions: ['Kapıyı dinle', 'Geri çekil'] });
    for (const size of [1, 3, 200]) {
      const stream = new NarrationStream();
      let shown = '';
      for (let i = 0; i < loose.length; i += size) shown += stream.push(loose.slice(i, i + size));
      expect((shown + stream.end()).trim()).toBe('Kapı açıldı.');
    }
    const plain = new NarrationStream();
    expect(plain.push('İlk satır\n>') + plain.push(' ikinci') + plain.end()).toBe('İlk satır\n> ikinci');
  });
});
