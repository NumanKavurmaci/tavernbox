import { useState } from 'react';
import { SlotStars } from '../battle/Powers.tsx';
import { RollLines } from '../battle/RollPreview.tsx';
import { useMoveText } from '../battle/useMoveText.ts';
import { FORM_SPELLS, castChoiceName, castingOf, castPrice, chargesFor, choicesOf, firstPlan, isFree, lacksTarget, levelName, payWith, paymentsOf, storesFor, targetsOf, type CastDraft, type CastPlan, type Payment } from '../casting.ts';
import { currentLanguage, t, tx } from '../i18n.ts';
import { abilityName, signed, termName, spellLevelName, abilityFullName } from '../labels.ts';
import type { CastOption, PartyMember, SpellCast, SpellItem, SpellStat, StoreOption } from '../model.ts';
import { useComponents, useLackingText } from '../spellComponents.ts';
import { RuleText } from './RuleText.tsx';
import { SpellIcon } from './SpellIcon.tsx';

/** What the player's own character can cast: the slots left, then every spell on a line that opens; those of magic items under the item. */
export function Spells(props: {
  member: PartyMember;
  party: readonly PartyMember[];
  /** Adds a spell to the message being written; absent when the table cannot. */
  onAdd?: (cast: CastDraft) => void;
  /** Casts a spell into an item at once; absent while the GM is busy. */
  onStore?: (cast: SpellCast) => void;
  onPrepare?: () => void;
}) {
  const { member, party, onAdd, onStore, onPrepare } = props;
  const [open, setOpen] = useState<string | null>(null);
  // Reactions and the like are not offered at all outside a fight.
  const lackingWhy = useLackingText(member.lacking);
  const lackingOf = (spell: SpellStat) => member.lacking?.find((one) => one.spell === spell.key);
  const waits = (spell: SpellStat) => !lackingOf(spell) && member.casts !== undefined && castingOf(member.casts, spell, null)?.fightOnly !== false;
  const now = member.spells.filter((spell) => !waits(spell));
  const later = member.spells.filter(waits);
  const change = member.progress?.spellChange;

  const row = (spell: SpellStat, item: string | null, without?: string) => {
    const id = `${item ?? ''} ${spell.key} ${spell.level}`;
    const option = castingOf(member.casts, spell, item);
    const short = item === null && !option ? lackingOf(spell) : undefined;
    return (
      <li key={id} className={[open === id && 'spell-open', short && 'spell-lacking'].filter(Boolean).join(' ') || undefined}>
        <button type="button" className="spell-head" aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}>
          <SpellIcon spell={spell.key} />
          {spell.name}
          <small>{spell.ritualOnly ? t('Ritüel') : spellLevelName(spell.level)}</small>
        </button>
        {open === id && (
          <SpellBody
            spell={spell}
            member={member}
            party={party}
            {...(option ? { option } : {})}
            own={item === null}
            {...(short ? { without: lackingWhy(short) } : without ? { without } : {})}
            {...(onAdd
              ? {
                  onAdd: (plan: CastPlan) => {
                    setOpen(null);
                    onAdd({ casterId: member.id, spell: spell.key, level: spell.level, item, plan, added: true });
                  },
                }
              : {})}
            {...(onStore
              ? {
                  onStore: (cast: SpellCast) => {
                    setOpen(null);
                    onStore(cast);
                  },
                }
              : {})}
          />
        )}
      </li>
    );
  };

  return (
    <div className="sheet">
      {change && onPrepare && (
        <p className="sheet-xp">
          <span>{change === 'one' ? t('Bir hazır büyünü değiştirebilirsin.') : t('Hazır büyülerini değiştirebilirsin.')}</span>
          <button type="button" className="small" onClick={onPrepare}>
            {t('Büyüleri hazırla')}
          </button>
        </p>
      )}
      {member.spellSlots.length > 0 && (
        <p className="spell-slots">
          {member.spellSlots.map((slot) => (
            <span key={slot.level} title={t('{level}. seviye Büyü Hanesi: {left}/{max}', { level: slot.level, left: slot.left, max: slot.max })}>
              <b>{slot.level}</b>
              <SlotStars slot={slot} />
            </span>
          ))}
        </p>
      )}
      <ul className="spell-list">{now.map((spell) => row(spell, null))}</ul>
      {later.length > 0 && (
        <details className="more-skills">
          <summary>{tx('Daha çok savaşta ({count})', { count: later.length })}</summary>
          <ul className="spell-list">{later.map((spell) => row(spell, null))}</ul>
        </details>
      )}
      {member.spellItems.map((item) => (
        // Without spells of the character's own there is nothing else to look at here.
        <details key={item.key} className="more-skills" open={member.spells.length === 0 || undefined}>
          <summary lang="en">
            {item.name}
            {item.charges && ` (${item.charges.left}/${item.charges.max})`}
          </summary>
          <ul className="spell-list">{item.spells.map((spell) => row(spell, item.key, spell.spent ? emptied(item) : undefined))}</ul>
        </details>
      ))}
      {(member.casters ?? (member.spellcasting ? [{ className: '', ...member.spellcasting }] : [])).map(({ className, ability, saveDc, attackBonus }) => (
        <p key={className} className="hint spell-line" lang="en">
          {className && `${className}: `}
          {abilityFullName(ability)} · {t('Büyü Zorluk Derecesi')} {saveDc} · {t('Saldırı')} {signed(attackBonus)}
        </p>
      ))}
    </div>
  );
}

