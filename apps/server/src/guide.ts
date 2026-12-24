import {
  BACKGROUNDS,
  CLASSES,
  CLASS_IDS,
  MAX_LEVEL,
  MYSTIC_ARCANUM_LEVEL,
  mysticArcanaLevels,
  SPECIES,
  SUPPORTED_SPELLS,
  featuresAtLevel,
  itemUse,
  maxSpellLevel,
  type BackgroundDef,
  type ClassId,
  type StartingKit,
  type SubclassDef,
} from '@dnd/rules-engine';
import {
  allEquipment,
  allFeats,
  allMonsters,
  allSpells,
  findArmor,
  findEquipment,
  findMagicItem,
  findSrd,
  findWeapon,
  getClassDef,
  getSpeciesDef,
  getSubclass,
  ruleTexts,
  type EquipmentDef,
  type FeatureDef,
  type SrdSpell,
} from '@dnd/srd-data';
import type { FastifyInstance } from 'fastify';

/** The highest level of spell a class reaches. A Warlock's goes past its slots, for the Mystic Arcanum and the higher ones that follow it. */
export const highestSpell = (classId: ClassId): number =>
  Math.max(maxSpellLevel(classId, MAX_LEVEL), ...(featuresAtLevel(classId, MAX_LEVEL).includes('mystic-arcanum') ? [MYSTIC_ARCANUM_LEVEL, ...mysticArcanaLevels(MAX_LEVEL)] : []));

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

const itemName = (index: string): string => findEquipment(index)?.name ?? index;

const guideKit = ({ items, gp }: Pick<StartingKit, 'items' | 'gp'>) => ({ items: items.map(({ index, count }) => ({ index, count, name: itemName(index) })), gp });

const guideFeature = ({ index, name }: FeatureDef) => ({ index, name });

function guideSubclass({ id, name, spells = {}, casting }: SubclassDef) {
  const { featuresByLevel } = getSubclass(id);
  return {
    id,
    name,
    features: Object.entries(featuresByLevel)
      .map(([level, features]) => ({ level: Number(level), features: features.map(guideFeature) }))
      .filter(({ level, features }) => level <= MAX_LEVEL && features.length > 0),
    /** Always prepared, by the class level that grants them. */
    spells,
    casting,
  };
}

function guideClass(classId: ClassId) {
  const { id, name, hitDie, savingThrows, skillChoices, armorTraining, weaponTraining, tools, toolChoices, spellcastingAbility, subclasses, kits, levels } = CLASSES[classId];
  const def = getClassDef(classId);
  return {
    id,
    name,
    hitDie,
    primaryAbilities: def.primaryAbilities,
    primaryAbilityMode: def.primaryAbilityMode,
    savingThrows,
    skillChoices,
    armorTraining,
    weaponTraining,
    tools: tools.map(itemName),
    toolChoices: toolChoices?.choose,
    spellcastingAbility,
    kits: kits.map(guideKit),
    /** The rows of the class table. The rules data names every feature, the choice of a subclass or a feat too. */
    levels: levels.map((row, index) => ({ ...row, level: index + 1, features: (def.levels[index]?.features ?? []).map(guideFeature) })),
    subclasses: subclasses.map(guideSubclass),
  };
}

/** The numbers of a plain weapon or piece of armor, with what magic adds to its AC or to its attack and damage rolls. */
function plainFacts(index: string, extra: { ac?: number | undefined; weapon?: number | undefined } = {}) {
  const weapon = findWeapon(index);
  const armor = findArmor(index);
  return {
    ...(weapon && {
      weapon: {
        category: weapon.category,
        ranged: weapon.ranged,
        damageDice: weapon.damageDice,
        damageType: weapon.damageType,
        versatileDice: weapon.versatileDice,
        properties: weapon.properties,
        mastery: weapon.mastery,
        range: weapon.range,
        bonus: extra.weapon,
      },
    }),
    ...(armor && { armor: { category: armor.category, baseAc: armor.baseAc + (extra.ac ?? 0), dexBonus: armor.dexBonus, maxDexBonus: armor.maxDexBonus, strMinimum: armor.strMinimum, stealthDisadvantage: armor.stealthDisadvantage } }),
  };
}

