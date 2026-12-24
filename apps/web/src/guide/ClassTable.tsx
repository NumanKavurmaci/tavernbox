import { t } from '../i18n.ts';
import type { GuideClass, GuideClassLevel } from './api.ts';

type Column = readonly [title: string, value: (row: GuideClassLevel) => string | number | undefined];

const number = (key: string, write: (value: number) => string = String) => (row: GuideClassLevel) => {
  const value = row[key];
  return typeof value === 'number' && value > 0 ? write(value) : undefined;
};
const die = (sides: number) => `d${sides}`;
/** A Challenge Rating below 1 is a fraction. */
const challenge = (value: number) => (value < 1 ? `1/${1 / value}` : String(value));

const COLUMNS: readonly Column[] = [
  ['Rages', number('rages')],
  ['Rage Damage', number('rageDamage', (value) => `+${value}`)],
  ['Second Wind', number('secondWindUses')],
  [t('Silah Ustalığı'), number('weaponMasteries')],
  ['Sneak Attack', number('sneakAttackDice', (value) => `${value}d6`)],
  ['Martial Arts', number('martialArtsDie', die)],
  ['Focus Points', number('focusPoints')],
  ['Unarmored Movement', number('unarmoredMovement', (value) => `+${value} ft`)],
  ['Favored Enemy', number('favoredEnemy')],
  ['Bardic Inspiration', number('inspirationDie', die)],
  ['Wild Shape', number('wildShapes')],
  ['Wild Shape CR', number('wildShapeCr', challenge)],
  ['Channel Divinity', number('channelDivinityUses')],
  ['Sorcery Points', number('sorceryPoints')],
  ['Metamagic', number('metamagic')],
  ['Invocations', number('invocations')],
  [t('Bazbüyüler'), number('cantrips')],
  [t('Hazır büyü'), number('preparedSpells')],
];

/** The numbers of a class at every level: its own, then its spells and slots. Columns that stay empty are left out. */
export function ClassTable({ levels }: Pick<GuideClass, 'levels'>) {
  const columns = COLUMNS.filter(([, value]) => levels.some((row) => value(row) !== undefined));
  const slots = Array.from({ length: Math.max(0, ...levels.map(({ spellSlots }) => spellSlots?.length ?? 0)) }, (_, index) => index);
  if (columns.length === 0) return null;
  return (
    <div className="guide-table" tabIndex={0} role="region" aria-label={t('Seviye tablosu')}>
      <table>
        <thead>
          <tr>
            <th scope="col">{t('Seviye')}</th>
            {columns.map(([title]) => (
              <th key={title} scope="col">
                {title}
              </th>
            ))}
            {slots.map((slot) => (
              <th key={slot} scope="col">
                {t('{n}. seviye Büyü Hanesi', { n: slot + 1 })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {levels.map((row) => (
            <tr key={row.level}>
              <th scope="row">{row.level}</th>
              {columns.map(([title, value]) => (
                <td key={title}>{value(row) ?? '–'}</td>
              ))}
              {slots.map((slot) => (
                <td key={slot}>{row.spellSlots?.[slot] || '–'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
