import { describe, expect, it } from 'vitest';
import trGlossaryJson from '../tr/glossary.json' with { type: 'json' };
import type { Glossary } from './terms.ts';
import {
  ABILITIES,
  allClassDefs,
  allFeats,
  allSpells,
  classLevel,
  featsOfType,
  featuresUpToLevel,
  findSpell,
  findSrd,
  getClassDef,
  getFeature,
  getSpell,
  getSubclass,
  loadSrd,
  spellsForClass,
  srdContent,
  trDescription,
} from './index.ts';

/** Every subclass that comes from data-extra instead of the SRD files. */
const EXTRA: Record<string, string[]> = {
  barbarian: ['path-of-the-wild-heart', 'path-of-the-zealot', 'path-of-the-world-tree'],
  bard: ['college-of-valor', 'college-of-glamour', 'college-of-dance'],
  cleric: ['light-domain', 'war-domain', 'trickery-domain'],
  druid: ['circle-of-the-moon', 'circle-of-the-sea', 'circle-of-the-stars'],
  fighter: ['battle-master', 'eldritch-knight', 'psi-warrior'],
  monk: ['warrior-of-shadow', 'warrior-of-the-elements', 'warrior-of-mercy'],
  paladin: ['oath-of-vengeance', 'oath-of-the-ancients', 'oath-of-glory'],
  ranger: ['beast-master', 'gloom-stalker', 'fey-wanderer'],
  rogue: ['assassin', 'arcane-trickster', 'soulknife'],
  sorcerer: ['wild-magic-sorcery', 'clockwork-sorcery', 'shadow-sorcery', 'aberrant-sorcery'],
  warlock: ['archfey-patron', 'great-old-one-patron', 'celestial-patron'],
  wizard: ['abjurer', 'diviner', 'illusionist'],
};

const trGlossary: Glossary = trGlossaryJson;

