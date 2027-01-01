import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { t, tx } from '../i18n.ts';
import type { GameView } from '../model.ts';

const STAYS_MS = 4200;
const SPARKS = 12;

/** The table cheers for a moment when somebody takes a level. */
export function LevelUps({ game: { events, status } }: { game: GameView }) {
  const [risen, setRisen] = useState<{ key: number; name: string; level: number } | null>(null);
  const seen = useRef<number | null>(null);
  const newest = events.at(-1)?.seq ?? -1;
  useEffect(() => {
    if (status !== 'open') {
      seen.current = null;
      return;
    }
    const last = seen.current;
    seen.current = newest;
    // What was there when the player arrived is not news.
    if (last === null) return;
    const event = events.findLast((one) => one.seq > last && one.type === 'character' && one.kind === 'level_up');
    if (event?.type === 'character' && event.amount !== undefined) setRisen({ key: event.seq, name: event.characterName, level: event.amount });
  }, [events, newest, status]);
  useEffect(() => {
    if (!risen) return;
    const timer = window.setTimeout(() => setRisen(null), STAYS_MS);
    return () => window.clearTimeout(timer);
  }, [risen]);
  return (
    <div className="risen" role="status">
      {risen && (
        <div key={risen.key} className="risen-card">
          <span className="risen-sparks" aria-hidden="true">
            {Array.from({ length: SPARKS }, (_, index) => (
              <i key={index} style={{ '--turn': `${(360 / SPARKS) * index}deg` } as CSSProperties} />
            ))}
          </span>
          <strong className="risen-level">{risen.level}</strong>
          <span>{tx('{who} {level}. seviyeye ulaştı!', { who: <strong>{risen.name}</strong>, level: risen.level })}</span>
          <small>{t('Tebrikler!')}</small>
        </div>
      )}
    </div>
  );
}
