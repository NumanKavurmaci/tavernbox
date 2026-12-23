import {
  DEFAULT_TABLE_RULES,
  RollExchange,
  applyCommand,
  armorClassOf,
  combine,
  effectiveSpeed,
  startEncounter,
  autoTurn,
  characterCheck,
  characterSave,
  inspiredOnce,
  longRest,
  type Character,
  type CombatCommand,
  type Decisions,
  type Encounter,
  type ExchangeOutcome,
  type Modifiers,
  type Rng,
  type RollRequest,
} from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { ZONES, arena, cast, content, d20s, drawnUp, eventsOf, hero, hit, monster, noDice, pc, plain, turnOf, used, type Step } from './helpers.ts';

/**
 * The d20s a player makes: a saving throw or an ability check waits until its
 * player rolls it, with everything that adds to it on the table, and Heroic
 * Inspiration is spent only when its player says so.
 */

const breath = (...targets: string[]): CombatCommand => ({ type: 'special', actorId: 'm', action: 'Fire Breath', targets });
const inspired = (character: Character, count = 1): Character => ({ ...character, heroicInspiration: count });
const lira = (inspiration = 0) => pc(inspired(hero('lira', 5), inspiration));
const maren = () => pc(hero('maren', 5));
const dragon = (...heroes: ReturnType<typeof pc>[]): Encounter => arena([monster('adult-red-dragon', 'm', 'near'), ...heroes]);

/** Runs engine work the way the server does: every question waits, and gets the next of `answers`. */
function played<T>(work: (rng: Rng, decisions: Decisions) => T, dice: Rng, answers: boolean[]): { value: T; asked: RollRequest[] } {
  const exchange = new RollExchange();
  const asked: RollRequest[] = [];
  for (const answer of [...answers, undefined]) {
    const outcome: ExchangeOutcome<T> = exchange.run(dice, () => true, work);
    if (outcome.done) return { value: outcome.value, asked };
    asked.push(outcome.request);
    if (answer === undefined) break;
    exchange.answer(answer);
  }
  throw new Error(`Still waiting after ${answers.length} answers: ${JSON.stringify(asked.at(-1))}`);
}

const fight = (enc: Encounter, command: CombatCommand, dice: Rng, answers: boolean[]) =>
  played<Step>((rng, decisions) => applyCommand(enc, command, rng, decisions), dice, answers);
const saves = (step: Step) => eventsOf(step.events, 'save').map((event) => [event.combatantId, event.roll?.natural]);

