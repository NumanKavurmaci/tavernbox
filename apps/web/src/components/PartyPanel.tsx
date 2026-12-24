import { useState, type CSSProperties } from 'react';
import { t, tx } from '../i18n.ts';
import type { PartyMember, RoundStatus } from '../model.ts';
import { classIcon, conditionIcon, Icon } from './Icon.tsx';

const RING_RADIUS = 25;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

function hpRatio(member: PartyMember): number {
  return member.hp.max > 0 ? Math.max(0, Math.min(1, member.hp.current / member.hp.max)) : 0;
}

function turnNote(member: PartyMember, collecting: boolean): string | null {
  if (!member.connected) return t('Bağlı değil');
  if (!collecting) return null;
  return member.submitted ? t('Eylemini gönderdi') : t('Düşünüyor');
}

/**
 * The character's icon inside a ring that stands for HP: a full ring at full
 * health that opens up on the right as HP drops, the way an O turns into a C.
 */
function Portrait({ member }: { member: PartyMember }) {
  const ratio = hpRatio(member);
  const arc = RING_LENGTH * ratio;
  return (
    <span className={`portrait${member.isMe ? ' portrait-me' : ''}`}>
      <svg className="portrait-ring" viewBox="0 0 56 56" aria-hidden="true" focusable="false">
        <circle className="ring-track" cx="28" cy="28" r={RING_RADIUS} />
        {ratio > 0 && (
          <circle
            className="ring-hp"
            cx="28"
            cy="28"
            r={RING_RADIUS}
            strokeDasharray={`${arc} ${RING_LENGTH}`}
            transform={`rotate(${180 * (1 - ratio)} 28 28)`}
          />
        )}
      </svg>
      <Icon name={classIcon(member.className)} className="portrait-icon" />
    </span>
  );
}

function summary(member: PartyMember, collecting: boolean): string {
  const notes = [...member.conditions, turnNote(member, collecting)].filter(Boolean);
  return [`${member.name}, ${member.species} ${member.className} ${member.level}, ${t('Sağlık Puanı')} ${member.hp.current}/${member.hp.max}, ${t('Zırh Sınıfı')} ${member.armorClass}`, ...notes].join(', ');
}

/** The rest of the party loses a companion, so it asks once more. */
function RemoveButton({ name, onRemove }: { name: string; onRemove: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className="ghost small" aria-label={t('{name} karakterini partiden çıkar', { name })} onClick={() => setAsking(true)}>
        {t('Çıkar')}
      </button>
    );
  }
  return (
    <div className="member-remove" role="group" aria-label={t('{name} partiden çıksın mı?', { name })}>
      <p className="member-note">{t('Karakter partiden ayrılır ve “Karakterlerim” listende kalır.')}</p>
      <button type="button" className="small" onClick={onRemove}>
        {t('Çıkar')}
      </button>
      <button type="button" className="ghost small" onClick={() => setAsking(false)}>
        {t('Vazgeç')}
      </button>
    </div>
  );
}

function MemberCard(props: {
  member: PartyMember;
  collecting: boolean;
  expanded: boolean;
  onToggle: () => void;
  onRemove?: (characterId: string) => void;
}) {
  const { member, collecting, expanded, onToggle, onRemove } = props;
  const note = turnNote(member, collecting);
  const classes = `member${member.isMe ? ' member-me' : ''}${member.connected ? '' : ' member-away'}`;

  if (!expanded) {
    return (
      <li className={classes}>
        <button
          type="button"
          className="member-button"
          onClick={onToggle}
          title={summary(member, collecting)}
          aria-label={t('{member}. Ayrıntıları aç', { member: summary(member, collecting) })}
        >
          <Portrait member={member} />
          {member.conditions.length > 0 && (
            <span className="member-condition" aria-hidden="true">
              <Icon name={conditionIcon(member.conditions)} />
            </span>
          )}
          {collecting && member.connected && (
            <span className={`member-dot${member.submitted ? ' member-dot-done' : ''}`} aria-hidden="true" />
          )}
        </button>
      </li>
    );
  }

  return (
    <li className={classes}>
      <Portrait member={member} />
      <div className="member-body">
        <div className="member-name">
          {member.name}
          {member.isMe && <span className="member-you">{t('sen')}</span>}
        </div>
        <div className="member-class">
          {member.species} {member.className} {member.level}
        </div>
        <div className="member-stats">
          {t('Sağlık Puanı')} {member.hp.current}/{member.hp.max}
          {member.hp.temp > 0 ? ` (+${member.hp.temp})` : ''} · {t('Zırh Sınıfı')} {member.armorClass}
        </div>
        {member.player && !member.isMe && <div className="member-note">{tx('Oynayan: {player}', { player: member.player })}</div>}
        {member.conditions.length > 0 && (
          <ul className="conditions" aria-label={t('Durum Etkileri')}>
            {member.conditions.map((condition) => (
              <li key={condition}>{condition}</li>
            ))}
          </ul>
        )}
        {note && <div className={`member-note${member.submitted ? ' member-note-done' : ''}`}>{note}</div>}
        {onRemove && member.mine && <RemoveButton name={member.name} onRemove={() => onRemove(member.id)} />}
      </div>
    </li>
  );
}

export function PartyPanel(props: {
  party: readonly PartyMember[];
  round: RoundStatus | null;
  expanded: boolean;
  onToggle: () => void;
  /** Opens character creation, where the table lets players add characters. */
  onCreate?: () => void;
  /** Takes a character out of the party, where the table allows it. */
  onRemove?: (characterId: string) => void;
}) {
  const { party, round, expanded, onToggle, onCreate, onRemove } = props;
  const chevron: CSSProperties = expanded ? {} : { transform: 'rotate(180deg)' };

  return (
    <aside className={`panel party${expanded ? ' party-expanded' : ''}`} aria-label={t('Grup')}>
      <div className="party-head">
        {expanded && <h2>{t('Grup')}</h2>}
        <button
          type="button"
          className="ghost small party-toggle"
          aria-expanded={expanded}
          onClick={onToggle}
          title={expanded ? t('Yalnızca ikonları göster') : t('Grup ayrıntılarını göster')}
        >
          <svg className="icon" viewBox="0 0 24 24" style={chevron} aria-hidden="true" focusable="false">
            <path d="M14 6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="visually-hidden">{expanded ? t('Grubu daralt') : t('Grubu genişlet')}</span>
        </button>
      </div>
      <ul className="party-list">
        {party.map((member) => (
          <MemberCard
            key={member.id}
            member={member}
            collecting={round !== null}
            expanded={expanded}
            onToggle={onToggle}
            {...(onRemove ? { onRemove } : {})}
          />
        ))}
      </ul>
      {onCreate && (
        <button type="button" className="ghost party-add" onClick={onCreate} title={t('Yeni karakter oluştur')}>
          <span aria-hidden="true">+</span>
          {expanded ? t(' Yeni karakter') : <span className="visually-hidden">{t('Yeni karakter')}</span>}
        </button>
      )}
    </aside>
  );
}
