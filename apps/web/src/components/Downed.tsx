import type { CombatView } from '@dnd/shared';
import { t } from '../i18n.ts';
import type { PartyMember } from '../model.ts';

function Count({ name, count, good }: { name: string; count: number; good: boolean }) {
  return (
    <span className={`downed-count ${good ? 'downed-good' : 'downed-bad'}`} role="img" aria-label={t('{name}: 3 üzerinden {count}', { name, count })}>
      {name}
      {[1, 2, 3].map((one) => (
        <span key={one} className="downed-box" aria-hidden="true">
          {one <= count ? (good ? '✓' : '✕') : ''}
        </span>
      ))}
    </span>
  );
}

/** For a player whose character lies at 0 Hit Points: what happens next, and how the Death Saving Throws stand. */
export function Downed({ combat, member }: { combat: CombatView; member: PartyMember | null }) {
  const fallen = combat.combatants.find((one) => one.kind === 'character' && one.ref === member?.id);
  if (!member?.isMe || !fallen?.deathSaves || fallen.hp !== 0 || fallen.health === 'dead') return null;
  const { successes, failures } = fallen.deathSaves;
  if (fallen.stable) {
    return (
      <section className="downed" role="status">
        <p>{t('Yerdesin ama durumun stabil: artık Ölüm Kurtarma Atışı yapmazsın. İyileştirilirsen ayağa kalkarsın.')}</p>
      </section>
    );
  }
  return (
    <section className="downed" role="status">
      <p>
        <strong>{t('Yere düştün.')}</strong>{' '}
        {combat.currentId === fallen.id ? t('Sıra sende: Ölüm Kurtarma Atışı yapıyorsun.') : t('Sıran gelince Ölüm Kurtarma Atışı yapacaksın.')}{' '}
        {t('3 başarı seni hayatta tutar, 3 başarısızlık öldürür. Biri seni iyileştirirse ayağa kalkarsın.')}
      </p>
      <Count name={t('Başarı')} count={Math.min(3, successes)} good />
      <Count name={t('Başarısızlık')} count={Math.min(3, failures)} good={false} />
    </section>
  );
}
