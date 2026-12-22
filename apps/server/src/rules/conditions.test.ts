import { afflict, applyCombatant, cannotAct, characterCheck, characterSave, characterView, deriveSheet, effectiveSpeed, fixedRng, hitPointMaximum, hurt, lieInWait, longRest, relieve, shortRest, spanOf, type Character } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { act, arena, content, d20s, hero, monster, noDice, pc } from './helpers.ts';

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
    expect(afflict(lira, sheet, { id: 'prone', source: 'x', ends: 'cure' })).toBe(false);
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
    // "Failure by 5 or More: While Poisoned, the target also has the Unconscious condition, which ends early if the target takes damage".
    expect(sting.effects).toEqual([{ conditions: [{ id: 'poisoned', hours: 1 }, { id: 'unconscious', hours: 1, rides: 'poisoned', by: 5, endsOnDamage: true }] }]);
  });
});

/** A poison of the rules as a saving throw takes it. */
const poison = (name: string) => {
  const { ability, dc, onFail } = content.poison!(name)!;
  return { ability, dc, onFail, source: name };
};
const full = (character: Character): number => hitPointMaximum(deriveSheet(character.build, content), character.longEffects);

describe('Conditions that hold while another does', () => {
  it('Malice blinds for as long as it poisons', () => {
    // Lira: d20 3 + 4 misses DC 15.
    const save = characterSave(hero('lira', 3), content, poison('Malice'), fixedRng([3]));
    expect(save.outcome).toEqual({ condition: { id: 'poisoned', ends: 'short', applied: true, immune: false }, also: ['blinded'] });
    expect(save.character.conditions).toEqual([
      { id: 'poisoned', source: 'Malice', ends: 'short' },
      { id: 'blinded', source: 'Malice', ends: 'short', rides: 'poisoned' },
    ]);
    // Whatever ends Poisoned ends the blindness with it.
    const cured = structuredClone(save.character);
    expect(relieve(cured, (condition) => condition.id === 'poisoned').map((condition) => condition.id)).toEqual(['poisoned', 'blinded']);
    expect(cured.conditions).toBeUndefined();
    expect(shortRest(save.character, content, noDice).conditionsEnded).toEqual(['poisoned', 'blinded']);
    // Ending the blindness alone leaves the poison.
    const seeing = structuredClone(save.character);
    relieve(seeing, (condition) => condition.id === 'blinded');
    expect(seeing.conditions).toEqual([{ id: 'poisoned', source: 'Malice', ends: 'short' }]);
  });

  it('Oil of Taggit puts a creature to sleep until it is hurt', () => {
    const asleep = characterSave(hero('lira', 3), content, poison('Oil of Taggit'), fixedRng([3])).character;
    expect(asleep.conditions).toEqual([
      { id: 'poisoned', source: 'Oil of Taggit', ends: 'cure' },
      { id: 'unconscious', source: 'Oil of Taggit', ends: 'cure', rides: 'poisoned', wakes: true },
    ]);
    // Unconscious: nothing can be attempted, and Strength and Dexterity saves fail without a die.
    expect(cannotAct(asleep)).toBe('Unconscious');
    expect(() => characterCheck(asleep, content, { skill: 'perception', dc: 10 }, noDice)).toThrow(/Lira is Unconscious and cannot attempt anything/);
    expect(characterSave(asleep, content, { ability: 'dex', dc: 5 }, noDice)).toMatchObject({ success: false, rolls: [], total: 0, extra: [{ label: 'Unconscious: fails automatically', value: 0 }] });
    expect(characterSave(asleep, content, { ability: 'con', dc: 5 }, fixedRng([10])).success).toBe(true);
    // Damage wakes the sleeper, and the poison is still in the blood.
    expect(hurt(asleep, content, 0).character.conditions).toHaveLength(2);
    expect(hurt(asleep, content, 1).character.conditions).toEqual([{ id: 'poisoned', source: 'Oil of Taggit', ends: 'cure' }]);
    const burnt = characterSave(asleep, content, { ability: 'dex', dc: 12, onFail: { damage: { dice: '1d6', type: 'fire' } } }, fixedRng([4]));
    expect(burnt).toMatchObject({ success: false, outcome: { damage: { taken: 4 } }, character: { hp: asleep.hp - 4, conditions: [{ id: 'poisoned' }] } });
  });

  it("Spider's Sting knocks out only on a save missed by 5 or more", () => {
    // DC 13 with +4: a 5 misses by 4, a 4 by 5.
    const near = characterSave(hero('lira', 3), content, poison("Spider's Sting"), fixedRng([5]));
    expect(near.outcome).toEqual({ condition: { id: 'poisoned', ends: 'short', applied: true, immune: false } });
    const far = characterSave(hero('lira', 3), content, poison("Spider's Sting"), fixedRng([4]));
    expect(far.outcome?.also).toEqual(['unconscious']);
    expect(far.character.conditions?.[1]).toEqual({ id: 'unconscious', source: "Spider's Sting", ends: 'short', rides: 'poisoned', wakes: true });
  });

  it('comes into a fight with what it rides on, and leaves it the same', () => {
    const asleep = characterSave(hero('lira', 3), content, poison('Oil of Taggit'), fixedRng([3])).character;
    const maren = hero('maren', 3);
    const enc = arena([pc(maren), pc(asleep), monster('goblin-warrior', 'g1', 'far')]);
    expect(enc.combatants.lira!.conditions).toEqual([
      { id: 'poisoned', source: 'Oil of Taggit', lasting: 'cure' },
      { id: 'unconscious', source: 'Oil of Taggit', lasting: 'cure', endsOnDamage: true, rides: 'poisoned' },
    ]);
    expect(applyCombatant(asleep, enc.combatants.lira!).conditions).toEqual(asleep.conditions);
    // Lesser Restoration ends Poisoned, and the sleep that held only while it did.
    const cured = act(enc, { type: 'cast', actorId: 'maren', spell: 'lesser-restoration', targets: ['lira'], choice: 'poisoned' }).encounter;
    expect(cured.combatants.lira!.conditions).toEqual([]);
    expect(applyCombatant(asleep, cured.combatants.lira!).conditions).toBeUndefined();
  });

  it("a pseudodragon's sting does the same in a fight", () => {
    const stung = (save: number) => act(arena([monster('pseudodragon', 'm', 'near'), pc(hero('lira', 5))]), { type: 'special', actorId: 'm', action: 'Sting', targets: ['lira'] }, d20s([save])).encounter.combatants.lira!.conditions;
    // DC 12 with +5: a 5 misses by 2, a 2 by 5.
    expect(stung(5)).toMatchObject([{ id: 'poisoned', lasting: 'short' }]);
    expect(stung(2)).toMatchObject([{ id: 'poisoned', lasting: 'short' }, { id: 'unconscious', lasting: 'short', rides: 'poisoned', endsOnDamage: true }]);
  });
});