const emptied = ({ charges }: SpellItem) => (charges ? t('Bu büyüye yetecek yük kalmadı.') : t('Bugünkü hakkı bitti.'));

function SpellBody(props: {
  spell: SpellStat;
  member: PartyMember;
  party: readonly PartyMember[];
  option?: CastOption;
  /** The character's own, and not a magic item's, which asks for no components. */
  own: boolean;
  /** Why it cannot be cast now: its components are lacking, or its item is empty. */
  without?: string;
  onAdd?: (plan: CastPlan) => void;
  onStore?: (cast: SpellCast) => void;
}) {
  const { spell, member, party, option, own, without, onAdd, onStore } = props;
  const text = useMoveText({ table: 'spell', key: spell.key });
  const components = useComponents(own ? spell.key : undefined);
  const [chosen, setPlan] = useState<CastPlan | null>(null);
  const plan = option && (chosen ?? firstPlan(option, party, member.id));
  const rolls = plan && option.rolls[plan.pay ?? 0];
  const broke = option && paymentsOf(option).length === 0;
  const pointless = option?.targets?.useful.length === 0;
  const stores = option && plan && !option.from ? storesFor(member.storing, option.slotLevels, plan.pay) : [];
  // What the casting costs already says that it is a Ritual.
  const marks = [spell.concentration && t('Konsantrasyon'), spell.ritual && !option?.ritual && t('Ritüel')].filter(Boolean).join(' · ');
  return (
    <div className="spell-body">
      {text && <p><RuleText text={text} /></p>}
      {marks && <small lang="en">{marks}</small>}
      {components && (
        <small>
          {t('Bileşenler')}: {components}
        </small>
      )}
      {rolls && <RollLines rolls={rolls} />}
      {without && <p className={own ? 'spell-why' : undefined}>{without}</p>}
      {broke && <p>{t('Bu büyüye yetecek Büyü Hanesi kalmadı.')}</p>}
      {option?.fightOnly && !broke && <p>{t('Savaş dışında ne işe yaradığına GM karar verir; mesajında ne yaptığını yaz.')}</p>}
      {option && plan && !broke && (
        <>
          <CastTargets option={option} plan={plan} casterId={member.id} party={party} onChange={setPlan} />
          {pointless ? (
            <p>{t('Şu an kimsenin işine yaramaz')}</p>
          ) : (
            <button type="button" className="spell-go" disabled={!onAdd} onClick={() => onAdd?.(plan)}>
              {t('Mesaja ekle')}
            </button>
          )}
        </>
      )}
      {option && plan && !broke && (spell.level > 0 || option.from) && (!pointless || stores.length > 0) && <CastPayment option={option} plan={plan} onChange={setPlan} />}
      {plan && <StoreButtons stores={stores} chosen={plan.pay} casterId={member.id} nameOf={(id) => party.find((one) => one.id === id)?.name ?? id} disabled={!onStore} onStore={(into) => onStore?.({ spell: spell.key, ...into })} />}
    </div>
  );
}

