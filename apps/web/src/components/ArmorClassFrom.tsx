import { Fragment } from 'react';
import { featureIcon } from '../featureIcons.ts';
import { t } from '../i18n.ts';
import { signed, termName } from '../labels.ts';
import type { PartyMember } from '../model.ts';
import { Icon } from './Icon.tsx';

function stateText({ on, blockedBy = [] }: NonNullable<PartyMember['unarmored']>[number]): string {
  if (on) return t('açık');
  if (blockedBy.length > 1) return t('kapalı: zırh giyiyor ve Shield taşıyorsun');
  if (blockedBy.length === 0) return t('kullanılmıyor: şu anki AC daha yüksek');
  return blockedBy[0] === 'armor' ? t('kapalı: zırh giyiyorsun') : t('kapalı: Shield taşıyorsun');
}

/** Where the Armor Class comes from, and which features that ask for no armor work right now. The server says both. */
export function ArmorClassFrom({ member }: { member: PartyMember }) {
  const { armorClassFrom: from, unarmored = [] } = member;
  if (!from && unarmored.length === 0) return null;
  return (
    <div className="ac-from">
      {from && (
        <p>
          <strong>AC {member.armorClass}</strong> ={' '}
          {from.parts.map(({ label, value }, index) => (
            // The space between two parts is where the line may break.
            <Fragment key={label}>
              <span className="ac-part">
                {index === 0 ? value : signed(value)} {label === 'Base' ? t('temel') : termName(label)}
              </span>{' '}
            </Fragment>
          ))}
        </p>
      )}
      {unarmored.length > 0 && (
        <>
          <ul>
            {unarmored.map((entry) => (
              <li key={entry.feature} className={entry.on ? 'is-on' : 'is-off'}>
                <Icon name={featureIcon(entry.feature)} />
                <span>
                  {termName(entry.feature)}: <em>{stateText(entry)}</em>
                </span>
              </li>
            ))}
          </ul>
          <small>{t('Elindeki silah bunları kapatmaz.')}</small>
        </>
      )}
    </div>
  );
}