describe('Poisons that ask for the save again', () => {
  it('Burnt Othur Fumes burn turn after turn until three saves are made', () => {
    const lira = hero('lira', 3);
    // DC 13 with +4. Failed: 3d6 = 6. Then: failed (1d6 = 4), made, failed (1d6 = 1), made, made.
    const save = characterSave(lira, content, poison('Burnt Othur Fumes'), fixedRng([3, 2, 2, 2, 3, 4, 12, 2, 1, 15, 20]));
    expect(save.outcome).toEqual({
      damage: { rolled: 6, taken: 6, type: 'poison', resisted: false, hp: lira.hp - 6, down: false, dead: false },
      played: { rounds: 5, failures: 2, damage: 5, conditions: [], hp: lira.hp - 11, down: false, dead: false },
    });
    expect(save.character).toMatchObject({ hp: lira.hp - 11 });
    expect(save.character.conditions).toBeUndefined();
    // A save made at once spares everything.
    expect(characterSave(lira, content, poison('Burnt Othur Fumes'), fixedRng([15])).outcome).toEqual({});
  });

  it('Crawler Mucus paralyzes for the rounds it takes to shake it off, a minute at most', () => {
    const lira = hero('lira', 3);
    const save = characterSave(lira, content, poison('Crawler Mucus'), fixedRng([3, 2, 9]));
    expect(save.outcome).toEqual({ played: { rounds: 2, failures: 1, damage: 0, conditions: ['poisoned', 'paralyzed'], hp: lira.hp, down: false, dead: false } });
    expect(save.character.conditions).toBeUndefined();
    expect(characterSave(lira, content, poison('Crawler Mucus'), fixedRng([3, ...Array.from({ length: 10 }, () => 2)])).outcome?.played).toMatchObject({ rounds: 10, failures: 10 });
    // One who is down already goes through it all the same; turn by turn damage has nobody left to burn.
    const down = { ...lira, hp: 0 };
    expect(characterSave(down, content, poison('Crawler Mucus'), fixedRng([3, 2, 9])).outcome?.played).toMatchObject({ rounds: 2, conditions: ['poisoned', 'paralyzed'], down: false });
    expect(characterSave(down, content, poison('Burnt Othur Fumes'), fixedRng([3, 2, 2, 2, 2, 2, 2])).outcome).not.toHaveProperty('played');
    // Immune to Poisoned: nothing of it happens, and no repeat is rolled.
    expect(characterSave(hero('yaren', 10), content, poison('Crawler Mucus'), fixedRng([2, 2])).outcome).toEqual({ condition: { id: 'poisoned', ends: 'short', applied: false, immune: true } });
  });

  it('Pale Tincture asks for a save with every day, and seven successes end it', () => {
    const lira = hero('lira', 3);
    // DC 16: failed, 1d6 = 4.
    const sick = characterSave(lira, content, poison('Pale Tincture'), fixedRng([3, 4])).character;
    expect(sick.conditions).toEqual([{ id: 'poisoned', source: 'Pale Tincture', ends: 'cure', daily: { ability: 'con', dc: 16, left: 7, damage: { dice: '1d6', type: 'poison' } } }]);
    // The players see the condition, not the DC behind it.
    expect(characterView(sick, content).conditions).toEqual([{ id: 'poisoned', source: 'Pale Tincture', ends: 'cure' }]);
    // A failed day costs Hit Points the rest had just given back.
    const bad = longRest(sick, content, fixedRng([2, 5]));
    expect(bad.lingering).toEqual([{ source: 'Pale Tincture', ability: 'con', dc: 16, natural: 2, total: 6, success: false, damage: { taken: 5, type: 'poison', hp: full(lira) - 5, down: false, dead: false }, ended: false }]);
    expect(bad.character).toMatchObject({ hp: full(lira) - 5, conditions: [{ daily: { left: 7 } }] });
    // A day's success counts down, and the seventh ends the poison.
    const good = longRest(sick, content, fixedRng([15]));
    expect(good.lingering).toEqual([{ source: 'Pale Tincture', ability: 'con', dc: 16, natural: 15, total: 19, success: true, ended: false }]);
    expect(good.character).toMatchObject({ hp: full(lira), conditions: [{ daily: { left: 6 } }] });
    const last = structuredClone(sick);
    last.conditions![0]!.daily!.left = 1;
    const over = longRest(last, content, fixedRng([15]));
    expect(over.lingering).toMatchObject([{ success: true, ended: true }]);
    expect(over.character.conditions).toBeUndefined();
    // The fight carries the saves that are still to come.
    const enc = arena([pc(sick), monster('goblin-warrior', 'g1', 'far')]);
    expect(applyCombatant(sick, enc.combatants.lira!).conditions).toEqual(sick.conditions);
  });

  it('Torpor lasts the hours its dice say and halves the Speed', () => {
    // DC 15: failed; 4d6 = 14 hours.
    const save = characterSave(hero('lira', 3), content, poison('Torpor'), fixedRng([3, 2, 3, 4, 5]));
    expect(save.outcome).toEqual({ condition: { id: 'poisoned', ends: 'cure', applied: true, immune: false, hours: 14 } });
    expect(save.character.conditions).toEqual([{ id: 'poisoned', source: 'Torpor', ends: 'cure', slows: true }]);
    expect(characterSave(hero('lira', 3), content, poison('Torpor'), fixedRng([3, 1, 1, 1, 1])).outcome?.condition).toMatchObject({ ends: 'long', hours: 4 });
    const brisk = arena([pc(hero('lira', 3)), monster('goblin-warrior', 'g1', 'far')]).combatants.lira!;
    const torpid = arena([pc(save.character), monster('goblin-warrior', 'g1', 'far')]).combatants.lira!;
    expect(effectiveSpeed(torpid)).toBe(Math.floor(effectiveSpeed(brisk) / 2));
    expect(applyCombatant(save.character, torpid).conditions).toEqual(save.character.conditions);
  });
});

