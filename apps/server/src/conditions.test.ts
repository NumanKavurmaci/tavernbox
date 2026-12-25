import { fixedRng, seededRng, type CheckGiven, type Rng, type Skill } from '@dnd/rules-engine';
import type { GameEvent } from '@dnd/shared';
import { describe, expect, it } from 'vitest';
import { EventLog } from './event-log.ts';
import { Game, GameError } from './game.ts';
import { buildGmTools } from './gm/tools.ts';
import { buildSystemPrompt, buildTurnPrompt } from './gm/prompt.ts';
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
    expect(notes.map((event) => event.text)).toEqual([`Lira 7 hasar aldı (zehirli iğne). Sağlık Puanı: ${hp - 7}.`, 'Lira artık Zehirlenmiş (zehirli iğne). Tedavi edilene kadar sürer.']);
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
    // A name the rules do not know is refused with what to do instead.
    expect(await call('saving_throw', { character: 'doran', poison: 'Kara Zehir', reason: 'x' })).toMatchObject({ failed: true, text: expect.stringMatching(/not an SRD poison/) });
    expect(await call('saving_throw', { character: 'doran', reason: 'x' })).toMatchObject({ failed: true, text: expect.stringMatching(/needs an ability and a DC/) });
  });

  it('lists the ready poisons in the tool and names the condition rule in the prompt', () => {
    const { game } = table();
    const tool = buildGmTools(game).find((entry) => entry.name === 'saving_throw')!;
    expect((tool.inputSchema as unknown as Record<string, { description?: string }>).poison!.description).toMatch(/: Assassin's Blood, Burnt Othur Fumes, Crawler Mucus, .*, Torpor, Truth Serum, Wyvern Poison$/);
    expect(buildSystemPrompt(game)).toMatch(/give it on_fail/);
    expect(buildSystemPrompt(game)).not.toMatch(/nothing applies a condition/);
  });
});

