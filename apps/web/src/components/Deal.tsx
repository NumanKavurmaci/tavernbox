import { coinsText } from '@dnd/shared';
import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n.ts';

/** Buying or selling at the seller the party stands before; the server knows every price. */
export interface Trade {
  /** What the seller pays for one piece, by the key of the thing; what is missing is not bought. */
  offers: Readonly<Record<string, number>>;
  onSell: (item: string, count: number) => void;
}

/** How many of a thing, one step at a time; with `all`, the whole lot at a press. */
export function HowMany({ count, most, all = true, onChange }: { count: number; most: number; all?: boolean; onChange: (count: number) => void }) {
  return (
    <span className="deal-count">
      <button type="button" className="ghost small" aria-label={t('Azalt')} disabled={count <= 1} onClick={() => onChange(count - 1)}>
        −
      </button>
      <strong aria-live="polite">{count}</strong>
      <button type="button" className="ghost small" aria-label={t('Artır')} disabled={count >= most} onClick={() => onChange(count + 1)}>
        +
      </button>
      {all && count < most && (
        <button type="button" className="link" onClick={() => onChange(most)}>
          {t('Hepsi')}
        </button>
      )}
    </span>
  );
}

/** A button with a price; pressed, it asks how many and for how much in all before anything changes hands. Stands in a row that wraps. */
export function Deal(props: { kind: 'buy' | 'sell'; name: string; price: number; most: number; /** Why it cannot be done now. */ trouble?: string | null; /** What goes with it that a player may not think of. */ warning?: string; onDeal: (count: number) => void }) {
  const { kind, name, price, most, trouble = null, warning, onDeal } = props;
  const [asking, setAsking] = useState(false);
  const [wanted, setWanted] = useState(1);
  const count = Math.max(1, Math.min(wanted, most));
  const verb = kind === 'buy' ? t('Satın al') : t('Sat');
  const open = asking && trouble === null;
  // At the foot of a list what opens would lie below the edge.
  const question = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) void question.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);
  return (
    <>
      <button
        type="button"
        className="ghost small deal-button"
        aria-expanded={open}
        aria-label={`${verb}: ${name}, ${coinsText(price)}${trouble ? `, ${trouble}` : ''}`}
        title={trouble ?? undefined}
        disabled={trouble !== null}
        onClick={() => {
          setWanted(1);
          setAsking(!asking);
        }}
      >
        {verb} <span className="deal-price">{coinsText(price)}</span>
      </button>
      {open && (
        <div ref={question} className="deal" role="group" aria-label={`${verb}: ${name}`}>
          {warning && <p className="deal-warning">{warning}</p>}
          {most > 1 && <HowMany count={count} most={most} all={kind === 'sell'} onChange={setWanted} />}
          <button
            type="button"
            className="small"
            onClick={() => {
              setAsking(false);
              onDeal(count);
            }}
          >
            {kind === 'buy' ? t('{sum} öde', { sum: coinsText(price * count) }) : t('{sum}’ye sat', { sum: coinsText(price * count) })}
          </button>
          <button type="button" className="ghost small" onClick={() => setAsking(false)}>
            {t('Vazgeç')}
          </button>
        </div>
      )}
    </>
  );
}
