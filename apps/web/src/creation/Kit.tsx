import { Icon } from '../components/Icon.tsx';
import { t } from '../i18n.ts';
import { itemIcon } from '../itemIcons.ts';
import { abilityName, termName } from '../labels.ts';
import type { CreationData } from './api.ts';
import { describe } from './tr.ts';

export interface Kit {
  items: readonly { index: string; count: number }[];
  gp: number;
  /** The kit also holds the first tool the player picks. */
  chosenTool?: boolean;
}

/** The number a weapon or a piece of armor is picked for. */
function itemFacts(data: CreationData, index: string): string | null {
  const weapon = data.weapons.find((entry) => entry.index === index);
  if (weapon) return `${weapon.damageDice} ${termName(weapon.damageType)}`;
  const armor = data.itemDetails?.[index]?.armor;
  if (!armor) return null;
  if (armor.category === 'shield') return `${t('Zırh Sınıfı')} +${armor.baseAc}`;
  return `${t('Zırh Sınıfı')} ${armor.baseAc}${armor.dexBonus ? ` + ${abilityName('dex')}${armor.maxDexBonus ? t(' (en çok {maxDexBonus})', { maxDexBonus: armor.maxDexBonus }) : ''}` : ''}`;
}

/** What a starting kit holds, item by item. It sits inside a card that is a button, so it is made of spans. */
export function KitContents({ data, kit, tool }: { data: CreationData; kit: Kit; tool?: string | undefined }) {
  const items = [...kit.items, ...(kit.chosenTool && tool ? [{ index: tool, count: 1 }] : [])];
  const rows = [
    ...items.map(({ index, count }) => ({
      index,
      name: `${count > 1 ? `${count} × ` : ''}${data.items?.[index] ?? termName(index)}`,
      facts: itemFacts(data, index),
      description: describe.item(index),
    })),
    ...(kit.chosenTool && !tool ? [{ index: 'tool', name: t('Seçeceğin alet'), facts: null, description: t('Önceki adımlarda seçtiğin alet.') }] : []),
    ...(kit.gp > 0 ? [{ index: 'gold', name: `${kit.gp} GP`, facts: null, description: null }] : []),
  ];
  return (
    <span className="kit">
      {rows.map((row) => (
        <span key={row.index} className="kit-item">
          <Icon name={itemIcon(row.index)} />
          <span className="kit-text">
            <span className="kit-name" lang="en">
              {row.name}
              {row.facts && <small>{row.facts}</small>}
            </span>
            {row.description && <span className="kit-about">{row.description}</span>}
          </span>
        </span>
      ))}
    </span>
  );
}
