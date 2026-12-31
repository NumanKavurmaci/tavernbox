import { COMPONENT_ITEMS } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { SPELL_COMPONENTS, allComponents, allEquipment, componentName, findEquipment, findSrd, loadSrd, ruleText } from './index.ts';
import { readJson } from './json.ts';

const indexes = Object.keys(COMPONENT_ITEMS);

describe('the Material components with a price', () => {
  it('V4: each has a name and a text in Turkish and in English, a weight and the price the rules engine gives it', () => {
    expect(allComponents().map((gear) => gear.index).sort()).toEqual([...indexes].sort());
    for (const index of indexes) {
      const gear = findEquipment(index)!;
      expect(gear, index).toMatchObject({ kind: 'gear', categories: [SPELL_COMPONENTS], costGp: COMPONENT_ITEMS[index]!.gp, name: componentName(index, 'en') });
      expect(gear.weight, index).toBeGreaterThanOrEqual(0);
      expect(componentName(index), index).toMatch(/\S{3}/);
      expect(ruleText('equipment', index, 'en'), index).toBe(gear.description);
      expect(ruleText('equipment', index, 'tr'), index).toMatch(/\S{3}/);
    }
    for (const language of ['tr', 'en'] as const) expect(new Set(indexes.map((index) => componentName(index, language))).size, language).toBe(indexes.length);
    expect(componentName('dagger')).toBeUndefined();
  });

  it('V4: its texts say what it is worth, in both languages', () => {
    for (const index of indexes) {
      const { gp } = COMPONENT_ITEMS[index]!;
      expect(ruleText('equipment', index, 'en'), index).toContain(`${gp.toLocaleString('en-US')} GP`);
      expect(ruleText('equipment', index, 'tr'), index).toContain(`${gp.toLocaleString('de-DE')} GP`);
    }
  });

  it('V5: none hides an item the game has already, and the equipment list of the rulebook is as it was', () => {
    const rulebook = readJson<Array<{ index: string; name: string }>>('data/5e-SRD-Equipment.json');
    expect(allEquipment().map((gear) => gear.index)).toEqual(rulebook.map((entry) => entry.index));
    const names = new Set([...rulebook, ...loadSrd('magic-items')].map((entry) => entry.name.toLowerCase()));
    for (const index of indexes) {
      expect(rulebook.some((entry) => entry.index === index), index).toBe(false);
      expect(findSrd('magic-items', index), index).toBeUndefined();
      expect(names.has(findEquipment(index)!.name.toLowerCase()), index).toBe(false);
    }
    const all = loadSrd('equipment').map((entry) => entry.index);
    expect(new Set(all).size).toBe(all.length);
  });
});
