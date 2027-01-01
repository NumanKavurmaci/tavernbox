import {
  DEFAULT_TABLE_SETTINGS,
  InviteSchema,
  MAX_PARTY_NAME_LENGTH,
  type AccountHome,
  type AdventureSummary,
  type CharacterOfLeaver,
  type CharacterSummary,
  type HeroSummary,
  type Invite,
  type PartySummary,
  type TableSettings,
} from '@dnd/shared';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AppearanceDialog, CalmDialog, SettingsTabs, type SettingsTab } from '../components/Appearance.tsx';
import { SoundDialog } from '../components/SoundSettings.tsx';
import { classIcon, Icon } from '../components/Icon.tsx';
import { TableSettingsDialog } from '../components/TableSettings.tsx';
import { copyText } from '../copyText.ts';
import { fromServer, locale, t, tx } from '../i18n.ts';
import { InviteHelp } from './InviteButton.tsx';
import { inviteLink, readInviteLink } from '../route.ts';
import { inviteBase } from '../serverUrl.ts';
import { accountApi, ApiError, wentWrong } from './api.ts';
import { SiteHeader } from './SiteHeader.tsx';
import type { StoredSession } from './session.ts';
import './account.css';

const DAY = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
const DAY_AND_TIME = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const day = (iso: string) => DAY.format(new Date(iso));

