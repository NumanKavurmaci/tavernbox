import { describe, expect, it } from 'vitest';
import {
  ABILITIES,
  SKILLS,
  STAGE1,
  TR_SECTIONS,
  allBackgroundDefs,
  allClassDefs,
  allClassOptions,
  allSpeciesDefs,
  equipmentInCategory,
  featsOfType,
  featuresUpToLevel,
  findClassOption,
  findMagicItem,
  findSrd,
  loadSrd,
  spellsForClass,
  stage1Features,
  stage1Spells,
  trDescription,
  trDescriptions,
  wildMagicSurgeTable,
  type TrSection,
} from './index.ts';
import { TEXT_SOURCE } from './english.ts';

describe('Turkish descriptions', () => {
  it('only describes entries that exist in the SRD data', () => {
    for (const section of TR_SECTIONS) {
      const entries = Object.entries(trDescriptions(section));
      expect(entries.length, section).toBeGreaterThan(0);
      for (const [index, text] of entries) {
        expect(text.trim().length, `${section}: ${index}`).toBeGreaterThan(10);
        const source = TEXT_SOURCE[section];
        if (source) expect(findSrd(source, index), `${section}: ${index}`).toBeDefined();
        if (section === 'options') expect(findClassOption(index), `options: ${index}`).toBeDefined();
      }
    }
  });

  it('covers everything a stage 1 character sheet shows', () => {
    const missing: string[] = [];
    const need = (section: TrSection, index: string) => {
      if (!trDescription(section, index)) missing.push(`${section}: ${index}`);
    };
    for (const ability of ABILITIES) need('abilities', ability);
    for (const skill of SKILLS) need('skills', skill);
    for (const def of allClassDefs()) need('classes', def.index);
    for (const classIndex of STAGE1.classes) {
      need('subclasses', STAGE1.subclasses[classIndex]);
      for (const feature of stage1Features(classIndex)) need('features', feature.index);
      for (const spell of stage1Spells(classIndex)) need('spells', spell.index);
    }
    for (const species of allSpeciesDefs()) {
      need('species', species.index);
      for (const trait of species.traits) need('traits', trait.index);
      for (const lineage of species.lineages) need('lineages', lineage.index);
    }
    for (const background of allBackgroundDefs()) need('backgrounds', background.index);
    for (const feat of [...featsOfType('origin'), ...featsOfType('fighting-style')]) need('feats', feat.index);
    for (const entry of loadSrd('conditions')) need('conditions', entry.index);
    for (const entry of loadSrd('damage-types')) need('damage-types', entry.index);
    for (const entry of loadSrd('weapon-properties')) need('weapon-properties', entry.index);
    for (const entry of loadSrd('weapon-mastery-properties')) need('weapon-masteries', entry.index);
    expect(missing).toEqual([]);
  });

  it('covers every item starting equipment can hold', () => {
    const items = new Set<string>();
    for (const owner of [...allClassDefs(), ...allBackgroundDefs()]) {
      for (const option of owner.startingEquipment) {
        for (const item of option.items) items.add(item.index);
        for (const category of option.picks.flatMap((pick) => pick.categories)) {
          for (const item of equipmentInCategory(category)) items.add(item.index);
        }
      }
    }
    for (const pack of equipmentInCategory('equipment-packs')) {
      items.add(pack.index);
      for (const item of pack.contents ?? []) items.add(item.index);
    }
    expect(items.size).toBeGreaterThan(90);
    expect([...items].filter((index) => !trDescription('equipment', index))).toEqual([]);
  });

  it('covers every magic item', () => {
    const items = loadSrd('magic-items').filter((entry) => findMagicItem(entry.index));
    expect(items.length).toBeGreaterThan(260);
    expect(Object.keys(trDescriptions('magic-items')).sort()).toEqual(items.map((entry) => entry.index).sort());
  });

  it('covers all twelve classes and all their subclasses up to level 20', () => {
    // The highest spell level a class has slots for at level 20 (0 for classes
    // without the Spellcasting feature). Pact Magic slots stop at level 5;
    // Mystic Arcanum adds one spell each of levels 6 to 9.
    const maxSpellLevels: Record<string, number> = {
      fighter: 0,
      rogue: 0,
      cleric: 9,
      wizard: 9,
      barbarian: 0,
      monk: 0,
      paladin: 5,
      ranger: 5,
      bard: 9,
      druid: 9,
      sorcerer: 9,
      warlock: 9,
    };
    expect(Object.keys(maxSpellLevels).sort()).toEqual(allClassDefs().map((def) => def.index).sort());
    const maxLevel = 20;
    const missing: string[] = [];
    const need = (section: TrSection, index: string) => {
      if (!trDescription(section, index)) missing.push(`${section}: ${index}`);
    };
    for (const { index: classIndex, subclasses } of allClassDefs()) {
      need('classes', classIndex);
      expect(subclasses.length, classIndex).toBeGreaterThanOrEqual(3);
      for (const subclass of subclasses) {
        need('subclasses', subclass.index);
        const features = featuresUpToLevel(classIndex, maxLevel, subclass.index);
        expect(features.some((feature) => feature.subclassIndex === subclass.index), subclass.index).toBe(true);
        for (const feature of features) need('features', feature.index);
      }
      const maxSpellLevel = maxSpellLevels[classIndex]!;
      if (maxSpellLevel === 0) continue;
      const spells = spellsForClass(classIndex, maxSpellLevel);
      expect(spells.some((spell) => spell.level === maxSpellLevel), classIndex).toBe(true);
      for (const spell of spells) need('spells', spell.index);
    }
    for (const type of ['general', 'epic-boon'] as const) {
      for (const feat of featsOfType(type)) need('feats', feat.index);
    }
    expect(featsOfType('epic-boon')).toHaveLength(12);
    for (const option of allClassOptions()) need('options', option.index);
    for (const row of wildMagicSurgeTable()) need('wild-magic-surge', row.index);
    expect(missing).toEqual([]);
  });

  it('writes rules terms in Turkish and leaves names in English', () => {
    expect(trDescription('spells', 'bless')).toContain('Kurtarma Atış');
    expect(trDescription('features', 'rogue-sneak-attack')).toContain('Avantaj');
    expect(trDescription('conditions', 'prone')).toContain('Dezavantaj');
    expect(trDescription('spells', 'shield')).toContain('Magic Missile');
    for (const section of ['spells', 'features', 'magic-items', 'equipment', 'conditions'] as const) {
      const texts = Object.values(trDescriptions(section)).join(' ');
      expect(texts, section).not.toMatch(/saving throw|ability check|attack roll|Hit Points|spell slot|Bonus Action|Advantage|Concentration/);
    }
    expect(trDescription('terms', 'Advantage')).toBeDefined();
    expect(trDescription('spells', 'no-such-spell')).toBeUndefined();
  });
});
