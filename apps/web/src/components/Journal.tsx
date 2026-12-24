import type { ScenarioJournal } from '@dnd/shared';
import { t } from '../i18n.ts';

type Entry = ScenarioJournal['done'][number];

/** How a fight went, in a word. */
const RESULT: Partial<Record<Entry['kind'], string>> = {
  won: t('Kazanıldı'),
  lost: t('Kaybedildi'),
  left: t('Yarıda kaldı'),
  unwon: t('Kazanılmadı'),
};

const result = ({ kind, times }: Entry): string => `${RESULT[kind]}${times ? ` × ${times}` : ''}`;

/** What the party knows and has done in the scenario, as the game itself recorded it. */
export function Journal({ title, journal: { done, ready, people = [], matters = [], clues = [] } }: { title: string; journal: ScenarioJournal }) {
  const events = done.filter(({ kind }) => kind === 'fact' || kind === 'settled');
  // The fights that stand ready have a list of their own.
  const fights = done.filter(({ kind, text }) => kind in RESULT && !ready?.some(({ name }) => name === text));
  const wins = (name: string): number => done.find(({ kind, text }) => kind === 'won' && text === name)?.times ?? 1;
  const places = done.filter(({ kind }) => kind === 'place');
  const won = ready?.filter((fight) => fight.won).length ?? 0;
  return (
    <details className="journal" open>
      <summary>{t('Hikâyede ilerleme')}</summary>
      <p className="journal-scene">{title}</p>
      {done.length + people.length + matters.length + clues.length === 0 && !ready && <p className="empty">{t('Henüz kayda geçen bir şey yok.')}</p>}
      {ready && (
        <>
          <h3>{t('Kazanılan: {won} / {all}', { won, all: ready.length })}</h3>
          <ul className="journal-ready">
            {ready.map((fight) => (
              <li key={fight.name} className={fight.won ? 'success' : undefined}>
                <span aria-hidden="true">{fight.won ? '✓' : '○'}</span>
                {fight.name}
                {fight.won && wins(fight.name) > 1 && ` × ${wins(fight.name)}`}
                <span className="visually-hidden">{fight.won ? t('Kazanıldı') : t('Kazanılmadı')}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {matters.length > 0 && (
        <>
          <h3>{t('Açık işler')}</h3>
          <dl className="journal-known">
            {matters.map(({ name, text }) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      {clues.length > 0 && (
        <>
          <h3>{t('Bulduğunuz ipuçları')}</h3>
          <ul>
            {clues.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </>
      )}
      {people.length > 0 && (
        <>
          <h3>{t('Tanıdığınız kişiler')}</h3>
          <dl className="journal-known">
            {people.map(({ name, text, place }) => (
              <div key={name}>
                <dt>
                  {name}
                  {place && <small>{place}</small>}
                </dt>
                {text && <dd>{text}</dd>}
              </div>
            ))}
          </dl>
        </>
      )}
      {events.length > 0 && (
        <>
          <h3>{t('Önemli olaylar')}</h3>
          <ul>
            {events.map(({ text }) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </>
      )}
      {fights.length > 0 && (
        <>
          <h3>{t('Dövüşler')}</h3>
          <ul>
            {fights.map((entry) => (
              <li key={`${entry.kind} ${entry.text}`}>
                {entry.text} <span className={entry.kind === 'won' ? 'success' : 'journal-other'}>{result(entry)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {places.length > 0 && (
        <>
          <h3>{t('Gidilen yerler')}</h3>
          <p>{places.map(({ text }) => text).join(', ')}</p>
        </>
      )}
    </details>
  );
}
