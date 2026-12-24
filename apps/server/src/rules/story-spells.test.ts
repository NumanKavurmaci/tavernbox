import { SPELLS, UTILITY_SPELLS, spellRule } from '@dnd/rules-engine';
import { allSpells } from '@dnd/srd-data';
import { describe, expect, it } from 'vitest';
import { content } from './helpers.ts';

/** The spells of the rule data, as the engine reads them: each is the engine's or the story's. */
const playable = allSpells().map((spell) => content.spell(spell.index)!);
/** The spells of level 9 that are still to be sorted out. */
const PENDING = ['shapechange', 'true-polymorph', 'wish'];

describe('spells that are resolved in the story', () => {
  it('are spells of the rule data that the engine does not resolve itself', () => {
    const known = new Set(playable.map((spell) => spell.index));
    expect(Object.keys(UTILITY_SPELLS).filter((index) => !known.has(index))).toEqual([]);
    expect(Object.keys(UTILITY_SPELLS).filter((index) => Object.hasOwn(SPELLS, index))).toEqual([]);
    expect(Object.keys(UTILITY_SPELLS)).toEqual(Object.keys(UTILITY_SPELLS).toSorted());
  });

  it('give the GM one line with what the rule data knows in front of it', () => {
    expect(spellRule(content.spell('detect-magic')!)).toMatch(/^Detect Magic \(Concentration, up to 10 minutes\): The caster senses magical effects within 30 ft/);
    // What is over at once has no duration to tell, and priced components are told with their worth.
    expect(spellRule(content.spell('identify')!)).toMatch(/^Identify \(Material components worth 100 GP\): Touching one object/);
    expect(spellRule(content.spell('augury')!)).toMatch(/^Augury \(Material components worth 25 GP\): /);
    expect(spellRule(content.spell('scrying')!)).toMatch(/^Scrying \(Concentration, up to 10 minutes, Material components worth 1000 GP\): /);
    // A spell the engine resolves, and one nobody has classified yet, have no line.
    expect(spellRule(content.spell('fireball')!)).toBeUndefined();
    for (const record of Object.values(UTILITY_SPELLS)) expect(record.rule).toMatch(/^[A-Z].*\.$/);
  });

  it('leave no spell unclassified', () => {
    const open = playable.filter((spell) => !Object.hasOwn(SPELLS, spell.index) && !Object.hasOwn(UTILITY_SPELLS, spell.index)).map((spell) => spell.index);
    expect(open.toSorted()).toEqual(PENDING);
  });
});
