import type { ReactNode } from 'react';
import { t, tx } from '../i18n.ts';
import { termName } from '../labels.ts';
import type { Beat, Mark } from './replay.ts';

const HOW = {
  walk: () => t('yürüyor'),
  teleport: () => t('ışınlanıyor'),
  push: () => t('itiliyor'),
  pull: () => t('çekiliyor'),
  fall: () => t('düşüyor'),
  mount: () => t('bineğine biniyor'),
  dismount: () => t('bineğinden iniyor'),
  thrown: () => t('bineğinden düşüyor'),
  swallowed: () => t('yutuluyor'),
  disgorged: () => t('dışarı çıkıyor'),
} as const;

function resultOf({ kind, amount, critical }: Mark, damage: string | undefined): ReactNode {
  if (kind === 'miss') return <b className="caption-miss">{t('Iska')}</b>;
  if (kind === 'damage')
    return (
      <b className="caption-damage">
        {critical && 'Critical Hit! '}−{amount} HP{damage && <small> {termName(damage)}</small>}
      </b>
    );
  return <b className="caption-heal">{kind === 'heal' ? t('+{amount} Sağlık Puanı', { amount }) : t('+{amount} Geçici Sağlık Puanı', { amount })}</b>;
}

/** Names more than these would run off the map. */
const MOST = 3;

/** Who does what to whom right now and how it goes, in a line over the map. The log says the same, so a screen reader skips it. */
export function Caption({ beat }: { beat: Beat }) {
  const { walk, strike, cast, burst, marks, act, cries, came, left, combat } = beat;
  const nameOf = (id: string) => combat.combatants.find((one) => one.id === id);
  const who = (id: string) => {
    const one = nameOf(id);
    return one && <strong className={one.side === 'party' ? 'word-friend' : 'word-foe'}>{one.name}</strong>;
  };
  /** Several of one kind are a number and a name: "5 Animated Object". */
  const crowd = (ids: readonly string[]): ReactNode => {
    const kinds = new Set(ids.map((id) => nameOf(id)?.name.replace(/ \d+$/, '')));
    const [first] = ids;
    const [kind] = kinds;
    if (ids.length > 1 && first && kind && kinds.size === 1) return <strong className={nameOf(first)?.side === 'party' ? 'word-friend' : 'word-foe'}>{`${ids.length} ${kind}`}</strong>;
    return ids.map((id, index) => <span key={id}>{index > 0 && ', '}{who(id)}</span>);
  };
  const damage = (burst ?? strike ?? cast)?.damage;
  const doer = act?.by ?? strike?.from;
  const targets = strike ? [strike.to] : [...new Set([...marks.map(({ id }) => id), ...(cast?.to ?? [])])];
  const shown = targets.slice(0, MOST);

  let line: ReactNode;
  if (walk) line = <>{who(walk.id)} {HOW[walk.how]()}</>;
  else if (came?.ids.some(nameOf)) line = tx('{who} yanına {creatures} çağırıyor', { who: who(came.by), creatures: crowd(came.ids) });
  else if (left && marks.length === 0) line = <>{crowd(left)} {t('kayboluyor')}</>;
  else if (!act && !strike && marks.length === 0 && cries?.[0]) line = <>{who(cries[0].by)} “{cries[0].text}”</>;
  else if (!act && !strike && marks.length === 0) line = tx('Sıra: {name}', { name: who(combat.currentId) });
  else
    line = (
      <>
        {doer && (
          <span>
            {who(doer)}
            {act && <span lang="en"> {act.what}</span>}
          </span>
        )}
        {doer && shown.length > 0 && !(shown.length === 1 && shown[0] === doer) && <span className="caption-arrow">→</span>}
        {shown.map((id) => (
          <span key={id}>
            {!(shown.length === 1 && id === doer) && who(id)}{' '}
            {marks.filter((mark) => mark.id === id).map((mark) => (
              <span key={mark.kind}>{resultOf(mark, damage)} </span>
            ))}
          </span>
        ))}
        {targets.length > MOST && <span>{t('ve {count} yaratık daha', { count: targets.length - MOST })}</span>}
      </>
    );
  return (
    <div className="bt-caption" aria-hidden="true">
      <p key={beat.key}>{line}</p>
    </div>
  );
}
