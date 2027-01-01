import { characterCombatant, currentId, turnOptions, weaponAttack, type Character, type Combatant, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { mixed } from './duo.ts';
import { act, arena, content, d20s, eventsOf, hero, hit, monster, noDice, pc, stand, use } from './helpers.ts';

/** What playing the beta turned up: Wild Shape with another class, and the Ready action at a table that counts hands. */

const rolls = (d20 = 15) => d20s(Array.from({ length: 30 }, () => d20), 3);
const beside = (c: Combatant, foe = 'ogre', friends: Combatant[] = []): Encounter => {
  const enc = arena([c, monster(foe, 'foe', 'near'), ...friends]);
  const { x, y } = enc.combatants.foe!.at!;
  stand(enc, c.id, x - 1, y);
  enc.readyAction = true;
  enc.order = [c.id, 'foe', ...friends.map(({ id }) => id)];
  return enc;
};
const shaped = (character: Character, form?: string): Encounter => {
  const enc = beside(pc(character));
  const choices = turnOptions(enc, character.id).features.find(({ feature }) => feature === 'wild-shape')!.choices!;
  return act(enc, use(character.id, 'wild-shape', { choice: form ?? choices[0]! }), noDice).encounter;
};
const again = (enc: Encounter, id: string): Encounter => {
  const next = structuredClone(enc);
  next.combatants[id]!.turn.actions = 1;
  return next;
};

describe('Wild Shape keeps what the other class gives', () => {
  const barbarian = mixed([['barbarian', 5], ['druid', 4]]);
  const monk = mixed([['druid', 4], ['monk', 5]]);

  it('Unarmored Defense, where it is better than the hide of the Beast', () => {
    for (const character of [barbarian, monk]) {
      const enc = shaped(character);
      const c = enc.combatants[character.id]!;
      const mod = (ability: 'dex' | 'con' | 'wis') => Math.floor((c.abilities[ability] - 10) / 2);
      expect(c.ac, character.id).toBeGreaterThanOrEqual(10 + mod('dex') + (character === barbarian ? mod('con') : mod('wis')));
    }
  });

  it('the speed of Fast Movement and of Unarmored Movement', () => {
    const plain = mixed([['druid', 4], ['cleric', 5]]);
    const form = turnOptions(beside(pc(plain)), plain.id).features.find(({ feature }) => feature === 'wild-shape')!.choices![0]!;
    const speed = (character: Character) => shaped(character, form).combatants[character.id]!.speed;
    expect(speed(barbarian)).toBe(speed(plain) + 10);
    expect(speed(monk)).toBe(speed(plain) + 10);
  });

  it('Extra Attack with the bite of the Beast', () => {
    const enc = again(shaped(barbarian), barbarian.id);
    const bite = enc.combatants[barbarian.id]!.attacks![0]!.name;
    const first = act(enc, hit(barbarian.id, 'foe', bite), rolls()).encounter;
    expect(first.combatants[barbarian.id]!.turn.attacksLeft).toBe(1);
    expect(eventsOf(act(first, hit(barbarian.id, 'foe', bite), rolls()).events, 'attack')).toHaveLength(1);
  });

  it('Reckless Attack with a Beast that strikes with its Strength', () => {
    const enc = again(shaped(barbarian, 'black-bear'), barbarian.id);
    const attack = turnOptions(enc, barbarian.id).attacks[0]!;
    expect(attack.reckless).toBe(true);
    const { events } = act(enc, { ...hit(barbarian.id, 'foe', attack.weapon), reckless: true } as never, rolls());
    expect(eventsOf(events, 'attack')[0]!.roll.mode).toBe('advantage');
  });
});

describe('the Ready action with hands that are counted', () => {
  const armed = (held: string[], emptyHand = false, shield = false): Combatant => {
    const character = hero('lira', 5);
    character.inventory = [{ index: 'longsword', count: 1 }, { index: 'handaxe', count: 1 }];
    if (shield) character.inventory.push({ index: 'shield', count: 1 });
    character.equipped = { shield };
    character.settings = { ...character.settings, emptyHand };
    const c = characterCombatant(character, content, 'near', 'party', { spellComponents: true });
    c.kit!.held = held;
    return c;
  };

  it('offers what is in hand first, and takes up what is not', () => {
    const enc = beside(armed(['handaxe']));
    const offers = turnOptions(enc, 'lira').ready!.filter(({ kind }) => kind === 'attack').map((option) => (option.kind === 'attack' ? option.weapon : ''));
    expect(offers[0]).toBe('handaxe');
    expect(offers).toContain('longsword');
    const after = act(enc, { type: 'ready', actorId: 'lira', when: 'near', weapon: 'longsword' }, noDice).encounter;
    expect(after.combatants.lira!.kit!.held).toContain('longsword');
  });

  it('keeps the weapon in hand at the end of the turn, whoever wants a hand empty', () => {
    const set = act(beside(armed(['longsword'], true, true)), { type: 'ready', actorId: 'lira', when: 'attacks', weapon: 'longsword' }, noDice).encounter;
    const ended = act(set, { type: 'end_turn', actorId: 'lira' }, rolls()).encounter;
    expect(ended.combatants.lira!.kit!.held).toEqual(['longsword']);
    const blow = act(ended, hit('foe', 'lira', ended.combatants.foe!.attacks![0]!.name), rolls());
    expect(eventsOf(blow.events, 'attack').map(({ attackerId, attack }) => `${attackerId} ${attack}`)).toContain('lira Longsword');
  });

  it('is over for whoever falls, who takes nothing up again either', () => {
    const set = act(beside(armed(['longsword']), 'ogre', [pc(hero('tavi', 5))]), { type: 'ready', actorId: 'lira', when: 'casts', weapon: 'longsword' }, noDice).encounter;
    const ended = act(set, { type: 'end_turn', actorId: 'lira' }, rolls()).encounter;
    ended.combatants.lira!.hp = 1;
    const down = act(ended, hit('foe', 'lira', ended.combatants.foe!.attacks![0]!.name), rolls()).encounter;
    expect(down.combatants.lira!.conditions.some(({ id }) => id === 'unconscious')).toBe(true);
    expect(down.combatants.lira!.readied).toBeUndefined();
    // Through its own turn, and out of it again.
    let next = down;
    for (let turns = 0; turns < 4; turns += 1) next = act(next, { type: 'end_turn', actorId: currentId(next)! }, rolls(11)).encounter;
    expect(next.combatants.lira!.kit!.held).toEqual([]);
  });
});

it('Cunning Strike goes with a Finesse or Ranged weapon alone', () => {
  const rogue = mixed([['rogue', 5], ['fighter', 3]]);
  const attacks = turnOptions(beside(pc(rogue)), rogue.id).attacks;
  const sneaky = attacks.filter((attack) => attack.sneaky).map(({ weapon }) => weapon);
  expect(sneaky).toContain('dagger');
  expect(attacks.map(({ weapon }) => weapon)).toContain('unarmed');
  expect(sneaky).not.toContain('unarmed');
});

it('a Shillelagh strikes with the ability of who knows it, not of the first class that casts', () => {
  const both = mixed([['wizard', 3], ['druid', 3]], { baseAbilities: { str: 8, dex: 10, con: 12, int: 16, wis: 14, cha: 10 } });
  const c = pc(both);
  const sheet = structuredClone(c.sheet!);
  sheet.spells.push({ ...sheet.spells[0]!, index: 'shillelagh', name: 'Shillelagh', level: 0, ability: 'wis', of: 'druid' } as never);
  expect(weaponAttack(sheet, content.weapon('quarterstaff')!, { shillelagh: true }).ability).toBe('wis');
});

it('a countered Ready tells of no moment that never came', () => {
  const enc = beside(pc(hero('tavi', 5)), 'mage');
  stand(enc, 'tavi', enc.combatants.foe!.at!.x - 4, enc.combatants.foe!.at!.y);
  const { encounter, events } = act(enc, { type: 'ready', actorId: 'tavi', when: 'casts', spell: 'fireball' }, d20s([1], 1));
  expect(eventsOf(events, 'ready').map(({ stage }) => stage)).toEqual(['set']);
  expect(encounter.combatants.tavi!.readied).toBeUndefined();
  expect(encounter.combatants.tavi!.concentration).toBeUndefined();
});
