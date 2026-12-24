import type { Content } from '@dnd/rules-engine';
import { findArmor, findEquipment, findWeapon } from './equipment.ts';
import { findMagicItem } from './magic-items.ts';
import { findMonster } from './monsters.ts';
import { findPoison } from './poisons.ts';
import { findSrd } from './raw.ts';
import { findSpell } from './spells.ts';

/**
 * The SRD as the rules engine reads it. Entries are converted on first use, so
 * building this costs nothing until a lookup happens.
 */
export function srdContent(): Content {
  return {
    weapon: findWeapon,
    armor: findArmor,
    monster: findMonster,
    spell: findSpell,
    itemName: (index) => findEquipment(index)?.name ?? findSrd('magic-items', index)?.name,
    poison: findPoison,
    magicItem: findMagicItem,
    gear: (index) => {
      const def = findEquipment(index);
      return def && { weight: def.weight / (def.bundleSize ?? 1), ...(def.contents ? { contents: def.contents } : {}) };
    },
  };
}