/** Puts the spell into an item that keeps it for later, the caster's own or a friend's. */
export function StoreButtons(props: {
  stores: ReturnType<typeof storesFor>;
  /** The slot already chosen: a button that would take another says so. */
  chosen: Payment;
  casterId: string;
  nameOf: (id: string) => string;
  disabled: boolean;
  onStore: (into: Pick<SpellCast, 'into' | 'slotLevel'>) => void;
}) {
  const { stores, chosen, casterId, nameOf, disabled, onStore } = props;
  if (stores.length === 0) return null;
  const into = ({ holder, key }: StoreOption) => ({ key, ...(holder === casterId ? {} : { holder }) });
  return (
    <div className="spell-options">
      {stores.map(({ store, slotLevel }) => (
        <button key={`${store.holder}:${store.key}`} type="button" className="ghost small" disabled={disabled} onClick={() => onStore({ slotLevel, into: into(store) })}>
          {t('{item} içine sakla', { item: store.holder === casterId ? store.name : `${store.name} (${nameOf(store.holder)})` })}
          {slotLevel !== chosen && <small>{castPrice({}, slotLevel)}</small>}
        </button>
      ))}
    </div>
  );
}

/** Who the spell goes to and, for spells that ask, what it does to them. */
export function CastTargets(props: { option: CastOption; plan: CastPlan; casterId: string; party: readonly PartyMember[]; onChange: (plan: CastPlan) => void }) {
  const { option, plan, casterId, party, onChange } = props;
  const targets = targetsOf(option, plan.pay);
  const max = targets?.max ?? 0;
  const choices = choicesOf(option, plan, party);
  // The server takes the first one unless told otherwise.
  const picked = plan.choice ?? (option.narrative ? undefined : choices[0]);
  const pick = (id: string) => {
    if (!targets) return;
    const next = plan.targets.includes(id) ? plan.targets.filter((other) => other !== id) : [...plan.targets, id];
    // Another target suffers from other conditions.
    onChange({ pay: plan.pay, targets: max > 1 || (option.narrative && plan.targets.includes(id)) ? next : [id], ...(option.narrative && plan.choice ? { choice: plan.choice } : {}) });
  };
  const full = max > 1 && plan.targets.length >= max;
  return (
    <>
      {targets && targets.ids.length > 0 && !(targets.ids.length === 1 && targets.ids[0] === casterId) && (
        <div className="spell-who" role="group" aria-label={t('Kime?')}>
          {max > 1 && <small>{tx('En çok {max} kişi', { max })}</small>}
          {party
            .filter(({ id }) => targets.ids.includes(id))
            .map(({ id, name, hp }) => {
              const chosen = plan.targets.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  className={`ghost small${chosen ? ' armed' : ''}`}
                  aria-pressed={chosen}
                  disabled={!targets.useful.includes(id) || (full && !chosen)}
                  onClick={() => pick(id)}
                >
                  {id === casterId ? t('Kendim') : name}
                  <small>
                    {hp.current}/{hp.max} {t('Sağlık Puanı')}
                  </small>
                </button>
              );
            })}
          {option.narrative && <small>{t('Partiden biri değilse kimseyi seçme; kime olduğunu mesajında yaz.')}</small>}
        </div>
      )}
      {FORM_SPELLS.has(option.spell) && choices.length > 0 && (
        <label className="check-line">
          Form
          <select value={plan.choice ?? ''} onChange={({ target }) => onChange({ pay: plan.pay, targets: plan.targets, ...(target.value ? { choice: target.value } : {}) })}>
            <option value="">{t('Hedefe göre en uygunu')}</option>
            {choices.map((choice) => (
              <option key={choice} value={choice} lang="en">
                {castChoiceName(choice)}
              </option>
            ))}
          </select>
        </label>
      )}
      {choices.length > 1 && !FORM_SPELLS.has(option.spell) && (
        <div className="spell-options" role="group" aria-label={t('Seçenek')} lang="en">
          {choices.map((choice) => (
            <button key={choice} type="button" className={`ghost small${picked === choice ? ' armed' : ''}`} aria-pressed={picked === choice} onClick={() => onChange({ ...plan, choice })}>
              {choice === 'renew' ? <span lang={currentLanguage()}>{castChoiceName(choice)}</span> : castChoiceName(choice)}
            </button>
          ))}
        </div>
      )}
      {picked === 'renew' && <small>{t('Yeni undead çıkarmaz; elindekiler 24 saat daha emrinde kalır.')}</small>}
    </>
  );
}

