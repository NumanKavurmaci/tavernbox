import { afflict, applyCombatant, characterCheck, characterSave, characterView, deriveSheet, fixedRng, longRest, shortRest, spanOf, type Character } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { act, arena, content, hero, monster, noDice, pc } from './helpers.ts';

/** Poisoned outside a fight: a save says what failing does, and the rules apply it. */

const poisoned = (character: Character, ends: 'short' | 'long' | 'cure' = 'cure'): Character => ({ ...character, conditions: [{ id: 'poisoned', source: 'zehirli iğne', ends }] });
const venom = { damage: { dice: '2d6', type: 'poison', half: true }, condition: 'poisoned', hours: 24 } as const;

describe('A saving throw with a consequence', () => {
  it('deals the damage and gives the condition on a failure', () => {
    const lira = hero('lira', 3);
    // d20 3 + 4 misses DC 15; 2d6 comes up 4 and 5.
    const save = characterSave(lira, content, { ability: 'con', dc: 15, onFail: venom, source: 'zehirli iğne' }, fixedRng([3, 4, 5]));
    expect(save).toMatchObject({ success: false, outcome: { damage: { rolled: 9, taken: 9, type: 'poison', resisted: false, down: false }, condition: { id: 'poisoned', ends: 'cure', applied: true } } });
    expect(save.character.hp).toBe(lira.hp - 9);
    expect(save.character.conditions).toEqual([{ id: 'poisoned', source: 'zehirli iğne', ends: 'cure' }]);
    expect(lira.conditions).toBeUndefined(); // the input is left alone
    expect(characterView(save.character, content).conditions).toEqual(save.character.conditions);
  });

  it('halves the damage and spares the condition on a success', () => {
    const lira = hero('lira', 3);
    const save = characterSave(lira, content, { ability: 'con', dc: 15, onFail: venom }, fixedRng([18, 4, 5]));
    expect(save).toMatchObject({ success: true, outcome: { damage: { rolled: 9, taken: 4 } } });
    expect(save.outcome?.condition).toBeUndefined();
    expect(save.character.conditions).toBeUndefined();
    // Without `half` a success costs nothing, and no damage die is rolled.
    const spared = characterSave(lira, content, { ability: 'dex', dc: 5, onFail: { damage: { dice: '2d10', type: 'fire' } } }, fixedRng([18]));
    expect(spared.outcome).toEqual({});
    expect(spared.character.hp).toBe(lira.hp);
  });

  it('gives a Dwarf Advantage on the save and Resistance to the damage', () => {
    const korg = hero('korg');
    const save = characterSave(korg, content, { ability: 'con', dc: 15, onFail: venom }, fixedRng([2, 5, 6, 6]));
    expect(save).toMatchObject({ mode: 'advantage', advantage: ['species trait'], success: false, outcome: { damage: { rolled: 12, taken: 6, resisted: true } } });
  });

  it('leaves alone a character who is immune', () => {
    const yaren = hero('yaren', 10);
    expect(deriveSheet(yaren.build, content).conditionImmunities).toContain('poisoned');
    const save = characterSave(yaren, content, { ability: 'con', dc: 30, onFail: { condition: 'poisoned' } }, fixedRng([2, 2]));
    expect(save.outcome).toEqual({ condition: { id: 'poisoned', ends: 'short', applied: false, immune: true } });
    expect(save.character.conditions).toBeUndefined();
  });

  it('knocks out but does not kill, short of massive damage', () => {
    const tavi = hero('tavi');
    const save = characterSave(tavi, content, { ability: 'con', dc: 15, onFail: { damage: { dice: '2d6' }, condition: 'poisoned' } }, fixedRng([2, 5, 5]));
    expect(save.outcome).toMatchObject({ damage: { taken: 10, hp: 0, down: true, dead: false }, condition: { applied: true } });
    expect(save.character).toMatchObject({ hp: 0, dead: false });
  });
});

