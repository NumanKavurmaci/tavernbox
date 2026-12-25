import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon.tsx';
import { copyText } from '../copyText.ts';
import { t } from '../i18n.ts';
import { inviteLink } from '../route.ts';
import { inviteBase } from '../serverUrl.ts';
import { accountApi } from './api.ts';

/** Where the table's own box, which opens the way in from outside, is found on the host's computer. */
const HOST_BOX = 'http://localhost:8786';
const atHost = (): boolean => ['localhost', '127.0.0.1'].includes(window.location.hostname);

/** How friends get in while the table cannot be reached from outside: where the link is opened, step by step. */
export function InviteHelp() {
  return (
    <>
      <p>
        <strong>{t('Masanın davet linki henüz açık değil.')}</strong>
      </p>
      <ol className="invite-steps">
        <li>{t('Oyunu açan bilgisayarda Tavernbox penceresine geç.')}</li>
        <li>{t('“Davet et” düğmesine bas ve linkin hazır olmasını bekle. Bu birkaç dakika sürebilir.')}</li>
        <li>{t('Buraya dönüp yeniden bak: link burada da görünür.')}</li>
      </ol>
      {atHost() && (
        <p>
          <a href={HOST_BOX} target="_blank" rel="noreferrer">
            {t('Tavernbox penceresini aç')}
          </a>
        </p>
      )}
    </>
  );
}

/** A link in full with the button that copies it. */
export function InviteLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 3000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <div className="invite-link">
      <input ref={box} readOnly value={link} aria-label={t('Davet linki')} onFocus={(event) => event.target.select()} />
      <button
        type="button"
        className="small"
        // A browser that does not let the page copy leaves it chosen, to be copied by hand.
        onClick={() => void copyText(link).then((done) => (done ? setCopied(true) : box.current?.select()))}
      >
        {copied ? t('Kopyalandı') : t('Kopyala')}
      </button>
    </div>
  );
}

/**
 * The table's invitation from inside the game: it asks the server where the table is reached from right now, and
 * shows the link to copy or, while there is none, where it is opened.
 */
export function InviteButton({ serverUrl, token, partyId }: { serverUrl: string; token: string; partyId: string }) {
  const [state, setState] = useState<{ link: string } | 'asking' | 'closed' | 'failed'>('asking');
  const dialog = useRef<HTMLDialogElement>(null);
  const ask = async () => {
    setState('asking');
    try {
      const home = await accountApi(serverUrl, token).home();
      const party = home.parties.find(({ id }) => id === partyId);
      const base = inviteBase(home.publicUrl);
      setState(party && base ? { link: inviteLink(base, party.slug, home.open ? null : party.signupCode) } : 'closed');
    } catch {
      setState('failed');
    }
  };
  return (
    <>
      <button
        type="button"
        className="ghost player-name"
        title={t('Davet linki')}
        onClick={() => {
          dialog.current?.showModal();
          void ask();
        }}
      >
        <Icon name="adventurer" />
        <span>{t('Davet et')}</span>
      </button>
      <dialog ref={dialog} className="table-settings invite panel" aria-label={t('Davet et')}>
        <div className="table-settings-form">
          <h2>{t('Arkadaşlarını çağır')}</h2>
          <div role="status">
            {state === 'asking' && <p>{t('Bakılıyor…')}</p>}
            {state === 'failed' && <p>{t('Link alınamadı')}</p>}
            {state === 'closed' && <InviteHelp />}
            {typeof state === 'object' && (
              <>
                <p>{t('Bu linki arkadaşlarına gönder. Açan kişi kaydolup bu masaya oturur.')}</p>
                <InviteLink link={state.link} />
              </>
            )}
          </div>
          <div className="table-settings-foot">
            {(state === 'closed' || state === 'failed') && (
              <button type="button" className="ghost" onClick={() => void ask()}>
                {t('Yeniden bak')}
              </button>
            )}
            <button type="button" className="ghost" onClick={() => dialog.current?.close()}>
              {t('Kapat')}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
