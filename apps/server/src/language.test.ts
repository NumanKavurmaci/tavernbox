import { seededRng, type CombatEvent } from '@dnd/rules-engine';
import { listScenarios, pregens } from '@dnd/scenarios';
import type { GameEvent } from '@dnd/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.ts';
import { describeCombatEvents } from './describe.ts';
import { EventLog } from './event-log.ts';
import { Game } from './game.ts';
import { buildSystemPrompt } from './gm/prompt.ts';
import { unsavedParty } from './party-save.ts';
import { LANGUAGES, PHRASES, installLanguage, type Language } from './phrases.ts';
import { arena, hero, monster, pc } from './rules/helpers.ts';
import { GameStore } from './store.ts';

/**
 * The language the game is played in: one per install, chosen in .env. It
 * decides the log, the scenarios and the GM's prose; rules terms are English
 * in every language.
 */

function table(language?: Language) {
  const save = unsavedParty();
  const log = new EventLog(save);
  const game = new Game({ log, rng: seededRng(3), store: new GameStore(save), seedParty: true, ...(language ? { language } : {}) });
  const events: GameEvent[] = [];
  log.subscribe((event) => events.push(event));
  const texts = () => events.flatMap((event) => (event.type === 'character' ? [event.text] : event.type === 'combat' ? event.lines : []));
  return { game, texts };
}

const TURKISH_LETTERS = /[çğıöşüÇĞİÖŞÜ]/;

describe('the language of an install', () => {
  it('comes from GAME_LANGUAGE, and is Turkish when nothing is set', () => {
    expect(installLanguage({})).toBe('tr');
    expect(installLanguage({ GAME_LANGUAGE: '' })).toBe('tr');
    expect(installLanguage({ GAME_LANGUAGE: ' EN ' })).toBe('en');
    expect(installLanguage({ GAME_LANGUAGE: 'tr' })).toBe('tr');
    expect(() => installLanguage({ GAME_LANGUAGE: 'de' })).toThrow(/GAME_LANGUAGE/);
  });

  it('has every sentence in every language', () => {
    const shape = (value: unknown): unknown =>
      typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, shape(entry)])) : typeof value;
    for (const language of LANGUAGES) expect(shape(PHRASES[language]), language).toEqual(shape(PHRASES.tr));
    // English sentences hold no Turkish words; the plain strings are easy to check.
    const plain = Object.values(PHRASES.en).filter((entry): entry is string => typeof entry === 'string');
    expect(plain.filter((text) => TURKISH_LETTERS.test(text))).toEqual([]);
  });
});

