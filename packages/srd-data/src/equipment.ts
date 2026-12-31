import type { ArmorDef, DamageType, WeaponDef, WeaponMastery, WeaponProperty } from '@dnd/rules-engine';
import { DAMAGE_TYPES, WEAPON_MASTERIES, WEAPON_PROPERTIES, pick } from './ids.ts';
import { defineView, findSrd, type SrdRef } from './raw.ts';
import { SPELL_COMPONENTS } from './spell-components.ts';

export type CoinUnit = 'cp' | 'sp' | 'ep' | 'gp' | 'pp';
const GP_PER_UNIT: Record<CoinUnit, number> = { cp: 0.01, sp: 0.1, ep: 0.5, gp: 1, pp: 10 };

/** Any SRD item: weapon, armor, tool, pack or plain gear. */
export interface EquipmentDef {
  index: string;
  name: string;
  kind: 'weapon' | 'armor' | 'tool' | 'pack' | 'ammunition' | 'gear';
  /** Equipment category indexes, such as "martial-melee-weapons" or "adventuring-gear". */
  categories: string[];
  cost: { quantity: number; unit: CoinUnit };
  costGp: number;
  /** Weight in pounds. */
  weight: number;
  description?: string;
  /** What an equipment pack holds. */
  contents?: { index: string; name: string; count: number }[];
  /** How many units one purchase gives, for ammunition. */
  bundleSize?: number;
  /** Ability and DC of the checks a tool is used for. */
  tool?: { ability?: string; uses: { name: string; dc: number }[] };
}

/** The rules engine's weapon shape, plus the details it does not need. */
export interface SrdWeapon extends WeaponDef {
  costGp: number;
  weight: number;
  /** Melee reach in feet: 5, or 10 with the Reach property. Absent for Ranged weapons. */
  reach?: number;
  /** Equipment index of the ammunition a Ranged weapon uses. */
  ammunition?: string;
}

/** The rules engine's armor shape, plus cost and weight. */
export interface SrdArmor extends ArmorDef {
  costGp: number;
  weight: number;
}

function costGp(raw: any): number {
  return Math.round(raw.cost.quantity * GP_PER_UNIT[raw.cost.unit as CoinUnit] * 100) / 100;
}

function categoriesOf(raw: any): string[] {
  return raw.equipment_categories.map((c: SrdRef) => c.index);
}

function kindOf(raw: any, categories: string[]): EquipmentDef['kind'] {
  if (categories.includes('weapons')) return 'weapon';
  if (raw.armor_class) return 'armor';
  if (categories.includes('tools')) return 'tool';
  if (categories.includes('equipment-packs')) return 'pack';
  if (categories.includes('ammunition')) return 'ammunition';
  return 'gear';
}

const equipmentView = defineView<EquipmentDef>('equipment', (raw) => {
  const categories = categoriesOf(raw);
  const def: EquipmentDef = {
    index: raw.index,
    name: raw.name,
    kind: kindOf(raw, categories),
    categories,
    cost: { quantity: raw.cost.quantity, unit: raw.cost.unit },
    costGp: costGp(raw),
    weight: raw.weight ?? 0,
  };
  if (raw.description) def.description = raw.description;
  if (raw.contents) {
    def.contents = raw.contents.map((c: any) => ({
      index: c.item.index,
      name: c.item.name,
      count: c.quantity,
    }));
  }
  if (typeof raw.quantity === 'number') def.bundleSize = raw.quantity;
  if (def.kind === 'tool') {
    def.tool = {
      ...(raw.ability ? { ability: raw.ability.index } : {}),
      uses: (raw.utilize ?? [])
        .filter((u: any) => u.dc)
        .map((u: any) => ({ name: u.name, dc: u.dc.dc_value })),
    };
  }
  return def;
});

export const findEquipment = equipmentView.find;
export const getEquipment = equipmentView.get;
const isComponent = (gear: EquipmentDef): boolean => gear.categories.includes(SPELL_COMPONENTS);
/** The rulebook's equipment list. The Material components are not on it: they are for tables that play with them. */
export const allEquipment = (): EquipmentDef[] => equipmentView.all().filter((gear) => !isComponent(gear));
/** The Material components with a price (see spell-components.ts). `findEquipment` finds them too. */
export const allComponents = (): EquipmentDef[] => equipmentView.all().filter(isComponent);

/** Every item in an equipment category, such as "holy-symbols" or "simple-weapons". */
export function equipmentInCategory(category: string): EquipmentDef[] {
  return allEquipment().filter((e) => e.categories.includes(category));
}

const weapons = new Map<string, SrdWeapon>();