describe('a saving throw in a fight', () => {
  it('waits for its player, one character at a time, and keeps what was already rolled', () => {
    const enc = dragon(lira(), maren());
    // Without anyone to ask the engine rolls at once, as it always did.
    expect(saves(applyCommand(enc, breath('lira', 'maren'), d20s([3, 18])))).toEqual([['lira', 3], ['maren', 18]]);

    const exchange = new RollExchange();
    const dice = d20s([3, 18]);
    const run = () => exchange.run(dice, () => true, (rng, decisions) => applyCommand(enc, breath('lira', 'maren'), rng, decisions));
    const first = run();
    expect(first).toMatchObject({ done: false, request: { kind: 'save', characterId: 'lira', roll: 'save', ability: 'dex', source: 'Fire Breath', mode: 'normal' } });
    // Nothing happened yet: asking again without an answer asks the same thing.
    expect(run()).toEqual(first);
    exchange.answer(true);
    expect(run()).toMatchObject({ done: false, request: { kind: 'save', characterId: 'maren' } });
    exchange.answer(true);
    const done = run();
    // Lira's 3 was rolled before Maren was asked, and it stands.
    expect(done.done && saves(done.value)).toEqual([['lira', 3], ['maren', 18]]);
    expect(enc.combatants.lira!.hp, 'the encounter the command started from is untouched').toBe(lira().hp);
  });

  it('lists everything that is added to the die, and why it is rolled twice', () => {
    const blessed = structuredClone(dragon(maren(), pc(hero('korg', 5))));
    blessed.combatants.maren!.effects.push({ id: 'bless', sourceId: 'maren' });
    blessed.combatants.maren!.conditions.push({ id: 'restrained', source: 'a net' });
    const { asked } = fight(blessed, breath('maren', 'korg'), d20s([9, 9, 9, 9, 9]), [true, true]);
    expect(asked[0]).toMatchObject({
      characterId: 'maren',
      bonuses: [{ label: 'Dexterity', value: -1 }, { label: 'Bless', dice: '+1d4' }],
      mode: 'disadvantage',
      disadvantage: ['Restrained'],
    });
    // A Barbarian is proficient in neither; Danger Sense gives Advantage on Dexterity saves.
    expect(asked[1]).toMatchObject({ characterId: 'korg', mode: 'advantage', advantage: ['Danger Sense'] });
    // The DC is the monster's own business.
    expect(JSON.stringify(asked)).not.toMatch(/"dc"/);

    const wis = structuredClone(arena([monster('cultist-fanatic', 'm', 'near'), maren()]));
    const held = fight(wis, cast('m', 'hold-person', { targets: ['maren'] }), d20s([9]), [true]);
    expect(held.asked[0]!.bonuses).toEqual([{ label: 'Wisdom', value: 4 }, { label: 'Proficiency', value: 3 }]);
  });

  it('asks only the players: monsters and a character fighting for the enemy roll by themselves', () => {
    const enc = arena([maren(), monster('ogre', 'o', 'near')]);
    const { asked, value } = fight(enc, cast('maren', 'sacred-flame', { targets: ['o'] }), d20s([5]), []);
    expect(asked).toEqual([]);
    expect(saves(value)).toEqual([['o', 5]]);
  });

  it('plays a whole enemy turn around the rolls it needs', () => {
    const enc = dragon(lira(), maren());
    const { asked, value } = played((rng, decisions) => autoTurn(enc, rng, decisions), d20s(Array(12).fill(9)), [true, true]);
    expect(asked.map((request) => [request.kind, request.characterId, request.source]).sort()).toEqual([
      ['save', 'lira', 'Fire Breath'],
      ['save', 'maren', 'Fire Breath'],
    ]);
    expect(eventsOf(value.events, 'turn_start')).toHaveLength(1);
  });
});

