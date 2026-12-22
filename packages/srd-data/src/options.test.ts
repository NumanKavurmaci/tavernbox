import { describe, expect, it } from 'vitest';
import {
  allClassOptions,
  classOptionsForLevel,
  classOptionsOfKind,
  findClassOption,
  findSrd,
  getClassOption,
  wildMagicSurge,
  wildMagicSurgeTable,
} from './index.ts';

describe('class options', () => {
  it('lists the ten Metamagic options with their Sorcery Point cost', () => {
    const metamagic = classOptionsOfKind('metamagic');
    expect(metamagic).toHaveLength(10);
    for (const option of metamagic) {
      expect(option.class, option.index).toBe('sorcerer');
      expect(option.cost, option.index).toBeGreaterThanOrEqual(1);
    }
    expect(getClassOption('quickened-spell').cost).toBe(2);
    expect(getClassOption('twinned-spell').cost).toBe(1);
  });

  it('lists the Eldritch Invocations with prerequisites that resolve', () => {
    const invocations = classOptionsOfKind('eldritch-invocation');
    expect(invocations).toHaveLength(28);
    for (const option of invocations) {
      expect(option.class, option.index).toBe('warlock');
      expect(option.minLevel, option.index).toBeGreaterThanOrEqual(1);
      for (const required of option.requires ?? []) {
        const other = findClassOption(required);
        expect(other, `${option.index}: ${required}`).toBeDefined();
        expect(other!.minLevel!, `${option.index}: ${required}`).toBeLessThanOrEqual(option.minLevel!);
      }
      if (option.spell) expect(findSrd('spells', option.spell), `${option.index}: ${option.spell}`).toBeDefined();
    }
  });

  it('lists the twenty Battle Master maneuvers', () => {
    const maneuvers = classOptionsOfKind('maneuver');
    expect(maneuvers).toHaveLength(20);
    for (const option of maneuvers) {
      expect(option, option.index).toMatchObject({ class: 'fighter', subclass: 'battle-master' });
      expect(option.description, option.index).toContain('Superiority Die');
    }
    expect(getClassOption('trip-attack').save).toBe('str');
    expect(getClassOption('riposte').action).toBe('reaction');
  });

  it('covers every d100 result in the Wild Magic Surge table once', () => {
    const rows = wildMagicSurgeTable();
    expect(rows).toHaveLength(25);
    for (let roll = 1; roll <= 100; roll++) {
      expect(rows.filter((row) => roll >= row.min && roll <= row.max), String(roll)).toHaveLength(1);
    }
    expect(wildMagicSurge(100).index).toBe('lucky-restoration');
    expect(() => wildMagicSurge(0)).toThrow(RangeError);
  });

  it('has unique kebab-case indexes and class indexes from the SRD', () => {
    const indexes = allClassOptions().map((option) => option.index);
    expect(new Set(indexes).size).toBe(indexes.length);
    for (const option of allClassOptions()) {
      expect(option.index).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(findSrd('classes', option.class), option.index).toBeDefined();
    }
  });

  it('filters invocations by Warlock level', () => {
    const atLevel1 = classOptionsForLevel('eldritch-invocation', 1).map((option) => option.index);
    expect(atLevel1).toContain('pact-of-the-blade');
    expect(atLevel1).not.toContain('agonizing-blast');
    expect(classOptionsForLevel('eldritch-invocation', 12).map((option) => option.index)).not.toContain('witch-sight');
    expect(classOptionsForLevel('eldritch-invocation', 12)).toHaveLength(27);
  });
});
