import { CLASS_IDS, characterView, createCharacter, validateBuild } from '@dnd/rules-engine';
import { srdContent } from '@dnd/srd-data';
import { describe, expect, it } from 'vitest';
import { PREGENS, findPregen, renderWorldPrimer, worldPrimer } from './index.ts';

describe('pregenerated characters', () => {
  const content = srdContent();

  it('offers every class, with ids that are unique', () => {
    expect(new Set(PREGENS.map((pregen) => pregen.id)).size).toBe(PREGENS.length);
    for (const classId of CLASS_IDS) expect(PREGENS.some((pregen) => pregen.build.classId === classId), classId).toBe(true);
    expect(findPregen('durna-tasocak')?.build.classId).toBe('cleric');
  });

  it.each(PREGENS.map((pregen) => [pregen.id, pregen] as const))('%s is a valid level 1 build', (_id, pregen) => {
    expect(validateBuild(pregen.build, content)).toEqual([]);
    expect(pregen.build.level).toBe(1);
    const view = characterView(createCharacter(pregen.id, pregen.build, content), content);
    expect(view.hpMax).toBeGreaterThanOrEqual(8);
    expect(view.armorClass).toBeGreaterThanOrEqual(12);
    // Every spell the build names exists in the SRD data.
    for (const spell of view.sheet.spells) expect(content.spell(spell.index), spell.index).toBeDefined();
  });
});

describe('world primer', () => {
  it('names a faith for clerics and places for the shipped scenarios', () => {
    const world = worldPrimer();
    expect(world.powers.length).toBeGreaterThanOrEqual(4);
    expect(world.places.map((place) => place.id)).toEqual(expect.arrayContaining(['martidere', 'yedisogut', 'kul-ocagi']));
  });

  it('can leave the secrets out for players', () => {
    const world = worldPrimer();
    expect(renderWorldPrimer()).toContain(world.secrets[0]!);
    expect(renderWorldPrimer({ secrets: false })).not.toContain(world.secrets[0]!);
  });
});
