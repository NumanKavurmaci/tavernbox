import { useEffect, useEffectEvent, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { t } from '../i18n.ts';
import { accountApi, ApiError, tableDoor } from './api.ts';
import type { StoredSession } from './session.ts';
import './account.css';

/**
 * The way from a table's address to a seat: finds the party behind /games/<slug>
 * and, for a player who is not in it yet, joins: at an open table at once, at another with the invitation's code or by asking for it.
 */
export function TableGate(props: {
  serverUrl: string;
  session: StoredSession;
  slug: string;
  signupCode: string;
  onSeated: () => void;
  onSignOut: (reason?: string) => void;
  onLeave: () => void;
  children: (partyId: string) => ReactNode;
}) {
  const { serverUrl, session, slug, signupCode, onSeated, onSignOut, onLeave, children } = props;
  const api = useMemo(() => accountApi(serverUrl, session.token), [serverUrl, session]);
  const [partyId, setPartyId] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const fail = (problem: unknown) => {
    if (problem instanceof ApiError && problem.code === 'auth') return onSignOut(problem.message);
    setError(problem instanceof ApiError ? problem.message : t('Beklenmeyen bir hata oldu. Yeniden dene.'));
    setAsking(problem instanceof ApiError && problem.code === 'wrong-code');
  };

  const enter = useEffectEvent(async (current: () => boolean) => {
    if (partyId) return;
    const mine = (await api.home()).parties.find((party) => party.slug === slug);
    if (!current()) return;
    if (!mine && !signupCode && !(await tableDoor(serverUrl, slug)).open) return current() && setAsking(true);
    if (!current()) return;
    const found = mine?.id ?? (await api.joinParty(slug, signupCode || undefined)).partyId;
    if (!current()) return;
    setPartyId(found);
    onSeated();
  });
  const failed = useEffectEvent(fail);
  useEffect(() => {
    let current = true;
    enter(() => current).catch((problem: unknown) => current && failed(problem));
    return () => {
      current = false;
    };
    // A new address gives this component a new key.
  }, [api]);

  if (partyId) return children(partyId);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    api
      .joinParty(slug, code)
      .then((joined) => {
        setPartyId(joined.partyId);
        onSeated();
      }, fail)
      .finally(() => setBusy(false));
  };
  return (
    <main className="gate">
      <form className="gate-card" onSubmit={submit}>
        <h1>{slug}</h1>
        {!asking && !error && <p className="hint">{t('Masaya geçiliyor…')}</p>}
        {error && (
          <p className="notice notice-warn" role="alert">
            {error}
          </p>
        )}
        {asking && (
          <div className="auth-field">
            <label htmlFor="table-code">{t('Kayıt kodu')}</label>
            <input id="table-code" value={code} maxLength={100} autoComplete="off" autoFocus onChange={(event) => setCode(event.target.value)} />
            <p className="hint">{t('Bu masada henüz yerin yok. Kodunu ev sahibinden iste.')}</p>
          </div>
        )}
        {asking && (
          <button type="submit" disabled={busy || !code.trim()}>
            {busy ? t('Bekle…') : t('Masaya katıl')}
          </button>
        )}
        {(asking || error) && (
          <button type="button" className="ghost" onClick={onLeave}>
            {t('Partilerime dön')}
          </button>
        )}
      </form>
    </main>
  );
}