function guideEquipment({ index, name, kind, costGp, weight, contents }: EquipmentDef) {
  const facts = plainFacts(index);
  return { index, name, kind, magic: false, costGp, weight, contents, ...facts, supported: Boolean(facts.weapon ?? facts.armor ?? itemUse(index)) };
}

/** Where the rule data files a magic item: "rings", "wondrous-items". */
const MAGIC_KINDS: Readonly<Record<string, string>> = { weapons: 'weapon', armor: 'armor', potions: 'potion', rings: 'ring', rods: 'rod', scrolls: 'scroll', staffs: 'staff', wands: 'wand' };

function guideMagicItem(index: string) {
  const entry = findSrd('magic-items', index);
  const def = findMagicItem(index);
  const [base, ...others] = def?.bases ?? [];
  return {
    index,
    name: String(entry?.name ?? index),
    kind: index.startsWith('ammunition-') ? 'ammunition' : MAGIC_KINDS[(entry?.equipment_category as { index: string } | undefined)?.index ?? ''] ?? 'wondrous',
    magic: true,
    slot: def?.slot ?? 'none',
    /** The plain weapon or armor it always is; one made from several kinds has none. */
    base: base && others.length === 0 ? { index: base, name: itemName(base) } : undefined,
    rarity: def?.rarity,
    attunement: def?.attunement,
    charges: def?.charges?.max,
    casts: [...new Set(def?.casts?.map(({ spell }) => spell) ?? [])],
    ...(base && others.length === 0 ? plainFacts(base, { ac: def?.mods?.ac, weapon: def?.weapon?.bonus }) : {}),
    supported: Boolean(itemUse(index)) || (def !== undefined && !def.narrative),
  };
}

function guideItems() {
  const plain = allEquipment().map(guideEquipment);
  // The rule data holds the Potion of Healing twice, as gear and as a magic item.
  const known = new Set(plain.map(({ index }) => index));
  const magic = Object.keys(ruleTexts('magic-items')).filter((index) => !known.has(index)).map(guideMagicItem);
  return [...plain, ...magic].sort((a, b) => a.name.localeCompare(b.name));
}

const guideSpecies = ({ id, name, sizes, speed, darkvision, lineageLabel, lineages }: (typeof SPECIES)[keyof typeof SPECIES]) => ({
  id,
  name,
  sizes,
  speed,
  darkvision,
  traits: getSpeciesDef(id).traits.map(({ index, name: trait }) => ({ index, name: trait })),
  lineageLabel,
  lineages: lineages?.map((lineage) => ({ id: lineage.id, name: lineage.name })) ?? [],
});

const guideBackground = ({ id, name, abilities, feat, skills, tool, toolChoice, kit }: BackgroundDef) => ({ id, name, abilities, feat, skills, tool: tool && itemName(tool), toolChoice: toolChoice?.map(itemName), kit: guideKit(kit) });

/**
 * What the guide at /guide shows. It is the same for everyone and holds nothing
 * of any table, so it asks for no session. The texts are not here: the page has
 * them in its own language, and what has no text is not listed either.
 */
export function guideRoutes(app: FastifyInstance): void {
  const highest = Math.max(...CLASS_IDS.map(highestSpell));
  const feats = ruleTexts('feats');
  const monsters = ruleTexts('monsters');
  const guide = {
    spells: allSpells()
      .filter((spell) => spell.level <= highest)
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
      .map(guideSpell),
    classes: CLASS_IDS.map(guideClass),
    items: guideItems(),
    species: Object.values(SPECIES).map(guideSpecies),
    backgrounds: Object.values(BACKGROUNDS).map(guideBackground),
    feats: allFeats()
      .filter(({ index }) => feats[index])
      .map(({ index, name, type, minLevel }) => ({ index, name, type, minLevel })),
    /** Only what a monster is: its numbers would spoil the fight. */
    monsters: allMonsters()
      .filter(({ index }) => monsters[index])
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ index, name, size, type }) => ({ index, name, size, type })),
  };
  app.get('/api/guide', async () => guide);
}