describe('subclasses beyond the SRD', () => {
  it('adds 37 subclasses after the SRD one of each class', () => {
    expect(Object.values(EXTRA).flat()).toHaveLength(37);
    for (const def of allClassDefs()) {
      const [, ...extra] = def.subclasses.map((subclass) => subclass.index);
      expect(extra.sort(), def.index).toEqual([...EXTRA[def.index]!].sort());
    }
  });

  it('grants features at the levels the class table gives subclass features', () => {
    for (const def of allClassDefs()) {
      const [srd, ...extra] = def.subclasses;
      const levels = (subclass: typeof srd) =>
        Object.keys(subclass!.featuresByLevel).map(Number);
      for (const subclass of extra) {
        expect(levels(subclass), subclass.index).toEqual(levels(srd));
        for (const features of Object.values(subclass.featuresByLevel)) {
          for (const feature of features) {
            expect(feature.subclassIndex, feature.index).toBe(subclass.index);
            expect(feature.classIndex, feature.index).toBe(def.index);
            expect(feature.description.length, feature.index).toBeGreaterThan(20);
          }
        }
      }
    }
  });

  it('gives every feature, spell and feat an index of its own', () => {
    for (const collection of ['features', 'spells', 'subclasses', 'levels', 'feats'] as const) {
      const indexes = loadSrd(collection).map((entry) => entry.index);
      expect(new Set(indexes).size, collection).toBe(indexes.length);
      for (const index of indexes) expect(index).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });

  it('grants spells that exist, at a level the class can already cast', () => {
    for (const def of allClassDefs()) {
      for (const subclass of def.subclasses) {
        for (const [level, spells] of Object.entries(subclass.grantedSpells ?? {})) {
          const slots = def.levels[Number(level) - 1]!.spellcasting?.slots;
          for (const index of spells) {
            const spell = findSpell(index);
            expect(spell, `${subclass.index}: ${index}`).toBeDefined();
            if (spell!.level === 0) continue;
            // Pact Magic has slots of one level only, so look at that level and up.
            const usable = slots?.slice(spell!.level - 1).some((count) => count > 0);
            expect(usable, `${subclass.index}: ${index}`).toBe(true);
          }
        }
      }
    }
    expect(getSubclass('war-domain').grantedSpells?.[9]).toEqual(['hold-monster', 'steel-wind-strike']);
  });

  it('names every granted spell in the English and the Turkish feature text', () => {
    for (const def of allClassDefs()) {
      for (const subclass of def.subclasses) {
        const features = Object.values(subclass.featuresByLevel).flat();
        const english = features.map((feature) => feature.description).join(' ').toLowerCase();
        const turkish = features.map((feature) => trDescription('features', feature.index)).join(' ').toLowerCase();
        for (const index of Object.values(subclass.grantedSpells ?? {}).flat()) {
          const name = getSpell(index).name.toLowerCase();
          expect(english, `${subclass.index}: ${index}`).toContain(name);
          expect(turkish, `${subclass.index}: ${index}`).toContain(name);
        }
      }
    }
  });

  it('gives Eldritch Knight and Arcane Trickster a spell slot table for levels 3 to 20', () => {
    for (const [index, cantrips] of [['eldritch-knight', 2], ['arcane-trickster', 3]] as const) {
      const spellcasting = getSubclass(index).spellcasting!;
      expect(spellcasting).toMatchObject({ ability: 'int', spellList: 'wizard' });
      expect(Object.keys(spellcasting.levels).map(Number)).toEqual(Array.from({ length: 18 }, (_, i) => i + 3));
      expect(spellcasting.levels[3]).toEqual({
        cantripsKnown: cantrips,
        preparedSpells: 3,
        slots: [2, 0, 0, 0, 0, 0, 0, 0, 0],
      });
      expect(spellcasting.levels[12]).toMatchObject({ cantripsKnown: cantrips + 1, preparedSpells: 8 });
      expect(spellcasting.levels[12]!.slots.slice(0, 3)).toEqual([4, 3, 0]);
      expect(spellcasting.levels[20]).toMatchObject({ preparedSpells: 13 });
      expect(spellcasting.levels[20]!.slots.slice(0, 5)).toEqual([4, 3, 3, 1, 0]);
    }
    expect(getClassDef('fighter').spellcasting).toBeUndefined();
  });

  it('mixes extra features into the class features', () => {
    const features = featuresUpToLevel('fighter', 7, 'battle-master').map((feature) => feature.index);
    expect(features).toContain('battle-master-combat-superiority');
    expect(features).toContain('battle-master-know-your-enemy');
    expect(features).not.toContain('battle-master-improved-combat-superiority');
    expect(getFeature('zealot-divine-fury').level).toBe(3);
    expect(() => featuresUpToLevel('fighter', 7, 'assassin')).toThrow();
  });
});

describe('feats beyond the SRD', () => {
  it('adds 22 General feats that each raise one ability by 1', () => {
    const [, , ...extra] = featsOfType('general');
    expect(extra).toHaveLength(22);
    for (const feat of extra) {
      expect(feat.minLevel, feat.index).toBe(4);
      expect(feat.abilityIncrease?.length, feat.index).toBeGreaterThan(0);
      if (feat.abilityIncrease!.length < ABILITIES.length) {
        for (const ability of feat.abilityIncrease!) {
          const name = findSrd('ability-scores', ability)!.full_name as string;
          expect(feat.description, feat.index).toContain(name);
          const turkish = trGlossary[name.toLowerCase()]!;
          const text = trDescription('feats', feat.index)!;
          expect((turkish.forms ?? [turkish.name]).some((stem) => text.includes(stem)), feat.index).toBe(true);
        }
      }
    }
  });

  it('names real spells and schools', () => {
    const feats = allFeats().filter((feat) => feat.spells);
    expect(feats.map((feat) => feat.index)).toEqual(['fey-touched', 'shadow-touched', 'telekinetic']);
    for (const feat of feats) {
      for (const spell of feat.spells!) expect(findSpell(spell), `${feat.index}: ${spell}`).toBeDefined();
      for (const school of feat.spellChoice?.schools ?? []) {
        expect(findSrd('magic-schools', school), `${feat.index}: ${school}`).toBeDefined();
      }
    }
  });
});

describe('spells beyond the SRD', () => {
  it('leaves every spellcaster enough cantrips to choose from', () => {
    // Thaumaturge and Magician learn one more than the table says, and Magic Initiate two from the same list.
    const fromFeatures: Record<string, number> = { cleric: 3, druid: 3, wizard: 2 };
    for (const { index } of allClassDefs()) {
      const known = classLevel(index, 12).spellcasting?.cantripsKnown ?? 0;
      if (known === 0) continue;
      expect(spellsForClass(index, 0).length, index).toBeGreaterThanOrEqual(known + (fromFeatures[index] ?? 0));
    }
  });

  it('converts them like SRD spells', () => {
    expect(getSpell('beast-sense')).toMatchObject({ level: 2, ritual: true, concentration: true });
    expect(getSpell('steel-wind-strike')).toMatchObject({ attack: 'melee', rangeFeet: 30, damage: { type: 'force' } });
    expect(getSpell('toll-the-dead')).toMatchObject({ level: 0, rangeFeet: 60, save: { ability: 'wis', onSuccess: 'none' }, damage: { byCharacterLevel: { 11: '3d8' } } });
    expect(getSpell('word-of-radiance')).toMatchObject({ save: { ability: 'con' }, area: { shape: 'emanation', size: 5 }, damage: { type: 'radiant' } });
    expect(getSpell('hunger-of-hadar').damage?.bySlotLevel?.[5]).toBe('4d6');
    expect(getSpell('wrathful-smite')).toMatchObject({ castingTime: 'bonus', concentration: false, save: { ability: 'wis' }, damage: { type: 'necrotic', bySlotLevel: { 1: '1d6', 3: '3d6' } } });
    expect(getSpell('witch-bolt')).toMatchObject({ attack: 'ranged', rangeFeet: 60, damage: { bySlotLevel: { 2: '3d12' } } });
    expect(getSpell('cloud-of-daggers')).toMatchObject({ area: { shape: 'cube', size: 5 }, damage: { bySlotLevel: { 3: '6d4' } } });
    expect(getSpell('feign-death')).toMatchObject({ castingTime: 'action', ritual: true });
    expect(srdContent().spell('summon-beast')?.name).toBe('Summon Beast');
    expect(allSpells().filter((spell) => spell.index.startsWith('summon-'))).toHaveLength(9);
  });
});
