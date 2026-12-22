import { CharacterBuildSchema } from '@dnd/shared';
import { t } from '../i18n.ts';
import { itemIcon } from '../itemIcons.ts';
import { optionName, termName } from '../labels.ts';
import type { PartyMember, RestChoices as Choices } from '../model.ts';
import { Icon } from './Icon.tsx';

const shape = CharacterBuildSchema.shape;

/** The build choices a rest can open again, by field. Fiendish Resilience takes any damage type but Force. */
const FIELDS: Readonly<Record<keyof Choices, { title: string; options: readonly string[] }>> = {
  landType: { title: t('Circle of the Land: arazini değiştirebilirsin.'), options: shape.landType.unwrap().options },
  fiendishResilience: {
    title: t('Fiendish Resilience: hasar türünü değiştirebilirsin.'),
    options: shape.fiendishResilience.unwrap().options.filter((type) => type !== 'force'),
  },
  companion: { title: t('Primal Companion: yoldaşını değiştirebilirsin.'), options: shape.companion.unwrap().options },
};

/** What the last rest lets a character choose anew. The server closes each choice once it is made. */
export function RestChoices({ member, onChoose }: { member: PartyMember; onChoose: (choices: Choices) => void }) {
  return (member.progress?.restChoices ?? []).map((field) => (
    <div key={field} className="rest-choice">
      <p>{FIELDS[field].title}</p>
      <div className="turn-buttons" lang="en">
        {FIELDS[field].options.map((option) => {
          const current = member.progress?.build[field] === option;
          return (
            <button
              key={option}
              type="button"
              className={`ghost small${current ? ' armed' : ''}`}
              aria-pressed={current}
              disabled={current}
              onClick={() => onChoose({ [field]: option })}
            >
              {optionName(field, option)}
            </button>
          );
        })}
      </div>
    </div>
  ));
}

/** Crafter: one item from the carried tools after a Long Rest. The server takes the offer away once it is made. */
export function FastCrafting({ items, onCraft }: { items: readonly string[]; onCraft: (item: string) => void }) {
  if (items.length === 0) return null;
  return (
    <div className="rest-choice">
      <p>{t('Fast Crafting: bir eşya yapabilirsin. Bir sonraki Long Rest’e kadar dayanır.')}</p>
      <div className="turn-buttons" lang="en">
        {items.map((item) => (
          <button key={item} type="button" className="ghost small" onClick={() => onCraft(item)}>
            <span className="turn-name">
              <Icon name={itemIcon(item)} />
              {termName(item)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