describe('the fight log', () => {
  const enc = arena([pc(hero('lira', 5)), monster('goblin-warrior', 'g1', 'near')]);
  const roll = { mode: 'normal', rolls: [15], natural: 15, modifier: 7, extra: [], total: 22, advantage: [], disadvantage: [] } as const;
  const events: CombatEvent[] = [
    { type: 'attack', attackerId: 'lira', targetId: 'g1', attack: 'Greatsword', roll, armorClass: 15, hit: true, critical: false },
    { type: 'damage', targetId: 'g1', amount: 9, parts: [{ label: 'Greatsword', dice: '2d6+4', type: 'slashing', rolls: [2, 3], total: 9 }], adjustments: ['halved'], source: 'Greatsword', hp: 1 },
    { type: 'condition', targetId: 'g1', condition: 'prone', added: true },
    { type: 'save', combatantId: 'g1', ability: 'dex', dc: 13, success: false, automatic: true, source: 'web' },
    { type: 'death', combatantId: 'g1' },
    { type: 'combat_end', winner: 'party', xp: 50 },
  ] as CombatEvent[];

  it('is Turkish unless the game is played in English', () => {
    expect(describeCombatEvents(events, enc)).toEqual(describeCombatEvents(events, enc, 'tr'));
    expect(describeCombatEvents(events, enc, 'tr')).toEqual([
      "Lira, Goblin Warrior'a Greatsword ile saldırıyor: d20 15 + 7 = 22, isabet.",
      'Goblin Warrior, 9 Slashing damage alıyor (Greatsword, yarıya indi).',
      'Goblin Warrior artık Prone.',
      'Goblin Warrior DEX saving throw (Web): otomatik başarısız.',
      'Goblin Warrior öldü.',
      'Savaş bitti: parti kazandı ve 50 XP kazanıyor.',
    ]);
    expect(describeCombatEvents(events, enc, 'en')).toEqual([
      'Lira attacks Goblin Warrior with Greatsword: d20 15 + 7 = 22, hit.',
      'Goblin Warrior takes 9 Slashing damage (Greatsword, halved).',
      'Goblin Warrior is now Prone.',
      'Goblin Warrior DEX saving throw (Web): automatic failure.',
      'Goblin Warrior died.',
      'The fight is over: the party won and gains 50 XP.',
    ]);
  });

  it('names the features behind what happened', () => {
    const part = { dice: '1d6', rolls: [3], total: 3, type: 'slashing' };
    const vexed = { ...roll, mode: 'advantage', rolls: [4, 15], advantage: ['Vex', 'target Prone'] };
    const told = [
      { type: 'attack', attackerId: 'lira', targetId: 'g1', attack: 'Greatsword', roll: vexed, armorClass: 15, hit: true, critical: false },
      { type: 'damage', targetId: 'g1', amount: 3, parts: [{ ...part, label: 'Graze' }], adjustments: [], source: 'Greatsword' },
      { type: 'damage', targetId: 'g1', amount: 6, parts: [{ ...part, label: 'Greatsword' }, { ...part, label: 'Sneak Attack' }], boosts: ['Rage'], soaks: ['Heavy Armor Master'], adjustments: ['reduced'], source: 'Greatsword' },
      { type: 'condition', targetId: 'g1', condition: 'prone', added: true, source: 'topple' },
      { type: 'condition', targetId: 'g1', condition: 'unconscious', added: true, source: 'dying' },
      { type: 'move', combatantId: 'g1', from: 'near', to: 'near', how: 'push', at: { x: 2, y: 0 }, path: [{ x: 1, y: 0 }, { x: 2, y: 0 }], by: 'Push' },
      { type: 'effect', targetId: 'g1', effect: 'vexed', added: true },
    ] as CombatEvent[];
    expect(describeCombatEvents(told, enc, 'tr')).toEqual([
      "Lira, Goblin Warrior'a Greatsword ile saldırıyor: d20 4/15 (Advantage: Vex, hedef Prone) + 7 = 22, isabet.",
      'Goblin Warrior, 3 Slashing damage alıyor (Greatsword, Graze).',
      'Goblin Warrior, 6 Slashing damage alıyor (Greatsword + Rage + Sneak Attack, azaltıldı: Heavy Armor Master).',
      'Goblin Warrior artık Prone (Topple).',
      'Goblin Warrior artık Unconscious.',
      'Goblin Warrior 10 ft itiliyor (Push).',
      'Goblin Warrior: Vex etkisi başladı.',
    ]);
    expect(describeCombatEvents(told, enc, 'en').slice(1, 4)).toEqual([
      'Goblin Warrior takes 3 Slashing damage (Greatsword, Graze).',
      'Goblin Warrior takes 6 Slashing damage (Greatsword + Rage + Sneak Attack, reduced: Heavy Armor Master).',
      'Goblin Warrior is now Prone (Topple).',
    ]);
  });

  it('names who was knocked out and left alive', () => {
    const spared: CombatEvent[] = [{ type: 'knocked_out', combatantId: 'g1' }, { type: 'combat_end', winner: 'party', xp: 50, spared: ['g1'] }];
    expect(describeCombatEvents(spared, enc, 'tr')).toEqual([
      'Goblin Warrior bayıltıldı: 1 Hit Point ile Unconscious, öldürülmedi.',
      'Savaş bitti: parti kazandı ve 50 XP kazanıyor.',
      'Bayıltılıp sağ bırakılanlar: Goblin Warrior.',
    ]);
    expect(describeCombatEvents(spared, enc, 'en')).toEqual([
      'Goblin Warrior is knocked out: Unconscious at 1 Hit Point, not killed.',
      'The fight is over: the party won and gains 50 XP.',
      'Knocked out and left alive: Goblin Warrior.',
    ]);
  });
});

