import { expect, it } from 'vitest';
import { SPELLS } from '../../../../packages/rules-engine/src/combat/spells/index.ts';
import { choiceIcon, weaponIcon } from './actionIcons.ts';

it('has a picture for every weapon of the rules', () => {
  const [equipment] = Object.values(import.meta.glob<Array<{ index: string; weapon_category?: string; equipment_categories?: Array<{ index: string }> }>>('../../../../packages/srd-data/data/5e-SRD-Equipment.json', { import: 'default', eager: true }));
  const weapons = equipment!.filter(({ equipment_categories }) => equipment_categories?.some(({ index }) => index === 'weapons')).map(({ index }) => index);
  expect(weapons.length).toBeGreaterThan(30);
  // The general picture is the longsword's own.
  expect(weapons.filter((weapon) => weaponIcon(weapon) === 'attack')).toEqual(['longsword']);
  expect([weaponIcon('unarmed'), weaponIcon('improvised-weapon')]).toEqual(['fist', 'broken-bottle']);
});

it('has a picture of its own for every word of Command', () => {
  const words = SPELLS['command']!.choices;
  if (typeof words !== 'object') throw new Error('Command has lost its words');
  const pictures = words.map(choiceIcon);
  expect(pictures).not.toContain(undefined);
  expect(new Set(pictures).size).toBe(5);
});