describe('The Poisoned condition between fights', () => {
  it('does not stack: the one that lasts longer stays', () => {
    const lira = poisoned(hero('lira'), 'long');
    const sheet = deriveSheet(lira.build, content);
    expect(afflict(lira, sheet, { id: 'poisoned', source: 'örümcek', ends: 'short' })).toBe(false);
    expect(lira.conditions).toEqual([{ id: 'poisoned', source: 'zehirli iğne', ends: 'long' }]);
    expect(afflict(lira, sheet, { id: 'poisoned', source: 'kadeh', ends: 'cure' })).toBe(true);
    expect(lira.conditions).toEqual([{ id: 'poisoned', source: 'kadeh', ends: 'cure' }]);
    // Only the conditions the rules follow outside a fight are kept.
    expect(afflict(lira, sheet, { id: 'stunned', source: 'x', ends: 'cure' })).toBe(false);
  });

  it('gives Disadvantage on ability checks and leaves saving throws alone', () => {
    const lira = poisoned(hero('lira'));
    const check = characterCheck(lira, content, { skill: 'athletics', dc: 10 }, fixedRng([15, 4]));
    expect(check).toMatchObject({ mode: 'disadvantage', disadvantage: ['Poisoned'], natural: 4 });
    expect(characterSave(lira, content, { ability: 'str', dc: 10 }, fixedRng([15]))).toMatchObject({ mode: 'normal', disadvantage: [] });
  });

  it('ends with the rest its hours fit into', () => {
    expect([1, 2, 8, 9, 24].map(spanOf)).toEqual(['short', 'long', 'long', 'cure', 'cure']);
    const hour = shortRest(poisoned(hero('lira'), 'short'), content, noDice);
    expect(hour.conditionsEnded).toEqual(['poisoned']);
    expect(hour.character.conditions).toBeUndefined();
    const day = poisoned(hero('lira'), 'long');
    expect(shortRest(day, content, noDice)).toMatchObject({ conditionsEnded: [], character: { conditions: day.conditions } });
    expect(longRest(day, content, noDice).conditionsEnded).toEqual(['poisoned']);
    const worse = poisoned(hero('lira'), 'cure');
    expect(longRest(worse, content, noDice)).toMatchObject({ conditionsEnded: [], character: { conditions: worse.conditions } });
  });

  it('comes into a fight and is still there after it', () => {
    const lira = poisoned(hero('lira', 3));
    const enc = arena([pc(lira), monster('goblin-warrior', 'g1', 'far')]);
    expect(enc.combatants.lira!.conditions).toEqual([{ id: 'poisoned', source: 'zehirli iğne', lasting: 'cure' }]);
    expect(applyCombatant(lira, enc.combatants.lira!).conditions).toEqual(lira.conditions);
  });

  it('is cured in a fight for good, and a fight\'s passing conditions end with it', () => {
    const lira = poisoned(hero('lira', 3));
    const maren = hero('maren', 3);
    const enc = arena([pc(maren), pc(lira), monster('goblin-warrior', 'g1', 'far')]);
    const cured = act(enc, { type: 'cast', actorId: 'maren', spell: 'lesser-restoration', targets: ['lira'] }).encounter;
    expect(applyCombatant(lira, cured.combatants.lira!).conditions).toBeUndefined();
    // Poisoned to the end of a turn is gone with the fight; a sting that works for an hour is not.
    const stung = structuredClone(enc.combatants.lira!);
    stung.conditions = [{ id: 'poisoned', source: 'hand-of-harm', until: { at: 'end', of: 'g1', turns: 1 } }, { id: 'prone', source: 'x', lasting: 'cure' }];
    expect(applyCombatant(hero('lira', 3), stung).conditions).toBeUndefined();
    stung.conditions = [{ id: 'poisoned', source: 'Sting', lasting: 'short' }];
    expect(applyCombatant(hero('lira', 3), stung).conditions).toEqual([{ id: 'poisoned', source: 'Sting', ends: 'short' }]);
  });

  it('reads how long a monster\'s poison lasts from its stat block', () => {
    const sting = content.monster('pseudodragon')!.actions!.find((action) => action.name === 'Sting')!;
    expect(sting.effects).toEqual([{ conditions: [{ id: 'poisoned', hours: 1 }] }]);
  });
});

describe('Antitoxin', () => {
  it('keeps working after the fight, until the next rest', () => {
    const lira = { ...hero('lira', 3), inventory: [...hero('lira', 3).inventory, { index: 'antitoxin', count: 1 }] };
    const drunk = act(arena([pc(lira), monster('goblin-warrior', 'g1', 'far')]), { type: 'item', actorId: 'lira', item: 'antitoxin' }).encounter;
    const after = applyCombatant(lira, drunk.combatants.lira!);
    expect(after.longEffects).toEqual([{ id: 'antitoxin' }]);
    expect(characterSave(after, content, { ability: 'con', dc: 10, onFail: { condition: 'poisoned' } }, fixedRng([3, 12]))).toMatchObject({ mode: 'advantage', advantage: ['Antitoxin'], success: true });
    // It helps only against poison.
    expect(characterSave(after, content, { ability: 'con', dc: 10 }, fixedRng([12])).mode).toBe('normal');
    expect(shortRest(after, content, noDice).character.longEffects).toEqual([]);
  });
});