export function findWeapon(index: string): SrdWeapon | undefined {
  const cached = weapons.get(index);
  if (cached) return cached;
  const raw = findSrd('equipment', index) as any;
  if (!raw) return undefined;
  const categories = categoriesOf(raw);
  if (!categories.includes('weapons') || !raw.damage) return undefined;

  const ranged = categories.includes('ranged-weapons');
  const properties = pick<WeaponProperty>(
    WEAPON_PROPERTIES,
    (raw.properties ?? []).map((p: SrdRef) => p.index),
  );
  const def: SrdWeapon = {
    index: raw.index,
    name: raw.name,
    category: categories.includes('martial-weapons') ? 'martial' : 'simple',
    ranged,
    damageDice: raw.damage.damage_dice,
    damageType: raw.damage.damage_type.index as DamageType,
    properties,
    costGp: costGp(raw),
    weight: raw.weight ?? 0,
  };
  if (raw.two_handed_damage) def.versatileDice = raw.two_handed_damage.damage_dice;
  const mastery = pick<WeaponMastery>(WEAPON_MASTERIES, raw.mastery ? [raw.mastery.index] : [])[0];
  if (mastery) def.mastery = mastery;
  if (ranged) {
    def.range = { normal: raw.range.normal, long: raw.range.long ?? raw.range.normal };
  } else {
    def.reach = properties.includes('reach') ? 10 : 5;
    if (raw.throw_range) def.range = { normal: raw.throw_range.normal, long: raw.throw_range.long };
  }
  if (raw.ammunition) def.ammunition = raw.ammunition.index;
  weapons.set(index, def);
  return def;
}

const armors = new Map<string, SrdArmor>();

export function findArmor(index: string): SrdArmor | undefined {
  const cached = armors.get(index);
  if (cached) return cached;
  const raw = findSrd('equipment', index) as any;
  if (!raw?.armor_class) return undefined;
  const categories = categoriesOf(raw);
  const dexBonus = raw.armor_class.dex_bonus === true;
  const def: SrdArmor = {
    index: raw.index,
    name: raw.name,
    category: categories.includes('shields')
      ? 'shield'
      : categories.includes('heavy-armor')
        ? 'heavy'
        : categories.includes('medium-armor')
          ? 'medium'
          : 'light',
    baseAc: raw.armor_class.base,
    dexBonus,
    strMinimum: raw.str_minimum ?? 0,
    stealthDisadvantage: raw.stealth_disadvantage === true,
    costGp: costGp(raw),
    weight: raw.weight ?? 0,
  };
  if (dexBonus && typeof raw.armor_class.max_bonus === 'number') def.maxDexBonus = raw.armor_class.max_bonus;
  armors.set(index, def);
  return def;
}

export function allWeapons(): SrdWeapon[] {
  return allEquipment().flatMap((e) => findWeapon(e.index) ?? []);
}

export function allArmor(): SrdArmor[] {
  return allEquipment().flatMap((e) => findArmor(e.index) ?? []);
}

/** A fixed item in a starting equipment option. */
export interface EquipmentGrant {
  index: string;
  name: string;
  count: number;
  /** Flavor the source attaches to the item, such as "Prayers" for a book. */
  note?: string;
}

/** A free pick inside a starting equipment option: any item from the listed categories. */
export interface EquipmentPick {
  choose: number;
  description: string;
  categories: string[];
}

/** One of the alternatives a class or background offers for starting equipment. */
export interface EquipmentOption {
  /** "A", "B" or "C", by position. */
  label: string;
  items: EquipmentGrant[];
  picks: EquipmentPick[];
  gp: number;
}

function pickCategories(choice: any): string[] {
  const from = choice?.from;
  if (!from) return [];
  if (from.option_set_type === 'equipment_category') return [from.equipment_category.index];
  return (from.options ?? []).flatMap((option: any) =>
    option.option_type === 'choice' ? pickCategories(option.choice) : [],
  );
}

function addEntry(option: EquipmentOption, entry: any): void {
  switch (entry.option_type) {
    case 'money':
      option.gp += entry.count * GP_PER_UNIT[entry.unit as CoinUnit];
      return;
    case 'counted_reference': {
      const ref = entry.of;
      if (String(ref.url).includes('/equipment-categories/')) {
        option.picks.push({ choose: entry.count, description: ref.name, categories: [ref.index] });
      } else {
        option.items.push({
          index: ref.index,
          name: ref.name,
          count: entry.count,
          ...(ref.note ? { note: ref.note } : {}),
        });
      }
      return;
    }
    case 'choice': {
      const categories = pickCategories(entry.choice);
      option.picks.push({
        choose: entry.choice.choose,
        description: entry.choice.desc ?? categories.join(' or '),
        categories,
      });
      return;
    }
    case 'multiple':
      for (const item of entry.items) addEntry(option, item);
      return;
    default:
      throw new Error(`Unknown starting equipment entry "${entry.option_type}"`);
  }
}

/** Turns the nested option tree of the data files into a flat list of alternatives. */
export function flattenEquipmentOptions(raw: any[] | undefined): EquipmentOption[] {
  return (raw ?? []).flatMap((group) =>
    (group.from.options as any[]).map((entry, position) => {
      const option: EquipmentOption = {
        label: String.fromCharCode(65 + position),
        items: [],
        picks: [],
        gp: 0,
      };
      addEntry(option, entry);
      return option;
    }),
  );
}