describe('Midnight Tears', () => {
  const carrier = (): Character => lieInWait(hero('lira', 3), content, poison('Midnight Tears')).character;

  it('is in the blood without a roll, and nothing shows', () => {
    const taken = lieInWait(hero('lira', 3), content, poison('Midnight Tears'));
    expect(taken.taken).toBe(true);
    expect(taken.character.conditions).toEqual([{ id: 'poisoned', source: 'Midnight Tears', ends: 'cure', latent: { ability: 'con', dc: 17, damage: { dice: '9d6', type: 'poison', half: true } } }]);
    expect(characterView(taken.character, content).conditions).toBeUndefined();
    expect(characterCheck(taken.character, content, { skill: 'perception', dc: 10 }, fixedRng([12]))).toMatchObject({ mode: 'normal', disadvantage: [] });
    expect(lieInWait(hero('yaren', 10), content, poison('Midnight Tears'))).toMatchObject({ taken: false });
    // A rest that ends an hour's poison does not touch it.
    expect(shortRest(taken.character, content, noDice).character.conditions).toEqual(taken.character.conditions);
  });

  it('strikes when the day turns: the Long Rest asks for the save', () => {
    const lira = carrier();
    // 18 + 4 makes DC 17: half of 9d6 = 9.
    const night = longRest(lira, content, fixedRng([18, 1, 1, 1, 1, 1, 1, 1, 1, 1]));
    expect(night.lingering).toEqual([{ source: 'Midnight Tears', ability: 'con', dc: 17, natural: 18, total: 22, success: true, damage: { taken: 4, type: 'poison', hp: full(lira) - 4, down: false, dead: false }, ended: true }]);
    expect(night.character.conditions).toBeUndefined();
    const worse = longRest(lira, content, fixedRng([2, 3, 3, 3, 3, 3, 3, 3, 3, 3]));
    expect(worse.lingering).toMatchObject([{ success: false, damage: { taken: 27 }, ended: true }]);
  });

  it('does nothing in a fight, and whatever ends Poisoned there undoes it', () => {
    const lira = carrier();
    const enc = arena([pc(hero('maren', 3)), pc(lira), monster('goblin-warrior', 'g1', 'far')]);
    expect(enc.combatants.lira!.conditions).toEqual([]);
    expect(applyCombatant(lira, enc.combatants.lira!).conditions).toEqual(lira.conditions);
    const cured = act(enc, { type: 'cast', actorId: 'maren', spell: 'lesser-restoration', targets: ['lira'], choice: 'poisoned' }).encounter;
    expect(applyCombatant(lira, cured.combatants.lira!).conditions).toBeUndefined();
  });
});

describe('A character who cannot act', () => {
  it('is one at 0 Hit Points, dead, or held by a condition that takes its actions', () => {
    const lira = hero('lira', 3);
    expect(cannotAct(lira)).toBeUndefined();
    expect(cannotAct({ ...lira, hp: 0 })).toBe('unconscious at 0 Hit Points');
    expect(cannotAct({ ...lira, hp: 0, dead: true })).toBe('dead');
    expect(cannotAct({ ...lira, conditions: [{ id: 'paralyzed', source: 'x', ends: 'cure' }] })).toBe('Paralyzed');
    expect(cannotAct({ ...lira, conditions: [{ id: 'blinded', source: 'x', ends: 'cure' }] })).toBeUndefined();
    expect(() => characterCheck({ ...lira, hp: 0 }, content, { skill: 'perception', dc: 10 }, noDice)).toThrow(/unconscious at 0 Hit Points and cannot attempt anything/);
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
