import { useEffect, useRef, useState, type FocusEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { moveText, type MoveText } from './moveTexts.ts';
import { SlotStars } from './Powers.tsx';
import { COST_NAMES, CostMark, type TurnCost } from './TurnCosts.tsx';
import './powers.css';

/** What there is to know about a move before choosing it. */
export interface MoveInfo {
  name: string;
  /** What sort of thing it is, or where it comes from. */
  kind?: string | null;
  cost?: TurnCost | null;
  /** The level of the spell slot it takes. */
  slot?: number | null;
  /** Anything else it is paid with, or how much of it is left. */
  price?: string | null;
  facts?: ReadonlyArray<readonly [string, string | null | undefined | false]>;
  text: MoveText;
}

interface Shown {
  info: MoveInfo;
  box: DOMRect;
  touch: boolean;
}

/** How long a mouse rests on a button, and a finger stays on it, before the note opens. */
const REST = 250;
const HOLD = 420;
const EDGE = 10;

/** Notes about the moves: `about(info)` goes on a button, `note` anywhere in the tree. */
export function useMoveTip(): { about: (info: MoveInfo) => object; note: ReactNode; close: () => void } {
  const [shown, setShown] = useState<Shown | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The finger that opened the note must not also choose the move when it lifts. */
  const held = useRef(false);

  const close = () => {
    clearTimeout(timer.current);
    setShown(null);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  const touching = shown?.touch === true;
  useEffect(() => {
    if (!touching) return;
    // Reading goes on after the finger lifts; the next touch elsewhere, or moving on, ends it.
    const away = (event: Event) => !(event.target as Element | null)?.closest?.('.move-tip') && setShown(null);
    document.addEventListener('pointerdown', away);
    document.addEventListener('scroll', away, true);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('scroll', away, true);
    };
  }, [touching]);

  const open = (info: MoveInfo, element: Element, touch: boolean, wait: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      held.current = touch;
      setShown({ info, box: element.getBoundingClientRect(), touch });
    }, wait);
  };

  const about = (info: MoveInfo) => ({
    onPointerEnter: (event: PointerEvent) => event.pointerType === 'mouse' && open(info, event.currentTarget, false, REST),
    onPointerLeave: (event: PointerEvent) => (event.pointerType === 'mouse' ? close() : clearTimeout(timer.current)),
    onPointerDown: (event: PointerEvent) => {
      held.current = false;
      if (event.pointerType === 'mouse') close();
      else open(info, event.currentTarget, true, HOLD);
    },
    onPointerUp: () => clearTimeout(timer.current),
    onPointerCancel: () => clearTimeout(timer.current),
    onContextMenu: (event: MouseEvent) => held.current && event.preventDefault(),
    onClickCapture: (event: MouseEvent) => {
      if (!held.current) return close();
      held.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
    onFocus: (event: FocusEvent) => event.currentTarget.matches(':focus-visible') && open(info, event.currentTarget, false, REST),
    onBlur: () => !held.current && !touching && close(),
  });

  return { about, note: shown && createPortal(<MoveTip {...shown} />, document.body), close };
}

function MoveTip({ info, box, touch }: Shown) {
  const [text, setText] = useState<string | null>(null);
  const { table, key } = info.text;
  useEffect(() => {
    let wanted = true;
    setText(null);
    // Without its text the note still has the numbers.
    moveText({ table, key }).then((found) => wanted && setText(found), () => {});
    return () => {
      wanted = false;
    };
  }, [table, key]);

  const width = Math.min(350, window.innerWidth - 2 * EDGE);
  const above = box.top > window.innerHeight - box.bottom;
  const facts = (info.facts ?? []).filter(([, value]) => value);
  return (
    <div
      className={`move-tip${touch ? '' : ' move-tip-mouse'}`}
      role="tooltip"
      style={{
        width,
        left: Math.max(EDGE, Math.min(box.left, window.innerWidth - width - EDGE)),
        maxHeight: (above ? box.top : window.innerHeight - box.bottom) - 2 * EDGE,
        ...(above ? { bottom: window.innerHeight - box.top + 8 } : { top: box.bottom + 8 }),
      }}
    >
      <header>
        <b lang="en">{info.name}</b>
        {info.kind && <small>{info.kind}</small>}
      </header>
      {(info.cost || info.slot || info.price) && (
        <p className="move-tip-cost">
          {info.cost && (
            <>
              <CostMark cost={info.cost} /> {COST_NAMES[info.cost]}
            </>
          )}
          {info.slot && (
            <>
              <SlotStars slot={{ level: info.slot, left: 1, max: 1 }} /> Lv {info.slot} slot
            </>
          )}
          {info.price && <span>{info.price}</span>}
        </p>
      )}
      {facts.length > 0 && (
        <dl>
          {facts.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {text && <p className="move-tip-text">{text}</p>}
    </div>
  );
}
