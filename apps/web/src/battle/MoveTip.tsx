import { useEffect, useRef, useState, type FocusEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../components/Icon.tsx';
import { RuleText } from '../components/RuleText.tsx';
import { t } from '../i18n.ts';
import type { IconName } from '../iconPaths.ts';
import type { MoveText } from './moveTexts.ts';
import { useComponents } from '../spellComponents.ts';
import { useMoveText } from './useMoveText.ts';
import { SlotStars } from './Powers.tsx';
import { COST_NAMES, CostMark, type TurnCost } from './TurnCosts.tsx';
import './powers.css';

/** What there is to know about a move before choosing it. */
export interface MoveInfo {
  name: string;
  /** What sort of thing it is, or where it comes from. */
  kind?: ReactNode;
  cost?: TurnCost | null;
  /** The level of the spell slot it takes. */
  slot?: number | null;
  /** Anything else it is paid with, or how much of it is left. */
  price?: string | null;
  /** A name, what it is, and for a roll its picture. */
  facts?: ReadonlyArray<readonly [string, string | null | undefined | false, IconName?]>;
  /** Left out where the rule data has no words of its own for it. */
  text?: MoveText;
  /** The spell whose components are named; left out for one that asks for none, as those of magic items. */
  components?: string | undefined;
  /** Its picture, before the name. */
  picture?: ReactNode;
  /** Why it cannot be chosen now. */
  why?: string | undefined;
  /** What there is to say, where it is at hand and need not be looked up. */
  words?: string;
}

interface Shown {
  info: MoveInfo;
  /** The button it is about. */
  from: Element;
  box: DOMRect;
  touch: boolean;
}

/** How long a mouse rests on a button, and a finger stays on it, before the note opens. */
const REST = 250;
const HOLD = 420;
const EDGE = 10;

/**
 * Notes about the moves: `about(info)` goes on a button, `note` anywhere in the tree.
 * `tap`: the button does nothing else, so a touch opens the note at once and need not be held.
 */
export function useMoveTip({ tap = false } = {}): { about: (info: MoveInfo) => object; note: ReactNode; close: () => void } {
  const [shown, setShown] = useState<Shown | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The finger that opened the note must not also choose the move when it lifts. */
  const held = useRef(false);
  /** What is pressing: Safari does not say it with the click itself. */
  const finger = useRef(false);

  const close = () => {
    clearTimeout(timer.current);
    setShown(null);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  const touching = shown?.touch === true ? shown.from : null;
  useEffect(() => {
    if (!touching) return;
    // Reading goes on after the finger lifts; the next touch elsewhere, or moving on, ends it.
    const away = (event: Event) => {
      const at = event.target as Element | null;
      // The story scrolls by itself while it is being told; that moves no button outside it.
      if (!at?.closest?.('.move-tip') && (event.type !== 'scroll' || at?.contains(touching))) setShown(null);
    };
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
      setShown({ info, from: element, box: element.getBoundingClientRect(), touch });
    }, wait);
  };

  const about = (info: MoveInfo) => ({
    onPointerEnter: (event: PointerEvent) => event.pointerType === 'mouse' && open(info, event.currentTarget, false, REST),
    onPointerLeave: (event: PointerEvent) => (event.pointerType === 'mouse' ? close() : clearTimeout(timer.current)),
    onPointerDown: (event: PointerEvent) => {
      held.current = false;
      finger.current = event.pointerType === 'touch';
      if (tap) return;
      if (event.pointerType === 'mouse') close();
      else open(info, event.currentTarget, true, HOLD);
    },
    onPointerUp: () => clearTimeout(timer.current),
    onPointerCancel: () => {
      finger.current = false;
      clearTimeout(timer.current);
    },
    onContextMenu: (event: MouseEvent) => held.current && event.preventDefault(),
    onClickCapture: (event: MouseEvent) => {
      // A mouse has the note open already, and so has the keyboard.
      if (tap) {
        if (finger.current) open(info, event.currentTarget, true, 0);
        finger.current = false;
        return;
      }
      if (!held.current) return close();
      held.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
    onFocus: (event: FocusEvent) => event.currentTarget.matches(':focus-visible') && open(info, event.currentTarget, false, REST),
    onBlur: () => !held.current && !touching && close(),
  });

  return {
    about,
    // An open dialog covers the rest of the page, so a note about something in it belongs inside.
    note: shown && createPortal(<MoveTip {...shown} />, shown.from.closest('dialog') ?? document.body),
    close,
  };
}

/** The rule text of a move, where there is room for it on the page. */
export function MoveWords({ of }: { of: MoveText | undefined }) {
  const text = useMoveText(of);
  return text && <RuleText text={text} />;
}

function MoveTip({ info, box, touch }: Shown) {
  const found = useMoveText(info.text);
  const text = info.words ?? found;
  const components = useComponents(info.components);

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
        {info.picture}
        <b lang={info.words ? undefined : 'en'}>{info.name}</b>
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
              <SlotStars slot={{ level: info.slot, left: 1, max: 1 }} /> {t('{level}. seviye Büyü Hanesi', { level: info.slot })}
            </>
          )}
          {info.price && <span>{info.price}</span>}
        </p>
      )}
      {facts.length > 0 && (
        <dl>
          {facts.map(([name, value, icon]) => (
            <div key={name}>
              <dt>
                {icon && <Icon name={icon} />}
                {name}
              </dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {text && <p className="move-tip-text"><RuleText plain text={text} /></p>}
      {components && (
        <p className="move-tip-parts">
          {t('Bileşenler')}: {components}
        </p>
      )}
      {info.why && <p className="move-tip-why">{info.why}</p>}
    </div>
  );
}