/** What a player finds after signing in: parties to go on with, characters and past adventures. */
export function Lobby(props: {
  serverUrl: string;
  session: StoredSession;
  notice: string | null;
  /** Goes to a table; the code is for one the player is not a member of yet. */
  onPlay: (slug: string, signupCode?: string) => void;
  onSignOut: (reason?: string) => void;
}) {
  const { serverUrl, session, notice, onPlay, onSignOut } = props;
  const api = useMemo(() => accountApi(serverUrl, session.token), [serverUrl, session]);
  const [home, setHome] = useState<AccountHome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [settling, setSettling] = useState<SettingsTab | null>(null);
  /** The name of the party about to be founded, while its settings are open. */
  const [founding, setFounding] = useState<string | null>(null);

  const settingsTabs = settling ? { tabs: <SettingsTabs open={settling} onOpen={setSettling} /> } : {};

  const report = useCallback(
    (problem: unknown) => {
      if (problem instanceof ApiError && problem.code === 'auth') onSignOut(problem.message);
      else setError(wentWrong(problem));
    },
    [onSignOut],
  );
  const load = useCallback(() => {
    setError(null);
    return api.home().then(setHome, report);
  }, [api, report]);
  useEffect(() => void load(), [load]);

  /** Runs one request at a time and shows what went wrong. */
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (problem) {
      report(problem);
    }
    setBusy(false);
  };
  const signOut = () => void api.logout().catch(() => {}).then(() => onSignOut());

  return (
    <div className="lobby">
      <SiteHeader>
        <div className="lobby-user">
          <Icon name="adventurer" />
          <span>{session.username}</span>
          <button type="button" className="ghost small" onClick={() => setSettling('look')}>
            {t('Ayarlar')}
          </button>
          <button type="button" className="ghost small" onClick={signOut}>
            {t('Çıkış yap')}
          </button>
        </div>
      </SiteHeader>
      {settling === 'look' && <AppearanceDialog {...settingsTabs} onClose={() => setSettling(null)} />}
      {settling === 'sound' && <SoundDialog {...settingsTabs} onClose={() => setSettling(null)} />}
      {settling === 'calm' && <CalmDialog {...settingsTabs} onClose={() => setSettling(null)} />}
      {notice && <p className="notice">{notice}</p>}
      {error && (
        <p className="notice notice-warn lobby-error" role="alert">
          <span>{error}</span>
          {!home && (
            <button type="button" className="ghost small" onClick={() => void load()}>
              {t('Yeniden dene')}
            </button>
          )}
        </p>
      )}
      {!home && !error && <p className="hint">{t('Yükleniyor…')}</p>}
      {home && (
        <main className="lobby-body">
          <section aria-labelledby="lobby-parties">
            <h2 id="lobby-parties">{t('Partilerim')}</h2>
            {home.parties.length === 0 && (
              <p className="hint">{t('Henüz bir partide değilsin. İlk partini kur ya da arkadaşının davet linkiyle onunkine katıl.')}</p>
            )}
            <div className="lobby-cards">
              {home.parties.map((party) => (
                <PartyCard
                  key={party.id}
                  party={party}
                  base={inviteBase(home.publicUrl)}
                  open={home.open}
                  busy={busy}
                  onPlay={() => onPlay(party.slug)}
                  onInvite={(invite) => run(() => api.setInvite(party.id, invite).then(load))}
                  onDelete={() => run(() => api.deleteParty(party.id).then(load))}
                  username={session.username}
                  onRemove={(username, character) => run(() => api.removeMember(party.id, username, character).then(load))}
                  onReadmit={(username) => run(() => api.readmit(party.id, username).then(load))}
                  onSettings={(settings) => api.saveSettings(party.id, settings).then(load).then(() => null, wentWrong)}
                />
              ))}
            </div>
            {home.openTables.length > 0 && (
              <ul className="lobby-rows" aria-label={t('Katılabileceğin masalar')}>
                {home.openTables.map((table) => (
                  <li key={table.slug} className="panel">
                    <div className="lobby-row-text">
                      <strong>{table.name}</strong>
                      <small>{t('Boş yer var')}</small>
                    </div>
                    <div className="lobby-row-actions">
                      <button type="button" className="ghost small" disabled={busy} onClick={() => onPlay(table.slug)}>
                        {t('Katıl')}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="lobby-forms">
              <OneFieldForm
                label={t('Yeni parti kur')}
                placeholder={t('Partinin adı')}
                action={t('Devam')}
                maxLength={MAX_PARTY_NAME_LENGTH}
                busy={busy}
                onSubmit={setFounding}
              />
              <OneFieldForm
                label={t('Davet linkiyle katıl')}
                placeholder={t('Arkadaşının gönderdiği link')}
                action={t('Katıl')}
                maxLength={500}
                busy={busy}
                onSubmit={(link) => {
                  const invite = readInviteLink(link);
                  if (!invite) return setError(t('Bu bir davet linki değil. Linkin tamamını yapıştır.'));
                  const { url, route } = invite;
                  const here = [window.location.origin, serverUrl, home.publicUrl].includes(url.origin);
                  if (here) onPlay(route.slug!, route.signupCode);
                  else window.location.assign(url);
                }}
              />
            </div>
          </section>

          <section aria-labelledby="lobby-characters">
            <h2 id="lobby-characters">{t('Karakterlerim')}</h2>
            {home.characters.length === 0 ? (
              <p className="hint">{t('Karakterini bir partinin masasında oluşturursun. Partiden çıkardığın karakter burada seni bekler.')}</p>
            ) : (
              <ul className="lobby-rows">
                {home.characters.map((character) => (
                  <CharacterRow
                    key={character.id}
                    character={character}
                    parties={home.parties}
                    busy={busy}
                    onBring={(partyId) => void run(() => api.bringCharacter(partyId, character.id).then(load))}
                    onDelete={() => void run(() => api.deleteCharacter(character.id).then(load))}
                  />
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="lobby-adventures">
            <h2 id="lobby-adventures">{t('Maceralarım')}</h2>
            {home.adventures.length === 0 ? (
              <p className="hint">{t('Oynadığın senaryolar, kahramanları ve tarihleriyle burada birikir.')}</p>
            ) : (
              <ul className="lobby-rows">
                {home.adventures.map((adventure) => (
                  <AdventureRow key={adventure.id} adventure={adventure} />
                ))}
              </ul>
            )}
          </section>
        </main>
      )}
      {founding !== null && (
        <TableSettingsDialog
          title={t('Yeni parti: {name}', { name: founding })}
          view={{ current: { ...DEFAULT_TABLE_SETTINGS, startingLevel: 'scenario' }, pending: null }}
          action={t('Partiyi kur')}
          founding
          onSave={(settings) =>
            api.createParty(founding, settings).then(({ slug }) => {
              onPlay(slug);
              return null;
            }, wentWrong)
          }
          onClose={() => setFounding(null)}
        />
      )}
    </div>
  );
}

function Heroes({ heroes }: { heroes: readonly HeroSummary[] }) {
  return (
    <ul className="lobby-heroes">
      {heroes.map((hero, index) => (
        <li key={index}>
          <Icon name={classIcon(hero.className)} />
          <span>
            {hero.name}{' '}
            <small lang="en">
              {hero.classLine ?? `${hero.className} ${hero.level}`}
            </small>
          </span>
        </li>
      ))}
    </ul>
  );
}

function PartyCard(props: {
  party: PartySummary;
  /** Where invitations point; null while the server cannot be reached from outside. */
  base: string | null;
  /** Whether the link alone is enough, without the table's code. */
  open: boolean;
  busy: boolean;
  onPlay: () => void;
  onInvite: (invite: Invite) => Promise<void>;
  onDelete: () => Promise<void>;
  /** Who is signed in. */
  username: string;
  /** Takes a player out of the party; with the user's own name, leaves it. */
  onRemove: (username: string, character?: CharacterOfLeaver) => Promise<void>;
  /** Lets one who was taken out come back. */
  onReadmit: (username: string) => Promise<void>;
  onSettings: (settings: TableSettings) => Promise<string | null>;
}) {
  const { party, base, open, busy, onPlay, onInvite, onDelete, username, onRemove, onReadmit, onSettings } = props;
  const [copied, setCopied] = useState(false);
  /** The link itself, for a browser that does not let the page copy it. */
  const [shownLink, setShownLink] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [settling, setSettling] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const removed = party.removed ?? [];
  const copy = (link: string) => {
    void copyText(link).then((done) => {
      if (!done) return setShownLink(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  const where = [party.adventure ?? t('Serbest oyun'), party.inCombat ? t('savaşın ortasında') : ''].filter(Boolean).join(' · ');

  return (
    <article className="panel lobby-party">
      <div>
        <h3>{party.name}</h3>
        <p className="hint">{tx('Oyuncular: {join}', { join: party.members.join(', ') })}</p>
        {party.gm && <p className="hint">{t('GM: {name}', { name: party.gm })}</p>}
      </div>
      {party.characters.length > 0 && <Heroes heroes={party.characters} />}
      {party.lastPlayedAt && (
        <p className="lobby-where">
          {where}
          <small>{tx('Son oyun: {format}', { format: DAY_AND_TIME.format(new Date(party.lastPlayedAt)) })}</small>
        </p>
      )}
      {party.lastStory && <blockquote>{party.lastStory}</blockquote>}
      <div className="lobby-party-foot">
        <button type="button" onClick={onPlay}>
          {party.lastPlayedAt ? t('Devam et') : t('Masaya otur')}
        </button>
        <div className="lobby-row-actions">
          {base && (
            <button type="button" className="ghost" onClick={() => copy(inviteLink(base, party.slug, open ? null : party.signupCode))}>
              {copied ? t('Kopyalandı') : t('Davet linkini kopyala')}
            </button>
          )}
          {party.isFounder && !editing && (
            <button type="button" className="ghost" onClick={() => setEditing(true)}>
              {open ? t('Adres') : t('Adres ve kod')}
            </button>
          )}
          <button type="button" className="ghost" onClick={() => setSettling(true)}>
            {t('Ayarlar')}
          </button>
          {party.isFounder && !choosing && (party.members.length > 1 || removed.length > 0) && (
            <button type="button" className="ghost" onClick={() => setChoosing(true)}>
              {t('Oyuncular')}
            </button>
          )}
          {!party.isFounder && !leaving && (
            <button type="button" className="ghost" onClick={() => setLeaving(true)}>
              {t('Partiden ayrıl')}
            </button>
          )}
          {party.isFounder && !deleting && (
            <button type="button" className="ghost" onClick={() => setDeleting(true)}>
              {t('Masayı sil')}
            </button>
          )}
        </div>
      </div>
      {shownLink && (
        <p className="hint">
          <code className="lobby-link">{shownLink}</code>
        </p>
      )}
      {deleting && (
        <Sure
          label={t('Masayı sil')}
          question={t('“{name}” kalıcı olarak silinsin mi?', { name: party.name })}
          hint={t('Hikâyesi ve macera kaydı bütün oyuncular için silinir, geri alınamaz. Karakterler sahiplerinde kalır.')}
          actions={[{ name: t('Evet, sil') }]}
          busy={busy}
          onYes={() => void onDelete().then(() => setDeleting(false))}
          onNo={() => setDeleting(false)}
        />
      )}
      {choosing && <Members party={party} username={username} removed={removed} busy={busy} onRemove={onRemove} onReadmit={onReadmit} onClose={() => setChoosing(false)} />}
      {leaving && (
        <Sure
          label={t('Partiden ayrıl')}
          question={t('“{name}” partisinden ayrılıyor musun?', { name: party.name })}
          hint={leavingHint(party)}
          actions={answers(party, t('Evet, ayrıl'), t('Ayrıl, karakterim gelsin'), t('Ayrıl, karakterim masada kalsın'))}
          busy={busy}
          onYes={(character) => void onRemove(username, character).then(() => setLeaving(false))}
          onNo={() => setLeaving(false)}
        />
      )}
      {settling && (
        <TableSettingsDialog
          title={t('{name}: masa ayarları', { name: party.name })}
          view={party.settings}
          inFight={party.inCombat}
          gmName={party.gm}
          {...(party.mayRule ? { onSave: onSettings } : {})}
          onClose={() => setSettling(false)}
        />
      )}
      {!base && party.isFounder && (
        <details className="lobby-invite-help">
          <summary>{t('Arkadaşlarını nasıl çağırırsın?')}</summary>
          <InviteHelp />
        </details>
      )}
      {editing && (
        <InviteForm
          party={party}
          open={open}
          busy={busy}
          onCancel={() => setEditing(false)}
          onSave={(invite) => void onInvite(invite).then(() => setEditing(false))}
        />
      )}
    </article>
  );
}

/** One way of saying yes; where the table asks each time, with what becomes of the character. */
interface Answer {
  name: string;
  character?: CharacterOfLeaver;
}

/** One answer where the table's rule decides about the character, two where it is asked each time. */
const answers = ({ settings }: PartySummary, yes: string, goes: string, stays: string): Answer[] =>
  settings.current.leavers === 'ask' ? [{ name: goes, character: 'goes' }, { name: stays, character: 'stays' }] : [{ name: yes }];

function leavingHint({ settings, inCombat }: PartySummary): string {
  const back = t('Davet linkiyle yeniden katılabilirsin.');
  const { leavers } = settings.current;
  if (leavers === 'stays') return `${t('Bu masanın kuralı: karakterin masada kalır, başkaları oynayabilir ve geri alamazsın.')} ${back}`;
  if (leavers === 'ask') return `${t('Karakterin seninle gelebilir ya da masada kalabilir. Masada kalanı geri alamazsın.')} ${back}`;
  return `${inCombat ? t('Karakterin seninle gelir, ama parti savaşta: savaş bitince listene döner.') : t('Karakterin seninle gelir.')} ${back}`;
}

function removingHint({ settings, inCombat }: PartySummary): string {
  const out = t('Bağlantısı hemen kapanır ve sen izin verene kadar geri dönemez.');
  const { leavers } = settings.current;
  if (leavers === 'stays') return `${out} ${t('Karakteri masada kalır, isteyen oynar.')}`;
  if (leavers === 'ask') return `${out} ${t('Karakteri onunla gidebilir ya da masada kalabilir.')}`;
  return `${out} ${inCombat ? t('Karakteri savaş bitince onunla gider.') : t('Karakteri onunla gider.')}`;
}

/** Asks once more before something that cannot be taken back with a press. */
function Sure(props: { label: string; question: string; hint: string; actions: readonly Answer[]; busy: boolean; onYes: (character?: CharacterOfLeaver) => void; onNo: () => void }) {
  const { label, question, hint, actions, busy, onYes, onNo } = props;
  return (
    <div className="lobby-delete" role="group" aria-label={label}>
      <p>
        <strong>{question}</strong>
      </p>
      <p className="hint">{hint}</p>
      <div className="lobby-row-actions">
        {actions.map(({ name, character }) => (
          <button key={name} type="button" className="small lobby-delete-yes" disabled={busy} onClick={() => onYes(character)}>
            {name}
          </button>
        ))}
        <button type="button" className="ghost small" autoFocus onClick={onNo}>
          {t('Vazgeç')}
        </button>
      </div>
    </div>
  );
}

/** The players of a party, for its founder: taking one out, and letting one back in. */
function Members(props: {
  party: PartySummary;
  username: string;
  removed: readonly string[];
  busy: boolean;
  onRemove: (username: string, character?: CharacterOfLeaver) => Promise<void>;
  onReadmit: (username: string) => Promise<void>;
  onClose: () => void;
}) {
  const { party, username, removed, busy, onRemove, onReadmit, onClose } = props;
  const [asking, setAsking] = useState<string | null>(null);
  return (
    <div className="lobby-delete" role="group" aria-label={t('Oyuncular')}>
      <ul className="lobby-members">
        {party.members
          .filter((member) => member !== username)
          .map((member) => (
            <li key={member}>
              <span>{member}</span>
              {asking !== member && (
                <button type="button" className="ghost small" disabled={busy} aria-label={t('{name} adlı oyuncuyu çıkar', { name: member })} onClick={() => setAsking(member)}>
                  {t('Masadan çıkar')}
                </button>
              )}
            </li>
          ))}
        {removed.map((member) => (
          <li key={member}>
            <span>
              {member} <small>{t('çıkarıldı')}</small>
            </span>
            <button type="button" className="ghost small" disabled={busy} aria-label={t('{name} yeniden katılabilsin', { name: member })} onClick={() => void onReadmit(member)}>
              {t('Yeniden katılabilsin')}
            </button>
          </li>
        ))}
      </ul>
      {asking !== null && (
        <Sure
          label={t('Masadan çıkar')}
          question={t('{name} masadan çıkarılsın mı?', { name: asking })}
          hint={removingHint(party)}
          actions={answers(party, t('Evet, çıkar'), t('Çıkar, karakteri onunla gitsin'), t('Çıkar, karakteri masada kalsın'))}
          busy={busy}
          onYes={(character) => void onRemove(asking, character).then(() => setAsking(null))}
          onNo={() => setAsking(null)}
        />
      )}
      {asking === null && (
        <div className="lobby-row-actions">
          <button type="button" className="ghost small" onClick={onClose}>
            {t('Kapat')}
          </button>
        </div>
      )}
    </div>
  );
}

function InviteForm(props: { party: PartySummary; open: boolean; busy: boolean; onCancel: () => void; onSave: (invite: Invite) => void }) {
  const { party, open, busy, onCancel, onSave } = props;
  const [slug, setSlug] = useState(party.slug);
  const [signupCode, setSignupCode] = useState(party.signupCode);
  const checked = InviteSchema.safeParse({ slug, signupCode });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (checked.success) onSave(checked.data);
  };
  return (
    <form className="lobby-invite" onSubmit={submit}>
      <label>
        {t('Masanın adresi')}
        <span className="lobby-address">
          <code>/games/</code>
          <input value={slug} maxLength={40} autoCapitalize="none" spellCheck={false} autoComplete="off" onChange={(event) => setSlug(event.target.value)} />
        </span>
      </label>
      {!open && (
        <label>
          {t('Kayıt kodu')}
          <input value={signupCode} maxLength={20} spellCheck={false} autoComplete="off" onChange={(event) => setSignupCode(event.target.value)} />
        </label>
      )}
      <p className={checked.success ? 'hint' : 'hint lobby-invite-problem'} role="status">
        {checked.success ? t('Değiştirirsen eski davet linki çalışmaz. Masadaki oyuncular etkilenmez.') : fromServer(checked.error.issues[0]?.message ?? '')}
      </p>
      <div className="lobby-row-actions">
        <button type="submit" className="small" disabled={busy || !checked.success}>
          {t('Kaydet')}
        </button>
        <button type="button" className="ghost small" onClick={onCancel}>
          {t('Vazgeç')}
        </button>
      </div>
    </form>
  );
}

function OneFieldForm(props: {
  label: string;
  placeholder: string;
  action: string;
  maxLength: number;
  busy: boolean;
  onSubmit: (value: string) => void;
}) {
  const { label, placeholder, action, maxLength, busy, onSubmit } = props;
  const [value, setValue] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (value.trim()) onSubmit(value.trim());
  };
  return (
    <form className="panel lobby-form" onSubmit={submit}>
      <label>
        {label}
        <input value={value} placeholder={placeholder} maxLength={maxLength} autoComplete="off" onChange={(event) => setValue(event.target.value)} />
      </label>
      <button type="submit" className="ghost" disabled={busy || !value.trim()}>
        {action}
      </button>
    </form>
  );
}

function CharacterRow(props: {
  character: CharacterSummary;
  parties: readonly PartySummary[];
  busy: boolean;
  onBring: (partyId: string) => void;
  onDelete: () => void;
}) {
  const { character, parties, busy, onBring, onDelete } = props;
  const [asking, setAsking] = useState(false);
  const open = parties.filter((party) => party.characters.length < 4 && !party.inCombat);
  return (
    <li className="panel">
      <Icon name={classIcon(character.className)} className="lobby-icon" />
      <div className="lobby-row-text">
        <strong>{character.name}</strong>
        <small>
          <span lang="en">
            {character.classLine ?? `${character.className} ${character.level}`}
          </span>
          {character.dead ? t(' · öldü') : ''} · {character.party ? character.party.name || t('ayrıldığın partide, savaş bitince gelir') : t('bir partide değil')}
        </small>
      </div>
      {!character.party && (
        <div className="lobby-row-actions">
          {asking ? (
            <>
              <span className="hint">{t('Kalıcı olarak silinsin mi?')}</span>
              <button type="button" className="small" disabled={busy} onClick={onDelete}>
                {t('Sil')}
              </button>
              <button type="button" className="ghost small" onClick={() => setAsking(false)}>
                {t('Vazgeç')}
              </button>
            </>
          ) : (
            <>
              {open.length > 0 && (
                <select
                  aria-label={t('{character} karakterini bir partiye ekle', { character: character.name })}
                  value=""
                  disabled={busy}
                  onChange={(event) => onBring(event.target.value)}
                >
                  <option value="" disabled>
                    {t('Partiye ekle…')}
                  </option>
                  {open.map((party) => (
                    <option key={party.id} value={party.id}>
                      {party.name}
                    </option>
                  ))}
                </select>
              )}
              <button type="button" className="ghost small" onClick={() => setAsking(true)}>
                {t('Sil')}
              </button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function AdventureRow({ adventure }: { adventure: AdventureSummary }) {
  const started = day(adventure.startedAt);
  const ended = adventure.endedAt ? day(adventure.endedAt) : null;
  return (
    <li className="panel">
      <div className="lobby-row-text">
        <strong>{adventure.title}</strong>
        <small>
          {adventure.partyName} · {ended === null ? t('{started}, sürüyor', { started }) : ended === started ? started : `${started} – ${ended}`}
        </small>
      </div>
      <Heroes heroes={adventure.heroes} />
    </li>
  );
}
