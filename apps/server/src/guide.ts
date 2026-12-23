import { CLASS_IDS, MAX_LEVEL, MYSTIC_ARCANUM_LEVEL, SUPPORTED_SPELLS, featuresAtLevel, maxSpellLevel, type ClassId } from '@dnd/rules-engine';
import { allSpells, type SrdSpell } from '@dnd/srd-data';
import type { FastifyInstance } from 'fastify';

/** The highest level of spell a class reaches. A Warlock's goes one past its slots, for the Mystic Arcanum. */
export const highestSpell = (classId: ClassId): number =>
  Math.max(maxSpellLevel(classId, MAX_LEVEL), featuresAtLevel(classId, MAX_LEVEL).includes('mystic-arcanum') ? MYSTIC_ARCANUM_LEVEL : 0);

function guideSpell(spell: SrdSpell) {
  const { index, name, level, school, classes, castingTimeText, range, components, material, duration, concentration, ritual, attack, save, damage, healing, area } = spell;
  return {
    index,
    name,
    level,
    school,
    classes,
    castingTime: castingTimeText,
    range,
    components,
    material,
    duration,
    concentration,
    ritual,
    attack,
    save,
    damage,
    healing,
    area,
    /** False when the engine has no mechanics for the spell and the GM decides what it does. */
    supported: SUPPORTED_SPELLS.includes(index),
  };
}

/**
 * What the guide at /guide shows. It is the same for everyone and holds nothing
 * of any table, so it asks for no session. The texts are not here: the page has
 * them in its own language.
 */
export function guideRoutes(app: FastifyInstance): void {
  const highest = Math.max(...CLASS_IDS.map(highestSpell));
  const spells = allSpells()
    .filter((spell) => spell.level <= highest)
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
    .map(guideSpell);
  app.get('/api/guide/spells', async () => spells);
}