describe('Poisons with rules of their own, at the table', () => {
  it('puts a character to sleep, who then can attempt nothing until someone wakes them', async () => {
    const { call, view, events } = table(fixedRng([2]));
    const result = await call('saving_throw', { character: 'lira', poison: 'Oil of Taggit', reason: 'şarap' });
    expect(result.text).toMatch(/FAILURE\nLira now has the Poisoned condition until a spell, a potion or your end_condition cures it\. .*\nWhile it lasts Lira is also Unconscious\./);
    expect(view('lira').conditions).toEqual([
      { id: 'poisoned', source: 'şarap', ends: 'cure' },
      { id: 'unconscious', source: 'şarap', ends: 'cure', rides: 'poisoned', wakes: true },
    ]);
    expect(events.find((event) => event.type === 'saving_throw')).toMatchObject({ outcome: { condition: { id: 'poisoned', applied: true }, also: ['unconscious'] } });
    expect(events.filter((event) => event.type === 'character').map((event) => event.text)).toEqual(['Lira artık Zehirlenmiş, Bilinçsiz (şarap). Tedavi edilene kadar sürer.']);
    expect(await call('ability_check', { character: 'lira', skill: 'perception', dc: 10, reason: 'ses' })).toMatchObject({ failed: true, text: expect.stringMatching(/Lira is Unconscious and cannot attempt anything/) });
    // Shaken awake: the GM ends the sleep, and the poison stays.
    expect((await call('end_condition', { character: 'lira', condition: 'unconscious', reason: 'sarsıp uyandırdılar' })).failed).toBe(false);
    expect(view('lira').conditions).toEqual([{ id: 'poisoned', source: 'şarap', ends: 'cure' }]);
  });

  it('wakes a sleeper who takes damage', async () => {
    const { call, view } = table(fixedRng([2]));
    await call('saving_throw', { character: 'lira', poison: 'Essence of Ether', reason: 'buhar' });
    expect(view('lira').conditions?.map((condition) => condition.id)).toEqual(['poisoned', 'unconscious']);
    await call('deal_damage', { character: 'lira', amount: 1, reason: 'tokat' });
    expect(view('lira').conditions).toEqual([{ id: 'poisoned', source: 'buhar', ends: 'long' }]);
  });

  it('plays out at once the saves a poison repeats turn by turn', async () => {
    // Failed, failed, made: two rounds of Crawler Mucus.
    const { call, view, events } = table(fixedRng([2, 2, 20]));
    const hp = view('lira').hp;
    const result = await call('saving_throw', { character: 'lira', poison: 'Crawler Mucus', reason: 'yapışkan salgı' });
    expect(result.text).toMatch(/played out at once: over 2 rounds \(12 seconds\) Lira was Poisoned and Paralyzed\. It is over now: Lira has \d+ Hit Points left and carries no condition from it\./);
    expect(view('lira').conditions).toBeUndefined();
    expect(events.filter((event) => event.type === 'character').map((event) => event.text)).toEqual([`Lira 2 tur boyunca Zehirlenmiş, Felç kaldı (yapışkan salgı), sonra etkisi geçti. Sağlık Puanı: ${hp}.`]);
  });

  it('keeps Midnight Tears from the table until the day turns', async () => {
    const { game, call, view, events } = table(seededRng(7), 'en');
    const result = await call('saving_throw', { character: 'doran', poison: 'Midnight Tears', reason: 'the toast' });
    expect(result).toMatchObject({ failed: false, text: expect.stringMatching(/^Midnight Tears is in Doran's blood\. Nothing is rolled and nothing is felt now/) });
    // Nothing was rolled, nothing is logged and the sheet shows nothing: only the GM knows.
    expect(events).toEqual([]);
    expect(view('doran').conditions).toBeUndefined();
    expect(game.hiddenPoisons).toEqual([{ characterName: 'Doran', source: 'Midnight Tears' }]);
    // An hour by the fire in the morning leaves it be: midnight is what it waits for.
    expect((await call('rest', { kind: 'short' })).text).not.toMatch(/Midnight Tears/);
    expect(game.hiddenPoisons).toHaveLength(1);
    events.length = 0;
    // The day goes by, and the party lies down at eleven at night.
    const rest = await call('rest', { kind: 'long', minutes: 14 * 60 });
    expect(game.timeView()).toMatchObject({ day: 2, hour: 7, part: 'morning', longRestIn: 16 * 60 });
    expect(rest.text).toMatch(/Midnight Tears: Doran (?:made|failed) the saving throw at midnight and took \d+ damage(?: and (?:died|went down))?; the poison is over\. Hit Points: \d+\./);
    expect(game.hiddenPoisons).toEqual([]);
    expect(events.flatMap((event) => (event.type === 'character' && event.characterId === 'doran' ? [event.kind] : []))).toEqual(['long_rest', 'damage']);
  });

  it('lets a character at 0 Hit Points do nothing of its own, while companions can still help', async () => {
    const { game, call, view } = table(seededRng(3), 'en');
    await call('deal_damage', { character: 'lira', amount: view('lira').hp, reason: 'a fall' });
    expect(await call('ability_check', { character: 'lira', skill: 'perception', dc: 10, reason: 'x' })).toMatchObject({ failed: true, text: expect.stringMatching(/Lira is unconscious at 0 Hit Points and cannot attempt anything/) });
    expect(await call('find_item', { character: 'lira', what: 'a coin', place: 'the floor' })).toMatchObject({ failed: true, text: expect.stringMatching(/cannot search for anything/) });
    // The others carry on, and healing brings the fallen one back.
    expect((await call('find_item', { character: 'doran', what: 'a coin', place: 'the floor' })).failed).toBe(false);
    expect((await call('heal', { character: 'lira', amount: 3, reason: 'a potion' })).failed).toBe(false);
    expect((await call('ability_check', { character: 'lira', skill: 'perception', dc: 10, reason: 'x' })).failed).toBe(false);
    expect(game.party.length).toBeGreaterThan(1);
  });

  it('undoes Midnight Tears when the GM ends the Poisoned condition first', async () => {
    const { game, call } = table(seededRng(7), 'en');
    await call('saving_throw', { character: 'doran', poison: 'Midnight Tears', reason: 'the toast' });
    expect((await call('end_condition', { character: 'doran', condition: 'poisoned', reason: 'an antidote' })).failed).toBe(false);
    expect(game.hiddenPoisons).toEqual([]);
    expect((await call('rest', { kind: 'long' })).text).not.toMatch(/Midnight Tears/);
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
    expect(await call('end_condition', { character: 'lira', condition: 'poisoned', reason: 'şifacının panzehiri' })).toEqual({ failed: false, text: 'Lira artık Zehirlenmiş değil (şifacının panzehiri).' });
    expect(view('lira').conditions).toBeUndefined();
    expect(events.at(-1)).toMatchObject({ type: 'character', kind: 'condition' });
    expect((await call('end_condition', { character: 'lira', condition: 'poisoned', reason: 'yine' })).failed).toBe(true);
  });

  it('sleeps off a poison of an hour, and is told so', async () => {
    const { game, view } = await sick(fixedRng([2]), 1);
    expect(view('lira').conditions).toEqual([{ id: 'poisoned', source: 'kadeh', ends: 'short' }]);
    expect(game.shortRest().find((line) => line.startsWith('Lira'))).toMatch(/geçenler: Zehirlenmiş/);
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

describe('Exhaustion at the table', () => {
  it('comes from a save the GM asks for, shows on the character and wears off a level a night', async () => {
    // Lira: d20 3 fails DC 15.
    const { game, events, call, view } = table(fixedRng([3]), 'en');
    const speed = view('lira').speed;
    const result = await call('saving_throw', { character: 'lira', ability: 'con', dc: 15, on_fail: { exhaustion: 2 }, reason: 'the forced march' });
    expect(result.failed).toBe(false);
    expect(result.text).toMatch(/FAILURE\nLira now has Exhaustion 2: -4 on every d20 Test and -10 feet of Speed, which the rules engine applies\. A Long Rest takes one level off; the sixth level kills\.$/);
    expect(view('lira')).toMatchObject({ exhaustion: 2, speed: speed - 10 });
    expect(events.find((event) => event.type === 'saving_throw')).toMatchObject({ success: false, outcome: { exhaustion: { level: 2, dead: false } } });
    expect(events.filter((event) => event.type === 'character').map((event) => [event.kind, event.text])).toEqual([['condition', 'Lira now has Exhaustion 2 (the forced march).']]);
    // The GM sees it with the party, and knows from the prompt what gives it.
    expect(buildTurnPrompt([], game).now).toMatch(/- Lira: \d+\/\d+ Hit Points; Exhaustion 2;/);
    expect(buildSystemPrompt(game)).toMatch(/or levels of Exhaustion for a forced march, hunger, bitter cold or a night without sleep/);
    expect(buildGmTools(game).find((entry) => entry.name === 'saving_throw')!.inputSchema).toHaveProperty('on_fail');

    expect(game.longRest().find((line) => line.startsWith('Lira'))).toMatch(/; Exhaustion down to 1/);
    expect(view('lira').exhaustion).toBe(1);
    expect(game.longRest(16 * 60).find((line) => line.startsWith('Lira'))).toMatch(/; Exhaustion gone/);
    expect(view('lira')).not.toHaveProperty('exhaustion');
    expect(game.longRest(16 * 60).find((line) => line.startsWith('Lira'))).not.toMatch(/Exhaustion/);
  });

  it('kills at the sixth level, and the GM is told', async () => {
    const { game, call, view } = table(fixedRng([3, 3, 3]), 'en');
    for (const levels of [5, 1]) {
      const result = await call('saving_throw', { character: 'lira', ability: 'con', dc: 30, on_fail: { exhaustion: levels }, reason: 'the waste' });
      if (levels === 1) expect(result.text).toMatch(/\nLira reaches Exhaustion 6 and dies of it\.$/);
    }
    expect(view('lira')).toMatchObject({ exhaustion: 6, dead: true, hp: 0 });
    expect(buildTurnPrompt([], game).now).toMatch(/- Lira: DEAD; Exhaustion 6;/);
  });
});

describe('Knocking Out at the table', () => {
  /** Every die at its highest face: whoever swings first hits, and hits hard. */
  const highest: Rng = { die: (sides) => sides };
  /** Plays the fight on: rolls are made as asked, and each character strikes the first enemy still up with a melee attack that spares. */
  function strike(game: Game, rounds: number): void {
    for (let guard = 0; guard < rounds && game.inCombat; guard += 1) {
      const request = game.rollRequest();
      if (request) {
        game.answerRoll(request.characterId, true);
        continue;
      }
      const fight = game.combatView()!;
      const blow = fight.options?.attacks.flatMap((attack) => attack.targets.filter((target) => target.how === 'melee').map((target) => ({ weapon: attack.weapon, targetId: target.id })))[0];
      if (blow) game.command({ type: 'attack', actorId: fight.currentId, ...blow, nonlethal: true });
      else game.command({ type: 'end_turn', actorId: fight.currentId });
    }
  }

  it('wins the fight without a death, and the log and the GM say who was spared', async () => {
    const { game, events, call } = table(highest, 'en');
    game.startCombat({ monsters: [{ monster: 'bandit' }] });
    strike(game, 200);
    expect(game.inCombat).toBe(false);
    const lines = events.flatMap((event) => (event.type === 'combat' ? event.lines : []));
    expect(lines).toContain('Bandit is knocked out: Unconscious at 1 Hit Point, not killed.');
    expect(lines).toContain('Knocked out and left alive: Bandit.');
    expect(lines.some((line) => /^The fight is over: the party won and gains \d+ XP\.$/.test(line))).toBe(true);
    expect(lines).not.toContain('Bandit died.');

    // A fight the GM ends early: the one who was knocked out is named, the one still standing is not.
    await call('start_combat', { monsters: [{ monster: 'bandit', count: 2 }] });
    for (let guard = 0; guard < 200 && !game.combatView()?.combatants.some((c) => c.side === 'enemy' && c.health === 'down'); guard += 1) strike(game, 1);
    const fight = game.combatView()!;
    expect(fight.combatants.filter((c) => c.side === 'enemy').map((c) => [c.health, c.conditions.includes('unconscious')])).toContainEqual(['down', true]);
    expect(game.combatBrief()).toMatch(/Bandit( \d)? \(enemy, id [^)]+\): knocked out,/);
    const ended = await call('end_combat', { outcome: 'party_wins', xp: 50 });
    expect(ended.text).toMatch(/The fight is over\. Narrate how it ended\. Knocked out and left alive: Bandit( \d)?\. They lie Unconscious at 1 Hit Point and come to after a Short Rest, or sooner if healed\.$/);
  });
});

describe('rules for the circumstances of a check', () => {
  it('gives the attitude of a creature and the pace of travel to the skills they bear on, and to no other', async () => {
    const { game, call } = table(seededRng(2), 'en');
    const check = (skill: Skill, given: CheckGiven, mode?: 'advantage') => game.askAbilityCheck({ characterId: 'lira', skill, dc: 10, given, ...(mode ? { mode } : {}) });
    // Influence: Advantage toward a Friendly creature, Disadvantage toward a Hostile one.
    expect(await check('persuasion', 'friendly')).toMatchObject({ mode: 'advantage', advantage: ['Friendly'] });
    expect(await check('animal-handling', 'friendly')).toMatchObject({ mode: 'advantage', advantage: ['Friendly'] });
    expect(await check('intimidation', 'hostile')).toMatchObject({ mode: 'disadvantage', disadvantage: ['Hostile'] });
    expect(await check('athletics', 'friendly')).toMatchObject({ mode: 'normal' });
    // What the GM grants on top is weighed against it as always.
    expect(await check('deception', 'hostile', 'advantage')).toMatchObject({ mode: 'normal', advantage: ['GM'], disadvantage: ['Hostile'] });
    // Travel: a Fast pace hampers Perception, Survival and Stealth, a Normal one Stealth, and a Slow one helps the first two.
    expect(await check('perception', 'fast-pace')).toMatchObject({ mode: 'disadvantage', disadvantage: ['Fast pace'] });
    expect(await check('survival', 'fast-pace')).toMatchObject({ mode: 'disadvantage' });
    expect((await check('stealth', 'normal-pace')).disadvantage).toContain('Normal pace');
    expect(await check('perception', 'normal-pace')).toMatchObject({ mode: 'normal' });
    expect(await check('survival', 'slow-pace')).toMatchObject({ mode: 'advantage', advantage: ['Slow pace'] });
    expect((await check('stealth', 'slow-pace')).advantage ?? []).not.toContain('Slow pace');
    // The GM names it on the check.
    expect(buildGmTools(game).find((entry) => entry.name === 'ability_check')!.inputSchema).toHaveProperty('given');
    expect((await call('ability_check', { character: 'lira', skill: 'persuasion', dc: 10, given: 'friendly', reason: 'the guard' })).failed).toBe(false);
  });
});