/** What the casting costs; other ways to pay wait behind a word. */
function CastPayment({ option, plan, onChange }: { option: CastOption; plan: CastPlan; onChange: (plan: CastPlan) => void }) {
  const [changing, setChanging] = useState(false);
  if (paymentsOf(option).length < 2) return <small className="spell-cost">{castPrice(option, plan.pay)}</small>;
  if (changing) return <CastSlots option={option} plan={plan} onChange={onChange} />;
  return (
    <button type="button" className="spell-cost link" onClick={() => setChanging(true)}>
      {castPrice(option, plan.pay)} · {t('değiştir')}
    </button>
  );
}

function CastSlots({ option, plan, onChange }: { option: CastOption; plan: CastPlan; onChange: (plan: CastPlan) => void }) {
  return (
    <div className="spell-options" role="group" aria-label={option.from ? (option.from.sameLevel ? t('Kaç yük?') : t('Hangi seviyede?')) : t('Hangi Büyü Hanesi?')}>
      {paymentsOf(option).map((pay) => (
        <button key={pay ?? 0} type="button" className={`ghost small${plan.pay === pay ? ' armed' : ''}`} aria-pressed={plan.pay === pay} onClick={() => onChange(payWith(option, plan, pay))}>
          {[pay !== null ? levelName(option, pay) : option.ritual ? t('Ritüel') : t('Hanesiz'), option.from?.charges && t('{count} yük', { count: chargesFor(option.from, pay) })].filter(Boolean).join(' · ')}
        </button>
      ))}
    </div>
  );
}

/** Beside the message box, for a spell the message names and the character has no components for: the words go out without it. */
export function LackingChip({ spell, why, onRemove }: { spell: SpellStat; why: string; onRemove: () => void }) {
  return (
    <div className="cast-chip" role="group" aria-label={t('Mesajla yapılamayacak büyü')}>
      <SpellIcon spell={spell.key} />
      <span>
        <b lang="en">{spell.name}</b> <small>· {why}</small>
      </span>
      <RemoveCast name={spell.name} onRemove={onRemove} />
    </div>
  );
}

const RemoveCast = ({ name, onRemove }: { name: string; onRemove: () => void }) => (
  <button type="button" className="ghost cast-remove" aria-label={t('{spell} büyüsünü mesajdan çıkar', { spell: name })} title={t('Mesajdan çıkar')} onClick={onRemove}>
    ×
  </button>
);

/** Above the text box: the spell that goes out with the message, on whom, and what it spends. */
export function CastChip(props: {
  spell: SpellStat;
  option: CastOption;
  plan: CastPlan;
  casterId: string;
  party: readonly PartyMember[];
  /** Why it cannot be cast now. */
  trouble?: string;
  onChange: (plan: CastPlan) => void;
  onRemove: () => void;
}) {
  const { spell, option, plan, casterId, party, trouble, onChange, onRemove } = props;
  const [changing, setChanging] = useState(false);
  const who = party.filter(({ id }) => plan.targets.includes(id) && id !== casterId).map((member) => member.name);
  const asks = !trouble && lacksTarget(option, plan);
  const choices = choicesOf(option, plan, party);
  const settled = paymentsOf(option).length < 2 && (targetsOf(option, plan.pay)?.useful.length ?? 0) < 2 && choices.length < 2;
  const price = isFree(option, plan) && !option.ritual ? t('Büyü Hanesi harcamaz') : castPrice(option, plan.pay);
  return (
    <>
      {!trouble && (changing || asks) && (
        <div className="cast-choices">
          <CastTargets option={option} plan={plan} casterId={casterId} party={party} onChange={onChange} />
          {paymentsOf(option).length > 1 && <CastSlots option={option} plan={plan} onChange={onChange} />}
        </div>
      )}
      <div className="cast-chip" role="group" aria-label={t('Mesajla yapılacak büyü')}>
        <SpellIcon spell={spell.key} />
        <span>
          <b lang="en">{spell.name}</b>{' '}
          <small>
            {option.from && `(${option.from.name}) `}
            {who.length > 0 && `→ ${who.join(', ')} `}
            {choices.length > 1 && (plan.choice || !option.narrative) && `(${castChoiceName(plan.choice ?? choices[0]!)}) `}· {trouble ?? (asks ? t('kime?') : price)}
          </small>
        </span>
        {!trouble && !settled && !(asks && !changing) && (
          <button type="button" className="link" aria-expanded={changing} onClick={() => setChanging(!changing)}>
            {changing ? t('Tamam') : t('Değiştir')}
          </button>
        )}
        <RemoveCast name={spell.name} onRemove={onRemove} />
      </div>
    </>
  );
}
