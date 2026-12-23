import { MIN_PASSWORD_LENGTH, type Session, type SignupInfo, type TableDoor } from '@dnd/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { t, tx } from '../i18n.ts';
import { guideHref } from '../guide/route.ts';
import { sceneImage, TABLE_SCENE } from '../scenes.ts';
import { ApiError, login, register, signupInfo, tableDoor } from './api.ts';
import { hasSignedInBefore } from './session.ts';
import './account.css';

type Mode = 'login' | 'register';

export function AuthScreen(props: {
  serverUrl: string;
  /** Set when the address bar chose the server, so the player sees where the password goes. */
  showServer: boolean;
  /** Why the player is here again, such as a session that ended. */
  notice: string | null;
  /** The table the player is on the way to, and the code its invitation carries. */
  slug: string | null;
  signupCode: string;
  onSignedIn: (session: Session) => void;
}) {
  const { serverUrl, showServer, notice, slug, signupCode, onSignedIn } = props;
  /** What the player picked; until then an invitation leads a newcomer to registering. */
  const [picked, setMode] = useState<Mode | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [code, setCode] = useState(signupCode);
  const [door, setDoor] = useState<TableDoor | null>(null);
  const [signup, setSignup] = useState<SignupInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const invited = signupCode !== '' || (door?.open === true && !hasSignedInBefore());
  const mode = picked ?? (invited ? 'register' : 'login');
  const registering = mode === 'register';

  // Asked before anyone types, so that a closed table says so at once.
  useEffect(() => {
    let current = true;
    signupInfo(serverUrl).then(
      (info) => current && setSignup(info),
      (problem: unknown) => current && setError((problem as Error).message),
    );
    return () => {
      current = false;
    };
  }, [serverUrl]);

  useEffect(() => {
    if (!slug) return;
    let current = true;
    tableDoor(serverUrl, slug).then(
      (found) => current && setDoor(found),
      (problem: unknown) => current && setError((problem as Error).message),
    );
    return () => {
      current = false;
    };
  }, [serverUrl, slug]);

  const change = (next: Mode) => {
    setMode(next);
    setError(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const account = { username: username.trim(), password };
      onSignedIn(await (registering ? register(serverUrl, { ...account, ...(slug && (door?.open || code.trim()) ? { game: slug, ...(code.trim() ? { code } : {}) } : {}) }) : login(serverUrl, account)));
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : t('Beklenmeyen bir hata oldu. Yeniden dene.'));
      setBusy(false);
    }
  };

  const picture = sceneImage(TABLE_SCENE);
  // Registering takes an invitation, except on the host's own computer.
  const closed = registering && !slug && signup?.open === false;
  const codeNeeded = slug !== null && door?.open === false && signup?.open === false;
  const ready = username.trim() !== '' && password.length >= (registering ? MIN_PASSWORD_LENGTH : 1) && !closed && (!registering || !codeNeeded || code.trim() !== '');

  return (
    <main className="gate">
      <div className="gate-backdrop" style={picture ? { backgroundImage: `url("${picture}")` } : undefined} aria-hidden="true" />
      <form className="gate-card" onSubmit={(event) => void submit(event)}>
        <h1>Tavernbox</h1>
        {door && (
          <p className="auth-door">
            {signupCode || door.open
              ? tx('{door} masasına davetlisin.', { door: <strong>{door.name}</strong> })
              : tx('{door} masasına giriyorsun.', { door: <strong>{door.name}</strong> })}
          </p>
        )}
        <div className="auth-modes" role="group" aria-label={t('Giriş ya da kayıt')}>
          <button type="button" className="tab" aria-pressed={!registering} onClick={() => change('login')}>
            {t('Giriş yap')}
          </button>
          <button type="button" className="tab" aria-pressed={registering} onClick={() => change('register')}>
            {t('Kayıt ol')}
          </button>
        </div>
        {notice && !error && <p className="notice">{notice}</p>}
        {closed && (
          <p className="notice notice-warn">
            {t('Kayıt olmak için bir masanın davet linki gerekir. Linki ev sahibinden iste.')}
          </p>
        )}
        <div className="auth-field">
          <label htmlFor="username">{t('Kullanıcı adı')}</label>
          <input
            id="username"
            value={username}
            maxLength={24}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            onChange={(event) => setUsername(event.target.value)}
          />
          {registering && <p className="hint">{t('Masada bu adla görünürsün.')}</p>}
        </div>
        <div className="auth-field">
          <label htmlFor="password">{t('Şifre')}</label>
          <div className="auth-password">
            <input
              id="password"
              type={visible ? 'text' : 'password'}
              value={password}
              maxLength={200}
              {...(registering ? { minLength: MIN_PASSWORD_LENGTH } : {})}
              autoComplete={registering ? 'new-password' : 'current-password'}
              onChange={(event) => setPassword(event.target.value)}
            />
            <button type="button" className="ghost" aria-pressed={visible} aria-label={t('Şifreyi göster')} onClick={() => setVisible((on) => !on)}>
              {visible ? t('Gizle') : t('Göster')}
            </button>
          </div>
          {registering && <p className="hint">{tx('En az {MIN_PASSWORD_LENGTH} karakter.', { MIN_PASSWORD_LENGTH })}</p>}
        </div>
        {registering && door?.open === false && !signupCode && (
          <div className="auth-field">
            <label htmlFor="signup-code">{t('Kayıt kodu')}</label>
            <input id="signup-code" value={code} maxLength={100} autoComplete="off" onChange={(event) => setCode(event.target.value)} />
            <p className="hint">{t('Bu masanın kodunu ev sahibinden iste.')}</p>
          </div>
        )}
        {error && (
          <p className="notice notice-warn" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy || !ready}>
          {busy ? t('Bekle…') : registering ? t('Kayıt ol') : t('Giriş yap')}
        </button>
        {!registering && <p className="hint">{t('Şifreni unuttuysan ev sahibi sana yenisini verebilir.')}</p>}
        {showServer && (
          <p className="hint">{tx('Bağlandığın sunucu: {serverUrl}', { serverUrl: <code>{serverUrl}</code> })}</p>
        )}
      </form>
      <p className="gate-credits">
        <a href={guideHref()}>{t('Rehber: oyunda neler var?')}</a> · {tx('İkonlar: {a} (CC BY 3.0)', { a: <a href="https://game-icons.net" target="_blank" rel="noreferrer">game-icons.net</a> })}
      </p>
    </main>
  );
}
