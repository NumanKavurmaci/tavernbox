import {
  ABILITIES as ENGINE_ABILITIES,
  CONDITIONS as ENGINE_CONDITIONS,
  DAMAGE_TYPES as ENGINE_DAMAGE_TYPES,
  SKILLS as ENGINE_SKILLS,
  SKILL_ABILITY,
  WEAPON_MASTERIES as ENGINE_WEAPON_MASTERIES,
  WEAPON_PROPERTIES as ENGINE_WEAPON_PROPERTIES,
} from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import {
  ABILITIES,
  CONDITIONS,
  DAMAGE_TYPES,
  SKILLS,
  SRD_COLLECTIONS,
  WEAPON_MASTERIES,
  WEAPON_PROPERTIES,
  findSrd,
  loadSrd,
  srdSummary,
} from './index.ts';

describe('SRD data', () => {
  it('loads every collection', () => {
    const summary = srdSummary();
    for (const collection of SRD_COLLECTIONS) expect(summary[collection]).toBeGreaterThan(0);
    expect(summary.classes).toBe(12);
    expect(summary.species).toBe(10);
  });

  it('finds entries by index', () => {
    expect(findSrd('classes', 'wizard')?.name).toBe('Wizard');
    expect(findSrd('classes', 'no-such-class')).toBeUndefined();
  });

  it('agrees with the rules engine on which ability each skill uses', () => {
    const fromData = Object.fromEntries(
      loadSrd('skills').map((skill) => [
        skill.index,
        (skill.ability_score as { index: string }).index,
      ]),
    );
    expect(fromData).toEqual(SKILL_ABILITY);
  });

  it('uses the same identifier lists as the rules engine', () => {
    expect([...ABILITIES]).toEqual([...ENGINE_ABILITIES]);
    expect([...SKILLS].sort()).toEqual([...ENGINE_SKILLS].sort());
    expect([...DAMAGE_TYPES]).toEqual([...ENGINE_DAMAGE_TYPES]);
    expect([...CONDITIONS]).toEqual([...ENGINE_CONDITIONS]);
    expect([...WEAPON_PROPERTIES]).toEqual([...ENGINE_WEAPON_PROPERTIES]);
    expect([...WEAPON_MASTERIES]).toEqual([...ENGINE_WEAPON_MASTERIES]);
  });

  it('has a data entry behind every identifier', () => {
    for (const type of DAMAGE_TYPES) expect(findSrd('damage-types', type), type).toBeDefined();
    for (const condition of CONDITIONS) expect(findSrd('conditions', condition), condition).toBeDefined();
    for (const property of WEAPON_PROPERTIES) expect(findSrd('weapon-properties', property), property).toBeDefined();
    for (const mastery of WEAPON_MASTERIES) {
      expect(findSrd('weapon-mastery-properties', mastery), mastery).toBeDefined();
    }
  });
});
