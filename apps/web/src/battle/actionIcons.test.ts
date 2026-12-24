import { expect, it } from 'vitest';
import { weaponIcon } from './actionIcons.ts';

it('has a picture for every weapon of the rules', () => {
  const [equipment] = Object.values(import.meta.glob<Array<{ index: string; weapon_category?: string; equipment_categories?: Array<{ index: string }> }>>('../../../../packages/srd-data/data/5e-SRD-Equipment.json', { import: 'default', eager: true }));
  const weapons = equipment!.filter(({ equipment_categories }) => equipment_categories?.some(({ index }) => index === 'weapons')).map(({ index }) => index);
  expect(weapons.length).toBeGreaterThan(30);
  // The general picture is the longsword's own.
  expect(weapons.filter((weapon) => weaponIcon(weapon) === 'attack')).toEqual(['longsword']);
  expect([weaponIcon('unarmed'), weaponIcon('improvised-weapon')]).toEqual(['fist', 'broken-bottle']);
});
