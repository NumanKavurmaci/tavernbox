import { CharacterBuildSchema, classesOf } from '@dnd/shared';
import { Suspense, lazy, useState } from 'react';
import { t } from '../i18n.ts';
import { itemIcon } from '../itemIcons.ts';
import { optionName, termName } from '../labels.ts';
import type { PartyMember, RestChoices as Choices } from '../model.ts';
import { Icon } from './Icon.tsx';
import { Chips } from './choices.tsx';

/** Brings the weapon list and its texts, which only this choice needs. */
const SwapMastery = lazy(() => import('../creation/SwapMastery.tsx'));

const shape = CharacterBuildSchema.shape;

/** The build choices a rest can open again, by field. Fiendish Resilience takes any damage type but Force. */
const FIELDS: Readonly<Partial<Record<keyof Choices, { title: string; options: readonly string[] }>>> = {
  landType: { title: t('Circle of the Land: arazini değiştirebilirsin.'), options: shape.landType.unwrap().options },
  fiendishResilience: {
    title: t('Fiendish Resilience: hasar türünü değiştirebilirsin.'),
    options: shape.fiendishResilience.unwrap().options.filter((type) => type !== 'force'),
  },
  companion: { title: t('Primal Companion: yoldaşını değiştirebilirsin.'), options: shape.companion.unwrap().options },
};

/** What the last rest lets a character choose anew. The server closes each choice once it is made. */
export function RestChoices({ member, serverUrl, onChoose }: { member: PartyMember; serverUrl?: string | undefined; onChoose: (choices: Choices) => void }) {
  return (member.progress?.restChoices ?? []).map((field) => {
    if (field === 'weaponMasteries' || field === 'spellMastery') return serverUrl ? <Masteries key={field} field={field} member={member} serverUrl={serverUrl} onChoose={onChoose} /> : null;
    if (field === 'energyResistances') return <Resistances key={field} member={member} onChoose={onChoose} />;
    const choice = FIELDS[field];
    if (!choice) return null;
    return (
      <div key={field} className="rest-choice">
        <p>{choice.title}</p>
        <div className="turn-buttons" lang="en">
          {choice.options.map((option) => {
            // The class it belongs to has it.
            const current = member.progress !== undefined && classesOf(member.progress.build).some((part) => part[field] === option);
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
    );
  });
}

const ENERGIES = shape.energyResistances.unwrap().element.options;

/** Boon of Energy Resistance: both its damage types, after every Long Rest. */
function Resistances({ member, onChoose }: { member: PartyMember; onChoose: (choices: Choices) => void }) {
  const current = member.progress?.sheet.energyResistances ?? [];
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<readonly string[]>(current);
  // In the order of the list, so the same two are the same choice however they were picked.
  const choose = (types: readonly string[]) => onChoose({ energyResistances: ENERGIES.filter((type) => types.includes(type)) });
  return (
    <div className="rest-choice">
      <p>{t('Boon of Energy Resistance: hasar türlerini değiştirebilirsin. Şu an: {types}.', { types: current.map(termName).join(', ') })}</p>
      {open && <Chips options={ENERGIES.map((id) => ({ id, name: termName(id) }))} value={picked} max={current.length} onChange={setPicked} />}
      <div className="turn-buttons">
        {open ? (
          <button type="button" className="ghost small" disabled={picked.length !== current.length} onClick={() => choose(picked)}>
            {t('Bunları seç')}
          </button>
        ) : (
          <button type="button" className="ghost small" onClick={() => setOpen(true)}>
            {t('Tür seç')}
          </button>
        )}
        <button type="button" className="ghost small" onClick={() => choose(current)}>
          {t('Aynı kalsın')}
        </button>
      </div>
    </div>
  );
}

const MASTERED = {
  weaponMasteries: { title: t('Silah Ustalığı: bir silahını değiştirebilirsin.'), pick: t('Silah seç') },
  spellMastery: { title: t('Spell Mastery: bir büyünü değiştirebilirsin.'), pick: t('Büyü seç') },
};

/** One weapon of Weapon Mastery or one spell of Spell Mastery can change after a Long Rest; keeping them all closes the choice too. */
function Masteries({ field, member, serverUrl, onChoose }: { field: keyof typeof MASTERED; member: PartyMember; serverUrl: string; onChoose: (choices: Choices) => void }) {
  const [open, setOpen] = useState(false);
  const choose = (mastered: string[]) => onChoose({ [field]: mastered });
  return (
    <div className="rest-choice">
      {open ? (
        <Suspense fallback={<p role="status">{t('Seçenekler yükleniyor…')}</p>}>
          <SwapMastery field={field} serverUrl={serverUrl} member={member} onChoose={choose} onClose={() => setOpen(false)} />
        </Suspense>
      ) : (
        <>
          <p>{MASTERED[field].title}</p>
          <div className="turn-buttons">
            <button type="button" className="ghost small" onClick={() => setOpen(true)}>
              {MASTERED[field].pick}
            </button>
            <button type="button" className="ghost small" onClick={() => choose(member.progress ? classesOf(member.progress.build).flatMap((part) => part[field] ?? []) : [])}>
              {t('Aynı kalsın')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** Crafter: one item from the carried tools after a Long Rest. The server takes the offer away once it is made. */
export function FastCrafting({ items, onCraft }: { items: readonly string[]; onCraft: (item: string) => void }) {
  if (items.length === 0) return null;
  return (
    <div className="rest-choice">
      <p>{t('Fast Crafting: bir eşya yapabilirsin. Bir sonraki Uzun Dinlenmeye kadar dayanır.')}</p>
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
