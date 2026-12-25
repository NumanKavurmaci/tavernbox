import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon.tsx';
import { copyText } from '../copyText.ts';
import { t } from '../i18n.ts';
import { inviteLink } from '../route.ts';
import { inviteBase } from '../serverUrl.ts';
import { accountApi } from './api.ts';

/**
 * The table's invitation link from inside the game: one press asks the server where the table is reached from
 * right now and puts the link on the clipboard, so nobody leaves the table to find it.
 */
export function InviteButton({ serverUrl, token, partyId }: { serverUrl: string; token: string; partyId: string }) {
  const [told, setTold] = useState<'copied' | 'closed' | 'failed' | null>(null);
  useEffect(() => {
    if (!told) return;
    const timer = window.setTimeout(() => setTold(null), 4000);
    return () => window.clearTimeout(timer);
  }, [told]);
  const copy = async () => {
    try {
      const home = await accountApi(serverUrl, token).home();
      const party = home.parties.find(({ id }) => id === partyId);
      const base = inviteBase(home.publicUrl);
      if (!party || !base) return setTold('closed');
      setTold((await copyText(inviteLink(base, party.slug, home.open ? null : party.signupCode))) ? 'copied' : 'failed');
    } catch {
      setTold('failed');
    }
  };
  const label =
    told === 'copied'
      ? t('Kopyalandı')
      : told === 'closed'
        ? t('Link kapalı: kurulum kutusunda “Davet et”e bas')
        : told === 'failed'
          ? t('Link alınamadı')
          : t('Davet linki');
  return (
    <button type="button" className="ghost player-name" onClick={() => void copy()} title={t('Davet linkini kopyala')} aria-live="polite">
      <Icon name="adventurer" />
      <span>{label}</span>
    </button>
  );
}
