import { GM_NOTE_LENGTH, GM_NOTES_MOST, GM_SEARCH_KINDS, type GmNote, type GmSearchKind } from '@dnd/shared';
import { useEffect, useState } from 'react';
import { locale, t } from '../i18n.ts';
import type { GmDesk as Desk, GmFound } from '../model.ts';

const NOTE_KINDS: Readonly<Record<GmNote['kind'], string>> = {
  note: t('Not'),
  person: t('Kişi'),
  place: t('Yer'),
};

const NEW_NOTE: Readonly<Record<GmNote['kind'], string>> = {
  note: t('Yeni not'),
  person: t('Yeni kişi'),
  place: t('Yeni yer'),
};

const NOTE_HINTS: Readonly<Record<GmNote['kind'], string>> = {
  note: t('Aklında tutmak istediğin her şey: plan, ipucu, sonra olacaklar.'),
  person: t('Kim, nasıl konuşur, ne ister, ne bilir, partiye nasıl bakar?'),
  place: t('Nasıl bir yer, kim var, parti burada ne bıraktı?'),
};

/**
 * The Game Master's own notebook: thoughts, the people the party met and the places it has been. Nobody else is
 * shown it. A note is kept when the GM leaves its field, so that typing does not send the list with every letter.
 */
export function Notes({ gm }: { gm: Desk }) {
  const [notes, setNotes] = useState<GmNote[]>([...gm.notes]);
  const [show, setShow] = useState<GmNote['kind'] | 'all' | 'later'>('all');
  const [open, setOpen] = useState<number | null>(null);
  // Another screen of the GM's, or the first word from the server.
  useEffect(() => setNotes([...gm.notes]), [gm.notes]);

  const keep = (next: GmNote[]) => {
    setNotes(next);
    gm.keepNotes(next);
  };
  const change = (id: number, with_: Partial<GmNote>) => setNotes(notes.map((note) => (note.id === id ? { ...note, ...with_ } : note)));
  const add = (kind: GmNote['kind']) => {
    const id = Math.max(0, ...notes.map((note) => note.id)) + 1;
    keep([{ id, kind, title: '', text: '' }, ...notes]);
    setShow(kind === show || show === 'all' ? show : kind);
    setOpen(id);
  };
  const shown = notes.filter((note) => show === 'all' || (show === 'later' ? note.later : note.kind === show));
  const filters: Array<[typeof show, string]> = [['all', t('Hepsi')], ['note', t('Notlar')], ['person', t('Kişiler')], ['place', t('Yerler')], ['later', t('Sonra dönülecek')]];

  return (
    <>
      <div className="gm-buttons">
        {(Object.keys(NEW_NOTE) as Array<GmNote['kind']>).map((kind) => (
          <button key={kind} type="button" className="ghost small" disabled={notes.length >= GM_NOTES_MOST} onClick={() => add(kind)}>
            {NEW_NOTE[kind]}
          </button>
        ))}
      </div>
      <div className="gm-buttons" role="group" aria-label={t('Hangi notlar')}>
        {filters.map(([id, label]) => (
          <button key={id} type="button" className={`ghost small${show === id ? ' armed' : ''}`} aria-pressed={show === id} onClick={() => setShow(id)}>
            {label}
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="hint">{t('Burada henüz not yok. Notlarını yalnız sen görürsün; koltuğu devredersen yeni GM’e kalır.')}</p>}
      {shown.map((note) => (
        <details key={note.id} className="gm-item gm-own-note" open={open === note.id} onToggle={(event) => setOpen(event.currentTarget.open ? note.id : open === note.id ? null : open)}>
          <summary>
            <span className="gm-note-kind">{NOTE_KINDS[note.kind]}</span> <strong>{note.title || t('(adsız)')}</strong>
            {note.later ? ` · ${t('sonra dön')}` : ''}
          </summary>
          <label className="gm-field">
            <span>{note.kind === 'note' ? t('Başlık') : t('Adı')}</span>
            <input value={note.title} maxLength={80} onChange={(event) => change(note.id, { title: event.target.value })} onBlur={() => gm.keepNotes(notes)} />
          </label>
          <label className="gm-field">
            <span>{NOTE_HINTS[note.kind]}</span>
            <textarea rows={5} value={note.text} maxLength={GM_NOTE_LENGTH} onChange={(event) => change(note.id, { text: event.target.value })} onBlur={() => gm.keepNotes(notes)} />
          </label>
          <div className="gm-form-foot">
            <label className="gm-check">
              <input type="checkbox" checked={note.later === true} onChange={(event) => keep(notes.map((other) => (other.id === note.id ? { ...other, later: event.target.checked } : other)))} />
              <span>{t('Sonra dön')}</span>
            </label>
            <button type="button" className="ghost small" onClick={() => keep(notes.filter((other) => other.id !== note.id))}>
              {t('Notu sil')}
            </button>
          </div>
        </details>
      ))}
    </>
  );
}

const SEARCH_KINDS: Readonly<Record<GmSearchKind, string>> = {
  all: t('Hepsi'),
  story: t('Anlatım'),
  players: t('Oyuncuların yaptıkları'),
  dice: t('Zarlar'),
  fight: t('Savaş'),
  characters: t('Eşya, dinlenme, seviye'),
};

/** Everything that has happened at the table, to look through: who said what, what was rolled, what was found. */
export function History({ gm, onNote }: { gm: Desk; onNote: (text: string) => void }) {
  const [text, setText] = useState('');
  const [kind, setKind] = useState<GmSearchKind>('all');
  const [found, setFound] = useState<GmFound | null>(null);
  const { search } = gm;
  useEffect(() => {
    let stale = false;
    // A moment after the last letter, so that a word is not looked up letter by letter.
    const timer = setTimeout(() => void search(text.trim(), kind).then((answer) => (stale ? undefined : setFound(answer))), 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [text, kind, search]);
  const when = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <>
      <label className="gm-field">
        <span>{t('Geçmişte ara')}</span>
        <input type="search" value={text} maxLength={80} placeholder={t('Bir ad, bir yer, bir söz')} onChange={(event) => setText(event.target.value)} />
      </label>
      <div className="gm-buttons" role="group" aria-label={t('Neye bakılsın')}>
        {GM_SEARCH_KINDS.map((id) => (
          <button key={id} type="button" className={`ghost small${kind === id ? ' armed' : ''}`} aria-pressed={kind === id} onClick={() => setKind(id)}>
            {SEARCH_KINDS[id]}
          </button>
        ))}
      </div>
      {found && found.lines.length === 0 && <p className="hint">{t('Bir şey bulunamadı.')}</p>}
      <ul className="gm-found">
        {(found?.lines ?? []).map((line) => (
          <li key={line.seq} className={`gm-found-${line.kind}`}>
            <span className="hint">
              {when.format(new Date(line.at))} · {SEARCH_KINDS[line.kind]}
            </span>
            <p>{line.text}</p>
            <button type="button" className="ghost small" onClick={() => onNote(line.text)}>
              {t('Nota al')}
            </button>
          </li>
        ))}
      </ul>
      {found?.more && (
        <button
          type="button"
          className="ghost small"
          onClick={() => void gm.search(text.trim(), kind, found.lines.at(-1)!.seq).then((older) => setFound({ lines: [...found.lines, ...older.lines], more: older.more }))}
        >
          {t('Daha eskileri göster')}
        </button>
      )}
    </>
  );
}