describe('a game played in English', () => {
  it('writes what happens to the characters in English', () => {
    const { game, texts } = table('en');
    expect(game.language).toBe('en');
    game.damage('lira', 3, 'a trap');
    game.grantInspiration('doran', 'a clever lie');
    game.shortRest();
    game.longRest();
    game.awardXp(400, 'the bridge');
    game.startCombat({ monsters: [{ monster: 'goblin-warrior' }] });
    game.endCombat('party', 40);
    const written = texts();
    expect(written).toContain('Lira took 3 damage (a trap). Hit Points: 9.');
    expect(written).toContain('Doran gained Heroic Inspiration: a clever lie.');
    expect(written.some((text) => /^Lira took a Short Rest/.test(text))).toBe(true);
    expect(written.some((text) => /^Lira took a Long Rest: Hit Points 12, every spell slot and feature is back/.test(text))).toBe(true);
    expect(written).toContain('Lira gained 100 XP (the bridge).');
    expect(written).toContain('Lira gained 10 XP (the fight).');
    expect(written.filter((text) => TURKISH_LETTERS.test(text))).toEqual([]);
  });

  it('writes the same things in Turkish by default', () => {
    const { game, texts } = table();
    expect(game.language).toBe('tr');
    game.damage('lira', 3, 'tuzak');
    game.grantInspiration('doran');
    expect(texts()).toEqual(['Lira 3 damage aldı (tuzak). Hit Points: 9.', 'Doran Heroic Inspiration kazandı.']);
  });

  it('tells the GM to narrate and to offer the options in English', () => {
    const english = buildSystemPrompt(table('en').game);
    expect(english).toMatch(/Language: narrate in English/);
    expect(english).toMatch(/in this scene, in English, at most 80 characters/);
    expect(english).not.toMatch(/Turkish/);
    const turkish = buildSystemPrompt(table().game);
    expect(turkish).toMatch(/Language: narrate in Turkish/);
    expect(turkish).toMatch(/in this scene, in Turkish, at most 80 characters/);
  });

  it('loads the scenario in the game\'s language', () => {
    const { game } = table('en');
    const [first] = listScenarios('en');
    game.startScenario(first!.id);
    expect(game.scenarioView()!.title).toBe(first!.title);
  });
});

describe('the server', () => {
  let close: (() => Promise<unknown>) | undefined;
  afterEach(async () => {
    await close?.();
    close = undefined;
  });

  it('says which language it plays in before anyone signs in, and serves that language', async () => {
    for (const language of LANGUAGES) {
      const app = await buildApp({ database: ':memory:', webOrigins: [], logger: false, language });
      close = () => app.close();
      expect((await app.inject({ method: 'GET', url: '/health' })).json()).toEqual({ ok: true, language });
      const creation = (await app.inject({ method: 'GET', url: '/api/creation' })).json() as { pregens: unknown; scholarSkills: string[] };
      expect(creation.pregens).toEqual(JSON.parse(JSON.stringify(pregens(language))));
      expect(creation.scholarSkills).toContain('arcana');
      const scenarios = (await app.inject({ method: 'GET', url: '/api/scenarios' })).json() as { scenarios: Array<{ id: string; title: string }> };
      expect(scenarios.scenarios.map(({ id, title }) => [id, title])).toEqual(listScenarios(language).map(({ id, title }) => [id, title]));
      await app.close();
      close = undefined;
    }
  });
});
