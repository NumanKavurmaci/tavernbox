import { Fragment } from 'react';
import { featureIcon } from '../featureIcons.ts';
import { t } from '../i18n.ts';
import { signed, termName } from '../labels.ts';
import type { PartyMember } from '../model.ts';
import { Icon } from './Icon.tsx';

function stateText({ on, blockedBy = [] }: NonNullable<PartyMember['unarmored']>[number]): string {
  if (on) return t('açık');
  if (blockedBy.length > 1) return t('kapalı: zırh giyiyor ve Shield taşıyorsun');
  if (blockedBy.length === 0) return t('kullanılmıyor: şu anki Zırh Sınıfı daha yüksek');
  return blockedBy[0] === 'armor' ? t('kapalı: zırh giyiyorsun') : t('kapalı: Shield taşıyorsun');
}

/** The Armor Class among the vitals. A mouse, a tap or the keyboard opens where it comes from. */
export function ArmorClass({ member }: { member: PartyMember }) {
  const told = member.armorClassFrom !== undefined || (member.unarmored ?? []).length > 0;
  return (
    <div {...(told ? { className: 'ac-vital', tabIndex: 0, 'aria-describedby': 'ac-from' } : {})}>
      <dt>
        <Icon name="ac" />
        {t('Zırh Sınıfı')}
      </dt>
      <dd>
        {member.armorClass}
        {told && <ArmorClassFrom member={member} />}
      </dd>
    </div>
  );
}

/** The parts of the Armor Class, and which features that ask for no armor work right now. The server says both. */
function ArmorClassFrom({ member }: { member: PartyMember }) {
  const { armorClassFrom: from, unarmored = [] } = member;
  return (
    <div id="ac-from" className="ac-from" role="tooltip">
      {from && (
        <p>
          <strong>{t('Zırh Sınıfı')} {member.armorClass}</strong> ={' '}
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