describe('Heroic Inspiration', () => {
  it('is offered on a failed save, and the new roll stands whatever it is', () => {
    const enc = dragon(lira(1));
    const spent = fight(enc, breath('lira'), d20s([3, 15]), [true, true]);
    expect(spent.asked[1]).toMatchObject({ kind: 'inspiration', characterId: 'lira', roll: 'save', source: 'Fire Breath', failed: { rolls: [3], natural: 3, total: 4 } });
    expect(used(spent.value)).toContain('heroic-inspiration');
    expect(saves(spent.value)).toEqual([['lira', 3], ['lira', 15]]);
    expect(spent.value.encounter.combatants.lira!.heroicInspiration).toBe(0);

    const kept = fight(enc, breath('lira'), d20s([3]), [true, false]);
    expect(used(kept.value)).not.toContain('heroic-inspiration');
    expect(saves(kept.value)).toEqual([['lira', 3]]);
    expect(kept.value.encounter.combatants.lira!.heroicInspiration).toBe(1);
    // A save that succeeds asks nothing more, and neither does a character without Inspiration.
    expect(fight(dragon(pc(inspired(hero('doran', 5)))), breath('doran'), d20s([20]), [true]).asked).toHaveLength(1);
    expect(fight(dragon(lira()), breath('lira'), d20s([3]), [true]).asked).toHaveLength(1);
  });

  it('is offered on a missed attack roll', () => {
    const enc = arena([lira(1), monster('ogre', 'o', 'near')]);
    const again = fight(enc, hit('lira', 'o', 'greatsword'), d20s([2, 15]), [true, true]);
    // The attack roll is its player's own: the weapon and the target are named, the target's Armor Class is not.
    expect(again.asked).toMatchObject([
      { kind: 'attack', roll: 'attack', characterId: 'lira', source: 'Greatsword', target: 'Ogre', bonuses: [{ label: 'Attack bonus', value: 7 }], mode: 'normal' },
      { kind: 'inspiration', roll: 'attack', source: 'Greatsword', target: 'Ogre', bonuses: [{ label: 'Attack bonus', value: 7 }], failed: { natural: 2, total: 9 } },
    ]);
    expect(JSON.stringify(again.asked)).not.toMatch(/armor|"ac"|"dc"/i);
    // The log shows the roll that stands.
    expect(eventsOf(again.value.events, 'attack').map((event) => [event.roll.natural, event.hit])).toEqual([[15, true]]);
    expect(used(again.value)).toContain('heroic-inspiration');
    expect(again.value.encounter.combatants.lira!.heroicInspiration).toBe(0);
    const stays = fight(enc, hit('lira', 'o', 'greatsword'), d20s([2]), [true, false]);
    expect(eventsOf(stays.value.events, 'attack').map((event) => event.hit)).toEqual([false]);
    expect(stays.value.encounter.combatants.lira!.heroicInspiration).toBe(1);
  });

  it('follows the character\'s own switch when its player is not there', () => {
    const away = (auto: boolean) => {
      const enc = structuredClone(dragon(lira(1)));
      enc.combatants.lira!.settings!.autoInspiration = auto;
      const exchange = new RollExchange();
      const outcome = exchange.run(d20s([3, 15]), () => false, (rng, decisions) => applyCommand(enc, breath('lira'), rng, decisions));
      if (!outcome.done) throw new Error('A roll nobody attends is made at once');
      return outcome.value.encounter.combatants.lira!.heroicInspiration;
    };
    expect(away(true)).toBe(0);
    expect(away(false)).toBe(1);
  });

  it('is held up to the limit of the table\'s rules', () => {
    expect(DEFAULT_TABLE_RULES.heroicInspirationLimit).toBe(1);
    const one = inspiredOnce(hero('lira', 1))!;
    expect(one.heroicInspiration).toBe(1);
    expect(inspiredOnce(one)).toBeUndefined();
    const roomy = { ...DEFAULT_TABLE_RULES, heroicInspirationLimit: 2 };
    expect(inspiredOnce(one, roomy)!.heroicInspiration).toBe(2);
    expect(inspiredOnce(inspiredOnce(one, roomy)!, roomy)).toBeUndefined();
    // Resourceful: a Human wakes from a Long Rest with one, and with no more than the table allows.
    expect(longRest(one, content, noDice).character.heroicInspiration).toBe(1);
    expect(longRest(one, content, noDice, roomy).character.heroicInspiration).toBe(2);
  });
});

describe('the other d20s of a character', () => {
  it('leaves a Death Saving Throw to the player of the dying character', () => {
    // The monster's turn ends and Lira's begins: she is at 0 Hit Points.
    const enc = structuredClone(arena([monster('ogre', 'o', 'far'), lira(), maren()]));
    enc.combatants.lira!.hp = 0;
    const turn = fight(enc, { type: 'end_turn', actorId: 'o' }, d20s([14]), [true]);
    expect(turn.asked).toMatchObject([{ kind: 'death', roll: 'death', characterId: 'lira', source: 'Death Saving Throw', bonuses: [], mode: 'normal' }]);
    expect(eventsOf(turn.value.events, 'death_save')).toMatchObject([{ combatantId: 'lira', natural: 14, successes: 1, result: 'success' }]);
  });

  it('asks every player for Initiative, with what the sheet adds, and nobody for the monsters', () => {
    const setup = { zones: ZONES, combatants: drawnUp([monster('ogre', 'o', 'far'), lira(), maren()]), board: plain(), surprised: 'party' as const };
    const start = played((rng, decisions) => startEncounter(setup, rng, decisions), d20s([10, 12, 3, 17]), [true, true]);
    expect(start.asked).toMatchObject([
      // A Champion's Remarkable Athlete and the surprise cancel each other.
      { kind: 'initiative', roll: 'initiative', characterId: 'lira', ability: 'dex', source: 'Initiative', mode: 'normal', advantage: ['Remarkable Athlete'], disadvantage: ['Surprised'] },
      { kind: 'initiative', characterId: 'maren', mode: 'disadvantage', advantage: [], disadvantage: ['Surprised'] },
    ]);
    const lira5 = start.value.encounter.combatants.lira!;
    expect(start.asked[0]!.bonuses.reduce((sum, bonus) => sum + (bonus.value ?? 0), 0)).toBe(lira5.initiativeBonus);
    // The ogre rolled 10 and Lira 12; Maren the lower of 3 and 17.
    const order = eventsOf(start.value.events, 'combat_start')[0]!.order;
    expect(order.map((entry) => [entry.id, entry.natural])).toEqual(expect.arrayContaining([['o', 10], ['lira', 12], ['maren', 3]]));
  });

  it('asks for a check made in a fight', () => {
    const enc = turnOf(arena([lira(), monster('ogre', 'o', 'far')], { canHide: true }), 'lira');
    const hidden = fight(enc, { type: 'action', actorId: 'lira', action: 'hide' }, d20s([18]), [true]);
    expect(hidden.asked).toMatchObject([{ kind: 'check', roll: 'check', skill: 'stealth', source: 'Hide' }]);
  });
});

