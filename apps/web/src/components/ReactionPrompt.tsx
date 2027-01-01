import { t } from '../i18n.ts';
import { rollReason, rollSubject } from '../labels.ts';
import type { ReactionAsked, RollRequest } from '../model.ts';
import { automaticLook } from './Automatics.tsx';
import { Icon } from './Icon.tsx';
import { RuleText } from './RuleText.tsx';

/** What is used without a Reaction: it only takes a use of the feature. */
const FREE: ReadonlySet<string> = new Set(['autoTacticalMind', 'autoIndomitable', 'autoDarkOnesLuck', 'fanatical-focus', 'disciplined-survivor', 'guarded-mind', 'lucky', 'peerless-skill', 'stroke-of-luck', 'searing-vengeance']);

/** What just happens, told to the player `me` is played by, or with null to a Game Master, who plays more than one creature. */
export function momentText({ id, when, by = '', target, amount }: ReactionAsked, me: string | null): string {
  const mine = target === me;
  // What the character held back with the Ready action.
  if (id === 'ready') return when === 'attack' ? t('Beklediğin an: {by} saldırdı.', { by }) : when === 'spell' ? t('Beklediğin an: {by} büyü yaptı.', { by }) : t('Beklediğin an: {by} menziline girdi.', { by });
  const other = target ?? '';
  switch (when) {
    case 'attack':
      return mine ? t('{by} sana saldırıyor.', { by }) : t('{by} saldırıyor. Hedefi: {target}.', { by, target: other });
    case 'hit':
      if (target === undefined) return me === null ? t('{by} başkasına vurdu ya da geri çekiliyor.', { by }) : t('{by} yanında başkasına vurdu ya da geri çekiliyor.', { by });
      return mine ? t('{by} sana isabet ettirmek üzere.', { by }) : t('{by} isabet ettirmek üzere. Hedefi: {target}.', { by, target: other });
    case 'miss':
      if (by === me) return t('Saldırın ıskalamak üzere. Hedefin: {target}.', { target: other });
      return mine ? t('{by} seni ıskaladı.', { by }) : t('{by} ıskalamak üzere. Hedefi: {target}.', { by, target: other });
    case 'damage':
      return mine ? t('{amount} hasar almak üzeresin.', { amount: amount ?? 0 }) : t('{target} {amount} hasar almak üzere.', { target: other, amount: amount ?? 0 });
    case 'hurt':
      if (me === null) return t('{by}, {target} adlı yaratığa {amount} hasar verdi.', { by, target: other, amount: amount ?? 0 });
      return by && amount !== undefined ? t('{by} sana {amount} hasar verdi.', { by, amount }) : t('Hasar aldın.');
    case 'leave':
      return me === null ? t('{by} uzaklaşıyor.', { by }) : t('{by} yanından uzaklaşıyor.', { by });
    case 'near':
      return me === null ? t('{by} yakına geldi.', { by }) : t('{by} silahının menziline girdi.', { by });
    case 'spell':
      return t('{by} bir büyü yapıyor.', { by });
    case 'fall':
      return mine ? t('{amount} ft düşüyorsun.', { amount: amount ?? 0 }) : t('{target} {amount} ft düşüyor.', { target: other, amount: amount ?? 0 });
    case 'failed':
      return mine ? t('Zarın yetmedi.') : t('Zarı yetmedi: {target}.', { target: other });
    case 'struck':
      return t('Saldırın isabet etti. Hedefin: {target}.', { target: other });
    case 'ended':
      return t('{by} turunu yanında bitirdi.', { by });
    case 'dying':
      return mine ? t('Ölüm Kurtarma Atışı yapmak üzeresin.') : t('{target} Ölüm Kurtarma Atışı yapmak üzere.', { target: other });
  }
}

/** Which roll fell short, by how much, and against what: nobody spends a use on a roll they cannot see. */
export function failedText({ test }: ReactionAsked): string {
  if (!test) return '';
  const { total, dc, ...roll } = test;
  const subject = [rollSubject({ ...roll, mode: 'normal' }), rollReason(roll)].filter(Boolean).join(' · ');
  return dc === undefined ? t('{subject}: toplam {total}', { subject, total }) : t('{subject}: toplam {total}, Zorluk Derecesi {dc}', { subject, total, dc });
}

/** What saying yes spends. */
function price({ id, when, by, slot, left }: ReactionAsked, me: string): string {
  const reaction = !FREE.has(id) && when !== 'struck' && !(id === 'guided-strike' && by === me);
  return [reaction ? t('Reaksiyonunu harcar') : '', slot !== undefined && id !== 'ready' ? t('{slot}. seviye bir Büyü Hanesi harcar', { slot }) : '', left !== undefined ? t('kalan hakkın: {left}', { left }) : ''].filter(Boolean).join(' · ');
}

/** The question before a Reaction or a feature is used for the player's character. */
export function ReactionQuestion({ request, reaction, foe, closed, onAnswer }: { request: RollRequest; reaction: ReactionAsked; /** An enemy's, asked of the Game Master who plays it. */ foe: boolean; closed: boolean; onAnswer: (accept: boolean) => void }) {
  const { name: known, icon, text } = reaction.id === 'ready' ? { name: '', icon: 'hourglass' as const, text: undefined } : automaticLook(reaction.id);
  const name = reaction.name ?? known;
  const failed = failedText(reaction);
  const cost = price(reaction, request.characterName);
  return (
    <>
      <span className="dice-who">{request.characterName}</span>
      <span className="dice-subject">{momentText(reaction, foe ? null : request.characterName)}</span>
      {failed && <span className="dice-reason">{failed}</span>}
      <div className="reaction-asked">
        <Icon name={icon} />
        <span>
          <strong lang="en">{name}</strong>
          {text && !foe && <small><RuleText plain text={text} /></small>}
          {cost && <small className="reaction-cost">{cost}</small>}
          {reaction.caught && <small className="area-danger">⚠ {t('Dostların da içinde: {names}', { names: reaction.caught.join(', ') })}</small>}
        </span>
      </div>
      <div className="roll-answers">
        <button type="button" disabled={closed} onClick={() => onAnswer(true)} autoFocus>
          {t('Kullan')}
        </button>
        <button type="button" className="ghost" disabled={closed} onClick={() => onAnswer(false)}>
          {t('Şimdi kullanma')}
        </button>
      </div>
    </>
  );
}