describe('what reaches a creature from outside its sheet', () => {
  const cloak = { label: 'Cloak of Protection', value: 1 };
  const weary = { label: 'Exhaustion', value: -2 };
  const wearing = (mods: Modifiers, combatant = maren()) => ({ ...combatant, mods });

  it('goes on the Armor Class, the Speed and every roll it is about, by its own name', () => {
    const bare = maren();
    const worn = wearing({ ac: [cloak], saves: [cloak], d20: [weary], speed: [{ label: 'Exhaustion', value: -10 }], attack: [{ label: 'Blessed Mace', value: 1 }] });
    expect(armorClassOf(worn)).toBe(armorClassOf(bare) + 1);
    expect(effectiveSpeed(worn)).toBe(effectiveSpeed(bare) - 10);

    // A save: the cloak and the weariness are on the table before the die, and in the total.
    const breathed = fight(structuredClone(dragon(worn)), breath('maren'), d20s([9]), [true]);
    expect(breathed.asked[0]!.bonuses).toEqual([{ label: 'Dexterity', value: -1 }, weary, cloak]);
    expect(eventsOf(breathed.value.events, 'save')[0]!.roll).toMatchObject({ natural: 9, total: 7, extra: [weary, cloak] });

    // An attack roll: what is for attacks and what is for every d20, not what is for saves.
    const enc = turnOf(arena([worn, monster('ogre', 'o', 'near')]), 'maren');
    const swung = fight(enc, hit('maren', 'o', 'mace'), d20s([10]), [true]);
    const own = swung.asked[0]!.bonuses[0]!;
    expect(swung.asked[0]!.bonuses).toEqual([own, weary, { label: 'Blessed Mace', value: 1 }]);
    expect(eventsOf(swung.value.events, 'attack')[0]!.roll.total).toBe(10 + own.value! - 1);
  });

  it('gives Advantage and Disadvantage to the rolls an edge names, and to no others', () => {
    const mantle = wearing({
      edges: [
        { label: 'Mantle of Spell Resistance', mode: 'advantage', on: 'save', magic: true },
        { label: 'Cloak of Displacement', mode: 'disadvantage', on: 'attacked' },
        { label: 'Boots of Elvenkind', mode: 'advantage', on: 'check', skill: 'stealth' },
        { label: 'Weapon of Warning', mode: 'advantage', on: 'initiative' },
      ],
    });
    // A dragon's breath is no spell; Hold Person is.
    const breathed = fight(structuredClone(dragon(mantle)), breath('maren'), d20s([9]), [true]);
    expect(breathed.asked[0]).toMatchObject({ mode: 'normal', advantage: [] });
    const held = fight(structuredClone(arena([monster('cultist-fanatic', 'm', 'near'), mantle])), cast('m', 'hold-person', { targets: ['maren'] }), d20s([9, 12]), [true]);
    expect(held.asked[0]).toMatchObject({ mode: 'advantage', advantage: ['Mantle of Spell Resistance'] });
    // Whoever attacks the wearer has Disadvantage; the wearer's own attacks do not.
    const struck = applyCommand(turnOf(arena([mantle, monster('ogre', 'o', 'near')]), 'o'), hit('o', 'maren', 'Greatclub'), d20s([15, 4]));
    expect(eventsOf(struck.events, 'attack')[0]!.roll).toMatchObject({ mode: 'disadvantage', natural: 4, disadvantage: ['Cloak of Displacement'] });
    const swung = applyCommand(turnOf(arena([mantle, monster('ogre', 'o', 'near')]), 'maren'), hit('maren', 'o', 'mace'), d20s([15]));
    expect(eventsOf(swung.events, 'attack')[0]!.roll).toMatchObject({ mode: 'normal', disadvantage: [] });
    // A check of the skill it names, and Initiative.
    const hiding = turnOf(arena([wearing(mantle.mods, lira()), monster('ogre', 'o', 'far')], { canHide: true }), 'lira');
    const hidden = fight(hiding, { type: 'action', actorId: 'lira', action: 'hide' }, d20s([3, 18]), [true]);
    expect(hidden.asked[0]).toMatchObject({ skill: 'stealth', mode: 'advantage', advantage: ['Boots of Elvenkind'] });
    const setup = { zones: ZONES, combatants: drawnUp([monster('ogre', 'o', 'far'), mantle]), board: plain() };
    const start = played((rng, decisions) => startEncounter(setup, rng, decisions), d20s([10, 3, 17]), [true]);
    expect(start.asked[0]).toMatchObject({ kind: 'initiative', characterId: 'maren', mode: 'advantage', advantage: ['Weapon of Warning'] });
  });

  it('adds Initiative what is for ability checks, and sums sources without doubling a name', () => {
    const lucky: Modifiers = { checks: [{ label: 'Stone of Good Luck', value: 1 }], saves: [{ label: 'Stone of Good Luck', value: 1 }] };
    const setup = { zones: ZONES, combatants: drawnUp([monster('ogre', 'o', 'far'), wearing(lucky)]), board: plain() };
    const start = played((rng, decisions) => startEncounter(setup, rng, decisions), d20s([10, 12]), [true]);
    const maren5 = start.value.encounter.combatants.maren!;
    expect(start.asked[0]!.bonuses).toContainEqual({ label: 'Stone of Good Luck', value: 1 });
    expect(start.value.encounter.initiative.maren).toBe(12 + maren5.initiativeBonus + 1);

    expect(combine([])).toEqual({});
    expect(combine([lucky, { saves: [cloak], ac: [cloak] }, { ac: [cloak, { label: 'Shield +1', value: 1 }], saveOf: { dex: [weary] } }, { saveOf: { dex: [{ label: 'Exhaustion', value: -4 }] } }])).toEqual({
      checks: [{ label: 'Stone of Good Luck', value: 1 }],
      saves: [{ label: 'Stone of Good Luck', value: 1 }, cloak],
      // Two of one name: the stronger counts, once.
      ac: [cloak, { label: 'Shield +1', value: 1 }],
      saveOf: { dex: [{ label: 'Exhaustion', value: -4 }] },
    });
    // A character brings nothing of the kind yet: the fights of today are the fights of yesterday.
    expect(pc(hero('maren', 5))).not.toHaveProperty('mods');
  });
});

describe('a check or a save the GM asks for', () => {
  const wall = { skill: 'athletics', dc: 15, source: 'the wall' } as const;

  it('waits for its player with the skill, the bonuses and the reason', () => {
    const { asked, value } = played((rng, decisions) => characterCheck(hero('lira', 5), content, wall, rng, decisions), d20s([12, 6]), [true]);
    expect(asked).toMatchObject([
      {
        kind: 'check',
        characterId: 'lira',
        roll: 'check',
        ability: 'str',
        skill: 'athletics',
        source: 'the wall',
        bonuses: [{ label: 'Strength', value: 4 }, { label: 'Proficiency', value: 3 }],
        mode: 'advantage',
        advantage: ['Remarkable Athlete'],
      },
    ]);
    expect(value).toMatchObject({ rolls: [12, 6], natural: 12, total: 19, success: true });
  });

  it('lets a failed one be rolled again with Heroic Inspiration, if the player wants to', () => {
    const check = (answers: boolean[]) => played((rng, decisions) => characterCheck(inspired(hero('maren', 5)), content, wall, rng, decisions), d20s([4, 17]), answers);
    const again = check([true, true]);
    expect(again.asked[1]).toMatchObject({ kind: 'inspiration', roll: 'check', failed: { natural: 4 } });
    expect(again.value).toMatchObject({ natural: 17, success: true });
    expect(again.value.character.heroicInspiration).toBe(0);
    const kept = check([true, false]);
    expect(kept.value).toMatchObject({ natural: 4, success: false });
    expect(kept.value.character.heroicInspiration).toBe(1);

    const rune = { ability: 'wis', dc: 18, source: 'the rune' } as const;
    const save = played((rng, decisions) => characterSave(inspired(hero('lira', 5)), content, rune, rng, decisions), d20s([4, 19]), [true, true]);
    expect(save.asked.map((request) => [request.kind, request.roll, request.ability])).toEqual([['save', 'save', 'wis'], ['inspiration', 'save', 'wis']]);
    expect(save.value).toMatchObject({ natural: 19, success: true });
    expect(save.value.character.heroicInspiration).toBe(0);
    // With nobody to ask, nothing is spent.
    expect(characterSave(inspired(hero('lira', 5)), content, rune, d20s([4])).character.heroicInspiration).toBe(1);
  });

  it('rolls a die a friend added with the d20, shows it among the bonuses, and keeps it when the d20 is rolled again', () => {
    const guided = { ...wall, aid: [{ label: 'Guidance (Maren)', dice: '1d4' }] };
    const check = played((rng, decisions) => characterCheck(inspired(hero('maren', 5)), content, guided, rng, decisions), d20s([4, 9], 3), [true, true]);
    expect(check.asked[0]!.bonuses.at(-1)).toEqual({ label: 'Guidance (Maren)', dice: '+1d4' });
    expect(check.value.extra).toEqual([{ label: 'Guidance (Maren)', value: 3 }, { label: 'Heroic Inspiration (reroll)', value: 0 }]);
    expect(check.value).toMatchObject({ natural: 9, total: 9 + check.value.modifier + 3 });

    const blessed = { ability: 'wis', dc: 18, source: 'the rune', aid: [{ label: 'Bless (Maren)', dice: '1d4' }] } as const;
    const save = played((rng, decisions) => characterSave(inspired(hero('lira', 5)), content, blessed, rng, decisions), d20s([4, 10], 2), [true, true]);
    expect(save.asked[0]!.bonuses.at(-1)).toEqual({ label: 'Bless (Maren)', dice: '+1d4' });
    expect(save.value.extra).toEqual([{ label: 'Heroic Inspiration (reroll)', value: 0 }, { label: 'Bless (Maren)', value: 2 }]);
    expect(save.value).toMatchObject({ natural: 10, total: 10 + save.value.modifier + 2 });
    // Without a friend's die nothing about the roll differs from before.
    expect(characterCheck(hero('maren', 5), content, wall, d20s([9], 3)).extra).toEqual([]);
  });
});

describe('dice that are replayed', () => {
  it('refuses to go on when the work no longer asks what was answered', () => {
    const exchange = new RollExchange();
    const dice = d20s([3, 3, 3]);
    const outcome = exchange.run(dice, () => true, (rng, decisions) => applyCommand(dragon(lira()), breath('lira'), rng, decisions));
    expect(outcome.done).toBe(false);
    exchange.answer(true);
    // The same exchange is now handed other work: Maren's save where Lira's was answered.
    expect(() => exchange.run(dice, () => true, (rng, decisions) => applyCommand(dragon(maren()), breath('maren'), rng, decisions))).toThrow(/replayed roll/);
  });
});
